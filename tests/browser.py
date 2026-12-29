"""The window of a client in a browser (Playwright, Chrome): the site's stand and the CRM's stand with the test engine.

    python tests/browser.py '<ids.json>' [part …]        parts: guest, first, work, project, switch, door, looks, states, models, memory; down — alone

People and services are the ones of tests/site-http.php. A service has one run at a time: parts of the same people (work, project, switch) go one after another, looks may go beside them.
SITE, CRM — addresses of the stands, SHOTS — where the screenshots go.
"""
import json, os, re, sys, time, zipfile, io
from playwright.sync_api import sync_playwright
SITE = os.environ.get("SITE", "http://localhost:8085"); CRM = os.environ.get("CRM", "http://127.0.0.1:18297"); SHOTS = os.environ.get("SHOTS", "shots")
last = None; ids = json.loads(open(sys.argv[1], encoding="utf8").read()); os.makedirs(SHOTS, exist_ok=True); n = 0; T = str(int(time.time()))[-5:]


class Person:
    def __init__(s, pw, user, w=1440, h=900, dark=False, touch=False, enter=True):
        global last; last = s
        s.b = pw.chromium.launch(channel="chrome", headless=True)
        s.c = s.b.new_context(viewport={"width": w, "height": h}, color_scheme="dark" if dark else "light", has_touch=touch, is_mobile=touch, device_scale_factor=2 if touch else 1.25, locale="ru-RU", accept_downloads=True)
        s.p = s.c.new_page(); s.errors = []; s.asked = []; s.user = user
        s.p.on("pageerror", lambda e: s.errors.append("PAGEERROR " + str(e)))
        s.p.on("request", lambda r: s.asked.append((time.time(), r.method, r.url)) if "/ai/" in r.url else None)
        # Nothing leaves the stand: pages of the CRM carry its production counters.
        s.c.route(lambda url: not re.match(r"(http://(localhost|127\.0\.0\.1):|data:|blob:|about:|https://fonts\.)", url), s.foreign)
        # Requests of the window going now, but not the questions about the progress.
        s.live = set(); s.last = time.time()
        def went(r):
            if "/ai/" in r.url and "/events" not in r.url: s.live.add(r); s.last = time.time()
        def came(r):
            if r in s.live: s.live.discard(r); s.last = time.time()
        s.p.on("request", went); s.p.on("requestfinished", came); s.p.on("requestfailed", came)
        s.p.goto(CRM + f"/site?id={user}", wait_until="commit")
        s.p.goto(SITE + "/", wait_until="load")
        s.hide_cookies()
        if enter: s.enter()

    def foreign(s, route):
        if s.p.url.startswith(SITE): s.errors.append("FOREIGN " + route.request.url[:90])
        route.abort()

    def hide_cookies(s):
        s.p.add_style_tag(content=".sx-legal-cookie{display:none!important}")

    def enter(s):
        s.p.goto(SITE + "/ai/login", wait_until="load")
        allow = s.p.locator("button[value=allow]")
        if allow.count(): allow.click()
        s.p.wait_for_url(re.compile("^" + re.escape(SITE)), timeout=30000); s.ready()

    def ready(s):
        s.p.wait_for_function("(e=>e && !e.classList.contains('is-loading'))(document.querySelector('.sx-ai-panel'))", timeout=40000); s.hide_cookies(); s.idle()

    def idle(s):
        s.p.wait_for_timeout(120); end = time.time() + 25
        while (s.live or time.time() - s.last < .3) and time.time() < end: s.p.wait_for_timeout(60)

    def ok(s, what, text):
        global n
        if not what:
            s.shot("fail"); raise SystemExit(f"FAILED: {text} {s.errors}")
        n += 1; print("ok", n, text)

    def shot(s, name): part = "-" + PART; s.p.wait_for_timeout(300); s.p.screenshot(path=f"{SHOTS}/{name}{part if name == "fail" else ""}.png")
    def type(s, text): s.p.locator("[data-sx-rte-editor]").click(); s.p.keyboard.type(text)
    def send(s, text): s.type(text); s.p.keyboard.press("Enter")
    def done(s, answers=1): s.p.wait_for_function("n=>document.querySelectorAll('#sx-ai-messages article.assistant').length>=n && document.querySelector('#sx-ai-stop').hidden", arg=answers, timeout=60000); s.idle()
    def text(s, sel): return s.p.locator(sel).inner_text()
    def dialog(s): return s.p.locator("dialog.sx-ai-dialog[open]").last
    def welcome(s):
        if s.dialog().count(): s.p.keyboard.press("Escape")
    def close(s): s.b.close()


