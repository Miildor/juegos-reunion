/* El Impostor — juego de deducción para reuniones.
 * Todos reciben la misma palabra secreta en su celular, menos el impostor.
 * Dicen pistas en voz alta, votan quién es el impostor y, si lo atrapan,
 * todavía puede salvarse adivinando la palabra.
 */
(() => {
  'use strict';

  const X = window.Party;
  const CFG = window.IMP_CONFIG;
  const { esc, store, plural, listJoin, toast, params } = X;
  const NS = 'pty-impostor/v1';
  const app = document.getElementById('app');
  const topics = (room) => ({ state: `${NS}/${room}/state`, up: `${NS}/${room}/up`, priv: (k) => `${NS}/${room}/p/${k}` });
  const CFG_KEY = 'imp_config', HOST_KEY = 'imp_host';
  const GUESS_SECS = 25;

  const OUTCOME = {
    civiles: { title: '🎉 ¡Ganan los civiles!', cls: 'civ', sub: 'Atraparon al impostor y no adivinó la palabra.' },
    impostor: { title: '🕵️ ¡Gana el impostor!', cls: 'imp', sub: 'Votaron por alguien inocente.' },
    empate: { title: '🕵️ ¡Gana el impostor!', cls: 'imp', sub: 'Hubo empate en la votación y nadie fue expulsado.' },
    adivino: { title: '😈 ¡El impostor se salvó!', cls: 'imp', sub: 'Lo atraparon, pero adivinó la palabra.' }
  };

  // =====================================================================
  //  INICIO
  // =====================================================================
  function landing() {
    const saved = store.get(HOST_KEY, null);
    app.innerHTML = `
      <div class="center-screen landing">
        <div class="logo">🕵️</div>
        <h1 class="title">El <span>Impostor</span></h1>
        <p class="muted">Todos saben la palabra… menos uno. <a class="back" href="../../">← Todos los juegos</a></p>
        <div class="stack">
          <div class="join-row">
            <input id="codeInput" maxlength="4" placeholder="CÓDIGO" autocomplete="off" autocapitalize="characters">
            <button class="btn primary" data-act="joinCode">Unirme</button>
          </div>
          <div class="divider"><span>¿Eres quien organiza?</span></div>
          <button class="btn big" data-act="create">📺 Crear sala</button>
          ${saved ? `<button class="btn big ghost" data-act="resume">↩️ Continuar sala ${esc(saved.room)}</button>` : ''}
          <details class="rules">
            <summary>¿Cómo se juega?</summary>
            <ol>
              <li>Todos reciben en su celular la misma palabra secreta. El impostor no la conoce.</li>
              <li>Por turnos, cada quien dice en voz alta <b>una palabra</b> relacionada con la suya, sin ser demasiado obvio.</li>
              <li>Después todos votan quién creen que es el impostor.</li>
              <li>Si lo atrapan, todavía puede salvarse adivinando la palabra.</li>
            </ol>
          </details>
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
  //  PANTALLA DEL ANFITRIÓN
  // =====================================================================
  const Host = (() => {
    let H = null, client = null, pubTimer = null, lastHeartbeat = 0, lastActAt = 0, handlersOn = false;
    const save = () => store.set(HOST_KEY, H);
    const players = () => H.joinedOrder.filter((n) => H.claims[n]);
    const T = () => topics(H.room);

    function emptyConfig() {
      const d = CFG.defaults;
      return {
        event: '', categories: CFG.categorias.map((c) => c.nombre), custom: [],
        settings: { impostors: d.impostores, hint: d.impostorVeCategoria, clueSecs: d.segundosPistas, voteSecs: d.segundosVotacion }
      };
    }

    function newGame(room, b, cfg) {
      return {
        room, b, round: 0, locked: false,
        event: cfg.event, categories: [...cfg.categories], custom: [...cfg.custom], settings: { ...cfg.settings },
        claims: {}, keys: {}, joinedOrder: [], scores: {}, phase: 'lobby', rd: null, deadline: 0, history: [], used: []
      };
    }

    function pool(cfg = H) {
      const cats = CFG.categorias.filter((c) => cfg.categories.includes(c.nombre));
      if (cfg.custom.length) cats.push({ nombre: 'Personalizadas', emoji: '✏️', palabras: cfg.custom });
      return cats;
    }

    function attachHandlers() {
      if (handlersOn) return;
      handlersOn = true;
      document.addEventListener('keydown', onKey);
      app.onclick = onClick;
    }

    // ---------- configuración ----------
    function formHtml(cfg) {
      const opt = (v, cur, label) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${label}</option>`;
      return `
        <label class="field"><span>Nombre del evento <small>opcional</small></span>
          <input id="sEvent" maxlength="40" placeholder="Ej. Posada 2026" value="${esc(cfg.event)}">
        </label>
        <div class="field">
          <span>Categorías de palabras <small>elige las que quieras</small></span>
          <div class="pack-row">
            <button class="chip-btn" data-act="catAll">Todas</button>
            <button class="chip-btn" data-act="catNone">Ninguna</button>
          </div>
          <div class="cats">
            ${CFG.categorias.map((c) => `<label class="cat"><input type="checkbox" name="cat" value="${esc(c.nombre)}" ${cfg.categories.includes(c.nombre) ? 'checked' : ''}> ${esc(c.emoji)} ${esc(c.nombre)} <small>${c.palabras.length}</small></label>`).join('')}
          </div>
        </div>
        <div class="field">
          <label for="sCustom">Palabras propias <small>opcional · una por línea</small></label>
          <p class="help">Por ejemplo, lugares o cosas que solo tu grupo conoce. Se juegan como la categoría "Personalizadas".</p>
          <textarea id="sCustom" rows="4" placeholder="La casa de Beto&#10;El viaje a Cancún&#10;…">${esc(cfg.custom.join('\n'))}</textarea>
        </div>
        <div class="settings-row">
          <label class="field inline"><span>Impostores</span>
            <select id="sImp">${opt('auto', cfg.settings.impostors, 'Automático')}${opt(1, cfg.settings.impostors, '1')}${opt(2, cfg.settings.impostors, '2')}${opt(3, cfg.settings.impostors, '3')}</select>
          </label>
          <label class="field inline"><span>Tiempo de pistas</span>
            <select id="sClue">${[0, 60, 120, 180, 300].map((v) => opt(v, cfg.settings.clueSecs, v ? `${v / 60} min` : 'Sin límite')).join('')}</select>
          </label>
          <label class="field inline"><span>Tiempo para votar</span>
            <select id="sVote">${[30, 45, 60, 90].map((v) => opt(v, cfg.settings.voteSecs, `${v} s`)).join('')}</select>
          </label>
          <label class="check"><input id="sHint" type="checkbox" ${cfg.settings.hint ? 'checked' : ''}> El impostor ve la categoría</label>
        </div>
        <p class="help">Automático: 1 impostor hasta 7 jugadores, 2 impostores desde 8.</p>`;
    }

    function readForm() {
      const v = (id) => document.getElementById(id);
      const cfg = {
        event: v('sEvent').value.replace(/\s+/g, ' ').trim().slice(0, 40),
        categories: [...document.querySelectorAll('input[name=cat]:checked')].map((i) => i.value),
        custom: X.lines(v('sCustom').value).map((s) => s.slice(0, 40)),
        settings: {
          impostors: v('sImp').value === 'auto' ? 'auto' : +v('sImp').value,
          clueSecs: +v('sClue').value, voteSecs: +v('sVote').value,
          hint: v('sHint').checked
        }
      };
      const total = pool(cfg).reduce((n, c) => n + c.palabras.length, 0);
      if (total < 4) { toast('Elige al menos una categoría o escribe 4 palabras propias'); return null; }
      return cfg;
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
          <div class="actions"><button class="btn primary huge" data-act="createRoom">Crear sala →</button></div>
        </div>`;
    }

    async function start(cfg) {
      attachHandlers();
      app.innerHTML = `<div class="center-screen"><div class="spinner"></div><p class="muted">Creando sala…</p></div>`;
      try {
        if (!cfg && store.get(HOST_KEY, null)) {
          H = store.get(HOST_KEY);
          client = X.persistentClient(X.brokers()[H.b] || X.brokers()[0]);
        } else {
          const r = await X.connectFirst();
          client = r.client;
          const room = await X.freeCode(client, (c) => topics(c).state);
          H = newGame(room, r.idx, cfg);
        }
      } catch {
        app.innerHTML = `<div class="center-screen"><h2>😵 Sin conexión</h2><p class="muted">No pude conectar con el servidor de tiempo real. Revisa el internet y vuelve a intentar.</p><button class="btn primary" onclick="location.reload()">Reintentar</button></div>`;
        return;
      }
      save();
      const onConn = (ok) => { X.setConnDot(ok); if (ok) { client.subscribe(T().up, { qos: 1 }); publish(true); } };
      X.watchConnection(client, onConn);
      if (client.connected) onConn(true);
      client.on('message', (topic, payload) => { if (topic === T().up) handleUp(payload.toString()); });
      setInterval(tick, 250);
      render();
    }

    // ---------- mensajes de los celulares ----------
    function handleUp(raw) {
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m.id !== 'string') return;
      const nameOf = (id) => Object.keys(H.claims).find((n) => H.claims[n] === id);
      const rd = H.rd;

      if (m.t === 'join') {
        let name = X.cleanName(m.name);
        if (!name) return;
        name = X.findKey(H.claims, name) || H.joinedOrder.find((n) => n.toLowerCase() === name.toLowerCase()) || name;
        const owner = H.claims[name];
        const known = Object.values(H.claims).includes(m.id);
        if (H.locked && !known) return publish();
        if (!owner || owner === m.id) {
          for (const n of Object.keys(H.claims)) {
            if (H.claims[n] === m.id && n !== name) { delete H.claims[n]; if (H.phase === 'lobby') H.joinedOrder = H.joinedOrder.filter((x) => x !== n); }
          }
          const isNew = owner !== m.id;
          H.claims[name] = m.id;
          if (typeof m.sk === 'string' && m.sk.length >= 8) H.keys[name] = m.sk;
          if (!H.joinedOrder.includes(name)) H.joinedOrder.push(name);
          if (!(name in H.scores)) H.scores[name] = 0;
          if (isNew && H.phase === 'lobby') toast(`${name} se unió`);
          if (rd && rd.players.includes(name)) publishPrivate(name);
          save(); render();
        }
        publish();
      } else if (m.t === 'leave') {
        if (H.claims[m.name] === m.id && H.phase === 'lobby') {
          delete H.claims[m.name]; H.joinedOrder = H.joinedOrder.filter((x) => x !== m.name);
          save(); render(); publish();
        }
      } else if (m.t === 'seen') {
        const n = nameOf(m.id);
        if (H.phase === 'roles' && rd && m.round === H.round && rd.players.includes(n) && !rd.seen[n]) {
          rd.seen[n] = true; lastActAt = Date.now(); save(); renderLive(); publish();
        }
      } else if (m.t === 'vote') {
        const n = nameOf(m.id);
        if (H.phase !== 'vote' || !rd || m.round !== H.round || !rd.players.includes(n)) return publish();
        if (!rd.players.includes(m.target) || m.target === n) return;
        rd.votes[n] = m.target; lastActAt = Date.now();
        save(); renderLive(); publish();
      } else if (m.t === 'guess') {
        const n = nameOf(m.id);
        if (H.phase === 'guess' && rd && m.round === H.round && n === rd.caught && rd.guess.options.includes(m.choice)) resolveGuess(m.choice);
      }
    }

    // ---------- estado público y privado ----------
    function publicState() {
      const s = { v: 1, game: 'impostor', room: H.room, round: H.round, event: H.event, locked: H.locked, phase: H.phase, claims: H.claims, lobby: players(), scores: H.scores, ts: Date.now() };
      const rd = H.rd;
      if (rd && ['roles', 'clues', 'vote', 'guess', 'result'].includes(H.phase)) { s.rp = rd.players; s.order = rd.order; s.nImp = rd.impostors.length; }
      if (H.phase === 'roles') s.seen = Object.keys(rd.seen);
      if (['clues', 'vote', 'guess'].includes(H.phase)) s.deadline = H.deadline;
      if (H.phase === 'vote') s.voted = Object.keys(rd.votes);
      if (H.phase === 'guess') { s.caught = rd.caught; s.options = rd.guess.options; }
      if (H.phase === 'result') s.result = { word: rd.word, category: rd.category, emoji: rd.emoji, impostors: rd.impostors, votes: rd.votes, counts: rd.counts, eliminated: rd.eliminated, caught: rd.caught, guess: rd.guess, outcome: rd.outcome, points: rd.points };
      if (H.phase === 'final') s.ranking = ranking();
      return s;
    }

    function publish(now) {
      if (!client) return;
      clearTimeout(pubTimer);
      const go = () => { lastHeartbeat = Date.now(); client.publish(T().state, JSON.stringify(publicState()), { qos: 1, retain: true }); };
      now ? go() : (pubTimer = setTimeout(go, 120));
    }

    function publishPrivate(name) {
      const key = H.keys[name], rd = H.rd;
      if (!key || !rd) return;
      const imp = rd.impostors.includes(name);
      const msg = { round: H.round, role: imp ? 'impostor' : 'civil', word: imp ? null : rd.word, category: (!imp || H.settings.hint) ? rd.category : null, emoji: (!imp || H.settings.hint) ? rd.emoji : null, partners: imp ? rd.impostors.filter((n) => n !== name) : [] };
      client.publish(T().priv(key), JSON.stringify(msg), { qos: 1, retain: true });
    }

    // ---------- flujo del juego ----------
    function startRound() {
      const ps = players();
      if (ps.length < 3) return toast('Se necesitan al menos 3 jugadores');
      const cats = pool();
      let candidates = cats.flatMap((c) => c.palabras.map((w) => ({ c, w }))).filter((x) => !H.used.includes(x.w));
      if (!candidates.length) { H.used = []; candidates = cats.flatMap((c) => c.palabras.map((w) => ({ c, w }))); }
      const { c, w } = X.pick(candidates);
      H.used.push(w);
      const auto = ps.length >= 8 ? 2 : 1;
      const nImp = Math.max(1, Math.min(H.settings.impostors === 'auto' ? auto : +H.settings.impostors, ps.length - 2));
      const impostors = X.shuffle(ps.slice()).slice(0, nImp);
      const order = X.shuffle(ps.slice());
      const firstCiv = order.findIndex((n) => !impostors.includes(n)); // que no empiece un impostor
      const rotated = order.slice(firstCiv).concat(order.slice(0, firstCiv));
      H.round++;
      H.rd = { players: ps, category: c.nombre, emoji: c.emoji, word: w, impostors, order: rotated, seen: {}, votes: {}, counts: {}, eliminated: null, caught: null, guess: null, outcome: null, points: {} };
      H.phase = 'roles'; H.deadline = 0;
      ps.forEach(publishPrivate);
      save(); publish(true); render();
    }

    function toClues() {
      H.phase = 'clues';
      H.deadline = H.settings.clueSecs ? Date.now() + H.settings.clueSecs * 1000 : 0;
      save(); publish(true); render();
    }

    function toVote() {
      H.phase = 'vote'; H.rd.votes = {};
      H.deadline = Date.now() + H.settings.voteSecs * 1000;
      save(); publish(true); render();
    }

    function tally() {
      const rd = H.rd;
      const counts = {};
      for (const t of Object.values(rd.votes)) counts[t] = (counts[t] || 0) + 1;
      const max = Math.max(0, ...Object.values(counts));
      const top = Object.keys(counts).filter((n) => counts[n] === max);
      rd.counts = counts;
      rd.eliminated = max > 0 && top.length === 1 ? top[0] : null;
      if (rd.eliminated && rd.impostors.includes(rd.eliminated)) {
        rd.caught = rd.eliminated;
        const sameCat = (pool().find((c) => c.nombre === rd.category)?.palabras || []).filter((x) => x !== rd.word);
        let others = X.shuffle(sameCat.slice()).slice(0, 7);
        if (others.length < 7) {
          const extra = X.shuffle(pool().flatMap((c) => c.palabras).filter((x) => x !== rd.word && !others.includes(x)));
          others = others.concat(extra.slice(0, 7 - others.length));
        }
        rd.guess = { options: X.shuffle([rd.word, ...others]), choice: null, correct: false };
        H.phase = 'guess'; H.deadline = Date.now() + GUESS_SECS * 1000;
        save(); publish(true); render();
      } else {
        finishRound(rd.eliminated ? 'impostor' : 'empate');
      }
    }

    function resolveGuess(choice) {
      const rd = H.rd;
      if (H.phase !== 'guess') return;
      rd.guess.choice = choice;
      rd.guess.correct = choice === rd.word;
      finishRound(rd.guess.correct ? 'adivino' : 'civiles');
    }

    function finishRound(outcome) {
      const rd = H.rd;
      rd.outcome = outcome;
      const pts = {};
      if (outcome === 'civiles') {
        for (const n of rd.players) if (!rd.impostors.includes(n)) pts[n] = 1 + (rd.impostors.includes(rd.votes[n]) ? 1 : 0);
      } else {
        for (const n of rd.impostors) pts[n] = outcome === 'adivino' ? 2 : 3;
      }
      rd.points = pts;
      for (const [n, p] of Object.entries(pts)) H.scores[n] = (H.scores[n] || 0) + p;
      H.history.push({ round: H.round, word: rd.word, impostors: rd.impostors, outcome });
      H.phase = 'result'; H.deadline = 0;
      save(); publish(true); render();
    }

    function finishGame() { H.phase = 'final'; H.deadline = 0; save(); publish(true); render(); }

    function newMatch() {
      for (const n of Object.keys(H.scores)) H.scores[n] = 0;
      H.history = []; H.rd = null; H.phase = 'lobby'; H.deadline = 0;
      H.joinedOrder = H.joinedOrder.filter((n) => H.claims[n]);
      save(); publish(true); render();
    }

    function closeRoom() {
      if (!window.confirm('¿Cerrar la sala? Los celulares se desconectarán.')) return;
      for (const k of Object.values(H.keys)) client.publish(T().priv(k), '', { qos: 1, retain: true });
      client.publish(T().state, '', { qos: 1, retain: true }, () => {
        store.del(HOST_KEY);
        location.href = location.pathname + (params.get('broker') ? `?broker=${encodeURIComponent(params.get('broker'))}` : '');
      });
    }

    function ranking() {
      const names = [...new Set([...H.joinedOrder, ...Object.keys(H.scores)])];
      return names.map((name) => ({ name, points: H.scores[name] || 0 })).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
    }

    function primary() {
      if (H.phase === 'lobby') startRound();
      else if (H.phase === 'roles') toClues();
      else if (H.phase === 'clues') toVote();
      else if (H.phase === 'vote') tally();
      else if (H.phase === 'result') startRound();
    }

    function phaseTotal() {
      if (H.phase === 'clues') return H.settings.clueSecs * 1000;
      if (H.phase === 'vote') return H.settings.voteSecs * 1000;
      if (H.phase === 'guess') return GUESS_SECS * 1000;
      return 0;
    }

    function tick() {
      if (!H || !H.rd) return;
      const rd = H.rd, now = Date.now();
      if (H.deadline) {
        const left = Math.max(0, H.deadline - now);
        const el = document.getElementById('timerNum');
        if (el) el.textContent = fmtTime(left);
        const bar = document.getElementById('timerBar');
        if (bar && phaseTotal()) bar.style.width = (100 * left / phaseTotal()) + '%';
        if (now - lastHeartbeat > 4000) publish(true);
      }
      const active = rd.players.filter((n) => H.claims[n]);
      if (H.phase === 'roles' && active.length && active.every((n) => rd.seen[n]) && now - lastActAt > 1200) toClues();
      else if (H.phase === 'clues' && H.deadline && now >= H.deadline) toVote();
      else if (H.phase === 'vote' && (now >= H.deadline || (active.length && active.every((n) => rd.votes[n]) && now - lastActAt > 1200))) tally();
      else if (H.phase === 'guess' && now >= H.deadline) resolveGuess(null);
    }

    const fmtTime = (ms) => { const s = Math.ceil(ms / 1000); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : String(s); };

    // ---------- interacción ----------
    function onKey(e) {
      if (!H || document.getElementById('settings')) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'enter' || k === 'arrowright') { e.preventDefault(); primary(); }
      if (k === 'l') toggleLock();
      if (k === 'f') X.toggleFullscreen();
    }

    function toggleLock() {
      H.locked = !H.locked; save(); publish(true); render();
      toast(H.locked ? '🔒 Entrada cerrada: nadie nuevo puede unirse' : '🔓 Entrada abierta');
    }

    function onClick(e) {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === 'catAll' || act === 'catNone') document.querySelectorAll('input[name=cat]').forEach((i) => { i.checked = act === 'catAll'; });
      if (act === 'createRoom') { const cfg = readForm(); if (cfg) { store.set(CFG_KEY, cfg); start(cfg); } }
      if (!H) return;
      if (act === 'primary') primary();
      if (act === 'vote') toVote();
      if (act === 'tally') tally();
      if (act === 'next') startRound();
      if (act === 'end') { if (window.confirm('¿Terminar la partida y ver el marcador final?')) finishGame(); }
      if (act === 'newmatch') newMatch();
      if (act === 'lock') toggleLock();
      if (act === 'fullscreen') X.toggleFullscreen();
      if (act === 'close') closeRoom();
      if (act === 'kick') {
        const n = btn.dataset.name;
        delete H.claims[n]; H.joinedOrder = H.joinedOrder.filter((x) => x !== n); delete H.scores[n];
        save(); publish(true); render();
      }
      if (act === 'settings') openSettings();
      if (act === 'settingsCancel') document.getElementById('settings')?.remove();
      if (act === 'settingsSave') {
        const cfg = readForm();
        if (!cfg) return;
        Object.assign(H, { event: cfg.event, categories: cfg.categories, custom: cfg.custom, settings: cfg.settings });
        store.set(CFG_KEY, cfg); save(); publish(true); render();
      }
      if (act === 'copy') navigator.clipboard?.writeText(X.joinUrl(H.room, H.b)).then(() => toast('Liga copiada'));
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
    }

    // ---------- vistas ----------
    const lockBtn = () => `<button class="icon-btn ${H.locked ? 'active' : ''}" data-act="lock" title="${H.locked ? 'Abrir entrada' : 'Cerrar entrada'} (L)">${H.locked ? '🔒' : '🔓'}</button>`;
    const topbar = (right = '') => `
      <header class="topbar">
        <div class="brand"><span class="conn ${X.connClass()}"></span> ${H.event ? esc(H.event) : '🕵️ El Impostor'} <span class="pill">Sala ${esc(H.room)}</span>${H.round ? `<span class="pill">Ronda ${H.round}</span>` : ''}${H.locked ? '<span class="pill warn">🔒 Entrada cerrada</span>' : ''}</div>
        <div class="topbar-actions">${right}${lockBtn()}<button class="icon-btn" data-act="fullscreen" title="Pantalla completa (F)">⛶</button></div>
      </header>`;
    const timerHtml = () => H.deadline ? `<div class="timer"><div class="timer-track"><div id="timerBar" class="timer-bar" style="width:100%"></div></div><span id="timerNum">${fmtTime(H.deadline - Date.now())}</span></div>` : '';
    const endBtn = `<button class="icon-btn" data-act="end" title="Terminar partida">🏁</button>`;

    function render() {
      if (!H) return;
      const views = { lobby: vLobby, roles: vRoles, clues: vClues, vote: vVote, guess: vGuess, result: vResult, final: vFinal };
      app.innerHTML = `<div class="host phase-${H.phase}">${views[H.phase]()}</div>`;
      tick();
    }

    // Actualiza solo las partes que cambian con cada voto o "ya la vi", sin redibujar todo.
    function renderLive() {
      const box = document.getElementById('liveBox');
      const cnt = document.getElementById('liveCount');
      if (!box) return render();
      const rd = H.rd;
      const done = H.phase === 'roles' ? rd.seen : rd.votes;
      box.innerHTML = rd.players.map((n) => `<div class="chip small ${done[n] ? 'on' : ''} ${H.claims[n] ? '' : 'off'}">${done[n] ? '✓ ' : ''}${esc(n)}</div>`).join('');
      if (cnt) cnt.textContent = `${Object.keys(done).length} de ${rd.players.length}`;
    }

    function liveChips(done) {
      const rd = H.rd;
      return `<p class="muted" id="liveCount">${Object.keys(done).length} de ${rd.players.length}</p>
        <div id="liveBox" class="chips center">${rd.players.map((n) => `<div class="chip small ${done[n] ? 'on' : ''} ${H.claims[n] ? '' : 'off'}">${done[n] ? '✓ ' : ''}${esc(n)}</div>`).join('')}</div>`;
    }

    function vLobby() {
      const j = players();
      const url = X.joinUrl(H.room, H.b);
      const scoresOn = Object.values(H.scores).some((v) => v > 0);
      return `
        ${topbar(`<button class="icon-btn" data-act="settings" title="Ajustes">⚙️</button><button class="icon-btn" data-act="close" title="Cerrar sala">✕</button>`)}
        <main class="lobby">
          <section class="qr-card ${H.locked ? 'locked' : ''}">
            <div class="qr">${X.qrSvg(url)}</div>
            ${H.locked
              ? '<p class="scan">🔒 Entrada cerrada</p><p class="code-label">Ábrela con el candado para que entre alguien más</p>'
              : '<p class="scan">Escanea para entrar</p><p class="code-label">o entra a la página y usa el código</p>'}
            <div class="code">${esc(H.room)}</div>
            <button class="link-btn" data-act="copy">Copiar liga</button>
          </section>
          <section class="lobby-side">
            ${H.event ? `<p class="event">${esc(H.event)}</p>` : ''}
            <h1 class="title">El <span>Impostor</span></h1>
            <p class="count"><b>${j.length}</b> conectados · mínimo 3 · ${plural(pool().length, 'categoría', 'categorías')}</p>
            <div class="chips">${j.length ? j.map((n) => `<div class="chip on">${esc(n)}${scoresOn ? ` · ${H.scores[n] || 0}` : ''}<button class="kick" data-act="kick" data-name="${esc(n)}" title="Sacar">×</button></div>`).join('') : '<p class="muted">Esperando a que entren los jugadores…</p>'}</div>
            <button class="btn primary huge" data-act="primary" ${j.length < 3 ? 'disabled' : ''}>¡Empezar! ▶</button>
            <p class="hint">Espacio / → avanzar · L cerrar/abrir entrada · F pantalla completa</p>
          </section>
        </main>`;
    }

    function vRoles() {
      return `
        ${topbar(endBtn)}
        <main class="question-view">
          <div class="big-emoji">🤫</div>
          <h1 class="question">Revisen su palabra en secreto</h1>
          <p class="lead">Mantengan presionada la tarjeta en su celular… ¡y que nadie vea su pantalla!</p>
          ${liveChips(H.rd.seen)}
          <div class="actions"><button class="btn primary" data-act="primary">Continuar (Espacio)</button></div>
        </main>`;
    }

    function vClues() {
      const rd = H.rd;
      return `
        ${topbar(endBtn)}
        <main class="question-view">
          <p class="qnum">Ronda de pistas · ${rd.impostors.length === 1 ? 'hay 1 impostor' : `hay ${rd.impostors.length} impostores`}</p>
          <h1 class="question small-q">Cada quien dice <span class="hl">UNA palabra</span> relacionada con la suya, en este orden:</h1>
          <ol class="order-list">${rd.order.map((n, i) => `<li class="order-item ${i === 0 ? 'first' : ''}"><span class="num">${i + 1}</span>${esc(n)}</li>`).join('')}</ol>
          <p class="lead">Pueden dar una o dos vueltas y discutir antes de votar.</p>
          ${timerHtml()}
          <div class="actions"><button class="btn primary" data-act="vote">¡A votar! 🗳️</button></div>
        </main>`;
    }

    function vVote() {
      return `
        ${topbar(endBtn)}
        <main class="question-view">
          <div class="big-emoji">🗳️</div>
          <h1 class="question">¿Quién es el impostor?</h1>
          <p class="lead">Voten desde su celular</p>
          ${timerHtml()}
          ${liveChips(H.rd.votes)}
          <div class="actions"><button class="btn primary" data-act="tally">Revelar votos</button></div>
        </main>`;
    }

    function vGuess() {
      const rd = H.rd;
      return `
        ${topbar(endBtn)}
        <main class="question-view">
          <p class="qnum">¡Lo atraparon!</p>
          <div class="winner pop">😱 ${esc(rd.caught)}</div>
          <h2 class="lead">…era impostor. Pero si adivina la palabra, se salva.</h2>
          <div class="options">${rd.guess.options.map((o) => `<div class="option">${esc(o)}</div>`).join('')}</div>
          ${timerHtml()}
        </main>`;
    }

    function voteBars() {
      const rd = H.rd;
      const entries = Object.entries(rd.counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      if (!entries.length) return '<p class="muted">Nadie votó</p>';
      const max = entries[0][1];
      return `<div class="bars">${entries.map(([n, c], i) => `
        <div class="bar-row ${rd.impostors.includes(n) ? 'win' : ''}" style="--d:${i * 70}ms">
          <span class="bar-name">${rd.impostors.includes(n) ? '🕵️ ' : ''}${esc(n)}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${(100 * c) / max}%"></div></div>
          <span class="bar-n">${c}</span>
          <div class="bar-voters">⬅ ${esc(Object.keys(rd.votes).filter((v) => rd.votes[v] === n).join(', '))}</div>
        </div>`).join('')}</div>`;
    }

    function vResult() {
      const rd = H.rd, o = OUTCOME[rd.outcome];
      const pts = Object.entries(rd.points);
      return `
        ${topbar(endBtn)}
        <main class="results-view">
          <div class="outcome ${o.cls} pop">${o.title}</div>
          <p class="lead">${o.sub}${rd.guess?.choice && !rd.guess.correct ? ` Dijo "${esc(rd.guess.choice)}".` : ''}${rd.guess && !rd.guess.choice ? ' Se le acabó el tiempo para adivinar.' : ''}</p>
          <div class="reveal-row">
            <div class="reveal-card"><small>La palabra era</small><b>${esc(rd.emoji)} ${esc(rd.word)}</b><span class="muted">${esc(rd.category)}</span></div>
            <div class="reveal-card imp"><small>${rd.impostors.length === 1 ? 'El impostor era' : 'Los impostores eran'}</small><b>🕵️ ${esc(listJoin(rd.impostors))}</b></div>
          </div>
          ${voteBars()}
          ${pts.length ? `<div class="chips center points">${pts.map(([n, p]) => `<div class="chip small on">+${p} ${esc(n)}</div>`).join('')}</div>` : ''}
          <div class="actions">
            <button class="btn" data-act="end">Terminar 🏁</button>
            <button class="btn primary" data-act="next">Siguiente ronda →</button>
          </div>
        </main>`;
    }

    function vFinal() {
      const rows = ranking();
      const podium = rows.slice(0, 3);
      const medals = ['🥇', '🥈', '🥉'];
      const won = (n) => H.history.filter((h) => h.impostors.includes(n) && h.outcome !== 'civiles').length;
      return `
        ${topbar(`<button class="icon-btn" data-act="settings" title="Ajustes">⚙️</button>`)}
        <main class="final-view">
          <h1 class="title">🏆 Marcador final${H.event ? ` · ${esc(H.event)}` : ''}</h1>
          <p class="muted">${plural(H.history.length, 'ronda jugada', 'rondas jugadas')}</p>
          <div class="podium">
            ${[1, 0, 2].filter((i) => podium[i]).map((i) => `
              <div class="podium-col p${i + 1}">
                <div class="podium-name">${medals[i]} ${esc(podium[i].name)}</div>
                <div class="podium-block"><b>${podium[i].points}</b><span>punto${podium[i].points === 1 ? '' : 's'}</span></div>
              </div>`).join('')}
          </div>
          <div class="table">
            ${rows.map((r, i) => `
              <div class="trow imp-row">
                <span class="pos">${i + 1}</span>
                <span class="tname">${esc(r.name)}</span>
                <span class="tcrowns">⭐ ${r.points}</span>
                <span class="tvotes">🕵️ ${plural(won(r.name), 'victoria', 'victorias')} como impostor</span>
              </div>`).join('')}
          </div>
          <div class="actions">
            <button class="btn" data-act="close">Cerrar sala</button>
            <button class="btn primary" data-act="newmatch">Nueva partida 🔁</button>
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
    const T = topics(room);
    const P = {
      id: store.get('imp_pid', null) || (() => { const id = X.rid(); store.set('imp_pid', id); return id; })(),
      sk: store.get('imp_sk_' + room, null) || (() => { const k = X.rid(20); store.set('imp_sk_' + room, k); return k; })(),
      name: store.get('imp_name_' + room, null),
      state: null, priv: null, offset: 0, client: null, closed: false,
      lastJoin: 0, lastResend: 0, lastPhaseKey: '', holding: false, seenSent: 0, vote: {}, guessSent: 0
    };

    const send = (obj) => P.client?.publish(T.up, JSON.stringify({ ...obj, id: P.id }), { qos: 1 });
    const setName = (n) => { P.name = n; n ? store.set('imp_name_' + room, n) : store.del('imp_name_' + room); };
    const isMe = () => P.state && P.name && P.state.claims[P.name] === P.id;
    const inRound = () => P.state?.rp?.includes(P.name);
    const myRole = () => (P.priv && P.priv.round === P.state?.round ? P.priv : null);

    function start() {
      app.onclick = onClick;
      app.addEventListener('submit', (e) => { e.preventDefault(); onJoinForm(); });
      // Mantener presionado para ver la palabra
      const show = (on) => { const el = document.getElementById('secret'); P.holding = on; if (el) el.classList.toggle('show', on); };
      app.addEventListener('pointerdown', (e) => { if (e.target.closest('#secret')) { e.preventDefault(); show(true); X.wakeLock(); } });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => app.addEventListener(ev, () => { if (P.holding) show(false); }));
      app.addEventListener('contextmenu', (e) => { if (e.target.closest('#secret')) e.preventDefault(); });

      render();
      setTimeout(() => { if (!P.state && !P.closed) render(true); }, 9000);
      X.connectPlayer(T.state, attach);
      setInterval(tick, 250);
    }

    function attach(c, firstPayload) {
      P.client = c;
      const onConn = (ok) => {
        X.setConnDot(ok);
        if (ok) { c.subscribe([T.state, T.priv(P.sk)], { qos: 1 }); if (P.name) send({ t: 'join', name: P.name, sk: P.sk }); }
      };
      X.watchConnection(c, onConn);
      c.on('message', (t, p) => {
        if (t === T.state) onState(p);
        else if (t === T.priv(P.sk)) onPriv(p);
      });
      if (c.connected) onConn(true);
      if (firstPayload) onState(firstPayload);
    }

    function onPriv(payload) {
      if (!payload.length) return;
      try { P.priv = JSON.parse(payload.toString()); } catch { return; }
      P.lastPhaseKey = ''; // forzar redibujo
      if (P.state) render();
    }

    function onState(payload) {
      if (!payload.length) { P.state = null; P.closed = true; return render(); }
      let s; try { s = JSON.parse(payload.toString()); } catch { return; }
      P.closed = false; P.state = s; P.offset = s.ts - Date.now();

      if (P.name) {
        const key = X.findKey(s.claims, P.name);
        const owner = key ? s.claims[key] : null;
        if (key && owner === P.id && key !== P.name) setName(key);
        if (owner && owner !== P.id) { toast(`"${P.name}" ya está tomado`); setName(null); }
        else if (!owner && !s.locked && Date.now() - P.lastJoin > 2000) { P.lastJoin = Date.now(); send({ t: 'join', name: P.name, sk: P.sk }); }
      }
      // Reintentos: si el anfitrión aún no registra mi "ya la vi" o mi voto
      if (isMe() && inRound()) {
        if (s.phase === 'roles' && P.seenSent === s.round && !s.seen.includes(P.name) && Date.now() - P.lastResend > 2000) { P.lastResend = Date.now(); send({ t: 'seen', round: s.round }); }
        const v = P.vote[s.round];
        if (s.phase === 'vote' && v && !s.voted.includes(P.name) && Date.now() - P.lastResend > 2000) { P.lastResend = Date.now(); send({ t: 'vote', round: s.round, target: v }); }
        // Si no me llegó mi palabra, pedirla de nuevo
        if (['roles', 'clues', 'vote'].includes(s.phase) && !myRole() && Date.now() - P.lastJoin > 3000) { P.lastJoin = Date.now(); send({ t: 'join', name: P.name, sk: P.sk }); }
      }

      const key = `${s.round}:${s.phase}:${isMe()}:${!!myRole()}`;
      if (key !== P.lastPhaseKey) {
        if (P.lastPhaseKey && ['roles', 'vote'].includes(s.phase)) navigator.vibrate?.(60);
        P.lastPhaseKey = key;
        render();
      } else if (['roles', 'vote', 'clues', 'guess'].includes(s.phase) && isMe()) {
        updateStatus();
      } else if (document.activeElement?.id !== 'nameInput' || s.locked) {
        render();
      }
    }

    function onJoinForm() {
      const name = X.cleanName(document.getElementById('nameInput')?.value);
      if (!name) return toast('Escribe tu nombre');
      const key = X.findKey(P.state.claims, name);
      if (key && P.state.claims[key] !== P.id) return toast(`"${key}" ya está tomado, usa otro nombre`);
      setName(name);
      P.lastJoin = Date.now(); send({ t: 'join', name, sk: P.sk });
      X.wakeLock(); render();
    }

    function onClick(e) {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      X.wakeLock();
      const s = P.state, act = btn.dataset.act;
      if (act === 'notme') { if (P.name) send({ t: 'leave', name: P.name }); setName(null); render(); }
      if (act === 'seen' && s?.phase === 'roles') { P.seenSent = s.round; P.lastResend = Date.now(); send({ t: 'seen', round: s.round }); updateStatus(); }
      if (act === 'vote' && s?.phase === 'vote') {
        P.vote[s.round] = btn.dataset.name; P.lastResend = Date.now();
        send({ t: 'vote', round: s.round, target: btn.dataset.name });
        navigator.vibrate?.(25); render();
      }
      if (act === 'guess' && s?.phase === 'guess' && s.caught === P.name && P.guessSent !== s.round) {
        P.guessSent = s.round; send({ t: 'guess', round: s.round, choice: btn.dataset.word }); render();
      }
    }

    function tick() {
      const s = P.state;
      const el = document.getElementById('pTimer');
      if (!s || !el || !s.deadline) return;
      const left = Math.max(0, s.deadline - (Date.now() + P.offset));
      const sec = Math.ceil(left / 1000);
      el.textContent = sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : `${sec}s`;
    }

    const shell = (inner) => `<div class="player"><header class="ptop"><span class="conn ${X.connClass()}"></span><span>${P.state?.event ? esc(P.state.event) : '🕵️ El Impostor'}</span>${P.name && isMe() ? `<span class="pill">${esc(P.name)}</span>` : ''}</header><main class="pmain">${inner}</main></div>`;
    const center = (html) => shell(`<div class="pcenter">${html}</div>`);

    function secretCard() {
      const r = myRole();
      if (!r) return `<div class="secret loading"><div class="spinner"></div><p class="muted">Recibiendo tu palabra…</p></div>`;
      const imp = r.role === 'impostor';
      const content = imp
        ? `<div class="secret-tag">🕵️ ERES EL IMPOSTOR</div>
           ${r.category ? `<p>Categoría: <b>${esc(r.emoji)} ${esc(r.category)}</b></p>` : '<p>No sabes ni la categoría 😬</p>'}
           ${r.partners?.length ? `<p class="small">Tu cómplice: <b>${esc(listJoin(r.partners))}</b></p>` : ''}
           <p class="small muted">Escucha las pistas y finge que sabes la palabra.</p>`
        : `<small>Tu palabra es</small><div class="secret-word">${esc(r.word)}</div><p class="muted">${esc(r.emoji)} ${esc(r.category)}</p>`;
      return `<div id="secret" class="secret ${imp ? 'imp' : ''} ${P.holding ? 'show' : ''}">
          <div class="secret-cover"><div class="big-emoji">👆</div><b>Mantén presionado</b><span class="muted">para ver tu palabra</span></div>
          <div class="secret-content">${content}</div>
        </div>`;
    }

    function statusHtml() {
      const s = P.state;
      if (s.phase === 'roles') {
        const done = s.seen.includes(P.name);
        return done ? `✅ Listo · <span class="muted">${s.seen.length} de ${s.rp.length}</span>` : (P.seenSent === s.round ? '⏳ Enviando…' : `<span class="muted">${s.seen.length} de ${s.rp.length} ya la vieron</span>`);
      }
      if (s.phase === 'vote') {
        const v = P.vote[s.round];
        return v ? `Tu voto: <b>${esc(v)}</b> ${s.voted.includes(P.name) ? '✅' : '⏳'} <span class="muted">· puedes cambiarlo</span>` : `<span class="muted">${s.voted.length} de ${s.rp.length} ya votaron</span>`;
      }
      return '';
    }

    function updateStatus() {
      const el = document.getElementById('pStatus');
      if (el) el.innerHTML = statusHtml();
      const sb = document.querySelector('[data-act=seen]');
      if (sb && P.seenSent === P.state.round) { sb.textContent = '✓ Ya la vi'; sb.classList.add('done'); }
    }

    function render(notFound) {
      const s = P.state;
      if (!room) { app.innerHTML = shell('<h2>Falta el código de la sala</h2>'); return; }
      if (P.closed) { app.innerHTML = center('<div class="logo">👋</div><h2>La sala se cerró</h2><p class="muted">¡Gracias por jugar!</p>'); return; }
      if (!s) { app.innerHTML = center(`<div class="spinner"></div><p class="muted">Buscando la sala <b>${esc(room)}</b>…</p>${notFound ? '<p class="muted small">¿Seguro que el código es correcto? Intenta escanear el QR otra vez.</p>' : ''}`); return; }

      const locked = center('<div class="logo">🔒</div><h2>La sala está cerrada</h2><p class="muted">El anfitrión cerró la entrada. Pídele que la abra para poder unirte.</p>');
      if (!P.name) {
        if (s.locked) { app.innerHTML = locked; return; }
        const inside = Object.keys(s.claims);
        app.innerHTML = center(`
          <div class="logo">🕵️</div>
          <h2 class="ptitle">¿Cómo te llamas?</h2>
          <form class="name-form">
            <input id="nameInput" maxlength="20" placeholder="Tu nombre" autocomplete="given-name" autocapitalize="words" enterkeyhint="go">
            <button class="btn primary big" type="submit">Entrar</button>
          </form>
          ${inside.length ? `<p class="muted small">Ya están: ${esc(inside.join(', '))}</p>` : ''}`);
        setTimeout(() => document.getElementById('nameInput')?.focus(), 50);
        return;
      }
      if (!isMe()) {
        if (s.locked) { app.innerHTML = locked; return; }
        app.innerHTML = center(`<div class="spinner"></div><p>Entrando como <b>${esc(P.name)}</b>…</p><button class="link-btn" data-act="notme">Usar otro nombre</button>`);
        return;
      }

      const myScore = s.scores?.[P.name] || 0;
      if (s.phase === 'lobby') {
        app.innerHTML = center(`
          <div class="logo">🎉</div>
          <h2>¡Listo, ${esc(P.name)}!</h2>
          <p class="muted">Mira la pantalla. La ronda empieza en un momento.</p>
          <p class="small muted">${s.lobby.length} conectados${myScore ? ` · llevas ${plural(myScore, 'punto', 'puntos')}` : ''}</p>
          <button class="link-btn" data-act="notme">Cambiar mi nombre</button>`);
        return;
      }
      if (['roles', 'clues', 'vote', 'guess'].includes(s.phase) && !inRound()) {
        app.innerHTML = center('<div class="logo">🙌</div><h2>Esta ronda ya empezó</h2><p class="muted">Entras en la siguiente. Mientras, ¡a ver quién es el impostor!</p>');
        return;
      }

      if (s.phase === 'roles') {
        const sent = P.seenSent === s.round;
        app.innerHTML = shell(`
          <h2 class="ptitle">Tu palabra secreta</h2>
          ${secretCard()}
          <button class="btn primary big ${sent ? 'done' : ''}" data-act="seen" ${myRole() ? '' : 'disabled'}>${sent ? '✓ Ya la vi' : 'Ya la vi'}</button>
          <p id="pStatus" class="pstatus">${statusHtml()}</p>`);
        return;
      }
      if (s.phase === 'clues') {
        const pos = s.order.indexOf(P.name) + 1;
        app.innerHTML = shell(`
          <div class="pq-head"><span class="muted">Ronda de pistas</span><span id="pTimer" class="ptimer"></span></div>
          <p class="turn">Te toca en el turno <b>#${pos}</b></p>
          <ol class="order-list mini">${s.order.map((n) => `<li class="order-item ${n === P.name ? 'me' : ''}">${esc(n)}</li>`).join('')}</ol>
          ${secretCard()}
          <p class="pstatus muted small">Di UNA palabra relacionada. Ni tan obvia, ni tan rebuscada.</p>`);
        tick();
        return;
      }
      if (s.phase === 'vote') {
        const v = P.vote[s.round];
        app.innerHTML = shell(`
          <div class="pq-head"><span class="muted">Votación</span><span id="pTimer" class="ptimer"></span></div>
          <h2 class="pquestion">¿Quién es el impostor?</h2>
          <div class="grid">${s.rp.filter((n) => n !== P.name).map((n) => `<button class="name-btn ${v === n ? 'sel' : ''}" data-act="vote" data-name="${esc(n)}">${esc(n)}</button>`).join('')}</div>
          <p id="pStatus" class="pstatus">${statusHtml()}</p>`);
        tick();
        return;
      }
      if (s.phase === 'guess') {
        if (s.caught === P.name) {
          const sent = P.guessSent === s.round;
          app.innerHTML = shell(`
            <div class="pq-head"><span class="muted">¡Te atraparon! 😱</span><span id="pTimer" class="ptimer"></span></div>
            <h2 class="pquestion">${sent ? 'Respuesta enviada…' : 'Adivina la palabra para salvarte'}</h2>
            <div class="grid">${s.options.map((o) => `<button class="name-btn" data-act="guess" data-word="${esc(o)}" ${sent ? 'disabled' : ''}>${esc(o)}</button>`).join('')}</div>`);
        } else {
          app.innerHTML = center(`<div class="logo">😱</div><h2>¡Atraparon a ${esc(s.caught)}!</h2><p class="muted">Está intentando adivinar la palabra para salvarse…</p><p class="ptimer" id="pTimer"></p>`);
        }
        tick();
        return;
      }
      if (s.phase === 'result') {
        const r = s.result, o = OUTCOME[r.outcome];
        const imp = r.impostors.includes(P.name);
        const won = imp ? r.outcome !== 'civiles' : r.outcome === 'civiles';
        const pts = r.points[P.name] || 0;
        app.innerHTML = center(`
          <div class="logo">${won ? '🎉' : '😵'}</div>
          <h2 class="outcome-mini ${won ? 'civ' : 'imp'}">${won ? '¡Ganaste esta ronda!' : 'Perdiste esta ronda'}</h2>
          <p class="muted">${o.title.replace(/^\S+\s/, '')}</p>
          <div class="reveal-card"><small>La palabra era</small><b>${esc(r.emoji)} ${esc(r.word)}</b></div>
          <p>${imp ? 'Eras el impostor 🕵️' : `${r.impostors.length === 1 ? 'El impostor era' : 'Los impostores eran'} <b>${esc(listJoin(r.impostors))}</b>`}</p>
          <p class="you-won">${pts ? `+${plural(pts, 'punto', 'puntos')}` : '+0'}</p>
          <p class="muted small">Total: ${plural(myScore, 'punto', 'puntos')}</p>`);
        return;
      }
      if (s.phase === 'final') {
        const rows = s.ranking || [];
        const i = rows.findIndex((r) => r.name === P.name);
        app.innerHTML = shell(`
          <div class="pcenter">
            <div class="logo">🏆</div>
            <h2>${i >= 0 ? `Quedaste en el lugar #${i + 1}` : '¡Fin de la partida!'}</h2>
            <p>⭐ ${plural(rows[i]?.points || 0, 'punto', 'puntos')}</p>
          </div>
          <div class="titles"><h3>Top 3</h3><ol>${rows.slice(0, 3).map((r) => `<li><b>${esc(r.name)}</b> — ⭐ ${r.points}</li>`).join('')}</ol></div>`);
      }
    }

    return { start };
  })();

  // ---------- arranque ----------
  if (typeof mqtt === 'undefined' || !window.Party) {
    app.innerHTML = '<div class="center-screen"><h2>No se cargaron las librerías del juego</h2></div>';
  } else if (params.get('sala')) {
    Player.start();
  } else {
    landing();
  }
})();
