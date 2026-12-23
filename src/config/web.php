<?php

use skeeks\cms\ai\client\Bootstrap;
use skeeks\cms\ai\client\controllers\ClientController;

return [
    'bootstrap'     => [Bootstrap::class],
    'controllerMap' => ['ai-site' => ClientController::class],
];
