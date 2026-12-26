// The talk of a guest with the assistant (TalkWidget). Everything that comes from the assistant or the guest is put in as text, never as HTML.
// The key of the talk is in a cookie this script cannot see; here is only what has been typed and not sent yet, in the storage of the tab.
// A person may send the brief signed in: the sign-in goes away from this page or in a small window (login.js), the talk waits. That he has pressed «Войти и
// отправить», with his name and his words, is kept in the storage of the tab till he is back; nothing of it is ever in an address.
(function () {
    'use strict';
    var box = document.getElementById('sx-talk');
    var chat = window.sxAiChat;
    if (!box || !chat || !box.showModal || !window.fetch || !window.crypto) return;
    var one = function (name) { return box.querySelector('[data-' + name + ']'); };
    var work = one('work'), scroll = one('scroll'), status = one('status'), dropper = one('drop'), tabs = one('tabs'), list = box.querySelector('[data-part=list]'), thanks = one('thanks'), alertLine = one('alert'), log = one('log'), options = one('options'), say = one('say'), send = one('send'), rows = one('rows'), missing = one('missing'), askSend = one('ask-send'), reason = one('reason'), own = one('own'), goes = one('goes');
    var personLine = one('person'), swap = one('swap'), submit = one('submit'), answerLine = one('answer');
    // How the consent is given: `send` — by sending, the line about it is beside the field; `check` — by the checkbox of the window.
    var bySending = box.dataset.ask === 'send', privacy = one('privacy');
    // The field, the voice and the line of waiting are those of every chat (chat/assets/chat.js).
    var agree = document.getElementById('sx-talk-agree'), text = chat.field(document.getElementById('sx-talk-text')), sender = document.getElementById('sx-talk-say');
    var asksFirst = text.node.dataset.placeholder, asksNext = text.node.dataset.next;
    var words = JSON.parse(box.dataset.words), DRAFT = 'sx-talk-draft', FLIGHT = 'sx-talk-flight', OPEN = 'sx-talk-open', LIVE = 'sx-talk-until', SEND = 'sx-talk-send', LOGIN = '/ai/login', WAIT = 900000;
    // What the assistant is doing, by seconds: an answer takes one or two, more than fifteen is rare.
    var DOING = [[0, 'Думаю…'], [1.5, 'Записываю в список…'], [5, 'Ещё немного…'], [15, 'Дольше обычного. Подождите: если ответа не будет, ваши слова вернутся в поле.']];
    var talk = null, busy = false, thinking = null, values = null, unseen = {}, shown = 0, listed = false, edited = false;
    // How the brief goes: login — sign in, then it is sent by itself; own — as the person who has signed in; guest — with a contact in the form.
    var mode = 'guest', person = null, asked = 0;

    function keep(name, value, store) { try { store = store || sessionStorage; if (value === null) store.removeItem(name); else store.setItem(name, value); } catch (e) { /* no storage: it will not outlive a refresh */ } }
    function kept(name, store) { try { return (store || sessionStorage).getItem(name); } catch (e) { return null; } }
    function draft() { try { return JSON.parse(kept(DRAFT)) || {}; } catch (e) { return {}; } }
    function newId() { return Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
    function el(tag, cls, content) { var e = document.createElement(tag); if (cls) e.className = cls; if (content !== undefined) e.textContent = content; return e; }

    async function call(op, data, wait) {
        var stop = new AbortController(), timer = setTimeout(function () { stop.abort(); }, wait || 60000), response, json;
        try {
            response = await fetch('/ai/talk/' + op, {method: 'POST', credentials: 'same-origin', signal: stop.signal, headers: {'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-Token': box.dataset.token}, body: JSON.stringify(data || {})});
            json = (response.headers.get('content-type') || '').indexOf('json') > -1 ? await response.json() : {};
        } catch (e) { throw {code: 'offline', text: 'Нет связи. Написанное на месте: повторите, когда связь появится.'}; } finally { clearTimeout(timer); }
        if (!response.ok) throw {code: json.code || 'failed', text: json.error || 'Не получилось. Повторите через минуту.'};
        return json;
    }
    function tell(message) { alertLine.textContent = message || ''; alertLine.hidden = !message; }
    function lock(on) { busy = on; box.setAttribute('aria-busy', String(on)); box.querySelectorAll('button[type=submit]:not(.sx-ai-send),[data-options] button,[data-drop]').forEach(function (b) { b.setAttribute('aria-disabled', String(on)); }); }
    function screen(name) {
        box.dataset.screen = name;
        box.querySelectorAll('[data-begin]').forEach(function (n) { n.hidden = name !== 'begin'; });
        work.hidden = name === 'thanks'; thanks.hidden = name !== 'thanks'; dropper.hidden = name !== 'work';
        text.node.dataset.placeholder = name === 'begin' ? asksFirst : asksNext;
        privacy.hidden = false;
        if (name !== 'work') panel(false);
        if (name === 'begin') { say.hidden = false; options.textContent = ''; tab('talk'); }
    }
    /** The list is not shown empty: it comes with the first line written down. */
    function panel(on) { box.classList.toggle('has-list', on); list.inert = !on; tabs.hidden = !on; }
    function down(soft) { scroll.scrollTo({top: scroll.scrollHeight, behavior: soft && !chat.calm() ? 'smooth' : 'auto'}); }
    function tab(name) {
        box.dataset.show = name;
        box.querySelectorAll('[data-tab]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.tab === name)); });
        if (name === 'talk') down(); else { unseen = {}; count(); }
    }
    function reasonWords(code) { return words['form_' + code] || words.form_other; }
    function mine() { return talk ? talk.messages.filter(function (m) { return m.role === 'user'; }).map(function (m) { return m.text; }).join('\n\n') : ''; }

    // ---------- the talk ----------
    /** The only address that is a link in an answer: the document of the consent of this very site. */
    function written(message) {
        var part = document.createDocumentFragment(), at = message.role === 'assistant' && box.dataset.consent ? message.text.indexOf(box.dataset.consent) : -1;
        if (at < 0) { part.append(message.text); return part; }
        var link = el('a', '', 'согласии на разговор');
        link.href = box.dataset.consent; link.target = '_blank'; link.rel = 'noopener';
        part.append(message.text.slice(0, at), link, message.text.slice(at + box.dataset.consent.length));
        return part;
    }
    function bubble(message) {
        var line = el('article', message.role);
        line.append(el('span', 'sx-ai-visually-hidden', message.role === 'user' ? 'Вы: ' : 'ИИ-помощник: '), written(message));
        var card = message.sample ? sample(message.sample) : null;
        if (card) line.prepend(card);
        return line;
    }
    /** A site he likes: while the program looks at it the talk goes on, and the answer is asked for from time to time. */
    var lookingLine = one('looking'), poll = 0;
    function follow() {
        clearTimeout(poll);
        var sites = talk && talk.looking ? talk.samples.filter(function (s) { return s.state === 'looking'; }) : [];
        lookingLine.hidden = !sites.length;
        if (!sites.length) return;
        var words = 'Смотрю сайт ' + sites.map(function (s) { return s.host; }).join(' и ') + '… Можно писать дальше.';
        if (lookingLine.textContent !== words) lookingLine.textContent = words;
        poll = setTimeout(async function () {
            // Not over an answer being waited for nor a line being corrected.
            if (!busy && box.open && !rows.querySelector('form')) {
                try {
                    var answer = await call('look', {}, 20000);
                    if (talk && !busy && !rows.querySelector('form') && answer.talk && answer.talk.state === 'talk' && !answer.talk.looking) { draw(answer.talk); return; }
                    if (talk && !busy && answer.talk && answer.talk.state === 'talk' && answer.talk.messages.length > shown) { draw(answer.talk); return; }
                } catch (e) { if (e.code === 'gone' && !busy) { trouble(e); return; } }
            }
            follow();
        }, 2500);
    }
    function sample(n) {
        var site = talk.samples.filter(function (s) { return s.n === n; })[0], card = el('figure', 'sx-talk-window__sample');
        if (!site || !site.picture) return null;
        var image = el('img'); image.alt = 'Первый экран сайта ' + site.host; image.width = 720; image.height = 450;
        card.append(image, el('figcaption', '', site.host));
        call('picture', {n: n}, 20000).then(function (answer) { image.src = answer.picture; }).catch(function () { card.remove(); });
        return card;
    }
    function waiting(on) {
        if (thinking) { thinking.stop(); thinking = null; }
        chat.busy(sender, on);
        // Once for a screen reader; the words that change are for the eyes.
        status.textContent = on ? 'Помощник отвечает' : '';
        if (on) { thinking = chat.wait(log, DOING); down(true); }
    }
    function draw(answer) {
        talk = answer;
        keep(LIVE, String(answer.until * 1000), localStorage);
        if (!window.sxTalk.live) live(true);
        if (shown > answer.messages.length) { log.textContent = ''; shown = 0; }
        waiting(false);
        var pending = log.querySelector('.is-pending'), fresh = shown > 0 || !!pending;
        answer.messages.slice(shown).forEach(function (m) {
            // The words he has sent stand where they are: nothing blinks and nothing jumps.
            if (pending && m.role === 'user') { pending.classList.remove('is-pending'); pending = null; return; }
            var line = bubble(m);
            if (fresh && m.role === 'assistant') line.classList.add('is-in');
            log.append(line);
        });
        if (pending) pending.remove();
        shown = answer.messages.length;
        // Told once: with the first message and its answer.
        privacy.hidden = answer.messages.filter(function (m) { return m.role === 'user'; }).length > 1;
        down(fresh);
        options.textContent = '';
        answer.options.forEach(function (o) { var b = el('button', '', o); b.type = 'button'; b.addEventListener('click', function () { speak(o); }); options.append(b); });
        // The answers have taken a part of its height: the question stays in sight.
        down(fresh);
        drawList();
        follow();
        var form = answer.form ? answer.form.reason : null, over = answer.left < 1;
        say.hidden = !!form && form !== 'answer' && form !== 'engine';
        if (over) say.hidden = true;
        if (form || answer.finish || answer.stuck || over) {
            if (!listed || form) openSend(form || (over ? 'length' : null));
            listed = true;
        }
    }
    function drawList() {
        rows.textContent = '';
        var now = {}, hidden = box.dataset.show !== 'list' && matchMedia('(max-width:899px)').matches;
        talk.rows.forEach(function (row) {
            var item = line(row);
            if (row.value !== null) now[row.field] = row.value;
            if (values && row.value !== null && values[row.field] !== row.value) { item.classList.add('is-new'); if (hidden) unseen[row.field] = true; setTimeout(function () { item.classList.remove('is-new'); }, 2600); }
            rows.append(item);
        });
        values = now;
        count();
        panel(Object.keys(now).length > 0 || !send.hidden);
        // What is not there is said beside the button that sends, not above a list one may never scroll back to.
        missing.textContent = talk.missing.length ? 'Проверьте и поправьте, если что-то не так.' : 'Главное собрано. Проверьте и поправьте, если что-то не так.';
        one('gap').hidden = !talk.missing.length;
        one('gap-words').textContent = 'Для сайта ещё не хватает: ' + talk.missing.join('; ') + '. Можно дописать сейчас или отправить так: сотрудник уточнит.';
        askSend.hidden = !send.hidden; submit.hidden = send.hidden; swap.hidden = send.hidden || !box.hasAttribute('data-login');
        askSend.textContent = talk.ready ? 'Отправить' : 'Отправить как есть';
        if (send.hidden) sayGoes(); else by(mode);
    }
    /** On a phone: how many lines he has not seen yet. */
    function count() { var n = Object.keys(unseen).length, mark = one('count'); mark.textContent = n || ''; mark.hidden = !n; if (n) mark.setAttribute('aria-label', 'новых строк: ' + n); }
    function sayGoes() { goes.textContent = (talk.ready && own.hidden ? words.send_ready : words.send_open) + ' ' + words['send_' + mode]; }
    function noContact() { return mode === 'own' && !person.contacts.length; }
    function by(next) {
        mode = next === 'own' && !person ? 'login' : next;
        if (mode === 'login' && !box.hasAttribute('data-login')) mode = 'guest';
        box.querySelectorAll('[data-contact]').forEach(function (n) { n.hidden = mode !== 'guest' && !noContact(); });
        personLine.hidden = mode !== 'own';
        if (mode === 'own') one('who').textContent = 'Вы вошли' + (person.name ? ': ' + person.name : '') + '.' + (person.contacts.length ? ' Ответим: ' + person.contacts.join(', ') + '.' : ' В учётной записи нет подтверждённых контактов: оставьте телефон или почту.');
        if (mode === 'own' && !send.elements.name.value) send.elements.name.value = person.name;
        submit.textContent = (mode === 'login' ? 'Войти и отправить' : talk.missing.length ? 'Отправить' : 'Отправить сотруднику') + (talk.missing.length ? ' как есть' : '');
        swap.hidden = !box.hasAttribute('data-login');
        swap.textContent = mode === 'guest' ? (person ? 'Отправить от своего имени' : 'Войти и отправить') : 'Отправить без входа';
        sayGoes();
    }
    function line(row) {
        var item = el('div', 'sx-talk-window__row'), value = el('dd', row.value === null ? 'is-empty' : '', row.value === null ? 'не хватает' : row.value), button = el('button', 'sx-talk-window__link', 'Изменить');
        button.type = 'button';
        button.setAttribute('aria-label', 'Изменить: ' + row.title);
        button.addEventListener('click', function () { edit(row, item, value, button); });
        item.append(el('dt', '', row.title), value);
        if (row.note) item.append(el('small', '', row.note));
        if (row.open) item.append(el('small', '', 'на сайте увидят все'));
        item.append(button);
        return item;
    }
    function edit(row, item, value, button) {
        if (busy) return;
        if (!row.edit) {
            // A list of goods or works is put right in words.
            if (say.hidden) { tell('Эту строку поправит сотрудник: напишите о ней в своих сообщениях или скажите ему.'); return; }
            tab('talk'); text.value = 'Исправьте «' + row.title + '»: ' + (text.value || ''); text.focus(); return;
        }
        var form = el('form', 'sx-talk-window__edit'), field = el(row.edit === 'one' ? 'select' : 'textarea', 'ym-disable-keys'), save = el('button', 'sx-talk-window__link', 'Сохранить'), no = el('button', 'sx-talk-window__link', 'Отмена');
        field.setAttribute('aria-label', row.title);
        if (row.edit === 'one') Object.keys(row.options).forEach(function (k) { var o = el('option', '', row.options[k]); o.value = k; o.selected = k === row.now; field.append(o); });
        else { field.value = row.value || ''; field.rows = 2; }
        no.type = 'button'; save.type = 'submit';
        no.addEventListener('click', function () { item.replaceWith(line(row)); });
        form.append(field, save, no);
        form.addEventListener('submit', async function (event) {
            event.preventDefault();
            if (busy) return;
            lock(true); tell('');
            try { var answer = await call('save', {field: row.field, value: field.value}); lock(false); edited = true; draw(answer.talk); } catch (e) { lock(false); trouble(e); }
        });
        value.replaceWith(form); button.remove(); field.focus();
    }
    function openSend(why) {
        send.hidden = false; askSend.hidden = true; submit.hidden = false; panel(true);
        reason.hidden = !why; reason.textContent = why ? reasonWords(why) : '';
        // The words go along only when the brief is not whole; then the person sees them and may put them right.
        own.hidden = talk.ready;
        if (!own.hidden) { var unsent = text.value.trim(); send.elements.text.value = mine() + (unsent && !sent(unsent) ? (mine() ? '\n\n' : '') + unsent : ''); }
        if (!send.elements.phone.value) send.elements.phone.value = talk.phone;
        if (!send.elements.email.value) send.elements.email.value = talk.email;
        by(person ? 'own' : 'login');
        tab('list');
        if (why) reason.scrollIntoView({block: 'nearest'});
    }
    function sent(value) { return talk.messages.some(function (m) { return m.role === 'user' && m.text === value.trim(); }); }

    function trouble(e) {
        if (e.code === 'gone') { over(e.text); return; }
        tell(e.text);
    }
    /** There is no talk any more: what was typed goes to a new one. */
    function over(message) {
        keep(LIVE, null, localStorage);
        if (!text.value.trim()) text.value = draft().text || '';
        forget();
        screen('begin'); tell(message);
    }
    function forget() { talk = null; shown = 0; listed = false; values = null; unseen = {}; log.textContent = ''; send.hidden = true; live(false); }
    function live(on) { window.sxTalk.live = on; document.dispatchEvent(new CustomEvent('sx-talk-state', {detail: {live: on}})); }
    /** The day of the talk is over while the person was sending it: what he has said goes to the form of the page. */
    function lost(value) { keep(LIVE, null, localStorage); keep(OPEN, null); forget(); away(value, 'gone'); }
    /** Away to the screens of the CRM: a small window where it may be, else this very page. Right in the press, or the window is blocked. */
    function login(auto) {
        keep(SEND, JSON.stringify({name: send.elements.name.value, words: own.hidden ? mine() : send.elements.text.value, own: !own.hidden, auto: auto, until: Date.now() + WAIT}));
        keep(OPEN, '1');
        if (window.sxAiLogin && window.sxAiLogin.open()) { goes.textContent = words.send_wait; return; }
        location.assign(LOGIN);
    }
    function intent() {
        try { var data = JSON.parse(kept(SEND)); return data && data.until > Date.now() ? data : null; } catch (e) { return null; }
    }
    async function speak(value, start) {
        value = value.trim();
        if (busy || !value) return;
        // The same words sent once more after a failure go under the same number: they may have been taken in.
        var last = flight(), id = last.text === value && last.id ? last.id : newId();
        keep(FLIGHT, JSON.stringify({text: value, id: id}));
        ear.stop();
        lock(true); tell('');
        if (start) { screen('work'); dropper.hidden = true; }
        tab('talk');
        var line = bubble({role: 'user', text: value});
        line.classList.add('is-pending'); log.append(line); options.textContent = '';
        // The field is free at once: what is typed meanwhile is not touched by the answer.
        if (text.value.trim() === value) { text.value = ''; keep(DRAFT, null); }
        waiting(true);
        try {
            var answer = await call('say', Object.assign({id: id, text: value, page: location.href}, start ? {consent: true, asked: box.dataset.ask} : {}));
            lock(false);
            if (!answer.talk) { waiting(false); line.remove(); keep(FLIGHT, null); if (start) screen('begin'); returnWords(value); away(value, answer.form ? answer.form.reason : 'other'); return; }
            if (answer.talk.state !== 'talk') { waiting(false); keep(FLIGHT, null); returnWords(value); over('Этот разговор уже отправлен. Можно начать новый.'); return; }
            dropper.hidden = false;
            var known = answer.talk.messages.some(function (m) { return m.role === 'user' && m.text === value; });
            // Not taken in (the talk is too long): it stays in the form.
            if (known) keep(FLIGHT, null); else returnWords(value);
            draw(answer.talk);
            if (!say.hidden && box.dataset.show === 'talk' && !chat.touch()) text.focus();
        } catch (e) {
            lock(false); waiting(false); line.remove();
            if (start) screen('begin');
            returnWords(value);
            trouble(e);
        }
    }
    function flight() { try { return JSON.parse(kept(FLIGHT)) || {}; } catch (e) { return {}; } }
    /** Nothing written is lost: before what has been typed since. */
    function returnWords(value) { var typed = text.value.trim(); text.value = typed && typed !== value ? value + '\n' + typed : value; keep(DRAFT, JSON.stringify({text: text.value})); }
    /** The form of the page instead of the talk. */
    function away(value, why) {
        box.close();
        document.dispatchEvent(new CustomEvent('sx-talk-form', {detail: {text: value, words: why ? reasonWords(why) : ''}}));
    }

    function agreed() { return bySending || agree.checked; }
    say.addEventListener('submit', function (event) {
        event.preventDefault();
        if (busy) return;
        if (box.dataset.screen !== 'begin') { speak(text.value); return; }
        if (!text.value.trim()) { tell('Напишите пару слов о сайте.'); text.focus(); return; }
        if (!agreed()) { tell('Чтобы начать разговор, нужно согласие. Без него можно оставить обычную заявку.'); agree.focus(); return; }
        speak(text.value, true);
    });
    text.node.addEventListener('input', function () { keep(DRAFT, JSON.stringify({text: text.value})); });
    chat.enter(text.node, function () { say.requestSubmit(); }, chat.touch);
    var ear = chat.voice({button: document.getElementById('sx-talk-mic'), ask: say, get: function () { return text.value; }, focus: function () { text.focus(); }, tell: tell,
        set: function (value) { text.value = value; text.node.dispatchEvent(new Event('input', {bubbles: true})); }});
    one('plain').addEventListener('click', function () { away(text.value.trim(), null); });
    box.querySelectorAll('[data-tab]').forEach(function (b) { b.addEventListener('click', function () { tab(b.dataset.tab); }); });
    askSend.addEventListener('click', function () { openSend(null); send.elements.name.focus(); });
    swap.addEventListener('click', function () { if (busy) return; tell(''); if (mode === 'guest' && !person) { by('login'); send.requestSubmit(); } else by(mode === 'guest' ? 'own' : 'guest'); });
    one('add').addEventListener('click', function () {
        // The talk is closed by a limit or the switch: his own messages below the list may still be written in.
        if (!say.hidden) { tab('talk'); text.focus(); return; }
        if (send.hidden) openSend(null);
        (own.hidden ? send.elements.name : send.elements.text).focus();
    });
    one('switch').addEventListener('click', function () { if (!busy) login(false); });
    // The small window has told how it ended; signed in — it leads the page to the beginning, and the talk is opened there anew.
    document.addEventListener('sx-ai-login', function (event) {
        if (!box.open || !talk || !kept(SEND) || (event.detail.state !== 'failed' && event.detail.state !== 'closed')) return;
        keep(SEND, null); tell(words.send_stopped); sayGoes();
    });
    // Signed in in another tab meanwhile: no need to do it here once more.
    window.addEventListener('focus', async function () {
        if (!box.open || !talk || send.hidden || person || busy || kept(SEND) || Date.now() - asked < 5000) return;
        asked = Date.now();
        try { var answer = await call('state', {}, 6000); if (answer.person && talk && mode === 'login' && !busy) { person = answer.person; by('own'); } } catch (e) { /* the button leads to the sign-in as before */ }
    });
    send.addEventListener('submit', async function (event) {
        event.preventDefault();
        if (busy) return;
        var f = send.elements, needs = mode === 'guest' || noContact(), wrong = !f.name.value.trim() ? [f.name, 'Напишите, как к вам обращаться.'] : needs && !f.phone.value.trim() && !f.email.value.trim() ? [f.phone, 'Оставьте телефон или почту, чтобы мы могли ответить.'] : !f.consent.checked ? [f.consent, 'Без согласия мы не сможем вам ответить.'] : null;
        [f.name, f.phone, f.consent].forEach(function (i) { i.removeAttribute('aria-invalid'); });
        if (wrong) { tell(wrong[1]); wrong[0].setAttribute('aria-invalid', 'true'); wrong[0].focus(); return; }
        if (mode === 'login') { tell(''); login(true); return; }
        lock(true); tell('');
        var where = needs ? [f.phone.value.trim(), f.email.value.trim()].filter(Boolean) : person.contacts;
        try {
            await call('send', {account: mode === 'own', name: f.name.value, phone: needs ? f.phone.value : '', email: needs ? f.email.value : '', consent: true, text: own.hidden ? '' : f.text.value});
            lock(false); clean(); screen('thanks'); thanks.focus();
            answerLine.textContent = 'Ответим: ' + where.join(', ') + '.'; answerLine.hidden = false;
            document.dispatchEvent(new CustomEvent('sx-talk-sent'));
        } catch (e) {
            lock(false);
            if (e.code === 'login') { person = null; by('login'); tell(words.send_over); return; }
            if (e.code === 'gone') { lost(own.hidden ? mine() : f.text.value); return; }
            trouble(e);
        }
    });
    function clean() { person = null; keep(SEND, null); keep(DRAFT, null); keep(FLIGHT, null); keep(OPEN, null); keep(LIVE, null, localStorage); forget(); send.reset(); text.value = ''; if (agree) agree.checked = false; }
    one('drop').addEventListener('click', async function () {
        if (busy || !confirm('Удалить разговор? Вернуть его будет нельзя.')) return;
        lock(true);
        try { await call('drop'); lock(false); clean(); box.close(); } catch (e) { lock(false); trouble(e); }
    });
    box.addEventListener('click', function (event) { if (event.target.closest('[data-close]')) box.close(); });
    // «Назад» of the browser closes the window, not the site: the window is a step of the history of its own.
    box.addEventListener('close', function () {
        ear.stop(); keep(OPEN, null);
        if (history.state && history.state.sxTalk) history.back();
        live(!!talk);
    });
    window.addEventListener('popstate', function (event) { if (box.open && !(event.state && event.state.sxTalk)) box.close(); });
    // The keyboard of a phone lies over the page: the window is as high as what is left to see.
    if (window.visualViewport) ['resize', 'scroll'].forEach(function (name) {
        visualViewport.addEventListener(name, function () {
            if (!box.open || visualViewport.scale > 1.01) return;
            box.style.setProperty('--sx-talk-height', visualViewport.height + 'px'); box.style.setProperty('--sx-talk-top', visualViewport.offsetTop + 'px');
            if (document.activeElement === text.node) down();
        });
    });

    /** `from` — what the window grows out of. */
    function show(from) {
        if (!box.open) {
            box.showModal();
            if (!(history.state && history.state.sxTalk)) history.pushState(Object.assign({}, history.state, {sxTalk: true}), '');
            var at = from && from.getBoundingClientRect && from.getBoundingClientRect();
            if (at && at.width && !chat.calm()) box.animate([{clipPath: 'inset(' + Math.max(0, at.top) + 'px ' + Math.max(0, innerWidth - at.right) + 'px ' + Math.max(0, innerHeight - at.bottom) + 'px ' + Math.max(0, at.left) + 'px round 1.35rem)', opacity: .6}, {clipPath: 'inset(0 round 0)', opacity: 1}], {duration: 340, easing: 'cubic-bezier(.22,.61,.36,1)'});
        }
        keep(OPEN, '1');
        (box.dataset.screen === 'begin' ? document.getElementById('sx-talk-title') : scroll).focus({preventScroll: true});
    }
    /** Back from the sign-in: signed in — the brief he has asked to send is sent, once; not — all is on its place and there are both ways. */
    function back() {
        var was = intent(), how = returned;
        keep(SEND, null); returned = '';
        if (!was) return;
        openSend(null);
        send.elements.name.value = was.name;
        if (was.own && !own.hidden) send.elements.text.value = was.words;
        if (how && how !== 'in') { tell(words.send_stopped); return; }
        if (!person) { if (was.auto) tell(words.send_stopped); return; }
        if (was.auto && person.contacts.length) { send.elements.consent.checked = true; send.requestSubmit(); }
    }
    /** Opens the talk that goes on or the beginning of a new one; false — there is no talk now. */
    async function open(value, from, how) {
        // The page has shown the line beside its own field: the press there is the message.
        var goes = !!(how && how.send && bySending && value && value.trim());
        if (busy || box.open) return true;
        var answer;
        // Back from the sign-in he waits for his brief to go: longer, and never in silence.
        var asks = intent();
        try { answer = await call('state', {}, asks ? 30000 : 6000); } catch (e) {
            if (!asks) return false;
            keep(SEND, null); away(asks.words, 'other');
            return true;
        }
        tell('');
        person = answer.person || null;
        if (answer.talk && answer.talk.state === 'talk') {
            forget(); screen('work'); tab('talk'); show(from);
            draw(answer.talk);
            var flown = flight();
            text.value = value && !sent(value) ? value : flown.text && !sent(flown.text) ? flown.text : draft().text || '';
            if (sent(text.value || ' ')) text.value = '';
            if (!chat.touch() && box.dataset.show === 'talk' && !say.hidden) text.focus();
            if (goes && !say.hidden && text.value === value) { speak(value); return true; }
            back();
            return true;
        }
        var was = intent();
        keep(SEND, null);
        if (was && was.words) { lost(was.words); return true; }
        keep(LIVE, null, localStorage);
        if (!answer.on) return false;
        forget();
        text.value = value || flight().text || draft().text || ''; screen('begin'); show(from);
        if (goes) speak(value, true); else if (text.value.trim() && agree) agree.focus(); else if (!chat.touch()) text.focus();
        return true;
    }
    window.sxTalk = {open: open, live: Number(kept(LIVE, localStorage)) > Date.now()};
    // The word of the return (?ai=…, ClientController) is read once and leaves the address.
    var place = new URL(location.href), returned = place.searchParams.get('ai') || '';
    if (returned && kept(SEND)) { place.searchParams.delete('ai'); history.replaceState(history.state, '', place.pathname + place.search + place.hash); }
    if ((window.sxTalk.live && kept(OPEN)) || intent()) open('');
    document.dispatchEvent(new CustomEvent('sx-talk-ready'));
}());
