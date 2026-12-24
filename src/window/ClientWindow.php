<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client\window;

use skeeks\cms\ai\client\Client;
use skeeks\cms\ai\client\Session;
use Yii;
use yii\base\Widget;
use yii\helpers\Json;
use yii\helpers\Url;

/**
 * The window of a client in a page of the site, for a person who is signed in (ClientWindow::signedIn()). A guest is shown the site's own screen with a link to
 * ClientWindow::loginUrl(). Colours are the --sx-color-* variables of the page.
 */
final class ClientWindow extends Widget
{
    /** Pages of the site in the menu of the profile: [[address, name], …]. */
    public array $links = [];
    /** Examples of tasks: `site` — for a project with a site, `plain` — for the rest. */
    public array $ideas = ['plain' => [], 'site' => []];

    public static function signedIn(): bool
    {
        return Client::ready() && Session::exists();
    }

    /** What a sign-in that has not worked out says to the person, by the word of the return. */
    public const WORDS = [
        'denied' => 'Вы не разрешили вход. Чтобы работать с помощником, войдите ещё раз и нажмите «Разрешить».',
        'failed' => 'Войти не получилось. Попробуйте ещё раз.',
        'late' => 'Окно входа было открыто слишком долго. Войдите ещё раз.',
        'down' => 'Сервер входа сейчас не отвечает. Попробуйте через несколько минут.',
        'partly' => 'Вы вышли на этом сайте, но сервер входа не ответил. Закройте вход в профиле SkeekS, раздел «Подключённые приложения».',
    ];

    /** Null — the sign-in is not set up on this site. */
    public static function loginUrl(): ?string
    {
        return Client::ready() ? '/ai/login' : null;
    }

    /** Words for the page a person comes back to (?ai=…), null — nothing to say. */
    public static function notice(): ?string
    {
        return self::WORDS[is_string($code = Yii::$app->request->get('ai')) ? $code : ''] ?? null;
    }

    public function run(): string
    {
        $view = $this->view;
        ClientWindowAsset::register($view);
        $boot = ['api' => '/ai/api/', 'login' => '/ai/login', 'logout' => '/ai/logout', 'home' => Url::home(), 'consent' => Client::consent()['document'],
            'links' => $this->links, 'ideas' => $this->ideas + ['plain' => [], 'site' => []]];
        return Window::html($view, ['client' => true] + require __DIR__ . '/composer.php')
            . '<script type="application/json" id="sx-ai-boot">' . Json::htmlEncode($boot) . '</script>';
    }
}
