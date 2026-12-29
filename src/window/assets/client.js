// The window of a client: how window.js reaches the CRM through this site (ClientController) and what only a client sees — profiles, the first
// sign-in, the closed door, the request for a tariff, a file beside the conversation. It stands on the page before window.js.
(()=>{
const panel=document.querySelector(".sx-ai-panel.is-client"),boot=document.getElementById("sx-ai-boot");
if(!panel || !boot || window.sxAiHost)return;
const cfg=JSON.parse(boot.textContent),el=id=>document.getElementById("sx-ai-"+id);
panel.open=true;// The window is a part of the page: it is always open.
let ui=null,person=null,profiles=[],profile=null,lost=false,started=false,terms=null,needsPhone=false,asking=null;
const store={get(k,s=localStorage){try{return s.getItem("sx-ai-"+k);}catch{return null;}},set(k,v,s=localStorage){try{v===null?s.removeItem("sx-ai-"+k):s.setItem("sx-ai-"+k,v);}catch{}}};
if(store.get("side")===null)store.set("side","0");// The side panel is closed until a person opens it.
const newKey=()=>crypto.randomUUID().replaceAll("-","");
const wait=ms=>new Promise(done=>setTimeout(done,ms));
const tag=(name,props={},...kids)=>{const n=document.createElement(name);for(const [k,v] of Object.entries(props))if(v!==undefined && v!==null){if(k in n)n[k]=v;else n.setAttribute(k,v);}n.append(...kids.filter(k=>k!==null && k!==undefined && k!==false));return n;};
const svg=d=>{const s=document.createElementNS("http://www.w3.org/2000/svg","svg"),p=document.createElementNS("http://www.w3.org/2000/svg","path");s.setAttribute("viewBox","0 0 24 24");s.setAttribute("class","sx-ai-icon");s.setAttribute("aria-hidden","true");p.setAttribute("d",d);s.append(p);return s;};
const plain=n=>n>=1e6?(n/1e6).toLocaleString("ru-RU",{maximumFractionDigits:1})+" млн":n>=1e3?(n/1e3).toLocaleString("ru-RU",{maximumFractionDigits:1})+" тыс.":String(n);
const units=n=>(n<0?"−":"")+plain(Math.abs(n))+" юнитов";

// ---------- requests ----------
const DOWN="Не удалось связаться с сервером. Проверьте интернет и повторите.";
const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json"}});
const address=(op,query={})=>{
 const url=new URL(cfg.api+op,location.origin);
 for(const [k,v] of Object.entries({profile,...query}))if(v!==null && v!==undefined && v!=="")url.searchParams.set(k,v);
 return url;
};
/** One request to this site; always an answer, words of a refusal included. */
async function send(op,query,body,{raw=false,to=null,again=false}={}){
 const headers={};let r;
 if(body!==undefined){headers["X-CSRF-Token"]=document.querySelector('meta[name="csrf-token"]')?.content||"";
  if(raw)headers["Content-Type"]="application/octet-stream";else if(!(body instanceof FormData)){headers["Content-Type"]="application/json";body=JSON.stringify(body);}}
 try{r=await fetch(to||address(op,query),body===undefined?{}:{method:"POST",headers,body});}catch{return reply(503,{error:DOWN,code:"network"});}
 if(!r.ok){
  const code=await r.clone().json().then(d=>d.code,()=>"");
  // Another tab has signed in just now, and this request has left with the former cookie: read once more. A change is not repeated: it may be another person there.
  if(code==="login" && !again && body===undefined){await wait(300);return send(op,query,body,{raw,to,again:true});}
  if(code==="login")signedOut();
  else if(code==="door_closed" && started)showDoor();
  else if(code==="terms_required" && started)loadProfiles().then(agree,()=>{});
  else if(!code)return reply(r.status,{error:"Сервис сейчас не отвечает. Повторите через минуту.",code:"unavailable"});
 }
 return r;
}
const json=async(...a)=>{const r=await send(...a),d=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(Error(d.error||"Не удалось выполнить действие."),{code:d.code,status:r.status});return d;};
const changed=(r,fn)=>r.ok?r.json().then(d=>reply(200,fn(d))):r;

// ---------- the operations of the window in words of the client's interface ----------
/** A chat: models of a client are his three names, not engines. */
function chatState(d){
 const models=(d.models||[]).filter(m=>m.available || m.note).map(m=>({id:m.code,title:m.title,...(m.available?{}:{off:m.note,why:m.reason})}));
 return {...d,project:d.project?project(d.project):null,engines:["skeeks"],engine:"skeeks",engineTitles:{},engineEfforts:{},models:{skeeks:models},effort:"",files:d.files||[],history:d.history||[]};
}
function project(p){
 const {site,canChooseSite,...rest}=p;
 return {links:[],linkKinds:[],members:[],...rest,target:"target" in p?p.target:site??null,targetKinds:canChooseSite?["site"]:[]};
}
const chatOf=({chat,project:p,...rest})=>({...rest,...(chat?{chatId:chat}:{}),...(p?{project:p}:{})});
const files=new Map();// Files chosen for a message: they stay in the browser until it is sent.
async function message(body){
 const {message:text,clientKey,chatId,project:into,model,approval,uploads=[]}=body,data={message:text,clientKey,chatId:chatId??undefined,project:into,model:model||undefined,approval};
 let form=data;
 if(uploads.length){form=new FormData();form.append("data",JSON.stringify(data));for(const id of uploads){const f=files.get(id);if(f)form.append("files[]",f,f.name);}}
 // The same key: a message that has been taken, but whose answer is lost, is not sent twice.
 let r;for(const pause of [0,2000,5000]){await wait(pause);r=await send("message",{},form);if(r.ok || ![502,503,504].includes(r.status))break;}
 if(!r.ok)return r;
 for(const id of uploads)files.delete(id);
 const d=await r.clone().json();
 if(d.profile && d.profile!==profile){setProfile(d.profile);loadProfiles();}
 return r;
}
const api={
 history:q=>send(q.chat?"chat":"new",q.chat?{chat:q.chat}:{project:q.project}).then(r=>changed(r,chatState)),
 events:q=>send("events",{chat:q.chat,after:q.after}),
 usage:q=>send("usage",{chat:q.chat}).then(r=>changed(r,d=>({unitsEnabled:true,...d}))),
 revertPlan:q=>send("revert-plan",{chat:q.chat,message:q.message}),
 settings:(q,body)=>body?send("project-settings-save",{},body):send("project-settings",{project:q.project}),
 message:(q,body)=>message(body),
 memorySave:(q,body)=>send("memory-save",{},body),memoryDismiss:(q,body)=>send("memory-dismiss",{},body),
 briefSave:(q,body)=>send("brief-save",{},body),briefBuild:(q,body)=>send("brief-build",{},body),
};
const fileOps={
 list:q=>send("files",{chat:q.chat,project:q.project}),read:q=>send("file",{path:q.path,chat:q.chat,project:q.project}),diff:q=>send("diff",{chat:q.chat,path:q.path}),
 trash:q=>send("trash",{project:q.project}),
 upload:(q,body,form)=>send("file-upload",{path:form.get("path"),chat:form.get("chat"),project:form.get("chat")?null:form.get("project"),expect:form.get("expect")},form.get("file"),{raw:true}),
 restore:(q,body)=>send("trash-restore",{},body),removeProject:(q,body)=>send("trash-files",{},body),
};
for(const op of ["delete","transfer","refresh","dismiss","save"])fileOps[op]=(q,body)=>send("file-"+op,{},chatOf(body));
const oneProject=r=>changed(r,d=>({...d,...(d.project?{project:project(d.project)}:{})}));
const projectOps={
 list:q=>send("projects",{state:q.state}).then(r=>changed(r,d=>({projects:d.projects.map(project)}))),get:q=>send("project",{project:q.id}).then(oneProject),
 chats:q=>send("project-chats",{project:q.id,offset:q.offset}),candidates:q=>send("project-people",{project:q.id,q:q.q}),sites:q=>send("project-sites",{q:q.q}),
 create:(q,b)=>send("project-create",{},b).then(oneProject),update:(q,{id,name,description})=>send("project-update",{},{project:id,name,description}).then(oneProject),
 delete:(q,b)=>send("project-delete",{},{project:b.id,confirm:b.confirm}).then(oneProject),
 addMember:(q,b)=>send("project-member-add",{},{project:b.id,user:b.user}),removeMember:(q,b)=>send("project-member-remove",{},{project:b.id,user:b.user}),
 target:(q,b)=>send("project-site",{},{project:b.id,site:b.record}).then(r=>changed(r,d=>({target:d.site}))),
};
for(const op of ["archive","unarchive","restore"])projectOps[op]=(q,b)=>send("project-"+op,{},{project:b.id}).then(oneProject);
/** The service of a profile may be taken away while the page is open: go on in another one. */
async function sameProfile(r){
 if(r.status!==404 || !started)return r;
 const former=profile;await loadProfiles().catch(()=>{});
 if(profile!==former){await ui.newChat();ui.say("Прежний профиль больше недоступен. Открыт профиль: "+mine().name+".");}
 return r;
}
const sidebar=(q,b)=>!b?(q.q?send("search",{q:q.q}):send("sidebar",{recent:q.recent})).then(sameProfile):"pin" in b?send("pin",{},{chatId:b.id,pinned:b.pin}):send("move",{},{chatId:b.id,project:b.project}).then(r=>changed(r,moved=>({moved})));
const none=()=>Promise.resolve(reply(404,{error:"Это здесь недоступно."}));

const hidden=()=>document.hidden;
const host={
 client:true,
 request(path,params={},{body,form}={}){
  if(path==="sidebar")return sidebar(params,body);
  const {op,...query}=params,own=path==="api"?api:path==="files"?fileOps:projectOps;
  if(Object.hasOwn(own,op))return own[op](query,body,form);
  // The rest of the operations of a chat have the same names and fields here.
  return path==="api" && body && ["confirm","reject","cancel","steer","approval","revert","rename","delete"].includes(op)?send(op,{},body):none();
 },
 href(path,{op,...q}){return path==="api"?address("attachment",{chat:q.chat,id:q.id}):address(op==="archive"?"archive":"file",{path:q.path,chat:q.chat,project:q.project});},
 async save(path,params){
  ui.fmStatus("Готовлю файл…");
  try{await download(host.href(path,params));ui.fmStatus("");}catch(e){ui.fmStatus(e.message,true);}
 },
 // The server says when to ask again; a hidden page asks rarely, failures double the pause up to a minute.
 pace:(hint,failed)=>Math.max(hidden()?30000:0,failed?Math.min(60000,2000*2**failed):hint||4000),
 listPace:()=>hidden()?30000:8000,
 view:(name,buffer)=>window.sxAiView(name,buffer),
 ready(it){ui=it;start();},
 rendered,limited,
};
window.sxAiHost=host;
async function fetchFile(url){
 let r;try{r=await fetch(url);}catch{throw Error(DOWN);}
 if(!r.ok){const d=await r.json().catch(()=>({}));if(d.code==="login")signedOut();throw Error(d.error||"Не удалось получить файл.");}
 return r;
}
async function download(url,name){
 const r=await fetchFile(url),blob=await r.blob(),told=/filename\*=utf-8''([^;]+)/i.exec(r.headers.get("Content-Disposition")||"")?.[1],plainName=/filename="?([^";]+)/i.exec(r.headers.get("Content-Disposition")||"")?.[1];
 const link=tag("a",{href:URL.createObjectURL(blob),download:name||(told?decodeURIComponent(told):plainName)||"file"});
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}

