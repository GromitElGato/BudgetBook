/* ontvangt een gedeelde zip; uploaden gebeurt pas na een tik op de knop */
self.addEventListener('fetch',e=>{
  if(e.request.method!=='POST')return;
  e.respondWith((async()=>{
    const f=(await e.request.formData()).get('zip');
    if(f)await(await caches.open('update-gedeeld')).put('zip',new Response(f,{headers:{'x-naam':encodeURIComponent(f.name)}}));
    return Response.redirect('./',303)})())});
