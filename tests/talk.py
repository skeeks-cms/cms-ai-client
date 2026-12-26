# Окно разговора гостя на стенде: python tests/talk.py [часть …]. Модель подставная, пределы CRM сняты, данные вымышленные. Только стенд: таблицы разговоров очищаются.
import os, sys, json, subprocess, urllib.request
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
U=os.getenv('TALK_SITE','http://localhost:18486/'); FAKE=os.getenv('TALK_FAKE','http://localhost:18465'); DB=os.getenv('TALK_DB','stk-db'); SHOTS=os.getenv('TALK_SHOTS','shots'); out=[]  # портал, подставная модель, контейнер базы CRM (база crm), папка снимков
def ok(c,w,*m): out.append(('ok ' if c else 'FAILED ')+w+('' if c else ' '+str(m)[:400]))
def script(a): urllib.request.urlopen(urllib.request.Request(FAKE+'/script',json.dumps(a).encode(),method='PUT')).read()
def sql(q): return subprocess.run(['docker','exec',DB,'mysql','-uroot','-proot','-N','crm','-e',q],capture_output=True,text=True,encoding='utf-8').stdout.strip()
def page(b,phone=False,**k):
    c=b.new_context(viewport={'width':390,'height':844} if phone else {'width':1440,'height':900},is_mobile=phone,has_touch=phone,**k); c.route(lambda u:'localhost' not in u,lambda r:r.abort()); p=c.new_page(); p.er=[]; p.on('pageerror',lambda e:p.er.append(str(e))); p.goto(U); p.evaluate("document.querySelector('.sx-legal-cookie')?.remove()"); return p
def start(p,t='Открываем кофейню «Зерно», нужен сайт'):
    p.fill('#request-text',t); p.click('#request .sx-btn'); p.wait_for_selector('#sx-talk[open]'); p.check('#sx-talk-agree'); p.click('[data-begin] [type=submit]'); p.wait_for_selector('.is-assistant:not(.is-waiting)')
N='document.querySelectorAll(".is-assistant:not(.is-waiting)").length'
def say(p,t):
    n=p.evaluate(N); p.fill('#sx-talk-text',t); p.click('[data-say] [type=submit]'); p.wait_for_function('n=>'+N+'>n',arg=n)
def full(b,phone=False):
    w='390: ' if phone else '1440: '; p=page(b,phone); p.fill('#request-text','Открываем кофейню «Зерно», нужен сайт'); p.click('#request .sx-btn'); p.wait_for_selector('#sx-talk[open]')
    ok('ИИ-помощник, а не человек' in p.inner_text('#sx-talk') and 'может ошибаться' in p.inner_text('#sx-talk') and p.input_value('#sx-talk-first').startswith('Открываем') and not p.is_checked('#sx-talk-agree'),w+'сказано об ИИ, описание перенесено, галочка снята')
    p.click('[data-begin] [type=submit]'); ok('нужно согласие' in p.inner_text('[data-alert]') and p.locator('.sx-talk-window__line').count()==0,w+'без согласия ничего не ушло')
    p.check('#sx-talk-agree'); p.click('[data-begin] [type=submit]'); p.wait_for_selector('.is-assistant:not(.is-waiting)'); say(p,'8 900 000-00-03, <img src=x onerror=window.bad=1>'); say(p,'Тестовая улица, 5, с 8 до 20')
    ok(p.evaluate('window.bad===undefined') and p.locator('#sx-talk img').count()==0,w+'разметка в словах не выполняется')
    p.reload(); p.wait_for_selector('#sx-talk[open]'); ok(p.locator('.is-user').count()==3 and '8 900 000-00-03' in p.inner_text('[data-log]') if not phone else p.locator('.is-user').count()==3,w+'обновление страницы: разговор продолжается')
    say(p,'Сами обжариваем зерно'); ok(p.locator('[data-options] button').count()==2 and p.is_visible('#sx-talk-text'),w+'вопрос о фото с вариантами, список его не закрыл')
    n=p.evaluate(N); p.click('[data-options] button >> text=Фото нет'); p.wait_for_function('n=>'+N+'>n',arg=n); ok(p.is_hidden('[data-send]') and (phone or p.is_visible('[data-ask-send]')),w+'нужное собрано: отправить можно, но разговор не закрыт'); say(p,'Хватит, спасибо'); p.wait_for_selector('[data-send]:not([hidden])')
    t=p.inner_text('[data-part=list]'); ok(all(x in t for x in ('Тестовая улица, 5','8:00–20:00','8 900 000-00-03','Сами обжариваем зерно','Фото\nсоздать','Ответы помощника не отправляем')) and p.is_hidden('[data-own]'),w+'собрано: список, контакт и что уйдёт сотруднику',t)
    p.click('[aria-label="Изменить: Адрес"]'); p.fill('.sx-talk-window__edit textarea','Тестовая улица, 7'); p.click('.sx-talk-window__edit [type=submit]'); p.wait_for_function("document.querySelector('[data-rows]').innerText.includes('Тестовая улица, 7')"); ok(True,w+'строка поправлена на месте')
    ok(p.inner_text('[data-submit]')=='Войти и отправить' and p.is_hidden('#sx-talk-phone'),w+'сначала предложен вход'); p.click('[data-swap]'); ok(p.is_visible('#sx-talk-phone') and p.inner_text('[data-submit]')=='Отправить сотруднику',w+'«Отправить без входа»: телефон или почта, как прежде')
    p.click('[data-submit]'); ok('как к вам обращаться' in p.inner_text('[data-alert]') and p.evaluate('document.activeElement.name')=='name',w+'без имени — слова и фокус на поле')
    p.fill('#sx-talk-name','Проверка'); p.fill('#sx-talk-phone',''); p.click('[data-submit]'); ok('телефон или почту' in p.inner_text('[data-alert]'),w+'без связи — отказ'); p.fill('#sx-talk-email','lena@example.org'); p.check('#sx-talk-agree-send')
    reqs=[]; p.on('request',lambda r:r.url.endswith('/talk/send') and reqs.append(1)); before=int(sql("select count(*) from cms_lead where source_ref like 'skeeks-site:%'"))
    p.evaluate("()=>{const b=document.querySelector('[data-submit]');b.click();b.click();b.click()}"); p.wait_for_selector('[data-thanks]:not([hidden])'); ok(len(reqs)==1 and 'Бриф у нас' in p.inner_text('[data-thanks]'),w+'тройное нажатие — одна отправка',len(reqs))
    ok(p.input_value('#request-text')=='' and p.evaluate("document.documentElement.scrollWidth")<=(390 if phone else 1440) and p.er==[],w+'поле страницы свободно, ничего не вылезло, ошибок нет',p.er); p.reload(); p.wait_for_timeout(400); ok(p.evaluate("!document.getElementById('sx-talk').open"),w+'после отправки разговор сам не открывается')
