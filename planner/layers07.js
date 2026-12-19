'use strict';
// Imported WGS84 geometry; never infer operational availability.
const importRoutes=L.layerGroup().addTo(map),importAirspace=L.layerGroup().addTo(map),importFixLayer=L.layerGroup().addTo(map),advisoryLayer=L.layerGroup().addTo(map),maritimeLayer=L.layerGroup().addTo(map);
let imported=null,maritime=null,importedFixes=[],advisory=null;
function geoDB(){return new Promise((ok,fail)=>{const r=indexedDB.open('airoperation-geo07',1);r.onupgradeneeded=()=>r.result.createObjectStore('datasets');r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)})}
async function geoStore(mode,fn){const db=await geoDB();return new Promise((ok,fail)=>{const tx=db.transaction('datasets',mode),r=fn(tx.objectStore('datasets'));tx.oncomplete=()=>{db.close();ok(r.result)};tx.onerror=()=>{db.close();fail(tx.error)};tx.onabort=()=>{db.close();fail(tx.error||Error('Transaction aborted'))}})}
function validateImport(data){
 if(data?.type!=='FeatureCollection'||!Array.isArray(data.features)||!data.features.length||data.features.length>50000)throw Error('Use a GeoJSON FeatureCollection with 1–50,000 features.');
 let count=0;const pos=c=>{if(!Array.isArray(c)||c.length<2||!Number.isFinite(c[0])||!Number.isFinite(c[1])||Math.abs(c[0])>180||Math.abs(c[1])>85||++count>1000000)throw Error('Invalid or excessively large WGS84 geometry.');return c.slice(0,2)};
 const lines=(x,min)=>{if(!Array.isArray(x)||x.length<min)throw Error('Incomplete geometry');return x.map(pos)};
 const ring=x=>{const a=lines(x,4);if(a[0][0]!==a.at(-1)[0]||a[0][1]!==a.at(-1)[1])throw Error('Polygon ring not closed');return a};
 const poly=x=>{if(!Array.isArray(x)||!x.length)throw Error('Empty polygon');return x.map(ring)};
 return {type:'FeatureCollection',features:data.features.map(f=>{
  const g=f?.geometry,p=f?.properties||{};if(f?.type!=='Feature'||!g)throw Error('Feature geometry missing');let coordinates;
  switch(g.type){case 'LineString':coordinates=lines(g.coordinates,2);break;case 'MultiLineString':coordinates=g.coordinates.map(x=>lines(x,2));break;case 'Polygon':coordinates=poly(g.coordinates);break;case 'MultiPolygon':coordinates=g.coordinates.map(poly);break;case 'Point':coordinates=pos(g.coordinates);break;default:throw Error('Only route lines, airspace polygons and waypoint points are supported.')}
  if(!coordinates.length)throw Error('Empty geometry');
  const props={};for(const k of ['name','identifier','route','type','class','lower','upper','description','source','effective'])if(typeof p[k]==='string'||typeof p[k]==='number')props[k]=String(p[k]).slice(0,4000);
  return {type:'Feature',properties:props,geometry:{type:g.type,coordinates}};
 })};
}
function featureName(f){return f.properties.identifier||f.properties.route||f.properties.name||'Unnamed feature'}
function activeImportedDatasets(){
 const europe=window.airoEurope?.activeDataset?.();
 return [...(imported?[{...imported,key:'manual'}]:[]),...(europe?[europe]:[])];
}
let importedMarkers=[];
function updateLayerCoverage(){
 const datasets=activeImportedDatasets(),f=datasets.flatMap(x=>x.data.features);
 const r=f.filter(f=>f.geometry.type.includes('LineString')).length,a=f.filter(f=>f.geometry.type.includes('Polygon')).length;
 const de=datasets.find(x=>x.key==='dfs-de');
 $('coverage-status').textContent='Routes: '+(r?r+' line features':'not loaded')+' · Airspace: '+(a?a+' areas':'not loaded')+' · '+(de?'Germany partial · not all airspace shown · ':'')+'not validated';
 $('import-layer-status').textContent=datasets.length?datasets.map(x=>x.file+' · effective '+x.date).join(' / ')+' · partial, not verified.':'No enroute dataset imported.';
 $('quick-airspace').title=a?'Partial imported airspace only · NOTAM and active status unknown':'No airspace dataset loaded. Manual areas only.';
 $('quick-borders').title=maritime?'Geographic land and imported maritime borders':'Land borders only. Maritime boundaries not loaded.';
 $('quick-routes').title=r?'Imported routes only · availability/direction not validated':'No route dataset loaded.';
}
let dfsAttribution=false;
function drawImportPoints(){
 importFixLayer.clearLayers();
 if(!$('layer-fixes').checked||map.getZoom()<6)return;
 const b=map.getBounds();
 for(const x of importedMarkers.filter(x=>b.contains([x.p.lat,x.p.lon])).slice(0,600)){
  const p=x.p,m=labelMarker(p,'#e7bf6b',4,map.getZoom()>=8),box=x.popup();
  box.append(btn('Add to plan',()=>{plan.waypoints.push(p);change();map.closePopup()}),btn('Range rings',()=>openRingDialog(p)));m.bindPopup(box).addTo(importFixLayer)
 }
}
function drawImported(){
 importRoutes.clearLayers();importAirspace.clearLayers();importedFixes=[];importedMarkers=[];updateLayerCoverage();
 const datasets=activeImportedDatasets(),hasDFS=datasets.some(d=>d.key==='dfs-de');
 if(hasDFS!==dfsAttribution){
  const credit='DFS Deutsche Flugsicherung GmbH · CC BY 4.0 · modified / partial';
  if(hasDFS)map.attributionControl.addAttribution(credit);else map.attributionControl.removeAttribution(credit);
  dfsAttribution=hasDFS;
 }
 for(const d of datasets){
  const data=d.data;
  const popup=f=>{const box=el('div');box.append(el('strong',featureName(f)),el('p',d.partial?'Partial static source · not operationally verified':'Imported geometry · not operationally verified'),el('p','Source / licence: '+d.source),el('p','Effective: '+d.date+(d.until?' → '+d.until+' (exclusive)':'')+' · retrieved '+d.saved));for(const [k,v] of Object.entries(f.properties))box.append(el('p',k+': '+v));return box};
  for(const [kind,layer,id] of [['LineString',importRoutes,'layer-airway'],['Polygon',importAirspace,'layer-airspace']]){
   if(!$(id).checked)continue;
   L.geoJSON(data,{filter:f=>f.geometry.type.includes(kind),style:f=>({color:kind==='LineString'?'#f0c77b':/^(?:R|P|D|TRA|TSA)$|restrict|military|prohibit|danger/i.test(f.properties.type||'')?'#ed8181':'#79c3fc',weight:kind==='LineString'?1.5:1.4,opacity:.85,fillOpacity:kind==='Polygon'?.035:0,dashArray:kind==='Polygon'?'4 3':null}),onEachFeature:(f,l)=>{l.bindTooltip(el('span',featureName(f)),{sticky:true});l.bindPopup(popup(f));l.on('contextmenu',()=>l.openPopup())}}).addTo(layer);
  }
  for(const [i,f] of data.features.entries())if(f.geometry.type==='Point'){
   const [lon,lat]=f.geometry.coordinates,p={id:'import-'+d.key+'-'+i,code:featureName(f),name:f.properties.name||featureName(f),type:d.partial?'DFS static reference point':'Imported waypoint',country:d.partial?'DE':'—',lat,lon,source:d.source};
   importedFixes.push(p);importedMarkers.push({p,popup:()=>popup(f)});
  }
 }
 drawImportPoints();
 if(typeof drawTextRoute==='function')drawTextRoute();
}
map.on('moveend',drawImportPoints);
function drawMaritime(){
 maritimeLayer.clearLayers();updateLayerCoverage();
 if(!maritime||!$('layer-borders').checked)return;
 L.geoJSON(maritime.data,{filter:f=>f.geometry.type.includes('LineString')||f.geometry.type.includes('Polygon'),style:{color:'#b8b6a2',weight:1.6,opacity:.85,fill:false,dashArray:'5 4'},onEachFeature:(f,l)=>{
 const box=el('div');box.append(el('strong',featureName(f)),el('p','Geographic maritime boundary — NOT FIR/UIR or airspace'),el('p','Source: '+maritime.source),el('p','Source date: '+maritime.date));l.bindTooltip(el('span',featureName(f)+' · maritime'),{sticky:true});l.bindPopup(box);
 }}).addTo(maritimeLayer);
}
function drawAdvisory(){
 advisoryLayer.clearLayers();if(!advisory||!$('layer-kaliningrad').checked)return;
 const b=el('div');b.append(el('strong','Kaliningrad · geographical advisory'),el('p','User-requested red land-area marking. Natural Earth geographic outline, not an official airspace boundary, conflict-zone assessment or current NOTAM. Consult official sources.'));
 L.geoJSON(advisory,{style:{color:'#ff535a',fillColor:'#e32935',weight:2,fillOpacity:.42},onEachFeature:(f,l)=>l.bindTooltip(el('span','KALININGRAD · ADVISORY'),{sticky:true}).bindPopup(b)}).addTo(advisoryLayer);
}
fetch('./planner/world.json').then(r=>r.json()).then(w=>{const r=w.features.find(f=>f.properties.name==='Russia');const matching=r.geometry.coordinates.filter(p=>p[0].every(c=>c[0]>19&&c[0]<23&&c[1]>54&&c[1]<56));if(matching.length!==1)throw Error('Unexpected base map');advisory={type:'Feature',geometry:{type:'Polygon',coordinates:matching[0]},properties:{}};drawAdvisory()}).catch(()=>{$('layer-kaliningrad').disabled=true;$('layer-kaliningrad').checked=false});
for(const [button,check,action] of [['quick-routes','layer-airway',drawImported],['quick-airspace','layer-airspace',()=>{drawImported();drawZones()}],['quick-borders','layer-borders',()=>{applyMapTheme();drawMaritime()}]]){
 const sync=()=>{$(button).setAttribute('aria-pressed',String($(check).checked));action()};$(button).onclick=()=>{$(check).checked=!$(check).checked;sync()};$(check).addEventListener('change',sync);
}
$('layer-fixes').addEventListener('change',drawImported);$('layer-kaliningrad').onchange=drawAdvisory;
const dialog=$('layer-import-dialog');
function selectedImport(){return $('geo-kind').value==='maritime'?maritime:imported}
function showImportStatus(){const x=selectedImport();$('geo-status').textContent=x?'Currently stored: '+x.file+' · '+x.date:'No imported dataset of this type.'}
$('geo-kind').onchange=showImportStatus;
$('open-layer-import').onclick=$('setup-layer-import').onclick=()=>{dialog.showModal();showImportStatus()};
$('geo-import').onclick=async()=>{const f=$('geo-file').files[0],source=$('geo-source').value.trim(),date=$('geo-date').value;const b=$('geo-import');b.disabled=true;try{
 if(!f||f.size>40*1024*1024||!source||!date||!$('geo-consent').checked)throw Error('Choose a file up to 40 MB, enter source and effective date, and confirm permission.');
 const data=validateImport(JSON.parse(await f.text()));const next={data,source,date,file:f.name,saved:new Date().toISOString()},key=$('geo-kind').value;
 if(key==='maritime'&&data.features.some(f=>f.geometry.type==='Point'))throw Error('Maritime data must contain line or polygon geometry only.');
 await geoStore('readwrite',s=>s.put(next,key));if(key==='maritime'){maritime=next;drawMaritime()}else{imported=next;drawImported()}$('geo-status').textContent='Saved locally. Replaces previous import of this type. Not validated.'; 
 }catch(e){$('geo-status').textContent='Import failed: '+e.message}finally{b.disabled=false}};
$('geo-clear').onclick=async()=>{if(!confirm('Remove selected imported dataset?'))return;try{const key=$('geo-kind').value;await geoStore('readwrite',s=>s.delete(key));if(key==='maritime'){maritime=null;drawMaritime()}else{imported=null;drawImported()};$('geo-status').textContent='Removed.'}catch(e){$('geo-status').textContent='Remove failed: '+e.message}};
geoStore('readonly',s=>s.get('current')).then(x=>{if(x){x.data=validateImport(x.data);imported=x;drawImported()}}).catch(()=>{$('import-layer-status').textContent='Local storage unavailable.'});
updateLayerCoverage();

geoStore('readonly',s=>s.get('maritime')).then(x=>{if(x){x.data=validateImport(x.data);maritime=x;drawMaritime()}}).catch(()=>{});
