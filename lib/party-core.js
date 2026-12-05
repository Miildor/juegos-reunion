/* party-core.js — motor compartido para los juegos del portal.
 * Utilidades, conexión en tiempo real (MQTT sobre WebSocket), QR y códigos de sala.
 * Requiere lib/mqtt.min.js y lib/qrcode.js cargados antes.
 */
(() => {
  'use strict';

  const BROKERS = [
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://broker.emqx.io:8084/mqtt',
    'wss://test.mosquitto.org:8081/mqtt'
  ];

  const params = new URLSearchParams(location.search);

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin storage */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* sin storage */ } }
  };
  const rid = (n = 12) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  const genCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[b % 24]).join('');
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const listJoin = (arr) => arr.length <= 1 ? (arr[0] || '') : arr.slice(0, -1).join(', ') + ' y ' + arr[arr.length - 1];
  const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 20);
  const lines = (text) => [...new Set(String(text || '').split('\n').map((s) => s.trim()).filter(Boolean))];
  const findKey = (obj, name) => Object.keys(obj).find((k) => k.toLowerCase() === String(name).toLowerCase());
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const brokers = () => (params.get('broker') ? [params.get('broker')] : BROKERS);

  let toastTimer;
  function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function tryConnect(url, timeout = 6000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const client = mqtt.connect(url, { clientId: 'pty_' + rid(10), clean: true, connectTimeout: timeout, reconnectPeriod: 0, keepalive: 30, protocolVersion: 4 });
      const fail = (e) => { if (done) return; done = true; clearTimeout(t); try { client.end(true); } catch { /* */ } reject(e || new Error('fail')); };
      const t = setTimeout(() => fail(new Error('timeout')), timeout + 800);
      client.once('connect', () => { if (done) return; done = true; clearTimeout(t); client.options.reconnectPeriod = 2000; resolve(client); });
      client.once('error', fail);
      client.once('close', () => fail(new Error('closed')));
    });
  }

  async function connectFirst() {
    const urls = brokers();
    for (let i = 0; i < urls.length; i++) {
      try { return { client: await tryConnect(urls[i]), idx: i }; } catch { /* siguiente */ }
    }
    throw new Error('No se pudo conectar a ningún servidor');
  }

  function persistentClient(url) {
    return mqtt.connect(url, { clientId: 'pty_' + rid(10), clean: true, connectTimeout: 8000, reconnectPeriod: 2000, keepalive: 30, protocolVersion: 4 });
  }

  function watchConnection(client, onChange) {
    client.on('connect', () => onChange(true));
    client.on('offline', () => onChange(false));
    client.on('close', () => onChange(false));
  }

  let CONN = false;
  function setConnDot(ok) {
    CONN = ok;
    document.querySelectorAll('.conn').forEach((el) => { el.classList.toggle('ok', ok); el.title = ok ? 'Conectado' : 'Reconectando…'; });
  }
  const connClass = () => (CONN ? 'ok' : '');

  async function wakeLock() { try { await navigator.wakeLock?.request('screen'); } catch { /* opcional */ } }

  function qrSvg(text) {
    const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    return qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
  }

  // Busca un código de 4 letras que no tenga una sala activa en el broker.
  function freeCode(client, stateTopicFor) {
    return new Promise((resolve) => {
      const tryOne = () => {
        const code = genCode(), t = stateTopicFor(code);
        let taken = false;
        const onMsg = (topic, p) => { if (topic === t && p.length) taken = true; };
        client.on('message', onMsg);
        client.subscribe(t, { qos: 0 });
        setTimeout(() => {
          client.removeListener('message', onMsg); client.unsubscribe(t);
          taken ? tryOne() : resolve(code);
        }, 700);
      };
      tryOne();
    });
  }

  // Liga para unirse desde el celular.
  function joinUrl(room, brokerIdx) {
    const u = new URL(location.origin + location.pathname);
    u.searchParams.set('sala', room);
    u.searchParams.set('b', brokerIdx);
    if (params.get('broker')) u.searchParams.set('broker', params.get('broker'));
    return u.toString();
  }

  // Conecta un celular: con índice de broker directo, o probando todos hasta hallar la sala.
  function connectPlayer(stateTopic, onReady) {
    const b = params.get('b');
    const list = brokers();
    if (b !== null && list[+b]) return onReady(persistentClient(list[+b]));
    const probes = list.map((u) => persistentClient(u));
    let chosen = false;
    probes.forEach((c) => {
      c.on('connect', () => c.subscribe(stateTopic, { qos: 1 }));
      c.on('message', (t, p) => {
        if (chosen || t !== stateTopic || !p.length) return;
        chosen = true;
        probes.forEach((o) => { if (o !== c) o.end(true); });
        onReady(c, p);
      });
    });
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }

  window.Party = {
    params, esc, store, rid, genCode, shuffle, pick, listJoin, cleanName, lines, findKey, plural, brokers,
    toast, tryConnect, connectFirst, persistentClient, watchConnection, setConnDot, connClass, wakeLock,
    qrSvg, freeCode, joinUrl, connectPlayer, toggleFullscreen
  };
})();