def phone(b): full(b,True)
def broken(b):
    p=page(b); start(p); p.route('**/ai/talk/say',lambda r:r.abort()); p.fill('#sx-talk-text','Тестовая улица, 5, с 8 до 20'); p.click('[data-say] [type=submit]'); p.wait_for_selector('[data-alert]:not([hidden])')
    ok('Нет связи' in p.inner_text('[data-alert]') and p.input_value('#sx-talk-text')=='Тестовая улица, 5, с 8 до 20' and p.locator('.is-waiting,.is-pending').count()==0,'обрыв связи: слова в поле, повтор возможен'); p.reload(); p.wait_for_selector('#sx-talk[open]'); ok(p.input_value('#sx-talk-text')=='Тестовая улица, 5, с 8 до 20','и после обновления страницы')
    p.unroute('**/ai/talk/say'); u=[]
    def lose(r): u.append(1); r.fetch(); r.abort()
    p.route('**/ai/talk/say',lose); p.click('[data-say] [type=submit]'); p.wait_for_selector('[data-alert]:not([hidden])'); p.unroute('**/ai/talk/say'); p.click('[data-say] [type=submit]'); p.wait_for_function(N+'>=2'); p.wait_for_timeout(300); ok(p.locator('.is-user').count()==2,'ответ потерян в пути: повтор не задвоил сообщение',p.inner_text('[data-log]'))
    p.route('**/ai/talk/state',lambda r:r.abort()); p.click('.sx-talk-window__close'); p.fill('#request-text','Ещё одна кофейня'); p.click('#request .sx-btn'); p.wait_for_selector('#sx-request[open]'); ok(p.input_value('#request-dialog-text')=='Ещё одна кофейня','CRM не ответила: обычная форма со словами'); ok(p.er==[],'ошибок нет',p.er)
