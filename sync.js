/* AMGReach live connection and sign-in for the four apps (customer, courier, shop, admin console).
   Each app keeps its data in the browser (the "bus"). On its own https site with Firebase settings in
   config.js, this file signs the user in with Firebase and mirrors to Cloud Firestore only the data
   that user's role may see and change; the Firestore rules (firestore.rules) enforce the same limits.
   Without Firebase (test bench, previews) nothing changes: the apps sync only inside one browser. */
(function () {
  const C = (window.AMG_CONFIG || {}).firebase;
  let inBench = false; try { inBench = window.top !== window && /test\.html$/.test(window.top.location.pathname); } catch (e) {}
  const ON = !!(C && C.apiKey && C.projectId && (location.protocol === 'https:' || location.hostname === 'mykai.food') && !/claude\.ai|claudeusercontent/.test(location.host) && !inBench && !/[?&]seed=1/.test(location.search));
  const MAPS = ['orders', 'couriers', 'users', 'ratings', 'pts', 'inbox', 'chats', 'chatops', 'schats', 'schatops', 'terms', 'bogo', 'menu', 'offers', 'shops', 'media', 'cats', 'regions'];
  const SKIP = ['catalog', 'shopsInfo', 'codes', 'outbox']; // rebuilt by each app, or private codes: never sent
  const PUBLIC = ['terms', 'bogo', 'menu', 'offers', 'shops', 'media', 'cats', 'ratings', 'regions'];
  const BYSHOP = ['terms', 'bogo', 'offers', 'shops', 'cats', 'menu', 'media'];
  const WHOLE = 'amg_whole';
  const S = { on: ON, ready: false, err: '', db: null, bus: null, key: '', prev: {}, sent: {}, timer: 0, subs: [], user: null, role: null, shop: null, app: null, name: 'amg' };
  window.AMGSync = S;
  const enc = id => encodeURIComponent(id).replace(/\./g, '%2E');
  const dec = id => decodeURIComponent(id);
  const isMap = v => v && typeof v === 'object' && !Array.isArray(v);
  const shopOfItem = id => ((String(id).match(/^(?:of)?(w\d+|[a-z]{2})/) || [])[1] || null);
  const fu = id => (typeof id === 'string' && id.startsWith('f_')) ? id.slice(2) : null;

  /* Index fields kept next to each entry, so the rules and the per-role queries can see who it belongs to. */
  function idx(col, id, o) {
    o = o || {};
    if (col === 'orders') {
      const c = o.courier ? String(o.courier) : '';
      return { uid: o.fuid || null, shop: o.r || null, cru: c ? (c.startsWith('p_') ? c.slice(2) : 'x') : null, job: !c && !o.own && ['preparing', 'ready'].includes(o.st) && !o.pick && (o.k === 'ready' || (o.k === 'cooking' && o.call !== 'ready')) };
    }
    if (col === 'users' || col === 'pts' || col === 'inbox' || col === 'chats' || col === 'chatops') return { fuid: fu(id) };
    if (col === 'schats' || col === 'schatops') { const [a, b] = String(id).split('~'); return { fuid: fu(a), shop: b || null }; }
    if (col === 'ratings') return { fuid: fu(o.uid), shop: o.r || null };
    if (col === 'couriers') return { fuid: id.startsWith('p_') ? id.slice(2) : null, st: o.st || null };
    if (col === 'menu' || col === 'media') return { shop: shopOfItem(id) };
    if (BYSHOP.includes(col)) return { shop: id };
    return {};
  }
  function clean(col, o) { if (col === 'users' && o) { o = Object.assign({}, o); delete o.pw; delete o.salt; } return o; }
  /* What this phone is allowed to send (the rules check the same). */
  function canWrite(path, val) {
    if (!S.user) return false;
    if (S.role === 'admin') return !/^(chats|schats|schatops)\//.test(path);
    if (path[0] === '~') return false;
    const i = path.indexOf('/'), col = path.slice(0, i), id = path.slice(i + 1), uid = S.user.uid;
    let o = null; try { o = val ? JSON.parse(val) : JSON.parse(S.prev[path] || 'null'); } catch (e) {}
    const x = idx(col, id, o || {});
    if (col === 'orders') return S.role === 'customer' ? x.uid === uid : S.role === 'store' ? x.shop === S.shop : S.role === 'courier' ? (x.cru === uid || x.job) : false;
    if (col === 'users' || col === 'pts' || col === 'ratings' || col === 'couriers' || col === 'chats' || col === 'schats') return x.fuid === uid && (col !== 'schats' || S.role === 'customer');
    if (col === 'schatops') return S.role === 'store' && x.shop === S.shop;
    if (BYSHOP.includes(col)) return S.role === 'store' && x.shop === S.shop;
    return false;
  }
  function flat(b) {
    const o = {};
    for (const k of Object.keys(b)) {
      if (SKIP.includes(k)) continue;
      if (MAPS.includes(k) && isMap(b[k])) {
        for (const id of Object.keys(b[k])) {
          if (k === 'users' && !id.startsWith('f_')) continue; // local demo accounts stay on this phone
          o[k + '/' + id] = JSON.stringify(clean(k, b[k][id]));
        }
      } else if (!MAPS.includes(k)) o['~' + k] = JSON.stringify(b[k]);
    }
    return o;
  }
  function load(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  function readRaw() { try { return JSON.parse(localStorage.getItem(S.key)) || { orders: {}, couriers: {}, audit: [] }; } catch (e) { return { orders: {}, couriers: {}, audit: [] }; } }
  function writeRaw(b) { try { localStorage.setItem(S.key, JSON.stringify(b)); } catch (e) {} try { S.bus.ch && S.bus.ch.postMessage(Date.now()); } catch (e) {} }
  function ref(path) {
    if (path[0] === '~') return S.db.collection(WHOLE).doc(enc(path.slice(1)));
    const i = path.indexOf('/'); return S.db.collection('amg_' + path.slice(0, i)).doc(enc(path.slice(i + 1)));
  }
  const ev = (n, d) => document.dispatchEvent(new CustomEvent(n, { detail: d || {} }));

  function push() {
    S.timer = 0; if (!S.ready) return;
    const cur = flat(readRaw()), now = Date.now(), ops = [];
    for (const p in cur) {
      if (cur[p] === S.prev[p]) continue;
      if (S.prev[p] && /^(shops|couriers)\//.test(p)) { // heartbeats and moving locations: less often, to stay in the free quota
        const strip = (j, k) => { try { const o = JSON.parse(j); for (const x of k) delete o[x]; return JSON.stringify(o); } catch (e) { return j; } };
        const last = S.sent[p] || 0;
        if (strip(cur[p], ['hb']) === strip(S.prev[p], ['hb']) && now - last < 60000) continue;
        if (strip(cur[p], ['hb', 'loc']) === strip(S.prev[p], ['hb', 'loc']) && now - last < 10000) continue;
      }
      if (!canWrite(p, cur[p])) continue;
      S.sent[p] = now; ops.push([p, cur[p]]);
    }
    for (const p in S.prev) if (!(p in cur) && p[0] !== '~') { if (canWrite(p, null)) ops.push([p, null]); else delete S.prev[p]; }
    for (const [p, v] of ops) {
      if (v === null) delete S.prev[p]; else S.prev[p] = v;
      let r; try { r = ref(p); } catch (e) { continue; }
      const i = p.indexOf('/'), col = p[0] === '~' ? '' : p.slice(0, i), id = p.slice(i + 1);
      (v === null ? r.delete() : r.set(Object.assign({ v, t: now }, col ? idx(col, id, JSON.parse(v)) : {})))
        .catch(e => { S.err = e && e.code || 'write'; console.warn('AMGSync write', p, e && e.code); });
    }
  }
  const later = () => { if (S.ready && !S.timer) S.timer = setTimeout(push, 250); };
  function apply(path, val, data) {
    const b = readRaw();
    if (path[0] === '~') { const k = path.slice(1); if (val === null) delete b[k]; else b[k] = JSON.parse(val); }
    else {
      const i = path.indexOf('/'), k = path.slice(0, i), id = path.slice(i + 1); b[k] = isMap(b[k]) ? b[k] : {};
      if (val === null) delete b[k][id];
      else { const nv = JSON.parse(val);
        // the index fields are what the rules check, so they win over the same facts inside the entry
        if (data && k === 'couriers' && 'st' in data) nv.st = data.st;
        if (data && k === 'orders') { if (data.shop) nv.r = data.shop; if ('uid' in data) nv.fuid = data.uid; }
        if (k === 'users' && b[k][id] && b[k][id].pw) { nv.pw = b[k][id].pw; nv.salt = b[k][id].salt; } b[k][id] = nv; }
    }
    if (val === null) delete S.prev[path]; else S.prev[path] = val;
    writeRaw(b);
  }
  /* Listeners: only what this role may read. */
  function subscribe() {
    for (const u of S.subs) try { u(); } catch (e) {}
    S.subs = []; S.ready = false;
    const qs = [], uid = S.user && S.user.uid, col = c => S.db.collection(c);
    for (const c of PUBLIC) qs.push(['amg_' + c, col('amg_' + c)]);
    qs.push([WHOLE + ':loyalty', col(WHOLE).doc('loyalty')]);
    if (uid) {
      qs.push(['amg_couriers', col('amg_couriers')]);
      if (S.role === 'admin') { for (const c of ['orders', 'users', 'pts', 'inbox', 'chats', 'chatops', 'schats', 'schatops']) qs.push(['amg_' + c, col('amg_' + c)]); qs.push([WHOLE, col(WHOLE)]); }
      else if (S.role === 'store') { for (const c of ['orders', 'schats', 'schatops']) qs.push(['amg_' + c, col('amg_' + c).where('shop', '==', S.shop || '-')]); }
      else if (S.role === 'courier') { qs.push(['amg_orders', col('amg_orders').where('cru', '==', uid)]); qs.push(['amg_orders', col('amg_orders').where('job', '==', true)]); }
      else { qs.push(['amg_orders', col('amg_orders').where('uid', '==', uid)]); for (const c of ['users', 'pts', 'inbox', 'chats', 'chatops', 'schats', 'schatops']) qs.push(['amg_' + c, col('amg_' + c).where('fuid', '==', uid)]); }
    }
    let first = qs.length;
    const done = () => { if (--first === 0) { S.ready = true; push(); ev('amg-sync', { ready: true, role: S.role }); } };
    for (const [name, q] of qs) {
      let got = false;
      const c0 = name.split(':')[0];
      const one = d => { const id = dec(d.id); return c0 === WHOLE ? '~' + id : c0.slice(4) + '/' + id; };
      const onDoc = (path, data) => { const v = data && data.v; if (typeof v === 'string' && v !== S.prev[path]) apply(path, v, data); };
      const handler = snap => {
        if (snap.docChanges) {
          for (const ch of snap.docChanges()) {
            if (ch.doc.metadata.hasPendingWrites) continue;
            const path = one(ch.doc);
            if (ch.type === 'removed') { if (got) apply(path, null); continue; }
            onDoc(path, ch.doc.data());
          }
        } else if (snap.exists) onDoc(one(snap), snap.data());
        if (!got && !snap.metadata.fromCache) { got = true; done(); }
      };
      const fail = e => { S.err = e && e.code || 'read'; console.warn('AMGSync read', name, S.err); if (!got) { got = true; done(); } if (S.role === 'courier' && !S._retry) S._retry = setTimeout(() => { S._retry = 0; subscribe(); }, 30000); }; // e.g. a courier waiting for approval: try again later
      S.subs.push(q.onSnapshot(handler, fail));
    }
  }
  async function whoAmI(user) {
    S.user = user || null; S.role = null; S.shop = null; S.mgr = false;
    if (user) {
      try { if (user.emailVerified && user.email) { const a = await S.db.collection('amg_admins').doc(user.email.toLowerCase()).get(); if (a.exists) S.role = 'admin'; } } catch (e) {}
      if (!S.role) { try { const r = await S.db.collection('amg_roles').doc(user.uid).get(); if (r.exists) { const d = r.data(); S.role = d.role; S.shop = d.shop || null; } } catch (e) {} }
      S.mgr = S.role === 'store' && S.shop === '*';
      if (S.mgr) { try { S.shop = localStorage.getItem('amg-mgr-shop') || null; } catch (e) { S.shop = null; } }
    }
    S._roleKnown = true; S.seq = (S.seq || 0) + 1;
    ev('amg-auth', { user: S.user, role: S.role, shop: S.shop });
    subscribe();
  }
  /* Firebase app for this page; each app keeps its own sign-in, so a shop and a customer can share one browser. */
  S.fb = function () {
    return S._fb || (S._fb = (async () => {
      if (!window.firebase) await load('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
      if (!firebase.auth) await load('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js');
      if (!firebase.firestore) await load('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js');
      S.app = firebase.apps.find(a => a.name === S.name) || firebase.initializeApp(C, S.name);
      return S.app;
    })());
  };
  S.auth = async () => (await S.fb()).auth();
  /* A store manager (shop '*') works on one shop at a time and can switch. */
  S.pickShop = code => { if (!S.mgr) return; S.shop = code || null; try { code ? localStorage.setItem('amg-mgr-shop', code) : localStorage.removeItem('amg-mgr-shop'); } catch (e) {} ev('amg-auth', { user: S.user, role: S.role, shop: S.shop, mgr: true }); subscribe(); };
  /* Resolves with the role after the next sign-in change (or now, when nothing is pending). */
  S.nextRole = () => new Promise(ok => { const f = e => { document.removeEventListener('amg-auth', f); ok(e.detail.role); }; document.addEventListener('amg-auth', f); setTimeout(() => ok(S.role), 8000); });
  // waits for the data of the NEXT sign-in (not for a load that was already running)
  S.nextReady = () => new Promise(ok => { const seq = S.seq || 0; const f = () => { if ((S.seq || 0) > seq) { document.removeEventListener('amg-sync', f); ok(); } }; document.addEventListener('amg-sync', f); setTimeout(() => { document.removeEventListener('amg-sync', f); ok(); }, 12000); });
  S.setRole = async (role, extra) => { if (!S.user) return; try { await S.db.collection('amg_roles').doc(S.user.uid).set(Object.assign({ role, email: S.user.email || '' }, extra || {})); } catch (e) { console.warn('AMGSync role', e && e.code); } await whoAmI(S.user); };
  S.signOut = async () => { try { (await S.auth()).signOut(); } catch (e) {} };
  /* Admin: create a sign-in for a shop without signing the admin out (a second Firebase app does it). */
  S.makeStore = async (email, pw, shop) => {
    await S.fb();
    const sec = firebase.apps.find(a => a.name === 'amg-make') || firebase.initializeApp(C, 'amg-make');
    const cr = await sec.auth().createUserWithEmailAndPassword(email, pw);
    await S.db.collection('amg_roles').doc(cr.user.uid).set({ role: 'store', shop, email });
    await sec.auth().signOut();
    return cr.user.uid;
  };
  S.listStores = async () => { const q = await S.db.collection('amg_roles').where('role', '==', 'store').get(); return q.docs.map(d => Object.assign({ uid: d.id }, d.data())); };
  S.dropStore = async uid => S.db.collection('amg_roles').doc(uid).delete();

  S.attach = function (bus, key, name) {
    S.bus = bus; S.key = key || 'amg-bus-v1'; S.name = 'amg-' + (name || 'app');
    if (!ON) return;
    const w = bus.write.bind(bus);
    bus.write = function (f) { const r = w(f); later(); return r; };
    (async () => {
      try {
        await S.fb(); S.db = S.app.firestore();
        setInterval(push, 5000);
        S.app.auth().onAuthStateChanged(u => { whoAmI(u); });
      } catch (e) { S.err = 'load'; console.warn('AMGSync', e); }
    })();
  };
})();
