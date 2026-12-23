<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client;

use Yii;
use yii\db\Query;
use yii\web\Cookie;

/**
 * A person signed in here. The site has no account for him: the browser keeps a random number in a cookie scripts cannot read, the table
 * keeps its hash and, encrypted, the keys the CRM gave. Half of the encryption key is the cookie, the other half is the site's.
 *
 * The keys are renewed under a lock of the session. The key for renewing works once: used twice, it makes the CRM close
 * the whole sign-in. So whoever comes second waits, reads the row again and takes what the first one has brought.
 */
final class Session
{
    public const TABLE = '{{%cms_ai_client_session}}';
    private const COOKIE = 'sx_ai';
    private const START = 'sx_ai_in';
    /** A sign-in that has been started waits this long for the person to come back. */
    private const START_SECONDS = 900;
    /** Renew before the end, not at it. */
    private const EARLY = 60;

    private static ?string $number = null;
    private static ?string $started = null;

    // ---------- the cookie ----------

    /** Takes the cookies in and hides them from journals: an error record of Yii holds the cookies of the request. */
    public static function capture(): void
    {
        $cookies = Yii::$app->request->cookies;
        self::$number = self::word($cookies->getValue(self::name(self::COOKIE)));
        self::$started = self::word($cookies->getValue(self::name(self::START)));
        foreach ([self::COOKIE, self::START] as $name) {
            if (isset($_COOKIE[self::name($name)])) {
                $_COOKIE[self::name($name)] = '***';
            }
        }
        if (isset($_SERVER['HTTP_COOKIE'])) {
            $_SERVER['HTTP_COOKIE'] = preg_replace('/((?:__Host-)?sx_ai(?:_in)?)=[^;]*/', '$1=***', (string)$_SERVER['HTTP_COOKIE']);
        }
    }

    private static function word($value): ?string
    {
        return is_string($value) && $value !== '' && strlen($value) < 2000 ? $value : null;
    }

    private static function name(string $name): string
    {
        return (Yii::$app->request->isSecureConnection ? '__Host-' : '') . $name;
    }

    private static function put(string $name, string $value, int $until): void
    {
        Yii::$app->response->cookies->add(new Cookie(['name' => self::name($name), 'value' => $value, 'expire' => $until, 'path' => '/', 'httpOnly' => true,
            'secure' => Yii::$app->request->isSecureConnection, 'sameSite' => Cookie::SAME_SITE_LAX]));
    }

    private static function drop(string $name): void
    {
        Yii::$app->response->cookies->remove(new Cookie(['name' => self::name($name), 'path' => '/', 'httpOnly' => true, 'secure' => Yii::$app->request->isSecureConnection]));
    }

    // ---------- the way in ----------

    /** Remembers in the browser, encrypted, what the answer of the CRM will be checked against. @return array{state:string,verifier:string} */
    public static function start(): array
    {
        $word = static fn(): string => rtrim(strtr(base64_encode(random_bytes(48)), '+/', '-_'), '=');
        $start = ['state' => $word(), 'verifier' => $word()];
        $until = time() + self::START_SECONDS;
        self::put(self::START, base64_encode(Yii::$app->security->encryptByKey(json_encode($start + ['until' => $until]), Client::key(), 'start')), 0);
        return $start;
    }

    /** What this browser started, once: the cookie goes whatever comes next. */
    public static function started(): ?array
    {
        if (self::$started === null) {
            return null;
        }
        self::drop(self::START);
        $data = Yii::$app->security->decryptByKey((string)base64_decode(self::$started, true), Client::key(), 'start');
        self::$started = null;
        $data = is_string($data) ? json_decode($data, true) : null;
        return is_array($data) && ($data['until'] ?? 0) >= time() ? $data : null;
    }

    /** A new session with a new number: one that was in the browser before the sign-in is worth nothing after it. */
    public static function open(array $keys): void
    {
        self::close();
        self::$number = bin2hex(random_bytes(32));
        $now = time();
        Yii::$app->db->createCommand()->delete(self::TABLE, ['<', 'expires_at', $now])->execute();
        $data = self::keys($keys);
        Yii::$app->db->createCommand()->insert(self::TABLE, ['id' => self::hash(), 'data' => self::seal($data), 'created_at' => $now, 'seen_at' => $now, 'expires_at' => $data['until']])->execute();
        self::put(self::COOKIE, self::$number, $data['until']);
    }

