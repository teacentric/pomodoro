// "Передати": app shell (network first) + Android share target.
// A share arrives as a POST to ./share; its files and text are parked in the cache "share-inbox"
// and the page picks them up after the redirect.
const CACHE = "send-v1", INBOX = "share-inbox";
const FILES = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method === "POST" && u.pathname.endsWith("/share")) { e.respondWith(takeShare(e.request)); return; }
  if (e.request.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request, {ignoreSearch: true})));
});
async function takeShare(req){
  try{
    const fd = await req.formData();
    const box = await caches.open(INBOX);
    const stamp = Date.now();
    const files = fd.getAll("files").filter(f => f && typeof f === "object" && f.size);
    const meta = {stamp, title: fd.get("title") || "", text: fd.get("text") || "", url: fd.get("url") || "", files: []};
    for (let i = 0; i < files.length; i++){
      const f = files[i], key = "./_inbox/" + stamp + "-" + i;
      await box.put(key, new Response(f, {headers: {"Content-Type": f.type || "application/octet-stream", "X-Name": encodeURIComponent(f.name || ("file-" + i))}}));
      meta.files.push(key);
    }
    await box.put("./_inbox/" + stamp + ".json", new Response(JSON.stringify(meta), {headers: {"Content-Type": "application/json"}}));
  }catch(err){}
  return Response.redirect("./?shared=1", 303);
}
