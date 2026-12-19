'use strict';
// Plot only explicit DCT legs and uniquely matched imported airway paths.
// No procedure reconstruction, availability, direction or altitude validation.
const textRouteLayer=L.layerGroup().addTo(map);
let routeDraftPlan=null;
function exactFix(code,points){
 code=String(code).trim().toUpperCase().split('/')[0];
 const m=code.match(/^(\d{2})(\d{2})([NS])(\d{3})(\d{2})([EW])$/);
 if(m&&+m[2]<60&&+m[5]<60){const lat=(+m[1]+m[2]/60)*(m[3]==='S'?-1:1),lon=(+m[4]+m[5]/60)*(m[6]==='W'?-1:1);if(Math.abs(lat)<=85&&Math.abs(lon)<=180)return {id:'coord-'+code,code,name:code,type:'Coordinate',lat,lon};}
 const list=points.filter(p=>p.code.toUpperCase()===code||p.iata?.toUpperCase()===code);
 const uniq=[];for(const p of list){if(!uniq.some(x=>Math.abs(x.lat-p.lat)<0.00005&&Math.abs(x.lon-p.lon)<0.00005))uniq.push(p)}
 return uniq.length===1?uniq[0]:null;
}
function airwayPath(name,a,b,features){
 const nearC=(x,y)=>Math.abs(x[0]-y[0])<.00005&&Math.abs(x[1]-y[1])<.00005;
 const A=[a.lon,a.lat],B=[b.lon,b.lat];if(nearC(A,B))return null;
 const nodes=[],adj=[];let ambiguous=false;
 function node(c){
  const found=[];for(let i=0;i<nodes.length;i++)if(nearC(nodes[i],c))found.push(i);
  if(found.length>1){ambiguous=true;return found[0]}
  if(found.length)return found[0];
  const i=nodes.length;nodes.push(c);adj.push([]);return i;
 }
 const start=node(A),end=node(B);let edges=0;
 for(const f of features){
  if(String(f.properties.route||f.properties.identifier||f.properties.name||'').toUpperCase()!==name)continue;
  const lines=f.geometry.type==='LineString'?[f.geometry.coordinates]:f.geometry.type==='MultiLineString'?f.geometry.coordinates:[];
  for(const coords of lines){
   if(!Array.isArray(coords)||coords.length<2)continue;
   const ia=coords.map((c,i)=>nearC(A,c)?i:-1).filter(i=>i>=0),ib=coords.map((c,i)=>nearC(B,c)?i:-1).filter(i=>i>=0);
   if(ia.length>1||ib.length>1){ambiguous=true;continue}
   // Only explicit source segment endpoints or the requested fixes can form graph nodes.
   const cuts=[...new Set([0,coords.length-1,...ia,...ib])].sort((x,y)=>x-y);
   for(let j=1;j<cuts.length;j++){
    const c=coords.slice(cuts[j-1],cuts[j]+1),u=node(c[0]),v=node(c.at(-1));if(u===v){ambiguous=true;continue}
    if(++edges>5000)return null;
    adj[u].push({to:v,c});adj[v].push({to:u,c:[...c].reverse()});
   }
  }
 }
 if(ambiguous||!edges)return null;
 // Accept only one simple path. Do not select arbitrarily among route branches or duplicates.
 const seen=new Set([start]),paths=[];let scans=0,aborted=false;
 function walk(u,path){
  if(paths.length>1||aborted)return;if(++scans>10000||path.length>500){aborted=true;return}
  if(u===end){paths.push(path);return}
  for(const e of adj[u]){if(seen.has(e.to))continue;seen.add(e.to);walk(e.to,[...path,e.c]);seen.delete(e.to);if(paths.length>1||scans>10000)return}
 }
 walk(start,[]);
 if(paths.length!==1||aborted||scans>10000)return null;
 const result=[];for(const c of paths[0]){for(const p of c){const last=result.at(-1);if(!last||last[0]!==p[0]||last[1]!==p[1])result.push(p)}}
 return result.length>1?result.map(c=>[c[1],c[0]]):null;
}
function resolveTextRoute(text,dep,dest,points,features){
 const tokens=text.toUpperCase().trim().split(/\s+/).filter(Boolean).slice(0,200),legs=[],marks=[],unresolved=[];
 const status=tokens.map(t=>({token:t,ok:false,reason:'Not resolved in local data'}));
 const items=tokens.map((t,i)=>({label:t,index:i,point:t==='DCT'?null:exactFix(t,points)}));
 // Selected departure/destination are implicit endpoints. Avoid duplicate endpoints.
 if(dep&&items[0]?.label===dep.code){status[0].ok=true;status[0].reason='Selected departure';items.shift()}
 if(dest&&items.at(-1)?.label===dest.code){const last=items.pop();status[last.index].ok=true;status[last.index].reason='Selected destination'}
 items.unshift({point:dep,label:dep?.code,index:-1});items.push({point:dest,label:dest?.code,index:-1});
 let prev=null,between=[];
 const resolveConnector=(item,kind)=>{if(item.index>=0){status[item.index].ok=true;status[item.index].reason=kind+' segment plotted (not operationally validated)'}};
 for(const item of items){
  if(!item.point){if(item.label)between.push(item);continue}
  marks.push(item.point);
  if(item.index>=0){status[item.index].ok=true;status[item.index].reason='Point located (not operationally validated)'}
  const labels=between.map(x=>x.label);
  if(prev){
   if(between.length===1&&labels[0]==='DCT'){if(Math.abs(prev.lon-item.point.lon)<=180){legs.push({kind:'DCT',coords:[[prev.lat,prev.lon],[item.point.lat,item.point.lon]]});resolveConnector(between[0],'DCT')}else unresolved.push(prev.code+' DCT '+item.point.code+' (dateline not supported)')}
   else if(between.length===1){const path=airwayPath(labels[0],prev,item.point,features);if(path){legs.push({kind:labels[0],coords:path});resolveConnector(between[0],'Airway')}else unresolved.push([prev.code,...labels,item.point.code].join(' '))}
   else unresolved.push([prev.code,...labels,item.point.code].join(' ')+' (no resolved connector)');
  }else if(between.length)unresolved.push(labels.join(' ')+' → '+item.point.code);
  prev=item.point;between=[];
 }
 if(between.length)unresolved.push(between.map(x=>x.label).join(' '));
 return {legs,marks,unresolved,status};
}
function showRouteTokens(result){
 const box=$('route-tokens');box.replaceChildren();
 if($('route-text').value.trim().toUpperCase()!==plan.routeText){box.append(el('span','Press Enter / Plot route to check changes.','small'));return}
 const matches=[...$('route-text').value.matchAll(/\S+/g)];
 for(const [i,t] of result.status.entries()){
  const b=btn(t.token,()=>{const m=matches[i];if(m){$('route-text').focus();$('route-text').setSelectionRange(m.index,m.index+m[0].length)}},'route-token '+(t.ok?'token-found':'token-missing'));b.title=t.reason;b.setAttribute('aria-label',t.token+' — '+t.reason);box.append(b)
 }
}
function drawTextRoute(){
 textRouteLayer.clearLayers();
 if(routeDraftPlan!==plan.docId){$('route-text').value=plan.routeText;routeDraftPlan=plan.docId}
 if(!plan.routeText){$('route-tokens').replaceChildren();$('route-result').textContent='Paste an ATS route string. Unresolved segments stay disconnected.';return}
 const known=[...nav,...airports,...plan.custom,...plan.waypoints.filter(p=>(!String(p.id).startsWith("import-")||String(p.id).startsWith("import-manual-"))),...importedFixes];
 const features=typeof activeImportedDatasets==='function'?activeImportedDatasets().flatMap(d=>d.data.features):imported?.data.features||[];
 const result=resolveTextRoute(plan.routeText,plan.airports.dep,plan.airports.dest,known,features);showRouteTokens(result);
 for(const leg of result.legs){
  L.polyline(leg.coords,{color:'#192638',weight:7,opacity:.8,interactive:false}).addTo(textRouteLayer);
  L.polyline(leg.coords,{color:'#ed7cda',weight:4,opacity:.95,dashArray:leg.kind==='DCT'?'8 5':null}).bindTooltip(el('span',leg.kind+' · route sketch'),{sticky:true}).addTo(textRouteLayer);
 }
 for(const p of unique(result.marks).filter(x=>x.id!==plan.airports.dep?.id&&x.id!==plan.airports.dest?.id)){
  labelMarker(p,'#ed7cda',5,true).bindPopup(el('div',p.code+' · '+coordinateText(p)+' · unverified point')).addTo(textRouteLayer)
 }
 $('route-result').textContent=result.legs.length+' segment(s) plotted · '+result.unresolved.length+' unresolved gap(s). '+(result.unresolved.length?'Unresolved: '+result.unresolved.join(' | '):'No inferred SID/STAR or operational clearance.')+' · Sketch only.';
}
codeInput($('route-text'));$('route-text').value=plan.routeText;routeDraftPlan=plan.docId;
$('plot-route').onclick=()=>{const text=$('route-text').value.trim().toUpperCase();if(text.split(/\s+/).length>200){$('route-result').textContent='Maximum 200 tokens.';return}$('route-text').value=text;plan.routeText=text;draw();save();fitPlan()};
$('clear-route').onclick=()=>{plan.routeText='';$('route-text').value='';draw();save()};
$('route-text').onkeydown=ev=>{if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();$('plot-route').click()}};
const updateRouteInput=e=>{if(e?.isComposing)return;uppercaseInput($('route-text'),e);$('route-tokens').replaceChildren();$('route-result').textContent='Press Enter / Plot route to check changes. Map shows the last plotted route.'};$('route-text').oninput=updateRouteInput;$('route-text').addEventListener('compositionend',updateRouteInput);
drawTextRoute();