    public static function exists(): bool
    {
        return self::$number !== null && self::row() !== null;
    }

    /** Forgets the session here; the keys in the CRM are the caller's matter. */
    public static function close(): void
    {
        if (self::$number !== null) {
            Yii::$app->db->createCommand()->delete(self::TABLE, ['id' => self::hash()])->execute();
            self::drop(self::COOKIE);
            self::$number = null;
        }
    }

    // ---------- the keys ----------

    /**
     * Calls the CRM with the person's key: renews it when it is ending or has been refused, once.
     *
     * @param callable(string):array $call [status, …] of Crm
     */
    public static function call(callable $call): array
    {
        $data = self::row() ?? throw self::over();
        if ($data['accessUntil'] - self::EARLY < time()) {
            $data = self::renew($data['access']);
        }
        $answer = $call($data['access']);
        if ($answer['status'] === 401) {
            $data = self::renew($data['access']);
            $answer = $call($data['access']);
            if ($answer['status'] === 401) {
                throw self::over();
            }
        }
        return $answer;
    }

    /** The key as it is, without renewing: for signing out. */
    public static function access(): ?string
    {
        return self::row()['access'] ?? null;
    }

    private static function renew(string $stale): array
    {
        $db = Yii::$app->db;
        $lock = 'sx-ai-' . substr(self::hash(), 0, 40);
        if ((int)$db->createCommand('SELECT GET_LOCK(:l, 30)', [':l' => $lock])->queryScalar() !== 1) {
            throw Refusal::down();
        }
        try {
            $data = self::row() ?? throw self::over();
            if ($data['access'] !== $stale) {
                return $data;
            }
            $answer = Crm::token(['grant_type' => 'refresh_token', 'refresh_token' => $data['refresh']]);
            // 400 — the key is spent, ended or taken away. 401 is about the site's own secret: a wrong setting does not sign people out.
            if ($answer['status'] === 400) {
                throw self::over();
            }
            if ($answer['status'] !== 200 || !is_string($answer['json']['access_token'] ?? null)) {
                Yii::error('SkeekS AI: ключ не обновлён, CRM ответила ' . $answer['status'] . ($answer['status'] === 401 ? ' — проверьте секрет сайта' : ''), self::class);
                throw Refusal::down();
            }
            $data = self::keys($answer['json'], $data['refresh']);
            // Kept before the first request with it: a pair that is lost ends the sign-in.
            $db->createCommand()->update(self::TABLE, ['data' => self::seal($data), 'seen_at' => time(), 'expires_at' => $data['until']], ['id' => self::hash()])->execute();
            self::put(self::COOKIE, self::$number, $data['until']);
            return $data;
        } finally {
            $db->createCommand('SELECT RELEASE_LOCK(:l)', [':l' => $lock])->queryScalar();
        }
    }

    private static function over(): Refusal
    {
        self::close();
        return Refusal::login();
    }

    private static function keys(array $keys, string $refresh = ''): array
    {
        $now = time();
        return ['access' => (string)$keys['access_token'], 'accessUntil' => $now + max(60, (int)($keys['expires_in'] ?? 0)), 'refresh' => (string)($keys['refresh_token'] ?? $refresh),
            'until' => $now + min(90 * 86400, max(3600, (int)($keys['refresh_token_expires_in'] ?? 30 * 86400)))];
    }

    // ---------- the row ----------

    private static function hash(): string
    {
        return hash('sha256', (string)self::$number);
    }

    private static function row(): ?array
    {
        if (self::$number === null || !preg_match('/^[0-9a-f]{64}$/D', self::$number)) {
            return null;
        }
        $sealed = (new Query())->from(self::TABLE)->where(['id' => self::hash()])->andWhere(['>=', 'expires_at', time()])->select('data')->scalar();
        $data = is_string($sealed) ? Yii::$app->security->decryptByKey($sealed, self::secret(), 'session') : false;
        $data = is_string($data) ? json_decode($data, true) : null;
        return is_array($data) ? $data : null;
    }

    private static function seal(array $data): string
    {
        return Yii::$app->security->encryptByKey(json_encode($data), self::secret(), 'session');
    }

    private static function secret(): string
    {
        return hash_hmac('sha256', (string)self::$number, Client::key(), true);
    }
}
