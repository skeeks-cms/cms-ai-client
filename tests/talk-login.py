# Отправка брифа через вход: python tests/talk-login.py [часть …]. Тот же стенд, что у talk.py; люди заводятся в базе CRM и удаляются. Только стенд.
import os, sys, json, subprocess, urllib.request
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
U=os.getenv('TALK_SITE','http://localhost:18486/'); CRM=os.getenv('TALK_CRM','http://127.0.0.1:18497'); FAKE=os.getenv('TALK_FAKE','http://localhost:18465'); DB=os.getenv('TALK_DB','stk-db'); SHOTS=os.getenv('TALK_SHOTS','shots'); out=[]; SLOW=os.getenv('TALK_TIMES')
def ok(c,w,*m): out.append(('ok ' if c else 'FAILED ')+w+('' if c else ' '+str(m)[:500]))
def sql(q): return subprocess.run(['docker','exec',DB,'mysql','-uroot','-proot','-N','crm','-e',q],capture_output=True,text=True,encoding='utf-8').stdout.strip()
def script(a): urllib.request.urlopen(urllib.request.Request(FAKE+'/script',json.dumps(a).encode(),method='PUT')).read()
FAR=lambda u:'localhost' not in u and '127.0.0.1' not in u
def context(b,phone=False,user=None,**k):
    c=b.new_context(viewport={'width':390,'height':844} if phone else {'width':1440,'height':900},is_mobile=phone,has_touch=phone,ignore_https_errors=True,**k); c.route(FAR,lambda r:r.abort())
    c.set_default_timeout(15000)
    if user: q=c.new_page(); q.goto(CRM+f'/site?id={user}',wait_until='commit'); q.close()
    return c
def page(c):
    p=c.new_page(); p.er=[]; p.on('pageerror',lambda e:p.er.append(str(e))); SLOW and p.on('requestfinished',lambda r:'/ai/' in r.url and print(r.url[-30:],round(r.timing['responseEnd']))); p.goto(U); p.evaluate("document.querySelector('.sx-legal-cookie')?.remove()"); return p
SEEN="()=>{const b=document.querySelector('[data-submit]'),r=b.getBoundingClientRect(),d=document.getElementById('sx-talk').getBoundingClientRect();return r.height>30&&r.bottom<=d.bottom&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b}"
N='document.querySelectorAll("[data-log] article.assistant").length'
def gathered(p):
    p.fill('#request-text','Открываем кофейню «Зерно», нужен сайт'); p.click('#request .sx-btn'); p.wait_for_selector('#sx-talk[open]'); os.getenv('TALK_ASK')=='check' and (p.check('#sx-talk-agree'),p.click('#sx-talk-say')); p.wait_for_selector('[data-log] article.assistant')
    for t in ('Тестовая улица, 5, с 8 до 20','Сами обжариваем зерно, пирожные печёт мама','Телефон 8 900 000-00-03','Фото нет'):
        n=p.evaluate(N); p.fill('#sx-talk-text',t); p.click('#sx-talk-say'); p.wait_for_function('n=>'+N+'>n',arg=n)
    p.locator('[data-create]:visible').click(); p.wait_for_selector('[data-send]:not([hidden])')
