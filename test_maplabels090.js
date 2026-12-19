'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const code=fs.readFileSync('planner/layers07.js','utf8'),ctx=vm.createContext({});
vm.runInContext(code.slice(code.indexOf('const rectOverlap'),code.indexOf('function updateLayerCoverage')),ctx);
const box={x0:0,x1:400,y0:0,y1:300};
function candidate(name,a,b){return ctx.airwayLabelCandidate(name,{x:a[0],y:a[1]},{x:b[0],y:b[1]},box)}
const horiz=candidate('L975',[-50,100],[500,100]);assert.equal(horiz.x,200);assert.equal(horiz.y,100);assert.equal(horiz.angle,0);
const reverse=candidate('L975',[300,150],[100,150]);assert.equal(reverse.angle,0);
const vertical=candidate('N851',[80,-50],[80,360]);assert.equal(vertical.angle,90);
assert.equal(candidate('T508',[20,20],[30,20]),null);assert.equal(candidate('T508',[-80,20],[-20,20]),null);
const same=candidate('M725',[-50,100],[500,100]),separate=candidate('N851',[100,220],[300,220]);const picked=ctx.selectAirwayLabels([horiz,same,separate],[]);assert.equal(picked.length,2);assert(picked.some(x=>x.name==='N851'));
const close=candidate('L975',[180,160],[260,160]),far=candidate('L975',[300,260],[400,260]);assert.equal(ctx.selectAirwayLabels([horiz,close,far],[]).length,2);
assert.equal(ctx.selectAirwayLabels([horiz],[horiz.bounds]).length,0);
console.log('Airway label clipping, rotation, collision and repeat-spacing tests passed.');

const meta=ctx.segmentLabelMeta({lengthNM:'17.1',lower:'4000 FT MSL',upper:'245 FL STD',publishedDirection:'FORWARD'});
assert.equal(meta.length,'17.1 NM');assert.equal(meta.limits,'4000 ft MSL–FL245');
const forward=ctx.airwayLabelCandidate('T909',{x:40,y:150},{x:360,y:150},box,meta);assert.equal(forward.title,'T909 ›');
const backward=ctx.airwayLabelCandidate('T909',{x:360,y:150},{x:40,y:150},box,meta);assert.equal(backward.title,'‹ T909');
assert.equal(ctx.segmentLabelMeta({lengthNM:'garbage',lower:'3000 FT',upper:'245 FL STD',publishedDirection:'COND'}).limits,'');
assert.equal(ctx.segmentLabelMeta({publishedDirection:'COND'}).direction,'');
assert(ctx.airwayLevelMatches({level:'BOTH'},'UPPER',true));assert(ctx.airwayLevelMatches({level:'BOTH'},'LOWER',true));assert(!ctx.airwayLevelMatches({level:'LOWER'},'UPPER',true));assert(!ctx.airwayLevelMatches({level:'UPPER'},'UPPER',false));assert(ctx.airwayLevelMatches({},'ALL',false));
console.log('Segment metadata formatting, source arrows and level filters passed');
