'use strict';
// This is a supplementary development briefing, not a validated operational data feed.
(function(){
 const API='https://airoperation-efb-api.wispy-bar-1a62.workers.dev';
 const KINDS=['metar','taf'];
 const INTERVAL=800; // Per-device pacing, not a guarantee of upstream service limits.
 const REFRESH_MS=30000;
 const OLD_METAR_MS=90*60*1000; // UI age alert only; not a validity rule.
 const records=new Map();
 let scoped=null,flight=[],queue=[],running=false,nextStart=0;
 const dialog=$('weather-dialog'),root=$('wx-results');
 const icao=p=>typeof p?.code==='string'&&/^[A-Z]{4}$/.test(p.code)?p.code:null;
 function flightPoints(){
  return [...new Map(selectedAirports().filter(icao).map(p=>[p.code,p])).values()];
 }
 function targets(){return scoped?[scoped]:flight}
 function utc(ms){return Number.isFinite(ms)?new Date(ms).toISOString().slice(0,16).replace('T',' ')+'Z':'unknown'}
 function timestamp(v){
  if(v===null||v===undefined||v==='')return NaN;
  if(typeof v==='number'||/^\d{10,13}$/.test(String(v))){
   const n=Number(v),ms=n<1e12?n*1000:n;return Number.isFinite(ms)&&ms>0&&ms<=8.64e15?ms:NaN;
  }
  if(typeof v!=='string')return NaN;
  // Accept only explicit UTC or offset dates, not device-local timestamps.
  if(!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(v))return NaN;
  return Date.parse(v.replace(' ','T'));
 }
 function reportTime(row,kind){return timestamp(kind==='metar'?row.obsTime:row.issueTime)}
 function rawText(row,kind){return kind==='metar'?row.rawOb:row.rawTAF}
 function decode(payload,code,kind){
  if(payload?.icao!==code||payload?.type!==kind.toUpperCase()||!Array.isArray(payload.data))throw Error('Unexpected API response');
  const retrieved=timestamp(payload.retrieved);
  if(!Number.isFinite(retrieved))throw Error('API retrieval time missing');
  const rows=payload.data.filter(r=>r?.icaoId===code&&typeof rawText(r,kind)==='string'&&rawText(r,kind).trim());
  if(!rows.length&&payload.data.length)throw Error('No matching readable report for '+code);
  // Preserve all reports returned for this ICAO, latest known issue/observation first.
  rows.sort((a,b)=>(reportTime(b,kind)||0)-(reportTime(a,kind)||0));
  return {state:rows.length?'ok':'missing',rows,retrieved};
 }
 async function fetchReport(code,kind){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch(API+'/'+kind+'?icao='+encodeURIComponent(code),{cache:'no-store',signal:controller.signal});
   if(response.status===204)return {state:'missing',retrieved:Date.now()};
   if(response.status===404){
    const noData=await response.json();
    if(noData?.error==='No weather report available'&&noData.icao===code)return {state:'missing',retrieved:Date.now()};
    throw Error('Weather endpoint or response not found (HTTP 404)');
   }
   if(!response.ok)throw Error('Service unavailable (HTTP '+response.status+')');
   return decode(await response.json(),code,kind);
  }catch(e){return {state:'error',message:e.name==='AbortError'?'Request timed out':e.message||'Connection failed'}}
  finally{clearTimeout(timer)}
 }
 function ensure(p,force=false){
  const code=icao(p);if(!code||navigator.onLine===false)return;
  const old=records.get(code);
  if(old&&(KINDS.some(k=>old[k].state==='loading')||!force||Date.now()-old.started<REFRESH_MS))return;
  const record={started:Date.now(),metar:{state:'loading'},taf:{state:'loading'}};
  records.set(code,record);
  for(const kind of KINDS)queue.push({code,kind,record});
  pump();
 }
 async function pump(){
  if(running)return;running=true;
  try{
   while(queue.length){
    const job=queue.shift(),{code,kind,record}=job;
    if(records.get(code)!==record)continue;
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,nextStart-Date.now())));
    if(records.get(code)!==record)continue;
    nextStart=Date.now()+INTERVAL;
    record[kind]=navigator.onLine===false?{state:'error',message:'Device offline'}:await fetchReport(code,kind);
    if(records.get(code)===record)render();
   }
  }finally{running=false;render()}
 }
 function syncFlight(){
  flight=flightPoints();
  const keep=new Set([...flight,...(scoped?[scoped]:[])].map(p=>p.code));
  for(const code of records.keys())if(!keep.has(code))records.delete(code);
  for(const p of flight)ensure(p);
  render();
 }
 function addWarning(node,message){node.append(el('p',message,'wxwarn'))}
 function renderReport(card,record,kind){
  const part=el('section',undefined,'wx-report');
  part.append(el('h3',kind.toUpperCase()));
  if(!record){addWarning(part,navigator.onLine===false?'Offline · no live report':'Not retrieved');card.append(part);return}
  if(record.state==='loading'){part.append(el('p','Retrieving…','small'));card.append(part);return}
  if(record.state==='error'){addWarning(part,'Retrieval failed: '+record.message);card.append(part);return}
  if(record.state==='missing'){addWarning(part,'No report returned by service · check official source.');part.append(el('p','Checked '+utc(record.retrieved),'small'));card.append(part);return}
  part.append(el('p','Retrieved '+utc(record.retrieved),'small'));
  if(navigator.onLine===false)addWarning(part,'Offline · last retrieved report only; not current.');
  for(const row of record.rows){
   const raw=rawText(row,kind);
   const time=reportTime(row,kind),now=Date.now();
   if(kind==='metar'){
    const age=now-time;
    part.append(el('p','Observed '+utc(time)+(Number.isFinite(age)&&age>=0?' · '+Math.floor(age/60000)+' min old':''),'small'));
    if(!Number.isFinite(time)||age<0)addWarning(part,'Observation time unavailable or in the future · check UTC clock and source.');
    else if(age>=OLD_METAR_MS)addWarning(part,'Age alert: observation is at least 90 minutes old · verify currency.');
   }else{
    const from=timestamp(row.validTimeFrom),to=timestamp(row.validTimeTo);
    part.append(el('p','Issued '+utc(time),'small'),el('p','Valid '+utc(from)+' → '+utc(to),'small'));
    if(!Number.isFinite(time)||time>now)addWarning(part,'Issue time unavailable or in the future · check source.');
    if(!Number.isFinite(from)||!Number.isFinite(to)||from>=to)addWarning(part,'Validity unavailable · verify original TAF.');
    else if(now>=to)addWarning(part,'Validity period ended · expired TAF.');
    else if(now<from)addWarning(part,'Validity period has not begun.');
   }
   if(/\b(?:NIL|CNL)\b/.test(raw))addWarning(part,'NIL / CNL reported · check official source.');
   part.append(el('pre',raw));
  }
  card.append(part);
 }
 function render(){
  if(!dialog.open)return;
  const list=targets(),offline=navigator.onLine===false,now=Date.now();
  $('wx-title').textContent=scoped?scoped.code+' · Weather':'Flight weather briefing';
  $('wx-all').hidden=!scoped||!flight.length;
  const busy=list.some(p=>KINDS.some(k=>records.get(p.code)?.[k]?.state==='loading'));
  const cooling=list.length>0&&list.every(p=>records.has(p.code)&&now-records.get(p.code).started<REFRESH_MS);
  $('wx-refresh').disabled=!list.length||offline||busy||cooling;
  $('wx-status').textContent=offline?'Offline — no live update.':!list.length?'Select flight airports first.':busy?'Retrieving reports…':cooling?'Reports checked recently. Refresh available shortly.':'Refresh to check for updated reports.';
  root.replaceChildren();
  for(const p of list){
   const card=el('section',undefined,'wxcard');card.append(el('h2',p.code+(p.iata?' / '+p.iata:'')),el('p',p.name,'small'));
   const record=records.get(p.code);
   for(const kind of KINDS)renderReport(card,record?.[kind],kind);
   root.append(card);
  }
 }
 function open(p=null){
  scoped=icao(p)?p:null;
  syncFlight();
  for(const a of targets()){const old=records.get(a.code);ensure(a,!!old&&Date.now()-old.started>=5*60*1000)}
  if(!dialog.open)dialog.showModal();
  render();
 }
 $('weather').onclick=()=>open();$('weather-map').onclick=()=>open();
 $('weather-chart').onclick=()=>open(typeof activeAirport==='undefined'?null:activeAirport);
 $('wx-refresh').onclick=()=>{for(const p of targets())ensure(p,true);render()};
 $('wx-all').onclick=()=>{scoped=null;syncFlight()};
 $('wx-close').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{scoped=null;syncFlight()});
 window.addEventListener('offline',render);
 window.addEventListener('online',()=>{for(const p of targets())ensure(p,true);syncFlight()});
 setInterval(render,15000);
 window.airoWeather={open,syncFlight,refreshFlight(){syncFlight();for(const p of flight)ensure(p,true);render()}};
 syncFlight();
})();