// ---------- the text being written ----------
const editor=panel.querySelector("[data-sx-rte-editor]"),keepText=()=>{const t=editor.innerText;store.set("text",t.trim()?t:null,sessionStorage);};
editor.addEventListener("input",()=>{if(!editor.innerText.trim())editor.replaceChildren();keepText();});
editor.addEventListener("focus",()=>panel.classList.remove("sx-ai-show-chats"));
const kept=store.get("text",sessionStorage);if(kept)editor.textContent=kept;

// ---------- attachments ----------
const picker=el("files"),chosen=panel.querySelector("[data-sx-attach-list]");
function attach(list){
 for(const file of list){
  if(chosen.children.length>=4){el("status").textContent="Можно приложить до четырёх файлов.";return;}
  if(file.size>25*1048576){el("status").textContent="Файл «"+file.name+"» больше 25 МБ.";continue;}
  const id=newKey();files.set(id,file);
  const row=tag("span",{className:"sx-ai-attached"},tag("span",{textContent:file.name,title:file.name}),tag("input",{type:"hidden",name:"uploads[]",value:id}));
  row.append(tag("button",{type:"button",title:"Убрать","aria-label":"Убрать файл «"+file.name+"»",onclick:()=>{files.delete(id);row.remove();editor.focus();}},svg("M6 6l12 12M18 6L6 18")));
  chosen.append(row);
 }
}
panel.querySelector("[data-sx-attach-open]").onclick=()=>picker.click();
picker.onchange=()=>{attach(picker.files);picker.value="";editor.focus();};
const zone=panel.querySelector("[data-sx-attach-zone]"),drags=e=>[...(e.dataTransfer?.types||[])].includes("Files");
zone.addEventListener("dragover",e=>{if(drags(e))e.preventDefault();});
zone.addEventListener("drop",e=>{if(!drags(e))return;e.preventDefault();attach(e.dataTransfer.files);});
document.addEventListener("dragover",e=>{if(drags(e))e.preventDefault();});document.addEventListener("drop",e=>{if(drags(e))e.preventDefault();});
editor.addEventListener("paste",e=>{
 const list=[...(e.clipboardData?.files||[])];if(!list.length)return;
 e.preventDefault();attach(list);
});

