"""The sign-in in a small window (Playwright): the same stands as tests/browser.py, people with the password PASSWORD in the CRM.

    BROWSER=chrome|firefox THEME=light|dark python tests/login.py '<ids.json>' [part …]
    parts: ways, refusals, blocked, foreign, tabs, door, again, alone, phone

The CRM of the stand asks for the consent every time, as it does for a real site: `'oauth2Server' => ['consentLifetime' => -1]` (for an address of this computer it is remembered otherwise).
PHONE_ANNA, PHONE_OUT — telephones of the people.
"""
import json, os, re, sys, time
from playwright.sync_api import sync_playwright
SITE = os.environ.get("SITE", "http://localhost:8085"); CRM = os.environ.get("CRM", "http://127.0.0.1:18297"); SHOTS = os.environ.get("SHOTS", "shots"); KIND = os.environ.get("BROWSER", "chrome"); DARK = os.environ.get("THEME") == "dark"
PHONE = {"anna": os.environ.get("PHONE_ANNA", "+7 900 555-01-01"), "out": os.environ.get("PHONE_OUT", "+7 900 555-03-03")}; PASSWORD = os.environ.get("PASSWORD", "stand-login-1")
ids = json.loads(open(sys.argv[1], encoding="utf8").read()); os.makedirs(SHOTS, exist_ok=True); n = 0; page = None


def ok(what, text):
    global n
    if not what:
        for i, q in enumerate(page.context.pages if page else []):
            try: print("  page", i, q.url[:110]); q.screenshot(path=f"{SHOTS}/fail-{PART}-{KIND}-{i}.png")
            except Exception: pass
        raise SystemExit("FAILED: " + text)
    n += 1; print("ok", n, text)


def shot(p, name): p.wait_for_timeout(250); p.screenshot(path=f"{SHOTS}/{name}-{KIND}{'-dark' if DARK else ''}.png")


def person(b, who=None, w=1280, h=850, touch=False, script=None, path="/"):
    """A browser of its own; who — already signed in to the CRM."""
    global page
    c = b.new_context(viewport={"width": w, "height": h}, color_scheme="dark" if DARK else "light", locale="ru-RU", **({"has_touch": True, "is_mobile": True} if touch and KIND != "firefox" else {"has_touch": touch}))
    c.set_default_timeout(12000)
    c.route(lambda url: not re.match(r"(http://(localhost|127\.0\.0\.1):|data:|blob:|about:|https://fonts\.)", url), lambda r: r.abort())
    if script: c.add_init_script(script)
    c.errors = []; c.on("weberror", lambda e: c.errors.append(str(e.error)) if SITE in (e.page.url if e.page else "") else None)
    page = p = c.new_page()
    if who: p.goto(CRM + f"/site?id={ids[who]}", wait_until="commit")
    p.goto(SITE + path); p.add_style_tag(content=".sx-legal-cookie{display:none!important}")
    return p


HEADER = ".sx-site-header a[href='/ai/login']"
def click(p, sel=HEADER):
    with p.expect_popup() as q: p.locator(sel).first.click()
    return q.value
def allow(q, decision="allow"): q.locator(f"button[value={decision}]").click()
def gone(q):
    end = time.time() + 10
    while not q.is_closed() and time.time() < end: page.wait_for_timeout(50)
    return q.is_closed()
def ready(p):
    """The chat is drawn: the panel is in the page before its script has begun."""
    p.locator("[data-sx-rte-editor]").wait_for(); p.wait_for_function("!document.querySelector('.sx-ai-panel').classList.contains('is-loading') && document.querySelector('.sx-ai-who')?.textContent.trim()"); p.wait_for_timeout(400)
def says(p, text): p.wait_for_function("t=>[...document.querySelectorAll('.sx-aisite-word,[data-sx-ai-word]')].some(e=>e.checkVisibility() && e.textContent.includes(t))", arg=text)
def password(q, who):
    """The CRM's own sign-in, as a person does it."""
    f = q.locator(".sx-auth-action:visible"); f.locator("input.sx-phone").evaluate("(e,v)=>{e.value=v}", PHONE[who])
    if f.locator("input[type=checkbox]").count(): f.locator("input[type=checkbox]").check()
    f.locator("button[type=submit]").click(); q.locator("input[type=password]:visible").fill(PASSWORD); q.locator(".sx-auth-action:visible button[type=submit]").click()


