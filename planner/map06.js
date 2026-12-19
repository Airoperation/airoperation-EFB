'use strict';
// Map presentation and quick access. All map data remain non-validated.
const themes={
 dark:{sea:'#152e45',land:'#405950',border:'#74867b',lake:'#20506b'},
 day:{sea:'#b9dbe8',land:'#e0e1ce',border:'#a2ac93',lake:'#add0e0'},
 night:{sea:'#111b24',land:'#282f31',border:'#4b5454',lake:'#16252e'}
};
let theme='dark',lakeLayer=null,placeData=[],cityLayer=L.layerGroup().addTo(map);
try{const t=localStorage.getItem('airo-map-theme-06');if(themes[t])theme=t}catch{}
function applyMapTheme(){
 const t=themes[theme];document.body.dataset.mapTheme=theme;$('map').style.background=t.sea;$('theme-toggle').textContent=theme[0].toUpperCase()+theme.slice(1);
 if(worldLayer)worldLayer.setStyle({color:t.border,fillColor:t.land,weight:.8,stroke:$('layer-borders').checked,fillOpacity:1});
 if(lakeLayer)lakeLayer.setStyle({color:t.lake,fillColor:t.lake,weight:.5,fillOpacity:1});
 drawCities();if(typeof drawRunways==='function')drawRunways();
}
$('theme-toggle').onclick=()=>{theme=Object.keys(themes)[(Object.keys(themes).indexOf(theme)+1)%3];try{localStorage.setItem('airo-map-theme-06',theme)}catch{}applyMapTheme()};
function drawCities(){
 cityLayer.clearLayers();if(!$('layer-places').checked)return;
 const b=map.getBounds(),z=map.getZoom();
 for(const p of placeData){if(!b.contains([p.lat,p.lon])||z<5&&!p.capital||z<6&&!p.capital&&p.pop<600000||z<7&&!p.capital&&p.pop<180000)continue;
  const div=el('span',p.name,'city-text');L.marker([p.lat,p.lon],{pane:'cityGeo',interactive:false,keyboard:false,icon:L.divIcon({className:'city-icon',html:div,iconSize:[0,0],iconAnchor:[0,0]})}).addTo(cityLayer);
 }
}
fetch('./planner/places.json').then(r=>r.json()).then(data=>{placeData=data;drawCities()}).catch(()=>{});
fetch('./planner/lakes.json').then(r=>r.json()).then(data=>{lakeLayer=L.geoJSON(data,{pane:'lakeGeo',interactive:false}).addTo(map);applyMapTheme()}).catch(()=>{});
map.on('moveend',drawCities);
$('layer-places').onchange=drawCities;
function formatDMS(x,isLat){const hemi=isLat?(x<0?'S':'N'):(x<0?'W':'E');let sec=Math.round(Math.abs(x)*3600);const deg=Math.floor(sec/3600),min=Math.floor(sec%3600/60);return hemi+String(deg).padStart(isLat?2:3,'0')+'°'+String(min).padStart(2,'0')+'′'+String(sec%60).padStart(2,'0')+'″'}
function coordinateText(p){return formatDMS(p.lat,true)+' '+formatDMS(p.lon,false)}
function frequencyText(p){const f=Number(p.frequency_khz);if(p.type.startsWith('NDB'))return f>0?f+' kHz':'';if(p.type==='TACAN')return (p.dme_channel?'CH '+p.dme_channel:'TACAN')+(f>0?' · '+(f/1000).toFixed(2)+' MHz paired':'');if(p.type==='DME'&&p.dme_channel)return 'CH '+p.dme_channel+(f>0?' · '+(f/1000).toFixed(2)+' MHz':'');return f>0?(f/1000).toFixed(2)+' MHz':p.dme_channel?'CH '+p.dme_channel:''}
function navSymbol(p,group,z){
 const marker=L.marker([p.lat,p.lon],{icon:L.divIcon({className:'nav-symbol '+group,html:'<span></span>',iconSize:[14,14],iconAnchor:[7,7]})});
 const label=el('span',p.code);if($('show-frequencies').checked){label.append(el('br'),el('span',frequencyText(p)||'Freq. unknown','nav-annotation'))}if($('show-coordinates').checked){label.append(el('br'),el('span',coordinateText(p),'nav-annotation'))}
 marker.bindTooltip(label,{permanent:z>=7||$('show-frequencies').checked||$('show-coordinates').checked,direction:'top',offset:[0,-6],className:'nav-label'});
 marker.on('contextmenu',()=>openRingDialog(p));return marker
}
function airportSymbol(p,z){const permanent=z>=6&&p.type==='large_airport'||z>=8&&p.type==='medium_airport'||z>=10;const marker=labelMarker(p,document.body.dataset.mapTheme==='day'?'#345e76':'#b6d6df',p.type==='large_airport'?5:3,permanent);return marker}
for(const id of ['show-frequencies','show-coordinates'])$(id).onchange=drawLayers;
function toggleLayers(show){$('map-layer-panel').hidden=!show;$('layer-toggle').setAttribute('aria-expanded',String(show));$('layer-toggle').classList.toggle('selected',show)}
$('layer-toggle').onclick=()=>toggleLayers($('map-layer-panel').hidden);$('layer-close').onclick=()=>toggleLayers(false);
$('map-home').onclick=()=>map.setView([54,13],5);

