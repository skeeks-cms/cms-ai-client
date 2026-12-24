<?php
/**
 * The site's side over HTTP, against a CRM of the stand (tests/README.md): the sign-in, foreign answers, renewing of keys at once from
 * several requests, what is passed and what is not, files, signing out, a silent CRM — and that no key is seen anywhere.
 *
 *   php tests/site-http.php '{"anna":1,"boris":2,"vera":3,"out":4}'   in the php container of the site's stand
 *
 * SITE, SITE_HOST — where the site is; CRM, CRM_HOST — the same of the CRM. People are signed in to the CRM by its stand-only /site?id=.
 */

declare(strict_types=1);

$ids = json_decode($argv[1] ?? '{}', true);
$site = getenv('SITE') ?: 'http://nginx';
$siteHost = getenv('SITE_HOST') ?: 'localhost:8085';
$crm = getenv('CRM') ?: 'http://host.docker.internal:18297';
$crmHost = getenv('CRM_HOST') ?: '127.0.0.1:18297';
require '/app/config/common/params.php';
$db = new PDO('mysql:host=db;dbname=skeeks_ai_local', 'skeeks', 'skeeks');
$n = 0;
$ok = static function (bool $condition, string $what) use (&$n): void {
    if (!$condition) {
        throw new RuntimeException('FAILED: ' . $what);
    }
    echo 'ok ' . ++$n . " — $what\n";
};
$seen = '';
$handle = static function (string $base, string $host, string $method, string $path, array $headers, $body, ?string $jar) {
    $curl = curl_init($base . $path);
    curl_setopt_array($curl, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_HEADER => true, CURLOPT_TIMEOUT => 90, CURLOPT_HTTPHEADER => array_merge(["Host: $host", 'Expect:'], $headers)]
        + ($body !== null ? [CURLOPT_POSTFIELDS => $body] : []) + ($jar ? [CURLOPT_COOKIEJAR => $jar, CURLOPT_COOKIEFILE => $jar] : []));
    return $curl;
};
$read = static function ($curl, $raw) use (&$seen): array {
    $size = (int)curl_getinfo($curl, CURLINFO_HEADER_SIZE);
    $lines = [];
    foreach (explode("\r\n", substr((string)$raw, 0, $size)) as $line) {
        if (str_contains($line, ':')) {
            [$name, $value] = explode(':', $line, 2);
            $lines[strtolower(trim($name))][] = trim($value);
        }
    }
    $body = substr((string)$raw, $size);
    return ['status' => (int)curl_getinfo($curl, CURLINFO_RESPONSE_CODE), 'headers' => $lines, 'body' => $body, 'json' => json_decode($body, true)];
};
$http = static function (string $base, string $host, string $method, string $path, array $headers = [], $body = null, ?string $jar = null) use ($handle, $read, &$seen, $site): array {
    $curl = $handle($base, $host, $method, $path, $headers, $body, $jar);
    $raw = curl_exec($curl);
    $answer = $read($curl, $raw);
    curl_close($curl);
    if ($base === $site) {
        $seen .= $raw;
    }
    return $answer;
};
$jar = static fn(): string => tempnam(sys_get_temp_dir(), 'site-');
$token = [];
/** An operation as the window calls it. */
$api = static function (string $cookies, string $op, array $query = [], $data = null, array $more = []) use ($http, $site, $siteHost, &$token): array {
    $post = $data !== null;
    $headers = $post ? ['X-CSRF-Token: ' . ($token[$cookies] ?? '')] : [];
    if (is_array($data) && !$more) {
        $headers[] = 'Content-Type: application/json';
        $data = json_encode($data ?: new stdClass());
    }
    return $http($site, $siteHost, $post ? 'POST' : 'GET', '/ai/api/' . $op . ($query ? '?' . http_build_query($query) : ''), array_merge($headers, array_filter($more, 'is_string')), $data, $cookies);
};
$page = static function (string $cookies) use ($http, $site, $siteHost, &$token): array {
    $answer = $http($site, $siteHost, 'GET', '/', [], null, $cookies);
    $token[$cookies] = preg_match('/name="csrf-token" content="([^"]+)"/', $answer['body'], $m) ? html_entity_decode($m[1]) : '';
    return $answer;
};
/** From «Войти» to the address the CRM sends the person back to. */
$agree = static function (string $cookies, int $user, string $decision = 'allow', string $login = '/ai/login') use ($http, $site, $siteHost, $crm, $crmHost, $jar): string {
    $there = $jar();
    $http($crm, $crmHost, 'GET', '/site?id=' . $user, [], null, $there);
    $start = $http($site, $siteHost, 'GET', $login, [], null, $cookies);
    $url = preg_replace('~^https?://[^/]+~', '', $start['headers']['location'][0]);
    $screen = $http($crm, $crmHost, 'GET', $url, [], null, $there);
    preg_match_all('~<input type="hidden" name="([^"]+)" value="([^"]*)"~', $screen['body'], $m, PREG_SET_ORDER);
    $fields = ['decision' => $decision];
    foreach ($m as $one) {
        $fields[$one[1]] = html_entity_decode($one[2], ENT_QUOTES);
    }
    // For an address of this computer the consent is remembered, then there is no screen.
    $done = isset($screen['headers']['location']) ? $screen : $http($crm, $crmHost, 'POST', $url, [], http_build_query($fields), $there);
    return preg_replace('~^https?://[^/]+~', '', $done['headers']['location'][0] ?? '');
};
$signIn = static function (int $user) use ($agree, $http, $site, $siteHost, $jar, $page): string {
    $cookies = $jar();
    $page($cookies);
    $http($site, $siteHost, 'GET', $agree($cookies, $user), [], null, $cookies);
    $page($cookies);
    return $cookies;
};
$cookie = static function (string $cookies, string $name): string {
    return preg_match('/\t' . $name . '\t(\S+)/', (string)file_get_contents($cookies), $m) ? $m[1] : '';
};
/** The row of the session in the site's table: Yii signs a cookie, the number is the second word of 64 signs in it. */
$row = static function (string $signed) use ($db) {
    preg_match_all('/[0-9a-f]{64}/', urldecode($signed), $m);
    if (count($m[0]) !== 2) {
        throw new RuntimeException('FAILED: the number of the session is not found in the cookie');
    }
    return $db->query('SELECT data FROM cms_ai_client_session WHERE id = ' . $db->quote(hash('sha256', $m[0][1])))->fetchColumn();
};
$code = 0;
try {
    $from = (int)$db->query('SELECT MAX(id) FROM log_db_target')->fetchColumn();
    $crmDb = getenv('CRM_DB') ? new PDO(getenv('CRM_DB'), 'skeeks', 'skeeks') : null;
    // ---------- the sign-in ----------
    $a = $jar();
    $page($a);
    $ok($api($a, 'profiles')['json']['code'] === 'login', 'a guest is told to sign in');
    $back = $agree($a, $ids['anna']);
    $ok(str_starts_with($back, '/ai/return?') && str_contains($back, 'code='), 'the CRM sends the person back with a code');
    $stranger = $jar();
    $other = $http($site, $siteHost, 'GET', $back, [], null, $stranger);
    $ok(str_ends_with($other['headers']['location'][0], '?ai=failed') && $cookie($stranger, 'sx_ai') === '', 'the answer opened in another browser signs nobody in');
    $begun = $jar();
    $http($site, $siteHost, 'GET', '/ai/login', [], null, $begun);
    $other = $http($site, $siteHost, 'GET', $back, [], null, $begun);
    $ok(str_ends_with($other['headers']['location'][0], '?ai=failed') && $cookie($begun, 'sx_ai') === '', 'nor in a browser that has begun its own sign-in: a foreign state');
    $kept = file_get_contents($a);
    $in = $http($site, $siteHost, 'GET', $back, [], null, $a);
    $ok(str_ends_with($in['headers']['location'][0], '?ai=in') && strlen($cookie($a, 'sx_ai')) > 60, 'the right browser is signed in');
    $set = implode("\n", $in['headers']['set-cookie']);
    $ok(preg_match('/sx_ai=[^;]+;[^\n]*HttpOnly; SameSite=Lax/', $set) === 1, 'the cookie is closed to scripts and to other sites');
    $page($a);
    $again = $jar();
    file_put_contents($again, $kept);
    $replay = $http($site, $siteHost, 'GET', $back, [], null, $again);
    $ok(str_ends_with($replay['headers']['location'][0], '?ai=failed') && $cookie($again, 'sx_ai') === '', 'the same code a second time — refused, even with the former cookies');
    // The CRM answers a repeated code by closing what it gave for it: the person signs in anew.
    $a = $signIn($ids['anna']);
    // On a stand the consent once given is remembered: this person is asked anew.
    $crmDb && $crmDb->exec('DELETE FROM cms_oauth_consent WHERE cms_user_id = ' . (int)$ids['boris']);
    $no = $jar();
    $page($no);
    $answer = $http($site, $siteHost, 'GET', $agree($no, $ids['boris'], 'deny'), [], null, $no);
    $ok(str_ends_with($answer['headers']['location'][0] ?? '', '?ai=denied'), '«Отказать» at the CRM is told apart');
    $first = $cookie($a, 'sx_ai');
    $ok(is_string($row($first)), 'the session is in the table under the hash of its number');
    $answer = $http($site, $siteHost, 'GET', $to = $agree($a, $ids['anna']), [], null, $a);
    $ok(str_ends_with($answer['headers']['location'][0] ?? '', '?ai=in'), 'signed in once more' . ($answer['status'] === 302 ? '' : ' ' . $answer['status'] . ' ' . substr($to, 0, 40)));
    $ok($cookie($a, 'sx_ai') !== $first && $row($first) === false, 'every sign-in gives a new number of the session');
    $page($a);

    // ---------- the sign-in in a small window ----------
    $word = bin2hex(random_bytes(16));
    $w = $jar();
    $page($w);
    $to = $agree($w, $ids['boris'], 'allow', '/ai/login?window=' . $word);
    $end = $http($site, $siteHost, 'GET', $to, [], null, $w);
    parse_str((string)parse_url($to, PHP_URL_QUERY), $sent);
    $ok($end['status'] === 200 && str_contains($end['body'], $word) && str_contains($end['body'], 'how:"in"') && strlen($cookie($w, 'sx_ai')) > 60, 'begun in a small window: a page with the word of the one that waits, the person is signed in');
    $ok(!str_contains($end['body'], $sent['code']) && !str_contains($end['body'], $sent['state']) && !str_contains($end['body'], 'Борис'), 'no code, state or person in it');
    $policy = $end['headers']['content-security-policy'][0] ?? '';
    $ok(str_contains($policy, "default-src 'none'") && str_contains($policy, "frame-ancestors 'none'") && ($end['headers']['x-frame-options'][0] ?? '') === 'DENY' && !str_contains($policy, 'unsafe') && !str_contains($end['body'], 'mc.yandex'), 'nothing foreign runs there and nobody may frame it');
    $w = $jar();
    $end = $http($site, $siteHost, 'GET', $agree($w, $ids['boris'], 'allow', '/ai/login?window=' . $word) . '&error=access_denied', [], null, $w);
    $ok($end['status'] === 200 && str_contains($end['body'], 'how:"denied"') && $cookie($w, 'sx_ai') === '', 'a refusal is told to the window too');
    $w = $jar();
    $end = $http($site, $siteHost, 'GET', $agree($w, $ids['boris']) . '&window=' . $word, [], null, $w);
    $ok($end['status'] === 302 && str_ends_with($end['headers']['location'][0], '?ai=in'), 'how it was begun is not taken from the address of the return');
    $w = $jar();
    $end = $http($site, $siteHost, 'GET', $agree($w, $ids['boris'], 'allow', '/ai/login?window=' . rawurlencode('"><script>')), [], null, $w);
    $ok($end['status'] === 302, 'a word of another form is no word');
    // Two tabs of one browser, the answers come in the other order.
    $w = $jar();
    $one = $agree($w, $ids['boris'], 'allow', '/ai/login?window=' . $word);
    $two = $agree($w, $ids['boris']);
    $end = $http($site, $siteHost, 'GET', $two, [], null, $w);
    $ok(str_ends_with($end['headers']['location'][0] ?? '', '?ai=in'), 'two sign-ins at once: the second');
    $end = $http($site, $siteHost, 'GET', $one, [], null, $w);
    $ends = static fn(array $answer): bool => str_contains(implode("\n", $answer['headers']['set-cookie'] ?? []), 'sx_ai_in=deleted');
    $ok($end['status'] === 200 && str_contains($end['body'], 'how:"in"') && $ends($end), 'and the first; nothing is under way after it');
    $w = $jar();
    $one = $agree($w, $ids['boris']);
    $end = $http($site, $siteHost, 'GET', '/ai/return?state=foreign&code=x', [], null, $w);
    $ok(str_ends_with($end['headers']['location'][0] ?? '', '?ai=failed') && $ends($end), 'a foreign answer ends all that is under way');
    // The time has passed: the same start with a former end, sealed by the keys of the stand.
    $w = $jar();
    $to = $agree($w, $ids['boris'], 'allow', '/ai/login?window=' . $word);
    $signed = urldecode($cookie($w, 'sx_ai_in'));
    $key = (require '/app/config/common/params.php')['request']['cookieValidationKey'];
    $own = hash_hkdf('sha256', $key, 32, 'skeeks/cms-ai-client');
    require_once '/app/vendor/autoload.php';
    require_once '/app/vendor/yiisoft/yii2/Yii.php';
    $security = new yii\base\Security();
    [$name, $value] = unserialize($security->validateData($signed, $key), ['allowed_classes' => false]);
    $starts = json_decode($security->decryptByKey(base64_decode($value), $own, 'start'), true);
    $starts[0]['until'] = time() - 1;
    $late = urlencode($security->hashData(serialize([$name, base64_encode($security->encryptByKey(json_encode($starts), $own, 'start'))]), $key));
    $end = $http($site, $siteHost, 'GET', $to, ['Cookie: sx_ai_in=' . $late]);
    $ok($end['status'] === 200 && str_contains($end['body'], 'how:"late"') && !str_contains(implode("\n", $end['headers']['set-cookie'] ?? []), 'sx_ai='), 'too late: nobody is signed in, the window says so');
    // A request that has left before the sign-in of another tab must not take the new session away.
    $w = $signIn($ids['boris']);
    $old = $cookie($w, 'sx_ai');
    $http($site, $siteHost, 'GET', $agree($w, $ids['boris']), [], null, $w);
    $end = $http($site, $siteHost, 'GET', '/ai/api/profiles', ['Cookie: sx_ai=' . $old]);
    $ok($end['json']['code'] === 'login' && !str_contains(implode("\n", $end['headers']['set-cookie'] ?? []), 'sx_ai=') && $api($w, 'profiles')['status'] === 200, 'a late request with a former number does not touch the cookie of the new one');

    // ---------- the operations ----------
    $people = $api($a, 'profiles');
    $ok($people['status'] === 200 && count($people['json']['profiles']) === 2, 'the profiles of the person: the company and the personal one');
    $mine = array_column($people['json']['profiles'], 'key', 'kind')['company'];
    $v = $signIn($ids['vera']);
    $foreign = array_column($api($v, 'profiles')['json']['profiles'], 'key', 'kind')['company'];
    $ok($api($a, 'sidebar', ['profile' => $foreign])['status'] === 404 && $api($a, 'sidebar', ['profile' => $mine])['status'] === 200, 'the profile of somebody else is not found');
    $sent = $api($v, 'message', ['profile' => $foreign], ['message' => 'Привет #steps=1', 'clientKey' => bin2hex(random_bytes(12))]);
    $ok($sent['status'] === 200 && $sent['json']['chatId'] > 0, 'a message starts a chat');
    $chat = $sent['json']['chatId'];
    foreach ([['chat', ['chat' => $chat]], ['events', ['chat' => $chat, 'after' => 0]], ['files', ['chat' => $chat]], ['usage', ['chat' => $chat]]] as [$op, $query]) {
        $ok($api($a, $op, $query + ['profile' => $mine])['status'] === 404, "$op with a number of another person — not found");
    }
    foreach ([['rename', ['chatId' => $chat, 'title' => 'x']], ['delete', ['chatId' => $chat]], ['cancel', ['chatId' => $chat, 'runId' => $sent['json']['id']]]] as [$op, $data]) {
        $ok($api($a, $op, ['profile' => $mine], $data)['status'] === 404, "$op — the same");
    }
    // ---------- only what is listed ----------
    $ok($api($a, 'cms_company_list')['status'] === 404 && $http($site, $siteHost, 'GET', '/ai/api/..%2f..%2fcms%2frest-api', [], null, $a)['status'] === 404 && $api($a, 'logout')['status'] === 404, 'an operation outside of the list does not exist');
    $ok($http($site, $siteHost, 'GET', '/ai/api/delete?profile=' . $mine, [], null, $a)['status'] === 405, 'the method is fixed for each');
    $good = $token[$a];
    $token[$a] = '';
    $ok($api($a, 'rename', ['profile' => $mine], ['chatId' => 1, 'title' => 'x'])['json']['code'] === 'csrf', 'a change without the token of the page is refused');
    $token[$a] = $token[$v];
    $ok($api($a, 'rename', ['profile' => $mine], ['chatId' => 1, 'title' => 'x'])['json']['code'] === 'csrf', 'with the token of another browser — too');
    $token[$a] = $good;
    $ok($http($site, $siteHost, 'GET', '/ai/api/profiles', ['Sec-Fetch-Site: cross-site'], null, $a)['status'] === 403, 'a page of another site gets nothing');
    // ---------- files ----------
    // The draft appears with the first run.
    $wait = 0;
    while ($api($v, 'chat', ['profile' => $foreign, 'chat' => $chat])['json']['run']['status'] !== 'succeeded' && $wait++ < 60) {
        sleep(1);
    }
    $big = random_bytes(3 * 1048576);
    $up = $http($site, $siteHost, 'POST', '/ai/api/file-upload?' . http_build_query(['profile' => $foreign, 'chat' => $chat, 'path' => 'данные.bin', 'expect' => 'none']), ['X-CSRF-Token: ' . $token[$v], 'Content-Type: application/octet-stream'], $big, $v);
    $down = $http($site, $siteHost, 'GET', '/ai/api/file?' . http_build_query(['profile' => $foreign, 'chat' => $chat, 'path' => 'данные.bin']), [], null, $v);
    $ok($up['status'] === 200 && $down['status'] === 200 && hash_equals(hash('sha256', $big), hash('sha256', $down['body'])), 'a file goes there and comes back byte for byte');
    $page_ = '<script>document.title="x"</script><h1>Страница</h1>';
    $http($site, $siteHost, 'POST', '/ai/api/file-upload?' . http_build_query(['profile' => $foreign, 'chat' => $chat, 'path' => 'page.html', 'expect' => 'none']), ['X-CSRF-Token: ' . $token[$v], 'Content-Type: application/octet-stream'], $page_, $v);
    $html = $http($site, $siteHost, 'GET', '/ai/api/file?' . http_build_query(['profile' => $foreign, 'chat' => $chat, 'path' => 'page.html']), [], null, $v);
    $ok($html['headers']['content-type'][0] === 'application/octet-stream' && str_starts_with($html['headers']['content-disposition'][0], 'attachment') && str_contains($html['headers']['content-security-policy'][0], 'sandbox') && $html['headers']['x-content-type-options'][0] === 'nosniff', 'a page of a client is only saved by an address of the site');
    $ok($api($a, 'file', ['profile' => $mine, 'chat' => $chat, 'path' => 'page.html'])['status'] === 404, 'a file of another person — not found');

    // ---------- the keys are renewed once ----------
    if ($crmDb) {
        $crmDb->exec('UPDATE cms_oauth_access_token SET expires_at = UNIX_TIMESTAMP() - 5 WHERE revoked_at IS NULL');
        $many = curl_multi_init();
        $all = [];
        for ($i = 0; $i < 8; $i++) {
            curl_multi_add_handle($many, $all[] = $handle($site, $siteHost, 'GET', '/ai/api/profiles', ['Cookie: ' . implode('; ', array_map(static fn($c) => $c . '=' . $cookie($a, $c), ['sx_ai', '_csrf']))], null, null));
        }
        do {
            curl_multi_exec($many, $running);
            curl_multi_select($many);
        } while ($running);
        $statuses = array_map(static fn($c): int => (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE), $all);
        $ok(array_unique($statuses) === [200], 'eight requests at the end of a key: it is renewed once, all are answered (' . implode(',', $statuses) . ')');
        $ok($api($a, 'profiles')['status'] === 200, 'and the sign-in goes on');
        // Taken away in the CRM («Подключённые приложения»).
        $crmDb->exec('UPDATE cms_oauth_access_token SET revoked_at = UNIX_TIMESTAMP() WHERE cms_user_id = ' . (int)$ids['vera']);
        $crmDb->exec('UPDATE cms_oauth_refresh_token SET revoked_at = UNIX_TIMESTAMP() WHERE cms_user_id = ' . (int)$ids['vera']);
        $held = $cookie($v, 'sx_ai');
        $gone = $api($v, 'sidebar', ['profile' => $foreign]);
        $ok($gone['status'] === 401 && $gone['json']['code'] === 'login' && $row($held) === false, 'access taken away in the CRM — «Войдите снова», the session is forgotten');
    }
    // ---------- the closed door ----------
    // Three requests a day are taken; the ones of earlier runs become yesterday's.
    $crmDb && $crmDb->exec("UPDATE cms_lead SET created_at = created_at - 86400 WHERE source_ref LIKE 'skeeks-ai:" . (int)$ids['out'] . ":%'");
    $o = $signIn($ids['out']);
    $ok($api($o, 'profiles')['json']['code'] === 'door_closed', 'behind the closed door the person is told so');
    $ok($api($o, 'request', [], ['kind' => 'access', 'key' => bin2hex(random_bytes(12)), 'consent' => ['accepted' => false, 'document' => 'https://evil.example/', 'version' => 'x']])['status'] === 400, 'a request without the consent is not taken');
    $ok($api($o, 'request', [], ['kind' => 'access', 'key' => bin2hex(random_bytes(12)), 'comment' => 'Проверка сайта', 'consent' => ['accepted' => true, 'document' => 'https://evil.example/', 'version' => 'x']])['json'] === ['accepted' => true], 'with it — taken');
    if ($crmDb) {
        $text = (string)$crmDb->query("SELECT description FROM cms_lead WHERE source_ref LIKE 'skeeks-ai:" . (int)$ids['out'] . ":%' ORDER BY id DESC LIMIT 1")->fetchColumn();
        $ok(str_contains($text, 'legal-consent') && !str_contains($text, 'evil.example'), 'the document in the deal is the site\'s, not the page\'s');
    }
    // ---------- the way out ----------
    $live = static fn(): int => $crmDb ? (int)$crmDb->query('SELECT COUNT(*) FROM cms_oauth_refresh_token WHERE cms_user_id = ' . (int)$ids['anna'] . ' AND used_at IS NULL AND revoked_at IS NULL AND expires_at > UNIX_TIMESTAMP()')->fetchColumn() : 0;
    $before = $live();
    $was = $cookie($a, 'sx_ai');
    $sealed = $row($was);
    $ok($http($site, $siteHost, 'POST', '/ai/logout', [], '', $a)['status'] === 403, 'signing out needs the token of the page too');
    $out = $http($site, $siteHost, 'POST', '/ai/logout', ['X-CSRF-Token: ' . $token[$a]], '', $a);
    $ok($out['json'] === ['ok' => true, 'revoked' => true] && $api($a, 'profiles')['json']['code'] === 'login' && $row($was) === false, '«Выйти» closes the session');
    if ($crmDb) {
        $ok($live() === $before - 1, 'and the keys in the CRM');
    }
    // ---------- no key is seen ----------
    $leaks = [];
    foreach (['access_token', 'refresh_token', 'Bearer ', trim((string)@file_get_contents('/app/docker/local/ai-client-secret'))] as $word) {
        str_contains($seen, $word) && $leaks[] = substr($word, 0, 6);
    }
    $ok($leaks === [], 'no key, secret or word about them in anything the site has answered (' . round(strlen($seen) / 1048576, 1) . ' MB looked through)');
    // The journal of the site (skeeks/cms-log-db-target): the run above has written there, a refused return and codes included.
    $journal = implode("\n", $db->query('SELECT message FROM log_db_target WHERE id > ' . $from)->fetchAll(PDO::FETCH_COLUMN));
    $leaks = array_filter(['access_token', 'refresh_token', 'code_verifier', 'code=', 'Authorization', 'sx_ai=', trim((string)file_get_contents('/app/docker/local/ai-client-secret'))], static fn(string $w): bool => str_contains($journal, $w));
    $ok($journal !== '' && $leaks === [], 'nor in the journal (' . strlen($journal) . ' bytes of this run)');
    $ok(is_string($sealed) && !str_contains($sealed, 'access') && !mb_check_encoding($sealed, 'UTF-8'), 'in the table — only sealed bytes');
    echo "PASSED $n\n";
} catch (Throwable $e) {
    echo $e->getMessage(), ' @', $e->getLine(), "\n";
    $code = 1;
}
exit($code);
