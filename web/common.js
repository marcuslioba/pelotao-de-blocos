/* Pelotão de Blocos — partes comuns da TV e do controle */
(function () {
  'use strict';
  var PDB = window.PDB = {};

  // Endereço do jogo no claude.ai (preenchido depois de publicar). O QR leva a ele + #controle-CODIGO.
  PDB.BASE_URL = 'https://claude.ai/artifact/LJzgUAThUUaUfRg85YHvJT';

  PDB.COLORS = ['#5fd35a', '#4aa8ff', '#ffb02e', '#d36bff'];
  PDB.COLOR_NAMES = ['Verde', 'Azul', 'Laranja', 'Roxo'];
  PDB.ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  // Ícone na tela de início do celular: ao abrir de novo, começa no menu, não numa sala antiga que já acabou.
  try {
    var saStart = navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    if (saStart && !sessionStorage.getItem('pdb-aberto')) {
      sessionStorage.setItem('pdb-aberto', '1');
      if (/^#(?:controle|sala)-/i.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
    }
  } catch (e) { }

  PDB.isPad = function () {
    if (/^#controle/i.test(location.hash)) return true;
    if (location.hash) return false;
    var sa = navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    var touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    var phone = touch && Math.min(screen.width || 9999, screen.height || 9999) < 600;
    var mode = null; try { mode = localStorage.getItem('pdb-padmode'); } catch (e) { }
    if (mode === '0') return false; // escolheu jogar neste aparelho
    return phone || (!!sa && mode === '1'); // celular abre direto como controle da TV
  };
  PDB.isJoin = function () { return /^#sala/i.test(location.hash); };
  PDB.myId = function () {
    var id = PDB.store.get('pdb-id');
    if (!id || !/^[a-z0-9]{8}$/.test(id)) { id = (Math.random().toString(36).slice(2) + 'xxxxxxxx').slice(0, 8); PDB.store.set('pdb-id', id); }
    return id;
  };
  PDB.hashCode = function () {
    var m = /^#(?:controle|sala)-([a-z0-9]{4})$/i.exec(location.hash);
    return m ? m[1].toUpperCase() : '';
  };
  PDB.newCode = function () {
    var s = '';
    for (var i = 0; i < 4; i++) s += PDB.ALPHA[Math.floor(Math.random() * PDB.ALPHA.length)];
    return s;
  };
  PDB.validCode = function (c) { return typeof c === 'string' && /^[A-Z0-9]{4}$/.test(c); };
  PDB.store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  };
  PDB.num = function (v, lo, hi, d) {
    if (v === null || v === undefined || v === '') return d;
    v = +v;
    if (!isFinite(v)) return d;
    return v < lo ? lo : v > hi ? hi : v;
  };
  PDB.cleanName = function (s) {
    s = typeof s === 'string' ? s : '';
    s = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f<>]/g, '').trim();
    return s.slice(0, 12);
  };

  // Liga na "sala" ao vivo do claude.ai (todos que estão com a página aberta agora).
  // Cada partida usa uma sala própria com o nome do código.
  // Versão de casa: servidor local no PC (sem conta). O servidor diz o endereço da rede de casa.
  PDB.LOCAL = !!window.__PDB_LOCAL;
  if (PDB.LOCAL) {
    PDB.BASE_URL = location.origin + '/';
    try { var xr = new XMLHttpRequest(); xr.open('GET', '/ip', false); xr.send(); if (xr.status === 200 && /^http:\/\/[0-9.]+:\d+\/?$/.test(xr.responseText.trim())) PDB.BASE_URL = xr.responseText.trim().replace(/\/?$/, '/'); } catch (e) { }
    PDB.LOCAL_URLS = [];
    try { var xr2 = new XMLHttpRequest(); xr2.open('GET', '/ips', false); xr2.send(); var L = JSON.parse(xr2.responseText); if (Array.isArray(L)) PDB.LOCAL_URLS = L.filter(function (u) { return typeof u === 'string' && /^http:\/\/[0-9.]+:\d+\/$/.test(u); }).slice(0, 6); } catch (e) { }
  }
  // sala por WebSocket no servidor de casa, com as mesmas funções da sala do claude.ai que o jogo usa
  function localRoom(name) {
    var ws = null, myId = '', mine = {}, peersMap = {}, snap = Object.freeze([]), ok = false, conL = [], dirty = false, closed = false, sendT = null;
    function rebuild() {
      var arr = Object.keys(peersMap).map(function (id) { var q = peersMap[id]; return Object.freeze({ peer: id, by: null, isMe: id === myId, sameTab: id === myId, kind: 'viewer', guest: false, presence: q.p, updatedAt: q.t }); });
      if (myId && !peersMap[myId]) arr.push(Object.freeze({ peer: myId || 'eu', by: null, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: Object.freeze(Object.assign({}, mine)), updatedAt: Date.now() }));
      snap = Object.freeze(arr);
    }
    function setOk(v) { if (ok === v) return; ok = v; conL.forEach(function (f) { try { f(v); } catch (e) { } }); }
    function flush() { sendT = null; if (dirty && ws && ws.readyState === 1) { dirty = false; ws.send(JSON.stringify({ t: 'p', p: mine })); } }
    function open() {
      if (closed) return;
      ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws?room=' + encodeURIComponent(name));
      ws.onopen = function () { dirty = true; flush(); };
      ws.onmessage = function (ev) {
        var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.t === 'hello') { myId = m.id; peersMap = {}; (m.list || []).forEach(function (q) { peersMap[q.id] = { p: Object.freeze(q.p || {}), t: Date.now() }; }); peersMap[myId] = { p: Object.freeze(Object.assign({}, mine)), t: Date.now() }; rebuild(); setOk(true); }
        else if (m.t === 'up') { peersMap[m.id] = { p: Object.freeze(m.p || {}), t: Date.now() }; rebuild(); }
        else if (m.t === 'left') { delete peersMap[m.id]; rebuild(); }
      };
      ws.onclose = function () { setOk(false); setTimeout(open, 1000); };
      ws.onerror = function () { };
    }
    open();
    return {
      name: name,
      presence: function (patch) { Object.keys(patch || {}).forEach(function (k) { if (patch[k] === null) delete mine[k]; else mine[k] = patch[k]; }); if (myId) { peersMap[myId] = { p: Object.freeze(Object.assign({}, mine)), t: Date.now() }; rebuild(); } dirty = true; if (!sendT) sendT = setTimeout(flush, 33); return Promise.resolve(); },
      peers: function () { return snap; },
      onPeers: function () { return function () { }; },
      connected: function () { return ok; },
      onConnection: function (f) { conL.push(f); setTimeout(function () { f(ok); }, 0); return function () { conL = conL.filter(function (x) { return x !== f; }); }; },
      emit: function () { return Promise.resolve(); }, on: function () { return function () { }; },
      leave: function () { closed = true; try { ws.close(); } catch (e) { } return Promise.resolve(); }
    };
  }
  // versão de casa: salas abertas na mesma Wi-Fi (quem criou anuncia; quem abre o jogo vê a lista e entra com 2 toques)
  var salasRoom = null;
  function salas() { if (!PDB.LOCAL) return null; if (!salasRoom) salasRoom = localRoom('pdb-salas'); return salasRoom; }
  PDB.announceSala = function (info) { var r = salas(); if (r) r.presence({ s: info || null }); };
  PDB.watchSalas = function (cb) {
    if (!PDB.LOCAL) return function () { };
    var last = '', iv = setInterval(function () {
      var r = salas(); if (!r) return; var me = PDB.myId(), list = [];
      r.peers().forEach(function (q) { var s = q.presence && q.presence.s; if (s && typeof s.c === 'string' && /^[A-Z0-9]{4}$/.test(s.c) && !q.isMe && s.h !== me) list.push({ c: s.c, k: String(s.k || ''), tv: !!s.tv, n: String(s.n || '').slice(0, 14), np: +s.np || 0, st: String(s.st || '') }); });
      var key = JSON.stringify(list); if (key !== last) { last = key; cb(list); }
    }, 1000);
    return function () { clearInterval(iv); };
  };
  PDB.connectRoom = function (code, onState) {
    if (PDB.LOCAL) {
      return new Promise(function (resolve) {
        var r = localRoom('pdb-' + code.toLowerCase()), done = false;
        r.onConnection(function (v) { onState && onState(v ? 'on' : 'off'); if (v && !done) { done = true; resolve(r); } });
        setTimeout(function () { if (!done) { done = true; onState && onState('none'); resolve(null); } }, 6000);
      });
    }
    var tries = 0;
    return new Promise(function (resolve) {
      function attempt() {
        var c = window.claude;
        if (!c || typeof c.use !== 'function') {
          if (++tries < 20) return setTimeout(attempt, 250);
          onState && onState('none');
          return resolve(null);
        }
        Promise.resolve(c.use('room')).then(function (r) {
          if (!r) { onState && onState('none'); return resolve(null); }
          var done = function (room) {
            try {
              room.onConnection && room.onConnection(function (ok) { onState && onState(ok ? 'on' : 'off'); },
                function () { onState && onState('none'); });
            } catch (e) { }
            resolve(room);
          };
          if (typeof r.join === 'function') {
            r.join('pdb-' + code.toLowerCase()).then(done, function () { done(r); });
          } else done(r);
        }, function () { onState && onState('none'); resolve(null); });
      }
      attempt();
    });
  };
})();