// Contextual radius tool, available from map, airport, and navaid.
let ringTarget=null,pendingRadii=new Set(),ringMode=false,moveIndex=null;
const presets=[25,50,100,150,200,300,500,1000,2000];
function drawPresets(){
 const box=$('ring-presets');box.replaceChildren();
 for(const nm of [...new Set([...presets,...pendingRadii])].sort((a,b)=>a-b)){const b=btn(nm+' NM',()=>{if(pendingRadii.has(nm))pendingRadii.delete(nm);else pendingRadii.add(nm);drawPresets()},'ring-choice'+(pendingRadii.has(nm)?' chosen-ring':''));b.setAttribute('aria-pressed',String(pendingRadii.has(nm)));box.append(b)}
}
function openRingDialog(p){if(!validPoint(p))return;map.closePopup();ringTarget={...p};pendingRadii=new Set([100,200,300]);$('ring-target').textContent=p.code+' · '+coordinateText(p);$('ring-custom').value='';$('ring-dialog-status').textContent='Select radii. Planning aid only.';drawPresets();if(!$('ring-dialog').open)$('ring-dialog').showModal()}
function mapPoint(ll){return{id:'map-'+ll.lat.toFixed(5)+'-'+ll.lng.toFixed(5),code:'MAP',name:'Map position',type:'manual',country:'—',lat:ll.lat,lon:((ll.lng+180)%360+360)%360-180,source:'User'}}
$('ring-custom-add').onclick=()=>{const v=Number($('ring-custom').value);if(!Number.isFinite(v)||v<=0||v>2000){$('ring-dialog-status').textContent='Enter a radius greater than 0 and up to 2000 NM.';return}pendingRadii.add(v);$('ring-custom').value='';drawPresets()};
$('ring-confirm').onclick=()=>{if(!ringTarget||!pendingRadii.size){$('ring-dialog-status').textContent='Select at least one radius.';return}const col=$('ring-color').value;for(const nm of pendingRadii){if(plan.rings.length>=100)break;if(!plan.rings.some(r=>r.nm===nm&&r.point.lat===ringTarget.lat&&r.point.lon===ringTarget.lon))plan.rings.push({point:{...ringTarget},nm,color:col,hidden:false})}$('ring-dialog').close();change();fitPlan()};
function ringToggle(flag){ringMode=flag;$('ring-tool').classList.toggle('selected',flag);$('ring-tool').textContent=flag?'Cancel':'Rings';$('map').classList.toggle('ring-mode',flag);if(flag)status('Tap a map position for ring centre.')}
$('ring-tool').onclick=()=>{moveIndex=null;ringToggle(!ringMode)};
function startRingMove(i){moveIndex=i;ringToggle(true);status('Tap the new centre of the selected ring.')}
map.on('click',ev=>{if(typeof drawing!=='undefined'&&drawing)return;if(!ringMode)return;const p=mapPoint(ev.latlng);if(moveIndex!==null&&plan.rings[moveIndex]){plan.rings[moveIndex].point=p;moveIndex=null;ringToggle(false);change();fitPlan();return}ringToggle(false);openRingDialog(p)});
map.on('contextmenu',ev=>{if(typeof drawing!=='undefined'&&drawing)return;ringToggle(false);openRingDialog(mapPoint(ev.latlng))});

