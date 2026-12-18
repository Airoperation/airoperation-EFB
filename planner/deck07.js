'use strict';
// The same flight-order rail stays visible when opening a chart.
const deckCategories=[['APT','Airport / Taxi'],['SID','SID'],['STAR','STAR'],['APP','Approach'],['INFO','Info'],['ALL','All']];
let deckOrder=[],activeAirport=null,activeCategory='All',visibleCharts=[],activeKey=null,pinOnly=false,preparing=false,chartPlanId=null;
// Match only explicitly listed runway designators. Untagged source charts remain visible separately.
function chartRunways(c){
 const runways=new Set();
 const read=t=>{for(const r of String(t||'').matchAll(/(?:^|[^A-Z0-9])((?:0[1-9]|[12][0-9]|3[0-6])[LRC]?)(?=$|[^A-Z0-9])/g))runways.add(r[1])};
 read(c.rwy);
 for(const m of c.name.toUpperCase().matchAll(/\bRWYS?\s*[: ]?((?:0[1-9]|[12][0-9]|3[0-6])[LRC]?(?:\s*(?:[,/&_–-]|AND)\s*(?:0[1-9]|[12][0-9]|3[0-6])[LRC]?)*)/g))read(m[1]);
 return [...runways].sort();
}
function catMatch(c,cat){return cat==='All'||c.category===cat||(['SID','STAR'].includes(cat)&&c.category==='SID / STAR')}
function runwayMatch(c,rwy){const r=chartRunways(c);return !rwy||!r.length||r.includes(rwy)}
function procedureNames(c,rwy){return plan.procedureBookmarks.filter(b=>b.key===c.key&&(!rwy||b.runway===rwy))}
function runwayOptions(charts,selected=''){
 const s=el('select');s.setAttribute('aria-label','Runway filter');const all=el('option','All runways');all.value='';s.append(all);
 for(const r of [...new Set(charts.flatMap(chartRunways))].sort()){const o=el('option','RWY '+r);o.value=r;s.append(o)}
 s.value=[...s.options].some(o=>o.value===selected)?selected:'';return s
}
function setDeck(on){
 $('flight-deck').hidden=!on;$('setup-content').hidden=on;$('mode-setup').setAttribute('aria-pressed',String(!on));$('mode-deck').setAttribute('aria-pressed',String(on));
 if(!on)closeChart();
 if(document.body.classList.contains('full'))$('full').click();
}
$('mode-setup').onclick=()=>setDeck(false);$('mode-deck').onclick=()=>setDeck(true);
function renderDeck(ordered=deckOrder){
 deckOrder=ordered;
 if(activeAirport&&(chartPlanId!==plan.docId||!ordered.some(([,p])=>p.code===activeAirport.code)))closeChart();
 if(activeAirport&&activeKey&&!flightChartData[activeAirport.code]?.charts?.some(c=>c.key===activeKey)){closeChart();$('prepare-note').textContent='Chart index changed or could not be confirmed. Reopen charts after checking sources.';}
 const root=$('flight-chart-list');root.replaceChildren();
 const uniqueCodes=[...new Set(ordered.map(([,p])=>p.code))];
 const n=uniqueCodes.filter(c=>flightChartData[c]?.ready).length;
 $('deck-summary').textContent=uniqueCodes.length?n+'/'+uniqueCodes.length+' airports with chart references or local PDFs. Currency not verified.':'Select airports in Flight setup.';
 $('prepare-flight').disabled=preparing||!uniqueCodes.length;
 for(const [role,p] of ordered){
  const d=flightChartData[p.code];const card=el('section',undefined,'deck-card'+(activeAirport?.code===p.code?' deck-active':''));
  card.append(el('div',role,'deck-role'),el('strong',p.code+(p.iata?' / '+p.iata:''),'deck-icao'),el('div',p.name,'small'));
  const actions=el('div',undefined,'deck-actions');
  for(const [label,cat] of deckCategories){
   const list=(d?.charts||[]).filter(c=>catMatch(c,cat));
   const pin=list.filter(c=>plan.chartPins.includes(c.key)).length;
   const b=btn(label+(cat==='Info'?'':pin?' ★'+pin:list.length?' '+list.length:''),()=>openChartWorkspace(p,cat),'deck-button'+(activeAirport?.code===p.code&&activeCategory===cat?' deck-selected':''));
   b.title=label==='INFO'?'Airport information and original AD2 sections':label+' charts';actions.append(b);
  }
  card.append(actions,btn('Weather · METAR / TAF',()=>window.airoWeather?.open(p),'wx-deck-button'),el('div',d?.ready?(d.localCount||0)+' local PDF(s) · '+(d.onlineCount||0)+' online references · verify currency':'No chart data connected','small'));
  const sources=d?.info||window.chartSourceLinks?.(p)||[];for(const src of sources){const a=el('a',src.title,'airport-source');a.href=src.url;a.target='_blank';a.rel='noopener noreferrer';card.append(a)}
  if(d?.ready){
   const runway=runwayOptions(d.charts,plan.runwayByAirport[p.code]||'');const lab=el('label','Runway · chart filter');lab.append(runway);card.append(lab);
   runway.onchange=()=>{if(runway.value)plan.runwayByAirport[p.code]=runway.value;else delete plan.runwayByAirport[p.code];save();if(activeAirport?.code===p.code)openChartWorkspace(p,activeCategory);else renderDeck()};
   if(runway.value){
    for(const [label,cat] of [['Departure (SID)','SID'],['Arrival (STAR)','STAR'],['Approach','Approach']]){
     const list=d.charts.filter(c=>catMatch(c,cat)&&runwayMatch(c,runway.value));const group=el('details',undefined,'runway-group');
     group.open=label.startsWith('Departure')?role==='Departure':role!=='Departure'||activeCategory===cat;
     group.append(el('summary',label+' · '+list.length+' charts'));
     if(!list.length)group.append(el('p','No match in index · check original AIP','small'));
     for(const c of list){
      const names=procedureNames(c,runway.value);
      for(const b of names)group.append(btn(b.name+' · bookmark',()=>openChartWorkspace(p,cat,c.key),'procedure-link'));
      const title=c.name+(chartRunways(c).length?'':' · runway unspecified');
      group.append(btn(title,()=>openChartWorkspace(p,cat,c.key),'procedure-link'));
     }
     card.append(group);
    }
    card.append(el('p','Chart titles from index; grouped procedures require the original chart. Bookmarks are user labels, not verified procedure data.','small'));
   }
  }
  root.append(card);
 }
}
function expandChart(on){
 document.body.classList.toggle('chart-expanded',on);
 $('chart-expand').setAttribute('aria-pressed',String(on));
 $('chart-expand').textContent=on?'Show flight deck':'Full chart';
}
$('chart-expand').onclick=()=>expandChart(!document.body.classList.contains('chart-expanded'));
function closeChart(){
 expandChart(false);document.body.classList.remove('chart-mode');
 $('chart-workspace').hidden=true;$('chart-frame').hidden=true;$('chart-frame').removeAttribute('src');activeAirport=null;chartActive=null;activeKey=null;visibleCharts=[];map.invalidateSize();
}
$('chart-close').onclick=()=>{closeChart();renderDeck()};
async function previewChart(c){
 activeKey=c.key;const f=$('chart-frame');const direct=$('chart-direct');const requestKey=c.key;
 if(c.origin==='archive'){
  f.hidden=true;f.removeAttribute('src');if(direct)direct.hidden=true;$('chart-placeholder').hidden=false;$('chart-placeholder').textContent='Reading original PDF from local archive…';
  // Update navigation immediately; do not let an earlier decode replace another selection.
  const k=visibleCharts.findIndex(x=>x.key===requestKey);$('chart-prev').disabled=k<=0;$('chart-next').disabled=k<0||k>=visibleCharts.length-1;
  try{const href=await window.resolveArchiveChart(c);if(activeKey!==requestKey||$('chart-workspace').hidden)return;c={...c,href}}
  catch(e){if(activeKey===requestKey){$('chart-placeholder').hidden=false;$('chart-placeholder').textContent='Could not open archived PDF: '+e.message+' · Consult original AIS.'}return}
 }
 if(direct){direct.href=c.href;direct.hidden=false}
 const online=c.origin==='online';const placeholder=$('chart-placeholder');
 if(online&&!c.embed){f.hidden=true;f.removeAttribute('src');placeholder.hidden=false;placeholder.replaceChildren();const block=el('div');block.append(el('h2',c.name),el('p','Online original · '+c.source+' · effective '+c.effective+' · until '+c.validUntil+' · verify source currency'));const a=el('a','Open original chart');a.href=c.href;a.target='_blank';a.rel='noopener noreferrer';block.append(a);placeholder.append(block)}
 else{f.src=c.href;f.dataset.chart='1';window.airoDisplay?.apply();f.hidden=false;placeholder.hidden=true}
 $('chart-subheading').textContent=c.name+' · '+c.effective+(c.origin==='online'?' · online original · until '+c.validUntil:c.origin==='archive'?' · archive PDF · issue until '+c.validUntil:' · local PDF')+' · verify currency';
 for(const r of $('chart-picker').querySelectorAll('[data-key]'))r.classList.toggle('picked',r.dataset.key===c.key);
 const i=visibleCharts.findIndex(x=>x.key===activeKey);$('chart-prev').disabled=i<=0;$('chart-next').disabled=i<0||i>=visibleCharts.length-1;
}
$('chart-prev').onclick=()=>{let i=visibleCharts.findIndex(c=>c.key===activeKey);if(i>0)previewChart(visibleCharts[i-1])};
$('chart-next').onclick=()=>{let i=visibleCharts.findIndex(c=>c.key===activeKey);if(i>=0&&i+1<visibleCharts.length)previewChart(visibleCharts[i+1])};
function openChartWorkspace(p,category,preferredKey=null){
 setDeck(true);activeAirport=p;chartActive=p.code;activeCategory=category;chartPlanId=plan.docId;activeKey=null;visibleCharts=[];
 document.body.classList.add('chart-mode');$('chart-workspace').hidden=false;$('chart-heading').textContent=p.code+' · '+p.name;
 $('chart-subheading').textContent=category==='Info'?'Airport information · source references':category+' charts · original references / local PDFs';
 const picker=$('chart-picker');picker.replaceChildren();const frame=$('chart-frame');frame.hidden=true;frame.removeAttribute('src');
 const placeholder=$('chart-placeholder');placeholder.hidden=false;placeholder.replaceChildren();
 $('chart-prev').disabled=$('chart-next').disabled=true;
 const data=flightChartData[p.code];
 if(category==='Info'){
  const info=el('div',undefined,'airport-info07');info.append(el('h2',p.code+' · '+p.name),el('p',coordinateText(p)+' · OurAirports (not verified)'),el('p','Official airport information, frequencies and contacts: see original AD 2 sections. No automatic extraction or verification yet.'));
  for(const s of data?.info||[]){const a=el('a',s.title);a.href=s.url;a.target='_blank';a.rel='noopener';info.append(a)}
  if(!data?.info?.length)info.append(el('p','No connected AD 2 source retrieved.'));placeholder.append(info);renderDeck();return
 }
 if(!data?.ready){
  placeholder.replaceChildren();const block=el('div',undefined,'airport-info07');block.append(el('h2',p.code+' · '+p.name),el('p','No chart index or local PDFs for this airport. Open the national AIS portal, or import an authorised chart index for your flight.'));for(const src of data?.info||window.chartSourceLinks?.(p)||[]){const a=el('a',src.title);a.href=src.url;a.target='_blank';a.rel='noopener noreferrer';block.append(a)}block.append(btn('Manage chart sources',()=>window.openAipLibrary?.(p.code),'quiet'));placeholder.append(block);
  renderDeck();return
 }
 const list=data.charts.filter(c=>catMatch(c,category));pinOnly=!preferredKey&&list.some(c=>plan.chartPins.includes(c.key));
 const mode=el('button',pinOnly?'Pinned only · show all':'All charts · show pinned','chart-pick');mode.type='button';
 const runway=runwayOptions(data.charts,plan.runwayByAirport[p.code]||'');
 const search=el('input');search.placeholder='Find chart';search.setAttribute('aria-label','Search chart names');const rows=el('div',undefined,'deck-chart-list');
 const direct=el('a','Open original PDF in new tab');direct.target='_blank';direct.rel='noopener';direct.id='chart-direct';direct.hidden=true;picker.append(mode,runway,search,direct,rows);
 function draw(auto=false){
  mode.textContent=pinOnly?'Pinned only · show all':'All charts · show pinned';
  visibleCharts=list.filter(c=>(!pinOnly||plan.chartPins.includes(c.key))&&runwayMatch(c,runway.value)&&(c.name.toLowerCase().includes(search.value.toLowerCase())||procedureNames(c,runway.value).some(b=>b.name.toLowerCase().includes(search.value.toLowerCase()))));
  rows.replaceChildren();
  for(const c of visibleCharts){
   const row=el('div',undefined,'pin-row');row.dataset.key=c.key;
   const label=el('label');const cb=el('input');cb.type='checkbox';cb.checked=plan.chartPins.includes(c.key);cb.setAttribute('aria-label','Pin '+c.name);
   cb.onchange=()=>{if(cb.checked&&!plan.chartPins.includes(c.key))plan.chartPins.push(c.key);if(!cb.checked)plan.chartPins=plan.chartPins.filter(k=>k!==c.key);save();renderDeck();draw()};
   label.append(cb,document.createTextNode(' Pin'));row.append(label,btn((c.origin==='online'?'Online · ':'Local · ')+c.name+(runway.value&&!chartRunways(c).length?' · runway unspecified':''),()=>previewChart(c),'chart-pick'));
   for(const b of procedureNames(c,runway.value)){const r=el('div',undefined,'named-row');r.append(btn(b.name+' · bookmark',()=>previewChart(c),'procedure-link'),btn('×',()=>{plan.procedureBookmarks=plan.procedureBookmarks.filter(x=>x!==b);save();renderDeck();draw()},'mini'));row.append(r)}
   if(runway.value&&['SID','STAR','Approach','SID / STAR'].includes(c.category)){
    const add=el('input');add.placeholder='Name from original chart';add.maxLength=60;add.setAttribute('aria-label','Name of procedure bookmark');
    const plus=btn('Save name',()=>{const name=add.value.trim().toUpperCase();if(!name||name.length>60)return;if(!procedureNames(c,runway.value).some(x=>x.name===name)){plan.procedureBookmarks.push({name,runway:runway.value,key:c.key});save();renderDeck();draw()}},'mini');
    const form=el('div',undefined,'named-add');form.append(add,plus);row.append(form)
   }
   rows.append(row);
  }
  const i=visibleCharts.findIndex(c=>c.key===activeKey);
  if(i<0){direct.hidden=true;frame.hidden=true;frame.removeAttribute('src');placeholder.hidden=false;placeholder.textContent=visibleCharts.length?'Select a chart. Pin preferred charts for your flight.':'No charts match. Select All charts or change filters.';activeKey=null}
  $('chart-prev').disabled=i<=0;$('chart-next').disabled=i<0||i>=visibleCharts.length-1;
  if(i>=0)rows.querySelectorAll('[data-key]').forEach(x=>x.classList.toggle('picked',x.dataset.key===activeKey));
  if(auto&&visibleCharts.length&&(pinOnly||visibleCharts.length===1))previewChart(visibleCharts[0]);
 }
 mode.onclick=()=>{pinOnly=!pinOnly;draw(true)};runway.onchange=()=>{if(runway.value)plan.runwayByAirport[p.code]=runway.value;else delete plan.runwayByAirport[p.code];save();draw(true);renderDeck()};search.oninput=()=>draw();draw(true);if(preferredKey){const c=visibleCharts.find(c=>c.key===preferredKey);if(c)previewChart(c)}renderDeck();
}
$('prepare-flight').onclick=()=>{setDeck(true);window.openAipLibrary?.();};
renderFlightCharts();
