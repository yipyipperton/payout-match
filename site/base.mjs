// Fixed public RPC; no user-provided endpoints and no signing methods.
import {uniqueTransfers} from "./core.mjs";
export const USDC="0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const endpoint="https://base-rpc.publicnode.com";
const transferTopic="0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const hex=n=>"0x"+n.toString(16);
const int=s=>{if(!/^0x[0-9a-f]+$/i.test(s??""))throw Error("Base returned an invalid block or log.");return Number(BigInt(s));};
async function rpc(method,params,signal){
  const response=await fetch(endpoint,{method:"POST",credentials:"omit",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),signal:AbortSignal.any([signal,AbortSignal.timeout(14000)])});
  if(!response.ok)throw Error("The public Base provider is unavailable ("+response.status+"). Try a smaller range or import a transfer CSV.");
  const body=await response.json();
  if(body.error||body.result==null)throw Error("The public Base provider could not complete the lookup. Try a smaller range or import a transfer CSV.");
  return body.result;
}
export async function scan(sender, from, to, signal, progress){
  const start=Date.parse(from+"T00:00:00Z")/1000, end=Date.parse(to+"T00:00:00Z")/1000+86400;
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>3*86400)throw Error("Pick an inclusive UTC date range of one to three days.");
  progress("Checking finalized Base blocks…");
  const tip=await rpc("eth_getBlockByNumber",["finalized",false],signal);
  const last=int(tip.number);
  if(end>int(tip.timestamp)) throw Error("Choose completed UTC dates covered by finalized Base blocks.");
  const seen=new Map([[last,int(tip.timestamp)]]);
  if(int(tip.timestamp)-start>7*86400)throw Error("Scan Base supports the last seven days. Import a transfer CSV for older evidence.");
  async function timestamp(n){
    if(!seen.has(n))seen.set(n,int((await rpc("eth_getBlockByNumber",[hex(n),false],signal)).timestamp));
    return seen.get(n);
  }
  // Recent bounded probes avoid sending archive queries to a non-archive RPC.
  let step=1024, high=last, low=Math.max(0,last-step);
  while(await timestamp(low)>=start&&low>0){high=low;step*=2;low=Math.max(0,last-step);}
  async function blockAt(second,lo,hi){
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2);
      if(await timestamp(mid)<second)lo=mid+1;else hi=mid;
    }
    return lo;
  }
  const first=await blockAt(start,low,high), stop=await blockAt(end,first,last);
  if(stop-first>1400000)throw Error("That date range covers too many blocks. Try a single day.");
  const tasks=[];
  for(let b=first;b<stop;b+=40000)tasks.push([b,Math.min(b+39999,stop-1)]);
  let next=0,done=0;const records=[];
  const jobs=AbortSignal.any([signal,AbortSignal.timeout(120000)]);
  await Promise.all(Array.from({length:Math.min(tasks.length,3)},async()=>{
    while(next<tasks.length){
      const [a,z]=tasks[next++];
      const items=await rpc("eth_getLogs",[{fromBlock:hex(a),toBlock:hex(z),address:USDC,topics:[transferTopic,"0x"+sender.slice(2).padStart(64,"0")]}],jobs);
      if(!Array.isArray(items)||items.length>=1000)throw Error("Too many transfers in one range. Use a transfer CSV for this wallet.");
      for(const l of items){
        if(l.removed||l.address?.toLowerCase()!==USDC||l.topics?.length!==3||l.topics[0]?.toLowerCase()!==transferTopic||
          !l.topics.slice(1).every(t=>/^0x0{24}[0-9a-f]{40}$/i.test(t))||"0x"+l.topics[1].slice(-40).toLowerCase()!==sender||
          !/^0x[0-9a-f]{64}$/i.test(l.transactionHash)||!/^0x[0-9a-f]{64}$/i.test(l.data)||
          int(l.blockNumber)<a||int(l.blockNumber)>z)throw Error("Base returned an incomplete or unexpected log. No report was produced.");
        records.push({hash:l.transactionHash.toLowerCase(),index:int(l.logIndex),sender,recipient:"0x"+l.topics[2].slice(-40).toLowerCase(),amount:BigInt(l.data)});
        if(records.length>10000)throw Error("Transfer limit reached. Use a smaller range or import a transfer CSV.");
      }
      progress("Scanning native USDC · "+(++done)+"/"+tasks.length+" block ranges");
    }
  }));
  return uniqueTransfers(records);
}
