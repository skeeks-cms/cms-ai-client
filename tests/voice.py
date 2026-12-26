# Общее поле и голос в окне кабинета и в окне CRM: python tests/voice.py. Распознавание подставное, поручения не отправляются на исполнение (стенд без обработчиков).
# CHAT_SITE — сайт с окном клиента, CHAT_CRM — CRM, CHAT_USER — номер клиента с открытой дверью, THEME=dark.
import os
from playwright.sync_api import sync_playwright
SITE=os.getenv('CHAT_SITE','http://localhost:18585'); CRM=os.getenv('CHAT_CRM','http://127.0.0.1:18597'); USER=os.getenv('CHAT_USER','2'); TH=os.getenv('THEME','light'); out=[]
def ok(c,w,*m): out.append(('ok ' if c else 'FAILED ')+w+('' if c else ' '+str(m)[:400]))
EAR='''window.ears=[];window.SpeechRecognition=class{constructor(){ears.push(this)}start(){this.live=true}stop(){this.live=false;setTimeout(()=>this.onend?.())}abort(){this.live=false;setTimeout(()=>this.onend?.())}say(...t){this.onresult({results:t.map(x=>[{transcript:x}])})}};'''
def page(b,w=1440):
    c=b.new_context(viewport={'width':w,'height':900 if w>500 else 844},is_mobile=w<500,has_touch=w<500,color_scheme=TH); c.route(lambda u:'localhost' not in u and '127.0.0.1' not in u,lambda r:r.abort()); c.add_init_script(EAR); c.set_default_timeout(25000); p=c.new_page(); p.er=[]; p.on('pageerror',lambda e:p.er.append(str(e))); return p
def common(p,w,E):
    ok(p.evaluate("ears.at(-1).live") and p.get_attribute('#sx-ai-mic','aria-pressed')=='true',w+'диктовка включена'); p.evaluate("ears.at(-1).say('короткий текст')"); ok(p.inner_text(E).strip()=='Напиши короткий текст' and p.locator('#sx-ai-messages article').count()==p.n,w+'сказанное в поле, само не отправлено',p.inner_text(E))
    p.evaluate("ears.at(-1).onerror({error:'not-allowed'})"); ok('Нет доступа к микрофону' in p.inner_text('#sx-ai-status'),w+'запрет микрофона назван'); p.evaluate("ears.at(-1).onend()"); p.click('#sx-ai-mic'); r=[]; p.on('request',lambda q:('message' in q.url) and q.method=='POST' and r.append(1)); p.route(lambda u:'message' in u,lambda q:q.fulfill(status=503,json={'error':'проверка'}) if q.request.method=='POST' else q.continue_()); p.focus(E); p.keyboard.press('Shift+Enter'); p.keyboard.type('и ещё'); ok(len(r)==0,w+'Shift+Enter — новая строка'); p.keyboard.press('Enter'); p.wait_for_function("document.querySelector('#sx-ai-mic').getAttribute('aria-pressed')==='false'"); p.wait_for_timeout(400); ok(len(r)==1 and not p.evaluate("ears.at(-1).live"),w+'Enter отправил один раз и остановил диктовку',r); ok('и ещё' in p.inner_text(E),w+'не отправилось — текст в поле',p.inner_text(E)); ok(p.er==[],w+'ошибок нет',p.er)
def cabinet(b):
    p=page(b); p.goto(CRM+f'/site?id={USER}',wait_until='commit'); p.goto(SITE+'/ai/login')
    if 'authorize' in p.url: p.click('button[value=allow]'); p.wait_for_url(SITE+'/**')
    p.wait_for_selector('.sx-ai-editor'); p.wait_for_timeout(1500); p.keyboard.press('Escape'); E='.sx-ai-editor'; p.fill(E,'Напиши'); p.n=0; p.click('#sx-ai-mic'); h=p.locator('.sx-ai-voice-ask'); ok('В Chrome запись обрабатывает Google' in h.inner_text() and p.evaluate('ears.length')==0,'кабинет: подсказка до первого включения'); os.getenv('CHAT_SHOTS') and p.screenshot(path=os.getenv('CHAT_SHOTS')+'/кабинет-голос.png'); h.locator('button >> text=Включить').click(); common(p,'кабинет: ',E); p.reload(); p.wait_for_selector(E); p.wait_for_timeout(800); ok('Напиши' in p.inner_text(E),'кабинет: надиктованное пережило обновление страницы',p.inner_text(E))
def crm(b):
    p=page(b); p.goto(CRM.replace('127.0.0.1','localhost')+'/site?id=1',wait_until='commit'); p.goto(CRM.replace('127.0.0.1','localhost')+'/~sxx/cms/admin-cms-lead'); p.locator('[data-sx-ai-open]').first.click(); E='.sx-ai-panel [data-sx-rte-editor]'; p.wait_for_selector(E); p.wait_for_timeout(1200); p.click('#sx-ai-newChat'); p.wait_for_timeout(900); p.click(E); p.keyboard.type('Напиши'); p.n=0; p.click('#sx-ai-mic'); ok(p.locator('.sx-ai-voice-ask').count()==0,'CRM: без вопроса, как прежде'); common(p,'CRM: ',E)
with sync_playwright() as pw:
    b=pw.chromium.launch(channel='chrome')
    import sys
    for f in [f for f in (cabinet,crm) if not sys.argv[1:] or f.__name__ in sys.argv[1:]]:
        try: f(b)
        except Exception as e: out.append('FAILED '+f.__name__+' '+str(e)[:500])
    b.close()
print('\n'.join(o for o in out if not o.startswith('ok'))); print(sum(o.startswith('ok') for o in out),'ok из',len(out))
