<?php

use yii\helpers\Html;
use yii\helpers\Json;

/**
 * The end of a sign-in in the small window: tells the page that waits and closes. No keys, codes or words about the person are here.
 *
 * @var string $nonce
 * @var string $how in | phone — a telephone is confirmed | closed — the person has turned back from it | denied | failed | late | down
 * @var string $window the word of the page that waits
 * @var string|null $notice
 */
$in = in_array($how, ['in', 'phone'], true);
$title = ['in' => 'Вы вошли', 'phone' => 'Телефон подтверждён', 'closed' => 'Телефон не подтверждён'][$how] ?? 'Вход не завершён';
$notice ??= $how === 'closed' ? 'Вернитесь на страницу с чатом: набранный текст там.' : null;
?><!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title><?= $title ?></title>
<style nonce="<?= $nonce ?>">
:root{color-scheme:light;--bg:#fff;--text:#17202a;--muted:#5b6875;--line:#dbe3e8}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){color-scheme:dark;--bg:#0d1118;--text:#edf1f5;--muted:#9aa7b5;--line:#29323f}}
:root[data-theme=dark]{color-scheme:dark;--bg:#0d1118;--text:#edf1f5;--muted:#9aa7b5;--line:#29323f}
body{margin:0;min-height:100vh;display:grid;place-content:center;padding:1.5rem;box-sizing:border-box;background:var(--bg);color:var(--text);font:1rem/1.55 Nunito,"Segoe UI",system-ui,sans-serif;text-align:center}
h1{margin:0 0 .5rem;font-size:1.4rem}p{margin:0 0 1.25rem;max-width:24rem;color:var(--muted)}
button,a{display:inline-block;margin:.25rem;padding:.65rem 1.25rem;border:1px solid var(--line);border-radius:.7rem;background:none;color:inherit;font:inherit;font-weight:700;text-decoration:none;cursor:pointer}
button{border-color:transparent;background:var(--text);color:var(--bg)}
:focus-visible{outline:2px solid #0b7480;outline-offset:2px}
</style>
<script nonce="<?= $nonce ?>">try{const t=localStorage.getItem("sx-theme");if(t)document.documentElement.dataset.theme=t;}catch{}</script>
</head>
<body>
<main>
<h1><?= $title ?></h1>
<p><?= Html::encode($in ? 'Обновите страницу с чатом или откройте чат здесь.' : $notice) ?></p>
<button type="button" id="close">Закрыть окно</button><a href="/"><?= $in ? 'Открыть чат здесь' : 'На сайт' ?></a>
</main>
<script nonce="<?= $nonce ?>">
history.replaceState(null,"","/ai/return");
const word=<?= Json::htmlEncode($window) ?>;
document.getElementById("close").onclick=()=>window.close();
if(word.startsWith("modal:") && parent!==window){
 parent.postMessage({type:"sx-login-result",flow:word.slice(6),how:<?= Json::htmlEncode($how) ?>,text:<?= Json::htmlEncode((string)$notice) ?>},location.origin);
}else if("BroadcastChannel" in window){
 const channel=new BroadcastChannel("sx-ai-login");
 channel.onmessage=({data})=>{if(data?.heard===word)window.close();};
 channel.postMessage({window:word,how:<?= Json::htmlEncode($how) ?>,text:<?= Json::htmlEncode((string)$notice) ?>});
}
</script>
</body>
</html>
