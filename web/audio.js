/* Pelotão de Blocos — som feito na hora (sem arquivos): armas, granadas, passos, chuva, trovão, música */
(function () {
  'use strict';
  var P = window.PDB;
  // som sempre começa audível: volume baixo demais ou mudo salvo antes não vale na abertura
  if (P.store.get('pdb-audiov') !== '2') { ['pdb-vol', 'pdb-vstep', 'pdb-vmus', 'pdb-vfx', 'pdb-music'].forEach(function (k) { P.store.set(k, ''); }); P.store.set('pdb-audiov', '2'); }
  function lv(k, d) { var v = P.num(P.store.get(k), 0, 1, d); return v < 0.2 ? d : v; }
  var A = P.Audio = { ctx: null, vol: lv('pdb-vol', 0.85), music: P.store.get('pdb-music') !== '0' };
  var ctx = null, master, sfx, mus, amb, noise, rainGain = null, windGain = null, comp;
  function now() { return ctx.currentTime; }

  A.init = function () {
    if (!ctx) {
      // iPhone: sem isso a chave do silencioso corta o som do jogo
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { }
      try { ctx = A.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
      comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(ctx.destination);
      master = ctx.createGain(); master.gain.value = A.vol; master.connect(comp);
      fxBus = ctx.createGain(); fxBus.gain.value = A.fxVol; fxBus.connect(master);
      sfx = ctx.createGain(); sfx.gain.value = 1; sfx.connect(fxBus);
      stepBus = ctx.createGain(); stepBus.gain.value = A.stepVol; stepBus.connect(master);
      mus = ctx.createGain(); mus.gain.value = A.music ? 0.22 * A.musVol : 0; mus.connect(master);
      amb = ctx.createGain(); amb.gain.value = 0.5; amb.connect(master);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      var d = noise.getChannelData(0); for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      startWind();
      vox = ctx.createGain(); vox.gain.value = A.voxVol; vox.connect(master);
      loadSamples();
    }
    if (ctx.state !== 'running') {
      try { var r = ctx.resume(); if (r && r.catch) r.catch(function () { }); } catch (e) { }
      // destrava o áudio no Safari tocando um som vazio dentro do toque
      try { var b = ctx.createBuffer(1, 1, 22050), src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start(0); } catch (e) { }
    }
    return ctx;
  };
  A.ready = function () { return ctx && ctx.state === 'running'; };
  A.setVolume = function (v) { A.vol = P.num(v, 0, 1, 0.8); P.store.set('pdb-vol', String(A.vol)); if (master) master.gain.value = A.vol; };
  A.setMusic = function (on) { A.music = !!on; P.store.set('pdb-music', on ? '1' : '0'); if (mus) mus.gain.setTargetAtTime(on ? 0.22 * A.musVol : 0, now(), 0.3); };
  // volumes separados: passos, música e efeitos (0 a 1)
  var fxBus = null, stepBus = null, vox = null;
  A.voxVol = lv('pdb-vvox', 0.9);
  A.setVoxVol = function (v) { A.voxVol = P.num(v, 0, 1, 0.9); P.store.set('pdb-vvox', String(A.voxVol)); if (vox) vox.gain.value = A.voxVol; };
  // ---- sons gravados em arquivo (tiros, recarga, falas, música); sem eles, cai no som sintetizado ----
  var GUNN = { pistola: 5, rajada: 10, fuzil: 8, escopeta: 6, precisao: 5 }; // gravações reais por arma (sorteadas)
  var SAMPLES = [];
  Object.keys(GUNN).forEach(function (k) { for (var i = 1; i <= GUNN[k]; i++) SAMPLES.push('tiro-' + k + '-' + i); SAMPLES.push('tiro-' + k + '-longe'); });
  SAMPLES = SAMPLES.concat([
    'recarga-pente', 'recarga-pistola', 'bombeio', 'ferrolho', 'capsula-1', 'capsula-2', 'cartucho', 'engatilha', 'motor-carro', 'helice',
    'ui-acerto', 'ui-cabeca', 'ui-vazio', 'ui-coleta', 'ui-compra']);
  ['grama', 'concreto', 'areia', 'madeira', 'metal'].forEach(function (k) { for (var i = 1; i <= 3; i++) SAMPLES.push('passo-' + k + '-' + i); }); // passos por chão (pacote de sons do Marcus)
  var VOZ = { 'v-recarregando': 2, 'v-granada': 2, 'v-fumaca': 1, 'v-inimigo': 2, 'v-ajuda': 2, 'v-abati': 3, 'v-gas': 2, 'v-cobertura': 1, 'v-semBala': 1, 'v-bau': 1, 'v-colete': 1, 'v-bora': 2, 'v-pular': 1, 'v-marquei': 2, 'v-levantou': 1,
    'b-viu': 3, 'b-ataque': 3, 'b-dor': 2, 'b-recarrega': 1, 'b-granada': 1, 'b-caiu': 1 };
  Object.keys(VOZ).forEach(function (k) { for (var i = 1; i <= VOZ[k]; i++) SAMPLES.push(k + '-' + i); });
  var MUSIC = ['musica-partida'], musFailed = false;
  var buf = {}, loading = false;
  function loadOne(name, done) {
    try {
      var x = new XMLHttpRequest(); x.open('GET', name + '.mp3', true); x.responseType = 'arraybuffer';
      x.onload = function () {
        if (x.status && x.status !== 200) return done();
        try {
          var pr = ctx.decodeAudioData(x.response, function (b) { buf[name] = b; done(); }, function () { done(); });
          if (pr && pr.catch) pr.catch(function () { });
        } catch (e) { done(); }
      };
      x.onerror = function () { done(); }; x.send();
    } catch (e) { done(); }
  }
  function loadSamples() {
    if (loading) return; loading = true;
    var list = SAMPLES.concat(MUSIC), i = 0, busy = 0;
    function next() { while (busy < 4 && i < list.length) { busy++; loadOne(list[i++], function () { busy--; next(); if (i >= list.length && busy === 0 && !buf['musica-partida']) musFailed = true; }); } }
    next();
  }
  A.has = function (n) { return !!buf[n]; };
  function play(name, vol, rate, pan, delay, out, loop) {
    var b = buf[name]; if (!b || !ctx) return null;
    var s = ctx.createBufferSource(); s.buffer = b; s.loop = !!loop; if (rate) s.playbackRate.value = rate;
    var g = ctx.createGain(); g.gain.value = vol; s.connect(g); var o = g;
    if (pan && ctx.createStereoPanner) { var pn = ctx.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(pn); o = pn; }
    o.connect(out || sfx); s.start(now() + (delay || 0));
    return { src: s, gain: g };
  }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  A.stepVol = lv('pdb-vstep', 0.5); A.musVol = lv('pdb-vmus', 0.7); A.fxVol = lv('pdb-vfx', 0.9);
  A.setStepVol = function (v) { A.stepVol = P.num(v, 0, 1, 0.35); P.store.set('pdb-vstep', String(A.stepVol)); if (stepBus) stepBus.gain.value = A.stepVol; };
  A.setMusVol = function (v) { A.musVol = P.num(v, 0, 1, 0.8); P.store.set('pdb-vmus', String(A.musVol)); if (mus) mus.gain.value = A.music ? 0.22 * A.musVol : 0; };
  A.setFxVol = function (v) { A.fxVol = P.num(v, 0, 1, 1); P.store.set('pdb-vfx', String(A.fxVol)); if (fxBus) fxBus.gain.value = A.fxVol; };

  // ---- blocos de construção ----
  function nz(dur, vol, type, freq, q, out, t0, decay, pan) {
    var t = t0 || now(), s = ctx.createBufferSource(); s.buffer = noise; s.loop = dur > 1.9;
    var f = ctx.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = freq || 2000; f.Q.value = q || 0.7;
    var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + (decay || dur));
    s.connect(f); f.connect(g); var o = g;
    if (pan && ctx.createStereoPanner) { var pn = ctx.createStereoPanner(); pn.pan.value = pan; g.connect(pn); o = pn; }
    o.connect(out || sfx); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    return f;
  }
  function osc(type, f0, f1, dur, vol, out, t0, pan) {
    var t = t0 || now(), o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); var out2 = g;
    if (pan && ctx.createStereoPanner) { var pn = ctx.createStereoPanner(); pn.pan.value = pan; g.connect(pn); out2 = pn; }
    out2.connect(out || sfx); o.start(t); o.stop(t + dur + 0.05);
  }
  function echo(vol, delay, out) { // eco simples para o som de tiro ao longe
    var d = ctx.createDelay(1); d.delayTime.value = delay; var g = ctx.createGain(); g.gain.value = vol; d.connect(g); g.connect(out || sfx); return d;
  }

  // ---- armas: cada uma com seu timbre ----
  var GUN = {
    pistola: function (v, p) { nz(0.09, 0.55 * v, 'bandpass', 2600, 1.2, null, 0, 0.09, p); osc('square', 420, 90, 0.06, 0.18 * v, null, 0, p); },
    rajada: function (v, p) { nz(0.06, 0.45 * v, 'bandpass', 3200, 1.0, null, 0, 0.06, p); osc('triangle', 300, 120, 0.05, 0.2 * v, null, 0, p); },
    fuzil: function (v, p) { nz(0.14, 0.65 * v, 'lowpass', 2400, 0.8, null, 0, 0.14, p); osc('sine', 150, 45, 0.12, 0.45 * v, null, 0, p); },
    escopeta: function (v, p) { nz(0.45, 0.85 * v, 'lowpass', 1300, 0.6, null, 0, 0.45, p); osc('sine', 110, 35, 0.3, 0.7 * v, null, 0, p); nz(0.12, 0.3 * v, 'highpass', 3000, 0.5, null, now() + 0.02, 0.12, p); },
    precisao: function (v, p) {
      nz(0.22, 0.95 * v, 'lowpass', 4200, 0.9, null, 0, 0.22, p); osc('sine', 200, 40, 0.25, 0.6 * v, null, 0, p);
      var e = echo(0.35, 0.28); var t = now(); var s = ctx.createBufferSource(); s.buffer = noise; var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; var g = ctx.createGain();
      g.gain.setValueAtTime(0.4 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9); s.connect(f); f.connect(g); g.connect(e); s.start(t, Math.random()); s.stop(t + 1);
    }
  };
  var lastPick = {};
  // mine = tiro de quem está jogando aqui: mais alto e encorpado; o dos outros fica mais baixo, abafado de longe e vem do lado de onde saiu
  A.gun = function (kind, dist, pan, mine) {
    if (!A.ready()) return;
    var v = 1 / (1 + (dist || 0) * 0.1); if (v < 0.03) return;
    kind = GUN[kind] ? kind : 'fuzil';
    if (buf['tiro-' + kind + '-1']) {
      var d = dist || 0, near = Math.max(0, Math.min(1, 1 - d / 45)), far = 1 - near * 0.7, rate = rnd(0.95, 1.05);
      var loud = { pistola: 0.85, rajada: 0.8, fuzil: 0.95, escopeta: 1.0, precisao: 1.0 }[kind];
      var vv = mine ? loud * 1.15 : Math.min(0.6, 1.1 / (1 + d * 0.09)) * loud;
      var n = GUNN[kind] || 2, pick = 1 + Math.floor(Math.random() * n);
      if (pick === lastPick[kind] && n > 1) pick = pick % n + 1; lastPick[kind] = pick; // nunca o mesmo som duas vezes seguidas
      if (mine) { play('tiro-' + kind + '-' + pick, loud * 0.35, rate * 0.62, 0); osc('square', 2600, 1800, 0.012, 0.05); } // corpo grave + estalo curto do próprio tiro
      if (near > 0.02) play('tiro-' + kind + '-' + pick, vv * near, rate, pan);
      if (d > 8) play('tiro-' + kind + '-longe', vv * far * 0.9, rate, pan, Math.min(0.35, d / 340));
      return;
    }
    (GUN[kind] || GUN.fuzil)(v, pan || 0);
    if (dist > 25) nz(0.6, 0.12 * v, 'lowpass', 500, 0.5, null, now() + 0.12, 0.6); // estrondo ao longe
  };
  A.heart = function (v) { if (!A.ready()) return; var t = now(); osc('sine', 62, 40, 0.13, 0.5 * v, null, t); osc('sine', 58, 38, 0.12, 0.38 * v, null, t + 0.24); };
  A.swing = function (kind) { if (!A.ready()) return; var heavy = kind === 'taco' || kind === 'machadinha' || kind === 'foice'; nz(0.18, 0.35, 'bandpass', heavy ? 700 : 1600, 1.2, null, 0, 0.18); };
  A.meleeHit = function (kind) { if (!A.ready()) return; if (kind === 'taco') { osc('sine', 180, 60, 0.15, 0.5); nz(0.08, 0.4, 'lowpass', 900); } else { nz(0.1, 0.45, 'bandpass', 2400, 1.5); osc('square', 900, 500, 0.06, 0.08); } };
  // depois do tiro de quem está jogando aqui: bombeio, ferrolho e cápsula caindo no chão
  A.afterShot = function (kind) {
    if (!A.ready() || !buf.bombeio) return;
    if (kind === 'escopeta') { play('bombeio', 0.75, rnd(0.97, 1.03), 0, 0.22); if (Math.random() < 0.6) play('cartucho', 0.22, rnd(0.9, 1.1), rnd(-0.3, 0.3), 0.7); return; }
    if (kind === 'precisao') { play('ferrolho', 0.8, 1, 0, 0.35); play('capsula-1', 0.25, 0.9, 0.2, 0.75); return; }
    if (Math.random() < (kind === 'rajada' ? 0.25 : 0.45)) play('capsula-' + (Math.random() < 0.5 ? 1 : 2), 0.16, rnd(0.9, 1.15), rnd(0.1, 0.5), rnd(0.3, 0.55));
  };
  // falas em português (jogador e bots), sem repetir demais
  var lastSay = {}, lastAny = { v: -99, b: -99 };
  A.say = function (key, o) {
    if (!A.ready() || !VOZ[key]) return false;
    o = o || {};
    var t = now(), side = key.charAt(0), dist = o.dist || 0;
    if (t - (lastSay[key] || -99) < (o.gap || 6) || t - lastAny[side] < (side === 'b' ? 2.2 : 1.4)) return false;
    var v = (o.vol || 1) / (1 + dist * 0.08); if (v < 0.06) return false;
    var n = 1 + Math.floor(Math.random() * VOZ[key]), name = key + '-' + n;
    if (!buf[name]) return false;
    lastSay[key] = t; lastAny[side] = t;
    var src = play(name, v, o.pitch || (side === 'b' ? rnd(0.9, 1.02) : 1), o.pan || 0, 0, vox);
    if (src && dist > 12) { var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200; try { src.gain.disconnect(); src.gain.connect(f); f.connect(vox); } catch (e) { } }
    return true;
  };
  // vozes ao vivo: pedacinho de fala que veio do celular (mu-law 8 kHz em base64), tocado com cara de rádio
  A.decodeClip = function (b64) {
    if (!ctx) return null;
    try {
      var bin = atob(b64), n = Math.min(bin.length, 8000 * 3); if (n < 800) return null;
      var b = ctx.createBuffer(1, n, 8000), d = b.getChannelData(0);
      for (var i = 0; i < n; i++) { var c = bin.charCodeAt(i), sg = c & 0x80 ? -1 : 1, m = (c & 0x7f) / 127; d[i] = sg * (Math.pow(256, m) - 1) / 255; }
      return b;
    } catch (e) { return null; }
  };
  A.playClip = function (b, rate) {
    if (!A.ready() || !b) return;
    var s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate || 1;
    var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 280;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    var g = ctx.createGain(); g.gain.value = 1.1;
    s.connect(hp); hp.connect(lp); lp.connect(g); g.connect(vox || sfx); s.start(now() + 0.05);
    osc('square', 1600, 1600, 0.05, 0.05, vox || sfx, now()); osc('square', 1300, 1300, 0.05, 0.05, vox || sfx, now() + 0.07 + b.duration / (rate || 1)); // bipe de rádio
  };
  var dryLast = 0;
  A.dry = function () { // gatilho sem bala: um clique seco e baixo de metal, uma vez por aperto (no máximo 3 por segundo)
    if (!A.ready()) return; var t = now(); if (t - dryLast < 0.32) return; dryLast = t;
    if (buf['engatilha']) { play('engatilha', 0.22, 1.9, 0); return; }
    nz(0.012, 0.09, 'highpass', 3500, 0.7, null, t, 0.012); nz(0.02, 0.05, 'bandpass', 1300, 3, null, t + 0.018, 0.02);
  };
  A.reload = function (kind) {
    if (!A.ready()) return;
    if (buf['recarga-pente']) {
      if (kind === 'escopeta') { play('cartucho', 0.35, 1.3); play('engatilha', 0.5, 1, 0, 0.5); play('bombeio', 0.8, 1, 0, 1.1); }
      else play(kind === 'pistola' ? 'recarga-pistola' : 'recarga-pente', 0.85, kind === 'precisao' ? 0.85 : 1);
      return;
    } var t = now(); osc('square', 900, 500, 0.05, 0.08, null, t); osc('square', 700, 1300, 0.05, 0.09, null, t + 0.45); nz(0.05, 0.15, 'bandpass', 3000, 2, null, t + 0.5, 0.05); };
  A.swap = function () { if (A.ready()) { osc('square', 600, 900, 0.05, 0.06); nz(0.08, 0.1, 'bandpass', 2500, 2, null, now() + 0.05, 0.08); } };
  A.pickup = function () { if (!A.ready()) return; if (buf['ui-coleta']) { play('ui-coleta', 0.45, 1, 0); return; } osc('triangle', 660, 990, 0.08, 0.12); osc('triangle', 990, 1320, 0.1, 0.1, null, now() + 0.07); };
  A.snap = function () { if (!A.ready()) return; if (buf['engatilha']) play('engatilha', 0.35, 1.45, 0); osc('square', 1800, 1200, 0.025, 0.05); }; // peça encaixando na arma
  A.buy = function () { if (!A.ready()) return; if (buf['ui-compra']) play('ui-compra', 0.5, 1, 0); else A.ui(); };
  A.heal = function () { if (A.ready()) { osc('sine', 520, 780, 0.25, 0.12); osc('sine', 780, 1040, 0.25, 0.1, null, now() + 0.12); } };
  A.armor = function () { if (A.ready()) { nz(0.12, 0.3, 'bandpass', 1200, 1.5); osc('square', 300, 200, 0.12, 0.08); } };
  A.chestOpen = function (dist) { // baú abrindo: rangido da madeira, tampa batendo, brilho subindo (arpejo) e o som de item
    if (!A.ready()) return; var v = Math.max(0, 1 - (dist || 0) / 45); if (v <= 0.02) return; var t = now();
    nz(0.32, 0.16 * v, 'bandpass', 380, 3, null, t, 0.3); osc('sawtooth', 140, 95, 0.28, 0.035 * v, null, t);
    osc('sine', 110, 60, 0.18, 0.22 * v, null, t + 0.3); nz(0.08, 0.2 * v, 'lowpass', 700, 0.8, null, t + 0.3, 0.08);
    [784, 988, 1175, 1568].forEach(function (f, i) { osc('triangle', f, f, 0.22, 0.07 * v, null, t + 0.34 + i * 0.07); osc('sine', f * 2, f * 2, 0.15, 0.025 * v, null, t + 0.36 + i * 0.07); });
    nz(0.6, 0.05 * v, 'highpass', 6000, 0.7, null, t + 0.35, 0.6);
    if (buf['ui-coleta']) play('ui-coleta', 0.35 * v, 1.1, 0, 0.62);
  };
  A.chest = function () { if (A.ready()) { osc('sawtooth', 120, 260, 0.35, 0.08); osc('triangle', 880, 1760, 0.3, 0.08, null, now() + 0.2); } };
  A.hit = function () { if (!A.ready()) return; if (buf['ui-acerto']) play('ui-acerto', 0.4, 0.95 + Math.random() * 0.1, 0); else osc('square', 1400, 900, 0.04, 0.07); };
  A.head = function () { if (A.ready() && buf['ui-cabeca']) { play('ui-cabeca', 0.55, 1, 0); return; } if (A.ready()) { osc('square', 1800, 1500, 0.05, 0.09); osc('sine', 2600, 2600, 0.08, 0.06, null, now() + 0.03); } };
  A.kill = function () { if (A.ready()) { osc('sawtooth', 220, 90, 0.25, 0.08); osc('triangle', 660, 880, 0.12, 0.07, null, now() + 0.05); } };
  A.hurt = function () { if (A.ready()) { osc('sawtooth', 170, 70, 0.18, 0.1); nz(0.1, 0.2, 'lowpass', 600); } };
  A.levelUp = function () { if (!A.ready()) return; [523, 659, 784, 1047].forEach(function (f, i) { osc('triangle', f, f, 0.18, 0.12, null, now() + i * 0.09); }); };
  A.rocket = function (dist) { // disparo de bazuca: estouro grave e o chiado do foguete saindo
    if (!A.ready()) return; var v = Math.max(0.15, 1 - (dist || 0) / 90), t = now();
    osc('sine', 120, 40, 0.35, 0.5 * v, null, t); nz(0.25, 0.45 * v, 'lowpass', 900, 0.8, null, t, 0.25); nz(0.9, 0.22 * v, 'bandpass', 2400, 1.2, null, t + 0.05, 0.9);
  };
  A.promote = function () {
    if (!A.ready()) return; var t = now(), bus = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; bus.gain.value = 0.9; bus.connect(lp); lp.connect(sfx);
    var e = echo(0.28, 0.16, sfx); bus.connect(e);
    function brass(f, t0, d, v) { [0, 4, -4].forEach(function (dt) { var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = dt; g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(v, t0 + 0.04); g.gain.setValueAtTime(v * 0.8, t0 + d * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d); o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + d + 0.05); }); }
    [[392, 0, 0.16], [523, 0.15, 0.16], [659, 0.3, 0.16], [784, 0.45, 0.9]].forEach(function (n) { brass(n[0], t + n[1], n[2] + 0.05, 0.05); brass(n[0] / 2, t + n[1], n[2] + 0.05, 0.03); });
    [523, 659, 784, 1047].forEach(function (f) { brass(f, t + 0.6, 1.1, 0.03); });
    nz(0.5, 0.12, 'highpass', 5000, 0.7, null, t + 0.6, 0.5); // prato
    osc('sine', 80, 45, 0.5, 0.25, null, t + 0.6); // bumbo
  };
  A.ui = function () { if (A.ready()) osc('triangle', 700, 900, 0.06, 0.08); };
  // gás: tosse curta, respiração difícil e bip da contagem
  A.cough = function (vol) {
    if (!A.ready()) return; var v = vol || 1, t = now(), n = 2 + Math.floor(Math.random() * 2);
    for (var i = 0; i < n; i++) { var ti = t + i * (0.2 + Math.random() * 0.08), f = 650 + Math.random() * 250;
      nz(0.15, 0.32 * v, 'bandpass', f, 1.3, null, ti, 0.15); osc('sawtooth', 190 - i * 15, 120, 0.12, 0.035 * v, null, ti); }
  };
  A.gasBreath = function (vol) { if (A.ready()) nz(0.7, 0.07 * (vol || 1), 'bandpass', 1700, 2.5, null, now(), 0.7); };
  A.breathIn = function () { if (A.ready()) { nz(0.55, 0.06, 'bandpass', 900, 0.9, null, now(), 0.45); } }; // sniper: puxa o ar e segura
  A.breathOut = function () { if (A.ready()) { nz(0.9, 0.09, 'bandpass', 600, 0.8, null, now(), 0.85); } }; // solta o ar, ofegante
  A.tick = function (hi) { if (A.ready()) osc('square', hi ? 1320 : 990, hi ? 1320 : 990, 0.07, 0.07); };
  A.alarm = function () { if (!A.ready()) return; for (var i = 0; i < 3; i++) osc('square', 520, 380, 0.22, 0.07, null, now() + i * 0.3); };
  A.jump = function () { if (A.ready()) { nz(1.2, 0.25, 'lowpass', 900, 0.6, null, 0, 1.2); osc('sine', 300, 120, 0.5, 0.05); } };
  A.land = function () { if (A.ready()) { nz(0.2, 0.3, 'lowpass', 500); osc('sine', 90, 40, 0.2, 0.25); } };
  A.chute = function () { if (A.ready()) { nz(0.5, 0.3, 'bandpass', 700, 0.8, null, 0, 0.5); } };
  A.pin = function () { if (A.ready()) { osc('square', 2200, 1800, 0.03, 0.06); osc('square', 1600, 1600, 0.02, 0.05, null, now() + 0.12); } };
  A.bounce = function (dist) { if (A.ready()) osc('square', 900, 600, 0.04, 0.08 / (1 + dist * 0.1)); };
  A.explosion = function (dist, pan) {
    if (!A.ready()) return;
    var v = 1 / (1 + (dist || 0) * 0.06), t = now() + Math.min(0.4, (dist || 0) / 340);
    osc('sine', 120, 28, 1.1, 0.95 * v, null, t, pan); nz(1.4, 0.9 * v, 'lowpass', 1800, 0.6, null, t, 1.4, pan);
    nz(0.4, 0.5 * v, 'highpass', 2500, 0.5, null, t + 0.05, 0.4, pan);
    for (var i = 0; i < 4; i++) nz(0.08, 0.15 * v, 'bandpass', 2000 + Math.random() * 2000, 3, null, t + 0.3 + Math.random() * 0.6, 0.08);
  };
  // passos: grama, terra/cascalho, madeira/concreto, água
  // passos: curtos e suaves, com tom, volume e lado variando a cada passo (sem chiado contínuo)
  function softBurst(t, vol, f, q, att, dec, pan) {
    var s0 = ctx.createBufferSource(); s0.buffer = noise;
    var bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(9000, f * 2.2);
    var g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec);
    s0.connect(bp); bp.connect(lp); lp.connect(g); var o = g;
    if (ctx.createStereoPanner) { var pn = ctx.createStereoPanner(); pn.pan.value = pan; g.connect(pn); o = pn; }
    o.connect(stepBus || sfx); s0.start(t, Math.random() * 1.8); s0.stop(t + att + dec + 0.05);
  }
  function thump(t, vol, f, dec) { var o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.55, t + dec); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dec); o.connect(g); g.connect(stepBus || sfx); o.start(t); o.stop(t + dec + 0.02); }
  var stepSide = 1;
  A.step = function (surf, vol) {
    if (!A.ready()) return;
    vol = (vol || 1) * (0.75 + Math.random() * 0.35); stepSide = -stepSide;
    var ps = surf === 'hard' ? 'concreto' : surf === 'gravel' ? 'areia' : surf === 'wood' ? 'madeira' : surf === 'metal' ? 'metal' : surf === 'water' ? null : 'grama';
    if (ps && buf['passo-' + ps + '-1']) { play('passo-' + ps + '-' + (1 + Math.floor(Math.random() * 3)), 0.32 * vol, 0.92 + Math.random() * 0.16, stepSide * 0.08, 0, stepBus); return; }
    var t = now() + Math.random() * 0.01, pan = stepSide * (0.06 + Math.random() * 0.06), r = function (a, b) { return a + Math.random() * (b - a); };
    if (surf === 'water') { softBurst(t, 0.07 * vol, r(700, 1100), 0.8, 0.01, 0.16, pan); softBurst(t + 0.05, 0.04 * vol, r(1800, 2600), 1.2, 0.01, 0.1, pan); }
    else if (surf === 'hard') { thump(t, 0.07 * vol, r(95, 120), 0.07); softBurst(t, 0.035 * vol, r(1600, 2300), 1.6, 0.002, 0.035, pan); softBurst(t + 0.07, 0.02 * vol, r(2500, 3300), 2, 0.002, 0.025, pan); }
    else if (surf === 'gravel') { thump(t, 0.035 * vol, r(80, 100), 0.06); for (var i = 0; i < 4; i++) softBurst(t + i * r(0.012, 0.026), r(0.012, 0.022) * vol, r(2600, 4200), 1.4, 0.002, r(0.02, 0.035), pan); }
    else { // grama: só um toque abafado e um leve roçar, bem baixo
      thump(t, 0.04 * vol, r(62, 78), 0.07);
      softBurst(t + 0.005, r(0.007, 0.012) * vol, r(700, 1100), 0.7, 0.02, r(0.05, 0.07), pan);
    }
  };
  // avião: ronco contínuo
  var planeNode = null;
  A.plane = function (on) {
    if (!ctx) return;
    if (on && !planeNode) {
      var o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = 58; o2.type = 'sawtooth'; o2.frequency.value = 61; f.type = 'lowpass'; f.frequency.value = 420;
      lfo.frequency.value = 9; lg.gain.value = 0.04; lfo.connect(lg); lg.connect(g.gain);
      g.gain.value = 0.08; o.connect(f); o2.connect(f); f.connect(g); g.connect(sfx);
      o.start(); o2.start(); lfo.start(); planeNode = { o: o, o2: o2, lfo: lfo, g: g };
    } else if (!on && planeNode) {
      var n = planeNode; planeNode = null; n.g.gain.setTargetAtTime(0, now(), 0.4);
      setTimeout(function () { try { n.o.stop(); n.o2.stop(); n.lfo.stop(); } catch (e) { } }, 2000);
    }
  };

  var eng = null;
  // motor dos carros: gravação real (Oculus Audio Pack, CC BY 4.0) em loop, mais aguda com a velocidade
  var engS = null, rotS = null;
  A.engine = function (on, k, type) {
    if (!ctx) return;
    if (buf['motor-carro']) {
      if (eng) { eng.g.gain.setTargetAtTime(0, now(), 0.1); }
      var car = on && type !== 'heli';
      if (car && !engS) engS = play('motor-carro', 0, 1, 0, 0, sfx, true);
      if (!engS) return;
      if (!car) { var es = engS; engS = null; es.gain.gain.setTargetAtTime(0, now(), 0.15); setTimeout(function () { try { es.src.stop(); } catch (e) { } }, 900); return; }
      var heavy = type === 'caminhao' || type === 'trator', light = type === 'moto' || type === 'quadri';
      engS.src.playbackRate.setTargetAtTime((heavy ? 0.7 : light ? 1.25 : 0.9) + k * (light ? 0.9 : 0.65), now(), 0.12);
      engS.gain.gain.setTargetAtTime(0.32 + k * 0.25, now(), 0.12);
      return;
    }
    if (on && !eng) {
      var o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 600; g.gain.value = 0;
      o.connect(f); o2.connect(f); f.connect(g); g.connect(sfx); o.start(); o2.start(); eng = { o: o, o2: o2, g: g, f: f };
    }
    if (!eng) return;
    if (!on) { eng.g.gain.setTargetAtTime(0, now(), 0.2); return; }
    var base = type === 'moto' || type === 'quadri' ? 70 : type === 'caminhao' || type === 'trator' ? 32 : 45;
    eng.o.frequency.setTargetAtTime(base + k * base * 1.6, now(), 0.1); eng.o2.frequency.setTargetAtTime((base + k * base * 1.6) / 2, now(), 0.1);
    eng.f.frequency.setTargetAtTime(400 + k * 900, now(), 0.1); eng.g.gain.setTargetAtTime(0.07 + k * 0.05, now(), 0.1);
  };
  // hélice do helicóptero: gravação real de ventilador (Oculus Audio Pack, CC BY 4.0) com o "tuc-tuc" do rotor; volume pela distância
  A.rotor = function (vol, rate) {
    if (!ctx || !buf['helice']) return;
    if (vol > 0.01 && !rotS) rotS = play('helice', 0, 1, 0, 0, sfx, true);
    if (!rotS) return;
    if (vol <= 0.01) { var rs = rotS; rotS = null; rs.gain.gain.setTargetAtTime(0, now(), 0.3); setTimeout(function () { try { rs.src.stop(); } catch (e) { } }, 1600); return; }
    rotS.gain.gain.setTargetAtTime(Math.min(0.9, vol), now(), 0.2); rotS.src.playbackRate.setTargetAtTime(rate || 1, now(), 0.3);
  };
  // ---- ambiente: vento, pássaros, artilharia distante, chuva, trovão ----
  function startWind() {
    var s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    windGain = ctx.createGain(); windGain.gain.value = 0.09;
    var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.05; lfo.connect(lg); lg.connect(windGain.gain); lfo.start();
    s.connect(f); f.connect(windGain); windGain.connect(amb); s.start();
  }
  // chuva: gravação real em loop (fora e dentro de casa), volume baixo; sem o arquivo, chuva sintética bem baixinha
  var rainIn = null, rainK = 0;
  function rainLoop(name, vol, cb) { var go = function () { if (!buf[name] || !rainGain) return cb(null); var s = ctx.createBufferSource(); s.buffer = buf[name]; s.loop = true; var g = ctx.createGain(); g.gain.value = vol; s.connect(g); g.connect(rainGain); s.start(); cb({ s: s, g: g }); }; if (buf[name]) go(); else loadOne(name, go); }
  A.setRain = function (on) {
    if (!ctx) return;
    if (on && !rainGain) {
      rainGain = ctx.createGain(); rainGain.gain.value = 0; rainGain.gain.setTargetAtTime(0.5, now(), 2); rainGain.connect(amb); rainGain.parts = [];
      var rg = rainGain;
      rainLoop('chuva', 1, function (a) {
        if (rg !== rainGain) { if (a) try { a.s.stop(); } catch (e) { } return; }
        if (a) { rg.parts.push(a); rg.out = a; rainLoop('chuva-dentro', 0, function (b) { if (b) { rg.parts.push(b); rg.inn = b; A.rainIndoor(rainK); } }); return; }
        var s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; // reserva: sem o arquivo
        var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; var g = ctx.createGain(); g.gain.value = 0.25;
        s.connect(f); f.connect(g); g.connect(rg); s.start(); rg.parts.push({ s: s, g: g });
      });
    } else if (!on && rainGain) { var g = rainGain; rainGain = null; g.gain.setTargetAtTime(0, now(), 1); setTimeout(function () { (g.parts || []).forEach(function (q) { try { q.s.stop(); } catch (e) { } }); }, 4000); }
  };
  A.rainIndoor = function (k) { rainK = k; if (!rainGain || !rainGain.out) return; rainGain.out.g.gain.setTargetAtTime(1 - k * 0.85, now(), 0.4); if (rainGain.inn) rainGain.inn.g.gain.setTargetAtTime(k * 0.9, now(), 0.4); };
  A.thunder = function (dist) {
    if (!A.ready()) return;
    var t = now() + clamp(dist / 340, 0.2, 3), v = 1 / (1 + dist / 60);
    nz(4, 0.9 * v, 'lowpass', 260, 0.5, amb, t, 4); osc('sine', 60, 25, 3, 0.5 * v, amb, t);
    nz(0.5, 0.4 * v, 'lowpass', 1600, 0.5, amb, t, 0.5);
  };
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  var ambT = 0;
  A.ambience = function (dt, rain) {
    if (!A.ready()) return;
    ambT -= dt;
    if (ambT > 0) return;
    ambT = 3 + Math.random() * 6;
    if (!rain && Math.random() < 0.55) { // pássaros
      var f = 2400 + Math.random() * 1600, t = now(), pan = Math.random() * 2 - 1;
      for (var i = 0; i < 2 + Math.floor(Math.random() * 3); i++) osc('sine', f, f * 1.25, 0.07, 0.035, amb, t + i * 0.12, pan);
    } else if (Math.random() < 0.6) { // artilharia distante
      var t2 = now(); osc('sine', 70, 30, 1.6, 0.18, amb, t2); nz(2, 0.15, 'lowpass', 300, 0.5, amb, t2, 2);
    }
  };

  // ---- música: marcha tensa feita de sintetizador ----
  var seq = null, mode = 'calm';
  // músicas em rodízio: toca uma inteira e passa para a próxima; só a que está tocando fica na memória
  // menu: as músicas animadas; partida: só trilha de guerra gravada (musica-guerra-N.mp3); sem ela, a partida fica só com os sons do campo
  var MENU_LIST = ['musica-partida', 'musica-2', 'musica-3', 'musica-4'], WAR_LIST = []; // só as que existem (o manifesto da versão de casa lista os arquivos): sem pedir arquivo que não existe
  try { if (window.PDB && window.PDB.LOCAL) { var mx = new XMLHttpRequest(); mx.open('GET', 'manifest.json', true); mx.onload = function () { try { var mf = JSON.parse(mx.responseText); Object.keys(mf.files || {}).sort().forEach(function (f) { var m = /^(musica-guerra-\d+)\.mp3$/.exec(f); if (m) WAR_LIST.push(m[1]); }); } catch (e) { } }; mx.send(); } } catch (e) { }
  var noFile = {}, MUSIC_LIST = MENU_LIST, musIdx = 0, trk = null, musLevel = 1, musBusy = false, musTried = 0, musList = 'menu';
  function playMusicIdx(i) {
    if (musBusy || !ctx || !MUSIC_LIST.length) return; musBusy = true;
    var name = MUSIC_LIST[i % MUSIC_LIST.length];
    var go = function () {
      musBusy = false;
      if (!buf[name]) { if (WAR_LIST.indexOf(name) >= 0) noFile[name] = 1; musTried++; if (musTried < MUSIC_LIST.length) { musIdx = (i + 1) % MUSIC_LIST.length; playMusicIdx(musIdx); } return; }
      if (MUSIC_LIST.indexOf(name) < 0) return; // trocou de lista enquanto carregava
      musTried = 0;
      var old = trk; if (old) { old.gain.gain.setTargetAtTime(0.0001, now(), 0.6); setTimeout(function () { try { old.src.stop(); } catch (e) { } }, 3000); }
      trk = play(name, 0.0001, 1, 0, 0, mus, false); if (!trk) return;
      trk.gain.gain.setTargetAtTime(musLevel, now() + 0.1, 0.9);
      var me = trk;
      me.src.onended = function () { if (trk === me) { delete buf[name]; trk = null; musIdx = (i + 1) % MUSIC_LIST.length; playMusicIdx(musIdx); } };
      MUSIC_LIST.forEach(function (n) { if (n !== name) delete buf[n]; }); // libera a memória das outras
    };
    if (buf[name]) go(); else if (noFile[name]) { musBusy = false; musTried++; if (musTried < MUSIC_LIST.length) { musIdx = (i + 1) % MUSIC_LIST.length; playMusicIdx(musIdx); } } else loadOne(name, go);
  }
  A.nextMusic = function () { if (trk) { try { trk.src.stop(); } catch (e) { } } };
  A.musicMode = function (m) {
    var want = m === 'menu' ? 'menu' : 'war';
    if (want !== musList && seq === 'files') {
      MUSIC_LIST.forEach(function (n) { delete buf[n]; }); musList = want; MUSIC_LIST = want === 'menu' ? MENU_LIST : WAR_LIST; musIdx = 0; musTried = 0;
      var old = trk; trk = null; if (old) { old.gain.gain.setTargetAtTime(0.0001, now(), 0.5); setTimeout(function () { try { old.src.stop(); } catch (e) { } }, 2500); }
    }
    mode = m === 'menu' || m === 'final' ? (m === 'final' ? 'fight' : 'calm') : m;
    musLevel = m === 'menu' ? 0.9 : m === 'calm' ? 1.0 : 1.25;
    if (seq === 'files') { if (trk) trk.gain.gain.setTargetAtTime(musLevel, now(), 0.8); else if (!musBusy && musTried === 0) playMusicIdx(musIdx); return; }
    if (buf['musica-partida'] || !seq) {
      if (buf['musica-partida']) { if (seq) clearInterval(seq); seq = 'files'; playMusicIdx(0); return; }
    }
    if (!seq && ctx && musFailed) startMusic();
  };
  function startMusic() {
    var bpm = 92, beat = 60 / bpm, step = beat / 2, next = now() + 0.1, i = 0;
    var scale = [0, 3, 5, 7, 8, 10, 12], root = 55; // lá menor
    var prog = [0, 0, 5, 3, 0, 0, 8, 7];
    seq = setInterval(function () {
      if (!ctx || mus.gain.value < 0.001 && !A.music) { next = now() + 0.1; return; }
      while (next < now() + 0.25) {
        var bar = Math.floor(i / 16) % prog.length, pos = i % 16, chord = root * Math.pow(2, prog[bar] / 12);
        var tense = mode === 'fight';
        // baixo
        if (pos % 4 === 0 || (tense && pos % 2 === 0)) osc('triangle', chord / 2, chord / 2, step * 1.8, tense ? 0.32 : 0.22, mus, next);
        // caixa de marcha
        if (tense ? (pos % 4 === 2 || pos === 15 || pos === 13) : pos % 8 === 4) nz(0.12, tense ? 0.32 : 0.16, 'highpass', 1800, 0.7, mus, next, 0.12);
        if (pos % 8 === 0) { osc('sine', 80, 40, 0.3, tense ? 0.45 : 0.25, mus, next); }
        // pad
        if (pos === 0) { [0, 3, 7].forEach(function (n) { var f = chord * Math.pow(2, n / 12) * 2; osc('sawtooth', f, f, beat * 7.5, 0.025, mus, next); }); }
        // melodia esparsa
        if (pos % 4 === 3 && Math.random() < (tense ? 0.4 : 0.25)) { var n2 = scale[Math.floor(Math.random() * scale.length)]; osc('square', chord * 2 * Math.pow(2, n2 / 12), chord * 2 * Math.pow(2, n2 / 12), step * 1.5, 0.03, mus, next); }
        next += step; i++;
      }
    }, 90);
  }
})();