def press(p,name='Лена'): p.fill('#sx-talk-name',name); p.check('#sx-talk-agree-send'); p.click('[data-submit]')
def leads(user=None): return int(sql("select count(*) from cms_lead where source_ref like 'skeeks-site:%'"+(f' and cms_user_id={user}' if user else ' and cms_user_id is null')))
def consent(q): q.wait_for_selector('button[value=allow]'); return q.inner_text('body')
def window(b):
    u=people['Лена']; c=context(b,user=u); p=page(c); gathered(p)
    ok(p.inner_text('[data-submit]')=='Войти и создать' and p.inner_text('[data-swap]')=='Без входа, оставлю телефон или почту' and 'учётной записи' in p.inner_text('[data-goes]'),'видны обе дороги и что уйдёт',p.inner_text('[data-goes]')); p.screenshot(path=SHOTS+'/login-1440.png')
    p.click('[data-submit]'); ok('как к вам обращаться' in p.inner_text('[data-alert]') and len(c.pages)==1,'без имени и согласия вход не начинается')
    with c.expect_page() as w: press(p)
    q=w.value; t=consent(q); ok('отправить бриф сайта' in t and 'вашим чатам' not in t and 'сразу после входа' in p.inner_text('[data-goes]'),'малое окно: согласие о брифе, не о чатах',t); q.screenshot(path=SHOTS+'/consent.png')
    seen=[]; c.on('request',lambda r:seen.append(r.url)); q.click('button[value=allow]'); p.wait_for_selector('[data-thanks]:not([hidden])',timeout=30000)
    t=p.inner_text('[data-thanks]'); ok('соберут сотрудники SkeekS' in t and 'Ответим: •••-' in t,'вошёл — бриф ушёл сам, видно, куда ответим',t); p.screenshot(path=SHOTS+'/thanks-1440.png')
    ok(leads(u)==1 and sql(f'select name from cms_lead where cms_user_id={u} order by id desc limit 1').endswith('Лена'),'одна сделка, и она этого человека',leads(u))
    ok(not any(x in json.dumps(seen)+p.url for x in ('%D0','Зерно','sx_talk','talk=')) and p.url.rstrip('/')==U.rstrip('/'),'ни слов, ни ключа в адресах',p.url); ok(p.er==[],'ошибок нет',p.er)
    ok(not any('sx_ai'==k['name'].replace('__Host-','') for k in c.cookies()) and sql(f'select count(*) from cms_oauth_access_token where cms_user_id={u} and revoked_at is null')=='0','бриф ушёл — вход на сайте закрыт, ключ отозван')
    # Signed in before the button: the consent of this computer is remembered, so the way is without a screen.
    def enter(): q=c.new_page(); q.goto(U+'ai/login'); U.startswith('https') and q.click('button[value=allow]'); q.wait_for_url(lambda u:u.startswith(U) and 'login' not in u); q.close()
    p.click('[data-thanks] [data-close]'); enter(); gathered(p); r=p.evaluate(SEEN); ok(r,'кнопка отправки видна сразу, без прокрутки',r); p.screenshot(path=SHOTS+'/foot-1440.png'); t=p.inner_text('[data-person]'); ok('Вы вошли: Лена' in t and '•••-' in t and p.inner_text('[data-submit]')=='Создать сайт' and p.is_hidden('#sx-talk-phone') and p.input_value('#sx-talk-name').startswith('Лена'),'уже вошёл: имя, контакты и простая кнопка',t); p.screenshot(path=SHOTS+'/own-1440.png')
    reqs=[]; p.on('request',lambda r:r.url.endswith('/talk/send') and reqs.append(1)); p.check('#sx-talk-agree-send'); p.evaluate("()=>{const b=document.querySelector('[data-submit]');b.click();b.click();b.click()}"); p.wait_for_selector('[data-thanks]:not([hidden])'); ok(leads(u)==2 and len(reqs)==1,'три нажатия — одна сделка, без нового входа',leads(u),reqs)
    # Signed out in the CRM meanwhile: the brief stays, both ways are there.
    p.click('[data-thanks] [data-close]'); enter(); gathered(p); sql(f'update cms_oauth_access_token set revoked_at=unix_timestamp() where cms_user_id={u}; update cms_oauth_refresh_token set revoked_at=unix_timestamp() where cms_user_id={u}'); p.check('#sx-talk-agree-send'); p.click('[data-submit]'); p.wait_for_selector('[data-alert]:not([hidden])'); ok('Вход закончился' in p.inner_text('[data-alert]') and p.inner_text('[data-submit]')=='Войти и создать' and p.locator('[data-rows] dt').count()>4 and leads(u)==2,'вход закончился: бриф на месте',p.inner_text('[data-alert]')); c.close()
