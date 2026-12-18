const CACHE='airoperation-08-2-20261218';
const FILES=["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png", "./planner/navaids.json", "./planner/leaflet.js", "./planner/deck07.js", "./planner/plan.css", "./planner/leaflet.css", "./planner/runways.json", "./planner/places.json", "./planner/lakes.json", "./planner/plan.js", "./planner/ipad08.js", "./planner/layers07.js", "./planner/sources.json", "./planner/map06.js", "./planner/settings.css", "./planner/world.json", "./planner/enroute.js", "./planner/route07.js", "./planner/airports.json", "./planner/display.js"];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>(k.startsWith('airoperation-08-')||k.startsWith('airoperation-shell-'))&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>caches.match(new URL('./index.html',self.location.href))));return}
if(FILES.some(f=>new URL(f,self.location.href).href===e.request.url))e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));
});
