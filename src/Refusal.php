<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client;

/** An answer to the window instead of the CRM's: words for the person and a code for the script. */
final class Refusal extends \RuntimeException
{
    public const LOGIN = 'login';

    public function __construct(public readonly int $status, public readonly string $reason, string $text)
    {
        parent::__construct($text);
    }

    public static function login(): self
    {
        return new self(401, self::LOGIN, 'Войдите снова. Текст в поле сохранится.');
    }

    public static function down(): self
    {
        return new self(503, 'unavailable', 'SkeekS AI сейчас не отвечает. Попробуйте через минуту, текст в поле сохранится.');
    }
}
