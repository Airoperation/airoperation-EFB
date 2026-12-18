'use strict';
// Local pilot overlays: manual source text; no claims of active airspace.
const runwayLayer=L.layerGroup().addTo(map), airwayLayer=L.layerGroup().addTo(map), zoneLayer=L.layerGroup().addTo(map);
let runwayData=[], zones=[];
try{zones=JSON.parse(localStorage.getItem('airoperation-zones-06')||'[]')}catch{}
if(!Array.isArray(zones))zones=[];
function navGroup(p){return p.type.startsWith('VOR')?'vor':p.type.startsWith('NDB')?'ndb':'dme'}
function navPopup(p){
 const box=el('div');box.append(el('strong',p.code+' · '+p.type),el('p',p.name),el('p',frequencyText(p)||'Frequency unavailable'),el('p','Ident: '+morseText(p.code)),el('p',coordinateText(p)),el('p',p.lat.toFixed(5)+', '+p.lon.toFixed(5)),el('p','Elevation: '+(p.elevation_ft||'Unknown')+' ft · '+(p.dme_channel?'DME channel '+p.dme_channel:'')),el('p','OurAirports · Not AIRAC verified'));
 box.append(btn('Range rings',()=>openRingDialog(p)),btn('Add to plan',()=>{plan.waypoints.push(p);change();map.closePopup()}));return box
}
function drawRunways(){
 runwayLayer.clearLayers();
 if(!$('layer-runways').checked||map.getZoom()<6)return;
 const b=map.getBounds(), zoom=map.getZoom();
 const byId=new Map(airports.map(p=>[p.id,p]));
 for(const r of runwayData){if(!r.coords.some(c=>b.contains(c)))continue;
  const ap=byId.get(r.airport);if(zoom<8&&(!ap||!['large_airport','medium_airport'].includes(ap.type)))continue;
  let coords=r.coords; if(zoom<11){const a=map.latLngToLayerPoint(coords[0]),b=map.latLngToLayerPoint(coords[1]);const mid=a.add(b).divideBy(2),dx=b.x-a.x,dy=b.y-a.y,n=Math.hypot(dx,dy);if(n>0&&n<14){const v=L.point(dx*7/n,dy*7/n);coords=[map.layerPointToLatLng(mid.subtract(v)),map.layerPointToLatLng(mid.add(v))]}}
  const line=L.polyline(coords,{color:document.body.dataset.mapTheme==='day'?'#2d475b':'#e5e6db',weight:zoom<10?2.5:4,opacity:.92});const box=el('div');
  box.append(el('strong',r.code+' · RWY '+r.ends.join('/')),el('p','Length: '+(r.length_ft||'Unknown')+' ft · '+(r.surface||'Unknown')),el('p','Approximate runway orientation; enlarged at overview zoom · OurAirports · Not verified'));
  if(zoom>=10)line.bindTooltip(el('span',r.ends.join('/')),{permanent:true,direction:'center',className:'runway-label'});line.bindPopup(box).on('contextmenu',()=>ap&&openRingDialog(ap)).addTo(runwayLayer);
 }
}
fetch('./planner/runways.json').then(r=>{if(!r.ok)throw Error('Missing runway data');return r.json()}).then(r=>{runwayData=r;drawRunways()}).catch(e=>$('runway-status').textContent=e.message);
const zoneKinds=['SIGMET','AIRMET','Military','Restricted','Prohibited','Danger','Temporary restriction','Airspace','FIR / UIR','Other'];
function validZone(z){return z&&zoneKinds.includes(z.kind)&&typeof z.name==='string'&&typeof z.text==='string'&&typeof z.source==='string'&&Array.isArray(z.coords)&&z.coords.length>=3&&z.coords.length<=500&&z.coords.every(c=>Array.isArray(c)&&c.length===2&&Number.isFinite(c[0])&&Number.isFinite(c[1])&&Math.abs(c[0])<=85&&Math.abs(c[1])<=180)&&typeof z.id==='string'}
zones=zones.filter(validZone).slice(0,100);
function zonePopup(z){
 const box=el('div');box.append(el('strong',z.kind+' · '+z.name),el('p','MANUAL · Activation and geometry not verified'),el('p','Validity (as entered): '+(z.validity||'Unknown')),el('p','Source: '+z.source),el('pre',z.text),el('p','Stored '+z.saved+' · may be expired'));return box
}
function drawZones(){
 zoneLayer.clearLayers();const list=$('zones-list');list.replaceChildren();
 for(const z of zones){
  const row=el('div',undefined,'listitem');row.append(el('span',z.kind+' · '+z.name+' · Manual'),btn('Show',()=>map.fitBounds(L.latLngBounds(z.coords),{padding:[40,40],maxZoom:10})),btn('×',()=>{zones=zones.filter(x=>x.id!==z.id);saveZones()}));list.append(row);
  if(!$('layer-zones').checked)continue;
  if(!['SIGMET','AIRMET','Other'].includes(z.kind)&&!$('layer-airspace').checked)continue;
  const filter=$('zone-filter').value;if(filter!=='All'&&filter!==z.kind)continue;
  const color=['SIGMET','AIRMET'].includes(z.kind)?'#f16f76':['Airspace','FIR / UIR'].includes(z.kind)?'#79b8ed':'#e7ad6f';
  const poly=L.polygon(z.coords,{color,weight:2,fillOpacity:.15,dashArray:'6 4'}).bindTooltip(el('span',z.name+' · MANUAL'),{sticky:true}).bindPopup(zonePopup(z)).addTo(zoneLayer);
  poly.on('contextmenu',()=>poly.openPopup());
 }
}
function saveZones(){try{localStorage.setItem('airoperation-zones-06',JSON.stringify(zones));$('zone-status').textContent='Saved locally. Manual data, not a verified restriction.'}catch(e){$('zone-status').textContent='Local save failed.'}drawZones()}
$('zone-add').onclick=()=>{const name=$('zone-name').value.trim(),source=$('zone-source').value.trim(),text=$('zone-text').value.trim();const coords=$('zone-coords').value.trim().split(/\n+/).map(s=>{const parts=s.trim().split(/\s*,\s*|\s+/);return parts.length===2&&parts.every(x=>x.length)?parts.map(Number):[]});const z={id:String(Date.now()),name,kind:$('zone-kind').value,coords,source,text,validity:$('zone-validity').value.trim(),saved:new Date().toISOString()};if(!name||!source||!text||!validZone(z)||new Set(coords.map(c=>c.join(','))).size<3||zones.length>=100){$('zone-status').textContent='Enter title, source, full text and 3–500 valid decimal coordinate pairs (latitude, longitude), one per line.';return}zones.push(z);$('layer-zones').checked=true;$('zone-filter').value='All';saveZones();map.fitBounds(L.latLngBounds(coords),{padding:[40,40],maxZoom:10})};
for(const id of ['layer-runways','layer-zones','zone-filter'])$(id).onchange=()=>{drawRunways();drawZones()};
map.on('moveend',()=>{drawRunways()});
drawZones();

