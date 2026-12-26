<?php

use yii\helpers\Html;
use yii\helpers\Json;

/* @var $w array<string,string> */
/* @var $talkConsent string */
/* @var $sendConsent string */
/* @var $thanks string */
/* @var $token string */
/* @var $document string */
/* @var $login bool */

$e = static fn(string $key): string => Html::encode($w[$key]);
// ym-*: words of a guest and his contacts are not recorded by Webvisor.
?>
<dialog class="sx-talk-window ym-hide-content" id="sx-talk" aria-labelledby="sx-talk-title" data-token="<?= Html::encode($token) ?>" data-consent="<?= Html::encode($document) ?>"<?= $login ? ' data-login' : '' ?> data-words="<?= Html::encode(Json::encode(array_filter($w, static fn(string $k): bool => str_starts_with($k, 'form_') || str_starts_with($k, 'send_'), ARRAY_FILTER_USE_KEY))) ?>">
    <header class="sx-talk-window__head">
        <h2 id="sx-talk-title" tabindex="-1"><?= $e('title') ?></h2>
        <button type="button" class="sx-talk-window__close" data-close aria-label="Закрыть">×</button>
        <p><?= $e('notice') ?></p>
    </header>
    <p class="sx-talk-window__alert" role="alert" data-alert hidden></p>

    <form class="sx-talk-window__begin" data-begin novalidate hidden>
        <label for="sx-talk-first"><?= $e('first') ?></label>
        <textarea class="ym-disable-keys" id="sx-talk-first" rows="4" maxlength="2000" placeholder="<?= $e('placeholder') ?>"></textarea>
        <div class="sx-talk-window__consent"><input type="checkbox" id="sx-talk-agree"><label for="sx-talk-agree"><?= $talkConsent ?></label></div>
        <p class="sx-talk-window__small"><?= $e('privacy') ?></p>
        <div class="sx-talk-window__buttons"><button type="submit" class="sx-talk-window__main"><?= $e('begin') ?></button><button type="button" class="sx-talk-window__link" data-plain><?= $e('plain') ?></button></div>
    </form>

    <div class="sx-talk-window__work" data-work hidden>
        <div class="sx-talk-window__tabs" role="group" aria-label="Что показать"><button type="button" data-tab="talk" aria-pressed="true">Разговор</button><button type="button" data-tab="list" aria-pressed="false">Что получилось <span data-count></span></button></div>
        <section class="sx-talk-window__talk" data-part="talk" aria-label="Разговор">
            <div class="sx-talk-window__log" data-log role="log" aria-live="polite" tabindex="0"></div>
            <div class="sx-talk-window__options" data-options></div>
            <form class="sx-talk-window__say" data-say novalidate>
                <label class="sx-talk-window__hidden" for="sx-talk-text">Сообщение</label>
                <textarea class="ym-disable-keys" id="sx-talk-text" rows="2" maxlength="2000" placeholder="Ваш ответ"></textarea>
                <button type="submit" class="sx-talk-window__main">Ответить</button>
            </form>
            <p class="sx-talk-window__small"><button type="button" class="sx-talk-window__link" data-drop>Удалить разговор</button></p>
        </section>
        <section class="sx-talk-window__list" data-part="list" aria-label="Что получилось">
            <div class="sx-talk-window__scroll" data-scroll tabindex="-1">
            <h3>Что получилось</h3>
            <p class="sx-talk-window__small" data-missing></p>
            <dl data-rows></dl>
            <form class="sx-talk-window__send" id="sx-talk-send" data-send novalidate hidden>
                <p class="sx-talk-window__reason" data-reason hidden></p>
                <div class="sx-talk-window__field" data-own hidden><label for="sx-talk-own">Ваши сообщения</label><textarea class="ym-disable-keys" id="sx-talk-own" name="text" rows="6" maxlength="14000"></textarea></div>
                <div class="sx-talk-window__field"><label for="sx-talk-name">Как вас зовут</label><input class="ym-disable-keys" id="sx-talk-name" name="name" maxlength="100" autocomplete="name"></div>
                <p class="sx-talk-window__reason" data-person hidden><span data-who></span> <button type="button" class="sx-talk-window__link" data-switch>Войти под другим именем</button></p>
                <div class="sx-talk-window__field" data-contact><label for="sx-talk-phone">Телефон или почта: хватит одного</label><input class="ym-disable-keys" id="sx-talk-phone" type="tel" name="phone" maxlength="40" autocomplete="tel" placeholder="+7 900 000-00-00"></div>
                <div class="sx-talk-window__field" data-contact><label class="sx-talk-window__hidden" for="sx-talk-email">Почта</label><input class="ym-disable-keys" id="sx-talk-email" type="email" name="email" maxlength="120" autocomplete="email" placeholder="Почта"></div>
                <div class="sx-talk-window__consent"><input type="checkbox" id="sx-talk-agree-send" name="consent"><label for="sx-talk-agree-send"><?= $sendConsent ?></label></div>
                <p class="sx-talk-window__small" data-goes></p>
            </form>
            </div>
            <div class="sx-talk-window__foot sx-talk-window__buttons">
                <p class="sx-talk-window__gap" data-gap hidden><span data-gap-words></span> <button type="button" class="sx-talk-window__link" data-add>Дописать</button></p>
                <button type="button" class="sx-talk-window__main" data-ask-send>Отправить</button>
                <button type="submit" form="sx-talk-send" class="sx-talk-window__main" data-submit hidden>Отправить сотруднику</button><button type="button" class="sx-talk-window__link" data-swap hidden>Отправить без входа</button>
            </div>
        </section>
    </div>

    <div class="sx-talk-window__thanks" data-thanks tabindex="-1" hidden><?= $thanks ?><p data-answer hidden></p><button type="button" class="sx-talk-window__main" data-close>Понятно</button></div>
</dialog>
