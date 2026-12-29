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
  var fxBus = null, stepBus = null;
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
  A.gun = function (kind, dist, pan) {
    if (!A.ready()) return;
    var v = 1 / (1 + (dist || 0) * 0.1); if (v < 0.03) return;
    (GUN[kind] || GUN.fuzil)(v, pan || 0);
    if (dist > 25) nz(0.6, 0.12 * v, 'lowpass', 500, 0.5, null, now() + 0.12, 0.6); // estrondo ao longe
  };
  A.swing = function (kind) { if (!A.ready()) return; var heavy = kind === 'taco' || kind === 'machadinha' || kind === 'foice'; nz(0.18, 0.35, 'bandpass', heavy ? 700 : 1600, 1.2, null, 0, 0.18); };
  A.meleeHit = function (kind) { if (!A.ready()) return; if (kind === 'taco') { osc('sine', 180, 60, 0.15, 0.5); nz(0.08, 0.4, 'lowpass', 900); } else { nz(0.1, 0.45, 'bandpass', 2400, 1.5); osc('square', 900, 500, 0.06, 0.08); } };
  A.dry = function () { if (A.ready()) osc('square', 1800, 1400, 0.03, 0.08); };
  A.reload = function () { if (!A.ready()) return; var t = now(); osc('square', 900, 500, 0.05, 0.08, null, t); osc('square', 700, 1300, 0.05, 0.09, null, t + 0.45); nz(0.05, 0.15, 'bandpass', 3000, 2, null, t + 0.5, 0.05); };
  A.swap = function () { if (A.ready()) { osc('square', 600, 900, 0.05, 0.06); nz(0.08, 0.1, 'bandpass', 2500, 2, null, now() + 0.05, 0.08); } };
  A.pickup = function () { if (A.ready()) { osc('triangle', 660, 990, 0.08, 0.12); osc('triangle', 990, 1320, 0.1, 0.1, null, now() + 0.07); } };
  A.heal = function () { if (A.ready()) { osc('sine', 520, 780, 0.25, 0.12); osc('sine', 780, 1040, 0.25, 0.1, null, now() + 0.12); } };
  A.armor = function () { if (A.ready()) { nz(0.12, 0.3, 'bandpass', 1200, 1.5); osc('square', 300, 200, 0.12, 0.08); } };
  A.chest = function () { if (A.ready()) { osc('sawtooth', 120, 260, 0.35, 0.08); osc('triangle', 880, 1760, 0.3, 0.08, null, now() + 0.2); } };
  A.hit = function () { if (A.ready()) osc('square', 1400, 900, 0.04, 0.07); };
  A.head = function () { if (A.ready()) { osc('square', 1800, 1500, 0.05, 0.09); osc('sine', 2600, 2600, 0.08, 0.06, null, now() + 0.03); } };
  A.kill = function () { if (A.ready()) { osc('sawtooth', 220, 90, 0.25, 0.08); osc('triangle', 660, 880, 0.12, 0.07, null, now() + 0.05); } };
  A.hurt = function () { if (A.ready()) { osc('sawtooth', 170, 70, 0.18, 0.1); nz(0.1, 0.2, 'lowpass', 600); } };
  A.levelUp = function () { if (!A.ready()) return; [523, 659, 784, 1047].forEach(function (f, i) { osc('triangle', f, f, 0.18, 0.12, null, now() + i * 0.09); }); };
  A.ui = function () { if (A.ready()) osc('triangle', 700, 900, 0.06, 0.08); };
  // gás: tosse curta, respiração difícil e bip da contagem
  A.cough = function (vol) {
    if (!A.ready()) return; var v = vol || 1, t = now(), n = 2 + Math.floor(Math.random() * 2);
    for (var i = 0; i < n; i++) { var ti = t + i * (0.2 + Math.random() * 0.08), f = 650 + Math.random() * 250;
      nz(0.15, 0.32 * v, 'bandpass', f, 1.3, null, ti, 0.15); osc('sawtooth', 190 - i * 15, 120, 0.12, 0.035 * v, null, ti); }
  };
  A.gasBreath = function (vol) { if (A.ready()) nz(0.7, 0.07 * (vol || 1), 'bandpass', 1700, 2.5, null, now(), 0.7); };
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
  A.engine = function (on, k, type) {
    if (!ctx) return;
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
  // ---- ambiente: vento, pássaros, artilharia distante, chuva, trovão ----
  function startWind() {
    var s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    windGain = ctx.createGain(); windGain.gain.value = 0.09;
    var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 0.05; lfo.connect(lg); lg.connect(windGain.gain); lfo.start();
    s.connect(f); f.connect(windGain); windGain.connect(amb); s.start();
  }
  A.setRain = function (on) {
    if (!ctx) return;
    if (on && !rainGain) {
      var s = ctx.createBufferSource(); s.buffer = noise; s.loop = true;
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2400; f.Q.value = 0.4;
      var f2 = ctx.createBiquadFilter(); f2.type = 'highpass'; f2.frequency.value = 500;
      rainGain = ctx.createGain(); rainGain.gain.value = 0; rainGain.gain.setTargetAtTime(0.32, now(), 1.5);
      s.connect(f); f.connect(f2); f2.connect(rainGain); rainGain.connect(amb); s.start(); rainGain.src = s;
    } else if (!on && rainGain) { var g = rainGain; rainGain = null; g.gain.setTargetAtTime(0, now(), 1); setTimeout(function () { try { g.src.stop(); } catch (e) { } }, 4000); }
  };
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
  A.musicMode = function (m) { mode = m; if (!seq && ctx) startMusic(); };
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
