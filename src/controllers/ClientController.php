<?php

declare(strict_types=1);

namespace skeeks\cms\ai\client\controllers;

use skeeks\cms\ai\client\Client;
use skeeks\cms\ai\client\Crm;
use skeeks\cms\ai\client\Refusal;
use skeeks\cms\ai\client\Session;
use skeeks\cms\ai\client\window\ClientWindow;
use Yii;
use yii\web\Controller;
use yii\web\NotFoundHttpException;
use yii\web\Response;

/**
 * The way of a browser to SkeekS AI: signing in and out and the operations of the chat. A browser speaks only to this site; the key of
 * the person is added here and never leaves the server.
 *
 *   GET  /ai/login          to the CRM's own screens; ?window=… — in a small window (assets/login.js)
 *   GET  /ai/return         back from them: to the page of the site or, in the small window, to the word for the page that waits
 *   GET  /ai/phone          to the CRM's page «Подтвердить телефон» and back from it (?how=…)
 *   POST /ai/logout
 *   GET|POST /ai/api/<operation>?profile=…   an operation of OPERATIONS, answered as the CRM answers (docs/client-api.md of cms-ai-service)
 */
final class ClientController extends Controller
{
    /**
     * operation => [method, parameters of the address let through]. What is not here is not passed, whatever the CRM learns to do. An
     * address, a method or a header never comes from the browser.
     */
    public const OPERATIONS = [
        'profiles' => ['GET', []], 'request' => ['POST', []], 'terms' => ['POST', []],
        'sidebar' => ['GET', ['recent']], 'search' => ['GET', ['q']], 'new' => ['GET', ['project']], 'chat' => ['GET', ['chat']], 'events' => ['GET', ['chat', 'after']], 'usage' => ['GET', ['chat']],
        'attachment' => ['GET', ['chat', 'id']],
        'message' => ['POST', []], 'steer' => ['POST', []], 'cancel' => ['POST', []], 'confirm' => ['POST', []], 'reject' => ['POST', []], 'approval' => ['POST', []], 'memory-save' => ['POST', []], 'memory-dismiss' => ['POST', []], 'brief-save' => ['POST', []], 'brief-build' => ['POST', []],
        'revert-plan' => ['GET', ['chat', 'message']], 'revert' => ['POST', []], 'rename' => ['POST', []], 'pin' => ['POST', []], 'move' => ['POST', []], 'delete' => ['POST', []], 'left' => ['GET', []], 'left-delete' => ['POST', []],
        'files' => ['GET', ['chat', 'project']], 'file' => ['GET', ['chat', 'project', 'path']], 'archive' => ['GET', ['chat', 'project', 'path']], 'diff' => ['GET', ['chat', 'path']],
        'file-upload' => ['POST', ['chat', 'project', 'path', 'expect']], 'file-delete' => ['POST', []], 'file-transfer' => ['POST', []], 'file-refresh' => ['POST', []], 'file-dismiss' => ['POST', []],
        'file-save' => ['POST', []], 'trash' => ['GET', ['project']], 'trash-files' => ['POST', []], 'trash-restore' => ['POST', []],
        'projects' => ['GET', ['state']], 'project' => ['GET', ['project']], 'project-chats' => ['GET', ['project', 'offset']], 'project-people' => ['GET', ['project', 'q']],
        'project-settings' => ['GET', ['project']], 'project-sites' => ['GET', ['q']],
        'project-create' => ['POST', []], 'project-update' => ['POST', []], 'project-archive' => ['POST', []], 'project-unarchive' => ['POST', []], 'project-delete' => ['POST', []],
        'project-restore' => ['POST', []], 'project-member-add' => ['POST', []], 'project-member-remove' => ['POST', []], 'project-site' => ['POST', []], 'project-settings-save' => ['POST', []],
    ];
    /** Operations answered with bytes. */
    private const FILES = ['file', 'archive', 'attachment'];
    /** The only things a browser may show by an address of this site; the rest is saved. */
    private const IMAGES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    private const BODY = 262144;
    private const UPLOAD = 52428800;

    /** Checked here by the header (own()): Yii would read a file of 50 MB into memory looking for its field. */
    public $enableCsrfValidation = false;
    public $layout = false;

