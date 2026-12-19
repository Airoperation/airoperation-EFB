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
  const props={};for(const k of ['name','identifier','route','type','class','lower','upper','description','source','effective','lengthNM','level','publishedDirection','availabilitySummary','pointType'])if(typeof p[k]==='string'||typeof p[k]==='number')props[k]=String(p[k]).slice(0,4000);
  return {type:'Feature',properties:props,geometry:{type:g.type,coordinates}};
 })};
}
function featureName(f){return f.properties.identifier||f.properties.route||f.properties.name||'Unnamed feature'}
function activeImportedDatasets(){
 const europe=window.airoEurope?.activeDatasets?.()||[];
 return [...(imported?[{...imported,key:'manual'}]:[]),...europe];
}
let importedMarkers=[],importedRouteLines=[],importedShapes=[];
const geometryBounds=new WeakMap();
function extent(coords){
 let e=geometryBounds.get(coords);if(e)return e;let west=Infinity,south=Infinity,east=-Infinity,north=-Infinity;
 function scan(c){if(typeof c[0]==='number'){west=Math.min(west,c[0]);east=Math.max(east,c[0]);south=Math.min(south,c[1]);north=Math.max(north,c[1])}else for(const v of c)scan(v)}
 scan(coords);e={west,east,south,north};geometryBounds.set(coords,e);return e
}
function inView(e,b){return e.west<=b.getEast()&&e.east>=b.getWest()&&e.south<=b.getNorth()&&e.north>=b.getSouth()}
let vectorCoverageText='';
const vectorRenderer=L.canvas({padding:.15});
function drawImportVectors(){
 importRoutes.clearLayers();importAirspace.clearLayers();const b=map.getBounds().pad(.15),limit=6000;let visible=0,drawn=0;
 for(const {kind,layer,id,data,d,popup} of importedShapes){
  if(!$(id).checked)continue;
  const subset=[];for(const f of data.features){
   if(!f.geometry.type.includes(kind)||(kind==='LineString'&&!airwayLevelMatches(f.properties,$('layer-airway-level').value,d.detailFormat))||!inView(extent(f.geometry.coordinates),b))continue;
   visible++;if(drawn<limit){subset.push(f);drawn++}
  }
  if(subset.length)L.geoJSON({type:'FeatureCollection',features:subset},{renderer:vectorRenderer,style:f=>({color:kind==='LineString'?(document.body.dataset.mapTheme==='day'?'#34566e':'#f0c77b'):/^(?:R|P|D|TRA|TSA)$|restrict|military|prohibit|danger/i.test(f.properties.type||'')?'#ed8181':'#79c3fc',weight:kind==='LineString'?1.9:1.4,opacity:.85,fillOpacity:kind==='Polygon'?.035:0,dashArray:kind==='Polygon'?'4 3':d.local?'7 4':null}),onEachFeature:(f,l)=>{l.bindTooltip(el('span',featureName(f)),{sticky:true});l.bindPopup(()=>popup(f));l.on('contextmenu',()=>l.openPopup())}}).addTo(layer);
 }
 const message=visible>limit?' · map view limited to '+limit+' shapes; zoom in':'';
 if(message!==vectorCoverageText){vectorCoverageText=message;updateLayerCoverage()}
}

