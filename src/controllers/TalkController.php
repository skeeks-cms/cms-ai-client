<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client\controllers;

use skeeks\cms\ai\client\Client;
use skeeks\cms\ai\client\Crm;
use skeeks\cms\ai\client\Refusal;
use skeeks\cms\ai\client\talk\Talk;
use Yii;
use yii\web\Controller;
use yii\web\NotFoundHttpException;
use yii\web\Response;

/**
 * POST /ai/talk/<state|say|save|send|drop>, JSON: the talk of a guest (Talk). The page never sees the key of the talk nor the secret of the site;
 * the consents, the terms and the hash of the address are added here. A neighbour's address `*.<this site>` is the same site for a browser, so
 * the Origin must be this very one, and the token of the page is checked besides.
 */
final class TalkController extends Controller
{
    /** operation => what is passed on from the page */
    private const OPERATIONS = ['state' => [], 'say' => ['id', 'text'], 'save' => ['field', 'value'], 'send' => ['name', 'phone', 'email', 'text'], 'drop' => []];
    private const BODY = 131072;
    /** Of one address in ten minutes: requests; keys there are no talks for. How many talks a day, the CRM decides. */
    private const TRIES = 400;
    private const MISSES = 20;

    /** By the header, as in ClientController. */
    public $enableCsrfValidation = false;
    public $layout = false;

    public function actionIndex(string $op)
    {
        if (!Talk::ready() || !isset(self::OPERATIONS[$op])) {
            throw new NotFoundHttpException();
        }
        $response = Yii::$app->response;
        $response->format = Response::FORMAT_JSON;
        $response->headers->set('Cache-Control', 'no-store')->set('X-Content-Type-Options', 'nosniff')->set('Referrer-Policy', 'no-referrer');
        try {
            $this->own();
            return $this->pass($op, $this->body());
        } catch (Refusal $e) {
            $response->statusCode = $e->status;
            return ['error' => $e->getMessage(), 'code' => $e->reason];
        }
    }

    private function pass(string $op, array $body): array
    {
        $ip = (string)Yii::$app->request->userIP;
        $this->tries('all', $ip, self::TRIES, true);
        $this->tries('miss', $ip, self::MISSES, false);
        $key = Talk::key();
        $data = ['op' => $op] + array_intersect_key($body, array_flip(self::OPERATIONS[$op]));
        if ($op === 'state') {
            $answer = Crm::siteTalk($data + ($key !== null ? ['key' => $key] : []));
            if ($key !== null && $answer['talk'] === null) {
                $this->tries('miss', $ip, self::MISSES, true);
                Talk::forget();
            }
            return $answer;
        }
        if ($op === 'say') {
            $begins = ($body['consent'] ?? null) === true;
            if ($key === null && !$begins) {
                throw new Refusal(404, 'gone', 'Разговор закончился: он хранится сутки. Начните новый.');
            }
            $data += ['terms' => Talk::terms(), 'visitor' => Talk::visitor($ip), 'browser' => Talk::browser()] + $this->from($body) + ($begins ? ['consent' => ['accepted' => true] + Talk::consent()] : []);
        }
        if ($op === 'send') {
            if (($body['consent'] ?? null) !== true) {
                throw new Refusal(400, 'consent', 'Без согласия мы не сможем вам ответить.');
            }
            $data['consent'] = ['accepted' => true] + Client::consent();
        }
        if ($key === null && $op !== 'say') {
            throw new Refusal(404, 'gone', 'Разговор закончился: он хранится сутки. Начните новый.');
        }
        $fresh = $key ?? Talk::newKey();
        try {
            $answer = Crm::siteTalk($data + ['key' => $fresh]);
        } catch (Refusal $e) {
            if ($e->status !== 404 || $key === null) {
                throw $e;
            }
            // The cookie has outlived the talk.
            $this->tries('miss', $ip, self::MISSES, true);
            Talk::forget();
            if ($op !== 'say' || !isset($data['consent'])) {
                throw new Refusal(404, 'gone', 'Разговор закончился: он хранится сутки. Начните новый.');
            }
            $fresh = Talk::newKey();
            $answer = Crm::siteTalk($data + ['key' => $fresh]);
        }
        if ($op === 'say') {
            // The cookie of the browser is kept with a refusal too: it is counted by it.
            is_array($answer['talk'] ?? null) ? Talk::keep($fresh) : Talk::forget();
        } elseif ($op === 'send' || $op === 'drop') {
            Talk::forget();
        }
        return $answer;
    }

    private function own(): void
    {
        $request = Yii::$app->request;
        if (!$request->isPost) {
            throw new Refusal(405, 'method', 'Метод не подходит для этой операции.');
        }
        if ($request->headers->get('Origin') !== $request->hostInfo || !$request->validateCsrfToken((string)$request->headers->get('X-CSRF-Token'))) {
            throw new Refusal(403, 'csrf', 'Страница открыта давно. Обновите её и повторите: написанное останется.');
        }
    }

    private function body(): array
    {
        if ((int)Yii::$app->request->headers->get('Content-Length', '0') > self::BODY) {
            throw new Refusal(413, 'too_large', 'Слишком длинно.');
        }
        $body = json_decode((string)file_get_contents('php://input', false, null, 0, self::BODY + 1), true);
        return is_array($body) ? $body : throw new Refusal(400, 'bad_request', 'Обновите страницу и повторите.');
    }

    /** The address of the page, only of this site, and the marks of advertising. */
    private function from(array $body): array
    {
        $page = $body['page'] ?? '';
        $page = is_string($page) && str_starts_with($page, Yii::$app->request->hostInfo . '/') ? mb_substr($page, 0, 1000) : '';
        parse_str((string)parse_url($page, PHP_URL_QUERY), $query);
        // The marks could come with another page of the visit: the SEO module remembers them.
        $query += Yii::$app->has('seo') && Yii::$app->seo->canGetProperty('utms') ? (array)Yii::$app->seo->utms : [];
        return ['page' => strtok($page, '#') ?: '', 'utm' => array_filter(array_intersect_key($query, array_flip(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'])), 'is_string')];
    }

    private function tries(string $what, string $ip, int $limit, bool $count): void
    {
        $name = ['skeeks-ai-talk', $what, Talk::visitor($ip)];
        $tries = (int)Yii::$app->cache->get($name);
        if ($tries >= $limit) {
            throw new Refusal(429, 'limit', 'Слишком много запросов подряд. Повторите через десять минут или оставьте заявку.');
        }
        $count && Yii::$app->cache->set($name, $tries + 1, 600);
    }
}
