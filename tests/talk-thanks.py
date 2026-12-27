# Экран после отправки брифа: python tests/talk-thanks.py. Стенд как у talk.py, в CRM два подставных бота, ссылка которых ведёт на страницу стенда. Только стенд: таблицы разговоров очищаются.
import os, sys, json, subprocess, urllib.request
from playwright.sync_api import sync_playwright
U=os.getenv('TALK_SITE','http://localhost:18486/'); FAKE=os.getenv('TALK_FAKE','http://localhost:18465'); DB=os.getenv('TALK_DB','stk-db'); SHOTS=os.getenv('TALK_SHOTS','shots'); out=[]
def ok(c,w,*m): out.append(bool(c)); print(('ok ' if c else 'FAILED ')+w+('' if c else ' '+str(m)[:600]),flush=True)
def sql(q): return '' if not DB else subprocess.run(['docker','exec',DB,'mysql','-uroot','-proot','-N','crm','-e',q],capture_output=True,text=True,encoding='utf-8').stdout.strip()
def script(*a): urllib.request.urlopen(urllib.request.Request(FAKE+'/script',json.dumps([[200,{'kind':'venue','set':[{'field':'about.name','value':'Зерно','from':'said'},{'field':'about.summary','value':'Кофейня','from':'said'},{'field':'content.facts','value':[{'title':'Сами обжариваем зерно'}],'from':'said'}],'reply':x,'ask':[]},0] for x in a]).encode(),method='PUT')).read()
FF=os.getenv("BROWSER")=="firefox"
SAME="()=>[...document.querySelectorAll('[data-bots] li')].map(l=>l.dataset.channel+(l.classList.contains('is-on')?'+':''))"
def whole(b,phone):
    w='390: ' if phone else '1440: '; c=b.new_context(viewport={'width':390,'height':844} if phone else {'width':1440,'height':900},**({} if FF else {"is_mobile":phone}),has_touch=phone,ignore_https_errors=True); c.route(lambda u:'localhost' not in u,lambda r:r.abort()); p=c.new_page(); er=[]; p.on('pageerror',lambda e:er.append(str(e)))
    urls=[]; p.on('request',lambda r:urls.append(r.url)); p.goto(U); p.wait_for_function('window.sxTalk'); p.evaluate("document.querySelector('.sx-legal-cookie')?.remove()")
    p.evaluate("()=>{window.EV=[];document.addEventListener('sx-talk-thanks',e=>EV.push(e.detail))}")
    script('Как вас найти?'); p.evaluate("()=>{window.sxTalk.open('Открываем кофейню «Зерно», сами обжариваем зерно',null,{send:true})}"); p.wait_for_selector('[data-log] article.assistant',timeout=60000)
    if phone: p.click('[data-tab=list]')
    p.locator('[data-create]:visible, [data-early]:visible').first.click(); p.is_visible('[data-swap]') and p.click('[data-swap]')
    p.fill('#sx-talk-name','Лена'); p.fill('#sx-talk-phone','+7 926 %03d-%02d-12'%(os.getpid()%900+100,phone+31)); p.check('#sx-talk-agree-send'); p.click('[data-submit]'); p.wait_for_selector('[data-bots] li',timeout=60000)
    lead=sql("select id from cms_lead order by id desc limit 1"); tokens=sql("select token from cms_comm_link_token where model_id=%s"%lead).split()
    ok(p.evaluate(SAME)==['stmax','sttg'] and len(tokens)==(2 if DB else 0) and p.is_visible('[data-mail]') and 'Ответим: •••-' in p.inner_text('[data-answer]'),w+'две кнопки, почта и куда ответим',p.evaluate(SAME),tokens)
    where=p.content()+json.dumps(urls)+p.url+p.evaluate("JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage),history.state,EV])"); ok(not [t for t in tokens if t in where],w+'ключа нет в разметке, адресах, хранилищах и событиях')
    ok(p.evaluate("()=>[...document.querySelectorAll('[data-bots] a')].every(a=>!a.href.includes('?')&&a.rel.includes('noreferrer')&&a.classList.contains('ym-disable-tracklink'))"),w+'ссылка в странице — без ключа, счётчику переходов её не видно')
    ok(p.evaluate("()=>getComputedStyle(document.querySelector('.sx-talk-window__qr')).display")==('none' if phone else 'block'),w+'рисунок для камеры только у компьютера')
    e=p.evaluate('EV'); ok(len(e)==1 and e[0]['fresh'] and not e[0]['again'] and p.evaluate("document.activeElement.hasAttribute('data-thanks')"),w+'событие одно, фокус на экране',e); p.wait_for_timeout(1500); p.screenshot(path=f'{SHOTS}/after-{390 if phone else 1440}.png')
    with c.expect_page() as n: p.locator('[data-bots] a').first.click()
    q=n.value; q.wait_for_selector('#says',timeout=60000); ok('Заявка на сайт у нас' in q.inner_text('#says') and 'Зерно' not in q.inner_text('body'),w+'бот здоровается словами о заявке, из брифа ничего',q.inner_text('#says')); q.reload(); q.wait_for_selector('#says'); ok('уже использована' in q.inner_text('#says'),w+'второй раз ссылка ничего не открывает'); q.close()
    p.wait_for_selector('[data-bots] li.is-on',timeout=30000); ok(p.evaluate(SAME)==['stmax+','sttg'] and 'Готово, напишем в MAX' in p.inner_text('[data-chats]') and p.evaluate('EV').pop()['on']==['MAX'],w+'экран узнал, что чат подключён'); p.screenshot(path=f'{SHOTS}/after-on-{390 if phone else 1440}.png')
    p.fill('#sx-talk-mail','нет'); p.click('[data-mail] button'); ok('Проверьте' in p.inner_text('[data-alert]') and p.is_visible('[data-mail]'),w+'негодная почта'); p.fill('#sx-talk-mail','lena@example.org'); p.click('[data-mail] button'); p.wait_for_selector('[data-mail]',state='hidden'); ok('l•••@example.org' in p.inner_text('[data-answer]') and p.is_hidden('[data-alert]') and sql("select value from cms_lead_email where cms_lead_id=%s"%lead)==('lena@example.org' if DB else ''),w+'почта у сделки')
    p.locator('[data-thanks] [data-close]').click(); p.wait_for_selector('#sx-talk[open]',state='hidden'); ok(p.evaluate('EV').pop()=={'open':False},w+'закрыл — событие'); p.reload(); p.wait_for_function('window.sxTalk'); p.evaluate("()=>{window.sxTalk.open('',null,{now:true})}"); p.wait_for_selector('[data-bots] li.is-on',timeout=60000); ok(p.is_hidden('[data-mail]') and sql("select count(*) from cms_comm_link_token where model_id=%s"%lead)==('2' if DB else ''),w+'открыл снова — тот же экран, новых ключей нет')
    p.click('[data-another]'); p.wait_for_selector('#sx-talk[data-screen=begin]',timeout=60000); ok(p.input_value('#sx-talk-text')=='' if p.locator('textarea#sx-talk-text').count() else p.inner_text('#sx-talk-text').strip()=='',w+'другой сайт — чистое начало'); script('И как зовут?'); p.fill('#sx-talk-text','Ещё одна кофейня'); p.click('#sx-talk-say'); p.wait_for_selector('[data-log] article.assistant',timeout=60000); ok(p.locator('[data-log] article.user').count()==1 and p.evaluate('document.documentElement.scrollWidth')<=(390 if phone else 1440) and er==[],w+'новый разговор идёт, ошибок нет',er); c.close()
with sync_playwright() as pw:
    b=(pw.firefox.launch() if FF else pw.chromium.launch(channel="chrome")); sql('delete from cms_ai_site_talk; delete from cms_ai_site_talk_day')
    for phone in (False,True):
        try: whole(b,phone)
        except Exception as e: ok(False,'прервано',e)
print(sum(out),'ok из',len(out)); sys.exit(not all(out))
