<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client\window;

use yii\web\View;

/**
 * The window of SkeekS AI: one for an employee in the CRM (skeeks/cms-ai) and for a client on the site (ClientWindow). What they differ in is the
 * object window.sxAiHost, the widgets of the composer and the $client of the markup.
 */
final class Window
{
    /** The window in the page and its style; `$parts` — attachments, editor and, for a client, client = true. */
    public static function html(View $view, array $parts): string
    {
        return $view->renderFile(__DIR__ . '/panel.php', $parts + ['client' => false]);
    }

    public static function js(): string
    {
        return self::file('chat/assets/chat.js') . self::file('window/assets/window.js');
    }

    public static function css(): string
    {
        return self::file('chat/assets/chat.css') . self::file('window/assets/window.css');
    }

    private static function file(string $path): string
    {
        return (string)file_get_contents(dirname(__DIR__) . '/' . $path) . "\n";
    }
}
