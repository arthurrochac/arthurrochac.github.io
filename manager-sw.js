// Guarda o Grid Manager no aparelho para ele abrir sem internet. So cuida de /manager; o resto do site nao passa por aqui.
const COFRE = "grid-manager-v1", PAGINA = "/manager";

self.addEventListener("install", (e) => { e.waitUntil(caches.open(COFRE).then((c) => c.add(new Request(PAGINA, { cache: "reload" }))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k.startsWith("grid-manager-") && k !== COFRE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// A pagina manda a lista do que usou. Entra o que falta e sai o que ficou de versoes antigas.
self.addEventListener("message", (e) => {
  if (e.data?.tipo !== "guardar") return;
  const quer = new Set(e.data.urls.map((u) => new URL(u, self.location.origin)).filter((u) => u.origin === self.location.origin).map((u) => u.href));
  e.waitUntil((async () => {
    const c = await caches.open(COFRE), tem = new Set((await c.keys()).map((r) => r.url)), falta = [...quer].filter((u) => !tem.has(u));
    let falhou = 0;
    for (let i = 0; i < falta.length; i += 6) await Promise.all(falta.slice(i, i + 6).map((u) => c.add(u).catch(() => { falhou++; })));
    // So limpa quando tudo chegou: melhor sobrar arquivo velho do que faltar um novo.
    if (!falhou) for (const u of tem) if (!quer.has(u) && new URL(u).pathname !== PAGINA && !new URL(u).pathname.startsWith("/idiomas/")) await c.delete(u);
    e.source?.postMessage({ tipo: "guardado", ok: !falhou });
  })());
});

self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== self.location.origin) return;
  // A pagina e as frases de cada idioma mudam sem mudar de endereco.
  const idioma = u.pathname.startsWith("/idiomas/"), chave = idioma ? u.href : PAGINA;
  if (r.mode === "navigate" || idioma) {
    if (!idioma && u.pathname.replace(/(\.html|\/)$/, "") !== PAGINA) return;
    // Com internet, a versao mais nova; sem internet ou com sinal ruim, a guardada.
    e.respondWith((async () => {
      const c = await caches.open(COFRE), guardada = await c.match(chave);
      const rede = fetch(r).then((x) => { if (x.ok) e.waitUntil(c.put(chave, x.clone())); return x; });
      if (!guardada) return rede;
      return Promise.race([rede.then((x) => (x.ok ? x : guardada)).catch(() => guardada), new Promise((ok) => setTimeout(() => ok(guardada), 4000))]);
    })());
    return;
  }
  e.respondWith(caches.open(COFRE).then((c) => c.match(r, { ignoreVary: true })).then((x) => x ?? fetch(r)));
});
