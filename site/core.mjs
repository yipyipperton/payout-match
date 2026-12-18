const address = /^0x[0-9a-f]{40}$/i;
const hash = /^0x[0-9a-f]{64}$/i;
export function wallet(s) {
  if (!address.test(s)) throw Error("Use a complete 0x wallet address (42 characters).");
  return s.toLowerCase();
}
export function units(s) {
  if (!/^\d{1,18}(\.\d{1,6})?$/.test(s)) throw Error("Use a positive decimal amount with up to six places.");
  const [a,b=""]=s.split(".");
  const n=BigInt(a)*1000000n+BigInt(b.padEnd(6,"0"));
  if(n===0n) throw Error("Amount must be greater than zero.");
  return n;
}
export function decimals(n) {
  return String(n / 1000000n) + "." + String(n % 1000000n).padStart(6,"0").replace(/0+$/,"").padEnd(2,"0");
}
export function csv(s) {
  s=s.replace(/^\uFEFF/,"");
  const out=[]; let row=[], field="", state="start";
  const cell=()=>{row.push(field.trim());field="";state="start";};
  const line=()=>{cell();if(row.some(Boolean))out.push(row);row=[];};
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if(state==="quoted"){
      if(c==='"' && s[i+1]==='"'){field+='"';i++;}
      else if(c==='"')state="closed";
      else field+=c;
    }else if(c===",")cell();
    else if(c==="\n"||c==="\r"){if(c==="\r"&&s[i+1]==="\n")i++;line();}
    else if(state==="closed"){if(c!==" "&&c!=="\t")throw Error("Unexpected text after a quoted CSV value.");}
    else if(c==='"'){if(state!=="start")throw Error("Unexpected quote in CSV.");state="quoted";}
    else {field+=c;state="plain";}
  }
  if(state==="quoted")throw Error("A quoted CSV field is not closed.");
  if(field||row.length||state==="closed")line();
  return out;
}
function read(s, columns, max, map) {
  const [raw,...rows]=csv(s);
  const header=raw?.map(x=>x.toLowerCase());
  if(!header||new Set(header).size!==header.length||columns.some(c=>!header.includes(c)))throw Error("Required CSV columns: "+columns.join(", ")+". Use the template below.");
  if(rows.length>max)throw Error("Limit: "+max+" data rows per file.");
  return rows.map((r,i)=>{
    try{
      if(r.length!==header.length)throw Error("Column count does not match the header.");
      return map(Object.fromEntries(header.map((h,j)=>[h,r[j]])));
    }catch(e){throw Error("Data row "+(i+1)+": "+e.message);}
  });
}
export function payouts(s){
  const out=read(s,["reference","recipient","amount"],500,r=>{
    if(!r.reference||r.reference.length>120)throw Error("Reference must contain 1 to 120 characters.");
    return {reference:r.reference,recipient:wallet(r.recipient),amount:units(r.amount)};
  });
  if(!out.length)throw Error("The expected payouts file has no data rows.");
  return out;
}
export function importedTransfers(s,sender){
  return uniqueTransfers(read(s,["tx_hash","log_index","sender","recipient","amount"],10000,r=>{
    if(!hash.test(r.tx_hash)||!/^\d{1,10}$/.test(r.log_index))throw Error("Provide a full transaction hash and a numeric log index.");
    return {hash:r.tx_hash.toLowerCase(),index:Number(r.log_index),sender:wallet(r.sender),recipient:wallet(r.recipient),amount:units(r.amount)};
  }).filter(t=>t.sender===sender));
}
export function uniqueTransfers(items){
  const unique=new Map();
  for(const t of items){
    const id=t.hash+":"+t.index, p=unique.get(id);
    if(p&&(p.sender!==t.sender||p.recipient!==t.recipient||p.amount!==t.amount))throw Error("Conflicting records use the same transaction hash and log index.");
    unique.set(id,t);
  }
  return [...unique.values()];
}
export function reconcile(expected, actual){
  const index=(arr,key)=>{const map=new Map();for(const a of arr){const k=key(a);if(!map.has(k))map.set(k,[]);map.get(k).push(a);}return map;};
  const key=r=>r.recipient+":"+r.amount;
  const wanted=index(expected,key), observed=index(uniqueTransfers(actual),key);
  return expected.map(p=>{
    const k=key(p), candidates=observed.get(k)||[];
    const collision=wanted.get(k).length>1;
    const status=!candidates.length?"not_found":collision||candidates.length!==1?"review":"matched";
    return {...p,status,candidates,collision,transfer:status==="matched"?candidates[0]:null};
  });
}
export function exportRows(rows){
  const encode=v=>{const str=String(v);const safe=/^[\s\u0000-\u001f]*[=+@-]/.test(str)||/^[\t\r\n]/.test(str)?"'"+str:str;return '"'+safe.replaceAll('"','""')+'"';};
  return ["reference,recipient,amount_usdc,status,candidate_count,transaction_hash,log_index",...rows.map(r=>[r.reference,r.recipient,decimals(r.amount),r.status,r.candidates.length,r.transfer?.hash??"",r.transfer?.index??""].map(encode).join(","))].join("\r\n")+"\r\n";
}