def phone(b):
    u=people['Нина']; c=context(b,True,u); p=page(c); gathered(p); ok(p.evaluate(SEEN),'390: кнопка отправки видна без прокрутки'); p.screenshot(path=SHOTS+'/login-390.png'); ok(p.evaluate('document.documentElement.scrollWidth')<=390,'390: ничего не шире экрана')
    press(p); p.wait_for_url('**/authorize*'); ok('Продолжить' in consent(p) and 'Зерно' not in p.url and '%D0' not in p.url,'телефон: переход в этой же вкладке, слов в адресе нет'); p.click('button[value=allow]'); p.wait_for_selector('[data-thanks]:not([hidden])',timeout=30000)
    ok(leads(u)==1 and 'ai=' not in p.url,'вернулся — бриф ушёл сам, отметка из адреса убрана',p.url); p.screenshot(path=SHOTS+'/thanks-390.png'); p.reload(); p.wait_for_timeout(700); ok(leads(u)==1 and not p.evaluate("document.getElementById('sx-talk').open"),'обновил страницу — второй сделки нет'); ok(p.er==[],'ошибок нет',p.er); c.close()
def refused(b):
    u=people['Ольга']; c=context(b,user=u); p=page(c); gathered(p)
    with c.expect_page() as w: press(p)
    consent(w.value); w.value.click('button[value=deny]'); p.wait_for_selector('[data-alert]:not([hidden])'); ok('Вход не завершён, всё на месте' in p.inner_text('[data-alert]') and p.inner_text('[data-swap]')=='Без входа, оставлю телефон или почту' and p.input_value('#sx-talk-name')=='Лена','отказался в окне: бриф на месте, обе дороги',p.inner_text('[data-alert]')); p.screenshot(path=SHOTS+'/denied-1440.png')
    with c.expect_page() as w: p.click('[data-submit]')
    consent(w.value); w.value.close(); p.wait_for_function("!document.querySelector('[data-alert]').hidden"); ok('всё на месте' in p.inner_text('[data-alert]'),'закрыл окно: то же')
    p.reload(); p.wait_for_selector('#sx-talk[open]'); p.wait_for_timeout(500); ok(leads(u)==0 and p.locator('[data-rows] dt').count()>4,'обновил страницу: разговор на месте, сам он не ушёл')
    n=leads(); p.is_visible('[data-send]') or p.locator('[data-create]:visible').click(); p.click('[data-swap]'); p.fill('#sx-talk-name','Ольга'); p.fill('#sx-talk-phone','+7 926 000-22-%02d'%(os.getpid()%100)); p.check('#sx-talk-agree-send'); p.click('[data-submit]'); p.wait_for_selector('[data-thanks]:not([hidden])'); ok(leads()==n+1 and leads(u)==0 and 'Ответим: •••-22-' in p.inner_text('[data-thanks]'),'без входа — прежняя отправка с телефоном'); c.close()
    c=context(b,True,u); p=page(c); gathered(p); press(p); consent(p); p.click('button[value=deny]'); p.wait_for_selector('#sx-talk[open]'); p.wait_for_selector('[data-alert]:not([hidden])'); ok('всё на месте' in p.inner_text('[data-alert]') and 'ai=' not in p.url and p.input_value('#sx-talk-name')=='Лена' and leads(u)==0,'телефон: отказ — вернулся к брифу',p.inner_text('[data-alert]')); c.close()
def tabs(b):
    u=people['Пётр']; c=context(b,user=u); p=page(c); gathered(p); q=c.new_page(); q.goto(U+'ai/login'); consent(q); q.click('button[value=allow]'); q.wait_for_url(U+'**'); q.wait_for_timeout(500); ok(leads(u)==0,'вошёл в другой вкладке: само ничего не отправилось'); q.close(); p.bring_to_front(); p.evaluate("window.dispatchEvent(new Event('focus'))"); p.wait_for_function("document.querySelector('[data-submit]').textContent==='Создать сайт'"); ok('Вы вошли: Пётр' in p.inner_text('[data-person]'),'эта вкладка узнала о входе')
    p.click('[data-swap]'); ok(p.is_visible('#sx-talk-phone') and p.inner_text('[data-swap]')=='От своего имени','и вошедший может отправить без входа'); p.click('[data-swap]')
    # An address of this very computer: the consent is remembered, the window goes through by itself.
    with p.expect_navigation():
        if U.startswith('https'):
            with c.expect_page() as w: p.click('[data-switch]')
            w.value.click('button[value=allow]')
        else: p.click('[data-switch]')
    p.wait_for_function("document.querySelector('[data-person]') && !document.querySelector('[data-person]').hidden && document.getElementById('sx-talk').open",timeout=20000); p.wait_for_timeout(700); ok(leads(u)==0 and p.is_hidden('[data-thanks]'),'«Войти под другим именем»: отправка — только новым нажатием'); press(p,'Пётр'); p.wait_for_selector('[data-thanks]:not([hidden])'); ok(leads(u)==1,'и она одна'); c.close()