map.createPane('airwayLabels');map.getPane('airwayLabels').style.zIndex=610;map.getPane('airwayLabels').style.pointerEvents='none';
const airwayLabelLayer=L.layerGroup().addTo(map);
// Screen-space label placement. Long visible straight spans first, no guesses about direction.
const rectOverlap=(a,b)=>a.x0<b.x1&&a.x1>b.x0&&a.y0<b.y1&&a.y1>b.y0;
function clipLabelSegment(a,b,box){
 const dx=b.x-a.x,dy=b.y-a.y;let lo=0,hi=1;
 for(const [p,q] of [[-dx,a.x-box.x0],[dx,box.x1-a.x],[-dy,a.y-box.y0],[dy,box.y1-a.y]]){
  if(p===0){if(q<0)return null;continue}const t=q/p;if(p<0)lo=Math.max(lo,t);else hi=Math.min(hi,t);if(lo>hi)return null;
 }
 return [{x:a.x+lo*dx,y:a.y+lo*dy},{x:a.x+hi*dx,y:a.y+hi*dy}];
}
function formatSegmentLimit(raw){
 const m=/^(\d+(?:\.\d+)?) (FL|FT) (STD|MSL)$/.exec(raw||'');if(!m)return '';
 if(m[2]==='FL'&&m[3]==='STD')return 'FL'+m[1];if(m[2]==='FT')return m[1]+' ft '+m[3];return '';
}
function segmentLabelMeta(p){
 const length=/^\d+(?:\.\d+)?$/.test(p.lengthNM||'')&&Number(p.lengthNM)>0&&Number(p.lengthNM)<=10000?p.lengthNM+' NM':'';
 const lower=formatSegmentLimit(p.lower),upper=formatSegmentLimit(p.upper),limits=lower&&upper?lower+'–'+upper:'';
 return {length,limits,direction:['FORWARD','BACKWARD'].includes(p.publishedDirection)?p.publishedDirection:''};
}
function airwayLevelMatches(p,mode,hasMetadata){return mode==='ALL'||hasMetadata&&(p.level==='BOTH'||p.level===mode)}
function airwayLabelCandidate(name,a,b,box,meta=null){
 const seg=clipLabelSegment(a,b,box);if(!seg)return null;
 const [p,q]=seg,dx=q.x-p.x,dy=q.y-p.y,length=Math.hypot(dx,dy);
 let angle=Math.atan2(dy,dx),flipped=false;if(angle>Math.PI/2){angle-=Math.PI;flipped=true}else if(angle< -Math.PI/2){angle+=Math.PI;flipped=true}
 const arrow=meta?.direction?((meta.direction==='FORWARD')!==flipped?'›':'‹'):'';
 const title=arrow==='‹'?arrow+' '+name:arrow?name+' '+arrow:name,top=meta?.length||'',bottom=meta?.limits||'';
 const w=Math.max(36,title.length*7+14,top.length*6+8,bottom.length*6+8),h=19+(top?15:0)+(bottom?15:0);
 if(length<Math.max(18,w*(meta?.limits?0.68:0.55)))return null;
 const x=(p.x+q.x)/2,y=(p.y+q.y)/2,rx=(Math.abs(Math.cos(angle))*w+Math.abs(Math.sin(angle))*h)/2+4,ry=(Math.abs(Math.sin(angle))*w+Math.abs(Math.cos(angle))*h)/2+4;
 const bounds={x0:x-rx,x1:x+rx,y0:y-ry,y1:y+ry};if(bounds.x0<box.x0||bounds.x1>box.x1||bounds.y0<box.y0||bounds.y1>box.y1)return null;
 return {name,title,top,bottom,x,y,w,h,angle:angle*180/Math.PI,length,bounds};
}
// DFS curves can include many intermediate vertices. A nearly straight run is
// eligible as a label span without simplifying or changing its map geometry.
function nearlyStraight(a,b,points){
 const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);if(!len)return false;
 return points.every(p=>Math.abs(dx*(a.y-p.y)-(a.x-p.x)*dy)/len<=5);
}
function selectAirwayLabels(candidates,occupied,limit=110){
 const sorted=[...candidates].sort((a,b)=>b.length-a.length||a.name.localeCompare(b.name));const picked=[],byName=new Map();
 const add=(c)=>{if(picked.length>=limit||occupied.some(b=>rectOverlap(b,c.bounds)))return false;let prev=byName.get(c.name)||[];if(prev.some(x=>Math.hypot(x.x-c.x,x.y-c.y)<150))return false;picked.push(c);occupied.push(c.bounds);byName.set(c.name,[...prev,c]);return true};
 // Offer at least one visible label per designator before repeating any designator.
 for(const c of sorted)if(!byName.has(c.name))add(c);
 for(const c of sorted)if(!picked.includes(c))add(c);
 return picked;
}

