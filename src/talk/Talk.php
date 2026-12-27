<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client\talk;

use chillerlan\QRCode\QRCode;
use chillerlan\QRCode\QROptions;
use skeeks\cms\ai\client\Client;
use skeeks\cms\ai\client\Session;
use Yii;
use yii\helpers\Html;
use yii\web\Cookie;

/**
 * A talk of a guest with the assistant before the sign-in: what this site knows of it (README, «Разговор гостя»). The key of the talk is in a
 * cookie scripts cannot read and nowhere else; the talk itself is in the CRM, encrypted with that key. A second cookie tells one browser from
 * another for the limit of a day. Settings — params `cmsAiClient.talk`: consent — [document, version] or a callable
 * that gives them, terms — a text or a callable, helper — the name of the assistant.
 */
final class Talk
{
    private const KEY = 'sx_talk';
    private const BROWSER = 'sx_talk_b';
    private const KEEP = 86400;

    private static ?string $key = null;
    private static ?string $browser = null;
    private static ?array $consent = null;

    /** Takes the cookies in and hides them from journals, as Session::capture(). */
    public static function capture(): void
    {
        $cookies = Yii::$app->request->cookies;
        $word = static fn($value, string $pattern): ?string => is_string($value) && preg_match($pattern, $value) ? $value : null;
        self::$key = $word($cookies->getValue(Session::name(self::KEY)), '/^[A-Za-z0-9_-]{43}$/D');
        self::$browser = $word($cookies->getValue(Session::name(self::BROWSER)), '/^[0-9a-f]{32}$/D');
        foreach ([self::KEY, self::BROWSER] as $name) {
            if (isset($_COOKIE[Session::name($name)])) {
                $_COOKIE[Session::name($name)] = '***';
            }
        }
        if (isset($_SERVER['HTTP_COOKIE'])) {
            $_SERVER['HTTP_COOKIE'] = preg_replace('/((?:__Host-)?sx_talk(?:_b)?)=[^;]*/', '$1=***', (string)$_SERVER['HTTP_COOKIE']);
        }
    }

    public static function key(): ?string
    {
        return self::$key;
    }

    public static function newKey(): string
    {
        return rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
    }

    public static function keep(string $key): void
    {
        self::put(self::KEY, $key);
        self::put(self::BROWSER, self::browser());
    }

    public static function forget(): void
    {
        Yii::$app->response->cookies->remove(new Cookie(['name' => Session::name(self::KEY), 'path' => '/', 'httpOnly' => true, 'secure' => Yii::$app->request->isSecureConnection]));
    }

    public static function browser(): string
    {
        return self::$browser ??= bin2hex(random_bytes(16));
    }

    /** The hash of the visitor's address; without the site's own key nobody finds the address by trying all of them. An IPv6 network of one home is one visitor. */
    public static function visitor(string $ip): string
    {
        $bytes = @inet_pton($ip);
        if ($bytes !== false && strlen($bytes) === 16) {
            $ip = str_starts_with($bytes, "\0\0\0\0\0\0\0\0\0\0\xff\xff") ? (string)inet_ntop(substr($bytes, 12)) : bin2hex(substr($bytes, 0, 8)) . '/64';
        }
        return substr(hash_hmac('sha256', 'talk|' . $ip, Client::key()), 0, 32);
    }

    /** The document the talk is held under: [document, version]. */
    public static function consent(): array
    {
        if (self::$consent === null) {
            $consent = self::params()['consent'] ?? [];
            $consent = is_callable($consent) ? $consent() : (array)$consent;
            self::$consent = ['document' => (string)($consent['document'] ?? ''), 'version' => (string)($consent['version'] ?? '')];
        }
        return self::$consent;
    }

    /** The site has its document for the talk; without it there is only the form. */
    public static function ready(): bool
    {
        return Client::ready() && self::consent()['document'] !== '' && self::consent()['version'] !== '';
    }

    /** How the consent to the talk is asked: `send` — a line beside the field, sending is the consent; `check` — a checkbox (`cmsAiClient.talk.ask`). */
    public static function ask(): string
    {
        return (self::params()['ask'] ?? 'send') === 'check' ? 'check' : 'send';
    }