def over(b):
    u=people['Рита']; c=context(b,True,u); p=page(c); gathered(p); press(p); consent(p); sql('update cms_ai_site_talk set created_at=created_at-86500'); p.click('button[value=allow]'); p.wait_for_selector('#sx-request[open]',timeout=20000)
    t=p.input_value('#request-dialog-text'); ok('Открываем кофейню' in t and 'пирожные печёт мама' in t and 'хранится сутки' in p.inner_text('#sx-request') and leads(u)==0,'сутки прошли, пока входил: слова уже в обычной форме',t); c.close()
def silent(b):
    u=people['Тоня']; c=context(b,True,u); p=page(c); gathered(p); press(p); consent(p); c.route('**/ai/talk/state',lambda r:r.abort()); p.click('button[value=allow]'); p.wait_for_selector('#sx-request[open]')
    ok('пирожные печёт мама' in p.input_value('#request-dialog-text') and 'не отвечает' in p.inner_text('#sx-request'),'вошёл, а CRM молчит: слова в форме, а не тишина',p.inner_text('#sx-request')); c.close()
def bare(b):
    u=people['Савва']; sql(f'delete from cms_user_phone where cms_user_id={u}'); c=context(b,user=u); p=page(c); gathered(p)
    with c.expect_page() as w: press(p)
    consent(w.value); w.value.click('button[value=allow]'); p.wait_for_selector('[data-person]:not([hidden])',timeout=20000); ok('нет подтверждённых контактов' in p.inner_text('[data-person]') and p.is_visible('#sx-talk-phone') and leads(u)==0,'в учётной записи некуда ответить: просим телефон',p.inner_text('[data-person]')); p.fill('#sx-talk-phone','+7 926 000-33-44'); p.check('#sx-talk-agree-send'); p.click('[data-submit]'); p.wait_for_selector('[data-thanks]:not([hidden])'); ok(leads(u)==1,'и бриф уходит от его имени'); c.close()
people={}
for i,n in enumerate(('Лена','Нина','Ольга','Пётр','Рита','Савва','Тоня')):
    sql(f"insert into cms_user (username,auth_key,password_hash,first_name,last_name,is_active,is_worker,cms_site_id,created_at,updated_at) select 'talk-login-{os.getpid()}-{i}','x','!','{n}','Проверка',1,0,id,unix_timestamp(),unix_timestamp() from cms_site where is_default=1 limit 1"); people[n]=int(sql(f"select id from cms_user where username='talk-login-{os.getpid()}-{i}'"))
    sql(f"insert into cms_user_phone (cms_user_id,cms_site_id,value,is_approved,created_at,updated_at) select {people[n]},cms_site_id,'+7 926 {os.getpid()%900+100}-55-{10+i}',1,unix_timestamp(),unix_timestamp() from cms_user where id={people[n]}")
sql('delete from cms_ai_site_talk; update cms_ai_site_talk_switch set is_on=1,failures=0,pause_until=null where id=1'); script([])
P=[window,phone,refused,tabs,over,bare,silent]; want=sys.argv[1:]
try:
    def part(f):
        try:
            with sync_playwright() as pw: b=pw.chromium.launch(channel='chrome'); f(b); b.close()
        except Exception as e: out.append('FAILED '+f.__name__+' '+str(e)[:600])
    # over ends every talk there is: by itself, after the others.
    with ThreadPoolExecutor(2) as ex: list(ex.map(part,[f for f in P if f is not over and (not want or f.__name__ in want)]))
    if not want or 'over' in want: part(over)
finally: ids=','.join(map(str,people.values())); sql(f"delete from cms_lead where cms_user_id in ({ids}); delete from cms_user where id in ({ids})")
print('\n'.join(o for o in out if not o.startswith('ok'))); print(sum(o.startswith('ok') for o in out),'ok из',len(out))
