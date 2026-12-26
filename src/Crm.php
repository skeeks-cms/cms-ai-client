<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client;

use Yii;

/**
 * Requests of this site's server to the CRM. Only the address of the settings, no redirects, no cookies; a failure is written down
 * without addresses' parameters, headers and bodies: keys never reach a journal.
 */
final class Crm
{
    private const CONNECT = 5;
    private const WAIT = 40;
    private const WAIT_FILES = 300;
    /** An answer in JSON is kept in memory; files are not. */
    private const JSON = 8388608;

    public static function authorizeUrl(string $state, string $verifier): string
    {
        return Client::crm() . '/cms/oauth/authorize?' . http_build_query(['response_type' => 'code', 'client_id' => Client::id(), 'redirect_uri' => Client::returnUrl(), 'resource' => Client::crm() . '/ai-client',
            'scope' => Client::SCOPE, 'state' => $state, 'code_challenge' => rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '='), 'code_challenge_method' => 'S256']);
    }

    /** @return array{status:int,json:?array} */
    public static function token(array $fields): array
    {
        $answer = self::send('POST', '/cms/oauth/token', [], ['Content-Type: application/x-www-form-urlencoded'], http_build_query($fields + ['client_id' => Client::id(), 'client_secret' => Client::secret()]));
        return ['status' => $answer['status'], 'json' => json_decode($answer['body'], true)];
    }

    /**
     * An operation of the interface `skeeks-ai`.
     *
     * @param string|array|resource|null $body JSON as a string, fields of a form with files, a stream of bytes; null — GET
     * @param resource|null $sink where the bytes of a file go
     * @return array{status:int,headers:array<string,string>,body:string}
     */
    public static function operation(string $access, string $op, array $query, $body, $sink = null, ?int $length = null): array
    {
        $headers = ['Authorization: Bearer ' . $access, 'Accept: application/json'];
        if (is_string($body)) {
            $headers[] = 'Content-Type: application/json';
        } elseif (is_resource($body)) {
            $headers[] = 'Content-Type: application/octet-stream';
        }
        return self::send($body === null ? 'GET' : 'POST', '/ai-client/' . $op, $query, $headers, $body, $sink, $length);
    }

    /**
     * A request of a guest who has described the site he wants: the CRM makes a deal of it (docs/client-api.md of cms-ai-service, «Заявка гостя»).
     * There is no person and no key of his, the site is told by its own secret. The address of the visitor is not sent, only its hash.
     *
     * @param array $data key, text, name, phone, page, utm — as the visitor gave them, the CRM checks them; `consent` — [document, version] of the site
     * @return array{accepted:bool,status:int,error:string} `error` — words for the visitor
     * @throws Refusal the CRM does not answer
     */
    public static function siteRequest(array $data, array $consent, string $ip): array
    {
        $body = array_intersect_key($data, array_flip(['key', 'text', 'name', 'phone', 'page', 'utm'])) + [
            'visitor' => substr(hash_hmac('sha256', $ip, Client::key()), 0, 32), 'consent' => ['accepted' => true] + $consent];
        $answer = self::site('site-request', $body);
        $json = json_decode($answer['body'], true);
        $accepted = $answer['status'] === 200 && ($json['accepted'] ?? null) === true;
        // Words of the CRM are for the visitor only when they are about his fields or limits; the rest is the site's own trouble.
        $own = in_array($answer['status'], [400, 409, 429], true) && is_string($json['error'] ?? null) && $json['error'] !== '';
        if (!$accepted && !$own) {
            Yii::error('SkeekS AI: заявка не принята, CRM ответила ' . $answer['status'] . ($answer['status'] === 401 ? ' — проверьте секрет сайта' : ''), self::class);
        }
        return ['accepted' => $accepted, 'status' => $accepted || $own ? $answer['status'] : 503, 'error' => $accepted ? '' : ($own ? $json['error'] : 'Заявка не отправилась. Повторите через минуту.')];
    }

    /**
     * The talk of a guest (talk\Talk; docs/client-api.md of cms-ai-service, «Разговор гостя»): the answer of the CRM as it is.
     *
     * @throws Refusal with words for the guest; `gone` — there is no such talk
     */
    public static function siteTalk(array $data): array
    {
        return self::talkAnswer(self::site('site-talk', $data));
    }

    /** A file of the guest for his talk: $data — as of siteTalk(), $path — the upload of this request, $name — as the person calls it. */
    public static function siteTalkFile(array $data, string $path, string $name): array
    {
        return self::talkAnswer(self::site('site-talk', ['data' => json_encode($data + ['file' => $name], JSON_INVALID_UTF8_SUBSTITUTE), 'file' => new \CURLFile($path, 'application/octet-stream', 'file')], true));
    }

    /** The answer about a talk, asked by the site or by a person who has signed in (`talk-send`). */
    public static function talkAnswer(array $answer): array
    {
        $json = json_decode($answer['body'], true);
        if ($answer['status'] === 200 && is_array($json)) {
            return $json + ['talk' => null];
        }
        if ($answer['status'] === 404 && ($json['code'] ?? null) === 'not_found') {
            throw new Refusal(404, 'gone', 'Разговор закончился: он хранится сутки. Начните новый.');
        }
        if (in_array($answer['status'], [400, 409, 413, 429, 503], true) && is_string($json['error'] ?? null) && $json['error'] !== '') {
            throw new Refusal($answer['status'], (string)($json['code'] ?? 'failed'), $json['error']);
        }
        Yii::error('SkeekS AI: разговор гостя, CRM ответила ' . $answer['status'] . ($answer['status'] === 401 ? ' — проверьте секрет сайта' : ''), self::class);
        throw new Refusal(503, 'unavailable', 'Помощник сейчас не отвечает. Повторите через минуту или оставьте заявку.');
    }

    /** An operation of the site itself, told by its secret. */
    private static function site(string $op, array $body, bool $form = false): array
    {
        return self::send('POST', '/ai-client/' . $op, [], array_merge(['Authorization: Basic ' . base64_encode(Client::id() . ':' . Client::secret()), 'Accept: application/json'], $form ? [] : ['Content-Type: application/json']), $form ? $body : json_encode($body, JSON_INVALID_UTF8_SUBSTITUTE));
    }

    private static function send(string $method, string $path, array $query, array $headers, $body, $sink = null, ?int $length = null): array
    {
        $lines = [];
        $text = '';
        $curl = curl_init(Client::crmInner() . $path . ($query ? '?' . http_build_query($query) : ''));
        $host = Client::crmInner() === Client::crm() ? [] : ['Host: ' . self::host(Client::crm())];
        $files = $sink !== null || is_resource($body) || is_array($body);
        curl_setopt_array($curl, [
            CURLOPT_CUSTOMREQUEST  => $method,
            CURLOPT_HTTPHEADER     => array_merge($headers, $host, ['Expect:']),
            CURLOPT_USERAGENT      => 'skeeks-cms-ai-client',
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_PROTOCOLS      => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_CONNECTTIMEOUT => self::CONNECT,
            CURLOPT_TIMEOUT        => $files ? self::WAIT_FILES : self::WAIT,
            CURLOPT_HEADERFUNCTION => static function ($c, string $line) use (&$lines): int {
                if (str_contains($line, ':')) {
                    [$name, $value] = explode(':', $line, 2);
                    $lines[strtolower(trim($name))] = trim($value);
                }
                return strlen($line);
            },
            // A refusal is always kept in memory: it is words, not a file.
            CURLOPT_WRITEFUNCTION  => static function ($c, string $part) use (&$text, $sink): int {
                if ($sink !== null && curl_getinfo($c, CURLINFO_RESPONSE_CODE) === 200) {
                    return (int)fwrite($sink, $part);
                }
                $text .= $part;
                return strlen($text) > self::JSON ? 0 : strlen($part);
            },
        ]);
        if (is_resource($body)) {
            curl_setopt_array($curl, [CURLOPT_UPLOAD => true, CURLOPT_INFILE => $body] + ($length !== null ? [CURLOPT_INFILESIZE => $length] : []));
            curl_setopt($curl, CURLOPT_CUSTOMREQUEST, $method);
        } elseif ($body !== null) {
            curl_setopt($curl, CURLOPT_POSTFIELDS, $body);
        }
        $done = curl_exec($curl);
        $status = (int)curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        $error = curl_errno($curl);
        curl_close($curl);
        if ($done === false || $status === 0) {
            Yii::warning('SkeekS AI: CRM не ответила, ' . $method . ' ' . $path . ', curl ' . $error, self::class);
            throw Refusal::down();
        }
        return ['status' => $status, 'headers' => $lines, 'body' => $text];
    }

    private static function host(string $url): string
    {
        $parts = parse_url($url);
        return $parts['host'] . (isset($parts['port']) ? ':' . $parts['port'] : '');
    }
}
