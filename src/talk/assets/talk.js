// The talk of a guest with the assistant (TalkWidget). Everything that comes from the assistant or the guest is put in as text, never as HTML.
// The key of the talk is in a cookie this script cannot see; here is only what has been typed and not sent yet, in the storage of the tab.
// Files go to the talk one by one as soon as they are chosen, and to the assistant — with the next message.
// A person may send the brief signed in: the sign-in goes away from this page or in a small window (login.js), the talk waits. That he has pressed «Войти и
// отправить», with his name and his words, is kept in the storage of the tab till he is back; nothing of it is ever in an address.
(function () {
    'use strict';
    var box = document.getElementById('sx-talk');
    var chat = window.sxAiChat;
    if (!box || !chat || !box.showModal || !window.fetch || !window.crypto) return;
    var one = function (name) { return box.querySelector('[data-' + name + ']'); };
    var work = one('work'), scroll = one('scroll'), status = one('status'), dropper = one('drop'), tabs = one('tabs'), list = box.querySelector('[data-part=list]'), thanks = one('thanks'), alertLine = one('alert'), log = one('log'), options = one('options'), say = one('say'), send = one('send'), rows = one('rows'), missing = one('missing'), reason = one('reason'), own = one('own'), goes = one('goes');
    var personLine = one('person'), swap = one('swap'), submit = one('submit'), answerLine = one('answer'), early = one('early'), creates = box.querySelectorAll('[data-create]'), attach = one('attach'), pick = one('pick'), chips = one('files'), filed = one('filed');
    // How the consent is given: `send` — by sending, the line about it is beside the field; `check` — by the checkbox of the window.
    var bySending = box.dataset.ask === 'send', privacy = one('privacy');
    // The field, the voice and the line of waiting are those of every chat (chat/assets/chat.js).
    var agree = document.getElementById('sx-talk-agree'), text = chat.field(document.getElementById('sx-talk-text')), sender = document.getElementById('sx-talk-say');
    var asksFirst = text.node.dataset.placeholder, asksNext = text.node.dataset.next;
    var words = JSON.parse(box.dataset.words), DRAFT = 'sx-talk-draft', FLIGHT = 'sx-talk-flight', OPEN = 'sx-talk-open', LIVE = 'sx-talk-until', SEND = 'sx-talk-send', LOGIN = '/ai/login', WAIT = 900000;
    // What the assistant is doing, by seconds: an answer takes one or two, more than fifteen is rare.
    var DOING = [[0, 'Думаю…'], [1.5, 'Записываю в список…'], [5, 'Ещё немного…'], [15, 'Дольше обычного. Подождите: если ответа не будет, ваши слова вернутся в поле.']];
    var talk = null, busy = false, thinking = null, values = null, unseen = {}, shown = 0, listed = false, edited = false, could = null;
    // Files: what this site takes ({max, size}), what waits for its turn or goes now.
    var takes = null, going = [], loading = false;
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
            response = await fetch('/ai/talk/' + op, {method: 'POST', credentials: 'same-origin', signal: stop.signal, headers: Object.assign(data instanceof FormData ? {} : {'Content-Type': 'application/json'}, {'Accept': 'application/json', 'X-CSRF-Token': box.dataset.token}), body: data instanceof FormData ? data : JSON.stringify(data || {})});
            json = (response.headers.get('content-type') || '').indexOf('json') > -1 ? await response.json() : {};
        } catch (e) { throw {code: 'offline', text: 'Нет связи. Написанное на месте: повторите, когда связь появится.'}; } finally { clearTimeout(timer); }
        if (!response.ok) throw {code: json.code || 'failed', text: json.error || 'Не получилось. Повторите через минуту.'};
        return json;
    }
    function tell(message) { alertLine.textContent = message || ''; alertLine.hidden = !message; }
    function lock(on) { busy = on; box.setAttribute('aria-busy', String(on)); box.querySelectorAll('button[type=submit]:not(.sx-ai-send),[data-options] button,[data-drop]').forEach(function (b) { b.setAttribute('aria-disabled', String(on)); }); }
    function screen(name) {
        box.dataset.screen = name;
        settle(name);
        opening.hidden = name !== 'opening';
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
    // Whatever takes a part of the height — the button, files, the keyboard, — the last words stay in sight for one who is reading them.
    var atEnd = true;
    scroll.addEventListener('scroll', function () { atEnd = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 40; }, {passive: true});
    if (window.ResizeObserver) new ResizeObserver(function () { if (atEnd && box.dataset.screen === 'work') scroll.scrollTop = scroll.scrollHeight; }).observe(scroll);
    function tab(name) {
        box.dataset.show = name;
        box.querySelectorAll('[data-tab]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.tab === name)); });
        if (name === 'talk') down(); else { unseen = {}; count(); }
    }
    // ---------- the assistant as a character of the site: he stands at the beginning, then in the bar; what he does is told to the page, his picture is the page's ----------
    var helper = one('helper'), helperBar = one('helper-bar'), helperHome = helper && helper.parentNode, opening = one('opening'), doing = '', calm = 0;
    // The microphone may be silent for long: he listens till it is off.
    function hears() { return document.getElementById('sx-talk-mic').getAttribute('aria-pressed') === 'true'; }
    function act(state, ms) {
        clearTimeout(calm);
        if (!helper) return;
        if (ms) calm = setTimeout(function () { act(hears() ? 'listen' : 'idle'); }, ms);
        if (state === doing) return;
        doing = helper.dataset.state = state;
        document.dispatchEvent(new CustomEvent('sx-talk-helper', {detail: {state: state}}));
    }
    function settle(name) { if (!helper) return; (name === 'begin' ? helperHome : name === 'opening' ? opening : helperBar).prepend(helper); }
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
        if (message.files && message.files.length) { var given = el('ul', 'sx-talk-window__given'); message.files.forEach(function (name) { given.append(el('li', '', name)); }); line.append(given); }
        return line;
    }
    /** A site he likes: while the program looks at it the talk goes on, and the answer is asked for from time to time. */
    var lookingLine = one('looking'), poll = 0, since = {};
    /** What is done with the site by now: the words change, so the line is seen to be alive. */
    var OWN = [[0, 'Читаю ваш сайт '], [8, 'Читаю страницы сайта '], [20, 'Проверяю, как на телефоне выглядит '], [40, 'Записываю, что нашлось на сайте ']], LIKED = [[0, 'Смотрю сайт '], [6, 'Разбираю цвета и приёмы сайта '], [20, 'Ещё немного: смотрю сайт ']];
    function follow() {
        clearTimeout(poll);
        var sites = talk && talk.looking ? talk.samples.filter(function (s) { return s.state === 'looking'; }) : [];
        lookingLine.hidden = !sites.length;
        if (!sites.length) { since = {}; return; }
        var hosts = sites.map(function (s) { return s.host; }).join(' и '), gone = (Date.now() - (since[hosts] = since[hosts] || Date.now())) / 1000;
        var words = (sites[0].own ? OWN : LIKED).filter(function (w) { return w[0] <= gone; }).pop()[1] + hosts + '… Можно писать дальше.';
        if (lookingLine.textContent !== words) lookingLine.textContent = words;
        poll = setTimeout(async function () {
            // Not over an answer being waited for nor a line being corrected.
            if (!busy && box.open && !rows.querySelector('form')) {
                try {
                    var answer = await call('look', {}, 45000);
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
        if (on) { thinking = chat.wait(log, DOING); down(true); act('think'); }
        // The answer that has come is told a moment later: then he speaks at once.
        else if (doing === 'think') act('think', 60);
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
        var last = answer.messages[answer.messages.length - 1];
        if (fresh && answer.messages.length > shown && last.role === 'assistant') act('speak', Math.min(7000, 1600 + last.text.length * 45));
        shown = answer.messages.length;
        // Told once: with the first message and its answer.
        privacy.hidden = answer.messages.filter(function (m) { return m.role === 'user'; }).length > 1;
        down(fresh);
        options.textContent = '';
        answer.options.forEach(function (o) { var b = el('button', '', o); b.type = 'button'; b.addEventListener('click', function () { speak(o); }); options.append(b); });
        // The answers have taken a part of its height: the question stays in sight.
        down(fresh);
        drawFiles(); drawList();
        follow();
        var form = answer.form ? answer.form.reason : null, over = answer.left < 1;
        say.hidden = !!form && form !== 'answer' && form !== 'engine';
        if (over) say.hidden = true;
        // Nothing more to ask is no reason to lead him away: the button is before his eyes.
        if (form || over) {
            if (!listed || form) openSend(form || (over ? 'length' : null));
            listed = true;
        }
    }
    function drawList() {
        rows.textContent = '';
        // At first — only what is understood already; what is not there would only frighten.
        var full = offer(), calm = !full.can && talk.messages.filter(function (m) { return m.role === 'user'; }).length < 4, photos = (talk.files || []).some(function (f) { return f.for === 'photo' || f.for === 'work'; });
        var now = {}, hidden = box.dataset.show !== 'list' && matchMedia('(max-width:899px)').matches;
        talk.rows.forEach(function (row) {
            if ((calm && row.value === null) || (photos && row.field === 'photos')) return;
            var item = line(row);
            if (row.value !== null) now[row.field] = row.value;
            if (values && row.value !== null && values[row.field] !== row.value) { item.classList.add('is-new'); if (hidden) unseen[row.field] = true; setTimeout(function () { item.classList.remove('is-new'); }, 2600); }
            rows.append(item);
        });
        values = now;
        count();
        panel(Object.keys(now).length > 0 || !send.hidden || !!filed.children.length);
        missing.textContent = calm ? 'Здесь складывается то, что вы рассказали.' : 'Любую строку можно поправить.';
        foot(full);
        if (send.hidden) sayGoes(); else by(mode);
    }
    /** May a site be made of it, the program of the CRM tells; an older one tells only that everything is there. */
    function offer() { return talk.offer || {can: talk.ready, gap: talk.missing.join('; ')}; }
    function foot(full) {
        var step = !send.hidden, born = full.can && could === false;
        could = full.can;
        box.classList.toggle('is-step', step); one('got').hidden = step;
        one('soon').hidden = step || full.can;
        creates.forEach(function (b) {
            b.hidden = step || !full.can; b.classList.toggle('is-full', !full.gap);
            // It comes once and is noticed; then it is a button as the others.
            if (born) { b.classList.add('is-born'); setTimeout(function () { b.classList.remove('is-born'); }, 1600); }
        });
        if (born) { status.textContent = 'Теперь можно создать сайт'; act('glad', 4200); }
        one('gap').hidden = step || !full.can;
        one('gap').textContent = full.gap ? 'Ещё пригодится: ' + full.gap : 'Главное собрано';
        early.hidden = step || full.can; submit.hidden = !step; swap.hidden = !step || !box.hasAttribute('data-login');
    }
    /** On a phone: how many lines he has not seen yet. */
    function count() { var n = Object.keys(unseen).length, mark = one('count'); mark.textContent = n || ''; mark.hidden = !n; if (n) mark.setAttribute('aria-label', 'новых строк: ' + n); }
    function sayGoes() { goes.textContent = (talk.ready && own.hidden ? words.send_ready : words.send_open) + ((talk.files || []).length ? ' ' + words.send_files : '') + ' ' + words['send_' + mode]; }
    function noContact() { return mode === 'own' && !person.contacts.length; }
    function by(next) {
        mode = next === 'own' && !person ? 'login' : next;
        if (mode === 'login' && !box.hasAttribute('data-login')) mode = 'guest';
        box.querySelectorAll('[data-contact]').forEach(function (n) { n.hidden = mode !== 'guest' && !noContact(); });
        personLine.hidden = mode !== 'own';
        if (mode === 'own') one('who').textContent = 'Вы вошли' + (person.name ? ': ' + person.name : '') + '.' + (person.contacts.length ? ' Ответим: ' + person.contacts.join(', ') + '.' : ' В учётной записи нет подтверждённых контактов: оставьте телефон или почту.');
        if (mode === 'own' && !send.elements.name.value) send.elements.name.value = person.name;
        var can = offer().can, enter = can ? 'Войти и создать' : 'Войти и отправить';
        submit.textContent = mode === 'login' ? enter : can ? creates[0].textContent : 'Отправить сотруднику';
        one('step').textContent = can ? 'Остался один шаг' : 'Отправить сотруднику';
        one('step-words').textContent = can ? words.send_step : words.send_step_early;
        swap.hidden = !box.hasAttribute('data-login');
        swap.textContent = mode === 'guest' ? (person ? 'От своего имени' : enter) : 'Без входа, оставлю телефон или почту';
        sayGoes();
    }
    function line(row) {
        var item = el('div', 'sx-talk-window__row'), value = el('dd', row.value === null ? 'is-empty' : '', row.value === null ? 'пока нет' : row.value), button = el('button', 'sx-talk-window__link', 'Изменить');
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
        send.hidden = false; panel(true); foot(offer());
        reason.hidden = !why; reason.textContent = why ? reasonWords(why) : '';
        // The words go along only when the brief is not whole. They are shown to be put right when the talk itself is over or something has not been said in it.
        var unsent = text.value.trim();
        own.hidden = talk.ready || !(why || unsent);
        if (!own.hidden) { send.elements.text.value = mine() + (unsent && !sent(unsent) ? (mine() ? '\n\n' : '') + unsent : ''); }
        if (!send.elements.phone.value) send.elements.phone.value = talk.phone;
        if (!send.elements.email.value) send.elements.email.value = talk.email;
        by(person ? 'own' : 'login');
        tab('list');
        list.querySelector('.sx-talk-window__scroll').scrollTop = 0;
    }
    /** From the step back to the list: nothing is lost. */
    function closeSend() { send.hidden = true; drawList(); }
    function sent(value) { return talk.messages.some(function (m) { return m.role === 'user' && m.text === value.trim(); }); }

    function trouble(e) {
        if (e.code === 'gone') { over(e.text); return; }
        tell(e.text);
    }
    /** There is no talk any more: what was typed goes to a new one. */
    function over(message) {
        keep(LIVE, null, localStorage);
        if (!text.value.trim()) text.value = draft().text || '';
        var was = agree && agree.checked;
        forget();
        screen('begin'); if (agree) agree.checked = was; tell(message);
    }
    function forget() { talk = null; shown = 0; listed = false; values = null; could = null; unseen = {}; going = []; log.textContent = ''; filed.textContent = ''; send.hidden = true; drawFiles(); live(false); }

    // ---------- files ----------
    function waits() { return talk && talk.files ? talk.files.filter(function (f) { return !f.sent; }) : []; }
    function chip(name, off, words) {
        var one = el('span', 'sx-ai-attached'), label = el('span', '', name);
        label.title = name; one.append(label);
        if (!off) { one.classList.add('is-going'); one.setAttribute('aria-label', name + ': загружается'); return one; }
        var b = el('button'); b.type = 'button'; b.title = 'Убрать'; b.setAttribute('aria-label', 'Убрать файл «' + name + '»' + (words || ''));
        b.innerHTML = '<svg class="sx-ai-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
        b.addEventListener('click', off); one.append(b);
        return one;
    }
    /** What goes with the next message is in the field; what the assistant knows of — in the list. */
    function drawFiles() {
        chips.textContent = ''; filed.textContent = '';
        attach.hidden = !takes;
        waits().forEach(function (f) { chips.append(chip(f.name, function () { unfile(f); })); });
        going.forEach(function (f) { chips.append(chip(f.name, held() ? function () { going.splice(going.indexOf(f), 1); drawFiles(); text.focus(); } : null)); });
        var by = {};
        (talk && talk.files || []).forEach(function (f) { if (f.sent) (by[f.title] = by[f.title] || []).push(f); });
        Object.keys(by).forEach(function (title) {
            var row = el('div', 'sx-talk-window__row'), value = el('dd', 'sx-talk-window__files');
            by[title].forEach(function (f) { value.append(chip(f.name, function () { unfile(f); }, ' из списка')); });
            row.append(el('dt', '', title + (by[title].length > 1 ? ': ' + by[title].length : '')), value); filed.append(row);
        });
    }
    async function unfile(f) {
        if (busy) return;
        tell('');
        try { var answer = await call('unfile', {n: f.n}); if (talk && answer.talk && answer.talk.files) { talk.files = answer.talk.files; drawFiles(); if (box.dataset.screen === 'work') drawList(); text.focus(); } } catch (e) { trouble(e); }
    }
    function take(files) {
        if (!takes || !files.length || say.hidden) return;
        if (box.dataset.screen === 'begin' && !agreed()) { tell('Чтобы приложить файл, нужно согласие: отметьте его под полем и выберите файл снова.'); agree.focus(); return; }
        var wrong = '', room = takes.max - (talk && talk.files ? talk.files.length : 0) - going.length;
        Array.prototype.forEach.call(files, function (f) {
            if (room < 1) { wrong = 'Можно приложить до ' + takes.max + ' файлов. Остальные пришлёте сотруднику.'; return; }
            if (f.size > takes.size) { wrong = 'Файл «' + f.name + '» больше ' + Math.round(takes.size / 1048576) + ' МБ.'; return; }
            going.push(f); room--;
        });
        tell(wrong); drawFiles(); if (!held()) load();
    }
    /** Sending is the consent: before the first message nothing leaves the browser, files wait for it here. */
    function held() { return bySending && box.dataset.screen === 'begin' && !(talk && talk.files && talk.files.length) && !loading; }
    /** One after another: the first of them may begin the talk. */
    async function load() {
        if (loading) return;
        loading = true;
        while (going.length) {
            var f = going[0], form = new FormData(), late = false;
            form.append('file', f, f.name); form.append('page', location.href); if (box.dataset.screen === 'begin' && agreed()) { form.append('consent', '1'); form.append('asked', box.dataset.ask); }
            try {
                var answer = await call('file', form, 120000);
                if (going[0] !== f) { late = true; }
                else if (!answer.talk) { going = []; loading = false; drawFiles(); away(text.value.trim(), answer.form ? answer.form.reason : 'other'); return; }
                else if (answer.talk.state !== 'talk') { loading = false; over('Этот разговор уже отправлен. Можно начать новый.'); return; }
                else {
                    if (talk) talk.files = answer.talk.files; else talk = answer.talk;
                    var mine = answer.talk.files.filter(function (x) { return x.n === answer.n; })[0];
                    status.textContent = 'Файл приложен: ' + f.name;
                    if (mine && !mine.read) tell('Текст из файла «' + mine.name + '» прочитать не получилось. Сотрудник его увидит, а главное расскажите словами.');
                }
            } catch (e) {
                if (e.code === 'gone') { loading = false; trouble(e); return; }
                if (going[0] === f) tell('«' + f.name + '». ' + e.text);
            }
            // The window was closed or the talk erased meanwhile: the queue is another one.
            if (!late) going.shift();
            drawFiles();
        }
        loading = false;
    }
    function still() { if (!going.length) return false; tell('Файл ещё загружается, подождите немного.'); return true; }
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
        var given = waits();
        value = value.trim() || (given.length ? given.length > 1 ? 'Прикладываю файлы.' : 'Прикладываю файл.' : '');
        if (busy || !value || still()) return;
        // The same words sent once more after a failure go under the same number: they may have been taken in.
        var last = flight(), id = last.text === value && last.id ? last.id : newId();
        keep(FLIGHT, JSON.stringify({text: value, id: id}));
        ear.stop();
        lock(true); tell('');
        if (start) { screen('work'); dropper.hidden = true; }
        tab('talk');
        var line = bubble({role: 'user', text: value, files: given.map(function (f) { return f.name; })});
        line.classList.add('is-pending'); log.append(line); options.textContent = ''; chips.textContent = '';
        // The field is free at once: what is typed meanwhile is not touched by the answer.
        if (text.value.trim() === value) { text.value = ''; keep(DRAFT, null); }
        waiting(true);
        try {
            var answer = await call('say', Object.assign({id: id, text: value, page: location.href, files: given.map(function (f) { return f.n; })}, start ? {consent: true, asked: box.dataset.ask} : {}));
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
            if (start) { screen('begin'); if (agree) agree.checked = true; }
            returnWords(value); drawFiles();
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
        if (!text.value.trim() && !waits().length && !going.length) { tell('Напишите пару слов о сайте.'); text.focus(); return; }
        if (!agreed()) { tell('Чтобы начать разговор, нужно согласие. Без него можно оставить обычную заявку.'); agree.focus(); return; }
        if (held() && going.length) {
            // The files go first, by the same press; one that is not taken stops the message, so that he sees why.
            lock(true); chat.busy(sender, true); tell('');
            load().then(function () { lock(false); chat.busy(sender, false); if (box.open && box.dataset.screen === 'begin' && alertLine.hidden) speak(text.value, true); });
            return;
        }
        speak(text.value, true);
    });
    text.node.addEventListener('input', function () { keep(DRAFT, JSON.stringify({text: text.value})); if (doing !== 'think') act('listen', 2200); });
    chat.enter(text.node, function () { say.requestSubmit(); }, chat.touch);
    var ear = chat.voice({button: document.getElementById('sx-talk-mic'), ask: say, get: function () { return text.value; }, focus: function () { text.focus(); }, tell: tell,
        set: function (value) { text.value = value; text.node.dispatchEvent(new Event('input', {bubbles: true})); }});
    if (helper) new MutationObserver(function () { if (doing !== 'think') act(hears() ? 'listen' : 'idle'); }).observe(document.getElementById('sx-talk-mic'), {attributes: true, attributeFilter: ['aria-pressed']});
    one('plain').addEventListener('click', function () { away(text.value.trim(), null); });
    box.querySelectorAll('[data-tab]').forEach(function (b) { b.addEventListener('click', function () { tab(b.dataset.tab); }); });
    creates.forEach(function (b) { b.addEventListener('click', ask); });
    early.addEventListener('click', ask);
    function ask() { if (busy || still()) return; tell(''); openSend(null); if (chat.touch()) one('step').focus(); else send.elements.name.focus(); }
    one('back').addEventListener('click', function () { if (busy) return; tell(''); closeSend(); list.querySelector('.sx-talk-window__scroll').focus(); });
    attach.addEventListener('click', function () { if (box.dataset.screen === 'begin' && !agreed()) { take([1]); return; } pick.click(); });
    pick.addEventListener('change', function () { take(pick.files); pick.value = ''; });
    function drags(event) { return event.dataTransfer && Array.prototype.indexOf.call(event.dataTransfer.types, 'Files') > -1; }
    box.addEventListener('dragover', function (event) { if (drags(event)) { event.preventDefault(); box.classList.toggle('is-over', !!takes); } });
    box.addEventListener('dragleave', function (event) { if (!box.contains(event.relatedTarget)) box.classList.remove('is-over'); });
    box.addEventListener('drop', function (event) { if (!drags(event)) return; event.preventDefault(); box.classList.remove('is-over'); take(event.dataTransfer.files); });
    text.node.addEventListener('paste', function (event) { var files = event.clipboardData ? event.clipboardData.files : []; if (!takes || !files.length) return; event.preventDefault(); take(files); });
    swap.addEventListener('click', function () { if (busy) return; tell(''); if (mode === 'guest' && !person) { by('login'); send.requestSubmit(); } else by(mode === 'guest' ? 'own' : 'guest'); });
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
        if (busy || still()) return;
        var f = send.elements, needs = mode === 'guest' || noContact(), wrong = !f.name.value.trim() ? [f.name, 'Напишите, как к вам обращаться.'] : needs && !f.phone.value.trim() && !f.email.value.trim() ? [f.phone, 'Оставьте телефон или почту, чтобы мы могли ответить.'] : !f.consent.checked ? [f.consent, 'Без согласия мы не сможем вам ответить.'] : null;
        [f.name, f.phone, f.consent].forEach(function (i) { i.removeAttribute('aria-invalid'); });
        if (wrong) { tell(wrong[1]); wrong[0].setAttribute('aria-invalid', 'true'); wrong[0].focus(); return; }
        if (mode === 'login') { tell(''); login(true); return; }
        lock(true); tell('');
        var where = needs ? [f.phone.value.trim(), f.email.value.trim()].filter(Boolean) : person.contacts;
        try {
            var sent = await call('send', {account: mode === 'own', name: f.name.value, phone: needs ? f.phone.value : '', email: needs ? f.email.value : '', consent: true, text: own.hidden ? '' : f.text.value});
            lock(false); ear.stop(); clean(); after(sent.talk || {contacts: where}, false); act('glad', 6000);
            document.dispatchEvent(new CustomEvent('sx-talk-sent'));
        } catch (e) {
            lock(false);
            if (e.code === 'login') { person = null; by('login'); tell(words.send_over); return; }
            if (e.code === 'gone') { lost(own.hidden ? mine() : f.text.value); return; }
            trouble(e);
        }
    });
    function clean() { person = null; keep(SEND, null); keep(DRAFT, null); keep(FLIGHT, null); keep(OPEN, null); keep(LIVE, null, localStorage); forget(); send.reset(); text.value = ''; if (agree) agree.checked = false; }

    // ---------- after the request: where the answer goes ----------
    // The link of a bot is the key to the deal: it is kept here, a link of the page has it only while it is being opened, and no counter of clicks sees it.
    var chats = one('chats'), bots = one('bots'), mail = one('mail'), watch = 0, shownAt = 0, known = null;
    function named(word, chat) { return words[word].replace('{chat}', chat.title); }
    function after(place, again) {
        shownAt = Date.now(); known = null;
        screen('thanks'); mail.reset(); settled(place, again);
        thanks.scrollTop = 0; thanks.focus({preventScroll: true});
    }
    function settled(place, again) {
        var list = place.chats || [], on = list.filter(function (c) { return c.on; }), was = known, mark = JSON.stringify([list.map(function (c) { return [c.channel, c.on]; }), place.contacts, place.mail]);
        clearTimeout(watch);
        // Asked from time to time, drawn anew only when something has changed: a press in the middle of it must not fall through.
        if (!was || was.mark !== mark) {
            chats.hidden = !list.length;
            one('chats-title').textContent = on.length ? named('after_on', {title: on.map(function (c) { return c.title; }).join(' и ')}) : words.after_title;
            bots.replaceChildren.apply(bots, list.map(function (c) { return bot(c, on.length > 0); }));
            chats.classList.toggle('is-on', on.length > 0); chats.classList.toggle('is-drawn', list.some(function (c) { return !c.on && c.qr && c.qr.length; }));
            mail.hidden = !place.mail; mail.querySelector('label').textContent = list.length ? words.after_mail : words.after_mail_only;
            answerLine.hidden = !(place.contacts || []).length; answerLine.textContent = 'Ответим: ' + (place.contacts || []).join(', ') + '.';
            one('another').hidden = !place.chats;
            if (was && on.length > was.on) status.textContent = one('chats-title').textContent;
            known = {mark: mark, on: on.length};
            document.dispatchEvent(new CustomEvent('sx-talk-thanks', {detail: {open: true, again: !!again, fresh: !was, chats: list.map(function (c) { return c.title; }), on: on.map(function (c) { return c.title; })}}));
        }
        if (on.length < list.length) watch = setTimeout(lookBots, Date.now() - shownAt < 300000 ? 4000 : 20000);
    }
    /** Has the bot been opened: on another device too, so it is asked while the screen is seen — half an hour at the most, and at once when he comes back to the page. */
    async function lookBots(now) {
        clearTimeout(watch);
        if (!box.open || box.dataset.screen !== 'thanks' || !known || (!now && Date.now() - shownAt > 1800000)) return;
        if (document.hidden) { watch = setTimeout(lookBots, 4000); return; }
        var was = known, answer = null;
        try { answer = await call('state', {}, 6000); } catch (e) { /* the next time */ }
        if (known !== was || box.dataset.screen !== 'thanks') return;
        if (answer && answer.talk && answer.talk.state === 'sent') settled(answer.talk, true); else watch = setTimeout(lookBots, 20000);
    }
    window.addEventListener('focus', function () { lookBots(true); });
    function bot(chat, calmly) {
        var item = el('li', 'sx-talk-window__bot' + (chat.on ? ' is-on' : '')), title;
        item.dataset.channel = chat.channel;
        if (chat.on) { item.append(el('strong', '', named('after_linked', chat))); return item; }
        if (chat.qr && chat.qr.length) item.append(code(chat.qr));
        title = el('a', (calmly ? 'sx-talk-window__link' : 'sx-talk-window__main') + ' ym-disable-tracklink', named('after_open', chat));
        // Without the key: this is what the page shows, and what it has when nobody presses.
        var bare = chat.url.split(/[?#]/)[0], put = function () { title.href = chat.url; setTimeout(function () { title.href = bare; }, 0); };
        title.href = bare; title.target = '_blank'; title.rel = 'noopener noreferrer';
        title.addEventListener('click', function () { put(); wait.hidden = false; setTimeout(function () { lookBots(true); }, 2500); });
        title.addEventListener('auxclick', put);
        var wait = el('small', '', words.after_wait); wait.hidden = true;
        item.append(title, wait);
        return item;
    }
    /** For the camera of a phone; drawn on a canvas: recorders of the page do not keep it. */
    function code(rows) {
        var paper = document.createElement('canvas'), pen = paper.getContext('2d'), size = rows.length, dot = 8, edge = 3;
        paper.className = 'sx-talk-window__qr'; paper.setAttribute('aria-hidden', 'true');
        paper.width = paper.height = (size + edge * 2) * dot;
        pen.fillStyle = '#fff'; pen.fillRect(0, 0, paper.width, paper.height); pen.fillStyle = '#10161d';
        rows.forEach(function (row, y) { for (var x = 0; x < row.length; x++) if (row[x] === '1') pen.fillRect((x + edge) * dot, (y + edge) * dot, dot, dot); });
        return paper;
    }
    mail.addEventListener('submit', async function (event) {
        event.preventDefault();
        var field = mail.elements.email;
        if (busy) return;
        field.removeAttribute('aria-invalid');
        if (!field.value.trim() || !field.checkValidity()) { tell('Проверьте адрес почты.'); field.setAttribute('aria-invalid', 'true'); field.focus(); return; }
        lock(true); tell('');
        try {
            var answer = await call('mail', {email: field.value.trim()});
            lock(false); settled(answer.talk, true); status.textContent = words.after_saved; answerLine.tabIndex = -1; answerLine.focus();
        } catch (e) { lock(false); tell(e.text); }
    });
    // One more site: the brief that has been sent stays where it is, only this browser forgets it.
    one('another').addEventListener('click', async function () {
        if (busy) return;
        lock(true); tell('');
        try { await call('drop'); } catch (e) { if (e.code !== 'gone') { lock(false); tell(e.text); return; } }
        var answer = null;
        try { answer = await call('state', {}, 6000); } catch (e) { /* then there is the form */ }
        lock(false); clearTimeout(watch); known = null;
        if (!answer || !answer.on) { away('', null); return; }
        document.dispatchEvent(new CustomEvent('sx-talk-thanks', {detail: {open: false}}));
        person = answer.person || null; takes = answer.files || null;
        forget(); drawFiles(); screen('begin'); act('idle');
        if (chat.touch()) document.getElementById('sx-talk-title').focus(); else text.focus();
    });

    one('drop').addEventListener('click', async function () {
        if (busy || !confirm('Удалить разговор? Вернуть его будет нельзя.')) return;
        lock(true);
        try { await call('drop'); lock(false); clean(); box.close(); } catch (e) { lock(false); trouble(e); }
    });
    box.addEventListener('click', function (event) { if (event.target.closest('[data-close]')) box.close(); });
    // «Назад» of the browser closes the window, not the site: the window is a step of the history of its own.
    box.addEventListener('close', function () {
        ear.stop(); keep(OPEN, null); act('hidden'); clearTimeout(watch);
        if (box.dataset.screen === 'thanks') document.dispatchEvent(new CustomEvent('sx-talk-thanks', {detail: {open: false}}));
        if (history.state && history.state.sxTalk) history.back();
        // Closed before the answer: whether there is a talk to go on with is not known anew.
        if (box.dataset.screen !== 'opening') live(!!talk);
    });
    window.addEventListener('popstate', function (event) { if (box.open && !(event.state && event.state.sxTalk)) box.close(); });
    // The keyboard of a phone lies over the page: the window is as high as what is left to see.
    if (window.visualViewport) ['resize', 'scroll'].forEach(function (name) {
        visualViewport.addEventListener(name, function () {
            if (!box.open || visualViewport.scale > 1.01) return;
            box.style.setProperty('--sx-talk-height', visualViewport.height + 'px'); box.style.setProperty('--sx-talk-top', visualViewport.offsetTop + 'px');
            // Little is left above the keyboard: he does not stand there large.
            box.classList.toggle('is-low', visualViewport.height < 560);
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
        if (doing !== 'think') act('idle');
        (box.dataset.screen === 'thanks' ? thanks : box.dataset.screen === 'opening' ? opening : box.dataset.screen === 'begin' ? document.getElementById('sx-talk-title') : scroll).focus({preventScroll: true});
    }
    /** Back from the sign-in: signed in — the brief he has asked to send is sent, once; not — all is on its place and there are both ways. */
    function back() {
        var was = intent(), how = returned;
        keep(SEND, null); returned = '';
        if (!was) return;
        openSend(null);
        send.elements.name.value = was.name;
        if (was.own) { own.hidden = false; send.elements.text.value = was.words; }
        if (how && how !== 'in') { tell(words.send_stopped); return; }
        if (!person) { if (was.auto) tell(words.send_stopped); return; }
        if (was.auto && person.contacts.length) { send.elements.consent.checked = true; send.requestSubmit(); }
    }
    /**
     * Opens the talk that goes on or the beginning of a new one; false — there is no talk now.
     * how.now — the window is seen at once and waits for the CRM itself; no talk — it closes again before `false`. Closed by the person meanwhile — `true`: he does not want the form.
     */
    async function open(value, from, how) {
        // The page has shown the line beside its own field: the press there is the message.
        var goes = !!(how && how.send && bySending && value && value.trim());
        if (busy || box.open) return true;
        var answer;
        // Back from the sign-in he waits for his brief to go: longer, and never in silence.
        var asks = intent();
        var now = !!(how && how.now) && !asks, left = null;
        if (now) {
            tell(''); screen('opening'); show(from); act('think'); status.textContent = 'Открываем разговор';
            left = new Promise(function (done) { box.addEventListener('close', function () { done(null); }, {once: true}); });
        }
        function no() { status.textContent = ''; if (now && box.open) box.close(); return false; }
        try { answer = await (now ? Promise.race([call('state', {}, 6000), left]) : call('state', {}, asks ? 30000 : 6000)); } catch (e) {
            if (!asks) return no();
            keep(SEND, null); away(asks.words, 'other');
            return true;
        }
        if (!answer) { status.textContent = ''; return true; }
        if (now) { status.textContent = ''; act('idle'); }
        tell('');
        person = answer.person || null; takes = answer.files || null;
        if (answer.talk && answer.talk.state === 'talk' && answer.talk.messages.length) {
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
        // Sent less than a day ago: the same screen, not a new talk. With words of his own he begins a new one.
        if (answer.talk && answer.talk.state === 'sent' && answer.talk.chats && !(value && value.trim())) {
            keep(SEND, null); screen('thanks'); show(from); after(answer.talk, true);
            return true;
        }
        // The key of the brief that has been sent goes away first, or his words would come to it.
        if (answer.talk && answer.talk.state === 'sent') { try { await call('drop'); } catch (e) { /* the CRM has forgotten it by itself */ } }
        var was = intent();
        keep(SEND, null);
        if (was && was.words) { lost(was.words); return true; }
        keep(LIVE, null, localStorage);
        if (!answer.on) return no();
        forget();
        // Only files are there so far: the consent has been given with the first of them.
        if (answer.talk && answer.talk.state === 'talk') { talk = answer.talk; if (agree) agree.checked = true; }
        drawFiles();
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
