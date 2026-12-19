'use strict';
// Common multi-provider data manager. Each approved adapter defines its own
// source URL, licence, catalogue validation, checksums and parser. No placeholders
// or unsigned fallback feeds are downloaded. The DFS adapter is the only live one.
(function(){
 const {providers,countries,links,dateWindow}=window.airoProviders;
 const MAX=40*1024*1024,TODAY=()=>new Date().toISOString().slice(0,10);
 const states=new Map(providers.map(p=>[p.code,{provider:p,current:null,status:'Not yet downloaded'}]));
 let busy=false,checking=false,lastCheck=0,notice='Reading local navigation database…',initialized=false;
 const panel=el('section',undefined,'europe-data-panel');
 const heading=el('h2','Navigation database · Europe');
 const update=btn('Download / update flight data',()=>refresh(),'europe-update');
 const progress=el('progress');progress.hidden=true;progress.max=1;progress.value=0;
 const summary=el('p',undefined,'small');summary.setAttribute('role','status');
 const info=el('div',undefined,'europe-data-info');
 const details=el('details');details.append(el('summary','Data coverage and omissions'));
 const list=el('div');details.append(list);
 const coverage=el('details',undefined,'europe-coverage'),coverageTitle=el('summary','European country coverage');coverage.append(coverageTitle);
 const coverageIntro=el('p','Only connected sources are updated. The country list describes planned coverage, not available or validated navigation data.','small');
 const coverageList=el('div',undefined,'europe-coverage-list');
 const legal=el('p','Partial static development data; no route availability, active airspace or NOTAM assessment. Original AIP/PIB remain necessary. Points previously saved to a flight plan are snapshots, not automatically refreshed.','small');
 const link=(title,url)=>{const a=el('a',title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
 const ead=el('p',undefined,'small');ead.append(document.createTextNode('European source integration: '),link('EUROCONTROL MyEAD','https://www.ead.eurocontrol.int/cms-eadbasic/opencms/en/ead-solutions/my-ead/'),document.createTextNode(' · agreement/access required. AIP and NOTAM are not automatically connected.'));
 coverage.append(coverageIntro,coverageList,ead);
 panel.append(heading,update,progress,summary,info,details,coverage,legal);
 const offline=$('offline-dialog'),anchor=$('offline-detail');offline.insertBefore(panel,anchor);
 const stage=t=>{notice=t;render()};
 function validWindow(c){return dateWindow(c,TODAY())}
 function sameRelease(p,a,b){return !!a&&!!b&&a.effective===b.effective&&a.nextEffective===b.nextEffective&&p.kinds.every(k=>a.datasets?.[k]?.sha512===b.datasets?.[k]?.sha512)}
 function active(s){
  const p=s.provider,c=s.current;if(!c||c.superseded||!validWindow(c.catalog))return null;
  return {data:c.data,source:p.source,shortSource:p.shortSource,credit:p.credit,country:p.code,countryName:p.name,date:c.catalog.effective,until:c.catalog.nextEffective,saved:c.saved,file:p.file,key:p.key,partial:true,detailFormat:c.detailFormat===p.detailFormat};
 }
 function activeDatasets(){return [...states.values()].map(active).filter(Boolean)}
 function activeDataset(){return active(states.get('DE'))} // Compatibility with beta.4.
 function countryStatus(country){
  const s=states.get(country.code);
  if(!s)return links[country.code]?.status||'Not connected';
  if(active(s))return 'Connected · partial data loaded';
  if(s.current?.superseded)return 'Connected · newer release required';
  if(s.current)return 'Connected · publication expired';
  return 'Connected · not downloaded';
 }
 function render(){
  summary.textContent=notice;
  update.disabled=busy||checking||!initialized||navigator.onLine===false;
  info.replaceChildren();list.replaceChildren();
  const installed=activeDatasets().length;
  info.append(el('p',providers.length+' / '+countries.length+' planned countries connected · '+installed+' local '+(installed===1?'package':'packages')+' loaded','europe-country'));
  for(const s of states.values()){
   const p=s.provider,c=s.current,a=active(s),display=c?.report?.displayed||{},input=c?.report?.input||{},block=el('section',undefined,'europe-source-card');
   block.append(el('p',p.name+' · '+(a?'static subset loaded':c?.superseded?'new release detected — old data hidden':c?'publication date window ended — old data hidden':'not yet downloaded'),'europe-country'),el('p',s.status,'small'));
   if(c){
    block.append(el('p',c.detailFormat===p.detailFormat?'Segment metadata installed · published lengths, route level, limits and direction records. Not operationally verified.':'Previous data format: press Download / update flight data once to install segment details. Existing names and geometry remain available.','small'));
    block.append(el('p','Publication window '+c.catalog.effective+' → '+c.catalog.nextEffective+' (exclusive) · UTC · last checked '+String(c.checked||c.saved).slice(0,16).replace('T',' ')+'Z','small'));
    block.append(el('p',(display.points||0)+' reference points / '+((input.DesignatedPoint||0)+(input.Navaid||0))+' source records · '+(display.routeSegments||0)+' / '+(input.RouteSegment||0)+' route segments · '+(display.airspaces||0)+' / '+(input.Airspace||0)+' airspace records','small'));
    list.append(el('strong',p.name));
    for(const [k,v] of Object.entries(c.report?.rejected||{}))list.append(el('p',v+' · '+k,'small'));
   }else list.append(el('p',p.name+' · no dataset downloaded.','small'));
   const credits=el('p',undefined,'small');credits.append(link(p.source,p.sourceURL),document.createTextNode(' · '),link('Licence',p.licenceURL));block.append(credits);
   const remove=btn('Remove downloaded '+p.name+' data',()=>removePackage(s),'quiet');remove.disabled=busy||checking||!initialized||!c;block.append(remove);info.append(block);
  }
  info.append(el('p','All other planned countries: automatic static-data feed not connected. AIP / NOTAM not connected.','wxwarn'));
  if(navigator.onLine===false)info.append(el('p','Offline — any displayed static records are from the last local package; changes since the last check are unknown.','wxwarn'));
  coverageTitle.textContent='European country coverage ('+providers.length+'/'+countries.length+' connected)';
  // Render the directory only while expanded, and preserve the disclosure state.
  if(coverage.open)renderCoverage();
 }
 function renderCoverage(){
  coverageList.replaceChildren();
  for(const region of new Set(countries.map(c=>c.region))){
   const group=el('div',undefined,'europe-region');group.append(el('h3',region));
   for(const country of countries.filter(c=>c.region===region)){
    const row=el('div',undefined,'europe-country-row'),label=el('span',country.code+' · '+country.name),status=el('span',countryStatus(country),states.has(country.code)?'europe-connected':'small');
    row.append(label,status);
    if(links[country.code])row.append(link(links[country.code].title,links[country.code].url));
    group.append(row);
   }
   coverageList.append(group);
  }
 }
 coverage.addEventListener('toggle',()=>{if(coverage.open)renderCoverage()});
 let lastDrawData=[];
 function repaint(){render();const data=activeDatasets().map(d=>d.data);if(data.length!==lastDrawData.length||data.some((d,i)=>d!==lastDrawData[i])){lastDrawData=data;if(typeof drawImported==='function')drawImported()}}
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
 async function catalogue(p){return p.validateCatalog(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bounded(p.catalogURL,1024*1024,18000))),TODAY())}
 async function markSuperseded(s,cat){
  if(s.current&&!sameRelease(s.provider,s.current.catalog,cat)&&!s.current.superseded){
   // Hide superseded data before persistence; no mixed AIRAC release.
   s.current={...s.current,superseded:true};repaint();
   try{await geoStore('readwrite',store=>store.put(s.current,s.provider.storageKey))}
   catch{throw Error('New release detected and previous data hidden in this session; local storage update failed')}
  }
 }
 async function confirmUnchanged(s,cat){
  const next={...s.current,checked:cat.retrieved};await geoStore('readwrite',store=>store.put(next,s.provider.storageKey));s.current=next;
 }
 async function checkOnly(force=false){
  if(!initialized||busy||checking||navigator.onLine===false||(!force&&Date.now()-lastCheck<30*60*1000))return;
  checking=true;lastCheck=Date.now();render();let failed=0;
  try{
   for(const s of states.values()){
    const p=s.provider;
    try{
     const cat=await catalogue(p);await markSuperseded(s,cat);
     if(s.current&&!s.current.superseded&&sameRelease(p,s.current.catalog,cat)){
      await confirmUnchanged(s,cat);s.status=s.current.detailFormat===p.detailFormat?'Source release unchanged · static subset only.':'Same source release · update once to add segment metadata.';
     }else s.status='Source catalog available · '+cat.effective+' → '+cat.nextEffective+' · press Download / update flight data.';
    }catch(e){failed++;s.status='Source check failed: '+e.message+'. Any locally loaded package is not confirmed current.'}
   }
   stage(failed?failed+' source check(s) failed. See country status.':'Connected source catalogue'+(providers.length!==1?'s':'')+' checked. Select Download / update flight data to install available updates.');
  }finally{checking=false;repaint()}
 }
 async function refreshProvider(s){
  const p=s.provider;let cat=await catalogue(p);await markSuperseded(s,cat);
  if(s.current&&!s.current.superseded&&s.current.detailFormat===p.detailFormat&&sameRelease(p,s.current.catalog,cat)){
   await confirmUnchanged(s,cat);progress.value+=p.kinds.length;s.status='Static package already matches current source catalogue.';return;
  }
  const parser=p.makeParser(cat,TODAY());
  for(const [i,kind] of p.kinds.entries()){
   stage(p.name+' · downloading '+kind+' ('+(i+1)+'/'+p.kinds.length+')…');
   const rec=cat.datasets[kind],raw=await bounded(p.fileURL(kind,rec),MAX,75000);
   if(!crypto?.subtle)throw Error('Secure browser checksum unavailable');
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-512',raw)),v=>v.toString(16).padStart(2,'0')).join('');
   if(hash!==rec.sha512)throw Error('SHA-512 checksum mismatch: '+kind);
   stage(p.name+' · reading '+kind+' ('+(i+1)+'/'+p.kinds.length+')…');
   await new Promise(resolve=>setTimeout(resolve,30));
   parser.read(kind,new TextDecoder('utf-8',{fatal:true}).decode(raw));progress.value++;
  }
  const converted=parser.finish(),data=validateImport(converted.data);
  const confirmed=await catalogue(p);if(!sameRelease(p,cat,confirmed))throw Error('Source release changed during download. Try downloading again.');
  cat=confirmed;const next={data,report:converted.report,catalog:cat,saved:new Date().toISOString(),checked:cat.retrieved,superseded:false,detailFormat:p.detailFormat};
  await geoStore('readwrite',store=>store.put(next,p.storageKey));s.current=next;
  s.status='Static subset downloaded and stored on this device. '+(p.kinds.length===4?'Four':p.kinds.length)+' SHA-512 checks matched.';
 }
 async function refresh(){
  if(busy||checking||!initialized||navigator.onLine===false)return;
  busy=true;progress.hidden=false;progress.max=providers.reduce((n,p)=>n+p.kinds.length,0);progress.value=0;render();
  let success=0,failed=0;
  try{
   try{window.airoWeather?.refreshFlight?.()}catch{/* Independent weather request; no success assumed. */}
   for(const s of states.values()){
    stage('Checking '+s.provider.name+' publication and checksums…');
    try{await refreshProvider(s);success++}
    catch(e){failed++;s.status='Update failed: '+e.message+'. No incomplete download was installed.'}
    repaint();
   }
   lastCheck=Date.now();
   stage(success+' / '+providers.length+' connected country updates completed'+(failed?' · '+failed+' failed':'')+'. Weather refresh requested. AIP / NOTAM not connected.');
  }finally{busy=false;progress.hidden=true;repaint()}
 }
 async function removePackage(s){
  if(!s.current||busy||checking||!confirm('Remove locally downloaded '+s.provider.name+' static data? Existing manual imports and charts are kept.'))return;
  busy=true;render();
  try{await geoStore('readwrite',store=>store.delete(s.provider.storageKey));s.current=null;s.status='Not yet downloaded';stage(s.provider.name+' package removed.')}
  catch(e){stage('Remove failed: '+e.message)}
  finally{busy=false;repaint()}
 }
 async function init(){
  for(const s of states.values()){
   const p=s.provider;
   try{
    const x=await geoStore('readonly',store=>store.get(p.storageKey));
    if(x){
     p.validateCatalog(x.catalog,TODAY(),true);if(!x.report?.displayed)throw Error('Stored package report invalid');
     x.data=validateImport(x.data);s.current=x;
     s.status=active(s)?'Local static package loaded; checking source if online.':'Previous package date window ended or superseded; not displayed.';
    }
   }catch(e){s.status='Local data unavailable: '+e.message}
  }
  initialized=true;notice='Local database checked.';repaint();checkOnly(true);
 }
 window.airoEurope={activeDataset,activeDatasets,checkOnly};
 window.addEventListener('online',()=>{render();checkOnly(true)});
 window.addEventListener('offline',()=>{stage('Offline; source check unavailable.');repaint()});
 setInterval(()=>{repaint();if(!document.hidden)checkOnly()},60000);
 window.addEventListener('focus',()=>{repaint();checkOnly()});
 render();init();
})();
