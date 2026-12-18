import {wallet,units,decimals,payouts,importedTransfers,reconcile,exportRows} from "./core.mjs";
import {scan} from "./base.mjs";
const $=id=>document.getElementById(id);
let rows=[], filter="all", source="", job=null;
const names={all:"All payouts",matched:"Matched",review:"Needs review",not_found:"Not found"};

const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
const short=a=>a.slice(0,8)+"…"+a.slice(-5);
function syncMode(){
  const live=$("match-form").elements.mode.value==="live";
  $("live-fields").hidden=!live;$("csv-fields").hidden=live;
  $("from").required=live;$("through").required=live;$("transfers").required=!live;
}
$("match-form").elements.mode.forEach(r=>r.addEventListener("change",syncMode));
syncMode();
const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
for(const id of ["from","through"]){$(id).max=yesterday;$(id).value=yesterday;}
function focusReport(){
  $("report").focus({preventScroll:true});
  $("report").scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
}
function draw(all,origin,label){
  rows=all;source=origin;filter="all";$("source-label").textContent=label;
  $("stats").replaceChildren(...Object.entries(names).map(([k,n])=>{
    const box=el("div","","stat "+k);box.append(el("span",n),el("strong",String(k==="all"?all.length:all.filter(x=>x.status===k).length)));return box;
  }));
  $("filters").replaceChildren(...Object.entries(names).map(([k,n])=>{
    const b=el("button",n,"filter");b.type="button";b.dataset.filter=k;b.addEventListener("click",()=>{filter=k;drawTable();});return b;
  }));
  $("report").hidden=false;drawTable();focusReport();
}
function evidence(row){
  if(row.status==="not_found")return el("span","No match in evidence","muted");
  if(row.status==="review"){
    const detail=el("details","","candidate");
    detail.append(el("summary",row.collision?"Duplicate expected rows":row.candidates.length+" possible transfers"));
    detail.append(el("p",row.collision?"More than one payout asks for the same wallet and amount. No row was automatically matched.":"Multiple transfers meet the same address and amount."));
    if(source!=="sample"){
      const list=el("ul");
      for(const t of row.candidates.slice(0,10)){const li=el("li");li.append(txLink(t));list.append(li);}
      if(row.candidates.length>10)list.append(el("li","+"+(row.candidates.length-10)+" additional transfers"));
      detail.append(list);
    }
    return detail;
  }
  return source==="sample"?el("span","Sample transfer","muted"):txLink(row.transfer);
}
function txLink(t){
  const link=el("a",short(t.hash),"tx");link.href="https://basescan.org/tx/"+t.hash;
  link.target="_blank";link.rel="noopener noreferrer";link.title=t.hash+" · log "+t.index;
  link.setAttribute("aria-label","Open BaseScan transaction "+t.hash+", log "+t.index+" (new tab)");return link;
}
function drawTable(){
  document.querySelectorAll("#filters button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.filter===filter)));
  const subset=filter==="all"?rows:rows.filter(r=>r.status===filter);
  $("shown").textContent=subset.length+" payouts shown.";
  const body=$("records");body.replaceChildren();
  for(const r of subset){
    const tr=el("tr");
    const th=el("th",r.reference,"ref");th.scope="row";tr.append(th);
    const recipient=el("td",short(r.recipient),"mono");recipient.title=r.recipient;recipient.dataset.label="Recipient";tr.append(recipient);
    const amount=el("td",decimals(r.amount),"amount");amount.dataset.label="USDC";tr.append(amount);
    const status=el("td");status.dataset.label="Result";status.append(el("span",names[r.status],"pill "+r.status));tr.append(status);
    const ev=el("td");ev.dataset.label="Evidence";ev.append(evidence(r));tr.append(ev);
    body.append(tr);
  }
  if(!subset.length){const tr=el("tr");const td=el("td","No payouts in this category.","empty");td.colSpan=5;tr.append(td);body.append(tr);}
}
function busy(on){
  $("match-form").setAttribute("aria-busy",String(on));
  for(const id of ["run","demo","demo-top","planned","wallet","transfers","from","through"])$(id).disabled=on;
  $("match-form").elements.mode.forEach(r=>{r.disabled=on;});
  $("cancel").hidden=!on;
  if(!on)$("progress").hidden=true;
}
function update(message){$("progress").hidden=false;$("progress").textContent=message;}
$("cancel").addEventListener("click",()=>job?.abort());
async function readFile(input,limit){
  const f=input.files[0];
  if(!f)throw Error("Choose a CSV file.");
  if(f.size>limit)throw Error("CSV file is too large. Use a smaller export.");
  return f.text();
}
$("match-form").addEventListener("submit",async e=>{
  e.preventDefault();if(job)return;
  const controller=new AbortController();job=controller;
  const mode=e.target.elements.mode.value;
  const from=$("from").value, to=$("through").value;
  $("error").hidden=true;$("report").hidden=true;rows=[];busy(true);
  try{
    const sender=wallet($("wallet").value.trim());
    const expected=payouts(await readFile($("planned"),350000));
    const result=mode==="csv"?importedTransfers(await readFile($("transfers"),2500000),sender)
      :await scan(sender,from,to,AbortSignal.any([controller.signal,AbortSignal.timeout(150000)]),message=>{if(!controller.signal.aborted)update(message);});
    if(controller.signal.aborted)throw controller.signal.reason;
    draw(reconcile(expected,result),mode,mode==="csv"?"Imported CSV · Not independently verified on-chain":"Finalized Base logs · "+from+" through "+to+" UTC");
  }catch(err){
    if(!controller.signal.aborted)controller.abort();
    $("error").textContent=err?.name==="AbortError"?"Run canceled. Your files are still selected.":err?.name==="TimeoutError"?"The scan timed out. Try a shorter range or import a transfer CSV.":String(err?.message||"The run could not be completed.");
    $("error").hidden=false;
    $("error").scrollIntoView({block:"nearest"});
  }finally{job=null;busy(false);}
});
function sample(){
  $("error").hidden=true;
  const data=[["STUDIO-101",1,"1250"],["STUDIO-102",2,"725.5"],["STUDIO-103",3,"1050"],["STUDIO-104",4,"275"],["STUDIO-105",5,"840"],["STUDIO-106",6,"425"],["STUDIO-107",6,"425"],["STUDIO-108",8,"190"],["STUDIO-109",9,"350"]];
  const expected=data.map(([reference,i,amount])=>({reference,recipient:"0x"+String(i).repeat(40),amount:units(amount)}));
  const actual=[0,1,2,3,4,5,7,7].map((i,j)=>({...expected[i],hash:"0x"+String(j+1).repeat(64),index:0}));
  draw(reconcile(expected,actual),"sample","Fictional sample · No wallet or blockchain request");
}
$("demo").addEventListener("click",sample);$("demo-top").addEventListener("click",sample);
$("export").addEventListener("click",()=>{
  const exportable=source==="sample"?rows.map(row=>({...row,transfer:null})):rows;
  const url=URL.createObjectURL(new Blob([exportRows(exportable)],{type:"text/csv;charset=utf-8"}));
  const a=el("a");a.href=url;a.download=source==="sample"?"payout-match-sample.csv":"payout-match-report.csv";
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
