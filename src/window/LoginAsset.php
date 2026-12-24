<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client\window;

use yii\web\AssetBundle;

/** The sign-in in a small window, for every page with a link to ClientWindow::loginUrl(). Without it the link works by itself. */
final class LoginAsset extends AssetBundle
{
    public $sourcePath = __DIR__ . '/assets';
    public $js = ['login.js'];
}