def ways(b):
    p = person(b); text = "Первая строка\nвторая"
    p.fill("#sx-ai-text", text); p.keyboard.press("Enter"); q = click(p, "#sx-ai-access a[href='/ai/login']")
    q.wait_for_selector("input.sx-phone:visible"); says(p, "Завершите вход")
    ok(p.url == SITE + "/" and q.url.startswith(CRM + "/~login"), "a guest: the page stays, the sign-in is in a window of its own"); shot(p, "1-waits")
    q.set_viewport_size({"width": 480, "height": 640}); shot(q, "2-login")
    ok(q.evaluate("window.opener===null") and q.locator("header,footer").count() == 0, "the sign-in has no hold of the page; no header and footer of the CRM")
    box = q.locator(".sx-auth-action:visible button[type=submit]").bounding_box(); ok(box["y"] + box["height"] < 640 and q.evaluate("document.documentElement.scrollWidth<=innerWidth"), "it fits")
    p.evaluate("document.querySelector('#sx-ai-access').close()"); before = len(p.context.pages); p.locator(HEADER).click(); p.wait_for_timeout(500); ok(len(p.context.pages) == before, "«Войти» once more — the same window, not a second one")
    password(q, "anna"); q.wait_for_selector("button[value=allow]"); shot(q, "3-consent"); box = q.locator("button[value=allow]").bounding_box()
    ok(box["y"] + box["height"] <= 640, "after the password — the consent, its buttons are in sight")
    p.evaluate("window.mark=1"); allow(q); ok(gone(q), "the window closes by itself"); ready(p)
    ok(p.evaluate("window.mark") is None and p.locator("[data-sx-rte-editor]").inner_text().strip() == text and "failed" not in p.url, "the chat is open in the first page, the text is in the field"); shot(p, "4-chat"); ok(not p.context.errors, "no errors " + str(p.context.errors)); p.context.close()
    p = person(b, "anna", path="/features"); q = click(p); allow(q); ok(gone(q), "from a page with a text"); ready(p); ok(p.url == SITE + "/", "— to the chat"); p.context.close()


def refusals(b):
    p = person(b, "anna"); p.fill("#sx-ai-text", "Не потеряйся")
    q = click(p); allow(q, "deny"); ok(gone(q), "«Отказать»: the window closes"); says(p, "Вы не разрешили вход"); shot(p, "5-denied")
    ok(p.input_value("#sx-ai-text") == "Не потеряйся" and p.locator(".sx-ai-panel").count() == 0, "the page works on, with words, the text is there")
    q = click(p); q.wait_for_selector("button[value=allow]"); q.close(); says(p, "Окно входа закрыто"); ok(p.input_value("#sx-ai-text") == "Не потеряйся", "the window is closed by the person — words, the text is there")
    q = click(p); allow(q); ok(gone(q), "and the next one works"); ready(p); ok(p.locator("[data-sx-rte-editor]").inner_text().strip() == "Не потеряйся", "the text without having been sent by the guest is in the field"); p.context.close()


def blocked(b):
    p = person(b, "anna", script="window.open=()=>null"); p.fill("#sx-ai-text", "Сам"); p.locator(HEADER).click(); p.wait_for_selector("button[value=allow]"); allow(p); ready(p)
    ok(len(p.context.pages) == 1 and p.locator("[data-sx-rte-editor]").inner_text().strip() == "Сам", "the window is blocked: the way in the page itself, the text is kept"); p.context.close()
    p = person(b, "anna")
    with p.context.expect_page() as t: p.locator(HEADER).click(modifiers=["Control"])
    t = t.value; t.wait_for_selector("button[value=allow]"); allow(t); t.wait_for_url(SITE + "/**"); ready(t); ok(p.locator(".sx-ai-panel").count() == 0 and not t.is_closed(), "a click with Ctrl — a tab, as any link"); p.context.close()


def foreign(b):
    p = person(b, "anna"); q = click(p); q.wait_for_selector("button[value=allow]"); word = p.evaluate("performance.getEntriesByType('navigation').length")
    # The same server by another address: another origin, a tab of the same browser.
    other = p.context.new_page(); other.goto(SITE.replace("localhost", "127.0.0.1") + "/robots.txt"); own = p.context.new_page(); own.goto(SITE + "/robots.txt")
    js = "async()=>{const c=new BroadcastChannel('sx-ai-login');for(const window of ['',null,'0'.repeat(32),undefined])for(const how of ['in','failed'])c.postMessage({window,how,text:'ЧУЖОЕ'});await new Promise(r=>setTimeout(r,300))}"
    p.evaluate("window.mark=1"); other.evaluate(js); own.evaluate(js); p.evaluate("postMessage({window:'0'.repeat(32),how:'in'},'*')"); p.wait_for_timeout(500)
    ok(p.evaluate("window.mark") == 1 and "ЧУЖОЕ" not in p.inner_text("body") and not q.is_closed(), "messages of another origin, of other tabs and by postMessage change nothing")
    # What the window says about itself: only the word, the result and its text.
    own.evaluate("window.got=[];new BroadcastChannel('sx-ai-login').onmessage=e=>window.got.push(e.data);0"); allow(q); ok(gone(q), "the real answer is taken"); ready(p); got = own.evaluate("window.got"); said = [g for g in got if "how" in g]
    ok(len(said) == 1 and set(said[0]) == {"window", "how", "text"} and re.fullmatch("[0-9a-f]{32}", said[0]["window"]) and said[0]["how"] == "in" and said[0]["text"] == "", "no code, key or person in the message"); p.context.close()


