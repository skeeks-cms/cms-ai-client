<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client;

use Yii;

/**
 * The settings of the chat on this site: params `cmsAiClient` — crm, clientId, secretFile, consent (README, «Настройки»).
 * Nothing here is given to a browser.
 */
final class Client
{
    public const SECRET_ENV = 'SKEEKS_AI_CLIENT_SECRET';
    public const SCOPE = 'skeeks-ai.chat';
    /** The address people come back to from the CRM; it is written down there word for word. */
    public const RETURN = '/ai/return';

    public static function params(): array
    {
        return (array)(Yii::$app->params['cmsAiClient'] ?? []);
    }

    /** The CRM without a slash at the end; '' — not set up or not an address one may send keys to. */
    public static function crm(): string
    {
        $url = rtrim(trim((string)(self::params()['crm'] ?? '')), '/');
        $parts = parse_url($url) ?: [];
        if (isset($parts['user']) || isset($parts['query']) || isset($parts['fragment']) || empty($parts['host'])) {
            return '';
        }
        // Keys of people go there: https, or a stand on this very computer.
        return ($parts['scheme'] ?? '') === 'https' || (($parts['scheme'] ?? '') === 'http' && self::stand() && self::own($parts['host'])) ? $url : '';
    }

    /** Where the server itself reaches the CRM, when it is not the address people see (a stand in containers); on production — the same. */
    public static function crmInner(): string
    {
        $inner = rtrim((string)(self::params()['crmInner'] ?? ''), '/');
        return $inner !== '' && self::stand() ? $inner : self::crm();
    }

    public static function id(): string
    {
        return (string)(self::params()['clientId'] ?? 'skeeks-ai-site');
    }

    public static function secret(): string
    {
        $env = getenv(self::SECRET_ENV);
        if (is_string($env) && trim($env) !== '') {
            return trim($env);
        }
        $file = Yii::getAlias((string)(self::params()['secretFile'] ?? ''), false);
        return $file && is_file($file) && is_readable($file) ? trim((string)file_get_contents($file)) : '';
    }

    public static function configured(): bool
    {
        return self::crm() !== '' && self::secret() !== '';
    }

    /** People sign in only over https: a key or a cookie must not travel openly. A stand on this computer is the exception. */
    public static function ready(): bool
    {
        $request = Yii::$app->request;
        return self::configured() && $request instanceof \yii\web\Request && ($request->isSecureConnection || (self::stand() && self::own((string)$request->hostName)));
    }

    public static function returnUrl(): string
    {
        return Yii::$app->request->hostInfo . self::RETURN;
    }

    /** The document a request is made under: [document, version]. */
    public static function consent(): array
    {
        $consent = (array)(self::params()['consent'] ?? []);
        return ['document' => (string)($consent['document'] ?? ''), 'version' => (string)($consent['version'] ?? '')];
    }

    /** The server's own part of the key sessions are encrypted with. */
    public static function key(): string
    {
        $source = (string)(Yii::$app->request->cookieValidationKey ?? '');
        if (strlen($source) < 16) {
            throw new \RuntimeException('SkeekS AI: у сайта нет своего request.cookieValidationKey.');
        }
        return hash_hkdf('sha256', $source, 32, 'skeeks/cms-ai-client');
    }

    private static function stand(): bool
    {
        return defined('SKEEKS_LOCAL_STAND') && SKEEKS_LOCAL_STAND === true;
    }

    private static function own(string $host): bool
    {
        return in_array(strtolower($host), ['localhost', '127.0.0.1'], true);
    }
}
