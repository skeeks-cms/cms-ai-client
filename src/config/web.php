<?php

use skeeks\cms\ai\client\Bootstrap;
use skeeks\cms\ai\client\controllers\ClientController;
use skeeks\cms\ai\client\controllers\TalkController;

return [
    'bootstrap'     => [Bootstrap::class],
    'controllerMap' => ['ai-site' => ClientController::class, 'ai-talk' => TalkController::class],
];