let drawing=false, draft=[], draftLayer=L.layerGroup().addTo(map);
$('zone-draw').onclick=()=>{drawing=!drawing;$('zone-draw').textContent=drawing?'Finish drawing':'Draw on map';if(drawing){draft=[];draftLayer.clearLayers();$('zone-status').textContent='Tap polygon corners on the map in order, then Finish drawing.'}else{$('zone-status').textContent='Check coordinates against source, then Save manual area.'}};
map.on('click',ev=>{if(!drawing)return;draft.push([Number(ev.latlng.lat.toFixed(5)),Number((((ev.latlng.lng+180)%360+360)%360-180).toFixed(5))]);$('zone-coords').value=draft.map(c=>c.join(', ')).join('\n');draftLayer.clearLayers();L.polyline(draft,{color:'#e4ae72',dashArray:'3 4'}).addTo(draftLayer);for(const c of draft)L.circleMarker(c,{radius:4,color:'#e4ae72'}).addTo(draftLayer)});
$('zone-add').addEventListener('click',()=>{if(!drawing)draftLayer.clearLayers()});

let chartGeneration=0,flightChartData={};
async function renderFlightCharts(){
 const gen=++chartGeneration;
 const ordered=[['Departure',plan.airports.dep],['Take-off alternate',plan.airports.toalt],...plan.enroute.map((p,i)=>['Enroute alternate '+(i+1),p]),['Destination',plan.airports.dest],['Destination alternate 1',plan.airports.alt1],['Destination alternate 2',plan.airports.alt2]].filter(x=>x[1]);
 if(typeof renderFlightRibbon==='function')renderFlightRibbon(ordered);
 if(!ordered.length){flightChartData={};if(typeof renderDeck==='function')renderDeck([]);return}
 let result={};try{if(typeof window.localChartIndex==='function')result=await window.localChartIndex(ordered)}catch(e){console.warn('Chart library unavailable',e)}
 if(gen!==chartGeneration)return;
 flightChartData=result;
 if(typeof renderDeck==='function')renderDeck(ordered);
}
renderFlightCharts();
const baseChange=change;
change=function(){baseChange();renderFlightCharts()};
window.addEventListener('focus',renderFlightCharts);
