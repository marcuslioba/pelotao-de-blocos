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
    var st = this.st = { mx: 0, my: 0, yaw: 0, pit: 0, f: 0, s: 0, j: 0, r: 0, i: 0, ih: 0, w: 0, wb: 0, a: 0, n: 0, c: 0, sp: 0, mm: 0, gt: 0, dr: 0, pg: 0 };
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
    var EDITABLE = ['fire', 'jump', 'crouch', 'aim', 'grab', 'top', 'stick'];
    function editable() { return EDITABLE.filter(function (n) { return !((n === 'fire' || n === 'aim') && self.tapFire); }); }
    function layKey() { return 'pdb-lay-' + (root.clientWidth >= root.clientHeight ? 'l' : 'p'); }
    function getLay() { try { return JSON.parse(P.store.get(layKey()) || '{}') || {}; } catch (e) { return {}; } }
    self.tapFire = P.store.get('pdb-tapfire') !== '0';
    this.setTapFire = function (on) { self.tapFire = !!on; P.store.set('pdb-tapfire', on ? '1' : '0'); self.layout(); };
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
      var st0 = cl(avail * 0.36, 92, 150) * k;
      L.stick = { x: sl + st0 / 2 + 8, y: H - sb - st0 / 2 - 4, w: st0, h: st0 };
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
      ['fire', 'jump', 'crouch', 'aim'].forEach(function (nm) { var b = L[nm]; place(btn[nm], b.x, b.y, b.w, b.h, W, H); btn[nm].style.fontSize = cl(b.w * 0.21, 10, 18) + 'px'; });
      btn.fire.style.fontSize = cl(L.fire.w * 0.2, 11, 24) + 'px'; btn.crouch.style.fontSize = cl(L.crouch.w * 0.18, 9, 15) + 'px';
      var gb = L.grab; place(btn.grab, gb.x, gb.y, gb.w, gb.h, W, H); btn.grab.style.width = 'auto'; btn.grab.style.minWidth = Math.round(gb.w) + 'px'; btn.grab.style.fontSize = cl(gb.h * 0.3, 11, 17) + 'px';
      var ct = q('.ctop'), tb = L.top; ct.style.top = Math.round(tb.y - tb.h / 2) + 'px'; ct.style.right = Math.round(W - tb.x - tb.w / 2) + 'px'; ct.style.left = 'auto';
      var sk = L.stick; st0 = sk.w;
      stick.style.width = stick.style.height = Math.round(st0) + 'px'; stick.style.margin = Math.round(-st0 / 2) + 'px 0 0 ' + Math.round(-st0 / 2) + 'px';
      knob.style.width = knob.style.height = Math.round(st0 * 0.44) + 'px'; knob.style.margin = Math.round(-st0 * 0.22) + 'px 0 0 ' + Math.round(-st0 * 0.22) + 'px';
      R = st0 * 0.42; idle.x = sk.x; idle.y = sk.y;
      if (stick.classList.contains('idle')) { stick.style.left = idle.x + 'px'; stick.style.top = idle.y + 'px'; }
      tray.style.maxHeight = Math.max(120, H - ctopB - 10) + 'px';
      if (editBar) markSel();
    };
    // ---- Editar botões: arrastar para mudar de lugar, − e + para o tamanho ----
    var editBar = null, sel = '', drag = null;
    function elOf(nm) { return nm === 'top' ? q('.ctop') : nm === 'stick' ? stick : btn[nm]; }
    function markSel() { EDITABLE.forEach(function (nm) { var e = elOf(nm); if (e) e.classList.toggle('esel', nm === sel); }); if (editBar) editBar.querySelector('.ename').textContent = sel ? ({ fire: 'FOGO', jump: 'PULAR', crouch: 'AGACHAR', aim: 'MIRAR', grab: 'botão verde', top: 'arma e +', stick: 'joystick' })[sel] : 'toque num botão'; }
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
      if (ids.length === 2 && Date.now() - Math.min(ptr[ids[0]].t0, ptr[ids[1]].t0) < 350) ids.forEach(function (k) { var q = ptr[k]; q.two = true; q.ty = 0; q.done = false; clearTimeout(q.tm); clearTimeout(q.tg); });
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
      var p = { role: half, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY };
      ptr[e.pointerId] = p;
      if (p.role === 'move' || p.role === 'aim') { if (hints[0] && !hints[0].hidden) { for (var h = 0; h < hints.length; h++) hints[h].hidden = true; P.store.set('pdb-hinted', '1'); } }
      if (p.role !== 'more' && !tray.hidden && !(p.role === 'gren' || p.role === 'melee' || p.role === 'reload') && (p.role === 'move' || p.role === 'aim')) { }
      if (p.role === 'move') { stick.classList.remove('idle'); stick.style.left = (p.cx - rect.left) + 'px'; stick.style.top = (p.cy - rect.top) + 'px'; knob.style.transform = ''; }
      else if (p.role === 'fire') { st.f = 1; st.s++; btn.fire.classList.add('on'); if (opts.vibrate !== false) vib(12); }
      else if (p.role === 'rfire') {
        p.t0 = Date.now(); p.dist = 0; p.firing = false; p.look = false; p.gren = false; p.sx = e.clientX; p.sy = e.clientY; p.yaw0 = st.yaw; p.pit0 = st.pit;
        // segurar parado 2 segundos: joga granada (vibra ao começar a contar e ao lançar)
        p.tm = setTimeout(function () { if (ptr[e.pointerId] === p && !p.look && !p.two) { vib(15); st.ga = 1; onChange(st); } }, 600);
        p.tg = setTimeout(function () { if (ptr[e.pointerId] === p && !p.look && !p.two) { p.gren = true; st.n++; st.ga = 0; vib([30, 40, 60]); onChange(st); } }, 2000);
        twoCheck(e.pointerId);
      }
      else if (p.role === 'jump') { st.j++; btn.jump.classList.add('on'); }
      else if (p.role === 'reload') { st.r++; btn.reload.classList.add('on'); showTray(false); }
      else if (p.role === 'grab') { st.i++; st.ih = 1; btn.grab.classList.add('on'); vib(10); }
      else if (p.role === 'swap') { btn.swap.classList.add('on'); p.tl = setTimeout(function () { if (ptr[e.pointerId] === p) { p.long = true; showTray(tray.hidden); vib(20); } }, 600); }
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
      } else if (p.role === 'aim' || p.role === 'fire' || p.role === 'rfire') {
        if (p.role === 'rfire') {
          p.dist += Math.abs(dx) + Math.abs(dy); if (!p.firing && !st.ga && p.dist > 14) { p.look = true; clearTimeout(p.tm); clearTimeout(p.tg); }
          if (p.two) { p.ty = (p.ty || 0) + dy; swipe(); return; } // dois dedos: troca de arma, não mexe a câmera
          // puxada rápida e curta para cima = pulo (a câmera volta para onde estava; arrastar devagar continua girando)
          if (!p.jumped && !st.ga && Date.now() - p.t0 < 260) {
            var fy = e.clientY - p.sy, fxd = Math.abs(e.clientX - p.sx);
            if (fy < -42 && fxd < -fy * 0.6) { p.jumped = true; p.look = true; clearTimeout(p.tm); clearTimeout(p.tg); st.j++; st.yaw = p.yaw0; st.pit = p.pit0; vib(18); onChange(st); return; }
          }
          if (p.jumped && Date.now() - p.t0 < 400) return;
          if (st.ga && !p.gren) {
            // preparando a granada: deslizar o mesmo dedo para cima ou para baixo troca explosiva/fumaça (a câmera fica parada)
            p.gy = (p.gy || 0) + dy;
            if (Math.abs(p.gy) > 32) {
              p.gy = 0; st.gt++; vib(14); onChange(st);
              clearTimeout(p.tg); p.tg = setTimeout(function () { if (ptr[e.pointerId] === p && !p.two) { p.gren = true; st.n++; st.ga = 0; vib([30, 40, 60]); onChange(st); } }, 1300);
            }
            return;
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
        clearTimeout(p.tm); clearTimeout(p.tg); st.ga = 0;
        if (!p.firing && !p.look && !p.gren && !p.two && Date.now() - p.t0 < 350) {
          // toque rápido: um tiro; dois toques rápidos: entra ou sai da mira (sem tiro perdido)
          if (tapT) { clearTimeout(tapT); tapT = 0; st.a = st.a ? 0 : 1; btn.aim.classList.toggle('on', !!st.a); vib(st.a ? [20, 30, 20] : 25); }
          else tapT = setTimeout(function () { tapT = 0; st.s++; vib(10); onChange(st); }, 230);
        }
        var any = false; for (var k2 in ptr) if (ptr[k2].role === 'fire' || (ptr[k2].role === 'rfire' && ptr[k2].firing)) any = true;
        if (!any) st.f = 0;
      }
      else if (p.role === 'fire') { var still = false; for (var k in ptr) if (ptr[k].role === 'fire') still = true; if (!still) { st.f = 0; btn.fire.classList.remove('on'); } }
      else if (p.role === 'grab') { st.ih = 0; btn.grab.classList.remove('on'); }
      else if (p.role === 'swap') { clearTimeout(p.tl); btn.swap.classList.remove('on'); if (!p.long) { st.w++; vib(8); } }
      else if (p.role === 'aim2' || p.role === 'more') { }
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
