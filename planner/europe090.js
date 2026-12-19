'use strict';
// Common multi-provider data manager. Each approved adapter defines its own
// source URL, licence, catalogue validation, checksums and parser. No placeholders
// or unsigned fallback feeds are downloaded. The DFS adapter is the only live one.
(function(){
 const {providers,countries,links,dateWindow}=window.airoProviders;
 const MAX=40*1024*1024,LOCAL_LIMIT=80*1024*1024,LOCAL_PREFIX='europe-local-v1-',TODAY=()=>new Date().toISOString().slice(0,10);
 const states=new Map(providers.map(p=>[p.code,{provider:p,current:null,status:'Not yet downloaded'}]));
 const locals=new Map();let localBusy=false,localError='',localPreview=null;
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
 const localSection=el('details',undefined,'europe-local');localSection.append(el('summary','Import local country data · AIXM / GeoJSON'));
 const localForm=el('div',undefined,'europe-local-form'),countrySelect=el('select');countrySelect.id='europe-local-country';for(const c of [...countries].sort((a,b)=>a.name.localeCompare(b.name))) {const o=el('option',c.name+' ('+c.code+')');o.value=c.code;countrySelect.append(o)}countrySelect.value='ES';
 const sourceInput=el('input');sourceInput.id='europe-local-source';sourceInput.maxLength=180;sourceInput.placeholder='Official AIS source / dataset title';
 const effectiveInput=el('input');effectiveInput.id='europe-local-effective';effectiveInput.type='date';
 const untilInput=el('input');untilInput.id='europe-local-until';untilInput.type='date';
 const fileInput=el('input');fileInput.id='europe-local-files';fileInput.type='file';fileInput.accept='.xml,.geojson,.json';fileInput.multiple=true;
 const rightsInput=el('input');rightsInput.id='europe-local-rights';rightsInput.type='checkbox';
 const wrap=(label,node)=>{const l=el('label',label);l.append(node);return l};
 const dates=el('div',undefined,'two');dates.append(wrap('Effective date (from source)',effectiveInput),wrap('Next effective date (exclusive)',untilInput));
 const rights=el('label',undefined,'setting-toggle');rights.append(rightsInput,document.createTextNode('I have checked the dates and have permission to process and store these files on this device.'));
 const reviewButton=btn('Review local data',()=>reviewLocal(),'europe-local-review'),saveButton=btn('Store reviewed data on this device',()=>saveLocal(),'europe-local-save');saveButton.disabled=true;
 const localStatus=el('p',undefined,'small');localStatus.id='europe-local-status';localStatus.setAttribute('role','status');
 const preview=el('div',undefined,'europe-local-preview');
 const localLinks=el('p',undefined,'small');
 localForm.append(el('p','Choose one country and its files from the same publication. AIXM 5.1/5.1.1 BasicMessage and 4.5 Snapshot subsets, or GeoJSON. Extract ZIP files first. Up to 40 MB per file / 80 MB total. Only supported static objects are shown; no data is uploaded or independently verified.','small'),wrap('Country / publication area',countrySelect),localLinks,wrap('Source and publication label',sourceInput),dates,wrap('Local XML or GeoJSON files',fileInput),rights,reviewButton,localStatus,preview,saveButton);
 const localPackages=el('div',undefined,'europe-local-packages');
 localSection.append(localForm,localPackages);
 for(const x of [countrySelect,sourceInput,effectiveInput,untilInput,fileInput,rightsInput])x.addEventListener('change',()=>{clearPreview();updateLocalLinks()});
 const legal=el('p','Partial static development data; no route availability, active airspace or NOTAM assessment. Original AIP/PIB remain necessary. Points previously saved to a flight plan are snapshots, not automatically refreshed.','small');
 const link=(title,url)=>{const a=el('a',title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
 const ead=el('p',undefined,'small');ead.append(document.createTextNode('European source integration: '),link('EUROCONTROL MyEAD','https://www.ead.eurocontrol.int/cms-eadbasic/opencms/en/ead-solutions/my-ead/'),document.createTextNode(' · agreement/access required. AIP and NOTAM are not automatically connected.'));
 coverage.append(coverageIntro,coverageList,ead);
 panel.append(heading,update,progress,summary,info,localSection,details,coverage,legal);updateLocalLinks();
 const offline=$('offline-dialog'),anchor=$('offline-detail');offline.insertBefore(panel,anchor);
 const stage=t=>{notice=t;render()};
 function validWindow(c){return dateWindow(c,TODAY())}
 function sameRelease(p,a,b){return !!a&&!!b&&a.effective===b.effective&&a.nextEffective===b.nextEffective&&p.kinds.every(k=>a.datasets?.[k]?.sha512===b.datasets?.[k]?.sha512)}
 function active(s){
  const p=s.provider,c=s.current;if(!c||c.superseded||!validWindow(c.catalog))return null;
  return {data:c.data,source:p.source,shortSource:p.shortSource,credit:p.credit,country:p.code,countryName:p.name,date:c.catalog.effective,until:c.catalog.nextEffective,saved:c.saved,file:p.file,key:p.key,partial:true,detailFormat:c.detailFormat===p.detailFormat};
 }
 function activeLocal(c){
  if(!c||!validWindow(c.catalog))return null;
  const name=countries.find(x=>x.code===c.country)?.name||c.country;
  return {data:c.data,source:c.source+' · user-supplied; permission/dates not independently verified',shortSource:'Local',credit:'User-imported static reference data · '+c.country+' · unverified',country:c.country,countryName:name,date:c.catalog.effective,until:c.catalog.nextEffective,saved:c.saved,file:name+' · '+c.format+' (local)',key:'local-'+c.country,partial:true,local:true,schematic:c.format==='AIXM 4.5',detailFormat:c.format!=='GeoJSON'};
 }
 function activeDatasets(){const auto=[...states.values()].map(active).filter(Boolean),codes=new Set(auto.map(x=>x.country));return [...auto,...[...locals.values()].filter(x=>!codes.has(x.country)).map(activeLocal).filter(Boolean)]}
 function activeDataset(){return active(states.get('DE'))} // Compatibility with beta.4.
 function countryStatus(country){
  const s=states.get(country.code);
  if(!s){const c=locals.get(country.code);return c?(activeLocal(c)?'Local package loaded · not automatically checked':(c.catalog.effective>TODAY()?'Local package · future issue, hidden':'Local package · expired, hidden')):(links[country.code]?.status||'Not connected · local import available');}
  if(active(s))return 'Connected · partial data loaded';
  if(s.current?.superseded)return 'Connected · newer release required';
  if(s.current)return 'Connected · publication expired';
  return 'Connected · not downloaded';
 }
 function render(){
  summary.textContent=notice;
  update.disabled=busy||localBusy||checking||!initialized||navigator.onLine===false;
  info.replaceChildren();list.replaceChildren();
  const installed=activeDatasets().length;
  info.append(el('p',providers.length+' / '+countries.length+' planned countries automatically connected · '+installed+' country packages displayed','europe-country'));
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
   const remove=btn('Remove downloaded '+p.name+' data',()=>removePackage(s),'quiet');remove.disabled=busy||localBusy||checking||!initialized||!c;block.append(remove);info.append(block);
  }
  info.append(el('p','Locally imported files require manual issue replacement. AIP / NOTAM not automatically connected.','wxwarn'));
  renderLocals();
  if(navigator.onLine===false)info.append(el('p','Offline — any displayed static records are from the last local package; changes since the last check are unknown.','wxwarn'));
  coverageTitle.textContent='European country coverage ('+providers.length+' automatic · '+installed+' displayed / '+countries.length+')';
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
    const add=btn('Import local data',()=>{countrySelect.value=country.code;clearPreview();updateLocalLinks();localSection.open=true;localSection.scrollIntoView({block:'start'});},'quiet');add.disabled=localBusy||busy||checking;row.append(add);
    group.append(row);
   }
   coverageList.append(group);
  }
 }
 coverage.addEventListener('toggle',()=>{if(coverage.open)renderCoverage()});
 function updateLocalLinks(){localLinks.replaceChildren();const l=links[countrySelect.value];if(l)localLinks.append(link(l.title,l.url),document.createTextNode(' · '));localLinks.append(link('National AIS directory','https://www.eurocontrol.int/articles/ais-online'))}
 function clearPreview(){localPreview=null;preview.replaceChildren();saveButton.disabled=true;localStatus.textContent='';}
 function renderLocals(){
  localPackages.replaceChildren();
  if(!locals.size)localPackages.append(el('p','No locally imported country packages.','small'));
  for(const [code,c] of [...locals.entries()].sort()){
   const a=activeLocal(c),auto=states.get(code),covered=auto&&active(auto),name=countries.find(x=>x.code===code)?.name||code,card=el('section',undefined,'europe-source-card');
   card.append(el('p',name+' · '+(covered?'automatic package selected; local package hidden':a?'local subset loaded':c.catalog.effective>TODAY()?'future issue – hidden':'expired issue – hidden'),'europe-country'));
   card.append(el('p',c.source+' · '+c.format+' · '+c.catalog.effective+' → '+c.catalog.nextEffective+' (exclusive) · user-supplied dates, not independently checked.','small'));
   const r=c.report.displayed;card.append(el('p',r.points+' points · '+r.routeSegments+' route features · '+r.airspaces+' airspace features','small'));
   const omissions=el('details');omissions.append(el('summary','Import omissions / limitations'));for(const [k,v] of Object.entries(c.report.rejected||{}))omissions.append(el('p',v+' · '+k,'small'));omissions.append(el('p','No independent verification of completeness, source integrity, dates, availability or clearance.','small'));card.append(omissions);
   const remove=btn('Remove '+name+' local data',()=>removeLocal(code),'quiet');remove.disabled=localBusy||busy||checking;card.append(remove);localPackages.append(card);
  }
  reviewButton.disabled=localBusy||busy||checking||!initialized;saveButton.disabled=reviewButton.disabled||!localPreview;update.disabled=reviewButton.disabled||navigator.onLine===false;
 }
 function checkLocalMeta(c){
  if(!c||!countries.some(x=>x.code===c.country)||typeof c.source!=='string'||!c.source.trim()||c.source.length>180||!['AIXM 5.1','AIXM 5.1.1','AIXM 4.5','GeoJSON'].includes(c.format)||!window.airoAixm.day(c.catalog?.effective)||!window.airoAixm.day(c.catalog?.nextEffective)||c.catalog.effective>=c.catalog.nextEffective||!c.report?.displayed)throw Error('Local package metadata invalid');
  if((Date.parse(c.catalog.nextEffective)-Date.parse(c.catalog.effective))/86400000>366)throw Error('Use an effective window of at most 366 days from the original publication');
 }
 function inputSignature(){return [countrySelect.value,sourceInput.value,effectiveInput.value,untilInput.value,rightsInput.checked,...Array.from(fileInput.files,f=>[f.name,f.size,f.lastModified].join('|'))].join('\n')}
 async function decodeFile(file,xml){
  const bytes=new Uint8Array(await file.arrayBuffer());if(!xml)return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(bytes[0]===255&&bytes[1]===254)return new TextDecoder('utf-16le',{fatal:true}).decode(bytes);
  if(bytes[0]===254&&bytes[1]===255)return new TextDecoder('utf-16be',{fatal:true}).decode(bytes);
  const header=String.fromCharCode(...bytes.slice(0,256)),m=/<\?xml[^?]*encoding\s*=\s*['"]([^'"]+)['"]/i.exec(header),encoding=(m?.[1]||'utf-8').toLowerCase();
  if(['utf-8','utf8'].includes(encoding))return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(['iso-8859-1','latin1'].includes(encoding)){let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return out}
  throw Error('Unsupported source XML encoding: '+encoding);
 }
 async function reviewLocal(){
  if(localBusy||busy||checking)return;
  clearPreview();localBusy=true;renderLocals();let controls=[countrySelect,sourceInput,effectiveInput,untilInput,fileInput,rightsInput];controls.forEach(x=>x.disabled=true);
  try{
   const files=Array.from(fileInput.files),country=countrySelect.value,source=sourceInput.value.trim(),catalog={effective:effectiveInput.value,nextEffective:untilInput.value},signature=inputSignature();
   if(!source||!rightsInput.checked||!files.length||files.length>12||files.some(f=>!f.size||f.size>MAX)||files.reduce((n,f)=>n+f.size,0)>LOCAL_LIMIT)throw Error('Select 1–12 files (40 MB each, 80 MB total), source, dates and confirm permission.');
   if(!window.airoAixm.day(catalog.effective)||!window.airoAixm.day(catalog.nextEffective)||catalog.effective>=catalog.nextEffective||catalog.nextEffective<=TODAY()||(Date.parse(catalog.nextEffective)-Date.parse(catalog.effective))/86400000>366)throw Error('Enter the original publication dates: current or future, maximum 366 days.');
   let format=null,parser=null,combined=[];
   for(const [i,file] of files.entries()){
    localStatus.textContent='Reading '+file.name+' ('+(i+1)+'/'+files.length+')…';await new Promise(r=>setTimeout(r,25));
    const xml=/\.xml$/i.test(file.name),text=await decodeFile(file,xml);let version;
    if(xml){version=window.airoLocalAixm.detect(text);if(format&&format!=='AIXM '+version)throw Error('Do not mix formats or AIXM versions in one package');
     if(!parser)parser=version==='4.5'?window.airoLocal45.makeParser(catalog):window.airoLocalAixm.create(version,catalog);
     format='AIXM '+version;parser.read('all',text);
    }else if(/\.(?:geojson|json)$/i.test(file.name)){
     if(format&&format!=='GeoJSON')throw Error('Do not mix GeoJSON and AIXM in one package');
     format='GeoJSON';for(const f of validateImport(JSON.parse(text)).features)combined.push(f);if(combined.length>50000)throw Error('Package exceeds 50,000 features');
    }else throw Error('Unsupported file extension. Extract ZIP files first.');
   }
   const result=parser?parser.finish():{data:{type:'FeatureCollection',features:combined},report:{input:{},displayed:{points:combined.filter(f=>f.geometry.type==='Point').length,routeSegments:combined.filter(f=>f.geometry.type.includes('LineString')).length,airspaces:combined.filter(f=>f.geometry.type.includes('Polygon')).length},rejected:{'GeoJSON: completeness and original geometry not independently verified':1},unverified:true}};
   const data=validateImport(result.data);
   // Limit total loaded geometry on iPad; never silently truncate a country's data.
   const other=[...locals.values()].filter(c=>c.country!==country).reduce((n,c)=>n+c.data.features.length,0);
   if(other+data.features.length>200000)throw Error('Local device limit of 200,000 imported features reached; remove unused country packages first.');
   const c={country,source,catalog,format,data,report:result.report,saved:new Date().toISOString()};checkLocalMeta(c);
   localPreview={c,signature};const r=c.report.displayed;
   preview.append(el('strong',r.points+' points · '+r.routeSegments+' route features · '+r.airspaces+' airspace features'));
   const omissions=el('details');omissions.append(el('summary','Rejected / unsupported source records'));for(const [k,v] of Object.entries(c.report.rejected||{}))omissions.append(el('p',v+' · '+k,'small'));if(!Object.keys(c.report.rejected||{}).length)omissions.append(el('p','No rejection recorded for supported objects. Completeness is not verified.','small'));preview.append(omissions);
   localStatus.textContent='Review the partial result. '+(catalog.effective>TODAY()?'Future issue: it will stay hidden until the effective date.':'It will be displayed as unverified local data.')+' Original files remain with you.';
  }catch(e){localPreview=null;localStatus.textContent='Review failed: '+e.message;preview.replaceChildren()}
  finally{localBusy=false;controls.forEach(x=>x.disabled=false);renderLocals()}
 }
 async function saveLocal(){
  if(localBusy||busy||checking||!localPreview||inputSignature()!==localPreview.signature){clearPreview();return}
  const c=localPreview.c;if(locals.has(c.country)&&!confirm('Replace the local '+c.country+' package? Other countries, charts and automatic data are kept.'))return;
  localBusy=true;renderLocals();
  try{await geoStore('readwrite',s=>s.put(c,LOCAL_PREFIX+c.country));locals.set(c.country,c);localPreview=null;preview.replaceChildren();fileInput.value='';rightsInput.checked=false;localStatus.textContent='Stored on this device. No data uploaded. Current source and AIRAC status are not independently checked.';repaint()}
  catch(e){localStatus.textContent='Storage failed: '+e.message+'. Previous package is kept.'}
  finally{localBusy=false;renderLocals()}
 }
 async function removeLocal(code){if(localBusy||busy||checking||!locals.has(code)||!confirm('Remove local '+code+' data?'))return;localBusy=true;renderLocals();
  try{await geoStore('readwrite',s=>s.delete(LOCAL_PREFIX+code));locals.delete(code);localStatus.textContent='Local package removed.';repaint()}catch(e){localStatus.textContent='Remove failed: '+e.message}finally{localBusy=false;renderLocals()}}
 async function loadLocals(){
  try{const keys=await geoStore('readonly',s=>s.getAllKeys());for(const k of keys.filter(k=>typeof k==='string'&&k.startsWith(LOCAL_PREFIX))){
   try{const c=await geoStore('readonly',s=>s.get(k));checkLocalMeta(c);if(k!==LOCAL_PREFIX+c.country)throw Error('Country key mismatch');c.data=validateImport(c.data);locals.set(c.country,c)}catch(e){localError='One or more local packages could not be opened.'}
  }}catch(e){localError='Local country storage unavailable.'}
  if(localError)localStatus.textContent=localError;
 }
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
  if(!initialized||busy||localBusy||checking||navigator.onLine===false||(!force&&Date.now()-lastCheck<30*60*1000))return;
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
  if(busy||localBusy||checking||!initialized||navigator.onLine===false)return;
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
   stage(success+' / '+providers.length+' connected country updates completed'+(failed?' · '+failed+' failed':'')+'. Weather refresh requested. Local country packages are not automatically refreshed. AIP / NOTAM not connected.');
  }finally{busy=false;progress.hidden=true;repaint()}
 }
 async function removePackage(s){
  if(!s.current||busy||localBusy||checking||!confirm('Remove locally downloaded '+s.provider.name+' static data? Existing manual imports and charts are kept.'))return;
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
  await loadLocals();initialized=true;notice='Local database checked.';repaint();checkOnly(true);
 }
 window.airoEurope={activeDataset,activeDatasets,checkOnly};
 window.addEventListener('online',()=>{render();checkOnly(true)});
 window.addEventListener('offline',()=>{stage('Offline; source check unavailable.');repaint()});
 setInterval(()=>{repaint();if(!document.hidden)checkOnly()},60000);
 window.addEventListener('focus',()=>{repaint();checkOnly()});
 render();init();
})();
