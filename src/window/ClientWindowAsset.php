<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client\window;

use skeeks\cms\ai\client\chat\ChatAsset;
use yii\web\AssetBundle;

/** Scripts and styles of the window of a client. The order matters: client.js gives window.js its host. The directory holds nothing but them: a site may serve it as a link. */
final class ClientWindowAsset extends AssetBundle
{
    public $sourcePath = __DIR__ . '/assets';
    public $css = ['window.css', 'client.css'];
    public $js = ['viewer.js', 'client.js', 'window.js'];
    public $depends = [LoginAsset::class, ChatAsset::class];
}
