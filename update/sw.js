/* ontvangt een gedeelde zip; uploaden gebeurt pas na een tik op de knop */
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='POST'||u.origin!==location.origin||!u.pathname.endsWith('/share'))return;
  e.respondWith((async()=>{
    const f=(await e.request.formData()).get('zip');
    if(f)await(await caches.open('update-gedeeld')).put('zip',new Response(f,{headers:{'x-naam':encodeURIComponent(f.name)}}));
    return Response.redirect('./',303)})())});
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
