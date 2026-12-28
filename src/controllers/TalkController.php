<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client\controllers;

use skeeks\cms\ai\client\Client;
use skeeks\cms\ai\client\Crm;
use skeeks\cms\ai\client\Refusal;
use skeeks\cms\ai\client\Session;
use skeeks\cms\ai\client\talk\Talk;
use Yii;
use yii\web\Controller;
use yii\web\NotFoundHttpException;
use yii\web\Response;

/**
 * POST /ai/talk/<state|say|save|send|drop|look|picture|unfile|mail>, JSON, and /ai/talk/file, a form with one file: the talk of a guest (Talk). The page never sees the key of the talk nor the secret of the site;
 * the consents, the terms and the hash of the address are added here. A neighbour's address `*.<this site>` is the same site for a browser, so
 * the Origin must be this very one, and the token of the page is checked besides.
 *
 * `state` tells who has signed in here (`person`: name, contacts not whole), `send` with `account` goes with that person's key: who he is, only the key says.
 */
final class TalkController extends Controller
{
    /** operation => what is passed on from the page */
    private const OPERATIONS = ['state' => [], 'say' => ['id', 'text', 'files'], 'save' => ['field', 'value'], 'send' => ['name', 'phone', 'email', 'text'], 'drop' => [], 'look' => [], 'picture' => ['n'], 'file' => [], 'unfile' => ['n'], 'mail' => ['email']];
    /** Of «send» by a person who has signed in (`account`: true): his name and, when his account has none, a contact. */
    private const OWN = ['name', 'phone', 'email', 'text'];
    private const BODY = 131072;
    /** With one file; what is allowed of it, the CRM says. */
    private const UPLOAD = 26214400;
    private const FILES = 60;
    /** Of one address in ten minutes: requests; keys there are no talks for. How many talks a day, the CRM decides. */
    private const TRIES = 800;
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
            return $this->pass($op, $op === 'file' ? $this->upload() : $this->body());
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
            return ['files' => Talk::takesFiles() ? $answer['files'] ?? null : null] + Talk::drawn($answer) + ['person' => $answer['talk'] !== null || $answer['on'] === true ? $this->person() : null];
        }
        if ($op === 'file') {
            Talk::takesFiles() || throw new NotFoundHttpException();
            $this->tries('file', $ip, self::FILES, true);
        }
        if ($op === 'say' || $op === 'file') {
            $begins = ($body['consent'] ?? null) === true;
            if ($begins && ($body['asked'] ?? 'check') !== Talk::ask()) {
                // The page was opened when the consent was asked another way: what it has shown is not what would be written down.
                throw new Refusal(403, 'csrf', 'Страница открыта давно. Обновите её и повторите: написанное останется.');
            }
            if ($key === null && !$begins) {
                throw new Refusal(404, 'gone', 'Разговор закончился: он хранится сутки. Начните новый.');
            }
            $data += ['terms' => Talk::terms(), 'visitor' => Talk::visitor($ip), 'browser' => Talk::browser()] + $this->from($body) + ($begins ? ['consent' => Talk::given()] : []) + (($helper = Talk::helper()) ? ['helper' => $helper] : []);
        }
        if ($op === 'send') {
            if (($body['consent'] ?? null) !== true) {
                throw new Refusal(400, 'consent', 'Без согласия мы не сможем вам ответить.');
            }
            $data['consent'] = ['accepted' => true] + Client::consent();
        }
        if ($key === null && $op !== 'say' && $op !== 'file') {
            throw new Refusal(404, 'gone', 'Разговор закончился: он хранится сутки. Начните новый.');
        }
        $fresh = $key ?? Talk::newKey();
        $ask = static fn(string $key): array => $op === 'file' ? Crm::siteTalkFile($data + ['key' => $key], $body['path'], $body['name']) : Crm::siteTalk($data + ['key' => $key]);
        try {
            $answer = $op === 'send' && ($body['account'] ?? null) === true ? $this->sendOwn(array_intersect_key($body, array_flip(self::OWN)) + ['consent' => $data['consent'], 'key' => $fresh])
                : $ask($fresh);
        } catch (Refusal $e) {
            if ($e->status !== 404 || $key === null) {
                throw $e;
            }
            // The cookie has outlived the talk.
            $this->tries('miss', $ip, self::MISSES, true);
            Talk::forget();
            if (!in_array($op, ['say', 'file'], true) || !isset($data['consent'])) {
                throw new Refusal(404, 'gone', 'Разговор закончился: он хранится сутки. Начните новый.');
            }
            $fresh = Talk::newKey();
            $answer = $ask($fresh);
        }
        if ($op === 'say' || $op === 'file') {
            // The cookie of the browser is kept with a refusal too: it is counted by it.
            is_array($answer['talk'] ?? null) ? Talk::keep($fresh) : Talk::forget();
        } elseif ($op === 'send') {
            // The screen after the request is the same for a day more, so the key stays; a CRM that tells nothing of a brief that has been sent — as before.
            $after = $this->after($fresh);
            $after ? Talk::keep($fresh) : Talk::forget();
            return ['talk' => $after] + $answer;
        } elseif ($op === 'drop') {
            Talk::forget();
        }
        return Talk::drawn($answer);
    }

    /** Where the answer goes, for the person who has just sent the brief; the brief is sent whatever becomes of this. */
    private function after(string $key): ?array
    {
        try {
            $talk = Talk::drawn(Crm::siteTalk(['op' => 'state', 'key' => $key]))['talk'];
            return isset($talk['chats']) ? $talk : null;
        } catch (Refusal $e) {
            return null;
        }
    }

    /** Who has signed in here; null — nobody, or the CRM cannot tell now: then there is the form without a sign-in. */
    private function person(): ?array
    {
        if (!Session::exists()) {
            return null;
        }
        try {
            $answer = Session::call(static fn(string $key): array => Crm::operation($key, 'talk-person', [], null));
        } catch (Refusal $e) {
            return null;
        }
        $person = json_decode($answer['body'], true);
        return $answer['status'] === 200 && is_array($person) ? ['name' => (string)($person['name'] ?? ''), 'contacts' => array_values(array_filter((array)($person['contacts'] ?? []), 'is_string'))] : null;
    }

    private function sendOwn(array $data): array
    {
        if (!Session::exists()) {
            throw Refusal::login();
        }
        $answer = Crm::talkAnswer(Session::call(static fn(string $key): array => Crm::operation($key, 'talk-send', [], (string)json_encode($data, JSON_INVALID_UTF8_SUBSTITUTE))));
        if (!Talk::keepsSignIn()) {
            // It was for this only: the next one at this computer must not find somebody else signed in.
            try {
                Session::call(static fn(string $key): array => Crm::operation($key, 'logout', [], '{}'));
            } catch (Refusal $e) {
                // The keys end by themselves.
            }
            Session::close();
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

    /** A form with `file`, `page` and `consent`: the file stays where PHP has put it and goes on from there. */
    private function upload(): array
    {
        $file = $_FILES['file'] ?? null;
        if ((int)Yii::$app->request->headers->get('Content-Length', '0') > self::UPLOAD || in_array($file['error'] ?? null, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
            throw new Refusal(413, 'too_large', 'Файл слишком большой. Уменьшите его или пришлите нам позже.');
        }
        if (!is_array($file) || !is_string($file['tmp_name'] ?? null) || $file['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($file['tmp_name'])) {
            throw new Refusal(400, 'bad_request', 'Файл не загрузился. Повторите ещё раз.');
        }
        $body = ['path' => $file['tmp_name'], 'name' => mb_scrub((string)$file['name'], 'UTF-8'), 'page' => $_POST['page'] ?? '', 'consent' => ($_POST['consent'] ?? '') === '1'] + (isset($_POST['asked']) ? ['asked' => $_POST['asked']] : []);
        // The name of a file is his words: not for a journal.
        $_FILES = $_POST = [];
        return $body;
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