    /** The line of the consent by sending, HTML: shown beside every field a talk may begin from, on the page of the site too. '' — nothing is to be shown there. */
    public static function line(): string
    {
        return self::ready() && self::ask() === 'send' ? 'Отправляя сообщение, вы соглашаетесь на ' . Html::a('обработку данных в разговоре с ИИ-помощником', self::consent()['document'], ['target' => '_blank', 'rel' => 'noopener'])
            . ' и передачу текста поставщику ИИ-модели в другой стране.' : '';
    }

    /** What is told of the consent to the CRM: whatever the browser has sent, the way and the words are the site's. */
    public static function given(): array
    {
        return ['accepted' => true] + self::consent() + ['way' => self::ask()] + (self::ask() === 'send' ? ['words' => html_entity_decode(strip_tags(self::line()), ENT_QUOTES | ENT_HTML5, 'UTF-8')] : []);
    }

    /** The price and the terms in the site's own words: the assistant says nothing beyond them. */
    public static function terms(): string
    {
        $terms = self::params()['terms'] ?? '';
        return (string)(is_callable($terms) ? $terms() : $terms);
    }

    /** How the assistant of the site is called: {name, he: true — «понял», not «понято»}; the CRM knows him by this alone. Null — no name (`cmsAiClient.talk.helper`). */
    public static function helper(): ?array
    {
        $helper = self::params()['helper'] ?? null;
        return is_array($helper) && is_string($helper['name'] ?? null) && $helper['name'] !== '' ? ['name' => $helper['name'], 'he' => ($helper['he'] ?? false) === true] : null;
    }

    /** Does the sign-in outlive the brief sent by it: only a site with something else for a person who has signed in (`cmsAiClient.talk.keepSignIn`). */
    public static function keepsSignIn(): bool
    {
        return (self::params()['keepSignIn'] ?? false) === true;
    }

    /** May files be given to the talk: only with a document of consent that tells of them (`cmsAiClient.talk.files`: true or a callable). */
    public static function takesFiles(): bool
    {
        $files = self::params()['files'] ?? false;
        return (is_callable($files) ? $files() : $files) === true;
    }

    /** The links of the bots with a picture for the camera of a phone: drawn here, the link is a key and goes to nobody else. Only https — or the bot is not shown. */
    public static function drawn(array $answer): array
    {
        if (isset($answer['talk']['chats'])) {
            $answer['talk']['chats'] = array_values(array_filter(array_map(static function ($chat): ?array {
                $url = $chat['url'] ?? null;
                if (!is_string($url) || !preg_match('~^https://[^\s"\'<>]+$~D', $url)) {
                    return null;
                }
                return ['qr' => self::qr($url)] + $chat;
            }, (array)$answer['talk']['chats'])));
        }
        return $answer;
    }

    /** Rows of a QR code, 1 — dark; [] — the site has no library for it. */
    private static function qr(string $url): array
    {
        // It comes with skeeks/cms, from its fifth version on.
        if (!class_exists(QRCode::class) || !method_exists(QRCode::class, 'getQRMatrix')) {
            return [];
        }
        try {
            $matrix = (new QRCode(new QROptions(['addQuietzone' => false])))->addByteSegment($url)->getQRMatrix()->matrix(true);
        } catch (\Throwable $e) {
            // The message may hold the link.
            return [];
        }
        return array_map(static fn(array $row): string => implode('', array_map('intval', $row)), $matrix);
    }

    private static function params(): array
    {
        return (array)(Client::params()['talk'] ?? []);
    }

    private static function put(string $name, string $value): void
    {
        Yii::$app->response->cookies->add(new Cookie(['name' => Session::name($name), 'value' => $value, 'expire' => time() + self::KEEP, 'path' => '/', 'httpOnly' => true,
            'secure' => Yii::$app->request->isSecureConnection, 'sameSite' => Cookie::SAME_SITE_LAX]));
    }
}
