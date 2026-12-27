# Окно видно с самого нажатия (sxTalk.open с now): python tests/talk-now.py ['селектор кнопки' …]. Стенд тот же, что у talk.py; ответ /ai/talk/state задерживается и ломается в браузере.
import os,sys
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
U=os.getenv('TALK_SITE','http://localhost:18486/'); SHOTS=os.getenv('TALK_SHOTS','shots'); out=[]; BUTTONS=sys.argv[1:]
def ok(c,w,*m): out.append(('ok ' if c else 'FAILED ')+w+('' if c else ' '+str(m)[:400]))
S="(()=>{const b=document.getElementById('sx-talk');return [b.open,b.dataset.screen,!!document.querySelector('[data-opening]').offsetParent,!!document.getElementById('sx-talk-text').offsetParent,[...document.querySelectorAll('dialog[open]')].map(d=>d.id).join()]})()"
def run(phone):
    w='390: ' if phone else '1440: '
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome'); c=b.new_context(viewport={'width':390,'height':844} if phone else {'width':1440,'height':900},is_mobile=phone,has_touch=phone); p=c.new_page(); er=[]; asked=[]; p.on('pageerror',lambda e:er.append(str(e)[:200])); p.on('request',lambda r:r.url.endswith('/ai/talk/state') and asked.append(1))
        at=lambda:p.evaluate(S); how={'ms':int(os.getenv('SLOW','4000')),'do':'go'}
        def state(r):
            p.wait_for_timeout(how['ms'])
            try: {'go':r.continue_,'500':lambda:r.fulfill(status=500,body='x'),'cut':r.abort,'off':lambda:r.fulfill(status=200,content_type='application/json',body='{"on":false,"talk":null,"person":null,"files":null}'),'never':lambda:None}[how['do']]()
            except Exception: pass
        p.route('**/ai/talk/state',state)
        def came():
            # Ответ CRM: наша задержка и её собственное время; дольше шести секунд — уже форма
            try: p.wait_for_function("document.getElementById('sx-talk').dataset.screen==='begin'",timeout=7000)
            except Exception: pass
        def load(): p.goto('about:blank'); p.goto(U,wait_until='load'); p.wait_for_function('window.sxTalk'); asked.clear()
        def press(sel=None):
            if sel: p.evaluate("s=>{const e=[...document.querySelectorAll(s)].find(e=>e.offsetParent);e.scrollIntoView({block:'center',behavior:'instant'})}",sel); p.locator(sel+' >> visible=true').first.click(no_wait_after=True)
            else: p.evaluate("()=>{window.__r='ждёт';sxTalk.open('',null,{now:true}).then(x=>{__r=x})}")
        for sel in BUTTONS or [None]:
            load(); press(sel); p.wait_for_timeout(250); s=at(); ok(s[:4]==[True,'opening',True,False],f'{w}{sel or "open"}: окно сразу, поле ещё не показано',s)
            if sel==(BUTTONS or [None])[0]: p.screenshot(path=f'{SHOTS}/now-{"390" if phone else "1440"}.png')
            p.evaluate("()=>{document.querySelectorAll('[data-sx-talk-start]').forEach(e=>e.click())}"); came(); s=at(); ok(s[:4]==[True,'begin',False,True] and len(asked)==1 and s[4]=='sx-talk',f'{w}{sel or "open"}: ответ пришёл — поле на месте, лишнее нажатие ничего не сломало',s,len(asked))
        how.update(ms=600)
        for k,t in (('500','ошибка ответа'),('cut','обрыв связи'),('off','разговор выключен')):
            how['do']=k; load(); press(BUTTONS[0] if BUTTONS else None); p.wait_for_timeout(250); seen=at()[0]; p.wait_for_timeout(1300); s=at(); ok(seen and not s[0] and (s[4]=='sx-request' if BUTTONS else p.evaluate('__r')==False),f'{w}{t}: окно закрылось, осталась форма сайта',s)
        how.update(ms=0,do='never'); load(); press(BUTTONS[0] if BUTTONS else None); p.wait_for_timeout(7000); s=at(); ok(not s[0] and (s[4]=='sx-request' if BUTTONS else p.evaluate('__r')==False),f'{w}ответа нет шесть секунд: форма сайта',s)
        how.update(ms=3000,do='go'); load(); press(BUTTONS[0] if BUTTONS else None); p.wait_for_timeout(400); p.keyboard.press('Escape'); p.wait_for_timeout(300); a=at(); p.wait_for_timeout(3300); s=at(); ok(not a[0] and s[4]=='',f'{w}закрыл, не дождавшись: ни окна, ни формы',a,s)
        how.update(ms=300); press(BUTTONS[0] if BUTTONS else None); came(); ok(at()[:2]==[True,'begin'],f'{w}и открывается снова',at()); ok(er==[] and p.evaluate('document.documentElement.scrollWidth<=innerWidth'),w+'ошибок нет, ничего не вылезло',er); b.close()
with ThreadPoolExecutor(2) as e: list(e.map(run,(False,True)))
print('\n'.join(o for o in out if not o.startswith('ok'))); print(sum(o.startswith('ok') for o in out),'ok из',len(out))
