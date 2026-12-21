/* Online play. A "table" is a tiny shared store of JSON documents:
     g        the lobby settings or the running game, with a version number v
     p-<id>   one document per person at the table
   Two ways to share it: public relays (no account), or the artifact's own database
   when the game runs inside claude.ai, where outside connections are blocked. */
const Net = (() => {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // no 0 O 1 I L
  const code = () => { let s = ''; while (s.length < 8) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) s += LETTERS[b % 31]; } return s; };
  const clean = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const id = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');

  // Newer version wins. If two devices ever write the same version, both keep the same one.
  const newer = (a, b) => !b || a.v > b.v || (a.v === b.v && (a.w || '') > (b.w || ''));

  // --- minimal MQTT 3.1.1 over WebSocket ------------------------------------
  const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  function packet(head, body) { const len = []; let l = body.length; do { let d = l % 128; l = Math.floor(l / 128); if (l) d |= 128; len.push(d); } while (l); const out = new Uint8Array(1 + len.length + body.length); out[0] = head; out.set(len, 1); out.set(body, 1 + len.length); return out; }
  function relay(url, topic, onMsg, onState) {
    let ws, up = false, dead = false, wait = 1000, ping, timer, heard = 0, buf = new Uint8Array(0);
    const set = v => { if (v !== up) { up = v; onState(); } };
    function open() {
      clearTimeout(timer); clearInterval(ping); if (dead) return;
      buf = new Uint8Array(0);
      let w; try { w = new WebSocket(url, 'mqtt'); } catch (e) { return retry(); }
      ws = w; w.binaryType = 'arraybuffer';
      const giveUp = setTimeout(() => { if (ws === w && !up) w.close(); }, 12000);
      w.onopen = () => w.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 40, ...str('s' + id())]));
      w.onmessage = e => { if (ws !== w) return; heard = Date.now(); const n = new Uint8Array(e.data), b = new Uint8Array(buf.length + n.length); b.set(buf); b.set(n, buf.length); buf = b; while (read()); };
      w.onerror = () => w.close();
      w.onclose = () => { clearTimeout(giveUp); if (ws === w) { set(false); retry(); } };
    }
    function retry() { clearInterval(ping); clearTimeout(timer); if (!dead) { timer = setTimeout(open, wait); wait = Math.min(wait * 1.7, 20000); } }
    function read() {
      if (buf.length < 2) return false;
      let len = 0, mul = 1, i = 1, d; do { if (i >= buf.length) return false; d = buf[i++]; len += (d & 127) * mul; mul *= 128; } while (d & 128);
      if (buf.length < i + len) return false;
      const type = buf[0] >> 4, qos = (buf[0] >> 1) & 3, body = buf.slice(i, i + len); buf = buf.slice(i + len);
      if (type === 2) {
        if (body[1] !== 0) { ws.close(); return false; }
        wait = 1000; ws.send(packet(0x82, [0, 1, ...str(topic + '/#'), 0]));
        ping = setInterval(() => { if (Date.now() - heard > 65000) ws.close(); else send(packet(0xC0, [])); }, 25000);
      } else if (type === 9) set(true);
      else if (type === 3) { const n = body[0] * 256 + body[1]; onMsg(dec.decode(body.slice(2, 2 + n)).slice(topic.length + 1), body.slice(2 + n + (qos ? 2 : 0))); }
      return true;
    }
    function send(p) { if (ws && ws.readyState === 1) ws.send(p); }
    open();
    return {
      get up() { return up; },
      put(key, bytes) { if (up) { const t = str(topic + '/' + key), b = new Uint8Array(t.length + bytes.length); b.set(t); b.set(bytes, t.length); send(packet(0x31, b)); } },
      // phones freeze pages in the background; the socket may look open but be dead
      wake() { if (Date.now() - heard > 5000) { wait = 1000; const w = ws; ws = null; set(false); try { w && w.close(); } catch (e) { } open(); } },
      stop() { dead = true; clearTimeout(timer); clearInterval(ping); try { ws && ws.close(); } catch (e) { } },
    };
  }

  async function openRelays(gameCode, on, onState) {
    const base = await crypto.subtle.importKey('raw', enc.encode(gameCode), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('saltlight-1'), iterations: 200000 }, base, 384));
    const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    const topic = 'saltlt1/' + [...bits.slice(32)].map(b => b.toString(16).padStart(2, '0')).join('');
    const mine = {}, docs = {}; let lastShare = 0, conns = [], stopped = false;
    async function send(k, only) {
      const doc = docs[k]; if (!doc) return;
      const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(k) }, key, enc.encode(JSON.stringify(doc))));
      const b = new Uint8Array(12 + ct.length); b.set(iv); b.set(ct, 12);
      if (docs[k] === doc) conns.forEach(c => (!only || c === only) && c.put(k, b));
    }
    async function got(conn, k, bytes) {
      if (stopped || !bytes.length || !/^(g|p-[0-9a-f]{16})$/.test(k)) return;
      let doc; try { doc = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: enc.encode(k) }, key, bytes.slice(12)))); } catch (e) { return; }
      const old = docs[k];
      if (newer(doc, old)) {
        docs[k] = doc; on(k, doc);
        // someone new arrived: a relay may not have kept the table for them, so repeat it
        if (k !== 'g' && !old && docs.g && Date.now() - lastShare > 1500) { lastShare = Date.now(); setTimeout(() => { send('g'); Object.keys(mine).forEach(x => send(x)); }, 200 + Math.random() * 800); }
      } else if (newer(old, doc) && !conn.late) { conn.late = setTimeout(() => { conn.late = 0; send(k, conn); }, 300 + Math.random() * 900); }
    }
    conns = RELAYS.map(url => {
      const c = relay(url, topic, (k, b) => got(c, k, b), () => { onState(conns.some(x => x.up)); if (c.up) setTimeout(() => Object.keys(docs).forEach(k => (mine[k] || k === 'g') && send(k, c)), 1200); });
      return c;
    });
    const wake = () => { if (document.visibilityState === 'visible') conns.forEach(c => c.wake()); };
    document.addEventListener('visibilitychange', wake); addEventListener('online', wake); addEventListener('pageshow', wake);
    return {
      kind: 'relay',
      async put(k, doc) { docs[k] = doc; if (k !== 'g') mine[k] = 1; await send(k); },
      stop() { stopped = true; conns.forEach(c => c.stop()); document.removeEventListener('visibilitychange', wake); removeEventListener('online', wake); removeEventListener('pageshow', wake); },
    };
  }

  async function openDb(db, gameCode, on, onState) {
    const docs = {}; let chain = Promise.resolve();
    const got = (k, d) => { if (d && newer(d, docs[k])) { docs[k] = d; on(k, d); } };
    const bad = () => onState(false);
    const offs = [
      db.doc('games/' + gameCode).onSnapshot(s => { if (!s.metadata.fromCache) onState(true); if (s.exists) { try { got('g', JSON.parse(s.data().json)); } catch (e) { } } }, bad),
      db.collection('games/' + gameCode + '/people').onSnapshot(q => q.docs.forEach(s => { try { got(s.id, JSON.parse(s.data().json)); } catch (e) { } }), bad),
    ];
    return {
      kind: 'db',
      put(k, doc) {
        docs[k] = doc; const ref = k === 'g' ? db.doc('games/' + gameCode) : db.doc('games/' + gameCode + '/people/' + k), body = { json: JSON.stringify(doc) };
        const write = () => ref.set(body); const p = chain.then(() => write().catch(e => { if (e.code === 'unavailable') return new Promise(r => setTimeout(r, 700)).then(write); throw e; }));
        chain = p.catch(() => { }); return p;
      },
      stop() { offs.forEach(f => f()); },
    };
  }

  const inClaude = () => !!(window.claude && window.claude.use);
  async function open(gameCode, on, onState) {
    if (inClaude()) {
      const db = await Promise.race([window.claude.use('db'), new Promise(r => setTimeout(() => r(null), 12000))]);
      if (!db) throw Error('signin');
      const user = await window.claude.use('user').catch(() => null);
      if (user && (await user.can('data.write')) === false) throw Error('readonly');
      return openDb(db, gameCode, on, onState);
    }
    if (!(window.crypto && crypto.subtle)) throw Error('insecure');
    return openRelays(gameCode, on, onState);
  }
  return { open, code, clean, id, inClaude };
})();
