/* AIXM 4.5 Snapshot subset for user-supplied files. No delta/NOTAM processing,
   no inferred availability or clearance, no arbitrary datum transforms. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.airoLocal45=api})(typeof globalThis==='undefined'?this:globalThis,function(){
'use strict';
const kids=n=>Array.from(n?.childNodes||[]).filter(x=>x.nodeType===1&&!x.namespaceURI);
const many=(n,k)=>kids(n).filter(x=>x.localName===k);
const one=(n,k)=>{const a=many(n,k);return a.length===1?a[0]:null};
const tx=n=>(n?.textContent||'').trim();
const get=(n,k)=>tx(one(n,k));
const assert=(x,m)=>{if(!x)throw Error(m)};
const mids=n=>n?.getAttribute('mid')||'';
const key=(n,k)=>{const id=mids(n);assert(/^[A-Za-z0-9_.:-]{1,180}$/.test(id),'missing/unsupported feature mid');return k+':'+id};
function angle(v,lat){
 const n=lat?2:3,hem=lat?'NS':'EW',r=new RegExp('^(\\d{'+n+'})(\\d{2})(\\d{2}(?:\\.\\d+)?)(['+hem+'])$'),d=new RegExp('^(\\d{1,'+n+'}(?:\\.\\d+)?)(['+hem+'])$');let m=r.exec(v),value,h;
 if(m){assert(+m[2]<60&&+m[3]<60,'invalid DMS');value=+m[1]+(+m[2])/60+(+m[3])/3600;h=m[4]}
 else{m=d.exec(v);assert(m,'unsupported coordinate format');value=+m[1];h=m[2]}
 assert(Number.isFinite(value)&&value<=(lat?85:180),'coordinate out of range');return h==='S'||h==='W'?-value:value;
}
function pos(n,datum){assert(datum==='WGE','WGS84 datum not explicit');return [angle(get(n,'geoLong'),false),angle(get(n,'geoLat'),true)]}
const near=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))<.00005;
const f=(type,coordinates,properties)=>({type:'Feature',geometry:{type,coordinates},properties});
function makeParser(window,Parser=globalThis.DOMParser){
 const counts={},rejected={},points=new Map(),routeSegments=[],segmentsSeen=new Set(),zones=new Map(),borders=new Map(),seenBorders=new Set(),badBorders=new Set(),complexZones=new Set();
 const inc=(o,k)=>{o[k]=(o[k]||0)+1};
 const reject=(k,e)=>inc(rejected,k+': '+e.message);
 const types={Dpn:'Designated point',Vor:'VOR',Ndb:'NDB',Dme:'DME',Tcn:'TACAN'};
 function read(kind,xml){
  assert(typeof xml==='string'&&xml.length<=45*1024*1024&&!/<!\s*(?:DOCTYPE|ENTITY)/i.test(xml)&&!xml.includes('\0'),'invalid/oversize XML');
  const doc=new Parser().parseFromString(xml,'application/xml'),root=doc.documentElement;
  assert(root?.localName==='AIXM-Snapshot'&&!root.namespaceURI&&root.getAttribute('version')==='4.5'&&!doc.getElementsByTagName('parsererror').length,'not an AIXM 4.5 Snapshot');
  // Full snapshot only; effective timestamp must match the user-supplied issue.
  const effective=root.getAttribute('effective')||'';
  assert(/^\d{4}-\d{2}-\d{2}(?:T00:00:00(?:\.0+)?Z?)?$/.test(effective)&&effective.slice(0,10)===window.effective,'snapshot date does not match supplied effective date');
  for(const n of kids(root)){
   const k=n.localName;inc(counts,k);
   try{
    if(types[k]){
     const uid=one(n,k+'Uid'),id=key(uid,k),code=get(uid,'codeId');assert(/^[A-Z0-9-]{1,12}$/i.test(code),'invalid point code');assert(!points.has(id),'duplicate feature identifier');
     points.set(id,{point:pos(uid,get(n,'codeDatum')||get(uid,'codeDatum')),code:code.toUpperCase(),name:get(n,'txtName')||code,type:types[k]});
    }else if(k==='Rsg'){
     const uid=one(n,'RsgUid'),id=key(uid,k),route=one(uid,'RteUid'),desig=get(route,'txtDesig'),loc=get(route,'txtLocDesig');
     assert(/^[A-Z]{1,3}\d{1,4}$/.test(desig)&&!loc,'unsupported route designator');
     assert(!segmentsSeen.has(id),'duplicate feature identifier');segmentsSeen.add(id);
     const endpoint=suffix=>{const e=kids(uid).filter(x=>Object.keys(types).some(t=>x.localName===t+'Uid'+suffix));assert(e.length===1,'unsupported route endpoint');const q=e[0],t=q.localName.slice(0,-('Uid'+suffix).length);return {id:key(q,t),code:get(q,'codeId'),raw:q}};
     const level=get(n,'codeLvl'),length=get(n,'valLen'),meta={};if(['L','U','B'].includes(level))meta.level={L:'LOWER',U:'UPPER',B:'BOTH'}[level];
     if(get(n,'uomLen')==='NM'&&/^\d+(?:\.\d+)?$/.test(length)&&+length>0&&+length<10000)meta.lengthNM=length;
     routeSegments.push({name:desig,start:endpoint('Sta'),end:endpoint('End'),meta});
    }else if(k==='Ase'){
     const uid=one(n,'AseUid'),id=key(uid,'Ase'),code=get(uid,'codeId'),type=get(uid,'codeType'),name=get(n,'txtName');assert(code||name,'invalid airspace');assert(!zones.has(id),'duplicate feature identifier');
     const limit=which=>[get(n,'valDistVer'+which),get(n,'uomDistVer'+which),get(n,'codeDistVer'+which)].filter(Boolean).join(' ');
     zones.set(id,{identifier:code||name,name,type,lower:limit('Lower'),upper:limit('Upper')});
    }else if(k==='Abd'){
     const uid=one(n,'AbdUid'),id=key(one(uid,'AseUid')||one(n,'AseUid'),'Ase');
     if(seenBorders.has(id)){badBorders.add(id);throw Error('multiple borders, holes or components unsupported')}seenBorders.add(id);
     // No circle / arc / political border reference / corridor interpolation.
     const rows=many(n,'Avx');assert(rows.length>=3&&!one(n,'Circle'),'unsupported airspace boundary');
     assert(rows.every(x=>get(x,'codeType')==='GRC'&&!one(x,'GbrUid')),'non-GRC segment unsupported');
     const p=rows.map(x=>pos(x,get(x,'codeDatum')));
     assert(new Set(p.map(x=>x.join(','))).size>=3,'degenerate boundary');
     // AIXM 4.5 explicitly defines airspace borders as closed (last -> first).
     if(!near(p[0],p.at(-1)))p.push(p[0]);else {assert(p[0][0]===p.at(-1)[0]&&p[0][1]===p.at(-1)[1],'ambiguous closing vertex')}
     assert(p.every((x,i)=>!i||Math.abs(x[0]-p[i-1][0])<=180),'antimeridian geometry unsupported');
     borders.set(id,p);
    }else if(k==='Adg'||k==='Acr'){const uid=one(n,k+'Uid');const a=one(uid,'AseUid')||one(n,'AseUid')||one(n,'AseUidBase');if(a)complexZones.add(key(a,'Ase'));inc(rejected,'Unsupported feature type: '+k)}
    else inc(rejected,'Unsupported feature type: '+k);
   }catch(e){if(e.message==='duplicate feature identifier')throw e;reject(k,e)}
  }
 }
 function finish(){
  const features=[];for(const p of points.values())features.push(f('Point',p.point,{identifier:p.code,name:p.name,type:p.type,description:'User-supplied AIXM 4.5 reference point.'}));
  let resolved=0,airspaces=0;
  for(const r of routeSegments)try{
   const a=points.get(r.start.id),b=points.get(r.end.id);assert(a&&b&&a.code===r.start.code.toUpperCase()&&b.code===r.end.code.toUpperCase(),'unresolved or mismatched endpoint');
   for(const [e,p] of [[r.start,a],[r.end,b]])if(get(e.raw,'geoLat')||get(e.raw,'geoLong'))assert(near(pos(e.raw,'WGE'),p.point),'endpoint coordinate mismatch');
   assert(!near(a.point,b.point)&&Math.abs(a.point[0]-b.point[0])<=180,'degenerate or wrapped segment');
   features.push(f('LineString',[a.point,b.point],{identifier:r.name,route:r.name,...r.meta,description:'Source segment '+a.code+' → '+b.code+'; schematic endpoint connection only; exact geometry and availability not verified.'}));resolved++;
  }catch(e){reject('Rsg',e)}
  for(const [id,z] of zones){const p=borders.get(id);if(!p||badBorders.has(id)||complexZones.has(id)){inc(rejected,'Ase: unsupported/unresolved boundary');continue}
   features.push(f('Polygon',[p],{...z,description:'Approximate GRC vertex outline from AIXM 4.5; activity, geometry and altitude applicability not verified.'}));airspaces++;
  }
  assert(features.length,'No usable supported AIXM 4.5 objects');
  return {data:{type:'FeatureCollection',features},report:{input:counts,displayed:{points:points.size,routeSegments:resolved,airspaces},rejected,unverified:true}};
 }
 return {read,finish};
}
return {makeParser,angle};
});