// ---------- a new chat, the balance, who pays ----------
const hello=tag("div",{className:"sx-ai-hello"},tag("h2",{textContent:"Что сделать?"})),ideas=tag("ul",{className:"sx-ai-ideas","aria-label":"Примеры"});
el("scroll").append(hello);panel.querySelector(".sx-ai-composer").after(ideas);
const payer=tag("p",{className:"sx-ai-payer"}),payerName=tag("span"),caution=tag("span",{textContent:"Помощник может ошибаться, проверяйте важное"});payer.append(payerName,caution);
panel.querySelector(".sx-ai-box-meta").after(payer);
const mine=()=>profiles.find(p=>p.key===profile)||null;
function drawIdeas(state){
 const list=state.project?.target?cfg.ideas.site:cfg.ideas.plain;
 ideas.replaceChildren(...list.map(text=>tag("li",{},tag("button",{type:"button",textContent:text,onclick(){editor.textContent=text;keepText();editor.focus();const r=document.createRange();r.selectNodeContents(editor);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);}}))));
}
function rendered(state,forPage){
 const blank=!state.chatId && !forPage;
 panel.classList.toggle("is-blank",blank);if(blank)drawIdeas(state);
 if(!forPage)store.set("at",state.chatId?JSON.stringify([profile,state.chatId]):null,sessionStorage);
 if(state.chatId)keepText();
 // «A request is going already» is no news in the chat it is going in.
 if(state.limitNotice && ["queued","running"].includes(state.run?.status))el("limit").hidden=true;
 const p=mine();
 if(p && state.units?.connected && typeof state.units.balance==="number" && p.balance!==state.units.balance){p.balance=state.units.balance;drawProfile();}
 if(result.open && result.chat!==state.chatId)closeResult();
}
function limited(u,text){
 const more=line=>line.append(" ",needsPhone && profile==="personal"?phoneButton("sx-ai-linkbtn"):tag("button",{type:"button",className:"sx-ai-linkbtn",textContent:"Выбрать тариф",onclick:tariff}));
 if(!u)return;
 if(text && u.refusal===text)more(el("limit"));else if(u.warning && !el("unitsWarn").hidden)more(el("unitsWarn"));
}

