/* AMGReach live connection between the four apps (customer, courier, shop, admin console).
   Each app keeps its data in the browser (the "bus"). When the app runs on its own https site and
   config.js has Firebase settings, this file mirrors the bus to Cloud Firestore and listens for
   changes, so an order placed on one phone appears at once on the shop, courier and admin apps.
   Without Firebase (test bench, previews) nothing changes: the apps sync only inside one browser. */
(function () {
  const C = (window.AMG_CONFIG || {}).firebase;
  const ON = !!(C && C.apiKey && C.projectId && location.protocol === 'https:' && !/claude\.ai|claudeusercontent/.test(location.host));
  // Data kept per entry (one Firestore document per order, courier, user…), so two apps can change different entries at once.
  const MAPS = ['orders', 'couriers', 'users', 'ratings', 'pts', 'inbox', 'terms', 'bogo', 'menu', 'offers', 'shops', 'media', 'codes', 'cats'];
  // Large lists every app can rebuild by itself; never sent.
  const SKIP = ['catalog', 'shopsInfo'];
  const WHOLE = 'amg_whole';
  const S = { on: ON, ready: false, err: '', db: null, bus: null, key: '', prev: {}, sent: {}, timer: 0, n: 0 };
  window.AMGSync = S;

  const enc = id => encodeURIComponent(id).replace(/\./g, '%2E');
  const dec = id => decodeURIComponent(id);
  const isMap = v => v && typeof v === 'object' && !Array.isArray(v);
  function flat(b) { // { 'orders/A123': '{json}', '~loyalty': '{json}' }
    const o = {};
    for (const k of Object.keys(b)) {
      if (SKIP.includes(k)) continue;
      if (MAPS.includes(k) && isMap(b[k])) { for (const id of Object.keys(b[k])) o[k + '/' + id] = JSON.stringify(b[k][id]); }
      else if (!MAPS.includes(k)) o['~' + k] = JSON.stringify(b[k]);
    }
    return o;
  }
  function load(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  function readRaw() { try { return JSON.parse(localStorage.getItem(S.key)) || { orders: {}, couriers: {}, audit: [] }; } catch (e) { return { orders: {}, couriers: {}, audit: [] }; } }
  function writeRaw(b) { try { localStorage.setItem(S.key, JSON.stringify(b)); } catch (e) {} try { S.bus.ch && S.bus.ch.postMessage(Date.now()); } catch (e) {} }
  function ref(path) { // 'orders/A1' -> amg_orders/A1 ; '~loyalty' -> amg_whole/loyalty
    if (path[0] === '~') return S.db.collection(WHOLE).doc(enc(path.slice(1)));
    const i = path.indexOf('/'); return S.db.collection('amg_' + path.slice(0, i)).doc(enc(path.slice(i + 1)));
  }
  // Send what changed on this phone since the last sync.
  function push() {
    S.timer = 0; if (!S.ready) return;
    const cur = flat(readRaw()), ops = [];
    const now = Date.now();
    for (const p in cur) {
      if (cur[p] === S.prev[p]) continue;
      // Heartbeats and moving locations change every few seconds: send them less often to stay inside the free Firestore quota.
      if (S.prev[p] && /^(shops|couriers)\//.test(p)) {
        const strip = (j, k) => { try { const o = JSON.parse(j); for (const x of k) delete o[x]; return JSON.stringify(o); } catch (e) { return j; } };
        const last = S.sent[p] || 0;
        if (strip(cur[p], ['hb']) === strip(S.prev[p], ['hb']) && now - last < 60000) { cur[p] = S.prev[p]; continue; }
        if (strip(cur[p], ['hb', 'loc']) === strip(S.prev[p], ['hb', 'loc']) && now - last < 10000) { cur[p] = S.prev[p]; continue; }
      }
      S.sent[p] = now; ops.push([p, cur[p]]);
    }
    for (const p in S.prev) if (!(p in cur) && p[0] !== '~') ops.push([p, null]);
    if (!ops.length) return;
    S.prev = cur;
    for (let i = 0; i < ops.length; i += 400) {
      const batch = S.db.batch();
      for (const [p, v] of ops.slice(i, i + 400)) v === null ? batch.delete(ref(p)) : batch.set(ref(p), { v, t: Date.now() });
      batch.commit().catch(e => { S.err = e && e.code || 'write'; console.warn('AMGSync', e); });
    }
  }
  const later = () => { if (S.ready && !S.timer) S.timer = setTimeout(push, 250); };
  // Take changes made on other phones.
  function apply(path, val) {
    const b = readRaw();
    if (path[0] === '~') { const k = path.slice(1); if (val === null) delete b[k]; else b[k] = JSON.parse(val); }
    else { const i = path.indexOf('/'), k = path.slice(0, i), id = path.slice(i + 1); b[k] = isMap(b[k]) ? b[k] : {}; if (val === null) delete b[k][id]; else b[k][id] = JSON.parse(val); }
    if (val === null) delete S.prev[path]; else S.prev[path] = val;
    writeRaw(b);
  }
  S.attach = function (bus, key) {
    S.bus = bus; S.key = key || 'amg-bus-v1';
    if (!ON) return;
    const w = bus.write.bind(bus);
    bus.write = function (f) { const r = w(f); later(); return r; };
    (async () => {
      try {
        if (!window.firebase) await load('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
        if (!firebase.firestore) await load('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js');
        if (!firebase.apps.length) firebase.initializeApp(C);
        S.db = firebase.firestore();
        const cols = [WHOLE, ...MAPS.map(k => 'amg_' + k)];
        let first = cols.length;
        for (const col of cols) {
          S.db.collection(col).onSnapshot(snap => {
            for (const ch of snap.docChanges()) {
              if (ch.doc.metadata.hasPendingWrites) continue;
              const id = dec(ch.doc.id), path = col === WHOLE ? '~' + id : col.slice(4) + '/' + id;
              if (ch.type === 'removed') { if (S.ready) apply(path, null); continue; }
              const v = (ch.doc.data() || {}).v;
              if (typeof v === 'string' && v !== S.prev[path]) apply(path, v);
            }
            if (first > 0 && !snap.metadata.fromCache) {
              first--;
              if (!first) { // everything from the cloud is in: now send what only this phone has
                S.ready = true; S.n++;
                setInterval(push, 5000); // sends throttled heartbeats and locations later
                push(); // entries that exist only on this phone (e.g. a new account) go up now
                document.dispatchEvent(new CustomEvent('amg-sync', { detail: { ready: true } }));
              }
            }
          }, e => { S.err = e && e.code || 'read'; console.warn('AMGSync', e); document.dispatchEvent(new CustomEvent('amg-sync', { detail: { ready: false, err: S.err } })); });
        }
      } catch (e) { S.err = 'load'; console.warn('AMGSync', e); }
    })();
  };
})();
