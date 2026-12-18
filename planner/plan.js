'use strict';
const $=id=>document.getElementById(id);
const roles=[['dep','Departure'],['toalt','Take-off alternate (optional)'],['dest','Destination'],['alt1','Destination alternate 1'],['alt2','Destination alternate 2']];
const empty=()=>({docId:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2),loadsheet:{},chartPins:[],procedureBookmarks:[],runwayByAirport:{},routeText:'',fplRaw:'',flight:'',airports:{},enroute:[],waypoints:[],custom:[],rings:[],closed:[]});
let plan=empty(), airports=[],nav=[],ready=false,selectedCenter=null,centerPoint=null;
const status=t=>{$('status').textContent=t};
function el(tag,txt,cls){const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n}
function btn(txt,fn,cls='mini'){const b=el('button',txt,cls);b.type='button';b.onclick=fn;return b}
function validPoint(p){return p&&typeof p.id==='string'&&typeof p.code==='string'&&typeof p.name==='string'&&typeof p.type==='string'&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=85&&Math.abs(p.lon)<=180}
function safePlan(raw){
 const q=empty();if(!raw||typeof raw!=='object')throw Error('Invalid plan file');
 q.flight=String(raw.flight||'').slice(0,24);if(typeof raw.docId==='string'&&/^[a-z0-9-]{1,80}$/.test(raw.docId))q.docId=raw.docId;for(const k of ['aircraft','source','dow','zfw','tow','lw','cg','trim','notes'])if(typeof raw.loadsheet?.[k]==='string')q.loadsheet[k]=raw.loadsheet[k].slice(0,1000);
 for(const [key] of roles)if(validPoint(raw.airports?.[key]))q.airports[key]=raw.airports[key];
 for(const key of ['enroute','waypoints','custom'])q[key]=(Array.isArray(raw[key])?raw[key]:[]).filter(validPoint).slice(0,100);
 q.rings=(Array.isArray(raw.rings)?raw.rings:[]).filter(r=>r&&validPoint(r.point)&&Number.isFinite(r.nm)&&r.nm>0&&r.nm<=2000).slice(0,100).map(r=>({...r,color:['#f0c77b','#69d6ef','#e7a5ed','#8cdeb3'].includes(r.color)?r.color:'#f0c77b',hidden:!!r.hidden}));
 q.closed=(Array.isArray(raw.closed)?raw.closed:[]).filter(validPoint).slice(0,100);
 q.routeText=typeof raw.routeText==='string'?raw.routeText.slice(0,4000):'';q.fplRaw=typeof raw.fplRaw==='string'?raw.fplRaw.slice(0,100000):'';
 q.chartPins=(Array.isArray(raw.chartPins)?raw.chartPins:[]).filter(k=>typeof k==='string'&&/^[a-f0-9]{64}$/.test(k)).slice(0,2000);
 q.procedureBookmarks=(Array.isArray(raw.procedureBookmarks)?raw.procedureBookmarks:[]).filter(x=>x&&typeof x.name==='string'&&x.name.length<=60&&/^[a-f0-9]{64}$/.test(x.key)&&typeof x.runway==='string'&&/^(?:0[1-9]|[12][0-9]|3[0-6])[LRC]?$/.test(x.runway)).slice(0,2000);
 if(raw.runwayByAirport&&typeof raw.runwayByAirport==='object')for(const [k,v] of Object.entries(raw.runwayByAirport))if(/^[A-Z]{4}$/.test(k)&&typeof v==='string'&&/^(?:0[1-9]|[12][0-9]|3[0-6])[LRC]?$/.test(v))q.runwayByAirport[k]=v;
 return q
}
try{const p=localStorage.getItem('airoperation-plan07');if(p)plan=safePlan(JSON.parse(p))}catch(e){status('Previous plan could not be loaded.')}
$('flightid').value=plan.flight;
function save(){try{localStorage.setItem('airoperation-plan07',JSON.stringify(plan));status('Plan saved locally. No ATS filing.')}catch(e){status('Local storage failed – save plan file manually.')}}
const map=L.map('map',{minZoom:2,maxZoom:15,worldCopyJump:true,preferCanvas:true,attributionControl:true}).setView([56,14],5);
map.attributionControl.addAttribution('Made with Natural Earth · OurAirports · Not for navigation');
L.control.scale({metric:true,imperial:false}).addTo(map);
map.createPane('baseGeo');map.getPane('baseGeo').style.zIndex=210;map.createPane('lakeGeo');map.getPane('lakeGeo').style.zIndex=220;map.createPane('cityGeo');map.getPane('cityGeo').style.zIndex=230;let worldLayer=null;
const routeLayer=L.layerGroup().addTo(map),airportLayer=L.layerGroup().addTo(map),navLayer=L.layerGroup().addTo(map),ringLayer=L.layerGroup().addTo(map);
function labelMarker(p,color,radius=6,permanent=true){
 const m=L.circleMarker([p.lat,p.lon],{radius,color:'#162c39',weight:2,fillColor:color,fillOpacity:1});
 m.bindTooltip(el('span',p.code),{permanent,direction:'top',offset:[0,-5],opacity:.95,className:'airport-label'});m.on('contextmenu',ev=>{L.DomEvent.stopPropagation(ev);openRingDialog(p)});return m;
}
function unique(points){return [...new Map(points.filter(Boolean).map(p=>[p.id,p])).values()]}
function selectedAirports(){return unique([...roles.map(([id])=>plan.airports[id]),...plan.enroute])}
function allCenters(){return unique([...selectedAirports(),...plan.waypoints,...(centerPoint?[centerPoint]:[])])}
function closed(p){return plan.closed.some(x=>x.id===p.id)}
function markClosed(p){if(closed(p))plan.closed=plan.closed.filter(x=>x.id!==p.id);else plan.closed.push(p);change()}
function airportPopup(p){
 const box=el('div');box.append(el('strong',p.code+' · '+p.name),el('p',p.country+' · OurAirports; not validated'));
 const a=el('a','Open AIP & Charts');a.href='#charts';a.onclick=e=>{e.preventDefault();window.openAipLibrary?.(p.code)};box.append(a,el('br'));
 box.append(btn('Range rings',()=>openRingDialog(p)),el('br'));
 box.append(btn(closed(p)?'Remove manual warning':'Mark manually closed',()=>{markClosed(p);map.closePopup()}));
 return box
}
function draw(){
 routeLayer.clearLayers();ringLayer.clearLayers();
 const primary=[plan.airports.dep,...plan.waypoints,plan.airports.dest].filter(Boolean);
 if(primary.length>1&&!plan.routeText){
  const paths=[[]];let last=null;
  for(const p of primary){if(last&&Math.abs(p.lon-last.lon)>180)paths.push([]);paths.at(-1).push([p.lat,p.lon]);last=p}
  paths.forEach(p=>{if(p.length>1)L.polyline(p,{color:'#77dce8',weight:3,dashArray:'9 7'}).addTo(routeLayer)})
 }
 for(const p of selectedAirports()){
  const main=[plan.airports.dep?.id,plan.airports.dest?.id].includes(p.id);
  const marker=labelMarker(p,main?'#73e4bc':'#ffc76d',8);marker.bindPopup(airportPopup(p)).addTo(routeLayer);
 }
 for(const p of plan.waypoints){const marker=labelMarker(p,'#8bd3ff',5);const pop=el('div');pop.append(el('strong',p.code+' · '+p.name),el('p',p.lat.toFixed(5)+', '+p.lon.toFixed(5)),btn('Range rings',()=>openRingDialog(p)));marker.bindPopup(pop).addTo(routeLayer)}
 for(const p of plan.closed){
  const icon=L.divIcon({className:'closure-mark',html:'<span aria-label="Manually marked closed">✕</span>',iconSize:[30,30],iconAnchor:[15,15]});
  L.marker([p.lat,p.lon],{icon,interactive:true,zIndexOffset:2000}).bindTooltip(el('span',p.code+' · MANUAL CLOSURE'),{direction:'right'}).addTo(routeLayer);
 }
 for(const r of plan.rings){
  if(r.hidden)continue;
  L.circle([r.point.lat,r.point.lon],{radius:r.nm*1852,color:r.color||'#f0c77b',weight:1.6,fill:false,opacity:.85}).bindTooltip(el('span',r.nm+' NM · '+r.point.code),{sticky:true}).addTo(ringLayer)
  const φ=r.point.lat*Math.PI/180,λ=r.point.lon*Math.PI/180,d=r.nm*1852/6371000;
  const la=Math.asin(Math.sin(φ)*Math.cos(d)+Math.cos(φ)*Math.sin(d));
  if(la<=Math.PI*85/180) L.marker([la*180/Math.PI,λ*180/Math.PI],{interactive:false,icon:L.divIcon({className:'ring-label',html:String(r.nm)+' NM',iconSize:[58,19],iconAnchor:[29,10]})}).addTo(ringLayer)
 }
 if(typeof drawTextRoute==='function')drawTextRoute();
 $('route-title').textContent=plan.airports.dep?.code||plan.airports.dest?.code?(plan.airports.dep?.code||'—')+'  →  '+(plan.airports.dest?.code||'—'):'Select departure and destination';
}
// iPad: preserve selection/caret while normalising aeronautical identifiers.
function uppercaseInput(input,event){
 if(event?.isComposing)return;
 const old=input.value,next=old.toUpperCase();
 if(old===next)return;
 const start=input.selectionStart,end=input.selectionEnd;
 input.value=next;
 if(start!==null&&end!==null)try{input.setSelectionRange(old.slice(0,start).toUpperCase().length,old.slice(0,end).toUpperCase().length)}catch{}
}
function codeInput(input){
 input.setAttribute('autocapitalize','characters');
 input.setAttribute('autocorrect','off');
 input.spellcheck=false;
 input.setAttribute('autocomplete','off');
}
function search(q,rows,limit=8){
 const t=q.trim().toUpperCase();if(!t)return[];
 return rows.filter(p=>p.code.toUpperCase()===t||(p.iata||'').toUpperCase()===t||p.code.toUpperCase().startsWith(t)||(p.iata||'').toUpperCase().startsWith(t)||p.name.toUpperCase().includes(t))
  .sort((a,b)=>score(b,t)-score(a,t)).slice(0,limit)
}
function score(p,t){return p.code.toUpperCase()===t?4:(p.iata||'').toUpperCase()===t?3:p.code.toUpperCase().startsWith(t)?2:1}
function resultList(target,items,choose){target.replaceChildren();for(const p of items){const b=btn(p.code+(p.iata?' / '+p.iata:'')+' · '+p.name,()=>choose(p),'');b.append(el('small',p.country+' · '+p.type,'result-meta'));target.append(b)}}
function fitPlan(){
 const pts=[...selectedAirports(),...plan.waypoints,...plan.rings.map(r=>r.point),...plan.closed];
 const b=L.latLngBounds([]);
 for(const p of pts)b.extend([p.lat,p.lon]);
 ringLayer.eachLayer(l=>{if(l.getBounds)b.extend(l.getBounds())});
 if(typeof textRouteLayer!=='undefined')textRouteLayer.eachLayer(l=>{if(l.getBounds)b.extend(l.getBounds());else if(l.getLatLng)b.extend(l.getLatLng())});
 if(!b.isValid()){map.setView([56,14],5);return}
 if(b.getNorthEast().equals(b.getSouthWest()))map.setView(b.getCenter(),7);else map.fitBounds(b,{padding:[35,35],maxZoom:8})
}
function field(container,key,title,p,onSelect,onRemove){
 const wrap=el('div',undefined,'field'),lab=el('label',title);wrap.append(lab);
 if(p){
  const selected=el('div',undefined,'chosen');selected.append(el('strong',p.code),el('span',p.name+(closed(p)?' · MANUAL CLOSURE':'')));
  const charts=el('a','Charts');charts.href='#charts';charts.onclick=e=>{e.preventDefault();window.openAipLibrary?.(p.code)};
  selected.append(charts,btn('×',onRemove));wrap.append(selected);
  const tools=el('div',undefined,'actions');tools.append(btn('Show on map',()=>map.setView([p.lat,p.lon],7)),btn('Rings',()=>openRingDialog(p)),btn(closed(p)?'Remove red cross':'Mark closed',()=>markClosed(p)));wrap.append(tools);
 }else{
  const input=el('input');input.placeholder='ICAO / IATA / name';codeInput(input);input.id='field-'+key;lab.htmlFor=input.id;
  const results=el('div',undefined,'results');const update=e=>{if(e?.isComposing)return;uppercaseInput(input,e);resultList(results,search(input.value,airports),onSelect)};input.oninput=update;input.addEventListener('compositionend',update);wrap.append(input,results);
 }
 container.append(wrap)
}
let extraEnroute=0;
function renderFields(){
 const container=$('airport-fields'),destination=$('destination-fields');container.replaceChildren();destination.replaceChildren();
 for(const [key,title] of roles)field(['dep','toalt'].includes(key)?container:destination,key,title,plan.airports[key],p=>{plan.airports[key]=p;change();fitPlan()},()=>{delete plan.airports[key];change()});
 const en=$('enroute-fields');en.replaceChildren();
 plan.enroute.forEach((p,i)=>field(en,'en'+i,'Enroute alternate '+(i+1),p,()=>{},()=>{plan.enroute.splice(i,1);change()}));
 if(extraEnroute)field(en,'ennew','New enroute alternate',null,p=>{if(!plan.enroute.some(x=>x.id===p.id))plan.enroute.push(p);extraEnroute=0;change();fitPlan()},()=>{})
}
function renderLists(){
 const w=$('waypoints');w.replaceChildren();
 plan.waypoints.forEach((p,i)=>{
  const item=el('div',undefined,'listitem');item.append(el('span',String(i+1)+'. '+p.code+' · '+p.type),btn('↑',()=>{if(i>0){[plan.waypoints[i-1],plan.waypoints[i]]=[plan.waypoints[i],plan.waypoints[i-1]];change()}}),btn('↓',()=>{if(i+1<plan.waypoints.length){[plan.waypoints[i+1],plan.waypoints[i]]=[plan.waypoints[i],plan.waypoints[i+1]];change()}}),btn('×',()=>{plan.waypoints.splice(i,1);change()}));w.append(item)
 });
 const c=$('ring-center');const prior=c.value;c.replaceChildren();c.append(new Option('Select a point or tap the map',''));
 for(const p of allCenters())c.append(new Option(p.code+' · '+p.name,p.id));
 if([...c.options].some(o=>o.value===prior))c.value=prior;
 else if(selectedCenter&&[...c.options].some(o=>o.value===selectedCenter))c.value=selectedCenter;
 const r=$('rings');r.replaceChildren();plan.rings.forEach((x,i)=>{const item=el('div',undefined,'listitem');item.append(el('span',x.point.code+' · '+x.nm+' NM'),btn(x.hidden?'Show':'Hide',()=>{x.hidden=!x.hidden;change()}),btn('Move',()=>startRingMove(i)),btn('×',()=>{plan.rings.splice(i,1);change()}));r.append(item)});
 const cl=$('closures');cl.replaceChildren();plan.closed.forEach(p=>{const item=el('div',undefined,'listitem');item.append(el('span','✕ '+p.code+' · manually marked'),btn('Remove',()=>markClosed(p)));cl.append(item)})
}
function change(){renderFields();renderLists();draw();drawLayers();save();if(typeof renderWeather==="function")renderWeather()}
function drawLayers(){
 airportLayer.clearLayers();navLayer.clearLayers();if(!ready)return;
 const b=map.getBounds(),zoom=map.getZoom();
 if($('layer-airports').checked&&zoom>=4){
  const chosen=new Set(selectedAirports().map(p=>p.id));
  const rows=airports.filter(p=>!chosen.has(p.id)&&(zoom>=7||p.type==='large_airport'||p.type==='medium_airport')&&b.contains([p.lat,p.lon])).slice(0,400);
  for(const p of rows){const m=airportSymbol(p,zoom);m.bindPopup(airportPopup(p)).addTo(airportLayer)}
 }
 if(zoom>=6){for(const p of nav.filter(p=>b.contains([p.lat,p.lon])&&$('layer-'+navGroup(p)).checked).slice(0,600)){const group=navGroup(p);navSymbol(p,group,zoom).bindPopup(navPopup(p)).addTo(navLayer)}}
}
map.on('moveend',drawLayers);
map.on('click',ev=>{let lat=ev.latlng.lat,lon=((ev.latlng.lng+180)%360+360)%360-180;$('lat').value=lat.toFixed(5);$('lon').value=lon.toFixed(5);centerPoint={id:'mapcenter',code:'MAP',name:'Selected map position',type:'manual',lat,lon,source:'User'};selectedCenter=centerPoint.id;renderLists();$('ring-center').value=centerPoint.id;status('Map position selected. Add a custom waypoint or rings.')});
$('add-enroute').onclick=()=>{extraEnroute=1;renderFields();$('field-ennew')?.focus()};
codeInput($('navsearch'));const updateNav=e=>{if(e?.isComposing)return;uppercaseInput($('navsearch'),e);resultList($('navresults'),search($('navsearch').value,[...plan.custom,...nav,...(typeof importedFixes!=='undefined'?importedFixes:[])]),p=>{plan.waypoints.push(p);$('navsearch').value='';$('navresults').replaceChildren();change();fitPlan()})};$('navsearch').oninput=updateNav;$('navsearch').addEventListener('compositionend',updateNav);
$('add-point').onclick=()=>{const name=$('point-name').value.trim().toUpperCase(),la=$('lat').value,lo=$('lon').value;const p={id:'u'+Date.now(),code:name,name,type:'Custom waypoint',lat:Number(la),lon:Number(lo),source:'User',country:'—'};if(!name||!la||!lo||!validPoint(p)){status('Enter a name and valid decimal coordinates.');return}plan.custom.push(p);plan.waypoints.push(p);$('point-name').value='';change();fitPlan()};
$('add-rings').onclick=()=>{const p=allCenters().find(x=>x.id===$('ring-center').value),values=$('ring-radii').value.split(/[;, ]+/).filter(Boolean).map(Number);if(!p||!values.length||values.length>10||values.some(v=>!Number.isFinite(v)||v<=0||v>2000)){status('Select a centre and enter 1–10 radii up to 2000 NM.');return}for(const nm of values){if(!plan.rings.some(r=>r.point.id===p.id&&r.nm===nm&&r.point.lat===p.lat&&r.point.lon===p.lon))plan.rings.push({point:{...p},nm})}change();fitPlan()};
$('ring-center').onchange=()=>selectedCenter=$('ring-center').value;
codeInput($('flightid'));const updateIdent=e=>{if(e?.isComposing)return;uppercaseInput($('flightid'),e);plan.flight=$('flightid').value;save()};$('flightid').oninput=updateIdent;$('flightid').addEventListener('compositionend',updateIdent);
$('fit').onclick=fitPlan;$('full').onclick=()=>{const full=document.body.classList.toggle('full');$('full').textContent=full?'Show plan panel':'Full map';setTimeout(()=>map.invalidateSize(),100)};
$('layer-airports').onchange=drawLayers;for(const id of ['layer-vor','layer-ndb','layer-dme'])$(id).onchange=drawLayers;
$('clear').onclick=()=>{if(confirm('Clear current plan? Save a plan file first if needed.')){plan=empty();extraEnroute=0;centerPoint=null;$('flightid').value='';change();fitPlan()}};
$('export').onclick=()=>{const u=URL.createObjectURL(new Blob([JSON.stringify({format:'airoperation-plan-0.7',...plan},null,2)],{type:'application/json'}));const a=el('a');a.href=u;a.download='airoperation-plan.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),500)};
$('import').onclick=()=>$('importfile').click();$('importfile').onchange=async()=>{try{const f=$('importfile').files[0];if(!f||f.size>1e6)throw Error('File missing or too large');const raw=JSON.parse(await f.text());if(!['airoperation-plan-0.4','airoperation-plan-0.5','airoperation-plan-0.6','airoperation-plan-0.7'].includes(raw.format))throw Error('Invalid plan format');plan=safePlan(raw);if(typeof routeDraftPlan!=='undefined')routeDraftPlan=null;$('flightid').value=plan.flight;change();fitPlan()}catch(e){status('Could not read plan file: '+e.message)}finally{$('importfile').value=''}};
renderFields();renderLists();draw();
window.addEventListener('DOMContentLoaded',()=>{Promise.all(['world','airports','navaids'].map(n=>fetch('./planner/'+n+'.json').then(r=>{if(!r.ok)throw Error('Read error '+n);return r.json()}))).then(([world,ap,nv])=>{worldLayer=L.geoJSON(world,{pane:'baseGeo',interactive:false,style:{color:'#647b80',weight:.7,fillColor:'#465957',fillOpacity:1}}).addTo(map);applyMapTheme();airports=ap.filter(validPoint);nav=nv.filter(validPoint);ready=true;drawLayers();draw();fitPlan();status(airports.length+' airports and '+nav.length+' navaids ready. Not AIRAC verified.')}).catch(e=>status('Could not load map data: '+e.message));});

let briefing=null;
try{briefing=JSON.parse(localStorage.getItem('airoperation-weather06')||'null')}catch{}
function renderWeather(){
 const box=$('weather-results');box.replaceChildren();if(!briefing)return;
 const codes=[...new Set(selectedAirports().map(p=>p.code))].sort();
 const same=JSON.stringify(codes)===JSON.stringify(briefing.airports);
 box.append(el('p',same?'Saved briefing – check times and validity before use.':'Saved briefing does not match selected airports. Retrieve again.','wxwarn'));
 for(const code of briefing.airports||[]){
  const chunk=el('div',undefined,'wxcard');chunk.append(el('strong',code));
  for(const kind of ['metar','taf']){
   const p=briefing[kind];chunk.append(el('div',kind.toUpperCase()+' · '+(p?.retrieved_utc||'not retrieved'),'small'));
   if(p?.error){chunk.append(el('p','Retrieval error: '+p.error,'wxwarn'));continue}
   const rows=(p?.reports||[]).filter(r=>r.icao===code);
   if(!rows.length)chunk.append(el('p','No report returned (not proof that no report exists)','wxwarn'));
   for(const r of rows)chunk.append(el('pre',r.raw));
  }
  box.append(chunk)
 }
 const a=el('a','Source: Aviation Weather Center');a.href='https://aviationweather.gov/data/api/';a.target='_blank';a.rel='noopener';box.append(a)
}
$('weather').onclick=()=>{
 const ids=[...new Set(selectedAirports().map(p=>p.code))];
 if(!ids.length){status('Select at least one airport first.');return}
 window.open('https://aviationweather.gov/metar/','_blank','noopener');
 status('External weather source opened. No live reports were retrieved here. Selected ICAO codes: '+ids.join(' '));
};
renderWeather();
