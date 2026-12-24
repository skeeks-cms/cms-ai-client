"""Links in an answer (Playwright, no stand): appendLinks() of window.js on its own page. python tests/links.py"""
import pathlib, re, sys
from playwright.sync_api import sync_playwright
code = pathlib.Path(__file__).parent.parent.joinpath("src/window/assets/window.js").read_text(encoding="utf8").replace("\r\n", "\n")
code = code[code.index("/** Sites the answer may link to as its own"):code.index("// Steps of the active run inside the conversation")]
LONG = "https://evil.example/?d=" + "a" * 200
# text, [(words, address, foreign)], what a person reads
CASES = [
    ("Главная [LabTile](https://labtile.ru/) доступна.", [("LabTile", "https://labtile.ru/", True)], "Главная LabTile (labtile.ru) доступна."),
    ("Смотрите https://labtile.ru.", [("https://labtile.ru", "https://labtile.ru/", True)], "Смотрите https://labtile.ru."),
    ("(https://a.ru/x?y=1), дальше", [("https://a.ru/x?y=1", "https://a.ru/x?y=1", True)], "(https://a.ru/x?y=1), дальше"),
    ("[skeeks.com](https://evil.example/login)", [("skeeks.com", "https://evil.example/login", True)], "skeeks.com (evil.example)"),
    ("[Сайт](https://пример.рф/)", [("Сайт", "https://xn--e1afmkfd.xn--p1ai/", True)], "Сайт (пример.рф)"),
    ("[Банк](https://sbеrbank.ru/)", [("Банк", "https://xn--sbrbank-8gg.ru/", True)], "Банк (xn--sbrbank-8gg.ru)"),
    ("https://sbеrbank.ru/", [("https://sbеrbank.ru/", "https://xn--sbrbank-8gg.ru/", True)], "https://sbеrbank.ru/ (xn--sbrbank-8gg.ru)"),
    ("[a](https://skeeks.com@evil.example/)", [], "[a](https://skeeks.com@evil.example/)"),
    ("[итог](" + LONG + ")", [], "[итог](" + LONG + ")"),
    ("[x](javascript:alert(1)) и [y](data:text/html,1)", [], "[x](javascript:alert(1)) и [y](data:text/html,1)"),
    ("[p](//evil.example/)", [], "[p](//evil.example/)"),
    ("[О нас](https://site.example/about) и https://site.example/", [("О нас", "https://site.example/about", False), ("https://site.example/", "https://site.example/", False)], "О нас и https://site.example/"),
    ("[<img src=x onerror=window.bad=1>](https://a.ru/)", [("<img src=x onerror=window.bad=1>", "https://a.ru/", True)], "<img src=x onerror=window.bad=1> (a.ru)"),
    ("договор/счёт и 1/2, и/или", [], "договор/счёт и 1/2, и/или"),
    ("https://a.ru:8443/x https://b.ru/я", [("https://a.ru:8443/x", "https://a.ru:8443/x", True), ("https://b.ru/я", "https://b.ru/%D1%8F", True)], "https://a.ru:8443/x https://b.ru/я"),
]
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="chrome"); p = b.new_page(); p.route("**/*", lambda r: r.fulfill(body="<div id=t></div>", content_type="text/html; charset=utf-8")); p.goto("https://chat.example/")
    p.evaluate("c=>{(0,eval)('var host={client:true},current={project:{target:{url:\"https://site.example/\"}}};'+c+';window.run=(t,client)=>{host.client=client;const d=document.getElementById(\"t\");d.replaceChildren();appendLinks(d,t);return {text:d.textContent,html:d.children.length,links:[...d.querySelectorAll(\"a\")].map(a=>[a.textContent,a.href,a.rel.includes(\"noreferrer\"),a.target,a.title])}}')}", code)
    bad = 0
    for text, links, seen in CASES:
        got = p.evaluate("t=>run(t,true)", text)
        good = [tuple(x[:3]) for x in got["links"]] == links and (seen is None or got["text"] == seen) and got["html"] == len(links) and all(x[3] == "_blank" for x in got["links"])
        bad += not good; print("ok" if good else "FAILED", text[:60], "" if good else got)
    own = p.evaluate("t=>run(t,false)", "[Задача](/~x/task?id=5)"); good = [x[:3] for x in own["links"]] == [["Задача", "https://chat.example/~x/task?id=5", False]] and not p.evaluate("t=>run(t,true)", "[Задача](/~x/task?id=5)")["links"]
    bad += not good; print("ok" if good else "FAILED", "a relative address: a link of the CRM for an employee, text for a client")
    good = not p.evaluate("()=>window.bad"); bad += not good
    b.close(); sys.exit(1 if bad else print("OK:", len(CASES) + 2, "checks") or 0)
