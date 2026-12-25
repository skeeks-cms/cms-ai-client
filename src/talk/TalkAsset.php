<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client\talk;

use yii\web\AssetBundle;

final class TalkAsset extends AssetBundle
{
    public $sourcePath = __DIR__ . '/assets';
    public $css = ['talk.css'];
    public $js = ['talk.js'];
}