def tabs(b):
    p = person(b, "anna"); r = p.context.new_page(); r.goto(SITE + "/questions"); q1 = click(p); q1.wait_for_selector("button[value=allow]"); q2 = click(r); q2.wait_for_selector("button[value=allow]"); r.evaluate("window.mark=1")
    allow(q1); ok(gone(q1), "two tabs, two windows: the first is signed in"); ready(p); ok(r.evaluate("window.mark") == 1 and not q2.is_closed(), "the second tab does not take it as its own")
    allow(q2); ok(gone(q2), "the second one too"); ready(r); ok([c["name"] for c in p.context.cookies(SITE) if c["name"].startswith("sx_ai")] == ["sx_ai"], "nothing is left of the two beginnings but one session"); p.reload(); ready(p); ok(p.locator(".sx-ai-who").count() == 1, "and the first goes on"); p.context.close()


def door(b):
    p = person(b); q = click(p); password(q, "out"); q.wait_for_selector("button[value=allow]"); allow(q); ok(gone(q), "the door is closed: the window closes as well"); p.wait_for_selector("text=Доступ скоро откроется"); shot(p, "6-door"); ok(True, "«Доступ скоро откроется» in the first page"); p.context.close()


def again(b):
    p = person(b, "anna"); q = click(p); allow(q); gone(q); ready(p)
    p.evaluate("fetch('/ai/logout',{method:'POST',headers:{'X-CSRF-Token':document.querySelector('meta[name=csrf-token]').content}})"); p.wait_for_timeout(1200); p.keyboard.press("Escape")
    p.locator("[data-sx-rte-editor]").click(); p.keyboard.type("Ещё здесь"); p.keyboard.press("Enter"); p.wait_for_selector("text=Войдите снова"); q = click(p, "dialog[open] button:has-text('Войти снова')"); allow(q); p.evaluate("window.mark=1"); ok(gone(q), "the sign-in has ended in an open chat: «Войти снова» — in a window too"); p.wait_for_function("!window.mark"); ready(p)
    ok(p.locator("[data-sx-rte-editor]").inner_text().strip() == "Ещё здесь", "the text is there"); p.context.close()


def alone(b):
    p = person(b, "anna"); q = click(p); q.wait_for_selector("button[value=allow]"); keep = p.context.new_page(); keep.goto(SITE + "/robots.txt"); p.close(); allow(q); q.wait_for_selector("text=Вы вошли"); q.wait_for_timeout(700)
    global page; page = q
    ok(not q.is_closed() and q.url == SITE + "/ai/return" and q.locator("#close").count() == 1, "nobody waits any more: words and a button, no code in the address"); shot(q, "7-alone")
    q.locator("a").click(); ready(q); ok(True, "«Открыть чат здесь»"); q.context.close()


def phone(b):
    p = person(b, "anna", w=390, h=800, touch=True); p.fill("#sx-ai-text", "С телефона"); p.locator(HEADER).first.click(); p.wait_for_selector("button[value=allow]"); shot(p, "8-phone-consent"); allow(p); ready(p)
    ok(len(p.context.pages) == 1 and p.locator("[data-sx-rte-editor]").inner_text().strip() == "С телефона", "a phone: no small window, the text is kept"); shot(p, "9-phone-chat"); p.context.close()
    p = person(b, w=390, h=800, touch=True); p.locator(HEADER).first.click(); p.wait_for_selector("input.sx-phone:visible"); shot(p, "8-phone-login"); ok(p.evaluate("document.documentElement.scrollWidth<=innerWidth"), "the sign-in fits a phone"); p.context.close()


with sync_playwright() as pw:
    b = pw.firefox.launch() if KIND == "firefox" else pw.chromium.launch(channel="chrome")
    for part in sys.argv[2:] or ["ways", "refusals", "blocked", "foreign", "tabs", "door", "again", "alone", "phone"]:
        PART = part
        try: globals()[part](b)
        except SystemExit: raise
        except Exception as e:
            print(str(e)[:300]); ok(False, part + " @" + str([f.lineno for f in __import__("traceback").extract_tb(e.__traceback__) if f.filename == __file__][-2:]))
print("PASSED", n)
