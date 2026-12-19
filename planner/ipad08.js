'use strict';
// Static iPad build. No backend requests or assertions of official data currency.
const extra=el('div');
extra.innerHTML=`
<dialog id="aip-dialog" class="ring-dialog wide-dialog"><div class="panel-head"><h2>AIP &amp; Charts</h2><button id="aip-close" class="quiet">Close</button></div>
<p class="small">Open the national AIS portal. Import original PDFs only if permitted; the app does not download, validate or update the publications automatically.</p>
<div id="ais-links" class="ais-links"></div>
<h2>European chart catalog</h2><p class="small">Import one authorised chart index for any number of ICAO airports. Charts will be matched to the airports in your flight plan, including alternates. Online links are not offline PDFs.</p><div id="catalog-status" role="status" class="small"></div><label>Licensed chart index (.json)<input id="catalog-file" type="file" accept=".json,application/json"></label><label class="setting-toggle"><input id="catalog-rights" type="checkbox"> I am authorised to use these chart references and any permitted embedded views.</label><div class="actions"><button id="catalog-import">Import chart index</button><button id="catalog-remove" class="quiet">Remove chart index</button><button id="catalog-example" class="quiet">Catalog format</button></div>
<h2>Import an entire AIP archive</h2><p class="small">Select a permitted national AIS ZIP. The EFB indexes recognisable airport chart filenames, and stores the original archive on this device. No uploads to GitHub. Date windows and categories are not independently validated.</p><p><a href="https://aro.lfv.se/Editorial/View/ZIP" target="_blank" rel="noopener noreferrer">Sweden · LFV AIP Offline</a></p>
<label>Source / national AIS and publication label<input id="archive-source" maxlength="180" placeholder="Authority and issue reference"></label>
<div class="two"><label>Issue effective date<input id="archive-from" type="date"></label><label>Next effective date (exclusive)<input id="archive-until" type="date"></label></div>
<label>National AIP ZIP archive<input id="archive-file" type="file" accept=".zip,application/zip"></label>
<label class="setting-toggle"><input id="archive-rights" type="checkbox"> I have checked the publication dates and have permission to store and use these materials locally.</label>
<button id="archive-add">Index &amp; store archive</button><p class="small" id="archive-status" role="status"></p><div id="archive-list"></div>
<h2>Import a single chart for offline use</h2>
<div class="two"><label>ICAO airport<input id="local-icao" maxlength="4" placeholder="ESMS" autocapitalize="characters"></label><label>Category<select id="local-category"><option>Airport / Taxi</option><option>SID</option><option>STAR</option><option>Approach</option><option>SID / STAR</option><option>Other</option></select></label></div>
<label>Original chart title<input id="local-title" maxlength="180" placeholder="As published"></label>
<div class="two"><label>Effective date (from chart)<input type="date" id="local-date"></label><label>Runway (optional)<input id="local-rwy" maxlength="20" placeholder="17 / 35"></label></div>
<label>Source / publication reference<input id="local-source" maxlength="300" placeholder="National AIS / original issue"></label>
<label>Original PDF<input id="local-file" type="file" accept=".pdf,application/pdf"></label>
<label class="setting-toggle"><input id="local-rights" type="checkbox"> I have permission to store this PDF locally.</label>
<button id="local-add">Save PDF on this device</button><p id="local-status" role="status" class="small"></p>
<h2>Stored charts</h2><div id="local-list"></div>
</dialog>
<dialog id="offline-dialog" class="ring-dialog wide-dialog"><div class="panel-head"><h2>Data / Offline</h2><button id="offline-close" class="quiet">Close</button></div>
<p id="offline-detail" role="status"></p><button id="offline-save">Prepare offline app + map database</button>
<p class="small">Bundled map, airports, runways and navaids are reference data, not AIRAC-verified. Downloaded European source packages (where connected), imported GeoJSON and original PDFs use local device storage. Online topographic tiles and AIS portals are not cached. Live METAR/TAF require an internet connection and are not saved offline. NOTAM is not connected. Browser storage can be cleared or evicted.</p>
<button id="offline-import" class="quiet">Import enroute / airspace data</button> <button id="offline-charts" class="quiet">Manage local PDFs</button>
<h2>Display</h2><button id="legal-show" class="quiet">Show full legal notice</button><label>Visual brightness <input type="range" min="35" max="100" step="5" id="display-bright"></label><label class="setting-toggle"><input type="checkbox" id="display-invert"> Invert display</label><p class="small">Changes visual filters only.</p>
</dialog>
<dialog id="fpl-dialog" class="ring-dialog wide-dialog"><div class="panel-head"><h2>Import filed FPL text</h2><button id="fpl-close" class="quiet">Close</button></div><p class="small">Paste the complete ICAO FPL you already have. This does not fetch, file or validate an ATS flight plan; inspect the original.</p><textarea id="fpl-raw" rows="8" placeholder="(FPL-ABC123-IS&#10;-A320/M-...&#10;-ESMS1200&#10;-N0450F350 DCT ...&#10;-EDDF0130-...)"></textarea><label>Or import a text file<input id="fpl-file" type="file" accept=".txt,.fpl,text/plain"></label><button id="fpl-parse">Extract &amp; plot</button><p class="small" id="fpl-status" role="status"></p></dialog>`;
document.body.append(extra);
const chartDB=()=>new Promise((resolve,reject)=>{const r=indexedDB.open('airoperation-chart08',1);r.onupgradeneeded=()=>r.result.createObjectStore('charts',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
async function chartStore(mode,fn){const db=await chartDB();return new Promise((ok,fail)=>{const tx=db.transaction('charts',mode),req=fn(tx.objectStore('charts'));tx.oncomplete=()=>{db.close();ok(req.result)};tx.onabort=tx.onerror=()=>{db.close();fail(tx.error||Error('Chart storage failed'))}})}
const chartUrls=new Map();let localCharts=[],aisSources=[],onlineCatalog=null;
function chartUrl(c){if(!chartUrls.has(c.key))chartUrls.set(c.key,URL.createObjectURL(c.blob));return chartUrls.get(c.key)}
const europeanDirectory='https://www.eurocontrol.int/articles/ais-online';
const eadInfo='https://www.eurocontrol.int/service/european-ais-database';
window.chartSourceLinks=p=>{
 const src=aisSources.find(a=>a[0]===(p.country||'').toUpperCase());
 const result=src?[{title:'National AIS · '+src[2]+' ('+p.code+')',url:src[3]}]:[];
 result.push({title:'EUROCONTROL national AIS directory · '+(p.country||p.code),url:europeanDirectory});
 return result
};
function effectiveNow(c,today){return c.effective<=today&&today<c.validUntil}
function validDate(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===v}
function cleanCatalog(raw){
 if(raw?.format!=='airoperation-chart-catalog-1'||typeof raw.provider!=='string'||!raw.provider.trim()||typeof raw.permission!=='string'||!raw.permission.trim()||!Array.isArray(raw.charts)||raw.charts.length<1||raw.charts.length>25000)throw Error('Use an authorised index with provider, permission and 1–25,000 chart records.');
 const categories=['Airport / Taxi','SID','STAR','Approach','SID / STAR','Other'];const used=new Set();
 const charts=raw.charts.map((c,i)=>{
  if(!c||typeof c.icao!=='string'||!/^([A-Z]{4})$/.test(c.icao.toUpperCase())||typeof c.name!=='string'||!c.name.trim()||!categories.includes(c.category)||!validDate(c.effective)||!validDate(c.validUntil)||c.validUntil<=c.effective||typeof c.url!=='string')throw Error('Invalid chart metadata in row '+(i+1));
  let u;try{u=new URL(c.url)}catch{throw Error('Invalid link in row '+(i+1))}if(u.protocol!=='https:'||u.username||u.password)throw Error('Only credential-free HTTPS source URLs are supported.');
  const signature=[c.icao.toUpperCase(),c.category,c.name,u.href,c.effective,c.validUntil].join('|');if(used.has(signature))throw Error('Duplicate chart in row '+(i+1));used.add(signature);
  return {icao:c.icao.toUpperCase(),name:c.name.trim().slice(0,180),category:c.category,rwy:String(c.rwy||'').slice(0,40),effective:c.effective,validUntil:c.validUntil,href:u.href,source:raw.provider.slice(0,200),origin:'online',embed:c.embed===true}
 });
 return {provider:raw.provider.trim().slice(0,300),permission:raw.permission.trim().slice(0,1000),charts};
}
const catalogDB=()=>new Promise((resolve,reject)=>{const r=indexedDB.open('airoperation-catalog082',1);r.onupgradeneeded=()=>r.result.createObjectStore('catalogs');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
async function catalogStore(mode,fn){const db=await catalogDB();return new Promise((ok,fail)=>{const t=db.transaction('catalogs',mode),req=fn(t.objectStore('catalogs'));t.oncomplete=()=>{db.close();ok(req.result)};t.onabort=t.onerror=()=>{db.close();fail(t.error||Error('Catalog storage failed'))}})}
async function catalogKey(c){const data=new TextEncoder().encode([c.icao,c.category,c.name,c.href,c.effective,c.validUntil].join('|'));const hash=await crypto.subtle.digest('SHA-256',data);return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')}
function catalogStatus(){
 if(!onlineCatalog){$('catalog-status').textContent='No authorised index connected. National AIS links are available; no chart downloads are automatic.';return}
 const today=new Date().toISOString().slice(0,10),current=onlineCatalog.charts.filter(c=>effectiveNow(c,today));
 $('catalog-status').textContent=onlineCatalog.provider+' · '+current.length+' date-window matches / '+onlineCatalog.charts.length+' online chart references · '+new Set(current.map(c=>c.icao)).size+' airports. Dates supplied by provider; not independently validated.';
}
window.localChartIndex=async ordered=>{
 localCharts=await chartStore('readonly',s=>s.getAll());const index={},today=new Date().toISOString().slice(0,10);const arch=typeof window.archiveChartIndex==='function'?await window.archiveChartIndex(ordered,today):{};
 for(const [,p] of ordered){
  const fromArchive=arch[p.code]||[];const list=localCharts.filter(c=>c.icao===p.code),links=(onlineCatalog?.charts||[]).filter(c=>c.icao===p.code&&effectiveNow(c,today));
  index[p.code]={ready:list.length+links.length+fromArchive.length>0,charts:[...list.map(c=>({...c,blob:undefined,href:chartUrl(c),origin:'local'})),...fromArchive,...links],localCount:list.length+fromArchive.length,onlineCount:links.length,effective:'Imported; verify source currency',info:window.chartSourceLinks(p)}
 }
 return index;
};
$('catalog-import').onclick=async()=>{const b=$('catalog-import');b.disabled=true;try{
 const file=$('catalog-file').files[0];if(!file||file.size>30*1024*1024||!$('catalog-rights').checked)throw Error('Select an index up to 30 MB and confirm rights.');
 const catalog=cleanCatalog(JSON.parse(await file.text()));for(const c of catalog.charts)c.key=await catalogKey(c);
 await catalogStore('readwrite',s=>s.put(catalog,'active'));onlineCatalog=catalog;catalogStatus();$('catalog-file').value='';$('catalog-rights').checked=false;await renderFlightCharts()
 }catch(e){$('catalog-status').textContent='Import failed: '+e.message}finally{b.disabled=false}};
$('catalog-remove').onclick=async()=>{if(!confirm('Remove the online chart index? Local PDFs are not removed.'))return;try{await catalogStore('readwrite',s=>s.delete('active'));onlineCatalog=null;catalogStatus();await renderFlightCharts()}catch(e){$('catalog-status').textContent=e.message}};
$('catalog-example').onclick=()=>{const schema={format:'airoperation-chart-catalog-1',provider:'Name of authorised data provider',permission:'Licence or authorisation reference',charts:[{icao:'XXXX',name:'Original title',category:'Approach',rwy:'',effective:'YYYY-MM-DD',validUntil:'YYYY-MM-DD',url:'https://example.invalid/original.pdf',embed:false}]};const u=URL.createObjectURL(new Blob([JSON.stringify(schema,null,2)],{type:'application/json'}));const a=el('a');a.href=u;a.download='chart-catalog-format-example.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
catalogStore('readonly',s=>s.get('active')).then(c=>{onlineCatalog=c||null;catalogStatus();renderFlightCharts()}).catch(()=>{$('catalog-status').textContent='Catalog storage unavailable.'});
catalogStatus();
function renderChartList(){const list=$('local-list');list.replaceChildren();if(!localCharts.length)list.append(el('p','No PDFs stored.','small'));for(const c of localCharts){const r=el('div',undefined,'stored-chart');const details=el('div');details.append(el('strong',c.icao+' · '+c.name),el('p',c.category+' · effective '+c.effective+' · '+c.source+' · '+Math.ceil(c.blob.size/1024)+' KB','small'));const a=el('a','Open PDF');a.href=chartUrl(c);a.target='_blank';a.rel='noopener';const remove=btn('Remove',async()=>{if(!confirm('Remove local PDF?'))return;try{await chartStore('readwrite',s=>s.delete(c.key));if(chartUrls.has(c.key)){URL.revokeObjectURL(chartUrls.get(c.key));chartUrls.delete(c.key)}await refreshLocal();$('local-status').textContent='PDF removed.'}catch(e){$('local-status').textContent=e.message}},'quiet');r.append(details,a,remove);list.append(r)}}
async function refreshLocal(){localCharts=await chartStore('readonly',s=>s.getAll());renderChartList();await renderFlightCharts()}
window.openAipLibrary=async code=>{if(code)$('local-icao').value=code;else if(!($('local-icao').value)&&plan.airports.dep)$('local-icao').value=plan.airports.dep.code;$('aip-dialog').showModal();try{await refreshLocal()}catch(e){$('local-status').textContent='Local storage unavailable: '+e.message}};
$('aip-open').onclick=()=>window.openAipLibrary();$('aip-close').onclick=()=>$('aip-dialog').close();
fetch('./planner/sources.json').then(r=>r.json()).then(data=>{aisSources=data;const box=$('ais-links');for(const [cc,country,authority,url] of data){const a=el('a',country+' · '+authority);a.href=url;a.target='_blank';a.rel='noopener';box.append(a)}for(const [title,url] of [['All countries · EUROCONTROL AIS directory',europeanDirectory],['EAD information · licensed data connection',eadInfo]]){const a=el('a',title);a.href=url;a.target='_blank';a.rel='noopener';box.append(a)}renderFlightCharts()}).catch(()=>{$('ais-links').textContent='Source directory unavailable. Check your official AIS portal.'});
$('local-add').onclick=async()=>{const b=$('local-add');b.disabled=true;try{
 const icao=$('local-icao').value.toUpperCase().trim(),name=$('local-title').value.trim(),effective=$('local-date').value,source=$('local-source').value.trim(),blob=$('local-file').files[0],category=$('local-category').value,rwy=$('local-rwy').value.trim().toUpperCase();
 if(!/^[A-Z]{4}$/.test(icao)||!name||!effective||!source||!blob||!$('local-rights').checked)throw Error('Enter airport, title, source and effective date, select the PDF and confirm permission.');
 if(blob.size>40*1024*1024||!(await blob.slice(0,5).text()).startsWith('%PDF-'))throw Error('Choose a valid PDF up to 40 MB.');
 const key=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
 await chartStore('readwrite',s=>s.put({key,icao,name,effective,source,category,rwy,blob:new Blob([blob],{type:'application/pdf'})}));$('local-status').textContent='Stored locally. Verify issue and currency before use.';$('local-file').value='';$('local-title').value='';$('local-rights').checked=false;await refreshLocal();
 }catch(e){$('local-status').textContent='Import failed: '+e.message}finally{b.disabled=false}};
$('import-fpl').onclick=()=>{$('fpl-raw').value=plan.fplRaw||'';$('fpl-dialog').showModal()};$('fpl-close').onclick=()=>$('fpl-dialog').close();
$('fpl-file').onchange=async()=>{const f=$('fpl-file').files[0];if(f&&f.size<100000)$('fpl-raw').value=await f.text();else $('fpl-status').textContent='Select a text file up to 100 KB.'};
function extractFpl(raw){const p=raw.trim().replace(/^\(/,'').replace(/\)$/,'').split(/\s*-\s*/);if(p.length<8||p[0].toUpperCase()!=='FPL')throw Error('Expected complete ICAO FPL.');const dep=p[5].trim().match(/^([A-Z]{4})\d{4}$/i),dest=p[7].trim().match(/^([A-Z]{4})\d{4}(?:\s|$)/i);if(!dep||!dest)throw Error('Departure/destination format not recognised.');const r=p[6].trim().toUpperCase();const route=r.replace(/^(?:[NKM]\d{3,4})(?:[FASM]\d{3,4}|VFR)(?:\s+|$)/,'');if(!route||route.length>4000)throw Error('No supported route text.');return {dep:dep[1].toUpperCase(),dest:dest[1].toUpperCase(),ident:p[1].slice(0,24),route}}
$('fpl-parse').onclick=()=>{try{if(!ready)throw Error('Map database not ready.');const f=extractFpl($('fpl-raw').value);const a=exactFix(f.dep,airports),b=exactFix(f.dest,airports);if(!a||!b)throw Error('Departure or destination not uniquely located in local directory. Enter manually.');if(!confirm('Replace the current flight setup with extracted fields? Save the existing plan first.'))return;plan=empty();plan.flight=f.ident;plan.airports.dep=a;plan.airports.dest=b;plan.routeText=f.route;plan.fplRaw=$('fpl-raw').value.slice(0,100000);$('flightid').value=plan.flight;routeDraftPlan=null;change();fitPlan();$('fpl-dialog').close();$('route-result').textContent+=' · Imported text; check original FPL.'}catch(e){$('fpl-status').textContent=e.message}};
// Topographic tiles are online-only. Never simulate terrain or elevations.
map.createPane('terrainGeo');map.getPane('terrainGeo').style.zIndex=225;
const topo=L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',{pane:'terrainGeo',maxNativeZoom:15,maxZoom:15,attribution:'© OpenStreetMap contributors, SRTM | © OpenTopoMap (CC-BY-SA)'});
let terrain=false;const terrainNotice=el('div','','terrain-notice');terrainNotice.hidden=true;$('map').parentElement.append(terrainNotice);
function terrainMessage(t){terrainNotice.textContent=t;terrainNotice.hidden=!terrain}
$('terrain-toggle').onclick=()=>{terrain=!terrain;$('terrain-toggle').setAttribute('aria-pressed',String(terrain));if(terrain){topo.addTo(map);terrainMessage('Online topographic reference · NOT terrain clearance')}else{map.removeLayer(topo);terrainNotice.hidden=true}};
topo.on('tileerror',()=>{if(terrain)terrainMessage('Some terrain tiles unavailable · reference map underneath')});
const offlineFiles='airoperation-09-0-beta5-20261219';
async function offlineStatus(){let ok=false;try{ok='caches'in window&&await caches.has(offlineFiles)&&!!(await (await caches.open(offlineFiles)).match(new URL('./planner/world.json',location.href)))}catch{}const msg=ok?'Offline app and bundled map files cached on this device.':('Offline cache not confirmed. Open Data / Offline to prepare it.');$('offline-state').textContent=ok?'· Local map cache ready':'· Offline not confirmed';$('offline-detail').textContent=msg}
$('settings-open').onclick=()=>{$('offline-dialog').showModal();offlineStatus();const s=window.airoDisplay.read();$('display-bright').value=s.brightness||100;$('display-invert').checked=!!s.invert};
$('offline-close').onclick=()=>$('offline-dialog').close();$('offline-charts').onclick=()=>{$('offline-dialog').close();window.openAipLibrary()};$('offline-import').onclick=()=>{$('offline-dialog').close();$('open-layer-import').click()};
$('display-bright').oninput=$('display-invert').onchange=()=>window.airoDisplay.save({...window.airoDisplay.read(),brightness:Number($('display-bright').value),invert:$('display-invert').checked});
$('offline-save').onclick=async()=>{const b=$('offline-save');b.disabled=true;$('offline-detail').textContent='Preparing local app and map files…';try{if(!('serviceWorker'in navigator))throw Error('Offline installation requires HTTPS or localhost.');await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;await offlineStatus();if(navigator.storage?.persist)await navigator.storage.persist().catch(()=>false)}catch(e){$('offline-detail').textContent='Offline setup failed: '+e.message}finally{b.disabled=false}};
offlineStatus();if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(offlineStatus).catch(()=>{});
refreshLocal().catch(()=>{});

// The long notice can be dismissed; the persistent prototype warning remains.
const legalKey='airoperation-legal-082';
function renderLegal(hide){
 document.body.classList.toggle('legal-dismissed',hide);
 if(typeof map!=='undefined')setTimeout(()=>map.invalidateSize(),120);
}
let legalHidden=false;try{legalHidden=localStorage.getItem(legalKey)==='understood'}catch{}
renderLegal(legalHidden);
$('legal-ack').onclick=()=>{try{localStorage.setItem(legalKey,'understood')}catch{}renderLegal(true)};
$('legal-show').onclick=()=>{try{localStorage.removeItem(legalKey)}catch{}renderLegal(false);$('offline-dialog').close()};
