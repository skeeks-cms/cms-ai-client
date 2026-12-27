<?php

use skeeks\cms\ai\client\chat\Composer;
use skeeks\cms\ai\client\talk\Talk;
use yii\helpers\Html;
use yii\helpers\Json;

/* @var $w array<string,string> */
/* @var $talkConsent string */
/* @var $sendConsent string */
/* @var $thanks string */
/* @var $token string */
/* @var $document string */
/* @var $login bool */
/* @var $brand string */
/* @var $ask string */
/* @var $line string */
/* @var $helper array{name?:string,figure?:string,avatar?:string} */

$e = static fn(string $key): string => Html::encode($w[$key]);
// ym-*: words of a guest and his contacts are not recorded by Webvisor.
?>
<dialog class="sx-talk-window sx-ai-chat is-bubbles ym-hide-content<?= $helper ? ' has-helper' : '' ?>" id="sx-talk"<?= empty($helper['avatar']) ? '' : ' style="--sx-talk-avatar:url(' . Html::encode(Json::htmlEncode($helper['avatar'])) . ')"' ?> aria-labelledby="sx-talk-title" data-token="<?= Html::encode($token) ?>" data-consent="<?= Html::encode($document) ?>" data-ask="<?= $ask ?>"<?= empty($helper['name']) ? '' : ' data-assistant="' . Html::encode($helper['name']) . '"' ?><?= $login ? ' data-login' : '' ?> data-words="<?= Html::encode(Json::encode(array_filter($w, static fn(string $k): bool => str_starts_with($k, 'form_') || str_starts_with($k, 'send_') || str_starts_with($k, 'after_'), ARRAY_FILTER_USE_KEY))) ?>">
    <header class="sx-talk-window__head">
        <div class="sx-talk-window__brand"><?= $brand ?></div>
        <?php if ($helper) : ?><div class="sx-talk-window__helper" data-helper-bar aria-hidden="true"><strong><?= Html::encode($helper['name'] ?? '') ?></strong></div><?php endif; ?>
        <p><?= $e('notice') ?></p>
        <button type="button" class="sx-talk-window__tool" data-drop hidden><?= Composer::icon('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13') ?><span>Удалить разговор</span></button>
        <button type="button" class="sx-talk-window__tool" data-close><?= Composer::icon('M6 6l12 12M18 6L6 18') ?><span>Закрыть</span></button>
    </header>
    <p class="sx-talk-window__alert" role="alert" data-alert hidden></p>
    <p class="sx-ai-visually-hidden" role="status" data-status></p>
    <div class="sx-talk-window__tabs" role="group" aria-label="Что показать" data-tabs hidden><button type="button" data-tab="talk" aria-pressed="true">Разговор</button><button type="button" data-tab="list" aria-pressed="false">Что получилось<span class="sx-talk-window__count" data-count hidden></span></button></div>

    <div class="sx-talk-window__work" data-work>
        <section class="sx-talk-window__talk" data-part="talk" aria-label="Разговор">
            <div class="sx-talk-window__opening" data-opening tabindex="-1" hidden><p class="sx-ai-working"><?= $e('opening') ?></p></div>
            <div class="sx-talk-window__log" data-scroll tabindex="0">
                <div class="sx-talk-window__hello" data-begin><?php if ($helper) : ?><div class="sx-talk-window__figure" data-helper aria-hidden="true"><?= $helper['figure'] ?? '' ?></div><?php endif; ?><h2 id="sx-talk-title" tabindex="-1"><?= $e('title') ?></h2><p><?= $e('hello') ?></p></div>
                <div role="log" aria-live="polite" data-log></div>
            </div>
            <div class="sx-talk-window__composer" data-composer>
                <p class="sx-talk-window__small sx-ai-working" data-looking role="status" hidden></p>
                <div class="sx-talk-window__options" data-options></div>
                <button type="button" class="sx-talk-window__main sx-talk-window__create sx-talk-window__here" data-create hidden><?= $e('create') ?></button>
                <form class="sx-ai-box" data-say novalidate>
                    <div class="sx-ai-attached-list" data-files></div>
                    <input type="file" data-pick multiple hidden tabindex="-1" accept="image/jpeg,image/png,image/webp,image/gif,.pdf,.docx,.xlsx,.txt">
                    <div class="sx-ai-box-row"><?= Composer::attach($w['files'], ['data-attach' => '', 'hidden' => true]) . Composer::editor($w['first'], $w['placeholder'], ['id' => 'sx-talk-text', 'class' => 'ym-disable-keys', 'data-next' => 'Ваш ответ'] + ($ask === 'send' ? ['aria-describedby' => 'sx-talk-line'] : [])) . Composer::mic('sx-talk-mic') . Composer::send('sx-talk-say') ?></div>
                </form>
                <div class="sx-talk-window__start" data-begin>
                    <?php if ($ask === 'check') : ?><div class="sx-talk-window__consent"><input type="checkbox" id="sx-talk-agree"><label for="sx-talk-agree"><?= $talkConsent ?></label></div><?php else : ?><p class="sx-talk-window__line" id="sx-talk-line"><?= $line ?></p><?php endif; ?>
                </div>
                <p class="sx-talk-window__small sx-talk-window__privacy" data-privacy><?= $e('privacy') . (Talk::takesFiles() ? ' <span data-begin>' . $e('privacy_files') . '</span>' : '') ?></p>
                <div class="sx-talk-window__start" data-begin>
                    <button type="button" class="sx-talk-window__link" data-plain><?= $e('plain') ?></button>
                </div>
            </div>
        </section>
        <section class="sx-talk-window__list" data-part="list" aria-label="Что получилось" inert>
            <div class="sx-talk-window__scroll" tabindex="-1">
            <div data-got>
                <h3>Что получилось</h3>
                <p class="sx-talk-window__small" data-missing></p>
                <dl data-rows></dl>
                <dl data-filed></dl>
            </div>
            <form class="sx-talk-window__send" id="sx-talk-send" data-send novalidate hidden>
                <button type="button" class="sx-talk-window__link sx-talk-window__back" data-back>К списку</button>
                <h3 data-step tabindex="-1"></h3>
                <p class="sx-talk-window__small" data-step-words></p>
                <p class="sx-talk-window__reason" data-reason hidden></p>
                <div class="sx-talk-window__field" data-own hidden><label for="sx-talk-own">Ваши сообщения</label><textarea class="ym-disable-keys" id="sx-talk-own" name="text" rows="6" maxlength="42000"></textarea></div>
                <div class="sx-talk-window__field"><label for="sx-talk-name">Как вас зовут</label><input class="ym-disable-keys" id="sx-talk-name" name="name" maxlength="100" autocomplete="name"></div>
                <p class="sx-talk-window__reason" data-person hidden><span data-who></span> <button type="button" class="sx-talk-window__link" data-switch>Войти под другим именем</button></p>
                <div class="sx-talk-window__field" data-contact><label for="sx-talk-phone">Телефон или почта: хватит одного</label><input class="ym-disable-keys" id="sx-talk-phone" type="tel" name="phone" maxlength="40" autocomplete="tel" placeholder="+7 900 000-00-00"></div>
                <div class="sx-talk-window__field" data-contact><label class="sx-talk-window__hidden" for="sx-talk-email">Почта</label><input class="ym-disable-keys" id="sx-talk-email" type="email" name="email" maxlength="120" autocomplete="email" placeholder="Почта"></div>
                <div class="sx-talk-window__consent"><input type="checkbox" id="sx-talk-agree-send" name="consent"><label for="sx-talk-agree-send"><?= $sendConsent ?></label></div>
                <p class="sx-talk-window__small" data-goes></p>
            </form>
            </div>
            <div class="sx-talk-window__foot sx-talk-window__buttons">
                <p class="sx-talk-window__soon" data-soon><?= $e('soon') ?></p>
                <button type="button" class="sx-talk-window__main sx-talk-window__create" data-create hidden><?= $e('create') ?></button>
                <p class="sx-talk-window__gap" data-gap hidden></p>
                <button type="button" class="sx-talk-window__link" data-early><?= $e('early') ?></button>
                <button type="submit" form="sx-talk-send" class="sx-talk-window__main" data-submit hidden><?= $e('create') ?></button><button type="button" class="sx-talk-window__link" data-swap hidden>Без входа, оставлю телефон или почту</button>
            </div>
        </section>
    </div>

    <div class="sx-talk-window__thanks" data-thanks tabindex="-1" hidden>
        <?= $thanks ?>

        <div class="sx-talk-window__after">
            <?php // Where the answer goes: the bots of the CRM, then the mail. A link of a bot is the key to the deal: it is never in the page, talk.js puts it on for the press only. ?>
            <section data-chats hidden>
                <h3 data-chats-title><?= $e('after_title') ?></h3>
                <p class="sx-talk-window__small"><?= $e('after_chats') ?></p>
                <ul class="sx-talk-window__bots" data-bots></ul>
                <p class="sx-talk-window__small sx-talk-window__camera"><?= $e('after_camera') ?></p>
            </section>
            <form class="sx-talk-window__mail" data-mail novalidate hidden>
                <label for="sx-talk-mail"></label>
                <input class="ym-disable-keys" id="sx-talk-mail" type="email" name="email" maxlength="120" autocomplete="email" placeholder="Почта"><button type="submit" class="sx-talk-window__quiet"><?= $e('after_save') ?></button>
            </form>
            <p class="sx-talk-window__small" data-answer hidden></p>
            <p class="sx-talk-window__buttons"><button type="button" class="sx-talk-window__link" data-close><?= $e('after_close') ?></button><button type="button" class="sx-talk-window__link" data-another hidden><?= $e('after_another') ?></button></p>
        </div>
    </div>
</dialog>