function updateLayerCoverage(){
 const datasets=activeImportedDatasets(),f=datasets.flatMap(x=>x.data.features);
 const routeFeatures=datasets.flatMap(d=>d.data.features.filter(f=>f.geometry.type.includes('LineString')).map(f=>({f,d}))),r=routeFeatures.length,a=f.filter(f=>f.geometry.type.includes('Polygon')).length;
 const level=$('layer-airway-level'),hasLevel=routeFeatures.some(({f,d})=>d.detailFormat&&['UPPER','LOWER','BOTH'].includes(f.properties.level));level.disabled=!hasLevel;if(!hasLevel)level.value='ALL';const mode=level.value,visible=routeFeatures.filter(({f,d})=>airwayLevelMatches(f.properties,mode,d.detailFormat)).length;
 $('airway-level-status').textContent=hasLevel?'Source level filter · unknown routes hidden when filtered. Airspace polygons unchanged.':'Level labels require updated source data.';
 const countries=datasets.filter(x=>x.partial).map(x=>x.countryName);
 $('coverage-status').textContent='Routes: '+(r?(mode==='ALL'?r+' line features':visible+'/'+r+' '+mode.toLowerCase()+' routes'):'not loaded')+' · Airspace: '+(a?a+' areas':'not loaded')+' · '+(countries.length?countries.join(', ')+' partial · not all airspace shown · ':'')+'not validated'+(datasets.some(d=>d.local)?' · local imports unverified':'')+vectorCoverageText;
 $('import-layer-status').textContent=datasets.length?datasets.map(x=>x.file+' · effective '+x.date).join(' / ')+' · partial, not verified.':'No enroute dataset imported.';
 $('quick-airspace').title=a?'Partial imported airspace only · NOTAM and active status unknown':'No airspace dataset loaded. Manual areas only.';
 $('quick-borders').title=maritime?'Geographic land and imported maritime borders':'Land borders only. Maritime boundaries not loaded.';
 $('quick-routes').title=r?'Imported routes only · availability/direction not validated':'No route dataset loaded.';
}
let providerCredits=new Set();
function mapLabelSpace(){
 const size=map.getSize(),box={x0:10,y0:56,x1:size.x-12,y1:size.y-48},occupied=[];
 const root=map.getContainer(),origin=root.getBoundingClientRect();
 // Keep established airport/runway and selected-plan labels readable as well.
 for(const node of root.querySelectorAll('.leaflet-tooltip.airport-label,.leaflet-tooltip.nav-label,.leaflet-tooltip.runway-label')){
  if(node.classList.contains('dfs-point-label'))continue;
  const r=node.getBoundingClientRect();if(r.width&&r.height)occupied.push({x0:r.left-origin.left-3,y0:r.top-origin.top-3,x1:r.right-origin.left+3,y1:r.bottom-origin.top+3});
 }
 return {box,occupied};
}
function drawAirwayLabels(space){
 airwayLabelLayer.clearLayers();if(!$('layer-airway').checked||!$('layer-airway-labels').checked||map.getZoom()<5)return;
 const candidates=[],details=$('layer-airway-details').checked&&map.getZoom()>=9,bounds=map.getBounds().pad(.1);
 for(const {name,coords,metadata} of importedRouteLines){
  if(!inView(extent(coords),bounds))continue;
  const projected=coords.map(c=>map.latLngToContainerPoint([c[1],c[0]])),meta=details&&metadata?segmentLabelMeta(metadata):null;
  const add=(a,b)=>{let c=airwayLabelCandidate(name,a,b,space.box,meta);if(!c&&meta)c=airwayLabelCandidate(name,a,b,space.box);if(c)candidates.push(c)};
  if(projected.length>2&&nearlyStraight(projected[0],projected.at(-1),projected.slice(1,-1)))add(projected[0],projected.at(-1));
  for(let i=1;i<projected.length;i++)add(projected[i-1],projected[i]);
 }
 for(const c of selectAirwayLabels(candidates,space.occupied)){
  const wrapper=el('div',undefined,'airway-label-stack');wrapper.style.transform='rotate('+c.angle+'deg)';
  if(c.top)wrapper.append(el('span',c.top,'airway-distance'));wrapper.append(el('span',c.title,'airway-designator'));if(c.bottom)wrapper.append(el('span',c.bottom,'airway-limits'));
  const icon=L.divIcon({className:'airway-label-icon',html:wrapper,iconSize:[c.w,c.h],iconAnchor:[c.w/2,c.h/2]});
  L.marker(map.containerPointToLatLng([c.x,c.y]),{pane:'airwayLabels',icon,interactive:false,keyboard:false}).addTo(airwayLabelLayer);
 }
}
function sourceNavGroup(type){return /^(VOR|VOR_DME|VORTAC)$/.test(type)?'vor':type==='NDB'?'ndb':/^(DME|TACAN)$/.test(type)?'dme':null}
function sourcePointLinked(f,routeRefs){
 const code=featureName(f).toUpperCase(),p=f.geometry.coordinates;
 return (routeRefs.get(code)||[]).some(c=>Math.abs(p[0]-c[0])<=.00005&&Math.abs(p[1]-c[1])<=.00005);
}
function drawImportPoints(){
 importFixLayer.clearLayers();const space=mapLabelSpace();
 const z=map.getZoom();if(z<6){drawAirwayLabels(space);return;}
 const b=map.getBounds(),rows=importedMarkers.filter(x=>b.contains([x.p.lat,x.p.lon])&&(x.group?$('layer-'+x.group).checked:$('layer-fixes').checked&&(x.linked||!x.dfs||($('layer-other-fixes').checked&&z>=8))));
 rows.sort((a,b)=>Number(b.linked)-Number(a.linked)||Number(!!b.group)-Number(!!a.group)||a.p.code.localeCompare(b.p.code));
 const picked=rows.slice(0,600),preferred=new Set();
 const pointRect=p=>{const pt=map.latLngToContainerPoint([p.lat,p.lon]),w=Math.max(25,p.code.length*7+8);return {x0:pt.x-w/2-3,x1:pt.x+w/2+3,y0:pt.y-27,y1:pt.y-6}};
 const fits=r=>!space.occupied.some(b=>rectOverlap(b,r))&&r.x0>=space.box.x0&&r.x1<=space.box.x1&&r.y0>=space.box.y0&&r.y1<=space.box.y1;
 // In the close-up view first reserve room for actual route-linked reference point names.
 if(z>=9)for(const x of picked){if(!x.linked)continue;const rect=pointRect(x.p);if(fits(rect)){preferred.add(x);space.occupied.push(rect)}}
 drawAirwayLabels(space);
 for(const x of picked){
  const p=x.p,labelRect=pointRect(p),permanent=preferred.has(x)||(z>=7&&(x.linked||x.group)||z>=9)&&fits(labelRect);
  if(permanent&&!preferred.has(x))space.occupied.push(labelRect);
  let m;if(x.group){m=L.marker([p.lat,p.lon],{icon:L.divIcon({className:'nav-symbol '+x.group,html:'<span></span>',iconSize:[14,14],iconAnchor:[7,7]})});}
  else{m=L.circleMarker([p.lat,p.lon],{radius:x.linked?3.5:2.7,color:'#162c39',weight:1.4,fillColor:x.linked?'#e7bf6b':'#a9b9ba',fillOpacity:.95});}
  m.bindTooltip(el('span',p.code),{permanent,direction:'top',offset:[0,-6],className:(x.group?'nav-label':'airport-label')+' dfs-point-label'});m.on('contextmenu',()=>openRingDialog(p));
  const box=x.popup();box.append(btn('Add to plan',()=>{plan.waypoints.push(p);change();map.closePopup()}),btn('Range rings',()=>openRingDialog(p)));m.bindPopup(box).addTo(importFixLayer);
 }
}
function drawImported(){
 importRoutes.clearLayers();importAirspace.clearLayers();importedFixes=[];importedMarkers=[];importedRouteLines=[];importedShapes=[];updateLayerCoverage();
 const datasets=activeImportedDatasets(),credits=new Set(datasets.filter(d=>d.credit).map(d=>d.credit));
 for(const credit of providerCredits)if(!credits.has(credit))map.attributionControl.removeAttribution(credit);
 for(const credit of credits)if(!providerCredits.has(credit))map.attributionControl.addAttribution(credit);
 providerCredits=credits;
 for(const d of datasets){
  const data=d.data,routeRefs=new Map();
  for(const f of data.features){
   if(!f.geometry.type.includes('LineString'))continue;
   const name=String(f.properties.route||f.properties.identifier||'').trim();
   const lines=f.geometry.type==='LineString'?[f.geometry.coordinates]:f.geometry.coordinates;
   if(name&&name.length<=24&&airwayLevelMatches(f.properties,$('layer-airway-level').value,d.detailFormat))for(const coords of lines)importedRouteLines.push({name,coords,metadata:d.detailFormat?f.properties:null});
   if(d.partial&&f.geometry.type==='LineString'){
    const m=/^Source segment (\S+) → (\S+);/.exec(f.properties.description||'');if(m){for(const [code,c] of [[m[1],f.geometry.coordinates[0]],[m[2],f.geometry.coordinates.at(-1)]]){const k=code.toUpperCase();if(!routeRefs.has(k))routeRefs.set(k,[]);routeRefs.get(k).push(c)}}
   }
  }
  const popup=f=>{const box=el('div');box.append(el('strong',featureName(f)),el('p',d.partial?'Partial static source · not operationally verified':'Imported geometry · not operationally verified'),el('p','Source / licence: '+d.source),el('p','Effective: '+d.date+(d.until?' → '+d.until+' (exclusive)':'')+' · retrieved '+d.saved));for(const [k,v] of Object.entries(f.properties)){const labels={lengthNM:'Published length (NM)',level:'Published route level',lower:'Published floor',upper:'Published ceiling',publishedDirection:'Single OPEN record direction (not clearance)',availabilitySummary:'Published direction/status records',pointType:'Source point type'};box.append(el('p',(d.partial?(labels[k]||k):k)+': '+v))}if(d.detailFormat&&f.geometry.type.includes('LineString'))box.append(el('p','Limits are not MEA/MOCA. Direction records do not establish current availability; schedules, level bands and restrictions are not evaluated.'));return box};
  for(const [kind,layer,id] of [['LineString',importRoutes,'layer-airway'],['Polygon',importAirspace,'layer-airspace']])importedShapes.push({kind,layer,id,data,d,popup});
  for(const [i,f] of data.features.entries())if(f.geometry.type==='Point'){
   const [lon,lat]=f.geometry.coordinates,sourceType=f.properties.type||'',group=d.partial?sourceNavGroup(sourceType):null,p={id:'import-'+d.key+'-'+i,code:featureName(f),name:f.properties.name||featureName(f),type:d.partial?(d.shortSource||'Source')+' '+(sourceType||'static reference point'):'Imported waypoint',country:d.partial?d.country:'—',lat,lon,source:d.source};
   importedFixes.push(p);importedMarkers.push({p,popup:()=>popup(f),group,dfs:!!d.partial&&(!d.local||d.detailFormat),linked:d.partial?sourcePointLinked(f,routeRefs):true});
  }
 }
 drawImportVectors();drawImportPoints();
 if(typeof drawTextRoute==='function')drawTextRoute();
}
map.on('moveend resize',()=>{drawImportVectors();drawImportPoints()});
$('theme-toggle').addEventListener('click',drawImported);
$('layer-airway-level').addEventListener('change',drawImported);
for(const id of ['layer-airway-labels','layer-airway-details','layer-other-fixes','layer-vor','layer-ndb','layer-dme'])$(id).addEventListener('change',drawImportPoints);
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
