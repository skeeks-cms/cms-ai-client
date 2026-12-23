// Shows a document or a table beside the conversation, in the browser itself: the file goes nowhere. Only text is taken out of it, never markup,
// so nothing written by people can run here. It is a look, not a copy: pictures, columns and formulas are in the file itself.
window.sxAiView=(()=>{
const MAX_XML=30*1048576,ROWS=400,COLS=40,BLOCKS=3000;
const make=(tag,props={},...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids.filter(k=>k!==null && k!==undefined && k!==false));return n;};
/** Entries of a ZIP by its central directory; a part is unpacked only when asked for, up to the limit. */
function zip(buffer){
 const d=new DataView(buffer),bytes=new Uint8Array(buffer);let end=buffer.byteLength-22;
 while(end>=0 && end>buffer.byteLength-65600 && d.getUint32(end,true)!==0x06054b50)end--;
 if(end<0 || d.getUint32(end,true)!==0x06054b50)throw Error("not a zip");
 const entries=new Map();let at=d.getUint32(end+16,true);
 for(let i=0,n=d.getUint16(end+10,true);i<n && d.getUint32(at,true)===0x02014b50;i++){
  const name=d.getUint16(at+28,true),extra=d.getUint16(at+30,true),comment=d.getUint16(at+32,true);
  entries.set(new TextDecoder().decode(bytes.subarray(at+46,at+46+name)),{method:d.getUint16(at+10,true),size:d.getUint32(at+20,true),local:d.getUint32(at+42,true)});
  at+=46+name+extra+comment;
 }
 return {has:name=>entries.has(name),async xml(name){
  const e=entries.get(name);if(!e)return null;
  const from=e.local+30+d.getUint16(e.local+26,true)+d.getUint16(e.local+28,true),packed=bytes.subarray(from,from+e.size);
  let text="";
  if(e.method===0)text=new TextDecoder().decode(packed.subarray(0,MAX_XML));
  else{
   const reader=new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader(),decoder=new TextDecoder();let total=0;
   for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MAX_XML){reader.cancel();throw Error("too large");}text+=decoder.decode(value,{stream:true});}
  }
  const doc=new DOMParser().parseFromString(text,"application/xml");
  if(doc.querySelector("parsererror"))throw Error("broken");
  return doc;
 }};
}
const all=(node,name)=>[...node.getElementsByTagNameNS("*",name)];
const kids=(node,name)=>[...node.children].filter(c=>c.localName===name);
const attr=(node,name)=>node?[...node.attributes].find(a=>a.localName===name)?.value:undefined;
function runText(run){
 let text="";
 for(const c of run.children)text+=c.localName==="t"?c.textContent:c.localName==="tab"?"\t":c.localName==="br" || c.localName==="cr"?"\n":"";
 return text;
}
function paragraph(p){
 const about=kids(p,"pPr")[0],style=about?attr(kids(about,"pStyle")[0],"val")||"":"",level=/^(?:heading|заголовок)?\s*([1-6])$/i.exec(style)?.[1] || (/^title$/i.test(style)?"1":"");
 const list=about && kids(about,"numPr").length>0;
 const node=make(level?"h"+Math.min(6,Number(level)+1):"p",{className:list?"is-item":""});
 for(const run of all(p,"r")){
  const text=runText(run);if(!text)continue;
  const look=kids(run,"rPr")[0],on=name=>{const mark=look && kids(look,name)[0];return mark && !["0","false","none"].includes(attr(mark,"val"));};
  let piece=document.createTextNode(text);
  if(on("i"))piece=make("em",{},piece);
  if(on("b") && !level)piece=make("strong",{},piece);
  node.append(piece);
 }
 return node.textContent.trim()?node:null;
}
async function word(buffer){
 const doc=await zip(buffer).xml("word/document.xml"),body=doc && all(doc,"body")[0];if(!body)return null;
 const page=make("article",{className:"sx-ai-doc"});let shown=0;
 const blocks=(from,to)=>{for(const c of from.children){
  if(shown>=BLOCKS)return;
  if(c.localName==="p"){const p=paragraph(c);if(p){to.append(p);shown++;}}
  else if(c.localName==="tbl"){to.append(make("div",{className:"sx-ai-table"},make("table",{},...kids(c,"tr").slice(0,ROWS).map(tr=>make("tr",{},...kids(tr,"tc").slice(0,COLS).map(tc=>{const td=make("td");blocks(tc,td);return td;}))))));shown++;}
  else if(c.localName==="sdt")kids(c,"sdtContent").forEach(s=>blocks(s,to));
 }};
 blocks(body,page);
 if(!page.children.length)page.append(make("p",{textContent:"В документе нет текста."}));
 return make("div",{},page,make("p",{className:"sx-ai-note",textContent:shown>=BLOCKS?"Показано начало документа. Целиком он в самом файле.":"Здесь только текст и таблицы. Картинки и точный вид страниц — в самом файле."}));
}
const column=ref=>{let n=0;for(const c of ref.replace(/\d+$/,""))n=n*26+c.charCodeAt(0)-64;return n-1;};
const grid=(rows,cut)=>make("div",{className:"sx-ai-table"},make("table",{},...rows.map((r,i)=>make("tr",{},...r.map(v=>make(i?"td":"th",{textContent:v}))))),cut && make("p",{className:"sx-ai-note",textContent:"Показаны первые строки и столбцы. Вся таблица — в самом файле."}));
/** Dates are kept as numbers of days: the style of the cell says so. */
function dates(styles){
 if(!styles)return ()=>false;
 const own=new Map(all(styles,"numFmt").map(f=>[attr(f,"numFmtId"),attr(f,"formatCode")||""])),xfs=all(styles,"cellXfs")[0];
 const kinds=xfs?kids(xfs,"xf").map(x=>{const id=attr(x,"numFmtId");return (id>=14 && id<=22) || /[dmyдмг]/i.test((own.get(id)||"").replace(/"[^"]*"|\[[^\]]*\]/g,""));}):[];
 return s=>!!kinds[Number(s||0)];
}
async function sheet(buffer){
 const z=zip(buffer),[book,strings,styles,rels]=await Promise.all(["xl/workbook.xml","xl/sharedStrings.xml","xl/styles.xml","xl/_rels/workbook.xml.rels"].map(n=>z.xml(n)));if(!book)return null;
 const words=strings?all(strings,"si").map(si=>all(si,"t").map(t=>t.textContent).join("")):[],isDate=dates(styles);
 const files=new Map(rels?all(rels,"Relationship").map(r=>[attr(r,"Id"),attr(r,"Target")]):[]);
 const names=all(book,"sheet").slice(0,20).map(s=>({name:attr(s,"name"),file:files.get(attr(s,"id"))||""}));
 const value=c=>{
  const v=kids(c,"v")[0]?.textContent??"",t=attr(c,"t");
  if(t==="s")return words[Number(v)]??"";if(t==="inlineStr")return all(c,"t").map(x=>x.textContent).join("");if(t==="b")return v==="1"?"да":"нет";
  if(v==="" || t==="str" || t==="e" || isNaN(v))return v;
  if(isDate(attr(c,"s"))){const day=new Date(Math.round((Number(v)-25569)*864e5));if(!isNaN(day))return Number(v)<1?day.toISOString().slice(11,16):day.toLocaleDateString("ru-RU",{timeZone:"UTC"})+(Number(v)%1?" "+day.toISOString().slice(11,16):"");}
  return Number(v).toLocaleString("ru-RU",{maximumFractionDigits:6});
 };
 const place=make("div"),draw=async at=>{
  const file=names[at].file,doc=await z.xml(file.startsWith("/")?file.slice(1):"xl/"+file);
  const source=doc?all(doc,"row"):[],rows=[];let wide=0,cut=source.length>ROWS;
  for(const r of source.slice(0,ROWS)){const cells=[];kids(r,"c").forEach((c,i)=>{const n=attr(c,"r")?column(attr(c,"r")):i;if(n<COLS)cells[n]=value(c);else cut=true;});rows.push(cells);wide=Math.max(wide,cells.length);}
  place.replaceChildren(rows.length?grid(rows.map(r=>Array.from({length:wide},(_,i)=>r[i]??"")),cut):make("p",{textContent:"Лист пуст."}));
 };
 const pick=names.length>1 && make("select",{className:"form-control",ariaLabel:"Лист",onchange:e=>draw(e.target.selectedIndex)},...names.map(n=>new Option(n.name)));
 await draw(0);
 return make("div",{},pick && make("p",{},pick),place);
}
function csv(buffer){
 let text;try{text=new TextDecoder("utf-8",{fatal:true}).decode(buffer);}catch{text=new TextDecoder("windows-1251").decode(buffer);}
 const head=text.slice(0,text.indexOf("\n")+1||undefined),by=[";","\t",","].map(c=>[head.split(c).length,c]).sort((a,b)=>b[0]-a[0])[0][1];
 const rows=[[]];let cell="",quoted=false,i=0;
 for(;i<text.length && rows.length<=ROWS;i++){
  const c=text[i];
  if(quoted){if(c==='"' && text[i+1]==='"'){cell+='"';i++;}else if(c==='"')quoted=false;else cell+=c;}
  else if(c==='"')quoted=true;else if(c===by){rows.at(-1).push(cell);cell="";}
  else if(c==="\n"){rows.at(-1).push(cell.replace(/\r$/,""));cell="";rows.push([]);}else cell+=c;
 }
 if(cell || rows.at(-1).length)rows.at(-1).push(cell);
 const cut=i<text.length;return grid(rows.filter(r=>r.length).slice(0,ROWS).map(r=>r.slice(0,COLS)),cut);
}
/** A node with the file, or null when it is shown in no way. */
return async(name,buffer)=>{
 const kind=name.split(".").pop().toLowerCase();
 try{return kind==="docx"?await word(buffer):kind==="xlsx"?await sheet(buffer):kind==="csv"?csv(buffer):null;}
 catch{return make("p",{className:"sx-ai-note",textContent:"Файл не получилось показать здесь. Скачайте его, чтобы открыть."});}
};
})();