    public function beforeAction($action)
    {
        if (!Client::ready()) {
            throw new NotFoundHttpException();
        }
        Yii::$app->response->headers->set('Cache-Control', 'no-store')->set('X-Content-Type-Options', 'nosniff')->set('Referrer-Policy', 'no-referrer');
        return parent::beforeAction($action);
    }

    public function actionLogin()
    {
        if (!Yii::$app->request->isGet) {
            throw new NotFoundHttpException();
        }
        // The word is only given back to the page that has asked, inside this browser.
        $window = Yii::$app->request->get('window');
        $key = is_string($window) && preg_match('/^[0-9a-f]{32}$/D', $window) ? $window : '';
        $modal = $key !== '' && Yii::$app->request->get('modal') === '1';
        $start = Session::start($modal ? 'modal:' . $key : $key);
        $url = Crm::authorizeUrl($start['state'], $start['verifier']);
        if ($modal) {
            $url .= '&sx_modal=' . $key . '&theme=' . (Yii::$app->request->get('theme') === 'dark' ? 'dark' : 'light');
        }
        return $this->redirect($url);
    }

    public function actionReturn()
    {
        $request = Yii::$app->request;
        $text = static fn(string $name): string => is_string($v = $request->get($name)) && strlen($v) < 2000 ? $v : '';
        // A cross-site redirect inside an iframe can arrive without SameSite=Lax cookies.
        // Retry from our own document once, before consuming state. No code goes to the parent.
        if ($request->isGet && $request->headers->get('Sec-Fetch-Dest') === 'iframe'
            && $request->get('resume') === null && $request->headers->get('Sec-Fetch-Site') !== 'same-origin') {
            $nonce = Yii::$app->security->generateRandomString(24);
            $response = Yii::$app->response;
            $response->headers->set('Content-Security-Policy', "default-src 'none'; script-src 'nonce-$nonce'; frame-ancestors 'self'; base-uri 'none'");
            $response->content = '<!doctype html><script nonce="' . $nonce . '">const u=new URL(location.href);u.searchParams.set("resume","1");location.replace(u.href)</script>';
            return $response;
        }
        $start = $request->isGet ? Session::started($text('state')) : null;
        // Not the answer to a sign-in begun in this browser: a link somebody else has sent must not sign a person into another account.
        if ($start === null) {
            return $this->back('failed');
        }
        // How it was begun is known from the start, not from the address.
        $window = $start['window'];
        if ($start['late']) {
            return $this->back('late', $window);
        }
        if ($text('error') !== '' || $text('code') === '') {
            return $this->back($text('error') === 'access_denied' ? 'denied' : 'failed', $window);
        }
        try {
            $keys = Crm::token(['grant_type' => 'authorization_code', 'code' => $text('code'), 'redirect_uri' => Client::returnUrl(), 'code_verifier' => $start['verifier']]);
        } catch (Refusal $e) {
            return $this->back('down', $window);
        }
        if ($keys['status'] !== 200 || !is_string($keys['json']['access_token'] ?? null) || !is_string($keys['json']['refresh_token'] ?? null)) {
            Yii::warning('SkeekS AI: вход не завершён, CRM ответила ' . $keys['status'] . ($keys['status'] === 401 ? ' — проверьте секрет сайта' : ''), self::class);
            return $this->back('failed', $window);
        }
        // Signed in over an open session: its keys are of no use to anybody now.
        if (($old = Session::access()) !== null) {
            try {
                Crm::operation($old, 'logout', [], '{}');
            } catch (Refusal $e) {
                // They end by themselves.
            }
        }
        Session::open($keys['json']);
        return $this->back('in', $window);
    }

    /**
     * «Подтвердить телефон»: the page is the CRM's, codes are protected there. The number of the person only lets that page say that the browser is
     * signed in to the CRM as somebody else. The answer in the address opens nothing: the chat asks the CRM anew.
     */
    public function actionPhone()
    {
        $request = Yii::$app->request;
        $text = static fn(string $name, string $pattern): string => is_string($v = $request->get($name)) && preg_match($pattern, $v) ? $v : '';
        $window = $text('window', '/^[0-9a-f]{32}$/D');
        if (($how = $text('how', '/^(phone|closed)$/D')) !== '') {
            return $window === '' ? $this->redirect('/') : $this->back($how, $window);
        }
        if (!ClientWindow::signedIn()) {
            return $this->redirect('/ai/login');
        }
        return $this->redirect(Client::crm() . '/ai-phone?' . http_build_query(array_filter(['person' => $text('person', '/^[1-9][0-9]{0,9}$/D'), 'window' => $window])));
    }

