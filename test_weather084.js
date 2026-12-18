'use strict';
// Mock DOM and Worker response contract. Run: node test_weather084.js
const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
class Node{
 constructor(tag,text=''){this.tag=tag;this.textContent=text;this.children=[];this.open=false;this.disabled=false;this.events={}}
 append(...items){this.children.push(...items)}
 replaceChildren(){this.children=[]}
 addEventListener(name,fn){this.events[name]=fn}
 showModal(){this.open=true}
 close(){this.open=false;this.events.close?.()}
 get text(){return [this.textContent,...this.children.map(n=>n.text)].join(' ')}
}
const ids=new Map(),$=id=>{if(!ids.has(id))ids.set(id,new Node(id));return ids.get(id)};
const events={},navigator={onLine:true},calls=[];
let now=Date.parse('2026-12-18T18:28:00Z'),flight=[{code:'ESMS',name:'Malmo'},{code:'EDDF',name:'Frankfurt'},{code:'EKCH',name:'Copenhagen'}];
class Clock extends Date{static now(){return now}}
const iso=t=>new Date(t).toISOString();
const response=(status,data)=>({status,ok:status===200,json:async()=>data});
const context={window:{addEventListener:(name,fn)=>events[name]=fn},navigator,$,el:(tag,text)=>new Node(tag,text),selectedAirports:()=>flight,
 Date:Clock,AbortController,encodeURIComponent,setTimeout:(fn,ms)=>{if(ms<15000)queueMicrotask(fn);return 1},clearTimeout:()=>{},setInterval:()=>{},
 fetch:async url=>{
  const u=new URL(url),kind=u.pathname.slice(1),code=u.searchParams.get('icao');calls.push([code,kind]);
  if(code==='EDDF'&&kind==='taf')return response(404,{error:'No weather report available',icao:code});
  if(code==='EKCH'&&kind==='metar')return response(502,{error:'Weather source unavailable'});
  const row=kind==='metar'?{icaoId:code==='ENGM'?'XXXX':code,obsTime:(now-(code==='EDDF'?100:8)*60000)/1000,rawOb:code+' SYNTHETIC METAR TEST'}:
  {icaoId:code,issueTime:iso(now-3600000),validTimeFrom:(now-3600000)/1000,validTimeTo:(now+(code==='EKCH'?-600000:3600000))/1000,rawTAF:code+' SYNTHETIC TAF TEST'};
  return response(200,{icao:code,type:kind.toUpperCase(),retrieved:iso(now),data:[row]});
 }};
vm.runInNewContext(fs.readFileSync('planner/weather084.js','utf8'),context);
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function run(){
 context.window.airoWeather.open();await tick();await tick();
 assert.equal(calls.length,6);
 const cards=$('wx-results').children;
 assert.equal(cards.length,3);
 assert.deepEqual(cards[0].children.filter(x=>x.tag==='section').map(x=>x.children[0].textContent),['METAR','TAF']);
 assert.match(cards[0].text,/ESMS SYNTHETIC METAR TEST.*ESMS SYNTHETIC TAF TEST/);
 assert.match(cards[1].text,/Age alert/);assert.match(cards[1].text,/No report returned/);
 assert.match(cards[2].text,/Retrieval failed/);assert.match(cards[2].text,/expired TAF/);
 context.window.airoWeather.open(flight[0]);assert.equal($('wx-results').children.length,1);
 $('wx-all').onclick();assert.equal($('wx-results').children.length,3);
 context.window.airoWeather.syncFlight();await tick();assert.equal(calls.length,6);
 flight.push({code:'ENGM',name:'Oslo'});context.window.airoWeather.syncFlight();await tick();await tick();
 assert.equal(calls.length,8);assert.match($('wx-results').text,/No matching readable report/);
 now+=31000;events.offline();$('wx-refresh').onclick();await tick();await tick();assert.equal(calls.length,16);
 navigator.onLine=false;events.offline();assert.equal($('wx-refresh').disabled,true);assert.match($('wx-status').textContent,/Offline/);
 assert.match($('wx-results').text,/last retrieved report only/);
 flight=[flight[0]];context.window.airoWeather.syncFlight();assert.equal($('wx-results').children.length,1);
 console.log('Weather tests passed: auto retrieval, ordering, missing/error/old/expired reports, wrong ICAO rejection, airport scope, refresh, offline warning, removal.');
}
run().catch(e=>{console.error(e);process.exitCode=1});
