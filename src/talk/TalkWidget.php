<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client\talk;

use skeeks\cms\ai\client\Client;
use Yii;
use yii\base\Widget;

/**
 * The window of the talk: one for every site, its words and colours are the site's (README, «Разговор гостя»). It is opened by the page:
 *
 *     window.sxTalk.open('описание из поля')   → Promise: true — the talk is open, false — there is none now, show your own form
 *
 * Events of the document: `sx-talk-form` {text, words} — give way to the form of the page; `sx-talk-sent` — the deal is made.
 * Without scripts nothing of it is seen. A site without the document of consent (params cmsAiClient.talk) gets nothing.
 */
final class TalkWidget extends Widget
{
    /** HTML beside the checkbox of the talk, with a link to its document. */
    public string $talkConsent = '';
    /** HTML beside the checkbox of the request. */
    public string $sendConsent = '';
    /** HTML shown after the request. */
    public string $thanks = '';
    /** Words of the site instead of the usual ones: a key of WORDS. @var array<string,string> */
    public array $words = [];

    public const WORDS = [
        'title' => 'Расскажите о сайте',
        'notice' => 'Вам отвечает ИИ-помощник, а не человек. Он может ошибаться: перед отправкой проверьте, что получилось.',
        'first' => 'Какой нужен сайт',
        'placeholder' => 'Например: открываем кофейню, нужен сайт, чтобы к нам приходили',
        'privacy' => 'Телефон, почту и имя в мессенджере мы скрываем от ИИ-помощника. Другие личные сведения, свои и чужие, в разговоре лучше не писать. Переписка удаляется через 24 часа.',
        'begin' => 'Начать разговор',
        'plain' => 'Оставить заявку без разговора',
        'send_ready' => 'Сотруднику SkeekS уйдёт то, что в этом списке, ваше имя и контакт. Переписку не отправляем.',
        'send_open' => 'Сотруднику SkeekS уйдут этот список, ваши сообщения, имя и контакт. Чего не хватит, он уточнит сам.',
        // Why the talk gives way to the form, by the reason of the CRM.
        'form_limit' => 'На сегодня разговоров с этого устройства или из вашей сети достаточно. Оставьте заявку: ваш текст уже в форме, ответит сотрудник.',
        'form_day' => 'Сейчас помощник занят другими разговорами. Оставьте заявку: ваш текст уже в форме, ответит сотрудник.',
        'form_length' => 'Разговор получился длинным, этого уже достаточно. Проверьте список и отправьте: остальное уточнит сотрудник.',
        'form_other' => 'Помощник сейчас не отвечает. Ничего не пропало: ваши слова уже в форме, отправьте их, и ответит сотрудник.',
    ];

    public function run(): string
    {
        if (!Talk::ready()) {
            return '';
        }
        TalkAsset::register($this->view);
        return $this->view->renderFile(__DIR__ . '/talk-window.php', ['w' => $this->words + self::WORDS, 'talkConsent' => $this->talkConsent, 'sendConsent' => $this->sendConsent, 'thanks' => $this->thanks,
            'token' => Yii::$app->request->csrfToken, 'document' => Talk::consent()['document']]);
    }
}