// Chart workspace stays on the main screen. No external PDF caching.
let chartActive=null;
function renderFlightRibbon(ordered){
 const ribbon=$('flight-ribbon');ribbon.replaceChildren();
 if(!ordered.length){ribbon.append(el('span','Select flight airports to build your chart collection.','small'));return}
 for(const [role,p] of ordered){
  const card=btn('',()=>openChartWorkspace(p,'All'),'flight-chip');
  card.append(el('small',role),el('strong',p.code+(p.iata?' / '+p.iata:'')));
  ribbon.append(card);
 }
}
function morseText(s){const codes=['.-','-...','-.-.','-..','.','..-.','--.','....','..','.---','-.-','.-..','--','-.','---','.--.','--.-','.-.','...','-','..-','...-','.--','-..-','-.--','--..'];const digits=['-----','.----','..---','...--','....-','.....','-....','--...','---..','----.'];return [...s.toUpperCase()].map(c=>/[A-Z]/.test(c)?codes[c.charCodeAt(0)-65]:/[0-9]/.test(c)?digits[Number(c)]:'?').join(' ')}
const lsKeys=['aircraft','source','dow','zfw','tow','lw','cg','trim','notes'];
let lsRecord=null;
function lsDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open('airoperation-local-documents-06',1);req.onupgradeneeded=()=>req.result.createObjectStore('loadsheets');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function lsRequest(mode,act){const db=await lsDB();return new Promise((resolve,reject)=>{const t=db.transaction('loadsheets',mode);const r=act(t.objectStore('loadsheets'));t.oncomplete=()=>{db.close();resolve(r.result)};t.onerror=()=>{db.close();reject(t.error)};t.onabort=()=>{db.close();reject(t.error||Error('Transaction aborted'))}})}
function lsUI(){for(const id of ['ls-view','ls-remove'])$(id).disabled=!lsRecord;$('ls-status').textContent=lsRecord?'Attached: '+lsRecord.name+' · local PDF, not validated.':'No PDF attached.'}
$('loadsheet-open').onclick=async()=>{for(const k of lsKeys)$('ls-'+k).value=plan.loadsheet[k]||'';lsRecord=null;lsUI();$('loadsheet-dialog').showModal();try{lsRecord=await lsRequest('readonly',s=>s.get(plan.docId));lsUI()}catch(e){$('ls-status').textContent='Local PDF storage unavailable: '+e.message}};
$('ls-save').onclick=()=>{for(const k of lsKeys)plan.loadsheet[k]=$('ls-'+k).value.slice(0,1000);save();$('ls-status').textContent='Reference values saved. Not calculated or verified.'};
$('ls-file').onchange=async()=>{const f=$('ls-file').files[0];if(!f)return;try{if(f.size>25*1024*1024||!(await f.slice(0,5).text()).startsWith('%PDF'))throw Error('Choose a PDF up to 25 MB.');const key=plan.docId,record={name:f.name,blob:f,saved:new Date().toISOString()};await lsRequest('readwrite',s=>s.put(record,key));lsRecord=record;save();lsUI()}catch(e){$('ls-status').textContent='Attachment not saved: '+e.message}finally{$('ls-file').value=''}};
$('ls-view').onclick=()=>{if(!lsRecord)return;const u=URL.createObjectURL(lsRecord.blob);window.open(u,'_blank','noopener');setTimeout(()=>URL.revokeObjectURL(u),60000)};
$('ls-remove').onclick=async()=>{if(!confirm('Remove the attached local PDF?'))return;try{await lsRequest('readwrite',s=>s.delete(plan.docId));lsRecord=null;lsUI()}catch(e){$('ls-status').textContent='Remove failed: '+e.message}};
