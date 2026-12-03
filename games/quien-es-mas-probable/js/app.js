/* ¿Quién es más probable…? — juego para reuniones
 * Una sola página: la pantalla del anfitrión crea la sala y los celulares se unen por QR o código.
 * Tiempo real mediante MQTT sobre WebSocket (broker público, sin cuentas ni servidor propio).
 */
(() => {
  'use strict';

  const C = window.QMP_CONFIG;
  const NS = 'qmp-posada/v1';
  const params = new URLSearchParams(location.search);
  const app = document.getElementById('app');
  const CFG_KEY = 'qmp_config';

  // ---------- utilidades ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin storage */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* sin storage */ } }
  };
  const rid = (n = 12) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  const genCode = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[b % 24]).join('');
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const topics = (room) => ({ state: `${NS}/${room}/state`, up: `${NS}/${room}/up` });
  const brokers = () => (params.get('broker') ? [params.get('broker')] : C.brokers);
  const listJoin = (arr) => arr.length <= 1 ? (arr[0] || '') : arr.slice(0, -1).join(', ') + ' y ' + arr[arr.length - 1];
  const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 20);
  const lines = (text) => [...new Set(String(text || '').split('\n').map((s) => s.trim()).filter(Boolean))];
  const findKey = (obj, name) => Object.keys(obj).find((k) => k.toLowerCase() === String(name).toLowerCase());
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  let toastTimer;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function tryConnect(url, timeout = 6000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const client = mqtt.connect(url, { clientId: 'qmp_' + rid(10), clean: true, connectTimeout: timeout, reconnectPeriod: 0, keepalive: 30, protocolVersion: 4 });
      const fail = (e) => { if (done) return; done = true; clearTimeout(t); try { client.end(true); } catch { /* */ } reject(e || new Error('fail')); };
      const t = setTimeout(() => fail(new Error('timeout')), timeout + 800);
      client.once('connect', () => { if (done) return; done = true; clearTimeout(t); client.options.reconnectPeriod = 2000; resolve(client); });
      client.once('error', fail);
      client.once('close', () => fail(new Error('closed')));
    });
  }

  async function connectFirst(urls) {
    for (let i = 0; i < urls.length; i++) {
      try { return { client: await tryConnect(urls[i]), idx: i }; } catch { /* siguiente */ }
    }
    throw new Error('No se pudo conectar a ningún servidor');
  }

  function persistentClient(url) {
    return mqtt.connect(url, { clientId: 'qmp_' + rid(10), clean: true, connectTimeout: 8000, reconnectPeriod: 2000, keepalive: 30, protocolVersion: 4 });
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

  async function wakeLock() { try { await navigator.wakeLock?.request('screen'); } catch { /* opcional */ } }

  // =====================================================================
  //  INICIO
  // =====================================================================
  function landing() {
    const saved = store.get('qmp_host', null);
    app.innerHTML = `
      <div class="center-screen landing">
        <div class="logo">🤔</div>
        <h1 class="title">¿Quién es más<br><span>probable…?</span></h1>
        <p class="muted"><a class="back" href="../../">← Todos los juegos</a></p>
        <div class="stack">
          <div class="join-row">
            <input id="codeInput" maxlength="4" placeholder="CÓDIGO" autocomplete="off" autocapitalize="characters">
            <button class="btn primary" data-act="joinCode">Unirme</button>
          </div>
          <div class="divider"><span>¿Eres quien organiza?</span></div>
          <button class="btn big" data-act="create">📺 Crear sala</button>
          ${saved ? `<button class="btn big ghost" data-act="resume">↩️ Continuar sala ${esc(saved.room)}</button>` : ''}
        </div>
      </div>`;
    const join = () => {
      const code = document.getElementById('codeInput').value.trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) return toast('El código tiene 4 letras');
      const u = new URL(location.href); u.searchParams.set('sala', code); u.searchParams.delete('b');
      location.href = u.toString();
    };
    document.getElementById('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
    app.onclick = (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'create') Host.setup();
      if (act === 'resume') Host.start(null);
      if (act === 'joinCode') join();
    };
  }

  // =====================================================================
  //  PANTALLA DEL ANFITRIÓN (HOST)
  // =====================================================================
  const Host = (() => {
    let H = null, client = null, pubTimer = null, lastVoteAt = 0, lastHeartbeat = 0, handlersOn = false;
    const save = () => store.set('qmp_host', H);
    const isFixed = () => H.roster.length > 0;
    const roster = () => (isFixed() ? H.roster : H.joinedOrder);
    const joined = () => roster().filter((n) => H.claims[n]);
    const currentQuestion = () => H.questions[H.order[H.qi]];

    function emptyConfig() {
      const d = C.defaults;
      return { event: '', roster: [], questions: [], settings: { timer: d.segundosPorPregunta, shuffle: d.mezclarPreguntas, allowSelf: d.permitirVotarPorSiMismo } };
    }

    function newGame(room, b, cfg) {
      return {
        room, b, round: 1, locked: false,
        event: cfg.event, roster: [...cfg.roster], questions: [...cfg.questions], settings: { ...cfg.settings },
        joinedOrder: [], claims: {}, phase: 'lobby', order: [], qi: -1, votes: {}, history: {}, reveal: false, deadline: 0
      };
    }

    function attachHandlers() {
      if (handlersOn) return;
      handlersOn = true;
      document.addEventListener('keydown', onKey);
      app.onclick = onClick;
      app.addEventListener('change', onChangeEvt);
      app.addEventListener('input', onInputEvt);
    }

    // ---------- configuración (formulario compartido) ----------
    function formHtml(cfg) {
      return `
        <label class="field"><span>Nombre del evento <small>opcional</small></span>
          <input id="sEvent" maxlength="40" placeholder="Ej. Posada 2026" value="${esc(cfg.event)}">
        </label>
        <div class="settings-grid">
          <div class="field">
            <label for="sRoster">Jugadores <small id="rCount"></small></label>
            <p class="help">Uno por línea. <b>Déjalo vacío</b> y cada quien escribe su nombre al entrar.</p>
            <textarea id="sRoster" rows="13" placeholder="Ana&#10;Beto&#10;Carla&#10;…">${esc(cfg.roster.join('\n'))}</textarea>
          </div>
          <div class="field">
            <label for="sQuestions">Preguntas <small id="qCount"></small></label>
            <div class="pack-row">
              ${C.paquetes.map((p, i) => `<button class="chip-btn" data-act="pack" data-i="${i}">+ ${esc(p.emoji)} ${esc(p.nombre)} (${p.preguntas.length})</button>`).join('')}
              <button class="chip-btn accent" data-act="random">🎲 20 al azar</button>
              <button class="chip-btn" data-act="qImport">📂 Importar .txt</button>
              <button class="chip-btn" data-act="qExport">💾 Exportar</button>
              <button class="chip-btn danger" data-act="qClear">Vaciar</button>
              <input type="file" id="qFile" accept=".txt,text/plain" hidden>
            </div>
            <textarea id="sQuestions" rows="11" placeholder="Una pregunta por línea…&#10;¿Quién es más probable que…?">${esc(cfg.questions.join('\n'))}</textarea>
          </div>
        </div>
        <div class="settings-row">
          <label class="field inline"><span>Segundos por pregunta</span> <input id="sTimer" type="number" min="5" max="120" value="${cfg.settings.timer}"></label>
          <label class="check"><input id="sShuffle" type="checkbox" ${cfg.settings.shuffle ? 'checked' : ''}> Mezclar preguntas</label>
          <label class="check"><input id="sSelf" type="checkbox" ${cfg.settings.allowSelf ? 'checked' : ''}> Se vale votar por uno mismo</label>
        </div>`;
    }

    function updateCounts() {
      const q = document.getElementById('sQuestions'), r = document.getElementById('sRoster');
      if (q) document.getElementById('qCount').textContent = plural(lines(q.value).length, 'pregunta', 'preguntas');
      if (r) { const n = lines(r.value).length; document.getElementById('rCount').textContent = n ? plural(n, 'jugador', 'jugadores') : 'nombres libres'; }
    }

    function readForm() {
      const v = (id) => document.getElementById(id);
      const cfg = {
        event: v('sEvent').value.replace(/\s+/g, ' ').trim().slice(0, 40),
        roster: lines(v('sRoster').value).map(cleanName).filter(Boolean).slice(0, 40),
        questions: lines(v('sQuestions').value),
        settings: {
          timer: Math.min(120, Math.max(5, parseInt(v('sTimer').value, 10) || 25)),
          shuffle: v('sShuffle').checked,
          allowSelf: v('sSelf').checked
        }
      };
      if (cfg.roster.length === 1) { toast('Pon al menos 2 jugadores, o deja la lista vacía'); return null; }
      if (!cfg.questions.length) { toast('Agrega al menos una pregunta (puedes cargar un paquete)'); return null; }
      return cfg;
    }

    function appendQuestions(list) {
      const ta = document.getElementById('sQuestions');
      const merged = lines(ta.value + '\n' + list.join('\n'));
      ta.value = merged.join('\n');
      updateCounts();
    }

    function setup() {
      attachHandlers();
      const cfg = store.get(CFG_KEY, null) || emptyConfig();
      app.innerHTML = `
        <div class="setup">
          <header class="setup-head">
            <a class="back" href="./">← Volver</a>
            <h1>Configura tu sala</h1>
            <p class="muted">Solo tú ves esto. Se guarda en este navegador para la próxima vez.</p>
          </header>
          <div class="card">${formHtml(cfg)}</div>
          <div class="actions">
            <button class="btn primary huge" data-act="createRoom">Crear sala →</button>
          </div>
        </div>`;
      updateCounts();
    }

    async function start(cfg) {
      attachHandlers();
      app.innerHTML = `<div class="center-screen"><div class="spinner"></div><p class="muted">Creando sala…</p></div>`;
      try {
        if (!cfg && store.get('qmp_host', null)) {
          H = store.get('qmp_host');
          H.joinedOrder ||= []; H.locked ||= false; H.event ||= '';
          client = persistentClient(brokers()[H.b] || brokers()[0]);
        } else {
          const r = await connectFirst(brokers());
          client = r.client;
          const room = await freeCode(client);
          H = newGame(room, r.idx, cfg);
        }
      } catch (err) {
        app.innerHTML = `<div class="center-screen"><h2>😵 Sin conexión</h2><p class="muted">No pude conectar con el servidor de tiempo real. Revisa el internet y vuelve a intentar.</p><button class="btn primary" onclick="location.reload()">Reintentar</button></div>`;
        return;
      }
      save();
      const T = topics(H.room);
      const onConn = (ok) => { setConnDot(ok); if (ok) { client.subscribe(T.up, { qos: 1 }); publish(true); } };
      watchConnection(client, onConn);
      if (client.connected) onConn(true);
      client.on('message', (topic, payload) => { if (topic === T.up) handleUp(payload.toString()); });
      setInterval(tick, 250);
      render();
    }

    // Evita reutilizar un código que ya tenga una sala activa en el broker.
    function freeCode(c) {
      return new Promise((resolve) => {
        const tryOne = () => {
          const code = genCode(), t = topics(code).state;
          let taken = false;
          const onMsg = (topic, p) => { if (topic === t && p.length) taken = true; };
          c.on('message', onMsg);
          c.subscribe(t, { qos: 0 });
          setTimeout(() => {
            c.removeListener('message', onMsg); c.unsubscribe(t);
            taken ? tryOne() : resolve(code);
          }, 700);
        };
        tryOne();
      });
    }

    // ---------- mensajes de los celulares ----------
    function releaseId(id, except) {
      for (const n of Object.keys(H.claims)) {
        if (H.claims[n] === id && n !== except) {
          delete H.claims[n];
          if (!isFixed() && H.phase === 'lobby') H.joinedOrder = H.joinedOrder.filter((x) => x !== n);
        }
      }
    }

    function handleUp(raw) {
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m.id !== 'string') return;
      const nameOf = (id) => Object.keys(H.claims).find((n) => H.claims[n] === id);

      if (m.t === 'join') {
        let name = cleanName(m.name);
        if (!name) return;
        if (isFixed()) { if (!H.roster.includes(name)) return publish(); }
        else { name = findKey(H.claims, name) || H.joinedOrder.find((n) => n.toLowerCase() === name.toLowerCase()) || name; }
        const owner = H.claims[name];
        const knownPlayer = Object.values(H.claims).includes(m.id);
        if (H.locked && !knownPlayer) return publish();
        if (!owner || owner === m.id) {
          releaseId(m.id, name);
          const isNew = owner !== m.id;
          H.claims[name] = m.id;
          if (!isFixed() && !H.joinedOrder.includes(name)) H.joinedOrder.push(name);
          if (isNew && H.phase === 'lobby') toast(`${name} se unió`);
          save(); render();
        }
        publish();
      } else if (m.t === 'leave') {
        if (H.claims[m.name] === m.id) { releaseId(m.id); save(); render(); publish(); }
      } else if (m.t === 'vote') {
        const voter = nameOf(m.id);
        if (!voter || H.phase !== 'question' || m.q !== H.qi || m.round !== H.round) return publish();
        if (!roster().includes(m.target)) return;
        if (!H.settings.allowSelf && m.target === voter) return;
        (H.votes[H.qi] ||= {})[voter] = m.target;
        lastVoteAt = Date.now();
        save(); renderVotedOnly(); publish();
      } else if (m.t === 'hello') {
        publish();
      }
    }

    // ---------- estado público ----------
    function publicState() {
      const s = { v: 2, room: H.room, round: H.round, event: H.event, fixed: isFixed(), locked: H.locked, phase: H.phase, roster: roster(), claims: H.claims, allowSelf: H.settings.allowSelf, qNum: H.qi + 1, qTotal: H.order.length, qi: H.qi, ts: Date.now() };
      if (H.phase === 'question') { s.question = currentQuestion(); s.deadline = H.deadline; s.voted = Object.keys(H.votes[H.qi] || {}); }
      if (H.phase === 'results') {
        const r = H.history[H.qi];
        s.question = r.question;
        s.result = { counts: r.counts, winners: r.winners, total: r.total };
        if (H.reveal) s.result.voters = r.voters;
      }
      if (H.phase === 'final') s.ranking = ranking();
      return s;
    }

    function publish(now) {
      if (!client) return;
      clearTimeout(pubTimer);
      const go = () => { lastHeartbeat = Date.now(); client.publish(topics(H.room).state, JSON.stringify(publicState()), { qos: 1, retain: true }); };
      now ? go() : (pubTimer = setTimeout(go, 120));
    }

    // ---------- flujo del juego ----------
    function startGame() {
      if (joined().length < 2) return toast('Se necesitan al menos 2 jugadores conectados');
      if (!H.questions.length) return toast('No hay preguntas');
      H.order = H.questions.map((_, i) => i);
      if (H.settings.shuffle) shuffle(H.order);
      H.qi = -1; H.votes = {}; H.history = {};
      nextQuestion();
    }

    function nextQuestion() {
      H.qi++;
      if (H.qi >= H.order.length) return finish();
      H.phase = 'question'; H.reveal = false;
      H.deadline = Date.now() + H.settings.timer * 1000;
      H.votes[H.qi] = {};
      save(); publish(true); render();
    }

    function computeResult() {
      const votes = H.votes[H.qi] || {};
      const counts = {};
      for (const target of Object.values(votes)) counts[target] = (counts[target] || 0) + 1;
      const max = Math.max(0, ...Object.values(counts));
      const winners = max > 0 ? Object.keys(counts).filter((n) => counts[n] === max) : [];
      return { question: currentQuestion(), counts, winners, voters: { ...votes }, total: Object.keys(votes).length };
    }

    function revealResults() {
      if (H.phase !== 'question') return;
      H.history[H.qi] = computeResult();
      H.phase = 'results'; H.reveal = false;
      save(); publish(true); render();
    }

    function finish() { H.phase = 'final'; save(); publish(true); render(); }

    function newRound() {
      H.round++; H.phase = 'lobby'; H.qi = -1; H.order = []; H.votes = {}; H.history = {}; H.reveal = false;
      if (!isFixed()) H.joinedOrder = H.joinedOrder.filter((n) => H.claims[n]);
      save(); publish(true); render();
    }

    function closeRoom() {
      if (!window.confirm('¿Cerrar la sala? Los celulares se desconectarán.')) return;
      client.publish(topics(H.room).state, '', { qos: 1, retain: true }, () => {
        store.del('qmp_host');
        location.href = location.pathname + (params.get('broker') ? `?broker=${encodeURIComponent(params.get('broker'))}` : '');
      });
    }

    function ranking() {
      const rows = roster().map((name) => ({ name, crowns: 0, votes: 0, titles: [] }));
      const by = Object.fromEntries(rows.map((r) => [r.name, r]));
      for (const h of Object.values(H.history)) {
        for (const [n, c] of Object.entries(h.counts)) if (by[n]) by[n].votes += c;
        for (const w of h.winners) if (by[w]) { by[w].crowns++; by[w].titles.push(h.question); }
      }
      return rows.sort((a, b) => b.crowns - a.crowns || b.votes - a.votes || a.name.localeCompare(b.name));
    }

    function tick() {
      if (!H || H.phase !== 'question') return;
      const left = Math.max(0, H.deadline - Date.now());
      const el = document.getElementById('timerNum');
      if (el) el.textContent = Math.ceil(left / 1000);
      const bar = document.getElementById('timerBar');
      if (bar) bar.style.width = (100 * left / (H.settings.timer * 1000)) + '%';
      const j = joined();
      const allVoted = j.length > 0 && j.every((n) => (H.votes[H.qi] || {})[n]);
      if (left <= 0 || (allVoted && Date.now() - lastVoteAt > 1500)) revealResults();
      else if (Date.now() - lastHeartbeat > 4000) publish(true); // sincroniza relojes de los celulares
    }

    // ---------- interacción ----------
    function onKey(e) {
      if (!H || document.getElementById('settings')) return;
      if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'enter' || k === 'arrowright') {
        e.preventDefault();
        if (H.phase === 'lobby') startGame();
        else if (H.phase === 'question') revealResults();
        else if (H.phase === 'results') nextQuestion();
      }
      if (k === 'r' && H.phase === 'question') revealResults();
      if (k === 'v' && H.phase === 'results') toggleReveal();
      if (k === 'l') toggleLock();
      if (k === 'f') toggleFullscreen();
    }

    function toggleReveal() { H.reveal = !H.reveal; save(); publish(true); render(); }
    function toggleLock() {
      H.locked = !H.locked; save(); publish(true); render();
      toast(H.locked ? '🔒 Entrada cerrada: nadie nuevo puede unirse' : '🔓 Entrada abierta');
    }
    function toggleFullscreen() {
      if (document.fullscreenElement) document.exitFullscreen?.();
      else document.documentElement.requestFullscreen?.().catch(() => {});
    }

    function onChangeEvt(e) {
      if (e.target.id !== 'qFile') return;
      const file = e.target.files?.[0];
      if (!file) return;
      file.text().then((txt) => { const l = lines(txt); appendQuestions(l); toast(`Se agregaron ${plural(l.length, 'pregunta', 'preguntas')}`); });
      e.target.value = '';
    }
    function onInputEvt(e) { if (e.target.id === 'sQuestions' || e.target.id === 'sRoster') updateCounts(); }

    function onClick(e) {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      // formulario
      if (act === 'pack') { const p = C.paquetes[+btn.dataset.i]; appendQuestions(p.preguntas); toast(`Paquete ${p.nombre} agregado`); }
      if (act === 'random') {
        const have = new Set(lines(document.getElementById('sQuestions').value));
        const pool = shuffle([...new Set(C.paquetes.flatMap((p) => p.preguntas))].filter((x) => !have.has(x)));
        if (!pool.length) return toast('Ya tienes todas las preguntas de los paquetes');
        const pick = pool.slice(0, 20);
        appendQuestions(pick); toast(`Se agregaron ${plural(pick.length, 'pregunta', 'preguntas')} al azar`);
      }
      if (act === 'qImport') document.getElementById('qFile').click();
      if (act === 'qExport') {
        const txt = lines(document.getElementById('sQuestions').value).join('\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
        a.download = 'preguntas.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }
      if (act === 'qClear') { if (window.confirm('¿Borrar todas las preguntas de la lista?')) { document.getElementById('sQuestions').value = ''; updateCounts(); } }
      if (act === 'createRoom') { const cfg = readForm(); if (cfg) { store.set(CFG_KEY, cfg); start(cfg); } }
      if (!H) return;
      // juego
      if (act === 'start') startGame();
      if (act === 'reveal') revealResults();
      if (act === 'skip' || act === 'next') nextQuestion();
      if (act === 'end') { if (window.confirm('¿Terminar el juego y ver resultados?')) finish(); }
      if (act === 'voters') toggleReveal();
      if (act === 'lock') toggleLock();
      if (act === 'fullscreen') toggleFullscreen();
      if (act === 'newround') newRound();
      if (act === 'close') closeRoom();
      if (act === 'kick') {
        const n = btn.dataset.name;
        delete H.claims[n];
        if (!isFixed()) H.joinedOrder = H.joinedOrder.filter((x) => x !== n);
        save(); publish(true); render();
      }
      if (act === 'settings') openSettings();
      if (act === 'settingsCancel') document.getElementById('settings')?.remove();
      if (act === 'settingsSave') saveSettings();
      if (act === 'copy') navigator.clipboard?.writeText(joinUrl()).then(() => toast('Liga copiada'));
    }

    function openSettings() {
      const div = document.createElement('div');
      div.id = 'settings'; div.className = 'modal';
      div.innerHTML = `
        <div class="modal-card">
          <h2>⚙️ Ajustes de la sala</h2>
          ${formHtml(H)}
          <div class="actions">
            <button class="btn" data-act="settingsCancel">Cancelar</button>
            <button class="btn primary" data-act="settingsSave">Guardar</button>
          </div>
        </div>`;
      app.appendChild(div);
      updateCounts();
    }

    function saveSettings() {
      const cfg = readForm();
      if (!cfg) return;
      const wasFixed = isFixed();
      H.event = cfg.event; H.roster = cfg.roster; H.questions = cfg.questions; H.settings = cfg.settings;
      if (isFixed()) { for (const n of Object.keys(H.claims)) if (!H.roster.includes(n)) delete H.claims[n]; }
      else if (wasFixed) H.joinedOrder = Object.keys(H.claims);
      store.set(CFG_KEY, cfg);
      save(); publish(true); render();
    }

    // ---------- vistas ----------
    function joinUrl() {
      const u = new URL(location.origin + location.pathname);
      u.searchParams.set('sala', H.room);
      u.searchParams.set('b', H.b);
      if (params.get('broker')) u.searchParams.set('broker', params.get('broker'));
      return u.toString();
    }

    function qrSvg(text) {
      const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
      return qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true });
    }

    const lockBtn = () => `<button class="icon-btn ${H.locked ? 'active' : ''}" data-act="lock" title="${H.locked ? 'Abrir entrada' : 'Cerrar entrada'} (L)">${H.locked ? '🔒' : '🔓'}</button>`;
    const topbar = (right = '') => `
      <header class="topbar">
        <div class="brand"><span class="conn ${CONN ? 'ok' : ''}"></span> ${H.event ? esc(H.event) : '¿Quién es más probable…?'} <span class="pill">Sala ${esc(H.room)}</span>${H.locked ? '<span class="pill warn">🔒 Entrada cerrada</span>' : ''}</div>
        <div class="topbar-actions">${right}${lockBtn()}<button class="icon-btn" data-act="fullscreen" title="Pantalla completa (F)">⛶</button></div>
      </header>`;

    function render() {
      if (!H) return;
      const views = { lobby: vLobby, question: vQuestion, results: vResults, final: vFinal };
      app.innerHTML = `<div class="host phase-${H.phase}">${views[H.phase]()}</div>`;
    }

    function vLobby() {
      const j = joined();
      const url = joinUrl();
      const chips = isFixed()
        ? H.roster.map((n) => `<div class="chip ${H.claims[n] ? 'on' : ''}">${esc(n)}${H.claims[n] ? `<button class="kick" data-act="kick" data-name="${esc(n)}" title="Sacar">×</button>` : ''}</div>`).join('')
        : (j.length ? j.map((n) => `<div class="chip on">${esc(n)}<button class="kick" data-act="kick" data-name="${esc(n)}" title="Sacar">×</button></div>`).join('') : '<p class="muted">Esperando a que entren los jugadores…</p>');
      return `
        ${topbar(`<button class="icon-btn" data-act="settings" title="Ajustes">⚙️</button><button class="icon-btn" data-act="close" title="Cerrar sala">✕</button>`)}
        <main class="lobby">
          <section class="qr-card ${H.locked ? 'locked' : ''}">
            <div class="qr">${qrSvg(url)}</div>
            ${H.locked
              ? '<p class="scan">🔒 Entrada cerrada</p><p class="code-label">Ábrela con el candado para que entre alguien más</p>'
              : '<p class="scan">Escanea para entrar</p><p class="code-label">o entra a la página y usa el código</p>'}
            <div class="code">${esc(H.room)}</div>
            <button class="link-btn" data-act="copy">Copiar liga</button>
          </section>
          <section class="lobby-side">
            ${H.event ? `<p class="event">${esc(H.event)}</p>` : ''}
            <h1 class="title">¿Quién es más<br><span>probable…?</span></h1>
            <p class="count"><b>${j.length}</b> ${isFixed() ? `de ${H.roster.length} ` : ''}conectados · ${plural(H.questions.length, 'pregunta', 'preguntas')} · ${H.settings.timer}s c/u</p>
            <div class="chips">${chips}</div>
            <button class="btn primary huge" data-act="start" ${j.length < 2 ? 'disabled' : ''}>¡Empezar! ▶</button>
            <p class="hint">Espacio / → avanzar · L cerrar/abrir entrada · F pantalla completa</p>
          </section>
        </main>`;
    }

    function votedChips() {
      const v = H.votes[H.qi] || {};
      return joined().map((n) => `<div class="chip small ${v[n] ? 'on' : ''}">${v[n] ? '✓ ' : ''}${esc(n)}</div>`).join('');
    }

    function renderVotedOnly() {
      if (H.phase !== 'question') return render();
      const box = document.getElementById('votedBox');
      const cnt = document.getElementById('votedCount');
      if (box) box.innerHTML = votedChips();
      if (cnt) cnt.textContent = `${Object.keys(H.votes[H.qi] || {}).length} de ${joined().length} ya votaron`;
    }

    function vQuestion() {
      const left = Math.max(0, H.deadline - Date.now());
      return `
        ${topbar(`<button class="icon-btn" data-act="end" title="Terminar juego">🏁</button>`)}
        <main class="question-view">
          <p class="qnum">Pregunta ${H.qi + 1} de ${H.order.length}</p>
          <h1 class="question">${esc(currentQuestion())}</h1>
          <div class="timer"><div class="timer-track"><div id="timerBar" class="timer-bar" style="width:${100 * left / (H.settings.timer * 1000)}%"></div></div><span id="timerNum">${Math.ceil(left / 1000)}</span></div>
          <p id="votedCount" class="muted">${Object.keys(H.votes[H.qi] || {}).length} de ${joined().length} ya votaron</p>
          <div id="votedBox" class="chips center">${votedChips()}</div>
          <div class="actions">
            <button class="btn" data-act="skip">Saltar</button>
            <button class="btn primary" data-act="reveal">Revelar (R)</button>
          </div>
        </main>`;
    }

    function vResults() {
      const r = H.history[H.qi];
      const entries = Object.entries(r.counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const max = entries[0]?.[1] || 1;
      const votersFor = (name) => Object.keys(r.voters).filter((v) => r.voters[v] === name);
      const zero = roster().filter((n) => !r.counts[n]);
      const isLast = H.qi + 1 >= H.order.length;
      return `
        ${topbar(`<button class="icon-btn" data-act="end" title="Terminar juego">🏁</button>`)}
        <main class="results-view">
          <p class="qnum">Pregunta ${H.qi + 1} de ${H.order.length}</p>
          <h2 class="question small">${esc(r.question)}</h2>
          ${r.winners.length
            ? `<div class="winner pop">👑 ${esc(listJoin(r.winners))}</div><p class="muted">${r.winners.length > 1 ? 'Empate con' : 'Con'} ${plural(max, 'voto', 'votos')} de ${r.total}</p>`
            : `<div class="winner">🤷 Nadie votó</div>`}
          <div class="bars">
            ${entries.map(([n, c], i) => `
              <div class="bar-row ${r.winners.includes(n) ? 'win' : ''}" style="--d:${i * 70}ms">
                <span class="bar-name">${esc(n)}</span>
                <div class="bar-track"><div class="bar-fill" style="width:${(100 * c) / max}%"></div></div>
                <span class="bar-n">${c}</span>
                ${H.reveal ? `<div class="bar-voters">⬅ ${esc(votersFor(n).join(', '))}</div>` : ''}
              </div>`).join('')}
          </div>
          ${zero.length && entries.length ? `<p class="muted small">Sin votos: ${esc(zero.join(', '))}</p>` : ''}
          <div class="actions">
            <button class="btn" data-act="voters">${H.reveal ? 'Ocultar votos' : '👀 ¿Quién votó por quién? (V)'}</button>
            <button class="btn primary" data-act="next">${isLast ? 'Ver resultados finales 🏆' : 'Siguiente →'}</button>
          </div>
        </main>`;
    }

    function vFinal() {
      const rows = ranking();
      const podium = rows.slice(0, 3);
      const medals = ['🥇', '🥈', '🥉'];
      return `
        ${topbar(`<button class="icon-btn" data-act="settings" title="Ajustes">⚙️</button>`)}
        <main class="final-view">
          <h1 class="title">🏆 Resultados${H.event ? ` · ${esc(H.event)}` : ''}</h1>
          <div class="podium">
            ${[1, 0, 2].filter((i) => podium[i]).map((i) => `
              <div class="podium-col p${i + 1}">
                <div class="podium-name">${medals[i]} ${esc(podium[i].name)}</div>
                <div class="podium-block"><b>${podium[i].crowns}</b><span>título${podium[i].crowns === 1 ? '' : 's'}</span></div>
              </div>`).join('')}
          </div>
          <div class="table">
            ${rows.map((r, i) => `
              <div class="trow">
                <span class="pos">${i + 1}</span>
                <span class="tname">${esc(r.name)}</span>
                <span class="tcrowns">👑 ${r.crowns}</span>
                <span class="tvotes">${plural(r.votes, 'voto', 'votos')}</span>
                <span class="ttitles">${r.titles.map((t) => esc(t.replace(/^¿?Quién es (el |la |la\/el )?más probable que /i, '').replace(/[¿?]/g, ''))).join(' · ')}</span>
              </div>`).join('')}
          </div>
          <div class="actions">
            <button class="btn" data-act="close">Cerrar sala</button>
            <button class="btn primary" data-act="newround">Otra ronda 🔁</button>
          </div>
        </main>`;
    }

    return { setup, start };
  })();

  // =====================================================================
  //  CELULAR (JUGADOR)
  // =====================================================================
  const Player = (() => {
    const room = (params.get('sala') || '').toUpperCase().slice(0, 4);
    const P = {
      id: store.get('qmp_pid', null) || (() => { const id = rid(); store.set('qmp_pid', id); return id; })(),
      name: store.get('qmp_name_' + room, null),
      votes: store.get('qmp_votes_' + room, {}),
      state: null, offset: 0, client: null, closed: false, lastJoin: 0, lastResend: 0, lastPhaseKey: '', lastRender: ''
    };
    const T = topics(room);

    function send(obj) { P.client?.publish(T.up, JSON.stringify({ ...obj, id: P.id }), { qos: 1 }); }
    const voteKey = () => `${P.state.round}:${P.state.qi}`;
    const isMe = () => P.state && P.name && P.state.claims[P.name] === P.id;
    const setName = (n) => { P.name = n; n ? store.set('qmp_name_' + room, n) : store.del('qmp_name_' + room); };

    function start() {
      app.onclick = onClick;
      app.addEventListener('submit', (e) => { e.preventDefault(); onJoinForm(); });
      render();
      setTimeout(() => { if (!P.state && !P.closed) render(true); }, 9000);

      const b = params.get('b');
      const list = brokers();
      if (b !== null && list[+b]) attach(persistentClient(list[+b]));
      else {
        // Sin índice de servidor (código escrito a mano): probamos todos y nos quedamos con el que tenga la sala.
        const probes = list.map((u) => persistentClient(u));
        probes.forEach((c) => {
          c.on('connect', () => c.subscribe(T.state, { qos: 1 }));
          c.on('message', (t, p) => {
            if (P.client || t !== T.state || !p.length) return;
            probes.forEach((o) => { if (o !== c) o.end(true); });
            attach(c, p);
          });
        });
      }
      setInterval(tick, 250);
    }

    function attach(c, firstPayload) {
      P.client = c;
      const onConn = (ok) => {
        setConnDot(ok);
        if (ok) { c.subscribe(T.state, { qos: 1 }); if (P.name) send({ t: 'join', name: P.name }); }
      };
      watchConnection(c, onConn);
      c.on('message', (t, p) => { if (t === T.state) onState(p); });
      if (c.connected) onConn(true);
      if (firstPayload) onState(firstPayload);
    }

    function onState(payload) {
      if (!payload.length) { P.state = null; P.closed = true; return render(); }
      let s; try { s = JSON.parse(payload.toString()); } catch { return; }
      P.closed = false;
      P.state = s;
      P.offset = s.ts - Date.now();

      if (P.name) {
        const key = findKey(s.claims, P.name);
        const owner = key ? s.claims[key] : null;
        if (key && owner === P.id && key !== P.name) setName(key);
        if (s.fixed && !s.roster.includes(P.name)) setName(null);
        else if (owner && owner !== P.id) { toast(`"${P.name}" ya está tomado`); setName(null); }
        else if (!owner && !s.locked && Date.now() - P.lastJoin > 2000) { P.lastJoin = Date.now(); send({ t: 'join', name: P.name }); }
      }
      // reenviar voto si el anfitrión todavía no lo registra
      if (s.phase === 'question' && isMe()) {
        const mine = P.votes[voteKey()];
        if (mine && !s.voted.includes(P.name) && Date.now() - P.lastResend > 2000) {
          P.lastResend = Date.now(); send({ t: 'vote', q: s.qi, round: s.round, target: mine });
        }
      }
      const phaseKey = `${s.round}:${s.phase}:${s.qi}:${isMe()}`;
      if (phaseKey !== P.lastPhaseKey) {
        if (s.phase === 'question' && P.lastPhaseKey) navigator.vibrate?.(60);
        P.lastPhaseKey = phaseKey;
        render();
      } else if (s.phase === 'question' && isMe()) {
        renderStatusOnly();
      } else if (document.activeElement?.id !== 'nameInput' || s.locked) {
        render();
      }
    }

    function onJoinForm() {
      const input = document.getElementById('nameInput');
      const name = cleanName(input?.value);
      if (!name) return toast('Escribe tu nombre');
      const s = P.state;
      const key = findKey(s.claims, name);
      if (key && s.claims[key] !== P.id) return toast(`"${key}" ya está tomado, usa otro nombre`);
      setName(name);
      P.lastJoin = Date.now(); send({ t: 'join', name });
      wakeLock();
      render();
    }

    function onClick(e) {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      wakeLock();
      const act = btn.dataset.act;
      if (act === 'pick') {
        setName(btn.dataset.name);
        P.lastJoin = Date.now(); send({ t: 'join', name: P.name });
        render();
      }
      if (act === 'notme') {
        if (P.name) send({ t: 'leave', name: P.name });
        setName(null); render();
      }
      if (act === 'vote') {
        const s = P.state;
        if (!s || s.phase !== 'question') return;
        if (Date.now() + P.offset > s.deadline + 500) return toast('Se acabó el tiempo ⏰');
        P.votes[voteKey()] = btn.dataset.name; store.set('qmp_votes_' + room, P.votes);
        P.lastResend = Date.now();
        send({ t: 'vote', q: s.qi, round: s.round, target: btn.dataset.name });
        navigator.vibrate?.(25);
        render();
      }
    }

    function tick() {
      const s = P.state;
      if (!s || s.phase !== 'question') return;
      const left = Math.max(0, s.deadline - (Date.now() + P.offset));
      const el = document.getElementById('pTimer');
      if (el) el.textContent = Math.ceil(left / 1000) + 's';
    }

    function renderStatusOnly() {
      const el = document.getElementById('pStatus');
      if (!el) return render();
      el.innerHTML = statusLine();
    }

    function statusLine() {
      const s = P.state;
      const mine = P.votes[voteKey()];
      const confirmed = s.voted.includes(P.name);
      return mine
        ? `Tu voto: <b>${esc(mine)}</b> ${confirmed ? '✅' : '⏳'} <span class="muted">· puedes cambiarlo</span>`
        : `<span class="muted">${s.voted.length} de ${Object.keys(s.claims).length} ya votaron</span>`;
    }

    const shell = (inner) => `<div class="player"><header class="ptop"><span class="conn ${CONN ? 'ok' : ''}"></span><span>${P.state?.event ? esc(P.state.event) : `Sala ${esc(room)}`}</span>${P.name && isMe() ? `<span class="pill">${esc(P.name)}</span>` : ''}</header><main class="pmain">${inner}</main></div>`;

    const lockedScreen = () => shell(`<div class="pcenter"><div class="logo">🔒</div><h2>La sala está cerrada</h2><p class="muted">El anfitrión cerró la entrada. Pídele que la abra para poder unirte.</p></div>`);

    function render(notFound) {
      const s = P.state;
      if (!room) { app.innerHTML = shell(`<h2>Falta el código de la sala</h2>`); return; }
      if (P.closed) { app.innerHTML = shell(`<div class="pcenter"><div class="logo">👋</div><h2>La sala se cerró</h2><p class="muted">¡Gracias por jugar!</p></div>`); return; }
      if (!s) {
        app.innerHTML = shell(`<div class="pcenter"><div class="spinner"></div><p class="muted">Buscando la sala <b>${esc(room)}</b>…</p>${notFound ? '<p class="muted small">¿Seguro que el código es correcto? Intenta escanear el QR otra vez.</p>' : ''}</div>`);
        return;
      }
      if (!P.name) {
        if (s.locked) { app.innerHTML = lockedScreen(); return; }
        if (s.fixed) {
          app.innerHTML = shell(`
            <h2 class="ptitle">¿Quién eres?</h2>
            <div class="grid">${s.roster.map((n) => {
              const taken = s.claims[n] && s.claims[n] !== P.id;
              return `<button class="name-btn" data-act="pick" data-name="${esc(n)}" ${taken ? 'disabled' : ''}>${esc(n)}${taken ? '<small>ocupado</small>' : ''}</button>`;
            }).join('')}</div>`);
        } else {
          const inside = Object.keys(s.claims);
          app.innerHTML = shell(`
            <div class="pcenter">
              <h2 class="ptitle">¿Cómo te llamas?</h2>
              <form class="name-form">
                <input id="nameInput" maxlength="20" placeholder="Tu nombre" autocomplete="given-name" autocapitalize="words" enterkeyhint="go">
                <button class="btn primary big" type="submit">Entrar</button>
              </form>
              ${inside.length ? `<p class="muted small">Ya están: ${esc(inside.join(', '))}</p>` : ''}
            </div>`);
          setTimeout(() => document.getElementById('nameInput')?.focus(), 50);
        }
        return;
      }
      if (!isMe()) {
        if (s.locked) { app.innerHTML = lockedScreen(); return; }
        app.innerHTML = shell(`<div class="pcenter"><div class="spinner"></div><p>Entrando como <b>${esc(P.name)}</b>…</p><button class="link-btn" data-act="notme">Usar otro nombre</button></div>`);
        return;
      }
      if (s.phase === 'lobby') {
        app.innerHTML = shell(`
          <div class="pcenter">
            <div class="logo">🎉</div>
            <h2>¡Listo, ${esc(P.name)}!</h2>
            <p class="muted">Mira la pantalla. El juego empieza en un momento.</p>
            <p class="small muted">${Object.keys(s.claims).length} conectados</p>
            <button class="link-btn" data-act="notme">${s.fixed ? `No soy ${esc(P.name)}` : 'Cambiar mi nombre'}</button>
          </div>`);
        return;
      }
      if (s.phase === 'question') {
        const mine = P.votes[voteKey()];
        const options = s.roster.filter((n) => s.allowSelf || n !== P.name);
        app.innerHTML = shell(`
          <div class="pq-head"><span class="muted">${s.qNum}/${s.qTotal}</span><span id="pTimer" class="ptimer"></span></div>
          <h2 class="pquestion">${esc(s.question)}</h2>
          <div class="grid">${options.map((n) => `<button class="name-btn ${mine === n ? 'sel' : ''}" data-act="vote" data-name="${esc(n)}">${esc(n)}${n === P.name ? '<small>(tú)</small>' : ''}</button>`).join('')}</div>
          <p id="pStatus" class="pstatus">${statusLine()}</p>`);
        tick();
        return;
      }
      if (s.phase === 'results') {
        const r = s.result;
        const mine = P.votes[voteKey()];
        const won = r.winners.includes(P.name);
        const got = r.counts[P.name] || 0;
        const forMe = r.voters ? Object.keys(r.voters).filter((v) => r.voters[v] === P.name) : null;
        app.innerHTML = shell(`
          <div class="pcenter">
            <p class="muted small">${esc(s.question)}</p>
            ${r.winners.length ? `<div class="winner pop">👑 ${esc(listJoin(r.winners))}</div>` : '<div class="winner">🤷 Nadie votó</div>'}
            ${won ? '<p class="you-won">¡Eres tú! 😈</p>' : ''}
            <p>${mine ? `Votaste por <b>${esc(mine)}</b>` : '<span class="muted">No votaste</span>'}</p>
            <p class="muted">Recibiste ${plural(got, 'voto', 'votos')}</p>
            ${forMe && forMe.length ? `<p class="small">Votaron por ti: <b>${esc(forMe.join(', '))}</b></p>` : ''}
          </div>`);
        return;
      }
      if (s.phase === 'final') {
        const rows = s.ranking || [];
        const i = rows.findIndex((r) => r.name === P.name);
        const me = rows[i];
        app.innerHTML = shell(`
          <div class="pcenter">
            <div class="logo">🏆</div>
            <h2>${i >= 0 ? `Quedaste en el lugar #${i + 1}` : '¡Fin del juego!'}</h2>
            ${me ? `<p>👑 ${plural(me.crowns, 'título', 'títulos')} · ${plural(me.votes, 'voto', 'votos')}</p>` : ''}
          </div>
          ${me && me.titles.length ? `<div class="titles"><h3>Tus títulos</h3><ul>${me.titles.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
          <div class="titles"><h3>Top 3</h3><ol>${rows.slice(0, 3).map((r) => `<li><b>${esc(r.name)}</b> — 👑 ${r.crowns}</li>`).join('')}</ol></div>`);
      }
    }

    return { start };
  })();

  // ---------- arranque ----------
  if (typeof mqtt === 'undefined') {
    app.innerHTML = '<div class="center-screen"><h2>No se cargó la librería de tiempo real</h2></div>';
  } else if (params.get('sala')) {
    Player.start();
  } else {
    landing();
  }
})();
