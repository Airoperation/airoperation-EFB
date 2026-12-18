'use strict';
// Static iPad build. No backend requests or assertions of official data currency.
const extra=el('div');
extra.innerHTML=`
<dialog id="aip-dialog" class="ring-dialog wide-dialog"><div class="panel-head"><h2>AIP &amp; Charts</h2><button id="aip-close" class="quiet">Close</button></div>
<p class="small">Open the national AIS portal. Import original PDFs only if permitted; the app does not download, validate or update the publications automatically.</p>
<div id="ais-links" class="ais-links"></div>
<h2>Import chart for offline use</h2>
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
<p class="small">Bundled map, airports, runways and navaids are reference data, not AIRAC-verified. Imported GeoJSON and original PDFs use local device storage. Online topographic tiles, AIS portals, METAR/TAF and NOTAM are not cached. Browser storage can be cleared or evicted.</p>
<button id="offline-import" class="quiet">Import enroute / airspace data</button> <button id="offline-charts" class="quiet">Manage local PDFs</button>
<h2>Display</h2><label>Visual brightness <input type="range" min="35" max="100" step="5" id="display-bright"></label><label class="setting-toggle"><input type="checkbox" id="display-invert"> Invert display</label><p class="small">Changes visual filters only.</p>
</dialog>
<dialog id="fpl-dialog" class="ring-dialog wide-dialog"><div class="panel-head"><h2>Import filed FPL text</h2><button id="fpl-close" class="quiet">Close</button></div><p class="small">Paste the complete ICAO FPL you already have. This does not fetch, file or validate an ATS flight plan; inspect the original.</p><textarea id="fpl-raw" rows="8" placeholder="(FPL-ABC123-IS&#10;-A320/M-...&#10;-ESMS1200&#10;-N0450F350 DCT ...&#10;-EDDF0130-...)"></textarea><label>Or import a text file<input id="fpl-file" type="file" accept=".txt,.fpl,text/plain"></label><button id="fpl-parse">Extract &amp; plot</button><p class="small" id="fpl-status" role="status"></p></dialog>`;
document.body.append(extra);
const chartDB=()=>new Promise((resolve,reject)=>{const r=indexedDB.open('airoperation-chart08',1);r.onupgradeneeded=()=>r.result.createObjectStore('charts',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
async function chartStore(mode,fn){const db=await chartDB();return new Promise((ok,fail)=>{const tx=db.transaction('charts',mode),req=fn(tx.objectStore('charts'));tx.oncomplete=()=>{db.close();ok(req.result)};tx.onabort=tx.onerror=()=>{db.close();fail(tx.error||Error('Chart storage failed'))}})}
const chartUrls=new Map();let localCharts=[],aisSources=[];
function chartUrl(c){if(!chartUrls.has(c.key))chartUrls.set(c.key,URL.createObjectURL(c.blob));return chartUrls.get(c.key)}
window.localChartIndex=async ordered=>{
 localCharts=await chartStore('readonly',s=>s.getAll());const index={};
 for(const [,p] of ordered){const list=localCharts.filter(c=>c.icao===p.code);const source=aisSources.find(a=>a[0]===(p.country||'').toUpperCase());index[p.code]={ready:list.length>0,charts:list.map(c=>({...c,blob:undefined,href:chartUrl(c)})),effective:'User-imported; check validity',info:source?[{title:source[2]+' · original AIS portal',url:source[3]}]:[]}}
 return index;
};
function renderChartList(){const list=$('local-list');list.replaceChildren();if(!localCharts.length)list.append(el('p','No PDFs stored.','small'));for(const c of localCharts){const r=el('div',undefined,'stored-chart');const details=el('div');details.append(el('strong',c.icao+' · '+c.name),el('p',c.category+' · effective '+c.effective+' · '+c.source+' · '+Math.ceil(c.blob.size/1024)+' KB','small'));const a=el('a','Open PDF');a.href=chartUrl(c);a.target='_blank';a.rel='noopener';const remove=btn('Remove',async()=>{if(!confirm('Remove local PDF?'))return;try{await chartStore('readwrite',s=>s.delete(c.key));if(chartUrls.has(c.key)){URL.revokeObjectURL(chartUrls.get(c.key));chartUrls.delete(c.key)}await refreshLocal();$('local-status').textContent='PDF removed.'}catch(e){$('local-status').textContent=e.message}},'quiet');r.append(details,a,remove);list.append(r)}}
async function refreshLocal(){localCharts=await chartStore('readonly',s=>s.getAll());renderChartList();await renderFlightCharts()}
window.openAipLibrary=async code=>{if(code)$('local-icao').value=code;else if(!($('local-icao').value)&&plan.airports.dep)$('local-icao').value=plan.airports.dep.code;$('aip-dialog').showModal();try{await refreshLocal()}catch(e){$('local-status').textContent='Local storage unavailable: '+e.message}};
$('aip-open').onclick=()=>window.openAipLibrary();$('aip-close').onclick=()=>$('aip-dialog').close();
fetch('./planner/sources.json').then(r=>r.json()).then(data=>{aisSources=data;const box=$('ais-links');for(const [cc,country,authority,url] of data){const a=el('a',country+' · '+authority);a.href=url;a.target='_blank';a.rel='noopener';box.append(a)}renderFlightCharts()}).catch(()=>{$('ais-links').textContent='Source directory unavailable. Check your official AIS portal.'});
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
const offlineFiles='airoperation-08-20261218';
async function offlineStatus(){let ok=false;try{ok='caches'in window&&await caches.has(offlineFiles)&&!!(await (await caches.open(offlineFiles)).match(new URL('./planner/world.json',location.href)))}catch{}const msg=ok?'Offline app and bundled map files cached on this device.':('Offline cache not confirmed. Open Data / Offline to prepare it.');$('offline-state').textContent=ok?'· Local map cache ready':'· Offline not confirmed';$('offline-detail').textContent=msg}
$('settings-open').onclick=()=>{$('offline-dialog').showModal();offlineStatus();const s=window.airoDisplay.read();$('display-bright').value=s.brightness||100;$('display-invert').checked=!!s.invert};
$('offline-close').onclick=()=>$('offline-dialog').close();$('offline-charts').onclick=()=>{$('offline-dialog').close();window.openAipLibrary()};$('offline-import').onclick=()=>{$('offline-dialog').close();$('open-layer-import').click()};
$('display-bright').oninput=$('display-invert').onchange=()=>window.airoDisplay.save({...window.airoDisplay.read(),brightness:Number($('display-bright').value),invert:$('display-invert').checked});
$('offline-save').onclick=async()=>{const b=$('offline-save');b.disabled=true;$('offline-detail').textContent='Preparing local app and map files…';try{if(!('serviceWorker'in navigator))throw Error('Offline installation requires HTTPS or localhost.');await navigator.serviceWorker.register('./sw.js');await navigator.serviceWorker.ready;await offlineStatus();if(navigator.storage?.persist)await navigator.storage.persist().catch(()=>false)}catch(e){$('offline-detail').textContent='Offline setup failed: '+e.message}finally{b.disabled=false}};
offlineStatus();if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').then(()=>navigator.serviceWorker.ready).then(offlineStatus).catch(()=>{});
refreshLocal().catch(()=>{});