def guest(pw):
    u = Person(pw, ids["anna"], enter=False); p = u.p
    u.ok(p.locator(".sx-ai-panel").count() == 0 and p.locator("a[href='/ai/login']").count() >= 2, "a guest sees the site's own screen and «Войти»")
    p.fill("#sx-ai-text", "Первая строка\nвторая " + T); p.keyboard.press("Enter")
    u.ok("останется в поле" in u.text("#sx-ai-access"), "a message of a guest asks to sign in"); u.shot("guest-send")
    def small(where):
        """The sign-in goes in a small window (tests/login.py), the page is loaded anew after it."""
        p.evaluate("window.before=1")
        with p.expect_popup() as q: where.click()
        q.value.wait_for_url(re.compile("authorize|ai/return")); allow = q.value.locator("button[value=allow]")
        if allow.count(): allow.click()
        p.wait_for_function("!window.before", timeout=30000); u.ready()
    small(p.locator("#sx-ai-access a[href='/ai/login']")); u.welcome()
    u.ok(u.text("[data-sx-rte-editor]").strip() == "Первая строка\nвторая " + T, "after the sign-in the text is in the field, nothing is sent")
    u.ok(not any("message" in a[2] for a in u.asked), "not a message has left by itself")
    p.reload(); u.ready(); u.ok("вторая " + T in u.text("[data-sx-rte-editor]"), "a reload keeps it")
    # The sign-in is closed while the page is open.
    p.evaluate("fetch('/ai/logout',{method:'POST',headers:{'X-CSRF-Token':document.querySelector('meta[name=csrf-token]').content}})"); p.wait_for_timeout(1500)
    p.keyboard.press("Escape"); p.locator("#sx-ai-send").click(); p.wait_for_selector("text=Войдите снова")
    u.ok("останется в поле" in u.dialog().inner_text(), "the sign-in is over: «Войдите снова»"); u.shot("again")
    small(u.dialog().get_by_role("button", name="Войти снова"))
    u.ok("вторая " + T in u.text("[data-sx-rte-editor]"), "and the text is there after it")
    u.enter(); p.goto(SITE + "/features"); u.ok(p.locator("a:has-text('Открыть чат')").count() >= 1, "other pages lead back to the chat")
    u.ok(not u.errors, "no errors on the pages"); u.close()


def first(pw):
    u = Person(pw, ids["new"]); p = u.p
    d = u.dialog().inner_text(); u.ok("в подарок" in d and "Сотрудники SkeekS могут видеть вашу переписку и файлы" in d, "the first sign-in: the gift and who sees the conversation"); u.shot("welcome")
    p.keyboard.press("Enter"); p.wait_for_timeout(200); u.ok(u.dialog().count() == 0 and "в подарок" in u.text(".sx-ai-who"), "closed with Enter, the gift is in the profile")
    u.ok(u.text(".sx-ai-payer").startswith("Платите вы"), "who pays is said under the field"); u.shot("blank")
    u.ok(p.locator("#sx-ai-model option").all_inner_texts() == ["Быстрая", "Стандартная", "Сильная"], "three models by simple names")
    p.locator("[data-key='new-project']").click(); u.dialog().locator("input").first.fill("Рано"); u.dialog().locator("button[type=submit]").click(); u.idle()
    u.ok(u.text(".sx-ai-dialog .sx-ai-form-error") != "", "a project before the first message is refused with words"); p.keyboard.press("Escape")
    p.locator(".sx-ai-ideas button").first.click(); u.ok(len(u.text("[data-sx-rte-editor]")) > 10, "an example goes to the field")
    p.keyboard.press("Enter"); u.done()
    u.ok("в подарок" not in u.text(".sx-ai-who") and "Остаток" in u.text(".sx-ai-who"), "the first message has brought the units")
    body = u.text("body"); u.ok(not re.search(r"codex|claude|openai|gpt|opencode|t-std|T std|движок|исполнител", body, re.I), "no engine, supplier or model is named")
    p.locator(".sx-ai-who").click(); u.shot("profile-menu"); p.keyboard.press("Escape"); u.ok(p.evaluate("document.activeElement.className") == "sx-ai-who", "Esc closes the menu of the profile and leaves the focus on it")
    u.ok(not u.errors, "no errors on the pages"); u.close()


def docx():
    b = io.BytesIO(); w = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("word/document.xml", f'<w:document {w}><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Договор аренды</w:t></w:r></w:p><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Срок:</w:t></w:r><w:r><w:t xml:space="preserve"> до 31 декабря &lt;img src=x onerror=alert(1)&gt;</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Плата</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>30 000 ₽</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>')
    return b.getvalue()


