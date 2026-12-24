"""Links and names of files in an answer (Playwright, no stand): appendLinks(), appendAnswer() and openFiles() of window.js on their own page. python tests/links.py"""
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
# text, what a person reads, [(words, place, path)] of the files that are there; in the draft: заметка.txt, отчёт (1).docx, texts/a b.md; in the project: plan.md, texts/menu.md
FILES = [
    ("Готово: [заметка.txt](/work/заметка.txt).", "Готово: заметка.txt.", [("заметка.txt", "draft", "заметка.txt")]),
    ("[/work/заметка.txt](/work/%D0%B7%D0%B0%D0%BC%D0%B5%D1%82%D0%BA%D0%B0.txt)", "заметка.txt", [("заметка.txt", "draft", "заметка.txt")]),
    ("[Отчёт](/work/отчёт (1).docx) и [ещё](</work/texts/a b.md>)", "Отчёт и ещё", [("Отчёт", "draft", "отчёт (1).docx"), ("ещё", "draft", "texts/a b.md")]),
    ("Файл /work/заметка.txt. Дальше", "Файл заметка.txt. Дальше", [("заметка.txt", "draft", "заметка.txt")]),
    ("[план](/project/plan.md) и [меню](/work/texts/menu.md:12)", "план и меню", [("план", "project", "plan.md"), ("меню", "project", "texts/menu.md")]),
    ("[заметка.txt](заметка.txt), [итог](sandbox:/work/заметка.txt)", "заметка.txt, итог", [("заметка.txt", "draft", "заметка.txt"), ("итог", "draft", "заметка.txt")]),
    ("[нет](/work/нет.txt), [лог](/tmp/x/log.txt), /engine/auth.json", "нет, лог, auth.json", []),
    ("[a](/work/../engine/auth.json) [b](../../etc/passwd) [c](/project/%2e%2e/x.txt)", "a b c", []),
    ("[/etc/passwd](/etc/passwd) [d](C:\\Users\\x\\y.txt) [e](file:///etc/hosts)", "passwd d e", []),
    ("[папка](/work/) и [сайт](labtile.ru) [якорь](#раздел)", "папка и [сайт](labtile.ru) [якорь](#раздел)", []),
    ("[<img src=x onerror=window.bad=1>](/work/заметка.txt)", "<img src=x onerror=window.bad=1>", [("<img src=x onerror=window.bad=1>", "draft", "заметка.txt")]),
    ("договор/work/x и https://a.ru/work/x", "договор/work/x и https://a.ru/work/x", []),
]
# text, its quotes, what a person reads
QUOTES = [
    ("Вы писали:\n> Сайт **новый**\n>\n> и ещё\nДальше", ["Сайт новый\n\nи ещё"], "Вы писали:Сайт новый\n\nи ещёДальше"),
    ("> <img src=x onerror=window.bad=1>", ["<img src=x onerror=window.bad=1>"], "<img src=x onerror=window.bad=1>"),
    (">5 кг и a > b", [], ">5 кг и a > b"),
    ("```\n> build\n```\n> цитата", ["цитата"], "```\n> build\n```цитата"),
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
    p.evaluate("()=>{(0,eval)(`var chatId=5,opened=[],asked=[],fmName=p=>p.slice(p.lastIndexOf('/')+1),projectId=()=>9,el=()=>document.getElementById('t'),fmFetch=async(op,q)=>(asked.push([op,q.chat,q.project]),{files:(q.chat?['заметка.txt','отчёт (1).docx','texts/a b.md']:['plan.md','texts/menu.md','заметка.txt']).map(path=>({path}))});showFile=(p,s)=>opened.push([p,s]);window.read=async t=>{const d=el();opened.length=asked.length=0;d.replaceChildren();appendAnswer(d,t);const first=d.textContent;await openFiles();const b=[...d.querySelectorAll('button')];b.forEach(x=>x.click());return {first,text:d.textContent,files:b.map((x,i)=>[x.textContent,opened[i][1],opened[i][0]]),links:[...d.querySelectorAll('a')].map(a=>a.href),asked:asked.length}}`)}")
    for text, seen, files in FILES:
        got = p.evaluate("t=>read(t)", text); good = got["text"] == seen and [tuple(f) for f in got["files"]] == files and all("/work" not in a or "a.ru" in a for a in got["links"]) and not re.search(r"\]\(/(work|project|tmp|engine)", got["first"])
        bad += not good; print("ok" if good else "FAILED", text[:60], "" if good else got)
    # A way out of the folder is refused before the list is asked, whatever the list says.
    good = p.evaluate("()=>['/work/../x.txt','/project/a/%2e%2e/x.txt','../x.txt','/work/a\\\\x.txt','/tmp/x.txt','C:/x.txt'].every(a=>answerFile(a).place===null)"); bad += not good; print("ok" if good else "FAILED", "ways out and folders of the machine are never asked for")
    good = p.evaluate("t=>read(t)", "Обычный ответ без файлов")["asked"] == 0; bad += not good; print("ok" if good else "FAILED", "no files named: the list is not asked for")
    # Quotes: lines of «> » stand apart without the sign, the rest is as it was.
    for text, quotes, seen in QUOTES:
        got = p.evaluate("t=>{const d=document.getElementById('t');d.replaceChildren();appendQuoted(d,t);const q=[...d.querySelectorAll('blockquote')];return {quotes:q.map(b=>b.textContent),text:d.textContent,html:d.querySelectorAll('img,script').length}}", text)
        good = got["quotes"] == quotes and got["text"] == seen and not got["html"]; bad += not good; print("ok" if good else "FAILED", text[:60].replace("\n", "|"), "" if good else got)
    good = not p.evaluate("()=>window.bad"); bad += not good
    b.close(); sys.exit(1 if bad else print("OK:", len(CASES) + len(FILES) + len(QUOTES) + 4, "checks") or 0)
