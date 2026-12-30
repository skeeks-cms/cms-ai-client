// The sign-in in a small window: the page stays where it is. Links to /ai/login work by themselves — in the page — wherever a small window is of no
// use or is not let open: a phone, a blocked window, a click with Ctrl or the middle button.
// The window tells its result by a BroadcastChannel: only pages of this very site hear it, and only the page that has asked takes it as its own.
(()=>{
if(window.sxAiLogin)return;
const LOGIN="/ai/login",WIDTH=480,HEIGHT=680;
let win=null,word="",timer=0,channel=null,silent=false;
const tell=(state,text="")=>document.dispatchEvent(new CustomEvent("sx-ai-login",{detail:{state,text}}));
const fits=()=>"BroadcastChannel" in window && matchMedia("(min-width:700px) and (hover:hover) and (pointer:fine)").matches;
function forget(){clearInterval(timer);timer=0;win=null;word="";}
function heard({data}){
 if(!word || data?.window!==word || typeof data.how!=="string")return;
 channel.postMessage({heard:word});// The window closes only when somebody has heard it.
 forget();
 if(data.how==="closed")return;// Turned back from the telephone: nothing has changed on the page.
 if(data.how==="in" || data.how==="phone"){tell("in");location.href="/";}else tell("failed",typeof data.text==="string"?data.text:"");
}
/** False — there is no small window here, go by the link. Call it right in the click: later a browser takes it for an advertisement. address — another page of /ai/ that ends the same way (/ai/phone). */
function open(address=LOGIN){
 if(address===LOGIN && document.querySelector('[data-sx-modal-login]')){
  if(window.sxAiAccess && typeof HTMLDialogElement!=="undefined"){window.sxAiAccess(false);return true;}
  return false;
 }
 if(!fits())return false;
 if(win && !win.closed){win.focus();return true;}
 const key=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,"0")).join("");
 const left=Math.max(0,Math.round(screenX+(outerWidth-WIDTH)/2)),top=Math.max(0,Math.round(screenY+(outerHeight-HEIGHT)/2));
 const opened=window.open("","","popup,width="+WIDTH+",height="+HEIGHT+",left="+left+",top="+top);
 if(!opened || opened.closed)return false;
 // Pages of the sign-in get no hold of this one.
 try{opened.opener=null;}catch{}
 opened.location.replace(address+(address.includes("?")?"&":"?")+"window="+key);
 silent=address!==LOGIN;
 win=opened;word=key;
 if(!channel){channel=new BroadcastChannel("sx-ai-login");channel.onmessage=heard;}
 clearInterval(timer);
 timer=setInterval(()=>{
  if(!win.closed)return;
  // Closed by the person. The word is kept a moment longer: the result may be on its way, or a browser hides the window from us.
  clearInterval(timer);win=null;const gone=word;
  setTimeout(()=>{if(word===gone && !win && !silent)tell("closed","Окно входа закрыто. Чтобы войти, нажмите «Войти» ещё раз.");},400);
 },400);
 silent || tell("open");
 return true;
}
document.addEventListener("click",event=>{
 const link=event.target.closest?.("a[href]");
 if(!link || link.hasAttribute("data-login-direct") || link.getAttribute("href")!==LOGIN || event.defaultPrevented || event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
 if(open())event.preventDefault();
});
window.sxAiLogin={open};
})();
