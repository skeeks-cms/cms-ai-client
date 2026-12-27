# Помощник-персонаж в окне разговора (TalkWidget::$helper): python tests/talk-helper.py. Стенд тот же, что у talk.py, сайт — с заданным helper. Только стенд.
import os,sys
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
U=os.getenv('TALK_SITE','http://localhost:18486/'); SHOTS=os.getenv('TALK_SHOTS','shots'); out=[]
MIC="window.webkitSpeechRecognition=window.SpeechRecognition=class{start(){setTimeout(()=>this.onresult&&this.onresult({results:[[{transcript:'чиним кузова'}]]}),200)}stop(){this.onend&&this.onend()}abort(){}};try{localStorage.setItem('sx-ai-voice','1')}catch(e){}"
LOG="window.__s=[];document.addEventListener('sx-talk-helper',e=>__s.push(e.detail.state))"
def ok(c,w,*m): out.append(('ok ' if c else 'FAILED ')+w+('' if c else ' '+str(m)[:400]))
def run(phone):
    w='390: ' if phone else '1440: '
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel='chrome'); c=b.new_context(viewport={'width':390,'height':844} if phone else {'width':1440,'height':900},is_mobile=phone,has_touch=phone); c.add_init_script(LOG+';'+MIC); p=c.new_page(); er=[]; p.on('pageerror',lambda e:er.append(str(e)[:200]))
        said=lambda:p.evaluate('__s.splice(0)'); at=lambda:p.evaluate("(()=>{const h=document.querySelector('[data-helper]'),r=h.getBoundingClientRect();return [h.dataset.state,Math.round(r.width),!!h.closest('header'),!!h.closest('[aria-hidden=true]')]})()")
        p.goto(U,wait_until='load'); p.wait_for_function('window.sxTalk'); p.evaluate("sxTalk.open('')"); p.wait_for_selector('#sx-talk[open]'); p.wait_for_timeout(300)
        if p.locator('[data-helper]').count()==0: sys.exit('У сайта не задан helper')
        s=at(); ok(said()==['idle'] and s[1]>100 and not s[2] and s[3],w+'пустое окно: крупный, ждёт, для программы чтения его нет',s)
        p.click('#sx-talk-mic'); p.wait_for_timeout(2700); ok(at()[0]=='listen',w+'микрофон молчит дольше паузы — всё ещё слушает',at()); p.click('#sx-talk-mic'); p.wait_for_timeout(200); ok(at()[0]=='idle',w+'микрофон выключен — ждёт'); said()
        p.route('**/ai/talk/say',lambda r:r.abort()); p.click('#sx-talk-say'); p.wait_for_selector('[data-alert]:not([hidden])'); p.wait_for_timeout(200); ok(said()==['think','idle'] and not at()[2],w+'обрыв связи: думал, снова ждёт на прежнем месте'); p.unroute('**/ai/talk/say')
        p.fill('#sx-talk-text','Открываем кофейню «Зерно», нужен сайт'); p.click('#sx-talk-say'); p.wait_for_selector('[data-log] article.assistant'); p.wait_for_timeout(200); s=at()
        ok(said()==['listen','think','speak'] and s[1]<60 and s[2],w+'ответ: слушал, думал, говорит; стоит в шапке',s)
        r=p.evaluate("(()=>{const a=document.querySelector('[data-log] article.assistant');const one=getComputedStyle(a,'::before').backgroundImage;a.after(a.cloneNode(true));const two=getComputedStyle(a.nextSibling,'::before').content;a.nextSibling.remove();return [one,two]})()"); ok('url(' in r[0] and r[1]=='none',w+'картинка у ответов одна на несколько подряд',r)
        ok(p.evaluate("document.documentElement.scrollWidth<=innerWidth") and p.inner_text('#sx-talk [data-status]')=='',w+'ничего не вылезло, лишнего программе чтения не сказано')
        p.wait_for_timeout(4500); ok(at()[0]=='idle',w+'договорил — ждёт'); p.screenshot(path=f'{SHOTS}/helper-{"390" if phone else "1440"}.png'); said()
        p.evaluate("document.getElementById('sx-talk').close()"); p.wait_for_timeout(200); ok(said()==['hidden'] and er==[],w+'закрыто — сайт об этом знает, ошибок нет',er); b.close()
with ThreadPoolExecutor(2) as e: list(e.map(run,(False,True)))
print('\n'.join(o for o in out if not o.startswith('ok'))); print(sum(o.startswith('ok') for o in out),'ok из',len(out))