def plain(b):
    p=page(b); p.fill('#request-text','Столярная мастерская'); p.click('#request .sx-btn'); p.wait_for_selector('#sx-talk[open]'); p.click('[data-plain]'); p.wait_for_selector('#sx-request[open]'); ok(p.input_value('#request-dialog-text')=='Столярная мастерская' and not p.evaluate("document.getElementById('sx-talk').open"),'«Без разговора»: форма со словами')
    p.keyboard.press('Escape'); p.click('#request .sx-btn'); p.wait_for_selector('#sx-talk[open]'); p.keyboard.press('Escape'); p.wait_for_timeout(200); ok(not p.evaluate("document.getElementById('sx-talk').open"),'Escape закрывает'); 
    p.on('dialog',lambda d:d.accept()); start(p,'Кофейня'); p.click('[data-drop]'); p.wait_for_function("!document.getElementById('sx-talk').open"); p.reload(); p.wait_for_timeout(500); ok(not p.evaluate("document.getElementById('sx-talk').open") and 'sx_talk=' not in str([c['name']+'=' for c in p.context.cookies()]),'«Удалить разговор»: ключа и окна больше нет')
    c=b.new_context(java_script_enabled=False,viewport={'width':390,'height':844}); q=c.new_page(); q.goto(U); ok(not q.is_visible('#sx-talk'),'без скриптов окна разговора не видно'); q.fill('#request-text','Ателье'); q.click('#request .sx-btn'); q.wait_for_load_state(); ok('Куда ответить?' in q.inner_text('h1'),'без скриптов: прежняя страница с именем и телефоном')
def keys(b):
    p=page(b); start(p); ok(p.evaluate('document.activeElement.id')=='sx-talk-text','фокус в поле ответа'); n=p.evaluate(N); p.keyboard.type('Телефон 8 900 000-00-03'); p.keyboard.press('Shift+Enter'); p.keyboard.type('почты нет'); ok('\n' in p.input_value('#sx-talk-text'),'Shift+Enter — новая строка'); p.keyboard.press('Enter'); p.wait_for_function('n=>'+N+'>n',arg=n); ok(True,'Enter — отправить')
    ok(p.locator('[data-log]').get_attribute('aria-live')=='polite' and p.locator('#sx-talk button:not([aria-label])').evaluate_all('l=>l.every(b=>b.textContent.trim())') and p.evaluate("!document.cookie.includes('sx_talk')"),'диктору слышны ответы, кнопки названы, ключ скрипту не виден')
    say(p,'А ты какая модель?'); l=p.locator('.is-assistant a'); ok(l.count()==1 and l.get_attribute('href')==p.get_attribute('#sx-talk','data-consent') and 'ИИ-помощник SkeekS' in p.inner_text('[data-log]') and 'https://' not in p.inner_text('[data-log]'),'«какая ты модель»: помощник SkeekS и ссылка на согласие',p.inner_text('[data-log]')[-300:])
    ok('ym-hide-content' in p.get_attribute('#sx-talk','class'),'слова не попадают в запись Вебвизора')
def alone(b):
    # По одной: сценарий модели и выключатель общие.
    p=page(b); start(p); sql('update cms_ai_site_talk_switch set is_on=0'); p.fill('#sx-talk-text','Тестовая улица, 5, с 8 до 20'); p.click('[data-say] [type=submit]'); p.wait_for_selector('[data-send]:not([hidden])')
    t=p.input_value('#sx-talk-own'); ok('Открываем кофейню' in t and 'Тестовая улица, 5' in t and 'слова уже в форме' in p.inner_text('[data-reason]') and p.is_hidden('[data-say]'),'выключили посреди разговора: форма со всеми словами',t); p.screenshot(path=SHOTS+'/off-1440.png')
    p.click('[data-swap]'); p.fill('#sx-talk-name','Проверка'); p.fill('#sx-talk-phone','+7 926 000-22-33'); p.check('#sx-talk-agree-send'); p.click('[data-submit]'); p.wait_for_selector('[data-thanks]:not([hidden])'); ok('Тестовая улица, 5' in sql("select description from cms_lead order by id desc limit 1"),'и она уходит сотруднику')
    q=page(b); q.fill('#request-text','Пекарня'); q.click('#request .sx-btn'); q.wait_for_selector('#sx-request[open]'); ok(q.input_value('#request-dialog-text')=='Пекарня','выключено: сразу обычная форма'); sql('update cms_ai_site_talk_switch set is_on=1')
    p=page(b,True); start(p); script([[500,'x']]); p.fill('#sx-talk-text','Телефон 8 900 000-00-03'); p.click('[data-say] [type=submit]'); p.wait_for_selector('[data-send]:not([hidden])'); ok('8 900 000-00-03' in p.input_value('#sx-talk-own'),'движок отказал: форма, слова на месте'); p.screenshot(path=SHOTS+'/engine-390.png'); p.click('[data-tab=talk]'); ok(p.is_visible('#sx-talk-text'),'и разговор можно продолжить'); say(p,'Тестовая улица, 5'); ok(p.locator('.is-user').count()==3,'продолжили')
    p=page(b); start(p); sql("update cms_ai_site_talk set created_at=created_at-86500"); p.fill('#sx-talk-text','Мои слова'); p.click('[data-say] [type=submit]'); p.wait_for_selector('[data-begin]:not([hidden])'); ok(p.input_value('#sx-talk-first')=='Мои слова' and 'хранится сутки' in p.inner_text('[data-alert]'),'сутки прошли: новое начало, слова на месте')
    sql('update cms_ai_site_talk_switch set failures=0,pause_until=null')
