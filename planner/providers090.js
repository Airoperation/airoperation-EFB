'use strict';
// Coverage directory is a project scope, not a claim about national FIR boundaries,
// availability, or licensing. Only registered, tested adapters may be downloaded.
(function(){
 const groups=[
  ['Northern Europe','DK Denmark|FI Finland|IS Iceland|NO Norway|SE Sweden|EE Estonia|LV Latvia|LT Lithuania'],
  ['Western Europe','BE Belgium|FR France|IE Ireland|LU Luxembourg|NL Netherlands|GB United Kingdom'],
  ['Central Europe','AT Austria|CZ Czechia|DE Germany|HU Hungary|LI Liechtenstein|PL Poland|SK Slovakia|CH Switzerland'],
  ['Southern Europe','AD Andorra|CY Cyprus|GR Greece|IT Italy|MT Malta|MC Monaco|PT Portugal|SM San Marino|ES Spain|VA Vatican City'],
  ['Southeastern Europe','AL Albania|BA Bosnia and Herzegovina|BG Bulgaria|HR Croatia|XK Kosovo|ME Montenegro|MK North Macedonia|RO Romania|RS Serbia|SI Slovenia'],
  ['Eastern Europe / adjacent states','AM Armenia|AZ Azerbaijan|BY Belarus|GE Georgia|KZ Kazakhstan|MD Moldova|RU Russia|TR Türkiye|UA Ukraine']
 ];
 const countries=Object.freeze(groups.flatMap(([region,rows])=>rows.split('|').map(s=>Object.freeze({code:s.slice(0,2),name:s.slice(3),region}))));
 const links=Object.freeze({
  NO:{url:"https://partner.avinor.no/en/ais/",title:"Avinor AIS portal",status:'AIS portal · automatic feed not connected'},
  GB:{url:"https://nats-uk.ead-it.com/cms-nats/opencms/en/Publications/AIP/",title:"NATS AIS portal",status:'AIS portal · automatic feed not connected'},
  FI:{url:"https://www.ais.fi/",title:"Fintraffic AIS portal",status:'AIS portal · automatic feed not connected'},
  NL:{url:"https://www.lvnl.nl/diensten/aip",title:"LVNL AIS portal",status:'AIS portal · automatic feed not connected'},
  CH:{url:"https://skybriefing-zrh.skyguide.ch/",title:"Skyguide AIS portal",status:'AIS portal · automatic feed not connected'},
  SE:{url:"https://aro.lfv.se/content/eaip/default_offline.html",title:"LFV AIS portal",status:'AIS portal · automatic feed not connected'},
  DK:{url:"https://aim.naviair.dk/en/",title:"Naviair AIM portal",status:'AIS portal · automatic feed not connected'},
  DE:{url:'https://aip.dfs.de/datasets/',title:'DFS digital datasets',status:'Connected · partial'},
  FR:{url:'https://www.sia.aviation-civile.gouv.fr/produits-numeriques-en-libre-disposition/les-bases-de-donnees-sia.html',title:'SIA free AIXM data',status:'Open licence · local import; automatic feed not connected'},
  ES:{url:'https://aip.enaire.es/AIP/DatosDigitales-en.html',title:'ENAIRE digital datasets',status:'Source located · reuse rights not verified'}
 });
 const API='https://airoperation-efb-api.wispy-bar-1a62.workers.dev',KINDS=Object.freeze(['waypoints','navaids','routes','airspace']),DETAIL_FORMAT=2;
 function dateWindow(c,today){return c&&window.airoAixm.day(c.effective)&&window.airoAixm.day(c.nextEffective)&&c.effective<=today&&today<c.nextEffective}
 const dfs=Object.freeze({
  code:'DE',name:'Germany',storageKey:'europe-DE-v1',key:'dfs-de',detailFormat:DETAIL_FORMAT,kinds:KINDS,
  source:'DFS Deutsche Flugsicherung GmbH · CC BY 4.0 · transformed, partial static data',
  shortSource:'DFS',file:'Germany · DFS NOW',credit:'DFS Deutsche Flugsicherung GmbH · CC BY 4.0 · modified / partial',
  sourceURL:links.DE.url,licenceURL:'https://creativecommons.org/licenses/by/4.0/',
  catalogURL:API+'/aerodata/catalog?country=DE',
  fileURL:(kind,record)=>API+'/aerodata/file?country=DE&kind='+kind+'&sha512='+record.sha512,
  validateCatalog(c,today,stored=false){
   if(c?.country!=='DE'||c.source!=='DFS Deutsche Flugsicherung GmbH'||c.licence!=='CC BY 4.0'||!window.airoAixm.day(c.effective)||!window.airoAixm.day(c.nextEffective)||c.effective>=c.nextEffective||(!stored&&!dateWindow(c,today))||!c.datasets||Object.keys(c.datasets).length!==KINDS.length)throw Error('Invalid or out-of-date DFS source catalogue');
   if(typeof c.retrieved!=='string'||!Number.isFinite(Date.parse(c.retrieved)))throw Error('DFS catalogue retrieval date missing');
   for(const kind of KINDS){const r=c.datasets[kind];if(r?.kind!==kind||r.licence!=='CC BY 4.0'||typeof r.filename!=='string'||!/^ED_[A-Za-z0-9_-]+\.xml$/.test(r.filename)||typeof r.sha512!=='string'||!/^[a-f0-9]{128}$/.test(r.sha512))throw Error('Invalid DFS dataset entry: '+kind)}
   return c;
  },
  makeParser:(cat,today)=>window.airoAixm.makeParser(cat,today)
 });
 const providers=Object.freeze([dfs]);
 window.airoProviders=Object.freeze({countries,links,providers,dateWindow});
})();