/* Controles de toque (usados no celular-controle e no jogo em tablet/celular) */
(function () {
  'use strict';
  var P = window.PDB;
  P.Controls = function (root, opts) {
    opts = opts || {};
    var self = this;
    var st = this.st = { mx: 0, my: 0, yaw: 0, pit: 0, f: 0, s: 0, j: 0, r: 0, i: 0, ih: 0, w: 0, wb: 0, a: 0, n: 0, c: 0, pn: 0, sp: 0, mm: 0, gt: 0, dr: 0, pg: 0 };
    this.sens = P.num(P.store.get('pdb-sens'), 2, 20, 8);
    this.inv = P.store.get('pdb-inv') === '1';
    var onChange = opts.onChange || function () { };
    var top = opts.top || 0, own = !!opts.own; // own: jogando no próprio celular (não é controle da TV)
    root.classList.add('ctl'); root.classList.toggle('own', own); this.own = own;
    // poucos botões fixos: andar (arrastar à esquerda), mirar (arrastar à direita), FOGO, PULAR, AGACHAR, MIRAR.
    // O resto aparece só quando serve: botão de ação perto de objetos, arma no topo (toque troca), "+" com granada, golpe e recarregar.
    root.insertAdjacentHTML('beforeend',
      '<div class="stick idle"><div class="knob"></div></div><div class="cz cl"><span class="chint">arraste para andar</span></div>' +
      '<div class="cz cr"><span class="chint">arraste para mirar</span></div>' +
      '<div class="btns">' +
      '<button class="pb bf"><span>FOGO</span></button><button class="pb bj"><span>PULAR</span></button>' +
      '<button class="pb bc"><span>AGA&shy;CHAR</span></button><button class="pb bm"><span>MIRAR</span></button>' +
      '<button class="pb bf2 oo"><span>FOGO</span></button><button class="pb brl oo"><span>RECAR&shy;REGAR</span></button><button class="pb bgr oo"><span>GRA&shy;NADA</span><small></small></button>' +
      '</div><div class="cbot oo"></div>' +
      '<button class="pb bi" hidden><span>PEGAR</span></button><button class="pb bv" aria-label="Trocar câmera"><svg viewBox="0 0 24 24"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="12" cy="12" r="3.2" fill="#fff"/></svg><span>CÂMERA</span></button>' +
      '<div class="ctop"><button class="pb bx" aria-label="Mais ações">+</button><button class="pb bw"><small>arma</small><b>--</b></button>' +
      '<div class="tray" hidden><button class="pb bg">Granada</button><button class="pb bgt">Trocar granada</button><button class="pb bk">Golpe</button><button class="pb br">Recarregar</button><button class="pb bd">Soltar arma</button><button class="pb bp">Marcar</button></div></div>');
    var q = function (c) { return root.querySelector(c); };
    var stick = q('.stick'), knob = q('.knob'), tray = q('.tray'), hints = root.querySelectorAll('.chint');
    var btn = { fire2: q('.bf2'), reload2: q('.brl'), gren2: q('.bgr'), fire: q('.bf'), jump: q('.bj'), reload: q('.br'), grab: q('.bi'), swap: q('.bw'), aim: q('.bm'), gren: q('.bg'), crouch: q('.bc'), melee: q('.bk'), more: q('.bx'), gtype: q('.bgt'), drop: q('.bd'), ping: q('.bp'), view: q('.bv') };
    this.buttons = btn;
    var ICO = {
      bullet: '<svg viewBox="0 0 24 24"><path d="M12 2c2.2 2.2 3 4.6 3 7v7H9V9c0-2.4.8-4.8 3-7z" fill="#fff"/><rect x="8.2" y="17" width="7.6" height="2.2" rx=".6" fill="#fff"/><rect x="8.6" y="19.8" width="6.8" height="2.4" rx=".6" fill="#fff" opacity=".75"/></svg>',
      fire: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="none" stroke="#fff" stroke-width="2.4"/><path d="M12 1v6M12 17v6M1 12h6M17 12h6" stroke="#fff" stroke-width="2.4"/><circle cx="12" cy="12" r="2" fill="#fff"/></svg>',
      jump: '<svg viewBox="0 0 24 24"><path d="M12 3l8 9h-5v9H9v-9H4z" fill="#fff"/></svg>', crouch: '<svg viewBox="0 0 24 24"><path d="M12 21l8-9h-5V3H9v9H4z" fill="#fff"/></svg>',
      aim: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" fill="none" stroke="#fff" stroke-width="2.2"/><circle cx="12" cy="12" r="2.6" fill="#fff"/></svg>',
      reload: '<svg viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2.1-5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path d="M18.5 2.5v5h-5z" fill="#fff"/></svg>',
      gren: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="14.5" rx="6.5" ry="7" fill="#fff"/><rect x="9.5" y="4.5" width="5" height="4" fill="#fff"/><path d="M14.5 6h4" stroke="#fff" stroke-width="2"/></svg>'
    };
    if (own) {
      var lab = function (b, ic, t) { b.innerHTML = ICO[ic] + '<span>' + t + '</span>' + (b === btn.gren2 ? '<small></small>' : ''); };
      lab(btn.fire, 'bullet', 'FOGO'); lab(btn.fire2, 'bullet', 'FOGO'); lab(btn.jump, 'jump', 'PULAR'); lab(btn.crouch, 'crouch', 'AGACHAR');
      lab(btn.aim, 'aim', 'MIRA'); lab(btn.reload2, 'reload', 'RECAR.'); lab(btn.gren2, 'gren', 'GRAN.');
      hints[1].textContent = 'arraste aqui: só câmera';
    }
    q('.cl').style.top = top + 'px'; q('.cr').style.top = top + 'px'; q('.ctop').style.top = 'calc(' + (top + 8) + 'px + env(safe-area-inset-top))';
    var ptr = {}, R = 62, trayT = 0;
    if (P.store.get('pdb-hinted') === '1') for (var hi = 0; hi < hints.length; hi++) hints[hi].hidden = true;
    var roleEl = null;
    function role(el) {
      roleEl = null;
      while (el && el !== root) {
        for (var k in btn) if (el === btn[k]) { roleEl = el; return k === 'aim' ? 'aim2' : k === 'fire2' ? 'fire' : k === 'reload2' ? 'reload' : k === 'gren2' ? 'gren' : k; }
        if (el.dataset && el.dataset.sl !== undefined) return 'slot';
        if (el.dataset && el.dataset.ui) return 'ui';
        el = el.parentNode;
      }
      return '';
    }
    function showTray(on) { tray.hidden = !on; btn.more.classList.toggle('open', on); btn.more.textContent = on ? '×' : '+'; trayT = on ? Date.now() : 0; }
    function vib(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { } }
    this.vib = vib;
    this.applyLook = function () {
      var sz = P.store.get('pdb-bsize') || 'm', lefty = P.store.get('pdb-lefty') === '1';
      root.classList.remove('sz-s', 'sz-m', 'sz-l'); root.classList.add('sz-' + (/^[sml]$/.test(sz) ? sz : 'm'));
      root.classList.toggle('lefty', lefty); self.lefty = lefty;
      if (self.layout) self.layout();
    };
    this.applyLook();
    // posição e tamanho dos botões calculados pela área visível de verdade (iPhone, iPad, Android, deitado ou em pé)
    var probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(probe);
    function px(v) { return parseFloat(v) || 0; }
    var idle = { x: 0, y: 0 };
    function place(el, cx, cy, w, h, W, H) { el.style.right = Math.round(W - cx - w / 2) + 'px'; el.style.bottom = Math.round(H - cy - h / 2) + 'px'; el.style.width = Math.round(w) + 'px'; el.style.height = Math.round(h) + 'px'; el.style.left = 'auto'; el.style.top = 'auto'; }
    var EDITABLE = own ? ['fire', 'fire2', 'jump', 'crouch', 'aim', 'reload2', 'gren2', 'grab', 'top', 'stick', 'bot'] : ['fire', 'jump', 'crouch', 'aim', 'grab', 'top', 'stick', 'view'];
    function editable() { return EDITABLE.filter(function (n) { return !((n === 'fire' || n === 'aim' || n === 'fire2') && self.tapFire); }); }
    function layKey() { return (own ? 'pdb-lay2-' : 'pdb-lay-') + (root.clientWidth >= root.clientHeight ? 'l' : 'p'); }
    var TAPK = own ? 'pdb-tapfire-own' : 'pdb-tapfire';
    function getLay() { try { return JSON.parse(P.store.get(layKey()) || '{}') || {}; } catch (e) { return {}; } }
    self.tapFire = own ? P.store.get(TAPK) === '1' : P.store.get(TAPK) !== '0';
    this.setTapFire = function (on) { self.tapFire = !!on; P.store.set(TAPK, on ? '1' : '0'); self.layout(); };
    var last = {};
    this.layout = function () {
      var W = root.clientWidth, H = root.clientHeight; if (!W || !H) return;
      var cs = getComputedStyle(probe), iT = px(cs.paddingTop), iR = px(cs.paddingRight), iB = px(cs.paddingBottom), iL = px(cs.paddingLeft);
      var sz = P.store.get('pdb-bsize') || 'm', k = sz === 's' ? 0.84 : sz === 'l' ? 1.18 : 1;
      var avail = H - top, sr = Math.max(14, iR), sb = Math.max(12, iB), sl = Math.max(14, iL);
      var cl = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
      root.classList.toggle('tapfire', self.tapFire);
      var topY = top + Math.max(6, iT), topH = Math.max(44, btn.swap.offsetHeight || 48);
      var ctopB = topY + topH;
      var L = {};
      var u, g = cl(avail * 0.03, 6, 12);
      if (self.tapFire) {
        // metade direita atira; botões pequenos numa coluna na borda direita, ao alcance do polegar
        u = cl(avail * 0.15, 40, 62) * k;
        var x0 = W - sr - u / 2, yb = H - sb - u / 2, step = u + g;
        if (yb - 2 * step - u / 2 < ctopB + 6) { u = Math.max(34, (H - sb - ctopB - 6 - 2 * g) / 3); step = u + g; x0 = W - sr - u / 2; yb = H - sb - u / 2; }
        L.jump = { x: x0, y: yb, w: u, h: u }; L.crouch = { x: x0, y: yb - step, w: u, h: u }; L.aim = { x: x0, y: yb - 2 * step, w: u, h: u };
        L.fire = { x: x0 - step, y: yb - step * 0.5, w: u, h: u };
        L.grab = { x: x0 - step - u * 0.6 - g, y: yb, w: u * 2.1, h: u * 0.82 };
      } else if (own) {
        // no próprio celular: FOGO grande no polegar direito; PULAR/AGACHAR na coluna da borda;
        // MIRA, RECARREGAR e GRANADA em volta do FOGO (polegar alcança sem esticar)
        var tr2 = 0, sc2 = 1, fq, R2, jx2, jy2, cy2, fx2, fy2, ang = function (a) { return { x: fx2 + Math.cos(a * Math.PI / 180) * R2, y: fy2 - Math.sin(a * Math.PI / 180) * R2 }; }, A1, A2, A3;
        do {
          fq = cl(avail * 0.21, 54, 88) * k * sc2; u = cl(avail * 0.105, 32, 44) * k * sc2; /* menores, como nos jogos de tiro de celular: a tela fica livre */
          jx2 = W - sr - u / 2; cy2 = H - sb - u / 2; jy2 = cy2 - u - g;
          fx2 = jx2 - u / 2 - g * 1.2 - fq / 2; fy2 = H - sb - fq / 2 - u * 0.1;
          R2 = fq / 2 + g + u / 2; A1 = ang(165); A2 = ang(120); A3 = ang(70);
          sc2 *= 0.9;
        } while (Math.min(A2.y, A3.y) - u / 2 < ctopB + 6 && ++tr2 < 5);
        L.fire = { x: fx2, y: fy2, w: fq, h: fq }; L.jump = { x: jx2, y: jy2, w: u, h: u }; L.crouch = { x: jx2, y: cy2, w: u, h: u };
        L.aim = { x: A1.x, y: A1.y, w: u, h: u }; L.reload2 = { x: A2.x, y: A2.y, w: u * 0.92, h: u * 0.92 }; L.gren2 = { x: A3.x, y: A3.y, w: u * 0.92, h: u * 0.92 };
        var gyy = Math.min(A1.y, A2.y) - u / 2 - g - u * 0.41;
        if (root.classList.contains('air')) { var ju = u * 1.25; L.jump = { x: W - sr - ju / 2, y: H - sb - ju / 2, w: ju, h: ju }; }
        L.grab = gyy - u * 0.41 > ctopB + 6 ? { x: A1.x + u * 0.2, y: gyy, w: u * 2.1, h: u * 0.82 } : { x: A1.x - u / 2 - g - u * 1.05, y: A1.y, w: u * 2.1, h: u * 0.82 };
      } else {
        var f, c, fx, fy, jx, jy, cx, cy, ax, ay, tries = 0, scale = 1;
        do {
          f = cl(avail * 0.30, 56, 124) * k * scale; u = cl(avail * 0.17, 38, 72) * k * scale; c = u * 0.86;
          fx = W - sr - f / 2; fy = H - sb - f / 2;
          jx = fx - (f / 2 + g + u / 2); jy = fy + f * 0.1;
          cx = jx - (u / 2 + g + c / 2); cy = jy + (u - c) / 2;
          ax = fx - f * 0.4; ay = fy - (f / 2 + g + u / 2);
          scale *= 0.9;
        } while (ay - u / 2 < ctopB + 6 && ++tries < 5);
        if (ay - u / 2 < ctopB + 6) { ax = cx - (c / 2 + g + u / 2); ay = jy; }
        L.fire = { x: fx, y: fy, w: f, h: f }; L.jump = { x: jx, y: jy, w: u, h: u }; L.crouch = { x: cx, y: cy, w: c, h: c }; L.aim = { x: ax, y: ay, w: u, h: u };
        var rowTop = Math.min(jy - u / 2, cy - c / 2, ay - u / 2);
        L.grab = { x: jx + u / 2 - u, y: rowTop - g - u * 0.41, w: u * 2.1, h: u * 0.82 };
      }
      var tw = (btn.swap.offsetWidth || 150) + (btn.more.offsetWidth || 48) + 8;
      L.top = { x: W - sr - tw / 2, y: topY + topH / 2, w: tw, h: topH };
      var st0 = (own ? cl(avail * 0.3, 84, 124) : cl(avail * 0.36, 92, 150)) * k;
      L.stick = { x: sl + st0 / 2 + 8, y: H - sb - st0 / 2 - 4, w: st0, h: st0 };
      if (!own) { var vu = cl(u * 1.1, 50, 78); L.view = { x: sl + vu / 2 + 4, y: ctopB + 10 + vu * 0.42, w: vu, h: vu * 0.84 }; } /* CÂMERA: canto de cima, à esquerda */
      if (own) {
        // FOGO da esquerda: em cima e à direita do joystick (longe do contador de abates)
        var f2 = u * 1.05; L.fire2 = { x: L.stick.x + st0 * 0.5 + f2 * 0.1, y: L.stick.y - st0 * 0.5 - f2 * 0.15, w: f2, h: f2 };
        // armas: barra embaixo, no meio, entre o joystick e os botões da direita
        var lb = L.stick.x + st0 / 2 + g, rb = Math.min(L.fire.x - L.fire.w / 2, L.aim.x - L.aim.w / 2) - g, bh = cl(avail * 0.085, 30, 40) * k;
        L.bot = { x: (lb + rb) / 2, y: H - sb - bh / 2, w: Math.max(150, rb - lb), h: bh };
      }
      if (self.lefty) for (var n in L) L[n].x = W - L[n].x;
      // posições e tamanhos que o jogador escolheu em "Editar botões"
      var ov = getLay();
      for (var n2 in ov) if (L[n2] && ov[n2]) {
        var o = ov[n2], sc = P.num(o.s, 0.5, 2.2, 1);
        if (n2 !== 'top') { L[n2].w *= sc; L[n2].h *= sc; }
        if (typeof o.x === 'number') L[n2].x = o.x * W; if (typeof o.y === 'number') L[n2].y = o.y * H;
      }
      for (var n3 in L) { var b = L[n3]; b.x = cl(b.x, b.w / 2 + 2, W - b.w / 2 - 2); b.y = cl(b.y, Math.max(b.h / 2 + 2, n3 === 'top' ? 0 : top + b.h / 2), H - b.h / 2 - 2); }
      last = L;
      ['fire', 'jump', 'crouch', 'aim', 'fire2', 'reload2', 'gren2'].forEach(function (nm) { var b = L[nm]; if (!b) return; place(btn[nm], b.x, b.y, b.w, b.h, W, H); btn[nm].style.fontSize = cl(b.w * (own ? 0.2 : 0.21), 8, 18) + 'px'; });
      if (own && L.bot) {
        var cb = q('.cbot'), bb = L.bot, sw = cl((bb.w - 3 * 6 - 14) / 4, 40, 64);
        cb.style.left = Math.round(bb.x - bb.w / 2) + 'px'; cb.style.width = Math.round(bb.w) + 'px'; cb.style.bottom = Math.round(H - bb.y - bb.h / 2) + 'px'; cb.style.height = Math.round(bb.h) + 'px';
        cb.style.setProperty('--sw', Math.round(sw) + 'px'); cb.style.setProperty('--sh', Math.round(bb.h) + 'px');
      }
      btn.fire.style.fontSize = cl(L.fire.w * (own ? 0.15 : 0.2), 9, 24) + 'px'; btn.crouch.style.fontSize = cl(L.crouch.w * (own ? 0.15 : 0.18), 8, 15) + 'px';
      if (L.view) { place(btn.view, L.view.x, L.view.y, L.view.w, L.view.h, W, H); btn.view.style.fontSize = cl(L.view.h * 0.2, 9, 13) + 'px'; }
      var gb = L.grab; place(btn.grab, gb.x, gb.y, gb.w, gb.h, W, H); btn.grab.style.width = 'auto'; btn.grab.style.minWidth = Math.round(gb.w) + 'px'; btn.grab.style.fontSize = cl(gb.h * 0.3, 11, 17) + 'px';
      var ct = q('.ctop'), tb = L.top; ct.style.top = Math.round(tb.y - tb.h / 2) + 'px'; ct.style.right = Math.round(W - tb.x - tb.w / 2) + 'px'; ct.style.left = 'auto';
      var sk = L.stick; st0 = sk.w;
      stick.style.width = stick.style.height = Math.round(st0) + 'px'; stick.style.margin = Math.round(-st0 / 2) + 'px 0 0 ' + Math.round(-st0 / 2) + 'px';
      var kf = own ? 0.34 : 0.44; knob.style.width = knob.style.height = Math.round(st0 * kf) + 'px'; knob.style.margin = Math.round(-st0 * kf / 2) + 'px 0 0 ' + Math.round(-st0 * kf / 2) + 'px';
      R = st0 * 0.42; idle.x = sk.x; idle.y = sk.y;
      if (stick.classList.contains('idle')) { stick.style.left = idle.x + 'px'; stick.style.top = idle.y + 'px'; }
      tray.style.maxHeight = Math.max(120, H - ctopB - 10) + 'px';
      if (editBar) markSel();
    };
    // ---- Editar botões: arrastar para mudar de lugar, − e + para o tamanho ----
    var editBar = null, sel = '', drag = null;
    function elOf(nm) { return nm === 'top' ? q('.ctop') : nm === 'stick' ? stick : nm === 'bot' ? q('.cbot') : btn[nm]; }
    function markSel() { EDITABLE.forEach(function (nm) { var e = elOf(nm); if (e) e.classList.toggle('esel', nm === sel); }); if (editBar) editBar.querySelector('.ename').textContent = sel ? ({ fire: 'FOGO', fire2: 'FOGO da esquerda', reload2: 'RECARREGAR', gren2: 'GRANADA', bot: 'armas', jump: 'PULAR', crouch: 'AGACHAR', aim: 'MIRAR', grab: 'botão verde', top: 'arma e +', stick: 'joystick' })[sel] : 'toque num botão'; }
    function saveOv(nm, patch) { var o = getLay(); o[nm] = o[nm] || {}; for (var kk in patch) o[nm][kk] = patch[kk]; P.store.set(layKey(), JSON.stringify(o)); self.layout(); }
    this.edit = function (on) {
      self.editing = !!on; root.classList.toggle('editing', self.editing);
      if (on && !editBar) {
        editBar = document.createElement('div'); editBar.className = 'editbar'; editBar.setAttribute('data-ui', '1');
        editBar.innerHTML = '<p>Arraste os botões para onde quiser. Toque num botão e use − e + para o tamanho.</p><div><b class="ename"></b><button class="qbtn eminus">−</button><button class="qbtn eplus">+</button><button class="qbtn ereset">Restaurar padrão</button><button class="big edone">Pronto</button></div>';
        root.appendChild(editBar);
        editBar.querySelector('.eminus').onclick = function () { if (sel && sel !== 'top') { var o = getLay()[sel] || {}; saveOv(sel, { s: Math.max(0.5, (o.s || 1) - 0.12) }); } };
        editBar.querySelector('.eplus').onclick = function () { if (sel && sel !== 'top') { var o = getLay()[sel] || {}; saveOv(sel, { s: Math.min(2.2, (o.s || 1) + 0.12) }); } };
        editBar.querySelector('.ereset').onclick = function () { P.store.set(layKey(), ''); sel = ''; self.layout(); };
        editBar.querySelector('.edone').onclick = function () { self.edit(false); };
      }
      if (editBar) editBar.hidden = !on;
      btn.grab.hidden = on ? false : !lastAct; if (on && !lastAct) btn.grab.firstChild.textContent = 'AÇÃO';
      if (!on) { sel = ''; if (!lastAct) btn.grab.firstChild.textContent = ''; }
      markSel(); self.layout();
      if (opts.onEdit) opts.onEdit(self.editing);
    };
    function editDown(e) {
      var t = e.target, nm = '';
      editable().forEach(function (n) { var el = elOf(n); if (el && (el === t || el.contains(t))) nm = n; });
      if (!nm) { var r0 = root.getBoundingClientRect(), d0 = Math.hypot(e.clientX - r0.left - idle.x, e.clientY - r0.top - idle.y); if (d0 < R * 1.3) nm = 'stick'; }
      if (!nm) return;
      e.preventDefault(); sel = nm; markSel();
      var r = root.getBoundingClientRect(), b = last[nm];
      drag = { id: e.pointerId, nm: nm, dx: b.x - (e.clientX - r.left), dy: b.y - (e.clientY - r.top) };
      try { root.setPointerCapture(e.pointerId); } catch (x) { }
    }
    root.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      e.preventDefault(); e.stopImmediatePropagation();
      var r = root.getBoundingClientRect(), W = root.clientWidth, H = root.clientHeight;
      saveOv(drag.nm, { x: (e.clientX - r.left + drag.dx) / W, y: (e.clientY - r.top + drag.dy) / H });
    }, { passive: false, capture: true });
    root.addEventListener('pointerup', function (e) { if (drag && e.pointerId === drag.id) { drag = null; e.stopImmediatePropagation(); } }, true);
    this.layout();
    ['resize', 'orientationchange'].forEach(function (ev) { window.addEventListener(ev, function () { setTimeout(self.layout, 60); }); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { setTimeout(self.layout, 60); });
    // dois dedos no lado direito deslizando juntos: para cima troca para a próxima arma, para baixo volta
    var tapT = 0;
    function twoCheck(id) {
      var ids = Object.keys(ptr).filter(function (k) { return ptr[k].role === 'rfire'; });
      if (false && ids.length === 2 && Date.now() - Math.min(ptr[ids[0]].t0, ptr[ids[1]].t0) < 350) ids.forEach(function (k) { var q = ptr[k]; q.two = true; q.ty = 0; q.done = false; clearTimeout(q.tm); clearTimeout(q.tg); });
    }
    function swipe() {
      var ids = Object.keys(ptr).filter(function (k) { return ptr[k].two; }); if (ids.length < 2 || ptr[ids[0]].done) return;
      var a = ptr[ids[0]].ty, b = ptr[ids[1]].ty;
      if (a < -45 && b < -45) { st.w++; vib(20); ids.forEach(function (k) { ptr[k].done = true; }); onChange(st); }
      else if (a > 45 && b > 45) { st.wb++; vib(20); ids.forEach(function (k) { ptr[k].done = true; }); onChange(st); }
    }
    root.addEventListener('pointerdown', function (e) {
      if (opts.onTouch) opts.onTouch();
      if (self.editing) { if (!(editBar && editBar.contains(e.target))) editDown(e); return; }
      var r = role(e.target);
      if (r === 'ui' || self.disabled) return;
      e.preventDefault();
      try { root.setPointerCapture(e.pointerId); } catch (x) { }
      var rect = root.getBoundingClientRect(), fx = (e.clientX - rect.left) / rect.width;
      var half = r || ((self.lefty ? fx > 0.5 : fx < 0.5) ? 'move' : 'aim');
      if (half === 'aim' && self.tapFire && !root.classList.contains('air') && !root.classList.contains('drive')) half = 'rfire'; // metade direita: toque atira, segurar rajada, arrastar gira a câmera
      var p = { role: half, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, el: roleEl };
      if (half === 'slot') { var se = e.target; while (se && se !== root && (!se.dataset || se.dataset.sl === undefined)) se = se.parentNode; p.slot = se && se.dataset ? se.dataset.sl : -1; }
      ptr[e.pointerId] = p;
      if (p.role === 'move' || p.role === 'aim') { if (hints[0] && !hints[0].hidden) { for (var h = 0; h < hints.length; h++) hints[h].hidden = true; P.store.set('pdb-hinted', '1'); } }
      if (p.role !== 'more' && !tray.hidden && !(p.role === 'gren' || p.role === 'melee' || p.role === 'reload') && (p.role === 'move' || p.role === 'aim')) { }
      if (p.role === 'move') { stick.classList.remove('idle'); stick.style.left = (p.cx - rect.left) + 'px'; stick.style.top = (p.cy - rect.top) + 'px'; knob.style.transform = ''; }
      else if (p.role === 'fire') { st.f = 1; st.s++; (p.el || btn.fire).classList.add('on'); if (opts.vibrate !== false) vib(12); }
      else if (p.role === 'rfire') {
        p.t0 = Date.now(); p.dist = 0; p.firing = false; p.look = false; p.gren = false; p.sx = e.clientX; p.sy = e.clientY; p.yaw0 = st.yaw; p.pit0 = st.pit;
        // segurar o dedo: rajada (atira seguido enquanto segura; arrastar continua mirando). Granada só pelo botão dela.
        p.tm = setTimeout(function () { if (ptr[e.pointerId] === p && !p.look && !p.two) { p.firing = true; st.f = 1; vib(10); onChange(st); } }, 230);
        twoCheck(e.pointerId);
      }
      else if (p.role === 'jump') { st.j++; btn.jump.classList.add('on'); }
      else if (p.role === 'reload') { st.r++; (p.el || btn.reload).classList.add('on'); vib(10); showTray(false); }
      else if (p.role === 'grab') { st.i++; st.ih = 1; btn.grab.classList.add('on'); vib(10); }
      else if (p.role === 'swap') { btn.swap.classList.add('on'); p.tl = setTimeout(function () { if (ptr[e.pointerId] === p) { p.long = true; showTray(tray.hidden); vib(20); } }, 600); }
      else if (p.role === 'aim2') { st.a = st.a ? 0 : 1; btn.aim.classList.toggle('on', !!st.a); }
      else if (p.role === 'gren') { st.n++; (p.el || btn.gren).classList.add('on'); vib(20); showTray(false); }
      else if (p.role === 'crouch') { st.c++; btn.crouch.classList.add('on'); p.tl = setTimeout(function () { if (ptr[e.pointerId] === p) { st.pn++; vib(25); } }, 450); } // segurar AGACHAR: deita
      else if (p.role === 'melee') { st.mm++; btn.melee.classList.add('on'); vib(15); showTray(false); }
      else if (p.role === 'gtype') { st.gt++; btn.gtype.classList.add('on'); vib(8); }
      else if (p.role === 'drop') { st.dr++; btn.drop.classList.add('on'); vib(12); showTray(false); }
      else if (p.role === 'ping') { st.pg++; btn.ping.classList.add('on'); vib(10); showTray(false); }
      else if (p.role === 'more') { showTray(tray.hidden); }
      else if (p.role === 'view') { st.vw = (st.vw || 0) + 1; btn.view.classList.add('on'); vib(12); } /* 1ª e 3ª pessoa, a pé e dirigindo */
      else if (p.role === 'slot' && +p.slot === 3 && !own) { p.tl = setTimeout(function () { if (ptr[e.pointerId] === p) { p.long = true; st.gt = (st.gt || 0) + 1; vib(20); onChange(st); } }, 500); } /* granada: toque joga, segurar troca o tipo */
      onChange(st);
    }, { passive: false });
    root.addEventListener('pointermove', function (e) {
      var p = ptr[e.pointerId]; if (!p) return;
      e.preventDefault();
      var dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (p.role === 'move') {
        var ox = e.clientX - p.cx, oy = e.clientY - p.cy, l = Math.hypot(ox, oy);
        if (l > R) { ox *= R / l; oy *= R / l; }
        knob.style.transform = 'translate(' + ox + 'px,' + oy + 'px)';
        st.mx = Math.round(ox / R * 100) / 100; st.my = Math.round(-oy / R * 100) / 100;
        st.sp = Math.hypot(ox, oy) > R * 0.93 && -oy > R * 0.5 ? 1 : 0;
      } else if (p.role === 'aim' || p.role === 'fire' || p.role === 'rfire') {
        if (p.role === 'rfire') {
          p.dist += Math.abs(dx) + Math.abs(dy); if (!p.firing && !st.ga && p.dist > 14) { p.look = true; clearTimeout(p.tm); clearTimeout(p.tg); }
          if (p.two) { p.ty = (p.ty || 0) + dy; swipe(); return; } // dois dedos: troca de arma, não mexe a câmera
          // puxada rápida e curta para cima = pulo (a câmera volta para onde estava; arrastar devagar continua girando)
          if (false && !p.jumped && !st.ga && Date.now() - p.t0 < 260) { // puxada para cima não pula mais (confundia com olhar para cima): há o botão PULAR
            var fy = e.clientY - p.sy, fxd = Math.abs(e.clientX - p.sx);
            if (fy < -42 && fxd < -fy * 0.6) { p.jumped = true; p.look = true; clearTimeout(p.tm); clearTimeout(p.tg); st.j++; st.yaw = p.yaw0; st.pit = p.pit0; vib(18); onChange(st); return; }
          }
          if (p.jumped && Date.now() - p.t0 < 400) return;
          if (st.ga && !p.gren) {
            // preparando a granada: deslizar o mesmo dedo para cima joga mais longe, para baixo mais perto (a câmera fica parada); soltar o dedo joga
            var g0 = st.gp; st.gp = Math.round(Math.max(0, Math.min(1, (st.gp === undefined ? 0.5 : st.gp) - dy * 0.006)) * 100) / 100;
            if (Math.floor(g0 * 5) !== Math.floor(st.gp * 5)) vib(6);
            st.yaw = Math.round((st.yaw + dx * self.sens * 0.0006) * 10000) / 10000; // para os lados: gira para escolher onde jogar
            clearTimeout(p.tg); p.tg = setTimeout(function () { if (ptr[e.pointerId] === p && !p.two) { p.gren = true; st.n++; st.ga = 0; vib([30, 40, 60]); onChange(st); } }, 2500);
            onChange(st); return;
          }
        }
        var k = self.sens * 0.0007 * (st.a ? 0.45 : 1); // na mira gira mais devagar
        st.yaw = Math.round((st.yaw + dx * k) * 10000) / 10000;
        st.pit = Math.round((st.pit + (self.inv ? dy : -dy) * k) * 10000) / 10000;
      } else return;
      onChange(st);
    }, { passive: false });
    function up(e) {
      var p = ptr[e.pointerId]; if (!p) return;
      delete ptr[e.pointerId];
      if (p.role === 'move') { stick.classList.add('idle'); stick.style.left = idle.x + 'px'; stick.style.top = idle.y + 'px'; knob.style.transform = ''; st.mx = 0; st.my = 0; st.sp = 0; }
      else if (p.role === 'rfire') {
        clearTimeout(p.tm); clearTimeout(p.tg);
        if (st.ga && !p.gren && !p.two) { p.gren = true; st.n++; vib([30, 40, 60]); } // com a linha da granada na tela, soltar o dedo joga
        st.ga = 0;
        if (!p.firing && !p.look && !p.gren && !p.two && Date.now() - p.t0 < 350) {
          // toque rápido: o tiro sai na hora; um segundo toque logo em seguida entra ou sai da mira
          if (tapT) { clearTimeout(tapT); tapT = 0; st.a = st.a ? 0 : 1; btn.aim.classList.toggle('on', !!st.a); vib(st.a ? [20, 30, 20] : 25); }
          else { st.s++; vib(10); tapT = setTimeout(function () { tapT = 0; }, 230); }
        }
        var any = false; for (var k2 in ptr) if (ptr[k2].role === 'fire' || (ptr[k2].role === 'rfire' && ptr[k2].firing)) any = true;
        if (!any) st.f = 0;
      }
      else if (p.role === 'fire') { if (p.el) p.el.classList.remove('on'); var still = false; for (var k in ptr) if (ptr[k].role === 'fire') still = true; if (!still) { st.f = 0; btn.fire.classList.remove('on'); btn.fire2.classList.remove('on'); } }
      else if (p.role === 'grab') { st.ih = 0; btn.grab.classList.remove('on'); }
      else if (p.role === 'swap') { clearTimeout(p.tl); btn.swap.classList.remove('on'); if (!p.long) { showTray(tray.hidden); vib(8); } }
      else if (p.role === 'view') { btn.view.classList.remove('on'); }
      else if (p.role === 'slot') { var sl0 = +p.slot; clearTimeout(p.tl); if (sl0 === 3 && !own) { if (!p.long) { st.n++; vib(20); } } else if (sl0 === 3) { st.gt = (st.gt || 0) + 1; vib(10); } else if (slots[sl0] !== '') { st.sl = sl0; st.sls = (st.sls || 0) + 1; vib(10); } }
      else if (p.role === 'aim2' || p.role === 'more') { }
      else if (p.el) p.el.classList.remove('on');
      else if (btn[p.role]) btn[p.role].classList.remove('on');
      onChange(st);
    }
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', up);
    // iPhone: segurar um dedo parado faz o sistema abrir lupa/menu e cancelar TODOS os toques (o boneco parava de andar).
    // Bloquear o gesto do sistema no toque em si mantém cada dedo independente.
    ['touchstart', 'touchmove'].forEach(function (ev) {
      root.addEventListener(ev, function (e) { if (self.editing) return; if (ev === 'touchstart' && role(e.target) === 'ui') return; if (e.cancelable) e.preventDefault(); }, { passive: false });
    });
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    this.setSens = function (v) { self.sens = P.num(v, 2, 20, 8); P.store.set('pdb-sens', String(self.sens)); };
    this.setInv = function (v) { self.inv = !!v; P.store.set('pdb-inv', v ? '1' : '0'); };
    this.release = function () { for (var k in ptr) delete ptr[k]; st.mx = st.my = 0; st.f = 0; st.ih = 0; st.a = 0; st.sp = 0; stick.classList.add('idle'); stick.style.left = idle.x + 'px'; stick.style.top = idle.y + 'px'; knob.style.transform = ''; showTray(false); for (var b in btn) btn[b].classList.remove('on'); onChange(st); };
    var lastMode = null, lastAct = null, lastW = null, lastG = null;
    this.mode = function (m) {
      if (m === lastMode) return; lastMode = m;
      ['air', 'drive', 'ride', 'heli'].forEach(function (c) { root.classList.toggle(c, m === c); });
      var hl = m === 'heli', sj = btn.jump.querySelector('span'), sc = btn.crouch.querySelector('span');
      if (sj) sj.innerHTML = hl ? '<b style="display:block;font-size:1.5em;line-height:1">▲</b>SUBIR' : 'PULAR'; if (sc) sc.innerHTML = hl ? '<b style="display:block;font-size:1.5em;line-height:1">▼</b>DES&shy;CER' : own ? 'AGACHAR' : 'AGA&shy;CHAR';
      if (own) self.layout(); // avião: PULAR vai para o canto
      if (m === 'air' || m === 'drive' || m === 'heli') { if (st.a) { st.a = 0; btn.aim.classList.remove('on'); } showTray(false); }
    };
    // botão de ação: só aparece perto de algo (baú, item, veículo, colega caído)
    this.setAction = function (label) {
      label = label ? String(label).slice(0, 34) : '';
      if (label === lastAct) return; lastAct = label;
      btn.grab.hidden = !label; btn.grab.firstChild.textContent = label;
      if (!label) { st.ih = 0; btn.grab.classList.remove('on'); }
    };
    // arma no topo: mostra nome e munição; tocar troca de arma
    this.setWeapon = function (name, ammo, low) {
      var key = name + '|' + ammo + '|' + low; if (key === lastW) return; lastW = key;
      btn.swap.firstChild.textContent = name || 'arma'; btn.swap.lastChild.textContent = ammo || '';
      btn.swap.classList.toggle('low', !!low);
    };
    var wsl = document.createElement('div'); wsl.className = 'wsl'; if (own) q('.cbot').appendChild(wsl); else q('.ctop').insertBefore(wsl, btn.swap);
    var slots = ['', '', 'faca'], slotCur = -1, slotKey = '';
    function wsvg(k) { var sh = PDB.WICON[k] || PDB.WICON.faca, sc = k === 'gren' || k === 'smoke' ? 2.4 : 1; return '<svg viewBox="-50 -20 100 40"><g transform="scale(' + sc + ')">' + sh.map(function (pl) { var d = 'M' + pl[0] + ' ' + pl[1]; for (var i = 2; i < pl.length; i += 2) d += 'L' + pl[i] + ' ' + pl[i + 1]; return '<path d="' + d + 'Z"/>'; }).join('') + '</g></svg>'; }
    // armas: tocar no ícone da arma que você quer (a da mão fica amarela)
    this.setSlots = function (ws) {
      if (!Array.isArray(ws)) return; var key = JSON.stringify(ws); if (key === slotKey) return; slotKey = key;
      slots = [String(ws[0] || ''), String(ws[1] || ''), String(ws[2] || 'faca')]; slotCur = +ws[3];
      wsl.textContent = '';
      var gb = document.createElement('button'); gb.className = 'pb wsb wgr'; gb.dataset.sl = 3; gb.innerHTML = wsvg(ws[4] === 'smoke' ? 'smoke' : 'gren') + '<i>' + (ws[4] === 'smoke' ? 'fumaça' : 'explosiva') + ' ×' + (ws[5] | 0) + '</i>';
      var nm = Array.isArray(ws[6]) ? ws[6] : [], am = Array.isArray(ws[7]) ? ws[7] : [], esc = function (t) { return String(t || '').replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).slice(0, 18); };
      for (var i = 0; i < 3; i++) { if (own && !slots[i]) continue; /* vaga vazia não ocupa espaço */ var b = document.createElement('button'); b.className = 'pb wsb' + (i === slotCur ? ' on' : '') + (slots[i] ? '' : ' empty'); b.dataset.sl = i; b.innerHTML = slots[i] ? wsvg(slots[i]) + (own ? '<b>' + esc(nm[i]) + '</b><em>' + esc(am[i]) + '</em>' : '') : '<span>vazio</span>'; wsl.appendChild(b); }
      if (ws[8] === undefined || +ws[8] > 0) wsl.appendChild(gb); /* sem granada nenhuma: o ícone some */
    };
    if (!document.getElementById('wslCss')) { var cs1 = document.createElement('style'); cs1.id = 'wslCss'; cs1.textContent = '.wsl{display:flex;gap:6px;pointer-events:auto}.wsl .wsb{position:relative;width:64px;height:40px;border-radius:10px;background:#1b1f14b3;border:2px solid #ffffff55}.wsl .wsb svg{width:56px;height:24px;fill:#9a9a90}.wsl .wsb.on{border-color:#ffcf4a;background:#3a2f12d0}.wsl .wsb.on svg{fill:#ffcf4a}.wsl .wsb.empty{opacity:.45}.wsl .wsb span{font-size:11px;font-family:"Barlow Condensed","Arial Narrow",sans-serif}.wsl .wgr{width:76px;flex-direction:column;border-color:#ff8a6a}.wsl .wgr svg{width:30px;height:18px;fill:#ffcf4a}.wsl .wgr i{font-style:normal;font-size:10px;font-family:"Barlow Condensed","Arial Narrow",sans-serif;color:#ffd9a0}.bw small:after{content:""!important}.ctl.tapfire:not(.air):not(.drive):not(.ride):not(.editing) .pb.bj{display:flex}.ctl.air .wsl,.ctl.drive .wsl{display:none}'; document.head.appendChild(cs1); }
    this.setGren = function (n, s, smoke) {
      n = n | 0; s = s | 0; var key = n + '|' + s + '|' + (smoke ? 1 : 0); if (key === lastG) return; lastG = key;
      var cur = smoke ? s : n; root.classList.toggle('nogren', !n && !s); /* sem granada nenhuma: somem o botão e o ícone */
      btn.gren.textContent = (smoke ? 'Fumaça' : 'Explosão') + ' ×' + cur; btn.gren.classList.toggle('off', !n && !s);
      btn.gtype.textContent = 'Trocar p/ ' + (smoke ? 'explosão ×' + n : 'fumaça ×' + s);
      var g2 = btn.gren2.querySelector('small'); if (g2) g2.textContent = '×' + cur; btn.gren2.classList.toggle('off', !cur);
    };
    this.tick = function () { if (trayT && Date.now() - trayT > 5000) showTray(false); };
  };
  // tela cheia; onFail é chamado se o navegador ou a página não deixarem
  P.fitApp = function () {
    var h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    document.documentElement.style.setProperty('--app-h', Math.round(h) + 'px');
  };
  P.fitApp();
  ['resize', 'orientationchange'].forEach(function (ev) { window.addEventListener(ev, function () { P.fitApp(); setTimeout(P.fitApp, 300); }); });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', P.fitApp);
  P.isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  P.isFull = function () { return !!(document.fullscreenElement || document.webkitFullscreenElement); };
  P.fullscreen = function (onFail) {
    var fail = typeof onFail === 'function' ? onFail : function () { };
    try {
      var d = document.documentElement, r = d.requestFullscreen || d.webkitRequestFullscreen;
      var allowed = document.fullscreenEnabled !== false && document.webkitFullscreenEnabled !== false;
      if (!r || !allowed) { fail(); return; }
      if (!P.isFull()) { var q = r.call(d); if (q && q.catch) q.catch(function () { fail(); }); }
      if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(function () { });
    } catch (e) { fail(); }
  };
  P.toggleFullscreen = function (onFail) {
    if (P.isFull()) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) { } }
    else P.fullscreen(onFail);
  };
  P.isTouch = function () { return (window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && navigator.maxTouchPoints > 0); };

  // patentes pelo nível (1 a 30) e o distintivo desenhado com brilho de metal
  PDB.RANKS = [['Soldado', 1], ['Cabo', 3], ['Sargento 3', 6], ['Sargento 2', 9], ['Sargento 1', 12], ['Tenente', 15], ['Capitão', 19], ['Major', 23], ['Coronel', 27]];
  PDB.rankIdx = function (lv) { var r = 0; for (var i = 0; i < PDB.RANKS.length; i++) if ((lv || 1) >= PDB.RANKS[i][1]) r = i; return r; };
  PDB.rankName = function (lv) { return PDB.RANKS[PDB.rankIdx(lv)][0]; };
  PDB.drawRank = function (g, idx, cx, cy, r) {
    var off = idx >= 5, gold = off ? ['#fff2b0', '#e2b33c', '#8a6414'] : ['#ffe0a0', '#d08a3a', '#6e3f14'];
    g.save(); g.translate(cx, cy);
    function hex(k) { g.beginPath(); for (var i = 0; i < 6; i++) { var a = Math.PI / 6 + i * Math.PI / 3; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * k, Math.sin(a) * r * k); } g.closePath(); }
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = r * 0.3; g.shadowOffsetY = r * 0.12;
    var gm = g.createLinearGradient(0, -r, 0, r); gm.addColorStop(0, gold[0]); gm.addColorStop(0.5, gold[1]); gm.addColorStop(1, gold[2]); hex(1); g.fillStyle = gm; g.fill();
    g.shadowColor = 'transparent';
    var gi = g.createLinearGradient(0, -r, 0, r); gi.addColorStop(0, off ? '#3b3a2c' : '#3d4a2c'); gi.addColorStop(1, off ? '#16150f' : '#172012'); hex(0.8); g.fillStyle = gi; g.fill();
    var gs = g.createLinearGradient(0, -r * 0.6, 0, r * 0.6); gs.addColorStop(0, gold[0]); gs.addColorStop(1, gold[1]);
    g.fillStyle = gs; g.strokeStyle = gold[2]; g.lineWidth = Math.max(1, r * 0.05); g.lineJoin = 'round';
    function chev(y) { var w = r * 0.5, h = r * 0.2, t = r * 0.13; g.beginPath(); g.moveTo(-w, y + h); g.lineTo(0, y); g.lineTo(w, y + h); g.lineTo(w, y + h + t); g.lineTo(0, y + t); g.lineTo(-w, y + h + t); g.closePath(); g.fill(); g.stroke(); }
    function star(x, y, s) { g.beginPath(); for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? s * 0.45 : s; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill(); g.stroke(); }
    function barr(y) { g.fillRect(-r * 0.42, y, r * 0.84, r * 0.13); g.strokeRect(-r * 0.42, y, r * 0.84, r * 0.13); }
    if (idx === 0) barr(-r * 0.06);
    else if (idx === 1) chev(-r * 0.12);
    else if (idx === 2) { chev(-r * 0.3); chev(0); }
    else if (idx === 3) { chev(-r * 0.36); chev(-r * 0.08); barr(r * 0.28); }
    else if (idx === 4) { chev(-r * 0.44); chev(-r * 0.16); chev(r * 0.12); }
    else if (idx === 5) star(0, 0, r * 0.36);
    else if (idx === 6) { star(-r * 0.24, 0, r * 0.24); star(r * 0.24, 0, r * 0.24); }
    else if (idx === 7) { star(0, -r * 0.22, r * 0.2); star(-r * 0.25, r * 0.2, r * 0.2); star(r * 0.25, r * 0.2, r * 0.2); }
    else { star(0, -r * 0.08, r * 0.3); g.lineWidth = Math.max(1.5, r * 0.08); g.strokeStyle = gold[1]; g.beginPath(); g.arc(0, -r * 0.08, r * 0.52, 0.35 * Math.PI, 0.9 * Math.PI); g.stroke(); g.beginPath(); g.arc(0, -r * 0.08, r * 0.52, 0.1 * Math.PI, 0.65 * Math.PI); g.stroke(); }
    g.restore();
  };
  PDB.WICON = {
    pistola: [[-26, -12, 22, -12, 25, -9, 25, -3, -2, -3, -5, 3, -9, 3, -10, -1, -13, -1, -15, 15, -27, 15, -23, -3, -27, -3]],
    rajada: [[-30, -9, 16, -9, 16, -1, -30, -1], [16, -6, 34, -6, 34, -2, 16, -2], [-2, -1, 4, -1, 8, 17, 1, 18], [-17, -1, -10, -1, -13, 13, -20, 13], [-30, -8, -44, -6, -44, 5, -40, 5, -40, -2, -30, -2]],
    fuzil: [[-48, -6, -30, -9, -30, 3, -48, 8], [-30, -10, 6, -10, 6, 1, -30, 1], [6, -9, 28, -9, 28, 0, 6, 0], [28, -7, 46, -7, 46, -4, 28, -4], [38, -12, 41, -12, 41, -7, 38, -7], [-6, 1, 4, 1, 9, 15, 0, 18], [-21, 1, -14, 1, -17, 13, -24, 13], [-24, -13, -4, -13, -4, -10, -24, -10]],
    escopeta: [[-48, -3, -18, -8, -18, 1, -48, 9], [-18, -9, -4, -9, -4, 1, -18, 1], [-4, -8, 47, -8, 47, -4, -4, -4], [2, -3, 40, -3, 40, 0, 2, 0], [12, -4, 28, -4, 28, 3, 12, 3], [-14, 1, -8, 1, -11, 12, -16, 12]],
    bazuca: [[-50, -6, 46, -6, 46, 6, -50, 6], [46, -8, 50, -8, 50, 8, 46, 8], [-6, 6, 2, 6, 0, 18, -8, 18], [14, 6, 20, 6, 18, 16, 12, 16]],
    teleguiada: [[-50, -6, 46, -6, 46, 6, -50, 6], [46, -8, 50, -8, 50, 8, 46, 8], [-6, 6, 2, 6, 0, 18, -8, 18], [-30, -14, -12, -14, -12, -6, -30, -6]],
    precisao: [[-48, -4, -30, -7, -30, 2, -37, 2, -41, 8, -48, 8], [-30, -7, 10, -7, 10, 0, -30, 0], [10, -6, 49, -6, 49, -3, 10, -3], [-22, -16, 8, -16, 11, -14, 8, -11, -22, -11, -25, -14], [-15, -11, -12, -11, -12, -7, -15, -7], [0, -11, 3, -11, 3, -7, 0, -7], [-12, 0, -8, 0, -4, 7, -7, 8], [-24, 0, -18, 0, -20, 11, -25, 11]],
    faca: [[-28, -3, -6, -3, -6, 4, -28, 4], [-7, -8, -3, -8, -3, 9, -7, 9], [-3, -4, 28, -4, 38, 0, 28, 3, -3, 3]],
    facao: [[-30, -3, -10, -3, -10, 4, -30, 4], [-11, -8, -7, -8, -7, 9, -11, 9], [-7, -5, 30, -7, 42, -3, 40, 3, 30, 6, -7, 4]],
    katana: [[-40, -2, -14, -2, -14, 2, -40, 2], [-15, -7, -11, -7, -11, 7, -15, 7], [-11, -2, 30, -4, 46, -8, 47, -6, 30, 1, -11, 2]],
    espada: [[-34, -3, -26, -3, -26, 3, -34, 3], [-26, -2, -12, -2, -12, 2, -26, 2], [-12, -11, -8, -11, -8, 11, -12, 11], [-8, -4, 36, -4, 46, 0, 36, 4, -8, 4]],
    taco: [[-44, -3, -40, -4, -40, 4, -44, 3], [-40, -2, -20, -3, 38, -6, 46, -3, 46, 3, 38, 6, -20, 3, -40, 2]],
    machadinha: [[-38, -2, 30, -2, 30, 2, -38, 2], [16, -15, 30, -12, 30, 3, 34, 9, 24, 12, 20, 2, 16, 2]],
    foice: [[-40, 6, 26, -6, 27, -3, -39, 9], [22, -6, 30, -8, 36, -2, 34, 8, 24, 16, 8, 19, 22, 10, 28, 2, 26, -4]],
    vest: [[-12, -15, -5, -15, 0, -11, 5, -15, 12, -15, 15, -9, 13, 15, -13, 15, -15, -9]],
    gren: [[-11, -6, 11, -6, 14, 0, 14, 8, 9, 15, -9, 15, -14, 8, -14, 0], [-5, -11, 5, -11, 5, -6, -5, -6], [5, -11, 14, -15, 16, -13, 7, -8]],
    smoke: [[-10, -8, 10, -8, 10, 16, -10, 16], [-6, -12, 6, -12, 6, -8, -6, -8], [6, -12, 14, -16, 16, -14, 8, -10]]
  };
  // ======================================================================
  // Arsenal: armas, acessórios, skins, títulos e desafios (TV, notebook e celular usam o mesmo catálogo)
  // ======================================================================
  var ARS = PDB.ARS = {};
  ARS.WL = ['pistola', 'rajada', 'fuzil', 'escopeta', 'precisao'];
  ARS.W = { // espelho dos números da arma em game.js (só para mostrar)
    pistola: { name: 'Pistola P9', dmg: 22, rate: 0.2, mag: 12, reload: 1.2, spread: 0.018, range: 45, pellets: 1 },
    rajada: { name: 'Submetralhadora Vespa', dmg: 18, rate: 0.07, mag: 32, reload: 1.7, spread: 0.03, range: 38, pellets: 1 },
    fuzil: { name: 'Fuzil Garra', dmg: 26, rate: 0.11, mag: 30, reload: 1.8, spread: 0.013, range: 75, pellets: 1 },
    escopeta: { name: 'Escopeta Trovão', dmg: 13, rate: 0.75, mag: 6, reload: 2.1, spread: 0.075, range: 22, pellets: 8 },
    precisao: { name: 'Precisão Falcão', dmg: 96, rate: 1.05, mag: 5, reload: 2.4, spread: 0.0012, range: 110, pellets: 1 }
  };
  ARS.SKINS = [
    { id: '', name: 'Original', col: '' }, { id: 'deserto', name: 'Deserto', col: '#c8a96a' }, { id: 'floresta', name: 'Floresta', col: '#4f6b3a' },
    { id: 'tigre', name: 'Tigre', col: '#e0802a' }, { id: 'gelo', name: 'Gelo', col: '#bfe3f2' }, { id: 'rubi', name: 'Rubi', col: '#b3202c' },
    { id: 'noite', name: 'Noite', col: '#2a3046' }, { id: 'neon', name: 'Neon', col: '#2fe0c0' }, { id: 'ouro', name: 'Dourada', col: '#e0b24a' }
  ];
  ARS.ATTS = [
    { id: 'holo', slot: 'optic', name: 'Mira holográfica', d: 'ponto vermelho ao mirar' },
    { id: 'scope', slot: 'optic', name: 'Luneta 4x', d: 'aproxima 4 vezes ao mirar' },
    { id: 'laser', slot: 'laser', name: 'Mira laser', d: 'linha vermelha mostra o tiro' },
    { id: 'grip', slot: 'grip', name: 'Empunhadura', d: '30% menos coice' },
    { id: 'barrel', slot: 'barrel', name: 'Cano longo', d: '+15% alcance, mais precisão' },
    { id: 'mag', slot: 'mag', name: 'Pente estendido', d: '+20% de balas no pente' }
  ];
  ARS.TITLES = [
    { id: 'recruta', name: 'Recruta' }, { id: 'atirador', name: 'Atirador' }, { id: 'cacador', name: 'Caçador de cabeças' }, { id: 'falcao', name: 'Olho de Falcão' },
    { id: 'fantasma', name: 'Fantasma' }, { id: 'piloto', name: 'Piloto Maluco' }, { id: 'medico', name: 'Médico de Guerra' }, { id: 'lenda', name: 'Lenda do Vale' }
  ];
  ARS.CH = [
    { id: 'pist10', t: 'Derrube 10 inimigos com a Pistola P9', st: 'w:pistola', n: 10, xp: 300, r: ['skin:deserto'] },
    { id: 'raj15', t: 'Derrube 15 inimigos com a Submetralhadora Vespa', st: 'w:rajada', n: 15, xp: 400, r: ['att:grip'] },
    { id: 'fuz20', t: 'Derrube 20 inimigos com o Fuzil Garra', st: 'w:fuzil', n: 20, xp: 500, r: ['att:holo'] },
    { id: 'esc15', t: 'Derrube 15 inimigos com a Escopeta Trovão', st: 'w:escopeta', n: 15, xp: 500, r: ['skin:tigre'] },
    { id: 'pre10', t: 'Derrube 10 inimigos com a Precisão Falcão', st: 'w:precisao', n: 10, xp: 500, r: ['att:scope'] },
    { id: 'hs10', t: 'Faça 10 headshots', st: 'hs', n: 10, xp: 400, r: ['att:laser'] },
    { id: 'hspre5', t: 'Faça 5 headshots com a Precisão Falcão', st: 'hs_precisao', n: 5, xp: 600, r: ['skin:gelo'] },
    { id: 'hs40', t: 'Faça 40 headshots', st: 'hs', n: 40, xp: 1000, r: ['title:cacador'] },
    { id: 'far5', t: 'Derrube 5 inimigos a mais de 50 metros', st: 'far', n: 5, xp: 600, r: ['title:falcao'] },
    { id: 'k50', t: 'Derrube 50 inimigos no total', st: 'k', n: 50, xp: 600, r: ['att:barrel'] },
    { id: 'mel5', t: 'Derrube 5 inimigos com arma branca', st: 'mel', n: 5, xp: 400, r: ['skin:rubi'] },
    { id: 'gren3', t: 'Derrube 3 inimigos com granada', st: 'gren', n: 3, xp: 400, r: ['att:mag'] },
    { id: 'veh3', t: 'Atropele 3 inimigos', st: 'veh', n: 3, xp: 400, r: ['title:piloto'] },
    { id: 'rev3', t: 'Levante 3 colegas abatidos', st: 'rev', n: 3, xp: 400, r: ['title:medico'] },
    { id: 'win1', t: 'Vença 1 partida', st: 'win', n: 1, xp: 300, r: ['skin:floresta', 'title:atirador'] },
    { id: 'k200', t: 'Derrube 200 inimigos no total', st: 'k', n: 200, xp: 1500, r: ['skin:noite', 'title:fantasma'] },
    { id: 'win10', t: 'Vença 10 partidas', st: 'win', n: 10, xp: 2000, r: ['skin:neon', 'title:lenda'] }
  ];
  ARS.rewardName = function (r) {
    var a = r.split(':'), k = a[0], id = a[1], f = function (L) { for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i].name; return id; };
    return k === 'skin' ? 'skin ' + f(ARS.SKINS) : k === 'att' ? f(ARS.ATTS) : k === 'title' ? 'título "' + f(ARS.TITLES) + '"' : r;
  };
  ARS.val = function (pr, st) { if (!pr) return 0; if (st.indexOf('w:') === 0) return +(pr.w && pr.w[st.slice(2)]) || 0; return +(pr.s && pr.s[st]) || 0; };
  ARS.has = function (pr, r) { return r === 'skin:' || r === 'title:recruta' || !!(pr && pr.u && pr.u.indexOf(r) >= 0); };
  ARS.mastery = function (pr, wk) { var k = +(pr && pr.w && pr.w[wk]) || 0, M = [0, 5, 15, 30, 50], l = 0; for (var i = 1; i < M.length; i++) if (k >= M[i]) l = i; return l; };
  ARS.canStart = function (pr, wk) { return wk === 'pistola' || wk === 'fuzil' || ARS.mastery(pr, wk) >= 1; };
  ARS.hasSkin = function (pr, wk, id) { return !id || (id === 'ouro' ? ARS.mastery(pr, wk) >= 4 : ARS.has(pr, 'skin:' + id)); };
  ARS.hasAtt = function (pr, wk, id) { return id === 'laser' && ARS.mastery(pr, wk) >= 2 ? true : id === 'mag' && ARS.mastery(pr, wk) >= 3 ? true : ARS.has(pr, 'att:' + id); };
  ARS.cleanLo = function (lo, pr) { // só deixa o que a pessoa já liberou
    lo = lo && typeof lo === 'object' ? lo : {};
    var o = { start: ARS.WL.indexOf(lo.start) >= 0 && ARS.canStart(pr, lo.start) ? lo.start : 'fuzil', title: 'recruta', b: {} };
    if (typeof lo.title === 'string' && ARS.has(pr, 'title:' + lo.title)) o.title = lo.title;
    ARS.WL.forEach(function (wk) {
      var b = lo.b && lo.b[wk] && typeof lo.b[wk] === 'object' ? lo.b[wk] : {}, c = {};
      if ((b.optic === 'holo' || b.optic === 'scope') && wk !== 'precisao' && ARS.hasAtt(pr, wk, b.optic)) c.optic = b.optic;
      ['laser', 'grip', 'barrel', 'mag'].forEach(function (k) { if (b[k] && ARS.hasAtt(pr, wk, k)) c[k] = 1; });
      if (typeof b.skin === 'string' && b.skin && ARS.hasSkin(pr, wk, b.skin)) c.skin = b.skin;
      o.b[wk] = c;
    });
    return o;
  };
  ARS.skinCol = function (id) { for (var i = 0; i < ARS.SKINS.length; i++) if (ARS.SKINS[i].id === id) return ARS.SKINS[i].col; return ''; };
  ARS.titleName = function (id) { for (var i = 0; i < ARS.TITLES.length; i++) if (ARS.TITLES[i].id === id) return ARS.TITLES[i].name; return 'Recruta'; };
  // marca desafios cumpridos; devolve a lista dos que acabaram de ser cumpridos
  ARS.check = function (pr) {
    var out = []; pr.done = pr.done || []; pr.u = pr.u || [];
    ARS.CH.forEach(function (c) {
      if (pr.done.indexOf(c.id) >= 0 || ARS.val(pr, c.st) < c.n) return;
      pr.done.push(c.id); c.r.forEach(function (r) { if (pr.u.indexOf(r) < 0) pr.u.push(r); }); out.push(c);
    });
    return out;
  };
  ARS.stats = function (wk, b) { // barras do Arsenal: [nome, valor, máximo]
    var W = ARS.W[wk]; b = b || {};
    var sp = W.spread * (b.barrel ? 0.85 : 1);
    return [['Dano', Math.round(W.dmg * W.pellets), 125], ['Tiros por seg.', Math.round(10 / W.rate) / 10, 15], ['Alcance', Math.round(W.range * (b.barrel ? 1.15 : 1)), 120],
      ['Precisão', Math.round(100 - sp * 1000), 100], ['Recarga (s)', W.reload, 3], ['Pente', Math.round(W.mag * (b.mag ? 1.2 : 1)), 45]];
  };

  // Tela do Arsenal (a mesma no menu da TV, no notebook e no celular). m = dados, cb = { change(lo), close(), profile(id) }
  ARS.ui = function (m, cb) {
    if (!document.getElementById('arsCss')) {
      var css = document.createElement('style'); css.id = 'arsCss';
      css.textContent = '#ars{position:fixed;inset:0;z-index:40;background:#140e07;color:#f2ead2;overflow:auto;-webkit-overflow-scrolling:touch;font-family:"Barlow Condensed","Arial Narrow",Arial,sans-serif;padding:max(10px,1.8vh) max(12px,2.4vw);box-sizing:border-box;display:flex;flex-direction:column;gap:max(6px,1.2vh)}' +
        '#ars h2{margin:0;font-family:"Black Ops One",Impact,sans-serif;font-weight:400;font-size:clamp(24px,5vh,52px);color:#ffb34a;line-height:1}' +
        '#ars .ah{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center}#ars .ah .who{font-size:clamp(14px,2.4vh,26px);opacity:.9}#ars .ah .tabs{margin-left:auto}' +
        '#ars button{font:inherit;font-size:clamp(13px,2.2vh,24px);font-weight:700;color:#f2ead2;background:rgba(255,255,255,.07);border:2px solid rgba(255,217,160,.28);border-radius:6px;padding:.2em .7em;cursor:pointer;min-height:1.9em;line-height:1.1}' +
        '#ars button.sel{background:#ffb34a;color:#1a1209;border-color:#ffb34a}#ars button:focus{outline:3px solid #fff;outline-offset:2px}#ars button[disabled]{opacity:.5;cursor:default}' +
        '#ars button small{display:block;font-size:.66em;font-weight:500;opacity:.9}' +
        '#ars .tabs,#ars .opts{display:flex;flex-wrap:wrap;gap:6px}' +
        '#ars .g3{display:grid;grid-template-columns:minmax(150px,.75fr) minmax(240px,1.1fr) minmax(280px,1.35fr);gap:max(8px,1.4vh) max(10px,1.6vw);flex:1;min-height:0}' +
        '#ars .wl{display:flex;flex-direction:column;gap:max(5px,.9vh)}#ars .wl button{display:flex;flex-direction:column;align-items:flex-start;padding:.25em .5em;text-align:left;background:rgba(255,217,160,.16)}#ars .wl button.sel{background:#ffb34a}#ars .wl img{width:100%;max-width:190px;height:clamp(30px,6.6vh,72px);object-fit:contain;object-position:left center}' +
        '#ars .card{background:rgba(255,255,255,.05);border:2px solid rgba(255,217,160,.2);border-radius:8px;padding:max(8px,1.4vh) 12px;min-height:0}#ars h3{margin:0 0 .3em;font-family:"Black Ops One",Impact,sans-serif;font-weight:400;font-size:clamp(16px,2.8vh,30px);color:#ffb34a}' +
        '#ars .st{display:grid;grid-template-columns:7.2em 1fr 2.6em;gap:max(3px,.6vh) 8px;align-items:center;font-size:clamp(13px,2.1vh,23px)}#ars .bar{height:.6em;background:rgba(255,255,255,.12);border-radius:4px;overflow:hidden}#ars .bar i{display:block;height:100%;background:#ffb34a}' +
        '#ars .ol{margin:max(4px,.8vh) 0 3px;font-size:clamp(13px,2.05vh,22px);opacity:.9}#ars .lock{font-size:clamp(11px,1.75vh,18px);opacity:.75;margin:3px 0 0}' +
        '#ars .ar{display:grid;grid-template-columns:7.5em 1fr;gap:6px;align-items:center;margin:0 0 max(5px,.9vh)}#ars .ar>span{font-size:clamp(13px,2.05vh,22px)}' +
        '#ars .sw{display:inline-block;width:.9em;height:.9em;border-radius:50%;vertical-align:-.1em;margin-right:.3em;border:2px solid #0006}' +
        '#ars .chg{display:grid;grid-template-columns:1fr 1fr;gap:0 18px}#ars .ch{display:grid;grid-template-columns:1fr 6.5em;gap:2px 10px;align-items:center;padding:max(3px,.55vh) 0;border-bottom:1px solid rgba(255,255,255,.08);font-size:clamp(12px,1.95vh,21px)}#ars .ch.ok{color:#8be37f}#ars .ch small{display:block;opacity:.75;font-size:.8em}' +
        '#ars .ft{display:flex;gap:10px;flex-wrap:wrap;align-items:center}#ars .hint{opacity:.7;font-size:clamp(11px,1.75vh,18px)}' +
        '#ars .g2{display:grid;grid-template-columns:minmax(140px,.5fr) minmax(0,2fr);gap:max(8px,1.4vh) max(10px,1.6vw);flex:1;min-height:0}' +
        '#ars .stage{display:flex;flex-direction:column;gap:max(6px,1vh);min-height:0}#ars .stage canvas{width:100%;flex:1;min-height:clamp(150px,38vh,460px);background:radial-gradient(ellipse at 50% 60%,rgba(255,179,74,.14),rgba(0,0,0,0) 65%);border:2px solid rgba(255,217,160,.16);border-radius:8px;touch-action:none;cursor:grab}' +
        '#ars .wname{font-family:"Black Ops One",Impact,sans-serif;font-size:clamp(18px,3.2vh,34px);color:#ffb34a;margin:0}' +
        '#ars .parts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:max(6px,1vh) 14px;align-items:start}#ars .parts .ar{margin:0;grid-template-columns:1fr;gap:4px;align-items:start}#ars .parts .ar>span{font-size:clamp(12px,1.8vh,18px);opacity:.8;text-transform:uppercase;letter-spacing:.04em}#ars .parts .opts{flex-wrap:wrap}#ars .parts .opts button{flex:1 1 auto}' +
        '#ars .saved{font-weight:700;color:#8be37f;font-size:clamp(14px,2.2vh,24px);opacity:0;transition:opacity .25s}#ars .saved.on{opacity:1}' +
        '@media (max-width:760px){#ars .g3,#ars .g2,#ars .chg{grid-template-columns:1fr}}@media (max-height:560px){#ars .stage canvas{min-height:24vh}#ars .g2{grid-template-columns:minmax(110px,.42fr) minmax(0,2fr)}#ars .g2>*{overflow-y:auto}}' +
        // celular deitado (tela baixa): cada coluna rola sozinha, nada fica cortado embaixo
        '@media (max-height:560px){#ars .g3{grid-template-rows:minmax(0,1fr)}#ars .g3>*{overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}#ars .card{padding-bottom:14px}}';
      document.head.appendChild(css);
    }
    var root = document.getElementById('ars');
    if (!root) { root = document.createElement('div'); root.id = 'ars'; root.setAttribute('data-ui', '1'); document.body.appendChild(root); }
    root.hidden = false;
    var pr = m.prog || {}, lo = ARS.cleanLo(m.lo || pr.lo, pr), tab = m.tab || 'armas', wsel = m.wsel || lo.start || 'fuzil';
    function el(tag, txt, cls) { var e = document.createElement(tag); if (txt !== undefined && txt !== null) e.textContent = txt; if (cls) e.className = cls; return e; }
    function btn(txt, sel, on, dis) { var b = el('button', txt); if (sel) b.classList.add('sel'); if (dis) b.disabled = true; b.addEventListener('click', function () { if (!b.disabled) on(); }); return b; }
    function chg() { lo = ARS.cleanLo(lo, pr); if (cb.change) cb.change(lo); root._savedT = Date.now(); draw(); }
    function needFor(r) { for (var i = 0; i < ARS.CH.length; i++) if (ARS.CH[i].r.indexOf(r) >= 0) { var c = ARS.CH[i]; return '🔒 ' + c.t + ' (' + Math.min(ARS.val(pr, c.st), c.n) + '/' + c.n + ')'; } return '🔒'; }
    function draw() {
      var foc = document.activeElement && root.contains(document.activeElement) ? document.activeElement.textContent : null;
      root.textContent = '';
      var h = el('div', null, 'ah'); h.appendChild(el('h2', 'Arsenal'));
      h.appendChild(el('span', (m.name || 'Jogador') + ' · ' + (PDB.rankName ? PDB.rankName(m.lv) + ' · ' : '') + 'Nível ' + (m.lv || 1) + ' · ' + ARS.titleName(lo.title), 'who'));
      if (m.profiles && m.profiles.length > 1) {
        var pf = el('div', null, 'tabs'); pf.appendChild(el('span', 'Jogador:', 'ol'));
        m.profiles.forEach(function (q) { pf.appendChild(btn(q.name, q.id === m.pid, function () { if (cb.profile) cb.profile(q.id); })); });
        root.appendChild(pf);
      }
      var tb = el('div', null, 'tabs');
      var sv = el('span', 'Salvo ✓', 'saved'); if (root._savedT && Date.now() - root._savedT < 1600) { sv.classList.add('on'); setTimeout(function () { sv.classList.remove('on'); }, Math.max(0, 1600 - (Date.now() - root._savedT))); } tb.appendChild(sv);
      [['armas', 'Acessórios'], ['detalhes', 'Números e pintura'], ['desafios', 'Desafios'], ['titulo', 'Título']].forEach(function (t) { tb.appendChild(btn(t[1], tab === t[0], function () { tab = t[0]; draw(); })); });
      var back = btn('Salvar e voltar', false, function () { root.hidden = true; if (root._gp) { root._gp.stop(); root._gp = null; root._cv = null; } if (cb.close) cb.close(); }); back.id = 'arsBack'; tb.appendChild(back);
      h.appendChild(tb); root.appendChild(h);
      function short(t) { return t.replace('🔒 ', '').replace('Derrube ', '').replace(' inimigos', ' abates').replace(' no total', ' no total'); }
      if (tab === 'armas' || tab === 'detalhes') {
        var g3 = el('div', null, 'g2'), wl = el('div', null, 'wl');
        ARS.WL.forEach(function (wk) { var wb = btn(ARS.W[wk].name + (lo.start === wk ? ' ★' : ''), wsel === wk, function () { wsel = wk; draw(); }); var u = PDB.iconURL ? PDB.iconURL(wk) : ''; if (u) { var im = el('img'); im.alt = ''; im.src = u; wb.insertBefore(im, wb.firstChild); } wl.appendChild(wb); });
        g3.appendChild(wl);
        var b = lo.b[wsel] || {}, row = g3, c1 = el('div', null, 'card'), c2 = el('div', null, 'card');
        c1.appendChild(el('h3', ARS.W[wsel].name));
        var ml = ARS.mastery(pr, wsel), kills = ARS.val(pr, 'w:' + wsel);
        c1.appendChild(el('p', 'Nível da arma ' + ml + ' · ' + kills + ' abates com ela', 'ol'));
        var st = el('div', null, 'st');
        ARS.stats(wsel, b).forEach(function (s) { st.appendChild(el('span', s[0])); var br = el('div', null, 'bar'), i = el('i'); i.style.width = Math.round(Math.min(1, s[1] / s[2]) * 100) + '%'; if (b.skin) i.style.background = ARS.skinCol(b.skin); br.appendChild(i); st.appendChild(br); st.appendChild(el('b', String(s[1]))); });
        c1.appendChild(st);
        var canS = ARS.canStart(pr, wsel);
        var sb = btn(lo.start === wsel ? '★ Arma inicial' : 'Usar como arma inicial', lo.start === wsel, function () { lo.start = wsel; chg(); }, !canS);
        var sp = el('div'); sp.style.marginTop = '8px'; sp.appendChild(sb);
        sp.appendChild(el('p', canS ? 'Vale no Mata-mata, na Bandeira e na Bomba. No Battle Royale todos começam com a pistola.' : '🔒 5 abates com ela liberam (' + Math.min(kills, 5) + '/5)', 'lock'));
        c1.appendChild(sp);
        // acessórios
        c2.appendChild(el('h3', 'Acessórios'));
        function line(label, opts) { var r = el('div', null, 'ar'); r.appendChild(el('span', label)); var o = el('div', null, 'opts'); opts.forEach(function (x) { o.appendChild(x); }); r.appendChild(o); c2.appendChild(r); }
        function lk(bt, t) { if (t) bt.appendChild(el('small', short(t))); return bt; }
        if (wsel === 'precisao') c2.appendChild(el('p', 'Mira: luneta já vem na arma', 'ol'));
        else {
          var locks = [];
          line('Mira', [btn('Nenhuma', !b.optic, function () { b.optic = ''; lo.b[wsel] = b; chg(); })].concat(['holo', 'scope'].map(function (id) { var ok = ARS.hasAtt(pr, wsel, id); if (!ok) locks.push(needFor('att:' + id)); return btn((ok ? '' : '🔒 ') + (id === 'holo' ? 'Holográfica' : 'Luneta 4x'), b.optic === id, function () { b.optic = id; lo.b[wsel] = b; chg(); }, !ok); })));
          var mo = c2.lastChild.querySelectorAll('button'); if (mo[1] && mo[1].disabled) lk(mo[1], needFor('att:holo')); if (mo[2] && mo[2].disabled) lk(mo[2], needFor('att:scope'));
        }
        [['laser', 'Laser'], ['grip', 'Empunhadura'], ['barrel', 'Cano'], ['mag', 'Pente']].forEach(function (a) {
          var ok = ARS.hasAtt(pr, wsel, a[0]), A0 = ARS.ATTS.filter(function (x) { return x.id === a[0]; })[0];
          line(a[1], [btn(a[0] === 'barrel' ? 'Normal' : a[0] === 'mag' ? 'Normal' : 'Sem', !b[a[0]], function () { b[a[0]] = 0; lo.b[wsel] = b; chg(); }), btn((ok ? '' : '🔒 ') + A0.name, !!b[a[0]], function () { b[a[0]] = 1; lo.b[wsel] = b; chg(); }, !ok)]);
          var lb2 = c2.lastChild.querySelectorAll('button')[1]; if (lb2) { lb2.title = A0.d; if (!ok) lk(lb2, a[0] === 'laser' ? 'Nível 2 da arma ou ' + short(needFor('att:laser')) : a[0] === 'mag' ? 'Nível 3 da arma ou ' + short(needFor('att:mag')) : needFor('att:' + a[0])); }
        });
        c1.appendChild(el('p', 'Skin', 'ol'));
        var sk = el('div', null, 'opts'), skl = [];
        ARS.SKINS.forEach(function (s) {
          var ok = ARS.hasSkin(pr, wsel, s.id), bb = btn((ok ? '' : '🔒 ') + s.name, (b.skin || '') === s.id, function () { b.skin = s.id; lo.b[wsel] = b; chg(); }, !ok);
          if (s.col) { var d = el('i', null, 'sw'); d.style.background = s.col; bb.insertBefore(d, bb.firstChild); }
          sk.appendChild(bb); if (!ok && s.id) skl.push(s.id === 'ouro' ? '🔒 Dourada: nível 4 da arma (50 abates com ela)' : s.name + ': ' + needFor('skin:' + s.id).slice(3));
        });
        c1.appendChild(sk);
        if (skl.length) c1.appendChild(el('p', '🔒 ' + skl.slice(0, 2).join(' · ') + (skl.length > 2 ? ' · e mais ' + (skl.length - 2) + ' nos Desafios' : ''), 'lock'));
        if (tab === 'detalhes') { c1.insertBefore(el('p', 'Os acessórios ficam na aba Acessórios.', 'lock'), c1.children[1]); row.appendChild(c1); }
        else {
          var stg = el('div', null, 'stage'); stg.appendChild(el('p', ARS.W[wsel].name, 'wname'));
          if (PDB.gunPreview) {
            if (!root._cv) { root._cv = document.createElement('canvas'); try { root._gp = PDB.gunPreview(root._cv); } catch (e) { root._gp = null; } }
            stg.appendChild(root._cv);
          }
          c2.className = 'card parts'; var h3 = c2.querySelector('h3'); if (h3) h3.remove();
          stg.appendChild(c2); row.appendChild(stg);
        }
        root.appendChild(row);
        if (root._gp && tab === 'armas') { var nSnap = root._gp.set(wsel, b); if (nSnap && cb.snap) cb.snap(); }
      } else if (tab === 'desafios') {
        var cd = el('div', null, 'card'), cg = el('div', null, 'chg');
        var nd = ARS.CH.filter(function (c) { return (pr.done || []).indexOf(c.id) >= 0; }).length;
        cd.appendChild(el('h3', 'Desafios cumpridos: ' + nd + ' de ' + ARS.CH.length));
        ARS.CH.forEach(function (c) {
          var v = Math.min(ARS.val(pr, c.st), c.n), ok = (pr.done || []).indexOf(c.id) >= 0, r = el('div', null, 'ch' + (ok ? ' ok' : ''));
          var t = el('div', (ok ? '✓ ' : '') + c.t); t.appendChild(el('small', c.r.map(ARS.rewardName).join(' + ') + ' + ' + c.xp + ' XP')); r.appendChild(t);
          var bw = el('div'); var br = el('div', null, 'bar'), i = el('i'); i.style.width = Math.round(v / c.n * 100) + '%'; if (ok) i.style.background = '#8be37f'; br.appendChild(i); bw.appendChild(br); bw.appendChild(el('small', v + ' / ' + c.n)); r.appendChild(bw);
          cg.appendChild(r);
        });
        cd.appendChild(cg); root.appendChild(cd);
      } else {
        var ct = el('div', null, 'card'); ct.appendChild(el('h3', 'Título que aparece no seu nome'));
        var to = el('div', null, 'opts'), tl = [];
        ARS.TITLES.forEach(function (t) { var ok = ARS.has(pr, 'title:' + t.id); to.appendChild(btn((ok ? '' : '🔒 ') + t.name, lo.title === t.id, function () { lo.title = t.id; chg(); }, !ok)); if (!ok) tl.push(t.name + ': ' + needFor('title:' + t.id).slice(3)); });
        ct.appendChild(to); tl.forEach(function (x) { ct.appendChild(el('p', '🔒 ' + x, 'lock')); });
        root.appendChild(ct);
      }
      var ft = el('div', null, 'ft');
      ft.appendChild(el('span', m.inMatch ? 'A partida continua enquanto o Arsenal está aberto. O que você muda vale na hora para as armas que está carregando.' + (m.kbd ? ' Tab ou Esc fecha.' : '') : 'Suas escolhas ficam salvas.' + (m.kbd ? ' Tab ou Esc fecha.' : ''), 'hint'));
      root.appendChild(ft);
      var all = root.querySelectorAll('button:not([disabled])'), f = null;
      if (foc) for (var q = 0; q < all.length; q++) if (all[q].textContent === foc) { f = all[q]; break; }
      try { (f || all[0]).focus({ preventScroll: !!f }); } catch (e) { }
    }
    // setas do controle remoto: anda entre os botões
    if (!root._nav) {
      root._nav = true;
      root.addEventListener('keydown', function (e) {
        var c = e.keyCode; if (c < 37 || c > 40) return;
        var L = Array.prototype.slice.call(root.querySelectorAll('button:not([disabled])')), i = L.indexOf(document.activeElement); if (!L.length) return;
        e.preventDefault(); e.stopPropagation();
        var cur = L[i] || L[0], r0 = cur.getBoundingClientRect(), best = null, bs = 1e9;
        L.forEach(function (b) {
          if (b === cur) return; var r = b.getBoundingClientRect(), dx = (r.left + r.width / 2) - (r0.left + r0.width / 2), dy = (r.top + r.height / 2) - (r0.top + r0.height / 2);
          var ok = c === 39 ? dx > 4 : c === 37 ? dx < -4 : c === 40 ? dy > 4 : dy < -4; if (!ok) return;
          var s = c === 39 || c === 37 ? Math.abs(dx) + Math.abs(dy) * 3 : Math.abs(dy) + Math.abs(dx) * 0.5; if (s < bs) { bs = s; best = b; }
        });
        if (!best) best = c === 40 || c === 39 ? L[(i + 1) % L.length] : L[(i - 1 + L.length) % L.length];
        best.focus(); try { best.scrollIntoView({ block: 'nearest' }); } catch (e2) { }
      }, true);
    }
    root.update = function (m2) { m = m2; pr = m.prog || {}; lo = ARS.cleanLo(m.lo || pr.lo, pr); draw(); };
    draw();
    return root;
  };
})();
