'use strict';
// Europe data manager. DFS DE is the only connected static provider in this beta.
// The stored package is an atomic, bounded, checksummed and explicitly incomplete static view.
(function(){
 const API='https://airoperation-efb-api.wispy-bar-1a62.workers.dev';
 const KINDS=['waypoints','navaids','routes','airspace'],KEY='europe-DE-v1',DETAIL_FORMAT=2;
 const MAX=40*1024*1024;
 const TODAY=()=>new Date().toISOString().slice(0,10);
 let current=null,busy=false,checking=false,lastCheck=0,notice='No European source package installed.',initialized=false;
 const panel=el('section',undefined,'europe-data-panel');
 const heading=el('h2','Navigation database');
 const update=btn('Download / update flight data',()=>refresh(),'europe-update');
 const progress=el('progress');progress.hidden=true;progress.max=4;progress.value=0;
 const summary=el('p',undefined,'small');summary.setAttribute('role','status');
 const info=el('div',undefined,'europe-data-info');
 const details=el('details');details.append(el('summary','Data coverage and omissions'));
 const list=el('div');details.append(list);
 const legal=el('p','Partial static development data; no route availability, active airspace or NOTAM assessment. Original AIP/PIB remain necessary. Points previously saved to a flight plan are snapshots, not automatically refreshed.','small');
 const credits=el('p',undefined,'small');const credit=el('a','DFS Deutsche Flugsicherung GmbH · CC BY 4.0');credit.href='https://aip.dfs.de/datasets/';credit.target='_blank';credit.rel='noopener noreferrer';
 const license=el('a','Licence');license.href='https://creativecommons.org/licenses/by/4.0/';license.target='_blank';license.rel='noopener noreferrer';credits.append(credit,document.createTextNode(' · '),license,document.createTextNode(' · geometry converted to GeoJSON; incomplete subset.'));
 const remove=btn('Remove downloaded German data',()=>removePackage(),'quiet');
 panel.append(heading,update,progress,summary,info,details,legal,credits,remove);
 const offline=$('offline-dialog'),anchor=$('offline-detail');offline.insertBefore(panel,anchor);
 const stage=(t)=>{notice=t;render()};
 function validWindow(c){return c&&window.airoAixm.day(c.effective)&&window.airoAixm.day(c.nextEffective)&&c.effective<=TODAY()&&TODAY()<c.nextEffective}
 function validCatalogue(c){
  if(c?.country!=='DE'||c.source!=='DFS Deutsche Flugsicherung GmbH'||c.licence!=='CC BY 4.0'||!validWindow(c)||!c.datasets||Object.keys(c.datasets).length!==KINDS.length)throw Error('Invalid or out-of-date DFS source catalogue');
  if(typeof c.retrieved!=='string'||!Number.isFinite(Date.parse(c.retrieved)))throw Error('DFS catalogue retrieval date missing');
  for(const kind of KINDS){const r=c.datasets[kind];if(r?.kind!==kind||r.licence!=='CC BY 4.0'||typeof r.filename!=='string'||!/^ED_[A-Za-z0-9_-]+\.xml$/.test(r.filename)||typeof r.sha512!=='string'||!/^[a-f0-9]{128}$/.test(r.sha512))throw Error('Invalid DFS dataset entry: '+kind)}
  return c;
 }
 function sameRelease(a,b){return !!a&&!!b&&a.effective===b.effective&&a.nextEffective===b.nextEffective&&KINDS.every(k=>a.datasets?.[k]?.sha512===b.datasets?.[k]?.sha512)}
 function activeDataset(){
  if(!current||current.superseded||!validWindow(current.catalog))return null;
  return {data:current.data,source:'DFS Deutsche Flugsicherung GmbH · CC BY 4.0 · transformed, partial static data',date:current.catalog.effective,until:current.catalog.nextEffective,saved:current.saved,file:'Germany · DFS NOW',key:'dfs-de',partial:true,detailFormat:current.detailFormat===DETAIL_FORMAT};
 }
 function render(){
  summary.textContent=notice;
  update.disabled=busy||checking||!initialized||navigator.onLine===false;
  remove.disabled=busy||checking||!initialized||!current;
  info.replaceChildren();list.replaceChildren();
  const active=activeDataset(),display=current?.report?.displayed||{},input=current?.report?.input||{};
  info.append(el('p',active?'Germany · static subset loaded':'Germany · '+(current?.superseded?'new release detected — old data hidden':current?'publication date window ended — old data hidden':'not yet downloaded'),'europe-country'));
  if(current){
   info.append(el('p',current.detailFormat===DETAIL_FORMAT?'Segment metadata installed · published lengths, route level, limits and direction records. Not operationally verified.':'Previous data format: press Download / update flight data once to install segment details. Existing names and geometry remain available.','small'));
   info.append(el('p','Publication window '+current.catalog.effective+' → '+current.catalog.nextEffective+' (exclusive) · UTC · last checked '+String(current.checked||current.saved).slice(0,16).replace('T',' ')+'Z','small'));
   info.append(el('p',(display.points||0)+' reference points / '+((input.DesignatedPoint||0)+(input.Navaid||0))+' source records · '+(display.routeSegments||0)+' / '+(input.RouteSegment||0)+' route segments · '+(display.airspaces||0)+' / '+(input.Airspace||0)+' airspace records','small'));
   for(const [k,v] of Object.entries(current.report?.rejected||{}))list.append(el('p',v+' · '+k,'small'));
  }
  info.append(el('p','All other European states: no automatic static-data feed connected. AIP and NOTAM: no automatic feed connected.','wxwarn'));
  if(navigator.onLine===false)info.append(el('p','Offline — any displayed static records are from the last local package; changes since the last check are unknown.','wxwarn'));
  if(!current)list.append(el('p','No dataset downloaded.','small'));
 }
 let lastDrawData=null;
 function repaint(){render();const data=activeDataset()?.data||null;if(lastDrawData!==data){lastDrawData=data;if(typeof drawImported==='function')drawImported()}}
 async function bounded(url,limit,ms){
  const c=new AbortController(),timer=setTimeout(()=>c.abort(),ms);
  try{
   const r=await fetch(url,{cache:'no-store',signal:c.signal});
   if(!r.ok)throw Error(r.status===404?'API not upgraded or source unavailable (HTTP 404)':'Source request failed (HTTP '+r.status+')');
   const length=Number(r.headers.get('content-length'));if(length>limit)throw Error('Source response too large');
   if(!r.body?.getReader){const b=new Uint8Array(await r.arrayBuffer());if(b.byteLength>limit)throw Error('Source response too large');return b}
   const reader=r.body.getReader(),chunks=[];let total=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>limit){await reader.cancel();throw Error('Source response too large')}chunks.push(value)}}
   finally{reader.releaseLock()}
   const result=new Uint8Array(total);let off=0;for(const x of chunks){result.set(x,off);off+=x.byteLength}return result;
  }finally{clearTimeout(timer)}
 }
 async function catalogue(){return validCatalogue(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bounded(API+'/aerodata/catalog?country=DE',1024*1024,18000))))}
 async function markSuperseded(cat){
  if(current&&(!sameRelease(current.catalog,cat))&&!current.superseded){
   // Hide a known superseded package immediately, even if persistence fails.
   current={...current,superseded:true};repaint();try{await geoStore('readwrite',s=>s.put(current,KEY))}catch{notice='New release found; old data hidden in this session. Local storage update failed.';render()}
  }
 }
 async function checkOnly(force=false){
  if(!initialized||busy||checking||navigator.onLine===false||(!force&&Date.now()-lastCheck<30*60*1000))return;
  checking=true;lastCheck=Date.now();render();
  try{
   const cat=await catalogue();await markSuperseded(cat);
   if(current&&!current.superseded&&sameRelease(current.catalog,cat)){
    const next={...current,checked:cat.retrieved};await geoStore('readwrite',s=>s.put(next,KEY));current=next;stage(current.detailFormat===DETAIL_FORMAT?'German source release unchanged; static subset only.':'Same DFS release · update once to add segment metadata.');
   }else stage('German source catalog available · '+cat.effective+' → '+cat.nextEffective+' · press Download / update flight data.');
  }catch(e){stage('Source check failed: '+e.message+'. Any locally loaded package is not confirmed current.')}
  finally{checking=false;repaint()}
 }
 async function refresh(){
  if(busy||checking||!initialized||navigator.onLine===false)return;
  busy=true;progress.hidden=false;progress.value=0;render();
  try{
   window.airoWeather?.refreshFlight?.(); // Independent weather request; no success assumed.
   stage('Checking DFS publication and checksums…');
   let cat=await catalogue();await markSuperseded(cat);
   if(current&&!current.superseded&&current.detailFormat===DETAIL_FORMAT&&sameRelease(current.catalog,cat)){
    const next={...current,checked:cat.retrieved};await geoStore('readwrite',s=>s.put(next,KEY));current=next;stage('Static German package already matches current source catalogue. Weather refresh requested.');return;
   }
   const parser=window.airoAixm.makeParser(cat,TODAY());
   for(const [i,kind] of KINDS.entries()){
    stage('Germany · downloading '+kind+' ('+(i+1)+'/4)…');
    const rec=cat.datasets[kind],raw=await bounded(API+'/aerodata/file?country=DE&kind='+kind+'&sha512='+rec.sha512,MAX,75000);
    if(!crypto?.subtle)throw Error('Secure browser checksum unavailable');
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-512',raw)),v=>v.toString(16).padStart(2,'0')).join('');
    if(hash!==rec.sha512)throw Error('SHA-512 checksum mismatch: '+kind);
    stage('Germany · reading '+kind+' ('+(i+1)+'/4)…');
    // Yield to the iPad UI before the bounded native XML parse.
    await new Promise(resolve=>setTimeout(resolve,30));
    parser.read(kind,new TextDecoder('utf-8',{fatal:true}).decode(raw));progress.value=i+1;
   }
   const converted=parser.finish(),data=validateImport(converted.data);
   // No update may mix two AIRAC publications. Re-read catalogue before saving.
   const confirmed=await catalogue();if(!sameRelease(cat,confirmed))throw Error('Source release changed during download. Try downloading again.');
   cat=confirmed;const next={data,report:converted.report,catalog:cat,saved:new Date().toISOString(),checked:cat.retrieved,superseded:false,detailFormat:DETAIL_FORMAT};
   await geoStore('readwrite',s=>s.put(next,KEY));current=next;lastCheck=Date.now();
   stage('German static subset downloaded and stored on this device. Four SHA-512 checks matched. Weather refresh requested. AIP / NOTAM not connected.');
  }catch(e){stage('Update failed: '+e.message+'. No incomplete download was installed.')}
  finally{busy=false;progress.hidden=true;repaint()}
 }
 async function removePackage(){
  if(!current||busy||checking||!confirm('Remove locally downloaded German static data? Existing manual imports and charts are kept.'))return;
  try{await geoStore('readwrite',s=>s.delete(KEY));current=null;stage('German package removed.');repaint()}catch(e){stage('Remove failed: '+e.message)}
 }
 async function init(){
  try{
   const x=await geoStore('readonly',s=>s.get(KEY));
   if(x){
    if(x.catalog?.country!=='DE'||x.catalog.licence!=='CC BY 4.0'||!window.airoAixm.day(x.catalog.effective)||!window.airoAixm.day(x.catalog.nextEffective)||!x.report?.displayed)throw Error('Stored package metadata invalid');
    x.data=validateImport(x.data);current=x;stage(activeDataset()?'Local static German package loaded; checking source if online.':'Previous German package date window ended or superseded; not displayed.');
   }
  }catch(e){stage('Local data unavailable: '+e.message)}
  finally{initialized=true;repaint();checkOnly(true)}
 }
 window.airoEurope={activeDataset,checkOnly};
 window.addEventListener('online',()=>{render();checkOnly(true)});
 window.addEventListener('offline',()=>{stage('Offline; source check unavailable.');repaint()});
 // A closed/expired publication must not remain in the map when it crosses midnight.
 let lastActive=false;setInterval(()=>{const active=!!activeDataset();if(active!==lastActive){lastActive=active;repaint()}if(!document.hidden)checkOnly()},60000);
 window.addEventListener('focus',()=>{repaint();checkOnly()});
 render();init();
})();
