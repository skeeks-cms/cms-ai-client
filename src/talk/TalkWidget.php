<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client\talk;

use skeeks\cms\ai\client\window\LoginAsset;
use Yii;
use yii\base\Widget;

/**
 * The window of the talk: one for every site, its words and colours are the site's (README, «Разговор гостя»). It is opened by the page:
 *
 *     window.sxTalk.open('описание из поля', поле, {send: true})   → Promise: true — the talk is open, false — there is none now, show your own form
 *
 * send — the message goes at once: only from a page that shows Talk::line() beside its field (then sending is the consent); without it the text waits in the field of the window.
 * now — the window is seen at the press and waits for the answer itself; without it nothing is seen till then, so the button has to show that it works.
 * It takes the whole screen; `поле` — what it grows out of. «Назад» of the browser and Esc close it, the talk stays: window.sxTalk.live — there is one to go on with.
 *
 * Events of the document: `sx-talk-state` {live} — a talk has begun or is over; `sx-talk-form` {text, words} — give way to the form of the page; `sx-talk-sent` — the deal is made.
 * `sx-talk-thanks` {open, again, chats, on} — the screen after the request is shown (again — it was sent before), a bot has been opened, the window is closed; no links are in it.
 * `sx-talk-helper` {state} — what the assistant is doing, for his picture (only with $helper): idle, listen, think, speak, glad; hidden — the window is closed.
 * Without scripts nothing of it is seen. A site without the document of consent (params cmsAiClient.talk) gets nothing.
 */
final class TalkWidget extends Widget
{
    /** HTML beside the checkbox of the talk, with a link to its document: only for cmsAiClient.talk.ask = check. */
    public string $talkConsent = '';
    /** HTML beside the checkbox of the request. */
    public string $sendConsent = '';
    /** HTML shown after the request; under it the window itself puts where the answer goes: the bots of the CRM and the mail. The site lays both out (README, «Экран после отправки»). */
    public string $thanks = '';
    /** HTML of the left of the bar: the logo of the site. */
    public string $brand = '';
    /** The brief may be sent by a person who signs in to the CRM (README, «Отправка через вход»); false — only by the form with a contact. */
    public bool $login = true;
    /**
     * The assistant as a character of the site: name — a word in the bar, figure — trusted HTML of the picture (for the eyes only, the window hides it from a screen reader),
     * avatar — the address of a small still picture beside the answers. Empty — the window is without him. @var array{name?:string,figure?:string,avatar?:string}
     */
    public array $helper = [];
    /** Words of the site instead of the usual ones: a key of WORDS. @var array<string,string> */
    public array $words = [];

    public const WORDS = [
        'title' => 'Расскажите о сайте',
        'notice' => 'Вам отвечает ИИ-помощник, а не человек. Он может ошибаться: проверьте, что получилось.',
        'hello' => 'Напишите своими словами. Помощник спросит недостающее, а рядом сложится список, по которому мы соберём сайт.',
        'opening' => 'Открываем разговор…',
        'first' => 'Какой нужен сайт',
        'placeholder' => 'Например: открываем кофейню, нужен сайт, чтобы к нам приходили',
        // One line under the field, till the second message.
        'privacy' => 'Телефон и почту помощник не видит: их скрывает программа. Переписка удаляется через 24 часа.',
        'privacy_files' => 'Текст документов помощник прочитает, картинок он не видит. Файлы, которые вы не отправили, удаляются вместе с перепиской.',
        'plain' => 'Оставить заявку без разговора',
        'files' => 'Приложить логотип, фото, прайс или снимок сайта, который нравится: до 10 файлов, каждый до 10 МБ',
        // The foot of the list: till it is clear what the site is about, then the button, then the way for who does not want to wait.
        'soon' => 'Расскажите о деле, и можно будет создать сайт',
        'create' => 'Создать сайт',
        'early' => 'Отправить сотруднику сейчас',
        'send_step' => 'Сайт соберут сотрудники SkeekS и пришлют вам ссылку. Чего не хватит, уточнят.',
        'send_step_early' => 'Передадим сотруднику SkeekS то, что уже есть. Он уточнит остальное, соберёт сайт и пришлёт ссылку.',
        'send_files' => 'Приложенные файлы тоже уйдут.',
        // What goes, then where the answer will come: a sign-in ahead, a person who has signed in, the form without a sign-in.
        'send_ready' => 'Сотруднику SkeekS уйдут этот список, ваш рассказ и имя. Ответы помощника не отправляем.',
        'send_open' => 'Сотруднику SkeekS уйдут этот список, ваши сообщения и имя. Чего не хватит, он уточнит сам.',
        'send_login' => 'Ответим на телефон или почту из вашей учётной записи SkeekS: они уйдут вместе со списком. Нет учётной записи — она появится при входе.',
        'send_own' => 'Вместе с ними уйдут телефон и почта из вашей учётной записи SkeekS.',
        'send_guest' => 'Вместе с ними уйдёт контакт, который вы оставите.',
        'send_wait' => 'Войдите в открывшемся окне. Всё отправится сразу после входа, разговор останется здесь.',
        'send_stopped' => 'Вход не завершён, всё на месте. Попробуйте ещё раз или оставьте телефон или почту.',
        'send_over' => 'Вход закончился, всё на месте. Войдите ещё раз или оставьте телефон или почту.',
        // After the request: {chat} — the name of the messenger.
        'after_title' => 'Куда прислать ссылку на сайт?',
        'after_chats' => 'Напишем, когда сайт будет готов, и ответим на вопросы.',
        'after_open' => 'Открыть в {chat}',
        'after_camera' => 'Наведите камеру телефона на рисунок или откройте бота здесь.',
        'after_on' => 'Готово, напишем в {chat}',
        'after_linked' => 'Чат в {chat} подключён',
        'after_wait' => 'Нажмите в боте «Начать», и здесь появится отметка.',
        'after_mail' => 'Или пришлём на почту',
        'after_mail_only' => 'Можем прислать ссылку на почту',
        'after_save' => 'Сохранить',
        'after_saved' => 'Почту записали.',
        'after_close' => 'Вернуться на страницу',
        'after_another' => 'Рассказать о другом сайте',
        // Why the talk gives way to the form, by the reason of the CRM.
        'form_limit' => 'На сегодня разговоров с этого устройства или из вашей сети достаточно. Оставьте заявку: ваш текст уже в форме, ответит сотрудник.',
        'form_day' => 'Сейчас помощник занят другими разговорами. Оставьте заявку: ваш текст уже в форме, ответит сотрудник.',
        'form_length' => 'Разговор получился длинным, этого уже достаточно. Проверьте список и отправьте: остальное уточнит сотрудник.',
        'form_gone' => 'Разговор закончился: он хранится сутки. Ваши слова уже в форме, отправьте их, и ответит сотрудник.',
        'form_other' => 'Помощник сейчас не отвечает. Ничего не пропало: ваши слова уже в форме, отправьте их, и ответит сотрудник.',
    ];

    public function run(): string
    {
        if (!Talk::ready()) {
            return '';
        }
        TalkAsset::register($this->view);
        $this->login && LoginAsset::register($this->view);
        return $this->view->renderFile(__DIR__ . '/talk-window.php', ['w' => $this->words + self::WORDS, 'talkConsent' => $this->talkConsent, 'sendConsent' => $this->sendConsent, 'thanks' => $this->thanks, 'login' => $this->login, 'brand' => $this->brand, 'helper' => $this->helper,
            'token' => Yii::$app->request->csrfToken, 'document' => Talk::consent()['document'], 'ask' => Talk::ask(), 'line' => Talk::line()]);
    }
}
