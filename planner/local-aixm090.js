/* Airoperation: local AIXM 5.1 / 5.1.1 subset reader for user-supplied publications.
 * Static display only. Do not infer airspace activity, route availability or clearance.
 * Browser-native DOMParser; module also exported for independent Node test.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.airoLocalAixm=api})(typeof globalThis==='undefined'?this:globalThis,function(){
'use strict';
function reader(version){
const A='http://www.aixm.aero/schema/'+version,G='http://www.opengis.net/gml/3.2',X='http://www.w3.org/1999/xlink',M=A+'/message';
const CRS=new Set(['urn:ogc:def:crs:EPSG::4326','http://www.opengis.net/def/crs/EPSG/0/4326']);
const kids=n=>Array.from(n?.childNodes||[]).filter(x=>x.nodeType===1);
const same=(n,ns,t)=>n?.namespaceURI===ns&&n.localName===t;
const many=(n,ns,t)=>kids(n).filter(x=>same(x,ns,t));
const one=(n,ns,t)=>{const a=many(n,ns,t);return a.length===1?a[0]:null};
const a=(n,t)=>one(n,A,t),g=(n,t)=>one(n,G,t);
const tx=n=>(n?.textContent||'').trim();
const at=(n,k)=>n?.getAttribute(k)||'';
const nil=n=>n?.getAttributeNS('http://www.w3.org/2001/XMLSchema-instance','nil')==='true';
const requireThat=(cond,msg)=>{if(!cond)throw Error(msg)};
const reID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function day(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T00:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s}
function baseDate(s){ // Only support date-only or explicit/unzoned midnight feature dates. No intraday assumptions.
 const m=/^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.0+)?Z?)?$/.exec(s);
 requireThat(m&&day(m[1]),'unsupported baseline date format');return m[1];
}
function period(n,date,window){
 const b=g(n,'beginPosition'),e=g(n,'endPosition');requireThat(b&&e,'missing time period');
 requireThat(baseDate(tx(b))<=date,'future baseline');
 if(tx(e)){requireThat(baseDate(tx(e))>date,'ended baseline');requireThat(['','before'].includes(at(e,'indeterminatePosition')),'unsupported end semantics')}
 else requireThat(at(e,'indeterminatePosition')==='unknown','unsupported open time period');
 if(window){requireThat(baseDate(tx(b))<=window.effective&&(!tx(e)||baseDate(tx(e))>=window.nextEffective),'feature validity does not cover selected publication window')}
}
function slice(f,date,window){
 const wrapper=many(f,A,'timeSlice');requireThat(wrapper.length===1&&kids(wrapper[0]).length===1,'multiple or missing timeslices');const s=kids(wrapper[0])[0];
 requireThat(s.namespaceURI===A&&s.localName===f.localName+'TimeSlice','unsupported timeslice');
 requireThat(tx(a(s,'interpretation'))==='BASELINE','non-baseline timeslice');
 period(g(g(s,'validTime'),'TimePeriod'),date,window);const lifetime=a(s,'featureLifetime');if(lifetime&&!nil(lifetime))period(g(lifetime,'TimePeriod'),date,window);return s;
}
function normalRef(h){
 const m=/^urn:uuid:(.+)$/i.exec(h)||/^uuid\.(.+)$/i.exec(h);
 if(m&&reID.test(m[1]))return 'uuid:'+m[1].toLowerCase();
 if(reID.test(h))return 'uuid:'+h.toLowerCase();
 requireThat(/^[A-Za-z_][A-Za-z0-9_.:-]{0,180}$/.test(h),'unsupported feature reference');
 return 'id:'+h;
}
function ref(n){
 const h=n?.getAttributeNS(X,'href')||'';
 requireThat(h.startsWith('#')||/^urn:uuid:/i.test(h),'external or unsupported reference');
 return normalRef(h.startsWith('#')?h.slice(1):h);
}
function featureIDs(f){
 const id=tx(g(f,'identifier')),xmlID=f.getAttributeNS(G,'id')||'';
 const keys=[];if(id)keys.push(normalRef(id));if(xmlID)keys.push(normalRef(xmlID));
 requireThat(keys.length,'missing feature ID');return [...new Set(keys)];
}
function parsePositions(nodes,crs){
 requireThat(CRS.has(crs),'missing/unsupported CRS');const out=[];
 for(const n of nodes){
 const c=at(n,'srsName')||crs;requireThat(c===crs&&(!at(n,'srsDimension')||at(n,'srsDimension')==='2'),'coordinate CRS/dimension mismatch');
 const values=tx(n).split(/\s+/).filter(Boolean).map(Number);
 requireThat(values.length>=2&&values.length%2===0&&(n.localName!=='pos'||values.length===2),'invalid coordinate list');
 for(let i=0;i<values.length;i+=2){const [lat,lon]=values.slice(i,i+2);requireThat(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=85&&Math.abs(lon)<=180,'invalid coordinate');out.push([lon,lat])}
 }
 requireThat(out.length>0&&out.every((p,i)=>!i||Math.abs(p[0]-out[i-1][0])<=180),'empty/antimeridian geometry');
 return out;
}
const equal=(p,q)=>p[0]===q[0]&&p[1]===q[1];
const near=(p,q)=>Math.max(Math.abs(p[0]-q[0]),Math.abs(p[1]-q[1]))<=.00005;
function append(out,next){if(out.length){requireThat(equal(out.at(-1),next[0]),'discontinuous curve');out.push(...next.slice(1))}else out.push(...next)}
function curve(c,crs){
 requireThat(same(c,A,'Curve')||same(c,G,'Curve'),'unsupported curve');
 crs=at(c,'srsName')||crs;requireThat(CRS.has(crs)&&(!at(c,'srsDimension')||at(c,'srsDimension')==='2'),'unsupported curve CRS/dimension');
 const seg=kids(g(c,'segments'));requireThat(seg.length>0,'empty curve');const out=[];
 for(const s of seg){
 requireThat(same(s,G,'GeodesicString')||same(s,G,'LineStringSegment'),'unsupported arc/circle/reference');
 const interp=at(s,'interpolation');requireThat(!interp||interp===(s.localName==='GeodesicString'?'geodesic':'linear'),'unsupported interpolation');
 const positions=kids(s);requireThat(positions.length>0&&((positions.length===1&&same(positions[0],G,'posList'))||positions.every(n=>same(n,G,'pos'))),'unsupported curve positions');
 const p=parsePositions(positions,crs);requireThat(p.length>=2,'short curve');append(out,p)
 }
 return out;
}
function location(s){const c=kids(a(s,'location'));requireThat(c.length===1&&(same(c[0],A,'Point')||same(c[0],A,'ElevatedPoint')),'unsupported point');requireThat(!at(c[0],'srsDimension')||at(c[0],'srsDimension')==='2','unsupported point dimension');const p=g(c[0],'pos');requireThat(p,'point position missing');return parsePositions([p],at(c[0],'srsName'))[0]}
function routeName(s){const prefix=tx(a(s,'designatorPrefix')),letter=tx(a(s,'designatorSecondLetter')),number=tx(a(s,'designatorNumber')),multiple=tx(a(s,'multipleIdentifier'));
 requireThat(!multiple&&/^[A-Z]$/.test(letter)&&/^\d{1,3}$/.test(number)&&/^[A-Z]?$/.test(prefix),'unsupported route designator');return prefix+letter+number}
function endpoint(s,k){const v=a(a(s,k),'EnRouteSegmentPoint'),choices=kids(v).filter(x=>x.namespaceURI===A&&x.localName.startsWith('pointChoice_'));requireThat(choices.length===1&&['pointChoice_fixDesignatedPoint','pointChoice_navaidSystem'].includes(choices[0].localName),'unsupported endpoint');return ref(choices[0])}
function ring(node,crs){
 const linear=g(node,'LinearRing');if(linear){const positions=kids(linear);requireThat(positions.length>0&&((positions.length===1&&same(positions[0],G,'posList'))||positions.every(n=>same(n,G,'pos'))),'unsupported linear ring');const out=parsePositions(positions,at(linear,'srsName')||crs);requireThat(out.length>=4&&equal(out[0],out.at(-1))&&new Set(out.slice(0,-1).map(p=>p.join(','))).size>=3,'polygon not explicitly closed');return out}
 const r=g(node,'Ring'),parts=kids(r);requireThat(parts.length>0,'unsupported polygon ring');const out=[];
 for(const m of parts){requireThat(same(m,G,'curveMember')&&kids(m).length===1,'unresolved curve member');append(out,curve(kids(m)[0],crs))}
 requireThat(out.length>=4&&equal(out[0],out.at(-1))&&new Set(out.slice(0,-1).map(p=>p.join(','))).size>=3,'polygon not explicitly closed');return out;
}
function altitude(v,k){const lim=a(v,k+'Limit'),value=tx(lim),unit=at(lim,'uom'),reference=tx(a(v,k+'LimitReference'));return value?[value,unit,reference].filter(Boolean).join(' '):'Not supplied'}
// Keep the published segment fields distinct from any computed/operational minima.
function segmentMetadata(s){
 const l=a(s,'length'),length=tx(l),level=tx(a(s,'level')),records=many(s,A,'availability').map(w=>a(w,'RouteAvailability'));
 const meta={};if(at(l,'uom')==='NM'&&/^\d+(?:\.\d+)?$/.test(length)&&Number(length)>0&&Number(length)<=10000)meta.lengthNM=length;
 if(['LOWER','UPPER','BOTH'].includes(level))meta.level=level;
 const entries=records.map(r=>({direction:tx(a(r,'direction')),status:tx(a(r,'status'))}));
 // The schedule, level bands, annotations and current restrictions are NOT evaluated.
 // A static single-direction marker is only derived from explicit OPEN record(s), never from geometry or track.
 if(entries.length&&entries.every(x=>['FORWARD','BACKWARD'].includes(x.direction)&&/^[A-Z0-9_:]+$/.test(x.status))){
  meta.availabilitySummary=[...new Set(entries.map(x=>x.direction+' '+x.status))].join(' / ');
  if(entries.every(x=>x.status==='OPEN'&&x.direction===entries[0].direction))meta.publishedDirection=entries[0].direction;
 }
 return meta;
}
function airspace(s){
 const parts=many(s,A,'geometryComponent');requireThat(parts.length===1,'multiple airspace volumes');
 const comp=a(parts[0],'AirspaceGeometryComponent'),op=a(comp,'operation');requireThat(!op||nil(op)||['BASE','UNION'].includes(tx(op)),'airspace Boolean operation unsupported');
 const v=a(a(comp,'theAirspaceVolume'),'AirspaceVolume');requireThat(v&&!a(v,'contributorAirspace'),'unresolved airspace volume dependency');
 const width=a(v,'width');requireThat(!width||nil(width)||!tx(width),'buffered airspace unsupported');
 const surface=a(a(v,'horizontalProjection'),'Surface');requireThat(surface,'unsupported airspace surface');
 const crs=at(surface,'srsName');requireThat(CRS.has(crs)&&(!at(surface,'srsDimension')||at(surface,'srsDimension')==='2'),'unsupported surface CRS');
 const patches=kids(g(surface,'patches'));requireThat(patches.length===1&&same(patches[0],G,'PolygonPatch'),'multi-patch surface unsupported');
 const p=patches[0];requireThat(many(p,G,'exterior').length===1,'missing exterior');const rings=[ring(g(p,'exterior'),crs),...many(p,G,'interior').map(v=>ring(v,crs))];
 return {rings,lower:altitude(v,'lower'),upper:altitude(v,'upper')};
}
function feature(geometry,properties){return {type:'Feature',geometry,properties}}
function makeParser(window,date,Parser=globalThis.DOMParser){
 requireThat(window&&day(window.effective)&&day(window.nextEffective)&&day(date)&&window.effective<=date&&date<window.nextEffective,'invalid supplied publication dates');
 const points=new Map(),routes=new Map(),segments=[],polygons=[],seen=new Set(),aliases=new Map(),counts={},rejections={};
 const add=(o,k)=>{o[k]=(o[k]||0)+1};
 const reject=(kind,e)=>add(rejections,kind+': '+e.message);
 function read(kind,xml){
  requireThat(typeof xml==='string'&&xml.length<=45*1024*1024&&!/<!\s*(?:DOCTYPE|ENTITY)/i.test(xml)&&!xml.includes('\0'),'invalid/oversize XML');
  const doc=new Parser().parseFromString(xml,'application/xml'),root=doc.documentElement;
  requireThat(root&&same(root,M,'AIXMBasicMessage')&&!doc.getElementsByTagName('parsererror').length,'unexpected AIXM document');
  const expected=new Set(['DesignatedPoint','Navaid','Route','RouteSegment','Airspace']);
  requireThat(expected,'unknown dataset kind');let matched=0;
  for(const mem of kids(root)){
   if(!same(mem,M,'hasMember')||kids(mem).length!==1)continue;
   const f=kids(mem)[0],k=f.localName;if(f.namespaceURI!==A)continue;if(!expected.has(k)){add(rejections,'Unsupported feature type: '+k);continue;}
   matched++;add(counts,k);
   try{
    const ids=featureIDs(f),id=ids[0];if(ids.some(v=>seen.has(v)))throw Error('duplicate feature identifier');for(const v of ids){seen.add(v);aliases.set(v,id)}
    const s=slice(f,date,window),designator=tx(a(s,'designator')),name=tx(a(s,'name')),type=tx(a(s,'type'));
    if(k==='DesignatedPoint'||k==='Navaid'){
     requireThat(/^[A-Z0-9-]{1,12}$/i.test(designator),'missing/unsupported point designator');
     points.set(id,{point:location(s),code:designator.toUpperCase(),name:name||designator,type,k});
    }else if(k==='Route')routes.set(id,routeName(s));
    else if(k==='RouteSegment'){
     const suffix=tx(a(s,'designatorSuffix'));requireThat(!suffix,'route segment suffix unsupported');
     segments.push({route:ref(a(s,'routeFormed')),start:endpoint(s,'start'),end:endpoint(s,'end'),coords:curve(a(a(s,'curveExtent'),'Curve')),lower:altitude(s,'lower'),upper:altitude(s,'upper'),meta:segmentMetadata(s)});
    }else{
     const z=airspace(s);requireThat(designator||name,'airspace identifier missing');
     polygons.push(feature({type:'Polygon',coordinates:z.rings},{identifier:designator||name,name,type,lower:z.lower,upper:z.upper,description:'Static published outline; activity and altitude applicability not determined.'}));
    }
   }catch(e){if(e.message==='duplicate feature identifier')throw e;reject(k,e)}
  }
  return matched;
 }
 function finish(){
  const features=[];
  for(const p of points.values())features.push(feature({type:'Point',coordinates:p.point},{identifier:p.code,name:p.name,type:p.k==='Navaid'?p.type:'Designated point',pointType:p.k==='DesignatedPoint'?p.type:'',description:p.k==='Navaid'?'Navaid reference location; no frequency data verified.':'Published designated point.'}));
  let resolved=0;
  for(const r of segments)try{
   const name=routes.get(aliases.get(r.route)),start=points.get(aliases.get(r.start)),end=points.get(aliases.get(r.end));requireThat(name&&start&&end,'unresolved route or endpoint');
   let c=r.coords;if(near(c[0],start.point)&&near(c.at(-1),end.point)){}else if(near(c[0],end.point)&&near(c.at(-1),start.point))c=[...c].reverse();else throw Error('curve does not match referenced endpoints');
   features.push(feature({type:'LineString',coordinates:c},{route:name,identifier:name,lower:r.lower,upper:r.upper,...r.meta,description:'Source segment '+start.code+' → '+end.code+'; published direction records only, schedule, level bands and restrictions not evaluated.'}));resolved++;
  }catch(e){reject('RouteSegment',e)}
  features.push(...polygons);requireThat(features.length,'No usable supported AIXM features; check the import report and source format');
  return {data:{type:'FeatureCollection',features},report:{input:counts,displayed:{points:points.size,routeSegments:resolved,airspaces:polygons.length},rejected:rejections,unverified:true}};
 }
 return {read,finish};
}
return {makeParser,day};
}
function create(version,window,Parser=globalThis.DOMParser){if(!['5.1','5.1.1'].includes(version))throw Error('Unsupported AIXM version');return reader(version).makeParser(window,window.effective,Parser)}
function detect(xml,Parser=globalThis.DOMParser){if(typeof xml!=='string'||xml.length>45*1024*1024||/<!\s*(?:DOCTYPE|ENTITY)/i.test(xml)||xml.includes('\0'))throw Error('Invalid or oversize XML');const doc=new Parser().parseFromString(xml,'application/xml'),root=doc.documentElement;if(!root||doc.getElementsByTagName('parsererror').length)throw Error('Invalid XML');if(root.localName==='AIXMBasicMessage'){const m=/^http:\/\/www\.aixm\.aero\/schema\/(5\.1(?:\.1)?)\/message$/.exec(root.namespaceURI||'');if(m)return m[1]}if(root.localName==='AIXM-Snapshot'&&root.getAttribute('version')==='4.5'&&!root.namespaceURI)return '4.5';throw Error('Unsupported message: use AIXM 5.1/5.1.1 BasicMessage or tested subset of 4.5 Snapshot, not updates/metadata')}
return {create,detect};
});