def xlsx():
    b = io.BytesIO(); m = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'; r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("xl/workbook.xml", f'<workbook {m} xmlns:r="{r}"><sheets><sheet name="Расходы" sheetId="1" r:id="rId1"/><sheet name="Пусто" sheetId="2" r:id="rId2"/></sheets></workbook>')
        z.writestr("xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>')
        z.writestr("xl/sharedStrings.xml", f'<sst {m}><si><t>Статья</t></si><si><t>Мука</t></si><si><t>Дата</t></si></sst>')
        z.writestr("xl/styles.xml", f'<styleSheet {m}><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>')
        z.writestr("xl/worksheets/sheet1.xml", f'<worksheet {m}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2"><v>12500.5</v></c><c r="C2" s="1"><v>46379</v></c></row></sheetData></worksheet>')
        z.writestr("xl/worksheets/sheet2.xml", f'<worksheet {m}><sheetData/></worksheet>')
    return b.getvalue()


def work(pw):
    u = Person(pw, ids["anna"]); p = u.p; u.welcome()
    p.locator("#sx-ai-files").set_input_files([{"name": "Договор.docx", "mimeType": "application/octet-stream", "buffer": docx()}, {"name": "Расходы.xlsx", "mimeType": "application/octet-stream", "buffer": xlsx()}, {"name": "страница.html", "mimeType": "text/html", "buffer": "<h1>Привет</h1><script>top.document.title='взлом'</script>".encode()}])
    u.ok(p.locator(".sx-ai-attached").count() == 3, "files are chosen"); u.shot("attached")
    u.send("Посмотри файлы " + T); u.done()
    u.ok(p.locator("#sx-ai-messages article.user a[download]").count() == 3 and p.locator(".sx-ai-attached").count() == 0, "sent with the message, the composer is empty")
    p.locator("a[download='Договор.docx']").click(); p.wait_for_selector(".sx-ai-doc"); t = u.text(".sx-ai-doc")
    u.ok("Договор аренды" in t and "30 000 ₽" in t and "<img src=x" in t and p.locator(".sx-ai-doc img").count() == 0, "a document beside the conversation: text and a table, no markup of the file"); u.shot("result-docx")
    p.locator("a[download='Расходы.xlsx']").click(); p.wait_for_selector(".sx-ai-result table"); t = u.text(".sx-ai-result table")
    u.ok("12 500,5" in t.replace("\xa0", " ") and re.search(r"\d\d\.\d\d\.20\d\d", t) and p.locator(".sx-ai-result select option").count() == 2, "a table: numbers, dates, sheets"); u.shot("result-xlsx")
    p.locator("a[download='страница.html']").click(); p.wait_for_selector(".sx-ai-result iframe"); p.wait_for_timeout(500)
    u.ok(p.locator(".sx-ai-result iframe").get_attribute("sandbox") == "" and p.title() != "взлом", "a page of a file — a frame where nothing runs")
    with p.expect_download() as got: p.locator(".sx-ai-result button[title='Скачать']").click()
    u.ok(got.value.suggested_filename == "страница.html", "and it can be saved")
    p.locator(".sx-ai-result button[title='Закрыть']").focus(); p.keyboard.press("Escape"); u.ok(p.locator(".sx-ai-result").is_hidden(), "Esc closes it")
    p.reload(); u.ready(); u.ok("Посмотри файлы " + T in u.text("#sx-ai-messages"), "a reload comes back to the same chat")
    # A long run: the progress, a word on the way, the pace, stop.
    u.asked.clear(); u.send("#steps=40 #sleep=1"); p.wait_for_selector("#sx-ai-stop:not([hidden])"); asks = []; end = time.time() + 40
    while len(asks) < 4 and time.time() < end: p.wait_for_timeout(500); asks = [a[0] for a in u.asked if "/events" in a[2]]
    gaps = [b - a for a, b in zip(asks, asks[1:])] or [0]; u.shot("working")
    u.ok(min(gaps) > 1.8, f"asked at the pace of the server: gaps from {min(gaps):.1f} to {max(gaps):.1f} s")
    u.send("И ещё про сроки"); u.ok(p.locator("#sx-ai-queue").is_visible(), "the next message waits in the queue"); p.locator("#sx-ai-queueSend").click(); p.wait_for_selector("#sx-ai-messages article.user:has-text('И ещё про сроки')")
    u.ok(p.locator("#sx-ai-queue").is_hidden(), "and is sent into the work on the way")
    p.locator("#sx-ai-stop").click(); p.wait_for_function("document.querySelector('#sx-ai-stop').hidden", timeout=30000); u.idle(); u.ok(True, "stopped")
    # The list: name, pin, search, delete.
    row = p.locator(".sx-ai-chat-row:has([aria-current])").first; row.hover(); row.locator(".sx-ai-more").click(); p.locator(".sx-ai-menu button", has_text="Переименовать").click(); p.locator(".sx-ai-rename").fill("Аренда " + T); p.keyboard.press("Enter"); u.idle()
    row = p.locator(".sx-ai-chat-row", has_text="Аренда " + T).first; row.hover(); row.locator(".sx-ai-more").click(); p.locator(".sx-ai-menu button", has_text="Закрепить").click(); u.idle()
    u.ok("Аренда " + T in u.text("#sx-ai-section-pinned"), "renamed and pinned")
    p.locator("#sx-ai-searchToggle").click(); p.fill("#sx-ai-search", "Аренда " + T); p.wait_for_selector("#sx-ai-section-found-chats"); u.ok(p.locator("#sx-ai-section-found-chats .sx-ai-chat-row").count() == 1, "found by the search")
    p.locator("#sx-ai-searchToggle").click(); u.idle()
    row = p.locator(".sx-ai-chat-row", has_text="Аренда " + T).first; row.hover(); row.locator(".sx-ai-more").click(); p.locator(".sx-ai-menu button", has_text="Удалить").click(); p.locator(".sx-ai-menu button", has_text="Удалить навсегда").click(); u.idle()
    u.ok("Аренда " + T not in u.text("#sx-ai-chats") and p.locator(".is-blank").count() == 1, "deleted, a new chat is open")
    p.locator(".sx-ai-who").click(); p.get_by_role("menuitem", name="Юниты и тариф").click(); u.dialog().get_by_role("button", name="Выбрать тариф").click(); u.shot("tariff")
    u.dialog().locator("button[type=submit]").click(); u.ok("согласие" in u.text(".sx-ai-dialog .sx-ai-form-error"), "a request needs the consent"); p.keyboard.press("Escape")
    u.ok(not u.errors, "no errors on the pages"); u.close()


def project(pw):
    u = Person(pw, ids["boris"]); p = u.p; u.welcome(); name = "Пекарня " + T
    p.locator("[data-key='new-project']").click(); u.dialog().locator("input").first.fill(name); u.dialog().locator("textarea").fill("Тексты и таблицы"); u.dialog().locator("button[type=submit]").click(); p.wait_for_selector("#sx-ai-pageHead h2"); u.idle()
    u.ok(u.text("#sx-ai-pageHead h2") == name and p.locator("[id^=sx-ai-tabhead-]").all_inner_texts() == ["Чаты", "Файлы", "Память и навыки", "Участники", "Настройки"], "a project and its tabs"); u.shot("project")
    p.get_by_role("tab", name="Файлы").click(); u.idle()
    with p.expect_file_chooser() as fc: p.locator(".sx-ai-fm-upload").click()
    fc.value.set_files([{"name": "смета.csv", "mimeType": "text/csv", "buffer": "Товар;Цена\nМука;90".encode()}, {"name": "план.docx", "mimeType": "application/octet-stream", "buffer": docx()}]); p.wait_for_selector(".sx-ai-fm-open:has-text('план.docx')"); u.idle()
    p.locator(".sx-ai-fm-open", has_text="план.docx").click(); p.wait_for_selector(".sx-ai-fm .sx-ai-doc"); u.ok(True, "files of the project: uploaded, a document is shown"); u.shot("project-files")
    with p.expect_download() as got: p.locator(".sx-ai-fm-zip").click()
    u.ok(got.value.suggested_filename.endswith(".zip"), "all of it as an archive")
    p.get_by_role("tab", name="Память и навыки").click(); u.idle(); a = p.locator("#sx-ai-tab-memory textarea"); a.nth(0).fill("Кратко и по делу"); p.locator("#sx-ai-tab-memory button[type=submit]").click(); u.idle()
    u.ok("Сохранено" in u.text("#sx-ai-tab-memory .sx-ai-form-error") and p.locator("#sx-ai-tab-memory details").count() == 0, "the memory is saved, common rules of the studio are not shown")
    p.get_by_role("tab", name="Настройки").click(); u.idle(); u.ok("Срок поручения" not in u.text("#sx-ai-tab-settings") and "Кто платит" not in u.text("#sx-ai-tab-settings"), "no settings of the studio in it")
    p.get_by_role("tab", name="Чаты").click(); u.send("#fwrite=itog.md:готово"); u.done()
    u.ok(name in u.text("#sx-ai-crumb") and p.locator("#sx-ai-wsbar").is_visible(), "a chat of the project has a draft"); u.shot("draft")
    p.locator("#sx-ai-wsTransfer").click(); p.wait_for_selector(".sx-ai-fm-change"); p.locator("button:has-text('Перенести выбранные')").click(); p.wait_for_selector("text=Перенесено в проект файлов: 1"); p.locator(".sx-ai-fm-close").click(); u.idle()
    u.ok(p.locator("#sx-ai-wsbar").is_hidden(), "and it is carried over to the project")
    u.ok(not u.errors, "no errors on the pages"); u.close()


def switch(pw):
    u = Person(pw, ids["anna"]); p = u.p; u.welcome(); one = u.text(".sx-ai-who b")
    u.send("Чат профиля " + T); u.done(); former = u.asked[-1][2]
    p.locator(".sx-ai-who").click(); p.wait_for_timeout(600); u.shot("profiles"); p.locator("[role=menuitemradio][aria-checked=false]").first.click(); u.idle(); two = u.text(".sx-ai-who b")
    u.ok(one != two and "Чат профиля " + T not in u.text("#sx-ai-chats") and p.locator("#sx-ai-messages article").count() == 0, f"another profile: {one} → {two}, its own chats")
    u.ok(two in u.text("#sx-ai-listStatus"), "said in words")
    p.reload(); u.ready(); u.ok(u.text(".sx-ai-who b") == two, "the choice is remembered")
    p.locator(".sx-ai-who").click(); p.locator("[role=menuitemradio][aria-checked=false]").first.click(); u.idle(); u.ok("Чат профиля " + T in u.text("#sx-ai-chats"), "and back")
    p.locator(".sx-ai-who").click(); p.get_by_role("menuitem", name="Выйти").click(); p.wait_for_selector("#sx-ai-text"); u.idle()
    u.ok(p.locator(".sx-ai-panel").count() == 0 and p.evaluate("fetch('/ai/api/profiles').then(r=>r.status)") == 401, "«Выйти»: the guest's screen, the session is over")
    u.close()


def door(pw):
    u = Person(pw, ids["out"]); p = u.p
    u.ok("Доступ скоро откроется" in u.text(".sx-ai-screen") and p.locator(".sx-ai-panel main").is_hidden(), "the closed door"); u.shot("door")
    p.locator(".sx-ai-screen textarea").fill("Тексты для сайта"); p.locator(".sx-ai-screen input[type=checkbox]").check(); p.locator(".sx-ai-screen button[type=submit]").click(); p.wait_for_selector("text=Заявка принята.")
    u.ok(True, "the request is taken"); u.ok(not u.errors, "no errors on the pages"); u.close()


def looks(pw):
    for name, kw in {"phone": dict(w=390, h=844, touch=True), "phone-dark": dict(w=390, h=844, touch=True, dark=True), "dark": dict(dark=True), "tablet": dict(w=900, h=1100)}.items():
        u = Person(pw, ids["vera"], **kw); p = u.p; u.welcome(); u.shot(name + "-blank")
        wide = lambda: p.evaluate("document.documentElement.scrollWidth-innerWidth")
        u.ok(wide() <= 0 and p.locator("#sx-ai-send").bounding_box()["y"] + 30 < kw.get("h", 900), name + ": nothing sticks out, the field is on the screen")
        first_chat = p.locator("#sx-ai-section-recent [data-chat], .sx-ai-project-chats [data-chat]")
        if "phone" in name:
            p.locator(".sx-menu-toggle").click(); p.wait_for_timeout(200); u.ok(p.locator("#sx-ai-sidebar").is_visible() and p.locator(".sx-ai-who").is_visible(), name + ": the menu button opens the chats, the profile is at the bottom"); u.shot(name + "-list")
            small = p.evaluate("[...document.querySelectorAll('#sx-ai-sidebar button')].filter(b=>b.offsetParent&&b.getBoundingClientRect().height<43.5).map(b=>b.className+':'+b.textContent.slice(0,20))"); u.ok(not small, name + f": buttons are big enough for a finger {small[:3]}")
            p.locator("#sx-ai-newChat").click(); u.idle(); p.locator("[data-sx-rte-editor]").tap(); p.keyboard.type("строка"); p.keyboard.press("Enter"); p.keyboard.type("вторая"); u.ok("\n" in u.text("[data-sx-rte-editor]").strip(), name + ": Enter is a new line"); p.locator("#sx-ai-send").tap(); u.done()
        else: u.send("Проверка вида"); u.done()
        u.ok(wide() <= 0, name + ": the conversation fits"); u.shot(name + "-chat")
        u.ok(not u.errors, name + ": no errors"); u.close()


def states(pw):
    """What the test engine cannot bring about — a site, an action to confirm, units running out: the answers of the CRM are changed on the way to the window."""
    u = Person(pw, ids["vera"]); p = u.p; u.welcome(); u.send("Состояния " + T); u.done(); say = {}; posts = []
    site = {"title": "Быстрый сайт", "name": "pekarnya.example", "url": "http://127.0.0.1:18297/robots.txt", "record": "quick_site:5", "status": "Работает", "canRemove": True}
    def change(route):
        r = route.fetch(); d = r.json()
        for k, v in say.items(): d[k] = v(d) if callable(v) else v
        route.fulfill(response=r, json=d)
    p.route(re.compile("/ai/api/(chat|new)\\?"), change)
    def post(route): posts.append((route.request.url.split("/ai/api/")[1].split("?")[0], json.loads(route.request.post_data))); route.fulfill(json={"ok": True, "id": 1, "status": "succeeded"})
    p.route(re.compile("/ai/api/(confirm|reject|revert)\\?"), post)
    p.route(re.compile("/ai/api/revert-plan"), lambda r: r.fulfill(json={"items": [{"title": "Страница «О нас»", "will": True, "how": "вернётся прежний текст"}, {"title": "Картинка в хранилище", "will": False, "how": "останется: на сайте её больше не видно"}], "refusal": None}))
    again = lambda: (p.locator("#sx-ai-chats [data-chat][aria-current]").first.click(), p.reload(), u.ready())
    home = {"id": 7, "name": "Сайт пекарни", "description": "", "state": "active", "role": "owner", "canEdit": True, "canManage": True, "members": [], "target": site}
    say["project"] = home; say["pending"] = {"id": "p1", "tool": "cms_tree_update", "args": {"name": "О нас", "description_full": "Печём с 2012 года."}, "target": {"kind": "site", "name": "pekarnya.example"}}; again()
    t = u.text("#sx-ai-preview"); u.ok("Действие на сайте «pekarnya.example»" in t and "Изменить раздел сайта" in t and "Технические" not in t and "cms_tree" not in t, "an action to confirm in plain words"); u.shot("confirm")
    p.locator("#sx-ai-confirm").click(); u.idle(); p.locator("#sx-ai-reject").click(); u.idle()
    u.ok([x[0] for x in posts] == ["confirm", "reject"] and posts[0][1]["id"] == "p1", "confirm and reject reach the CRM")
    say["pending"] = None; say["actions"] = lambda d: {str([h for h in d["history"] if h["role"] == "user"][0]["id"]): {"items": [{"title": "Страница «О нас»", "state": "done", "url": site["url"], "back": "", "note": ""}], "back": {"can": True, "state": "", "why": "", "text": ""}}}
    say["history"] = lambda d: d["history"][:1] + [{**d["history"][1], "text": "Готово: [страница «О нас»](http://127.0.0.1:18297/robots.txt). Чужая ссылка: https://evil.example/x"}]; again()
    u.ok(p.locator(".sx-ai-done").count() == 1 and p.locator("#sx-ai-messages a[href*='evil']").inner_text() == "https://evil.example/x" and "noreferrer" in p.locator("#sx-ai-messages a[href*='evil']").get_attribute("rel"), "what is done on the site; a foreign address is a link that shows itself"); u.shot("done")
    p.locator(".sx-ai-revert").click(); p.wait_for_selector(".sx-ai-revert-part"); u.ok("Останется как есть: 1" in u.dialog().inner_text(), "«Вернуть как было»: what comes back and what does not"); u.shot("revert")
    u.dialog().get_by_role("button", name="Вернуть", exact=True).click(); u.idle(); u.ok(posts[-1][0] == "revert", "and it is asked for")
    p.locator("#sx-ai-messages a", has_text="страница «О нас»").first.click(); p.wait_for_selector(".sx-ai-result iframe"); f = p.locator(".sx-ai-result iframe")
    u.ok("allow-top-navigation" not in f.get_attribute("sandbox") and p.locator(".sx-ai-result a[target=_blank]").count() == 1, "a page of the site beside the conversation, with a way to a tab of its own"); p.locator(".sx-ai-result button[title='Закрыть']").click()
    units = lambda **k: (lambda d: {**(d.get("units") or {}), "connected": True, "refusal": None, "warning": None, **k})
    say["units"] = units(balance=90000, warning="Осталось мало юнитов: 90 тыс."); again(); u.ok("Выбрать тариф" in u.text("#sx-ai-unitsWarn"), "few units: a warning with «Выбрать тариф»"); u.shot("units-low")
    say["units"] = units(balance=0, refusal="Юниты закончились."); say["models"] = lambda d: d["models"]; again(); u.ok("Юниты закончились" in u.text("#sx-ai-limit") and "Выбрать тариф" in u.text("#sx-ai-limit"), "none: the reason and the same way out"); u.shot("units-none")
    before = len(u.asked); u.send("Ещё"); u.idle(); u.ok(not any("/message" in a[2] for a in u.asked[before:]) and "Ещё" in u.text("[data-sx-rte-editor]"), "nothing is sent, the text stays"); p.keyboard.press("Control+A"); p.keyboard.press("Delete")
    p.locator("#sx-ai-limit button").click(); u.dialog().locator("input[type=checkbox]").check(); u.dialog().locator("button[type=submit]").click(); p.wait_for_selector("text=Заявка принята"); u.ok("SkeekS свяжется" in u.dialog().inner_text(), "the request for a tariff is taken"); u.shot("tariff-done"); p.keyboard.press("Escape")
    say.clear(); say["project"] = home; p.locator("#sx-ai-newChat").click(); u.idle(); u.ok("О нас" in u.text(".sx-ai-ideas"), "examples about pages — where there is a site")
    u.ok(not u.errors, "no errors on the pages"); u.close()


def memory(pw):
    """A record proposed for the project's memory: the answers of the CRM are changed on the way to the window; the rules themselves — memory-proposal-stand.php of cms-ai-service."""
    u = Person(pw, ids["vera"]); p = u.p; u.welcome(); u.send("Память " + T); u.done(); asked = []; box = p.locator(".sx-ai-memory"); bad = '<img src=x onerror="window.bad=1"> **и**'
    card = {"id": "a" * 16, "messageId": 0, "note": "Новый адрес", "saved": False, "canSave": True, "reason": None, "changes": [{"section": "instructions", "action": "replace", "old": "старый", "text": bad}, {"section": "skills", "action": "remove", "old": "## A"}]}
    def change(route):
        r = route.fetch(); d = r.json()
        if d.get("history"): d["memoryProposal"] = card and {**card, "messageId": int(d["history"][-1]["id"])}
        route.fulfill(response=r, json=d)
    def save(route):
        asked.append(json.loads(route.request.post_data)); first = len(asked) == 1
        if first: route.fulfill(status=409, json={"error": "Память проекта изменилась.", "code": "conflict"})
        else: card.update(saved=True); route.fulfill(json={"memoryProposal": card})
    p.route(re.compile("/ai/api/chat\\?"), change); p.route(re.compile("/ai/api/memory-save"), save); p.reload(); u.ready(); box.wait_for()
    u.ok(bad in box.inner_text() and box.locator("img").count() == 0 and "Убрать из «Навыков проекта»" in box.inner_text() and box.evaluate("b=>b.previousElementSibling.matches('article.assistant')"), "the card under the answer, its text is only text")
    box.get_by_role("button", name="Изменить").click(); field = box.locator("textarea"); u.ok(field.count() == 1, "only the new text can be changed"); field.fill("своё"); box.get_by_role("button", name="Сохранить").click(); box.locator("[role=alert]:not(:empty)").wait_for()
    u.ok("изменилась" in box.inner_text() and field.input_value() == "своё", "a refusal is on the card, what is typed stays"); box.get_by_role("button", name="Сохранить").click(); p.wait_for_selector(".sx-ai-memory.is-saved")
    u.ok(asked[1]["texts"] == {"0": "своё"} and asked[1]["id"] == "a" * 16 and "Сохранено в памяти проекта" in box.inner_text(), "saved with his own words")
    card.update(saved=False, canSave=False, reason="Проект в архиве."); p.reload(); u.ready(); box.wait_for(); u.ok(box.get_by_role("button", name="Сохранить").count() == 0 and "Проект в архиве." in box.inner_text(), "it cannot be saved: no button, the reason is there")
    u.ok(not u.errors and not p.evaluate("window.bad"), "no errors on the pages"); u.close()


def models(pw):
    """A model that is not for a site and a dear continuation: the answers of the CRM are changed on the way to the window; the rules themselves — client-models-stand.php of cms-ai-service."""
    u = Person(pw, ids["vera"]); p = u.p; u.welcome(); u.send("Модели " + T); u.done(); say = {}; line = p.locator("#sx-ai-resume"); note = p.locator("#sx-ai-modelNote")
    def change(route):
        r = route.fetch(); d = r.json()
        if d.get("chatId") or "/new" in route.request.url: d.update(say)
        route.fulfill(response=r, json=d)
    p.route(re.compile("/ai/api/(chat|new)\\?"), change)
    again = lambda: (p.reload(), u.ready())
    say.update(models=[{"code": "fast", "title": "Быстрая", "available": False, "reason": "Для работы с сайтом выберите «Стандартная».", "note": "не для сайта"}, {"code": "standard", "title": "Стандартная", "available": True}, {"code": "strong", "title": "Сильная", "available": True}],
        model="standard", modelNotice="Для работы с сайтом «Быстрая» не подходит. Следующее поручение выполнит «Стандартная».", resume={"after": 0, "costs": {"standard": {"units": 113400, "text": "110 тыс."}, "strong": {"units": 414000, "text": "410 тыс."}}}); again()
    first = p.locator("#sx-ai-model option").first
    u.ok(first.evaluate("o=>o.disabled") and first.inner_text() == "Быстрая — не для сайта" and first.get_attribute("title").endswith("выберите «Стандартная».") and p.input_value("#sx-ai-model") == "standard", "a model that is not for the site cannot be chosen and says why")
    u.ok("Следующее поручение выполнит «Стандартная»" in note.inner_text(), "the change of the model is said, not made in silence")
    u.ok("примерно 110 тыс. юнитов" in line.inner_text() and "не перейдут" in line.inner_text(), "what going on costs"); u.shot("resume")
    p.select_option("#sx-ai-model", "strong"); u.ok("410 тыс." in line.inner_text(), "another model — another sum")
    u.send("Дальше " + T); u.done(2); u.ok(any("/message" in a[2] for a in u.asked), "nothing is asked, the message goes")
    say["resume"] = {"after": 3, "costs": say["resume"]["costs"]}; again(); early = line.is_hidden(); p.wait_for_timeout(3600)
    u.ok(early and line.is_visible(), "the break may come while the page is open")
    # A connection out of its limit: said in advance, nothing is sent, the text stays; the line goes by itself.
    said = "Помощник временно недоступен. Попробуйте снова после 18:40."; say["engineLimits"] = {c: {"text": said, "left": 6} for c in ("fast", "standard", "strong")}; again(); count = p.locator("#sx-ai-messages article").count()
    u.type("Подожду"); p.keyboard.press("Enter"); p.wait_for_timeout(400)
    u.ok(u.text("#sx-ai-limit") == said and line.is_hidden() and p.locator("#sx-ai-messages article").count() == count and "Подожду" in u.text("[data-sx-rte-editor]"), "a spent limit of the connection: when to come back, the text stays, no tariff is offered")
    p.wait_for_timeout(6500); u.ok(p.locator("#sx-ai-limit").is_hidden() and line.is_visible(), "and it goes by itself"); say.pop("engineLimits")
    say["units"] = {"connected": True, "balance": 0, "refusal": "Юниты закончились.", "warning": None}; again(); u.ok(line.is_hidden(), "no units: only that is said")
    say.pop("units"); say["resume"]["after"] = 0; again(); u.type("Недописанное"); say.update(resume=None, modelNotice=None); before = u.text("#sx-ai-chats"); p.get_by_role("button", name="Начать новый чат").click(); u.idle()
    u.ok(line.is_hidden() and "Недописанное" in u.text("[data-sx-rte-editor]") and p.locator("#sx-ai-messages article").count() == 0 and u.text("#sx-ai-chats").count("Модели " + T) >= 1, "a new chat with the text that was typed; the former one stays in the list")
    u.ok(not u.errors, "no errors on the pages"); u.close()


def down(pw):
    """The CRM is switched off: run it alone, with DOWN and UP — commands that stop and start the way to the CRM."""
    import subprocess
    u = Person(pw, ids["vera"]); p = u.p; u.welcome(); u.send("Обрыв " + T); u.done(); go = lambda name: subprocess.run(os.environ[name], shell=True, check=True, capture_output=True)
    try:
        go("DOWN"); u.type("Не потеряйся"); p.keyboard.press("Enter"); p.wait_for_function("document.querySelector('#sx-ai-status').textContent", timeout=60000)
        t = u.text("#sx-ai-status"); u.ok(re.search("Повторите|повторите|минут", t) and not re.search("curl|connect|HTTP|50\\d", t, re.I), "the CRM is silent, a message is not taken: " + t); u.shot("down-chat")
        u.ok("Не потеряйся" in u.text("[data-sx-rte-editor]"), "the text is in the field"); p.reload(); u.ready(); u.ok("Помощник сейчас недоступен" in u.text(".sx-ai-screen"), "a reload: a screen with words and «Повторить»"); u.shot("down")
    finally: go("UP")
    p.wait_for_timeout(1500); p.get_by_role("button", name="Повторить").click(); u.ready(); u.ok("Обрыв " + T in u.text("#sx-ai-messages") and "Не потеряйся" in u.text("[data-sx-rte-editor]"), "it is back: the same chat and the text")
    u.ok(not u.errors, "no errors on the pages"); u.close()


def run(part, pw):
    try: part(pw)
    except SystemExit: raise
    except Exception as e:
        if last: last.shot("fail"); print("STATUS", last.text("#sx-ai-status") if last.p.locator("#sx-ai-status").count() else "", last.errors)
        raise SystemExit("FAILED: " + str(e).split("\n")[0] + " @" + str([f.lineno for f in __import__("traceback").extract_tb(e.__traceback__) if f.filename == __file__][-1:]))


with sync_playwright() as pw:
    for part in sys.argv[2:] or ["guest", "first", "work", "project", "switch", "door", "looks", "states", "models", "memory"]: PART = part; run(globals()[part], pw)
print("PASSED", n)
