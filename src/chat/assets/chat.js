// What every chat of SkeekS does alike: the field, the voice, the line of waiting. The CRM and the cabinet (window.js), the talk of a guest (talk.js) and any page
// with a field of its own take it from here; none of them has a copy. No styles and no words of one window: only window.sxAiChat.
(()=>{
if(window.sxAiChat)return;
const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition,ALLOWED="sx-ai-voice";
const make=(tag,props,...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n;};
const calm=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A touch screen without a mouse: Enter there is a new line, the button sends. */
const touch=()=>matchMedia("(hover:none) and (pointer:coarse)").matches;

/** The editor of Composer::editor() as a field: value, focus(), what a page listens to is the ordinary `input`. */
function field(editor){
 editor.addEventListener("input",()=>{if(!editor.innerText.trim())editor.replaceChildren();});
 return {
  node:editor,
  get value(){return editor.innerText;},
  set value(text){editor.textContent=text;},
  focus(){
   editor.focus();
   const s=getSelection();if(s && editor.contains(s.anchorNode)){s.selectAllChildren(editor);s.collapseToEnd();}
  },
 };
}
/** Enter sends, Shift+Enter breaks the line; `soft()` — Enter breaks it too. */
function enter(node,send,soft=()=>false){
 node.addEventListener("keydown",e=>{
  if(e.key!=="Enter" || e.shiftKey || e.isComposing || soft())return;
  e.preventDefault();e.stopPropagation();send();
 },true);
}
/**
 * Voice typing by the browser. It only puts words into the field and never sends them. A browser that cannot — the button stays hidden.
 *
 *   button; get(), set(text) — of the field; focus(); tell(words) — a trouble in words
 *   ask    a node: before the first time a hint is shown before it and waits for «Включить», the browser remembers; null — without a question
 *   on     (listening) — for a page that shows it by its own words
 * Returns {stop()}: call it when the message is sent — what is heard later does not come back into an empty field.
 */
function voice({button,get,set,focus=()=>{},tell=()=>{},ask=null,on=()=>{}}){
 if(!Recognition || !button)return {stop(){}};
 let ear=null,hint=null;
 const mark=state=>{button.setAttribute("aria-pressed",String(state));button.classList.toggle("is-on",state);on(state);};
 const allowed=()=>{try{return localStorage.getItem(ALLOWED)==="1";}catch{return false;}};
 const listen=()=>{
  const base=get().trim(),mine=new Recognition();
  mine.lang="ru-RU";mine.interimResults=true;mine.continuous=true;
  mine.onresult=e=>{
   if(ear!==mine)return;
   let text="";for(const r of e.results)text+=r[0].transcript;
   set((base?base+" ":"")+text.trim());
  };
  mine.onerror=e=>{
   if(ear!==mine || e.error==="no-speech" || e.error==="aborted")return;
   tell(e.error==="not-allowed" || e.error==="service-not-allowed"?"Нет доступа к микрофону. Разрешите его в настройках браузера или наберите текст.":"Голосовой ввод сейчас недоступен. Наберите текст.");
  };
  mine.onend=()=>{if(ear!==mine)return;ear=null;mark(false);focus();};
  ear=mine;tell("");mark(true);
  try{mine.start();}catch{ear=null;mark(false);}
 };
 const question=()=>{
  if(hint){hint.querySelector("button").focus();return;}
  const close=()=>{hint.remove();hint=null;};
  hint=make("div",{className:"sx-ai-voice-ask"},make("p",{textContent:"Голос распознаёт ваш браузер. В Chrome запись обрабатывает Google."}),
   make("button",{type:"button",textContent:"Включить",onclick(){try{localStorage.setItem(ALLOWED,"1");}catch{/* asked again next time */}close();button.focus();listen();}}),
   make("button",{type:"button",textContent:"Не нужно",onclick(){close();focus();}}));
  hint.setAttribute("role","group");hint.setAttribute("aria-label","Голосовой ввод");
  ask.before(hint);hint.querySelector("button").focus();
 };
 button.addEventListener("click",()=>{
  if(ear){ear.stop();return;}
  if(ask && !allowed())question();else listen();
 });
 button.setAttribute("aria-pressed","false");button.hidden=false;
 return {stop(){const was=ear;ear=null;if(was){mark(false);was.abort();}}};
}
/** A line of the assistant at work, for an <ol class="sx-ai-steps">. */
const step=(text,done)=>make("li",{className:done?"is-done":"is-running",textContent:text});
/**
 * The assistant is answering: a moving line at the end of `list` whose words change with time, [[seconds, words], …]. For the eyes only: a page says it to a
 * screen reader once by its own status. Returns {stop()}.
 */
function wait(list,phrases){
 const line=step(phrases[0][1]),box=make("ol",{className:"sx-ai-steps sx-ai-steps--live"},line);
 box.setAttribute("aria-hidden","true");list.append(box);
 const timers=phrases.slice(1).map(([seconds,words])=>setTimeout(()=>{line.textContent=words;},seconds*1000));
 return {stop(){timers.forEach(clearTimeout);box.remove();}};
}
/** The button of sending while an answer is being made: it turns, says so and does nothing. */
function busy(button,on,words="Помощник отвечает"){
 const path=button.querySelector("path"),was=button.dataset;
 if(on===button.classList.contains("is-busy"))return;
 if(on){was.path=path.getAttribute("d");was.label=button.getAttribute("aria-label");path.setAttribute("d","M12 4a8 8 0 1 0 8 8");button.setAttribute("aria-label",words);}
 else{path.setAttribute("d",was.path);button.setAttribute("aria-label",was.label);}
 button.classList.toggle("is-busy",on);button.setAttribute("aria-disabled",String(on));
}
window.sxAiChat={field,enter,voice,step,wait,busy,calm,touch};
})();