    /** «Выйти»: the keys in the CRM first, then the session here. The CRM is silent — the session is over anyway, the window says so. */
    public function actionLogout()
    {
        return $this->answer(function (): array {
            $this->own('POST');
            $revoked = true;
            try {
                if (Session::access() !== null) {
                    $revoked = in_array(Session::call(static fn(string $key): array => Crm::operation($key, 'logout', [], '{}'))['status'], [200, 401], true);
                }
            } catch (Refusal $e) {
                $revoked = $e->reason === Refusal::LOGIN;
            }
            Session::close();
            return [200, ['ok' => true, 'revoked' => $revoked]];
        });
    }

    public function actionApi(string $op)
    {
        return $this->answer(function () use ($op) {
            [$method, $names] = self::OPERATIONS[$op] ?? throw new Refusal(404, 'not_found', 'Нет такой операции.');
            $this->own($method);
            $query = $this->query(array_merge($names, ['profile']));
            if ($method === 'GET') {
                $sink = in_array($op, self::FILES, true) ? tmpfile() : null;
                $answer = Session::call(static fn(string $key): array => Crm::operation($key, $op, $query, null, $sink));
                return $sink && $answer['status'] === 200 ? $this->file($answer['headers'], $sink) : $this->json($answer);
            }
            $length = (int)Yii::$app->request->headers->get('Content-Length');
            if ($op === 'file-upload') {
                if ($length > self::UPLOAD) {
                    throw new Refusal(413, 'too_large', 'Файл больше 50 МБ — такой файл в проект не загружается.');
                }
                return $this->json(Session::call(static fn(string $key): array => Crm::operation($key, $op, $query, fopen('php://input', 'rb'), null, $length)));
            }
            $body = $op === 'message' && !empty($_FILES['files']) ? $this->form() : $this->body($op, $length);
            return $this->json(Session::call(static fn(string $key): array => Crm::operation($key, $op, $query, $body)));
        });
    }

    // ---------- what comes from the browser ----------

    /** The request is of this site's own page: the method, the token of the page in a header, and the browser's word about where it is from. */
    private function own(string $method): void
    {
        $request = Yii::$app->request;
        $from = $request->headers->get('Sec-Fetch-Site');
        if ($request->method !== $method) {
            throw new Refusal(405, 'method', 'Метод не подходит для этой операции.');
        }
        if (($from !== null && !in_array($from, ['same-origin', 'none'], true)) || ($method !== 'GET' && !$request->validateCsrfToken((string)$request->headers->get('X-CSRF-Token')))) {
            throw new Refusal(403, 'csrf', 'Страница устарела. Обновите её и повторите.');
        }
    }

    private function query(array $names): array
    {
        $result = [];
        foreach ($names as $name) {
            $value = Yii::$app->request->get($name);
            if ($value === null || $value === '') {
                continue;
            }
            if (!is_string($value) || strlen($value) > 4000) {
                throw new Refusal(400, 'bad_request', 'Некорректный запрос.');
            }
            $result[$name] = $value;
        }
        return $result;
    }

    private function body(string $op, int $length): string
    {
        $raw = $length > self::BODY ? throw new Refusal(413, 'too_large', 'Запрос слишком большой.') : (string)Yii::$app->request->rawBody;
        $data = $raw === '' ? [] : json_decode($raw, true, 32);
        if (!is_array($data)) {
            throw new Refusal(400, 'bad_request', 'Некорректный запрос.');
        }
        if ($op === 'request') {
            // Which document the person has agreed to is this site's word, not the page's.
            $data['consent'] = ['accepted' => ($data['consent']['accepted'] ?? null) === true] + Client::consent();
        }
        return json_encode($data ?: new \stdClass(), JSON_UNESCAPED_UNICODE);
    }

