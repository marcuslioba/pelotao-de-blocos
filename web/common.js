/* Pelotão de Blocos — partes comuns da TV e do controle */
(function () {
  'use strict';
  var PDB = window.PDB = {};

  // Endereço do jogo no claude.ai (preenchido depois de publicar). O QR leva a ele + #controle-CODIGO.
  PDB.BASE_URL = 'https://claude.ai/artifact/LJzgUAThUUaUfRg85YHvJT';

  PDB.COLORS = ['#5fd35a', '#4aa8ff', '#ffb02e', '#d36bff'];
  PDB.COLOR_NAMES = ['Verde', 'Azul', 'Laranja', 'Roxo'];
  PDB.ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  PDB.isPad = function () {
    if (/^#controle/i.test(location.hash)) return true;
    var sa = navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    try { return !!sa && !location.hash && localStorage.getItem('pdb-padmode') === '1'; } catch (e) { return false; }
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
    var st = this.st = { mx: 0, my: 0, yaw: 0, pit: 0, f: 0, s: 0, j: 0, r: 0, i: 0, ih: 0, w: 0, a: 0, n: 0, c: 0, sp: 0, mm: 0, gt: 0, dr: 0, pg: 0 };
    this.sens = P.num(P.store.get('pdb-sens'), 2, 20, 8);
    this.inv = P.store.get('pdb-inv') === '1';
    var onChange = opts.onChange || function () { };
    var top = opts.top || 0;
    root.classList.add('ctl');
    // poucos botões fixos: andar (arrastar à esquerda), mirar (arrastar à direita), FOGO, PULAR, AGACHAR, MIRAR.
    // O resto aparece só quando serve: botão de ação perto de objetos, arma no topo (toque troca), "+" com granada, golpe e recarregar.
    root.insertAdjacentHTML('beforeend',
      '<div class="stick idle"><div class="knob"></div></div><div class="cz cl"><span class="chint">arraste para andar</span></div>' +
      '<div class="cz cr"><span class="chint">arraste para mirar</span></div>' +
      '<div class="btns">' +
      '<button class="pb bf"><span>FOGO</span></button><button class="pb bj"><span>PULAR</span></button>' +
      '<button class="pb bc"><span>AGA&shy;CHAR</span></button><button class="pb bm"><span>MIRAR</span></button>' +
      '</div>' +
      '<button class="pb bi" hidden><span>PEGAR</span></button>' +
      '<div class="ctop"><button class="pb bx" aria-label="Mais ações">+</button><button class="pb bw"><small>arma</small><b>--</b></button>' +
      '<div class="tray" hidden><button class="pb bg">Granada</button><button class="pb bgt">Trocar granada</button><button class="pb bk">Golpe</button><button class="pb br">Recarregar</button><button class="pb bd">Soltar arma</button><button class="pb bp">Marcar</button></div></div>');
    var q = function (c) { return root.querySelector(c); };
    var stick = q('.stick'), knob = q('.knob'), tray = q('.tray'), hints = root.querySelectorAll('.chint');
    var btn = { fire: q('.bf'), jump: q('.bj'), reload: q('.br'), grab: q('.bi'), swap: q('.bw'), aim: q('.bm'), gren: q('.bg'), crouch: q('.bc'), melee: q('.bk'), more: q('.bx'), gtype: q('.bgt'), drop: q('.bd'), ping: q('.bp') };
    this.buttons = btn;
    q('.cl').style.top = top + 'px'; q('.cr').style.top = top + 'px'; q('.ctop').style.top = 'calc(' + (top + 8) + 'px + env(safe-area-inset-top))';
    var ptr = {}, R = 62, trayT = 0;
    if (P.store.get('pdb-hinted') === '1') for (var hi = 0; hi < hints.length; hi++) hints[hi].hidden = true;
    function role(el) {
      while (el && el !== root) {
        for (var k in btn) if (el === btn[k]) return k === 'aim' ? 'aim2' : k;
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
    this.layout = function () {
      var W = root.clientWidth, H = root.clientHeight; if (!W || !H) return;
      var cs = getComputedStyle(probe), iT = px(cs.paddingTop), iR = px(cs.paddingRight), iB = px(cs.paddingBottom), iL = px(cs.paddingLeft);
      var sz = P.store.get('pdb-bsize') || 'm', k = sz === 's' ? 0.84 : sz === 'l' ? 1.18 : 1;
      var avail = H - top, sr = Math.max(14, iR), sb = Math.max(12, iB), sl = Math.max(14, iL);
      var cl = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
      var ctop = q('.ctop'); ctop.style.top = (top + Math.max(6, iT)) + 'px';
      var ctopB = top + Math.max(6, iT) + Math.max(44, btn.swap.offsetHeight || 48);
      var f, u, g, c, fx, fy, jx, jy, cx, cy, ax, ay, tries = 0;
      var scale = 1;
      do {
        f = cl(avail * 0.30, 56, 124) * k * scale; u = cl(avail * 0.17, 38, 72) * k * scale; g = cl(avail * 0.03, 6, 14); c = u * 0.86;
        fx = W - sr - f / 2; fy = H - sb - f / 2;
        jx = fx - (f / 2 + g + u / 2); jy = fy + f * 0.1;
        cx = jx - (u / 2 + g + c / 2); cy = jy + (u - c) / 2;
        ax = fx - f * 0.4; ay = fy - (f / 2 + g + u / 2);
        scale *= 0.9;
      } while (ay - u / 2 < ctopB + 6 && ++tries < 5);
      if (ay - u / 2 < ctopB + 6) { ax = cx - (c / 2 + g + u / 2); ay = jy; } // tela muito baixa: MIRAR vai para a fila de baixo
      place(btn.fire, fx, fy, f, f, W, H); place(btn.jump, jx, jy, u, u, W, H); place(btn.crouch, cx, cy, c, c, W, H); place(btn.aim, ax, ay, u, u, W, H);
      var fs = cl(u * 0.21, 10, 15);
      [btn.jump, btn.crouch, btn.aim].forEach(function (b) { b.style.fontSize = fs + 'px'; }); btn.fire.style.fontSize = (fs * 1.4) + 'px';
      // botão verde de ação: acima da fila de PULAR/AGACHAR, sem cobrir MIRAR
      var ph = u * 0.82, rowTop = Math.min(jy - u / 2, cy - c / 2, ay - u / 2);
      btn.grab.style.height = Math.round(ph) + 'px'; btn.grab.style.width = 'auto'; btn.grab.style.minWidth = Math.round(u * 2) + 'px'; btn.grab.style.fontSize = (fs * 1.1) + 'px';
      btn.grab.style.right = Math.round(W - (jx + u / 2)) + 'px'; btn.grab.style.bottom = Math.round(H - rowTop + g) + 'px'; btn.grab.style.left = 'auto'; btn.grab.style.top = 'auto';
      if (self.lefty) { btn.grab.style.left = btn.grab.style.right; btn.grab.style.right = 'auto'; }
      // joystick sempre à vista no canto de baixo (esquerdo; direito para canhoto)
      var st0 = cl(avail * 0.36, 92, 150) * k;
      stick.style.width = stick.style.height = Math.round(st0) + 'px'; stick.style.margin = Math.round(-st0 / 2) + 'px 0 0 ' + Math.round(-st0 / 2) + 'px';
      knob.style.width = knob.style.height = Math.round(st0 * 0.44) + 'px'; knob.style.margin = Math.round(-st0 * 0.22) + 'px 0 0 ' + Math.round(-st0 * 0.22) + 'px';
      R = st0 * 0.42;
      idle.x = self.lefty ? W - sr - st0 / 2 - 8 : sl + st0 / 2 + 8; idle.y = H - sb - st0 / 2 - 4;
      var rowL = Math.min(cx - c / 2, ax - u / 2);
      if (!self.lefty && idle.x + st0 / 2 + 10 > rowL) idle.y = Math.min(idle.y, Math.min(jy - u / 2, cy - c / 2, ay - u / 2) - st0 / 2 - 14);
      if (self.lefty && idle.x - st0 / 2 - 10 < W - rowL) idle.y = Math.min(idle.y, Math.min(jy - u / 2, cy - c / 2, ay - u / 2) - st0 / 2 - 14);
      btn.crouch.style.fontSize = (fs * 0.86) + 'px';
      if (stick.classList.contains('idle')) { stick.style.left = idle.x + 'px'; stick.style.top = idle.y + 'px'; }
      // bandeja de ações cabe na tela
      tray.style.maxHeight = Math.max(120, H - ctopB - 10) + 'px';
    };
    this.layout();
    ['resize', 'orientationchange'].forEach(function (ev) { window.addEventListener(ev, function () { setTimeout(self.layout, 60); }); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { setTimeout(self.layout, 60); });
    root.addEventListener('pointerdown', function (e) {
      if (opts.onTouch) opts.onTouch();
      var r = role(e.target);
      if (r === 'ui' || self.disabled) return;
      e.preventDefault();
      try { root.setPointerCapture(e.pointerId); } catch (x) { }
      var rect = root.getBoundingClientRect(), fx = (e.clientX - rect.left) / rect.width;
      var p = { role: r || ((self.lefty ? fx > 0.55 : fx < 0.45) ? 'move' : 'aim'), x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY };
      ptr[e.pointerId] = p;
      if (p.role === 'move' || p.role === 'aim') { if (hints[0] && !hints[0].hidden) { for (var h = 0; h < hints.length; h++) hints[h].hidden = true; P.store.set('pdb-hinted', '1'); } }
      if (p.role !== 'more' && !tray.hidden && !(p.role === 'gren' || p.role === 'melee' || p.role === 'reload') && (p.role === 'move' || p.role === 'aim')) { }
      if (p.role === 'move') { stick.classList.remove('idle'); stick.style.left = (p.cx - rect.left) + 'px'; stick.style.top = (p.cy - rect.top) + 'px'; knob.style.transform = ''; }
      else if (p.role === 'fire') { st.f = 1; st.s++; btn.fire.classList.add('on'); if (opts.vibrate !== false) vib(12); }
      else if (p.role === 'jump') { st.j++; btn.jump.classList.add('on'); }
      else if (p.role === 'reload') { st.r++; btn.reload.classList.add('on'); showTray(false); }
      else if (p.role === 'grab') { st.i++; st.ih = 1; btn.grab.classList.add('on'); vib(10); }
      else if (p.role === 'swap') { st.w++; btn.swap.classList.add('on'); vib(8); }
      else if (p.role === 'aim2') { st.a = st.a ? 0 : 1; btn.aim.classList.toggle('on', !!st.a); }
      else if (p.role === 'gren') { st.n++; btn.gren.classList.add('on'); vib(20); showTray(false); }
      else if (p.role === 'crouch') { st.c++; btn.crouch.classList.add('on'); }
      else if (p.role === 'melee') { st.mm++; btn.melee.classList.add('on'); vib(15); showTray(false); }
      else if (p.role === 'gtype') { st.gt++; btn.gtype.classList.add('on'); vib(8); }
      else if (p.role === 'drop') { st.dr++; btn.drop.classList.add('on'); vib(12); showTray(false); }
      else if (p.role === 'ping') { st.pg++; btn.ping.classList.add('on'); vib(10); showTray(false); }
      else if (p.role === 'more') { showTray(tray.hidden); }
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
      } else if (p.role === 'aim' || p.role === 'fire') {
        var k = self.sens * 0.0007;
        st.yaw = Math.round((st.yaw + dx * k) * 10000) / 10000;
        st.pit = Math.round((st.pit + (self.inv ? dy : -dy) * k) * 10000) / 10000;
      } else return;
      onChange(st);
    }, { passive: false });
    function up(e) {
      var p = ptr[e.pointerId]; if (!p) return;
      delete ptr[e.pointerId];
      if (p.role === 'move') { stick.classList.add('idle'); stick.style.left = idle.x + 'px'; stick.style.top = idle.y + 'px'; knob.style.transform = ''; st.mx = 0; st.my = 0; st.sp = 0; }
      else if (p.role === 'fire') { var still = false; for (var k in ptr) if (ptr[k].role === 'fire') still = true; if (!still) { st.f = 0; btn.fire.classList.remove('on'); } }
      else if (p.role === 'grab') { st.ih = 0; btn.grab.classList.remove('on'); }
      else if (p.role === 'aim2' || p.role === 'more') { }
      else if (btn[p.role]) btn[p.role].classList.remove('on');
      onChange(st);
    }
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', up);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    this.setSens = function (v) { self.sens = P.num(v, 2, 20, 8); P.store.set('pdb-sens', String(self.sens)); };
    this.setInv = function (v) { self.inv = !!v; P.store.set('pdb-inv', v ? '1' : '0'); };
    this.release = function () { for (var k in ptr) delete ptr[k]; st.mx = st.my = 0; st.f = 0; st.ih = 0; st.a = 0; st.sp = 0; stick.classList.add('idle'); stick.style.left = idle.x + 'px'; stick.style.top = idle.y + 'px'; knob.style.transform = ''; showTray(false); for (var b in btn) btn[b].classList.remove('on'); onChange(st); };
    var lastMode = null, lastAct = null, lastW = null, lastG = null;
    this.mode = function (m) {
      if (m === lastMode) return; lastMode = m;
      ['air', 'drive', 'ride'].forEach(function (c) { root.classList.toggle(c, m === c); });
      if (m === 'air' || m === 'drive') { if (st.a) { st.a = 0; btn.aim.classList.remove('on'); } showTray(false); }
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
    this.setGren = function (n, s, smoke) {
      n = n | 0; s = s | 0; var key = n + '|' + s + '|' + (smoke ? 1 : 0); if (key === lastG) return; lastG = key;
      var cur = smoke ? s : n;
      btn.gren.textContent = (smoke ? 'Fumaça' : 'Explosão') + ' ×' + cur; btn.gren.classList.toggle('off', !n && !s);
      btn.gtype.textContent = 'Trocar p/ ' + (smoke ? 'explosão ×' + n : 'fumaça ×' + s);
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
})();