// The same refusal is not said twice: the line below the field stays, the status goes.
new MutationObserver(()=>{const status=el("status"),line=el("limit");if(status.textContent && !line.hidden && line.textContent.startsWith(status.textContent))status.textContent="";}).observe(el("status"),{childList:true});

// ---------- profiles ----------
const foot=tag("div",{className:"sx-ai-foot"}),who=tag("button",{type:"button",className:"sx-ai-who","aria-haspopup":"menu","aria-expanded":"false"});
foot.append(who);el("sidebar").append(foot);
const balanceText=p=>p.gift?units(p.gift.units)+" в подарок":p.active?"Остаток: "+units(p.balance):needsPhone && p.key==="personal"?"Нужен телефон":p.reason?"Приостановлен":"Остаток: "+units(p.balance);
const payerText=p=>p.kind==="personal"?"Платите вы, личный профиль":"Платит "+p.name;
function drawProfile(){
 const p=mine();if(!p)return;
 const letters=(p.kind==="personal"?person.name:p.name.replace(/^(ООО|ИП|АО|ПАО)\s+/,"").replace(/[«»"]/g,"")).split(/\s+/).slice(0,2).map(w=>w[0]||"").join("").toUpperCase()||"?";
 who.replaceChildren(tag("span",{className:"sx-ai-ava",textContent:letters,"aria-hidden":"true"}),tag("span",{className:"sx-ai-who-text"},tag("b",{textContent:p.name}),tag("small",{textContent:balanceText(p)})),svg("M7 14l5-5 5 5"));
 who.setAttribute("aria-label","Профиль: "+p.name+". "+balanceText(p));
 payerName.textContent=payerText(p);
}
function setProfile(key){profile=key;store.set("profile:"+person.id,key);}
async function loadProfiles(){
 const d=await json("profiles",{profile:null});person=d.person;profiles=d.profiles;terms=d.terms||null;needsPhone=!!d.needsPhone;
 // «personal» is the same profile before and after it has got its number.
 if(!mine() && profile!==null){const p=profile==="personal" && profiles.find(p=>p.kind==="personal");profile=null;if(p)setProfile(p.key);}
 if(profile===null)setProfile((profiles.find(p=>p.key===store.get("profile:"+person.id))||profiles.find(p=>p.default)||profiles[0]).key);
 drawProfile();
}
let menu=null;
function closeMenu(focus){if(!menu)return;menu.remove();menu=null;who.setAttribute("aria-expanded","false");if(focus)who.focus();}
who.onclick=()=>{
 if(menu)return closeMenu();
 loadProfiles().catch(()=>{});
 const item=(text,fn,note,on)=>tag("button",{type:"button",role:on===undefined?"menuitem":"menuitemradio","aria-checked":on===undefined?null:String(on),onclick(){closeMenu(true);fn();}},tag("span",{textContent:text}),note && tag("small",{textContent:note}));
 const p=mine();
 menu=tag("div",{className:"sx-ai-foot-menu",role:"menu"},
  profiles.length>1 && tag("p",{textContent:"Профиль: чей баланс и чьи чаты"}),...(profiles.length>1?profiles.map(q=>item(q.name,()=>switchTo(q),payerText(q)+" · "+balanceText(q),q.key===profile)):[]),profiles.length>1 && tag("hr"),
  item("Юниты и тариф",account,p.termEndText?"до "+p.termEndText:null),item("Кто видит переписку",seen),
  p.left>0 && item("Чаты ушедших сотрудников",left,p.left+" чел."),
  ...cfg.links.map(([url,text])=>tag("a",{href:url,role:"menuitem",textContent:text})),
  item(document.documentElement.dataset.theme==="dark"?"Светлая тема":"Тёмная тема",()=>document.dispatchEvent(new CustomEvent("sx-ai-theme"))),tag("hr"),item("Выйти",signOut));
 foot.append(menu);who.setAttribute("aria-expanded","true");(menu.querySelector("[aria-checked=true]")||menu.querySelector("[role^=menuitem]")).focus();
};
document.addEventListener("click",e=>{if(menu && !foot.contains(e.target))closeMenu();});
foot.addEventListener("keydown",e=>{
 if(!menu)return;
 if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeMenu(true);return;}
 const items=[...menu.querySelectorAll("[role^=menuitem]")],at=items.indexOf(document.activeElement),step={ArrowDown:1,ArrowUp:-1}[e.key];
 if(step && at>=0){e.preventDefault();items[(at+step+items.length)%items.length].focus();}
});
async function switchTo(p){
 if(p.key===profile)return;
 // A request under way belongs to the former profile.
 if(ui.busy()){ui.say("Подождите немного и повторите.");return;}
 closeResult();setProfile(p.key);drawProfile();
 await ui.newChat();ui.refreshUsage();ui.say("Профиль: "+p.name+". "+payerText(p)+".");
}
const text=(...parts)=>tag("p",{},...parts);
const SEE=()=>[text(tag("b",{textContent:"Сотрудники SkeekS могут видеть вашу переписку и файлы, "}),"чтобы помогать вам и улучшать сервис."),text("Коллеги ваших чатов не видят. Участники проекта видят его общие файлы и память."),text("Не отправляйте помощнику то, что не готовы показать сотрудникам SkeekS.")];
function notice(title,...content){const box=ui.dialog(title,...content,tag("div",{className:"sx-ai-actions"},ui.button("Понятно",()=>box.close(),true)));box.querySelector(".sx-button--primary").focus();return box;}
const seen=()=>notice("Кто видит переписку",...SEE());
/** Chats of people without access any more, for the one who answers for the service: whose and how many, never what is in them. */
async function left(){
 let people;
 try{people=(await json("left")).people;}catch(e){ui.say(e.message);return;}
 const box=ui.dialog("Чаты ушедших сотрудников"),body=box.querySelector(".sx-ai-dialog-body");
 const count=n=>n+" "+(n%10===1 && n%100!==11?"чат":n%10>=2 && n%10<=4 && (n%100<12||n%100>14)?"чата":"чатов");
 const list=note=>{
  body.replaceChildren(...[text("У этих людей больше нет доступа к услуге, но их чаты занимают место. Прочитать чужую переписку нельзя, можно только удалить."),note && text(note),
   ...people.map(p=>tag("div",{className:"sx-ai-left"},tag("span",{},tag("b",{textContent:p.name}),tag("small",{textContent:count(p.chats)})),ui.button("Удалить чаты…",()=>sure(p)))),
   !people.length && text("Таких чатов нет."),tag("div",{className:"sx-ai-actions"},ui.button("Закрыть",()=>box.close()))].filter(Boolean));
  body.querySelector("button").focus();
 };
 const sure=p=>{
  const status=tag("p",{className:"sx-ai-note",role:"status"}),go=ui.button("Удалить навсегда",async()=>{
   go.disabled=back.disabled=true;status.textContent="Удаляю…";
   try{
    const d=await json("left-delete",{},{person:p.person,chats:p.chats});
    people=(await json("left")).people;loadProfiles().catch(()=>{});ui.refreshUsage();list("Удалено: "+count(d.deleted)+".");
   }catch(e){status.textContent=e.message;back.disabled=false;if(e.status===404||e.status===409)people=(await json("left").catch(()=>({people}))).people;else go.disabled=false;}
  }),back=ui.button("Назад",()=>list());
  go.classList.add("sx-ai-fm-danger");
  body.replaceChildren(text(tag("b",{textContent:p.name+": "}),count(p.chats)+". Переписка, вложения и картинки удалятся, вернуть их будет нельзя. Файлы, перенесённые в проекты, останутся."),status,tag("div",{className:"sx-ai-actions"},go,back));back.focus();
 };
 list();
}
function account(){
 const p=mine();
 const box=ui.dialog("Юниты",...[text(tag("b",{textContent:p.name+": "}),p.gift?units(p.gift.units)+" начислим с первым сообщением, они действуют "+p.gift.days+" дней.":units(p.balance)+(p.termEndText?", действуют до "+p.termEndText+".":".")),
  !p.active && p.reason && text(p.reason),text("Юниты расходует только профиль, который выбран в чате. На что они ушли, видно справа от переписки: «Панель», раздел «Расход»."),
  tag("div",{className:"sx-ai-actions"},ui.button("Выбрать тариф",()=>{box.close();tariff();},true),ui.button("Закрыть",()=>box.close()))].filter(Boolean));
}
// ---------- before the first message: the documents, a telephone ----------
/** The page of the CRM where a telephone is confirmed: in a small window, on a phone — in the page itself; both come back to the chat. */
function confirmPhone(){keepText();const url="/ai/phone?person="+person.id;if(!window.sxAiLogin?.open(url))location.href=url;}
const phoneButton=(cls="sx-button sx-button--primary")=>tag("button",{type:"button",className:cls,textContent:"Подтвердить телефон",onclick:confirmPhone});
/** What the person agrees to, asked by the CRM (terms). Closed without an answer, it comes back with the next message; the text stays in the field. */
function agree(){
 if(!terms || asking)return Promise.resolve(!terms);
 return new Promise(done=>{
  const checks=terms.items.map(item=>({item,box:tag("input",{type:"checkbox"})}));let given=false;
  const form=ui.form(checks.map(({item,box})=>tag("label",{className:"sx-ai-agree"},box,tag("span",{},item.words+". ",tag("a",{href:item.url,target:"_blank",rel:"noopener",textContent:"Прочитать"})))),"Продолжить",async()=>{
   if(checks.some(({box})=>!box.checked))throw Error("Чтобы начать, отметьте оба пункта.");
   await json("terms",{profile:null},{version:terms.version,...Object.fromEntries(checks.map(({item})=>[item.document,true]))});given=true;terms=null;asking.close();
  },ui.button("Не сейчас",()=>asking.close()));
  asking=ui.dialog("Прежде чем начать",...(terms.about||[]).map(line=>text(line)),form);
  asking.addEventListener("close",()=>{asking=null;done(given);});
 });
}
function welcome(){
 const p=profiles.find(p=>p.gift);
 const box=ui.dialog("Добро пожаловать в SkeekS AI",...[p && tag("div",{className:"sx-ai-gift"},tag("b",{textContent:units(p.gift.units)+" в подарок"}),text("Начислим с первым сообщением в личном профиле, действуют "+p.gift.days+" дней. Подарок один на человека.")),
  ...profiles.filter(q=>q.kind==="personal" && !q.gift && !q.active && q.reason).map(q=>text(tag("b",{textContent:"Личный профиль. "}),q.reason)),needsPhone && tag("div",{className:"sx-ai-actions"},phoneButton()),
  tag("h3",{textContent:"Кто видит переписку"}),...SEE(),tag("div",{className:"sx-ai-actions"},ui.button("Понятно, начать",()=>box.close(),true))].filter(Boolean));
 box.querySelector(".sx-button--primary").focus();
 box.addEventListener("close",()=>{store.set("seen:"+person.id,"1");editor.focus();});
}

// ---------- requests of a person: a tariff, access ----------
function requestForm(kind,label,done,...others){
 const comment=tag("textarea",{className:"form-control",rows:3,maxLength:1000}),agree=tag("input",{type:"checkbox"}),key=newKey();
 const consent=tag("label",{className:"sx-ai-agree"},agree,tag("span",{},"Даю согласие на обработку персональных данных. ",tag("a",{href:cfg.consent,target:"_blank",rel:"noopener",textContent:"Текст согласия"})));
 return ui.form([tag("label",{className:"sx-ai-field"},tag("span",{textContent:"Что хотите поручить помощнику"}),comment,tag("span",{className:"sx-ai-note",textContent:"Необязательно. Имя и контакты возьмём из вашей учётной записи SkeekS."})),consent],label,async()=>{
  if(!agree.checked)throw Error("Отметьте согласие, без него заявку принять нельзя.");
  await json("request",kind==="tariff"?{}:{profile:null},{kind,key,comment:comment.value.trim()||undefined,consent:{accepted:true}});done();
 },...others);
}
function tariff(){
 const p=mine(),box=ui.dialog("Выбрать тариф",text("Юниты получит профиль: "+p.name+". Оплаты на сайте пока нет: оставьте заявку, и сотрудник SkeekS свяжется с вами и подберёт тариф."),
  requestForm("tariff","Отправить заявку",()=>{box.close();notice("Заявка принята",text("Профиль: "+p.name+". Сотрудник SkeekS свяжется с вами."));},ui.button("Отмена",()=>box.close())));
}

// ---------- instead of the window: the closed door, no connection ----------
const screen=tag("section",{className:"sx-ai-screen",hidden:true});panel.append(screen);
function show(title,...content){const head=tag("h1",{textContent:title,tabIndex:-1});screen.replaceChildren(tag("div",{},head,...content));screen.hidden=false;panel.classList.add("has-screen");head.focus();}
function hide(){screen.hidden=true;panel.classList.remove("has-screen");}
function showDoor(){
 started=false;const own=tag("div",{},requestForm("access","Оставить заявку",()=>own.replaceChildren(tag("p",{},tag("b",{textContent:"Заявка принята."})," Напишем, когда откроем доступ."))));
 show("Доступ скоро откроется",text("Вы вошли"+(person?.name?" как "+person.name:"")+". Пока помощник работает только у нас в студии. Оставьте заявку, и мы напишем, когда откроем доступ."),own,tag("p",{},ui.button("Выйти",signOut)));
}
function showDown(error){started=false;show("Помощник сейчас недоступен",text(error),tag("p",{},ui.button("Повторить",()=>start(),true),ui.button("Выйти",signOut)));}
/** The sign-in is over: the text stays in the field and comes back after it. */
function signedOut(){
 if(lost)return;lost=true;keepText();
 if(!ui)return;
 const go=ui.button("Войти снова",()=>{if(!window.sxAiLogin?.open())location.href=cfg.login;},true),box=ui.dialog("Войдите снова",text("Вход закончился или его закрыли в профиле SkeekS. Набранный текст останется в поле."),tag("div",{className:"sx-ai-actions"},go));
 box.addEventListener("close",()=>{lost=false;});go.focus();
}
async function signOut(){
 const d=await send("",{profile:null},{},{to:cfg.logout});
 let data={};try{data=await d.json();}catch{}
 if(!d.ok){ui.say(data.error||DOWN);if(!screen.hidden)screen.querySelector("p").textContent=data.error||DOWN;return;}
 for(const k of ["text","at"])store.set(k,null,sessionStorage);
 // The CRM did not answer: the session here is closed, the one there is not.
 location.href=cfg.home+(data.revoked===false?"?ai=partly":"");
}

// ---------- a file or a page beside the conversation ----------
const result={open:false,chat:null},pane=tag("section",{className:"sx-ai-result","aria-label":"Результат",hidden:true});panel.querySelector("main").append(pane);
let from=null;
function closeResult(){if(!result.open)return;result.open=false;pane.hidden=true;pane.replaceChildren();panel.classList.remove("has-result");from?.isConnected && from.focus({preventScroll:true});}
async function openResult(name,url,{page=false}={}){
 from=document.activeElement;result.open=true;result.chat=ui.chat();ui.showSide(false,false);
 const body=tag("div",{className:"sx-ai-result-body"},ui.note("Открываю…")),error=tag("p",{className:"sx-ai-form-error",role:"alert"}),act=(label,d,fn)=>tag("button",{type:"button",className:"sx-ai-iconbtn",title:label,"aria-label":label,onclick:fn},svg(d));
 const close=act("Закрыть","M6 6l12 12M18 6L6 18",closeResult);
 pane.replaceChildren(tag("header",{},tag("strong",{textContent:name,title:name}),page?tag("a",{className:"sx-ai-iconbtn",href:url,target:"_blank",rel:"noopener",title:"Открыть в новой вкладке","aria-label":"Открыть в новой вкладке"},svg("M14 4h6v6M20 4l-9 9M18 14v5H5V6h5")):act("Скачать","M12 3v12M7 10l5 5 5-5M5 21h14",()=>download(url,name).catch(e=>{error.textContent=e.message;})),close),error,body);
 pane.hidden=false;panel.classList.add("has-result");close.focus({preventScroll:true});
 // A site lives on an address of its own, so it may run there as usual; it reaches neither this page nor its address.
 if(page){body.replaceChildren(tag("iframe",{sandbox:"allow-scripts allow-same-origin allow-forms",referrerPolicy:"no-referrer",src:url,title:name}),tag("p",{className:"sx-ai-note",textContent:"Пусто? Сайт не разрешает показ внутри другой страницы: откройте его в новой вкладке."}));return;}
 try{
  const buffer=await (await fetchFile(url)).arrayBuffer(),kind=name.split(".").pop().toLowerCase(),image={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif"}[kind];
  if(!result.open || !body.isConnected)return;
  let shown;
  if(image){shown=tag("img",{alt:name,src:URL.createObjectURL(new Blob([buffer],{type:image}))});}
  // A page made here is markup of nobody known: a frame without scripts, links and an address.
  else if(/^html?$/.test(kind)){shown=tag("iframe",{title:name});shown.setAttribute("sandbox","");shown.srcdoc=new TextDecoder().decode(buffer);}
  else shown=await window.sxAiView(name,buffer)||(/^(md|txt|css|js|json|xml|svg|yml|yaml|php|py|sql)$/.test(kind)?tag("pre",{textContent:new TextDecoder().decode(buffer.slice(0,2097152))}):ui.note("Этот файл здесь не показывается, его можно скачать."));
  body.replaceChildren(shown);
 }catch(e){body.replaceChildren();error.textContent=e.message;}
}
panel.addEventListener("click",e=>{
 const link=e.target.closest("#sx-ai-messages a, #sx-ai-site a");
 if(!link || e.ctrlKey || e.metaKey || e.shiftKey || e.button)return;
 const url=new URL(link.href,location.href),site=ui.state()?.project?.target?.url;
 if(link.hasAttribute("download")){e.preventDefault();openResult(link.download,url);}
 else if(site && url.origin===new URL(site).origin && url.origin!==location.origin && url.protocol===location.protocol){e.preventDefault();openResult(link.textContent.trim()||url.hostname,url.href,{page:true});}
},true);
panel.addEventListener("keydown",e=>{if(e.key==="Escape" && result.open && pane.contains(document.activeElement)){e.preventDefault();e.stopPropagation();closeResult();}});

// ---------- the start ----------
// The one menu button of the page opens the list of chats.
document.addEventListener("sx-ai-list",()=>{
 const narrow=matchMedia("(max-width:700px)").matches,open=narrow?!panel.classList.contains("sx-ai-show-chats"):panel.classList.contains("is-list-off");
 if(narrow)ui.showChats(open);else panel.classList.toggle("is-list-off",!open);
 document.dispatchEvent(new CustomEvent("sx-ai-list-shown",{detail:open}));
 if(open)el("newChat").focus({preventScroll:true});
});
document.addEventListener("visibilitychange",()=>{if(!hidden() && started && !lost)ui.look();});
async function start(){
 hide();panel.classList.add("is-loading");
 try{
  profile=null;await loadProfiles();
  let at=null;try{at=JSON.parse(store.get("at",sessionStorage));}catch{}
  let opened=false;
  if(at && profiles.some(p=>p.key===at[0])){setProfile(at[0]);drawProfile();opened=await ui.open({chat:at[1]}).then(()=>true,()=>false);}
  if(!opened)await ui.newChat();
  // A refusal of the first screen stands in the status line: there is nothing to work with.
  if(!ui.state())throw Error(el("status").textContent||DOWN);
  started=true;
  if(terms){panel.classList.remove("is-loading");await agree();}
  if(!store.get("seen:"+person.id))welcome();else if(matchMedia("(hover:hover)").matches)editor.focus({preventScroll:true});
 }catch(e){
  if(e.code==="door_closed")showDoor();else if(e.code!=="login")showDown(e.message);
 }finally{panel.classList.remove("is-loading");}
}
})();
