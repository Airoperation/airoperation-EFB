'use strict';
// Local original PDF archives. No network download, no extraction to filesystem.
const ZIP_LIMIT=2*1024*1024*1024,CHART_LIMIT=64*1024*1024;
const zipU16=(v,i)=>v.getUint16(i,true),zipU32=(v,i)=>v.getUint32(i,true);
async function zipDirectory(blob){
 if(blob.size<22||blob.size>ZIP_LIMIT)throw Error('ZIP archive must be 22 bytes to 2 GB.');
 const tailStart=Math.max(0,blob.size-65557),tail=new DataView(await blob.slice(tailStart).arrayBuffer());let e=-1;
 for(let i=tail.byteLength-22;i>=0;i--)if(zipU32(tail,i)===0x06054b50&&i+22+zipU16(tail,i+20)===tail.byteLength){e=i;break}
 if(e<0)throw Error('ZIP end record not found.');
 if(zipU16(tail,e+4)||zipU16(tail,e+6)||zipU16(tail,e+8)!==zipU16(tail,e+10))throw Error('Multi-part ZIP is not supported.');
 const count=zipU16(tail,e+10),size=zipU32(tail,e+12),offset=zipU32(tail,e+16);
 if(count===65535||size===0xffffffff||offset===0xffffffff||count>50000||size>32*1024*1024||offset+size>tailStart+e)throw Error('ZIP64 or oversized directory is not supported.');
 const view=new DataView(await blob.slice(offset,offset+size).arrayBuffer()),entries=[];let pos=0;
 for(let i=0;i<count;i++){
  if(pos+46>view.byteLength||zipU32(view,pos)!==0x02014b50)throw Error('Malformed central directory.');
  const flags=zipU16(view,pos+8),method=zipU16(view,pos+10),crc=zipU32(view,pos+16),compressed=zipU32(view,pos+20),uncompressed=zipU32(view,pos+24),n=zipU16(view,pos+28),x=zipU16(view,pos+30),c=zipU16(view,pos+32),local=zipU32(view,pos+42),next=pos+46+n+x+c;
  if(next>view.byteLength)throw Error('Truncated central directory.');
  const path=new TextDecoder('utf-8').decode(new Uint8Array(view.buffer,pos+46,n)).replace(/\\/g,'/');
  if(/\.pdf$/i.test(path)&&!(flags&1)&&[0,8].includes(method)&&compressed>0&&uncompressed>0&&uncompressed<=CHART_LIMIT&&local+30<offset&&compressed<=offset-local&&!path.startsWith('/')&&!path.split('/').includes('..')){
   entries.push({path,flags,method,crc,compressed,uncompressed,local})
  }
  pos=next;
 }
 return entries
}
function chartIdentity(path,knownCodes){
 const upper=path.toUpperCase(),parts=upper.split('/'),filename=parts.at(-1),name=path.split('/').at(-1).replace(/\.pdf$/i,'');
 // Explicit national convention "Charts/AD/<ICAO>/..." is accepted worldwide.
 let icao=null;const explicit=upper.match(/(?:^|\/)CHARTS?\/AD\/([A-Z]{4})\//);
 if(explicit)icao=explicit[1];
 else{const tokens=[...new Set(upper.replace(/[^A-Z0-9]/g,' ').match(/\b[A-Z]{4}\b/g)||[])].filter(x=>knownCodes.has(x));if(tokens.length===1)icao=tokens[0]}
 if(!icao)return null;
 const words=upper.replace(/[_./-]/g,' ');let category='Other';
 if(/\b(?:IAC|APPROACH|APCH)\b/.test(words))category='Approach';
 else if(/\bSID\b/.test(words)&&/\bSTAR\b/.test(words))category='SID / STAR';
 else if(/\bSID\b/.test(words))category='SID';
 else if(/\bSTAR\b/.test(words))category='STAR';
 else if(/\b(?:ADC|TAXI|PARKING|DOCKING|APDC)\b|\bAD CHART\b|\bAERODROME CHART\b/.test(words))category='Airport / Taxi';
 // An ambiguous filename outside a designated chart directory is not treated as a chart.
 if(category==='Other'&&!explicit)return null;
 const rw=words.match(/\bRWY\s*((?:0[1-9]|[12][0-9]|3[0-6])[LRC]?(?:\s*\/??\s+(?:0[1-9]|[12][0-9]|3[0-6])[LRC]?)?)/);
 return {icao,name:name.slice(0,180),category,rwy:rw?rw[1].trim().replace(/\s+/g,' / '):''}
}
function zipCRC(bytes){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return (crc^0xffffffff)>>>0}
async function archivePDF(blob,entry){
 const h=new DataView(await blob.slice(entry.local,entry.local+30).arrayBuffer());
 if(h.byteLength!==30||zipU32(h,0)!==0x04034b50||zipU16(h,8)!==entry.method||zipU16(h,6)&1)throw Error('Invalid local ZIP record.');
 const start=entry.local+30+zipU16(h,26)+zipU16(h,28),end=start+entry.compressed;
 if(end>blob.size||entry.uncompressed>CHART_LIMIT)throw Error('Invalid PDF size.');
 let stream=blob.slice(start,end).stream();
 if(entry.method===8){if(typeof DecompressionStream==='undefined')throw Error('This browser does not support ZIP decompression.');try{stream=stream.pipeThrough(new DecompressionStream('deflate-raw'))}catch{throw Error('Raw DEFLATE is not supported on this device.')}}
 const reader=stream.getReader(),out=new Uint8Array(entry.uncompressed);let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(n+value.length>out.length)throw Error('Decompressed data exceeds expected size.');out.set(value,n);n+=value.length}}
 catch(e){await reader.cancel().catch(()=>{});throw e}
 if(n!==entry.uncompressed||zipCRC(out)!==entry.crc||new TextDecoder().decode(out.subarray(0,5))!=='%PDF-')throw Error('PDF checksum or format failed.');
 return new Blob([out],{type:'application/pdf'})
}
const archiveDB=()=>new Promise((resolve,reject)=>{const r=indexedDB.open('airoperation-aip-archives083',1);r.onupgradeneeded=()=>{r.result.createObjectStore('indexes',{keyPath:'id'});r.result.createObjectStore('blobs')};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
async function archiveTxn(mode,stores,action){const db=await archiveDB();return new Promise((ok,fail)=>{const t=db.transaction(stores,mode),r=action(t);t.oncomplete=()=>{db.close();ok(r?.result)};t.onabort=t.onerror=()=>{db.close();fail(t.error||Error('Archive storage failed'))}})}
let archiveIndexes=[],archiveUrls=new Map();
async function refreshArchives(){archiveIndexes=await archiveTxn('readonly',['indexes'],t=>t.objectStore('indexes').getAll());drawArchiveList();await renderFlightCharts()}
window.archiveChartIndex=async(ordered,today)=>{
 const result={};for(const [,p] of ordered)result[p.code]=archiveIndexes.filter(a=>effectiveNow(a,today)).flatMap(a=>a.charts.filter(c=>c.icao===p.code));return result
};
window.resolveArchiveChart=async c=>{
 if(archiveUrls.has(c.key))return archiveUrls.get(c.key);
 const blob=await archiveTxn('readonly',['blobs'],t=>t.objectStore('blobs').get(c.archiveId));
 if(!blob)throw Error('Local archive missing.');
 const pdf=await archivePDF(blob,c.entry),url=URL.createObjectURL(pdf);
 archiveUrls.set(c.key,url);
 if(archiveUrls.size>8){const key=archiveUrls.keys().next().value;URL.revokeObjectURL(archiveUrls.get(key));archiveUrls.delete(key)}
 return url
};
function drawArchiveList(){
 const host=$('archive-list');if(!host)return;host.replaceChildren();
 if(!archiveIndexes.length)host.append(el('p','No AIP archives stored.','small'));
 const today=new Date().toISOString().slice(0,10);
 for(const a of archiveIndexes){
  const r=el('div',undefined,'stored-chart'),d=el('div');d.append(el('strong',a.source),el('p',a.file+' · '+a.charts.length+' recognised PDF reference(s) · '+new Set(a.charts.map(c=>c.icao)).size+' airports · '+Math.round(a.bytes/1048576)+' MB','small'),el('p','Issue '+a.effective+' → '+a.validUntil+' (exclusive) · '+(effectiveNow(a,today)?'date-window match; not validated':'outside effective window · excluded'),'small'));
  r.append(d,btn('Remove',async()=>{if(!confirm('Remove this local archive and its index?'))return;try{await archiveTxn('readwrite',['indexes','blobs'],t=>{t.objectStore('indexes').delete(a.id);t.objectStore('blobs').delete(a.id)});for(const c of a.charts){if(archiveUrls.has(c.key)){URL.revokeObjectURL(archiveUrls.get(c.key));archiveUrls.delete(c.key)}}await refreshArchives()}catch(e){$('archive-status').textContent=e.message}},'quiet'));host.append(r)
 }
}
$('archive-add').onclick=async()=>{
 const b=$('archive-add');b.disabled=true;$('archive-status').textContent='Reading archive directory…';
 try{
  const file=$('archive-file').files[0],source=$('archive-source').value.trim(),effective=$('archive-from').value,validUntil=$('archive-until').value;
  if(!file||!source||!validDate(effective)||!validDate(validUntil)||validUntil<=effective||!$('archive-rights').checked)throw Error('Choose a ZIP, source, effective dates and confirm permission.');
  if(!ready)throw Error('Wait for the airport directory to finish loading.');
  const entries=await zipDirectory(file),codes=new Set(airports.map(p=>p.code)),id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),charts=[],used=new Set();
  for(const entry of entries){
   if(used.has(entry.path))continue;const identity=chartIdentity(entry.path,codes);if(!identity)continue;used.add(entry.path);
   const meta={...identity,source,effective,validUntil,origin:'archive',archiveId:id,entry};meta.key=await catalogKey({...meta,href:'local-archive:'+id+'/'+entry.path});charts.push(meta)
  }
  if(!charts.length)throw Error('No recognisable airport chart PDFs in this ZIP. This does not mean the AIP has no charts; its structure may need an adapter.');
  if(navigator.storage?.estimate){const q=await navigator.storage.estimate();if(q.quota&&q.usage+file.size>q.quota*.98)throw Error('Not enough estimated local storage for this archive.');}
  const index={id,source,effective,validUntil,file:file.name,bytes:file.size,charts};
  $('archive-status').textContent='Saving original ZIP and index locally…';
  await archiveTxn('readwrite',['indexes','blobs'],t=>{t.objectStore('indexes').put(index);t.objectStore('blobs').put(file,id)});
  $('archive-status').textContent=charts.length+' recognised chart PDF reference(s) indexed. Categories inferred from filenames; verify against original AIP.';
  $('archive-file').value='';$('archive-rights').checked=false;await refreshArchives()
 }catch(e){$('archive-status').textContent='Archive import failed: '+e.message}finally{b.disabled=false}
};
refreshArchives().catch(e=>{$('archive-status').textContent='Archive storage unavailable: '+e.message;drawArchiveList()});
