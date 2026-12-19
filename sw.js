// نظام بيع الكروت - شبكة نائف نت اللاسلكية - © 2026 نائف محمود الصراري
const CACHE = 'naifnet-cards-6.9';
const OV = 'naifnet-override'; // تحديث مرفوع من لوحة التحكم
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './badge-96.png'];
const at = p => new URL(p, self.registration.scope).href;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
// رفع ملفات جديدة إلى الموقع يلغي التحديث السابق المحفوظ
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k === OV || (k.startsWith('naifnet-cards-') && k !== CACHE)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// إذا لم يفتح التحديث المرفوع بنجاح 3 مرات متتالية يُحذف ويعود إصدار الموقع
async function override(url) {
  if (url.searchParams.has('safe')) { await caches.delete(OV); return null; }
  if (!await caches.has(OV)) return null;
  const c = await caches.open(OV), app = await c.match(at('__app'));
  if (!app) return null;
  const b = await c.match(at('__boots')), n = b ? Number(await b.text()) : 0;
  if (n >= 3) {
    const id = app.headers.get('x-app-id') || '';
    await c.delete(at('__app')); await c.delete(at('__boots'));
    await c.put(at('__blocked'), new Response(id));
    return null;
  }
  await c.put(at('__boots'), new Response(String(n + 1)));
  return app;
}
async function network(req) {
  try {
    const res = await fetch(req);
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  } catch {
    const r = await caches.match(req, { ignoreSearch: true, cacheName: CACHE });
    return r || (req.mode === 'navigate' ? caches.match(at('index.html'), { cacheName: CACHE }) : Response.error());
  }
}
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (/\.apk$/.test(url.pathname)) return; // لا يُخزّن ملف أندرويد
  const page = e.request.mode === 'navigate' && !/\/download(\.html)?$/.test(url.pathname);
  e.respondWith(page ? override(url).catch(() => null).then(r => r || network(e.request)) : network(e.request));
});
self.addEventListener('message', e => {
  if (e.data === 'boot-ok') e.waitUntil(caches.has(OV).then(y => y && caches.open(OV).then(c => c.delete(at('__boots')))));
});

// ---------------- الإشعارات ----------------
const idbReq = q => new Promise((res, rej) => { q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
async function kv(mode, fn) {
  const db = await idbReq(indexedDB.open('naifnet_cards_5'));
  try { return await idbReq(fn(db.transaction('kv', mode).objectStore('kv'))); } finally { db.close(); }
}
async function onPush() {
  let list = [];
  try {
    const m = await kv('readonly', s => s.get('m'));
    if (m && m.tok) {
      const last = await kv('readonly', s => s.get('pushTs')) || '';
      const r = await (await fetch(m.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ a: 'notes', tok: m.tok, after: last }) })).json();
      list = r.ok ? r.list : [];
      if (list.length) await kv('readwrite', s => s.put(list[0].ts, 'pushTs'));
    }
  } catch (e) { }
  if (!list.length) list = [{ id: 'n', txt: 'لديك تحديث جديد. افتح التطبيق.', kind: '' }];
  await Promise.all(list.slice(0, 4).reverse().map(n => self.registration.showNotification('كروت نائف نت', {
    body: n.txt, tag: n.id, icon: at('icon-192.png'), badge: at('badge-96.png'), lang: 'ar', dir: 'rtl', vibrate: [120, 60, 120],
    data: { go: n.kind === 'req' ? 'reqs' : n.kind === 'signup' ? 'signups' : 'notes' }
  })));
  for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage('push');
}
self.addEventListener('push', e => e.waitUntil(onPush()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const go = e.notification.data?.go || 'notes';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => {
    if (l.length) { l[0].postMessage({ go }); return l[0].focus(); }
    return self.clients.openWindow(at('./?go=' + go));
  }));
});
