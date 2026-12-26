<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client\chat;

use yii\helpers\Html;

/**
 * The field of a chat, one for the CRM, the cabinet of a client and the talk of a guest: a rounded box with the editor, the microphone and the round button.
 * How it behaves — assets/chat.js, how it looks — assets/chat.css. A window puts its own things around: files, models, options.
 *
 *     <form class="sx-ai-box"> … <div class="sx-ai-box-row"> … editor() mic() send() </div></form>
 */
final class Composer
{
    public static function icon(string $path): string
    {
        return '<svg class="sx-ai-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' . $path . '"/></svg>';
    }

    /** The editor grows with the text; `id`, `label`, `placeholder`, more attributes — $options. An employee has the editor of the CMS instead. */
    public static function editor(string $label, string $placeholder, array $options = []): string
    {
        Html::addCssClass($options, 'sx-ai-editor');
        return Html::tag('div', '', $options + ['contenteditable' => 'plaintext-only', 'role' => 'textbox', 'aria-multiline' => 'true', 'aria-label' => $label, 'data-placeholder' => $placeholder]);
    }

    /** «Плюс»: the button that opens the choice of files, $options — of the window: `data-…`, `hidden`. */
    public static function attach(string $title, array $options = []): string
    {
        Html::addCssClass($options, 'sx-ai-round');
        return Html::button(self::icon('M12 5v14M5 12h14'), $options + ['type' => 'button', 'title' => $title, 'aria-label' => 'Прикрепить файлы']);
    }

    /** Hidden until the script finds that the browser can listen. */
    public static function mic(string $id): string
    {
        return Html::button(self::icon('M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M5 11a7 7 0 0 0 14 0M12 18v3'), ['type' => 'button', 'class' => 'sx-ai-round', 'id' => $id, 'hidden' => true, 'title' => 'Голосовой ввод', 'aria-label' => 'Голосовой ввод', 'aria-pressed' => 'false']);
    }

    public static function send(string $id): string
    {
        return Html::button(self::icon('M12 19V5M6 11l6-6 6 6'), ['type' => 'submit', 'class' => 'sx-ai-send', 'id' => $id, 'aria-label' => 'Отправить', 'title' => 'Отправить (Enter)']);
    }
}
