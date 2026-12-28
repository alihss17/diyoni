var CACHE='diyoni-v4';
var FILES=['./','./index.html','./sheet.js','./manifest.json','./icon.svg','./icon.png','./privacy.html'];
self.addEventListener('install',function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(FILES);}).then(function(){return self.skipWaiting();}));
});
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.map(function(k){return k===CACHE?null:caches.delete(k);}));
  }).then(function(){return self.clients.claim();}));
});
self.addEventListener('fetch',function(e){
  /* ملفات التطبيق بس، طلبات جوجل ما بتنخزن */
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
  e.respondWith(fetch(e.request).then(function(res){
    if(res.ok){var copy=res.clone();caches.open(CACHE).then(function(c){c.put(e.request,copy);});}
    return res;
  }).catch(function(){return caches.match(e.request,{ignoreSearch:true});}));
});
