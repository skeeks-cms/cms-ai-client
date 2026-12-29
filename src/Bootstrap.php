<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client;

use yii\base\BootstrapInterface;

/** Addresses of the chat, only where it is set up. Everything else of the package waits to be asked. */
final class Bootstrap implements BootstrapInterface
{
    public function bootstrap($app)
    {
        if (!Client::configured()) {
            return;
        }
        $app->urlManager->addRules([
            'ai/<action:login|return|logout|phone>' => 'ai-site/<action>',
            'ai/api/<op:[a-z-]{1,40}>'        => 'ai-site/api',
            'ai/talk/<op:[a-z]{1,10}>'        => 'ai-talk/index',
        ], false);
        // Before anything can fail and be written to a journal with the request.
        Session::capture();
        talk\Talk::capture();
    }
}