def part(f):
    try:
        with sync_playwright() as pw: b=pw.chromium.launch(channel='chrome'); f(b); b.close()
    except Exception as e: out.append('FAILED '+f.__name__+' '+str(e)[:500])
def samples(b,phone=False):
    """Сайт, который понравился: разговор не ждёт, потом карточка со снимком и варианты. Просмотры исполнителя подставные (PUT /looks)."""
    def looks(a,m='PUT'): urllib.request.urlopen(urllib.request.Request(FAKE+'/looks',json.dumps(a).encode(),method=m)).read()
    import base64
    pic=open(os.environ['TALK_PICTURE'],'rb').read() if os.getenv('TALK_PICTURE') else None
    w='390: ' if phone else '1440: '; p=page(b,phone); start(p,'Компания, продаём панели для зданий'); looks([None])
    say(p,'Нравится https://appaneli.skeeks-site.ru/'); p.wait_for_selector('[data-looking]:not([hidden])')
    ok('Смотрю сайт appaneli.skeeks-site.ru' in p.inner_text('[data-looking]') and p.is_enabled('#sx-talk-text'),w+'сайт смотрят, писать можно')
    say(p,'Называемся «Контур»'); ok(p.is_visible('[data-looking]'),w+'разговор идёт, просмотр тоже'); p.fill('#sx-talk-text','Недописанное')
    looks({'state':'done','host':'appaneli.skeeks-site.ru','seen':{'tone':'dark','hue':'orange'},'signs':['тёмный первый экран','крупные буквы'],'acts':[],'motion':[],'words':'','usage':None,'model':'ok','answer':{'theme':'Строительные панели','mood':['tech'],'moves':['Товар в разрезе с переключателем начинки','Стоимость считается ползунками']},'picture':'data:image/jpeg;base64,'+base64.b64encode(pic).decode() if pic else None},'POST')
    p.wait_for_function("document.querySelector('[data-log]').innerText.includes('Товар в разрезе') || document.querySelector('[data-log]').innerText.includes('товар в разрезе')",timeout=9000)
    ok(p.is_hidden('[data-looking]') and p.input_value('#sx-talk-text')=='Недописанное' and p.locator('[data-options] button').count()==4,w+'увиденное появилось само, недописанное на месте, четыре варианта')
    if pic: p.wait_for_function("(document.querySelector('.sx-talk-window__sample img')||{}).naturalWidth>0"); ok(True,w+'снимок сайта показан')
    ok(p.evaluate('document.documentElement.scrollWidth<=innerWidth') and p.evaluate("(()=>{const l=document.querySelector('[data-log]');return l.scrollWidth<=l.clientWidth+1})()"),w+'вбок не едет')
    os.makedirs(SHOTS,exist_ok=True); p.screenshot(path=SHOTS+'/samples-'+('390' if phone else '1440')+'.png')
    n=p.evaluate(N); p.click('[data-options] button >> text=Товар в разрезе'); p.wait_for_function('n=>'+N+'>n',arg=n)
    ok('Нравится: Товар в разрезе с переключателем начинки' in p.evaluate("document.querySelector('[data-rows]').textContent"),w+'строка «Образцы» с тем, что понравилось',p.evaluate("document.querySelector('[data-rows]').textContent"))
    p.reload(); p.wait_for_selector('#sx-talk[open]'); p.wait_for_timeout(500); ok(p.locator('.sx-talk-window__sample').count()==(1 if pic else 0) and p.er==[],w+'после обновления карточка на месте, ошибок нет',p.er)
def samplesphone(b): samples(b,True)
P=[full,phone,broken,plain,keys]; want=sys.argv[1:]
script([]); sql('delete from cms_ai_site_talk; update cms_ai_site_talk_switch set is_on=1,failures=0,pause_until=null')
with ThreadPoolExecutor(3) as ex: list(ex.map(part,[f for f in P if not want or f.__name__ in want]))
for f in (samples,samplesphone,alone):
    if not want or f.__name__ in want: part(f)
print('\n'.join(o for o in out if not o.startswith('ok'))); print(sum(o.startswith('ok') for o in out),'ok из',len(out))