    /** A message with files: the fields as they are, the files from where PHP has put them. */
    private function form(): array
    {
        $files = $_FILES['files'];
        $count = is_array($files['name'] ?? null) ? count($files['name']) : 0;
        $data = is_string($_POST['data'] ?? null) ? $_POST['data'] : '';
        if ($count < 1 || $count > 4 || strlen($data) > self::BODY || !is_array(json_decode($data, true, 32))) {
            throw new Refusal(400, 'bad_request', $count > 4 ? 'Можно приложить до четырёх файлов.' : 'Некорректный запрос.');
        }
        $form = ['data' => $data];
        for ($i = 0; $i < $count; $i++) {
            if ($files['error'][$i] !== UPLOAD_ERR_OK || !is_uploaded_file($files['tmp_name'][$i])) {
                throw new Refusal(400, 'bad_request', in_array($files['error'][$i], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 'Проверьте вложения: до 4 файлов, каждый до 25 МБ.' : 'Файл не получен, приложите его ещё раз.');
            }
            $form["files[$i]"] = new \CURLFile($files['tmp_name'][$i], 'application/octet-stream', str_replace(["\r", "\n", "\0"], '', (string)$files['name'][$i]));
        }
        return $form;
    }

    // ---------- what goes back ----------

    /** @param string $window the word of the page that waits for the small window, '' — the sign-in went in the page itself */
    private function back(string $how, string $window = ''): Response
    {
        if ($window === '') {
            return $this->redirect('/?ai=' . $how);
        }
        $nonce = Yii::$app->security->generateRandomString(24);
        $response = Yii::$app->response;
        $modal = str_starts_with($window, 'modal:');
        $ancestors = $modal ? "'self'" : "'none'";
        $response->headers->set('Content-Security-Policy', "default-src 'none'; style-src 'nonce-$nonce'; script-src 'nonce-$nonce'; base-uri 'none'; form-action 'none'; frame-ancestors $ancestors")
            ->set('X-Frame-Options', $modal ? 'SAMEORIGIN' : 'DENY')->set('X-Robots-Tag', 'noindex');
        $response->format = Response::FORMAT_HTML;
        // The content, not the data: counters of the site are added to the data.
        $response->content = $this->renderFile(dirname(__DIR__) . '/window/return.php', ['nonce' => $nonce, 'how' => $how, 'window' => $window, 'notice' => ClientWindow::WORDS[$how] ?? null]);
        return $response;
    }

    private function answer(callable $operation): Response
    {
        $response = Yii::$app->response;
        $response->format = Response::FORMAT_JSON;
        try {
            $done = $operation();
            if ($done instanceof Response) {
                return $done;
            }
            [$response->statusCode, $response->data] = $done;
        } catch (Refusal $e) {
            $response->statusCode = $e->status;
            $response->data = ['error' => $e->getMessage(), 'code' => $e->reason];
        }
        return $response;
    }

    /** The CRM's answer as it is; a page of an error or of maintenance instead of JSON is «not answering». */
    private function json(array $answer): array
    {
        $data = json_decode($answer['body'], true);
        if (!is_array($data) || $answer['status'] < 200 || $answer['status'] > 599 || in_array($answer['status'], [301, 302, 303, 307, 308], true)) {
            throw Refusal::down();
        }
        return [$answer['status'], $data];
    }

    /** Bytes of a file: nothing of it runs at an address of this site. @param resource $sink */
    private function file(array $headers, $sink): Response
    {
        $response = Yii::$app->response;
        $mime = strtolower(trim(explode(';', $headers['content-type'] ?? '')[0]));
        $disposition = $headers['content-disposition'] ?? 'attachment';
        $image = in_array($mime, self::IMAGES, true) && str_starts_with($disposition, 'inline');
        $response->format = Response::FORMAT_RAW;
        $response->headers->set('Content-Type', $image || $mime === 'application/zip' ? $mime : 'application/octet-stream')
            ->set('Content-Disposition', $image ? $disposition : preg_replace('/^inline/', 'attachment', $disposition))
            ->set('Content-Security-Policy', "default-src 'none'; sandbox")->set('Cross-Origin-Resource-Policy', 'same-origin')
            ->set('Content-Length', (string)fstat($sink)['size']);
        if (preg_match('/^[0-9a-f]{64}$/D', $headers['x-skeeks-ai-sha'] ?? '')) {
            $response->headers->set('X-Skeeks-AI-Sha', $headers['x-skeeks-ai-sha']);
        }
        rewind($sink);
        $response->stream = $sink;
        return $response;
    }
}
