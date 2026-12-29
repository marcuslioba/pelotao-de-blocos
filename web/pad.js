/* Pelotão de Blocos — celular como controle da TV */
(function () {
  'use strict';
  var P = window.PDB;
  if (!P.isPad()) return;
  var $ = function (id) { return document.getElementById(id); };
  $('pad').hidden = false;
  document.title = 'Controle — Pelotão de Blocos';

  var code = P.hashCode() || (P.validCode(P.store.get('pdb-padcode')) ? P.store.get('pdb-padcode') : '');
  var myId = P.myId();
  var name = P.cleanName(P.store.get('pdb-name') || '');
  $('pname').value = name;
  $('pcodebox').hidden = false; $('pcode').value = code || '';
  P.store.set('pdb-padmode', '1'); // ícone na Tela de Início volta sempre para o controle
  $('pmenu').addEventListener('click', function () { P.store.set('pdb-padmode', '0'); try { history.replaceState(null, '', location.pathname + location.search + '#menu'); } catch (e) { location.hash = '#menu'; } location.reload(); });
  // ler o QR da TV com a câmera (foto), funciona também sem https e no app da Tela de Início
  function loadJsQR(cb) { if (window.jsQR) return cb(); var sc = document.createElement('script'); sc.src = 'jsqr.js'; sc.onload = cb; sc.onerror = function () { $('pjmsg').textContent = 'Não consegui abrir o leitor de QR. Digite o código da TV.'; }; document.head.appendChild(sc); }
  $('pscan').addEventListener('click', function () { $('pjmsg').textContent = ''; $('pqrfile').value = ''; $('pqrfile').click(); });
  $('pqrfile').addEventListener('change', function () {
    var f = $('pqrfile').files && $('pqrfile').files[0]; if (!f) return;
    $('pjmsg').textContent = 'Lendo o QR Code…';
    loadJsQR(function () {
      var img = new Image(), url = URL.createObjectURL(f);
      img.onload = function () {
        var found = null;
        [1400, 900, 600].some(function (mx) {
          var k = Math.min(1, mx / Math.max(img.width, img.height)), cv = document.createElement('canvas');
          cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
          var g = cv.getContext('2d'); g.drawImage(img, 0, 0, cv.width, cv.height);
          var d = g.getImageData(0, 0, cv.width, cv.height), r = window.jsQR(d.data, cv.width, cv.height);
          if (r && r.data) { var m = /controle-([a-z0-9]{4})/i.exec(r.data) || /^([A-Za-z0-9]{4})$/.exec(r.data); if (m) found = m[1].toUpperCase(); }
          return !!found;
        });
        URL.revokeObjectURL(url);
        if (found && P.validCode(found)) { $('pcode').value = found; $('pjmsg').textContent = 'Código ' + found + ' lido. Entrando…'; $('pgo').click(); }
        else $('pjmsg').textContent = 'Não achei o QR Code na foto. Chegue mais perto da TV e tente de novo, ou digite o código.';
      };
      img.onerror = function () { $('pjmsg').textContent = 'Não consegui abrir a foto. Digite o código da TV.'; };
      img.src = url;
    });
  });

  var room = null, joined = false, joinedAt = 0, dirty = true, lastSend = 0;
  var ctl = new P.Controls($('pctl'), { top: 0, onChange: function () { dirty = true; } });
  if (P.isIOS && !navigator.standalone && $('pios')) $('pios').hidden = false;
  $('pammo').hidden = true;
  function markLook() {
    var sz = P.store.get('pdb-bsize') || 'm', lf = P.store.get('pdb-lefty') === '1';
    Array.prototype.forEach.call(document.querySelectorAll('#pset .bsz'), function (b) { b.classList.toggle('sel', b.getAttribute('data-s') === sz); });
    Array.prototype.forEach.call(document.querySelectorAll('#pset .lefty'), function (c) { c.checked = lf; });
  }
  Array.prototype.forEach.call(document.querySelectorAll('#pset .bsz'), function (b) { b.addEventListener('click', function () { P.store.set('pdb-bsize', b.getAttribute('data-s')); ctl.applyLook(); markLook(); }); });
  Array.prototype.forEach.call(document.querySelectorAll('#pset .lefty'), function (c) { c.addEventListener('change', function () { P.store.set('pdb-lefty', c.checked ? '1' : '0'); ctl.applyLook(); markLook(); }); });
  markLook();
  Array.prototype.forEach.call(document.querySelectorAll('#pset .tapfire'), function (c) { c.checked = ctl.tapFire; c.addEventListener('change', function () { ctl.setTapFire(c.checked); }); });
  Array.prototype.forEach.call(document.querySelectorAll('#pset .autofire'), function (c) { c.checked = P.store.get('pdb-autofire') !== '0'; c.addEventListener('change', function () { P.store.set('pdb-autofire', c.checked ? '1' : '0'); dirty = true; }); });
  Array.prototype.forEach.call(document.querySelectorAll('#pset .bedit'), function (b) { b.addEventListener('click', function () { $('pset').hidden = true; ctl.edit(true); }); });
  var st = ctl.st; window.__padSt = st;
  // ---- vozes ao vivo: escuta o microfone e manda pedacinhos de fala para a TV repetir (só na memória) ----
  var mic = window.__padMic = { on: false, ctx: null, stream: null, rec: null, quiet: 0, seq: 0, out: null, outT: 0, last: 0 };
  var tvState = '';
  function micMsg(t) { if ($('pmicmsg')) $('pmicmsg').textContent = t; }
  function micStop() {
    mic.on = false; mic.rec = null; dirty = true;
    try { if (mic.stream) mic.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
    try { if (mic.ctx) mic.ctx.close(); } catch (e) { }
    mic.stream = null; mic.ctx = null; if ($('pmicdot')) $('pmicdot').hidden = true;
  }
  function micStart() {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      var hp = 0; try { var xr = new XMLHttpRequest(); xr.open('GET', '/https', false); xr.send(); hp = +xr.responseText || 0; } catch (e) { }
      if (hp) { micMsg('O celular só libera o microfone no endereço seguro. Abrindo… Se aparecer um aviso, toque em Mostrar detalhes e depois em Visitar site.'); setTimeout(function () { location.href = 'https://' + location.hostname + ':' + hp + '/#controle' + (code ? '-' + code.toLowerCase() : ''); }, 1800); }
      else micMsg('Este aparelho não libera o microfone neste endereço.');
      Array.prototype.forEach.call(document.querySelectorAll('#pset .vmic'), function (c) { c.checked = false; });
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (stream) {
      mic.stream = stream; mic.on = true; dirty = true; micMsg('Microfone ligado. Nada é gravado em arquivo: a TV guarda só durante a partida.');
      if ($('pmicdot')) $('pmicdot').hidden = false;
      var AC = window.AudioContext || window.webkitAudioContext; mic.ctx = new AC();
      var src = mic.ctx.createMediaStreamSource(stream), proc = mic.ctx.createScriptProcessor(2048, 1, 1), sr = mic.ctx.sampleRate;
      proc.onaudioprocess = function (ev) {
        if (!mic.on || tvState !== 'play') { mic.rec = null; return; }
        var d = ev.inputBuffer.getChannelData(0), sum = 0; for (var i = 0; i < d.length; i++) sum += d[i] * d[i];
        var rms = Math.sqrt(sum / d.length), dur = d.length / sr;
        if (!mic.rec) { if (rms > 0.03 && Date.now() - mic.last > 5000) mic.rec = { parts: [new Float32Array(d)], t: dur, quiet: 0 }; return; }
        mic.rec.parts.push(new Float32Array(d)); mic.rec.t += dur; mic.rec.quiet = rms < 0.015 ? mic.rec.quiet + dur : 0;
        if (mic.rec.quiet > 0.45 || mic.rec.t > 2.4) { var r = mic.rec; mic.rec = null; if (r.t > 0.6) sendClip(r.parts, sr); }
      };
      src.connect(proc); proc.connect(mic.ctx.destination);
    }).catch(function () { micMsg('O microfone não foi liberado. Confira a permissão do navegador.'); Array.prototype.forEach.call(document.querySelectorAll('#pset .vmic'), function (c) { c.checked = false; }); });
  }
  function sendClip(parts, sr) {
    var n = 0; parts.forEach(function (a) { n += a.length; });
    var ratio = sr / 8000, outN = Math.floor(n / ratio), bytes = new Uint8Array(outN), all = new Float32Array(n), o = 0;
    parts.forEach(function (a) { all.set(a, o); o += a.length; });
    var peak = 0.001; for (var i = 0; i < n; i++) peak = Math.max(peak, Math.abs(all[i]));
    for (var j = 0; j < outN; j++) {
      var a0 = Math.floor(j * ratio), a1 = Math.min(n, Math.floor((j + 1) * ratio)), acc = 0; for (var k2 = a0; k2 < a1; k2++) acc += all[k2];
      var x = Math.max(-1, Math.min(1, acc / Math.max(1, a1 - a0) / peak * 0.9)), sg = x < 0 ? 0x80 : 0; x = Math.abs(x);
      var m = Math.log(1 + 255 * x) / Math.log(256); bytes[j] = sg | Math.min(127, Math.round(m * 127)); // mu-law simples
    }
    var bin = ''; for (var b = 0; b < bytes.length; b++) bin += String.fromCharCode(bytes[b]);
    mic.out = { s: ++mic.seq, d: btoa(bin) }; mic.outT = Date.now(); mic.last = Date.now(); dirty = true;
  }
  Array.prototype.forEach.call(document.querySelectorAll('#pset .vmic'), function (c) { c.addEventListener('change', function () { if (c.checked) micStart(); else { micStop(); micMsg(''); } }); });
  if ($('pleave')) $('pleave').addEventListener('click', function () { try { history.replaceState(null, '', location.pathname + location.search + '#controle'); } catch (e) { } location.reload(); });
  if ($('pchange')) $('pchange').addEventListener('click', function () { try { if (room) room.leave(); } catch (e) { } room = null; joined = false; $('plobby').hidden = true; $('pjoin').hidden = false; $('pgo').disabled = false; $('pjmsg').textContent = 'Digite o código que aparece na TV agora, ou leia o QR Code.'; $('pcode').focus(); });
  $('psens').value = ctl.sens; $('pinv').checked = ctl.inv;
  $('psens').addEventListener('input', function () { ctl.setSens($('psens').value); });
  $('pinv').addEventListener('change', function () { ctl.setInv($('pinv').checked); });

  function send(now) {
    if (!room || !joined) return;
    if (!dirty && now - lastSend < 2000) return;
    dirty = false; lastSend = now;
    var pr = { pad: code, id: myId, n: name, af: P.store.get('pdb-autofire') === '0' ? 0 : 1, mx: st.mx, my: st.my, yaw: st.yaw, pit: st.pit, f: st.f, s: st.s, j: st.j, r: st.r, i: st.i, ih: st.ih, w: st.w, a: st.a, gr: st.n, c: st.c, sp: st.sp, mm: st.mm, gt: st.gt, wb: st.wb, ga: st.ga ? 1 : 0, mic: mic.on ? 1 : 0, dr: st.dr, pg: st.pg, g: gCount, t: Math.round(now) };
    if (mic.out && Date.now() - mic.outT < 1500) pr.vc = mic.out; else pr.vc = null;
    try { room.presence(pr).catch(function () { }); } catch (e) { }
  }
  var gCount = 0;
  var wake = null;
  function keepAwake() { try { if (navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(function (w) { wake = w; w.addEventListener('release', function () { wake = null; }); }).catch(function () { }); } catch (e) { } }

  $('pgo').addEventListener('click', function () {
    P.fullscreen(); keepAwake();
    var c = ($('pcode').value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!P.validCode(c)) { $('pjmsg').textContent = 'Digite as 4 letras do código que aparece na TV, ou toque em Ler QR Code.'; return; }
    if (room && c !== code) { try { room.leave(); } catch (e) { } room = null; joined = false; }
    code = c; P.store.set('pdb-padcode', code); try { history.replaceState(null, '', '#controle-' + code.toLowerCase()); } catch (e) { }
    name = P.cleanName($('pname').value); P.store.set('pdb-name', name);
    $('pgo').disabled = true; $('pjmsg').textContent = 'Conectando à TV…';
    P.connectRoom(code, function (s) { if (s === 'off') $('pst').textContent = 'reconectando…'; }).then(function (r) {
      $('pgo').disabled = false;
      if (!r) { $('pjmsg').textContent = (P.LOCAL ? 'Não consegui entrar. Confira se o programa do jogo continua aberto no PC e se o celular está na mesma Wi-Fi.' : 'Não deu para entrar. Neste link do Claude, o celular precisa estar logado na mesma conta do Claude que está aberta na TV. Para usar celulares de outras pessoas, use a versão de casa (programa no PC).'); return; }
      room = r; joined = true; joinedAt = performance.now(); dirty = true;
      $('pjoin').hidden = true; $('plobby').hidden = false; $('rotp').classList.add('on');
      $('plt').textContent = 'Procurando a TV…'; $('plm').textContent = 'Confira se a TV mostra o código ' + code + '.';
    });
  });
  $('pstart').addEventListener('click', function () { P.fullscreen(); keepAwake(); gCount++; dirty = true; ctl.vib(20); });
  $('pgear').addEventListener('click', function () { $('pset').hidden = false; });
  $('pclose').addEventListener('click', function () { $('pset').hidden = true; });
  $('pfull').addEventListener('click', P.fullscreen);

  var lastHp = -1, lastK = -1, lastSeenTv = 0;
  function readTv(now) {
    if (!room) return;
    var peers; try { peers = room.peers(); } catch (e) { return; }
    var tv = null;
    for (var i = 0; i < peers.length; i++) { var pr = peers[i].presence; if (pr && pr.tv === code && !peers[i].sameTab) { tv = pr; break; } }
    if (!tv) {
      if (!lastSeenTv && now - joinedAt > 6000) { // essa TV não está mais com esse código: volta para digitar ou ler o QR
        try { room.leave(); } catch (e) { } room = null; joined = false;
        $('plobby').hidden = true; $('pjoin').hidden = false; $('pgo').disabled = false; $('pst').textContent = 'sem TV';
        $('pjmsg').textContent = 'Não achei a TV com o código ' + code + '. Digite o código que aparece na TV agora, ou toque em Ler QR Code da TV.';
        $('pcode').value = ''; return;
      }
      if (now - joinedAt > 3000 && now - lastSeenTv > 3000) {
        $('plobby').hidden = false; $('plt').textContent = 'Procurando a TV…';
        $('plm').textContent = 'Não achei a TV com o código ' + code + '. Confira o código que aparece na TV' + (P.LOCAL ? ' e se o programa do jogo está aberto no PC.' : '.');
        $('pstart').hidden = true; $('pst').textContent = 'sem TV';
      }
      return;
    }
    lastSeenTv = now; tvState = tv.st;
    var me = null, list = Array.isArray(tv.pl) ? tv.pl : [];
    for (var j = 0; j < list.length; j++) if (list[j] && list[j].id === myId) me = list[j];
    var slot = me ? P.num(me.sl, 0, 3, 0) : -1;
    if (slot >= 0) { $('pchip').style.background = P.COLORS[slot]; $('pwho').textContent = name || ('Jogador ' + (slot + 1)); }
    if (tv.st === 'lobby') {
      $('plobby').hidden = false; $('pstart').hidden = false; $('pstart').textContent = 'Começar';
      if (me) { $('plt').textContent = 'Você é o Jogador ' + (slot + 1) + ' (' + P.COLOR_NAMES[slot] + ')'; $('plm').textContent = 'Quando todos entrarem, qualquer um aperta Começar.'; }
      else { $('plt').textContent = 'Time cheio'; $('plm').textContent = 'Já tem 4 jogadores nessa partida.'; $('pstart').hidden = true; }
      $('pst').textContent = 'na sala';
    } else if (tv.st === 'end') {
      $('plobby').hidden = false; $('pstart').hidden = false;
      $('plt').textContent = tv.win ? 'Vitória do pelotão!' : 'Fim de partida';
      $('plm').textContent = me ? ('Você derrubou ' + P.num(me.k, 0, 999, 0) + ' bots.') : '';
      $('pstart').textContent = 'Jogar de novo'; $('pst').textContent = 'fim';
    } else {
      $('plobby').hidden = true;
      if (!me) { $('pst').textContent = 'partida em andamento'; return; }
      var hp = P.num(me.hp, 0, 100, 0), ar = P.num(me.ar, 0, 100, 0);
      $('php').style.width = hp + '%'; $('php').style.background = hp > 50 ? '#6ad25a' : hp > 25 ? '#ffb02e' : '#ff5a3a';
      $('par').style.width = ar + '%';
      $('pammo').textContent = P.num(me.am, 0, 999, 0) + ' / ' + P.num(me.rs, 0, 999, 0);
      var s = me.s;
      $('pst').textContent = s === 'plane' ? 'no avião: aperte PULAR' : s === 'fall' || s === 'chute' ? 'caindo: use o joystick' : s === 'down' ? 'abatido: fique perto de um colega' : s === 'out' ? 'fora: assistindo o time' : me.oz ? 'no gás! volte para a área segura' : '';
      if (me.oz && Date.now() - (window.__gasVib || 0) > 2200) { window.__gasVib = Date.now(); try { navigator.vibrate && navigator.vibrate([60, 80, 60]); } catch (e) {} }
      ctl.mode(s === 'plane' || s === 'fall' || s === 'chute' ? 'air' : +me.dv === 1 ? 'drive' : +me.dv === 2 ? 'ride' : '');
      ctl.setAction(typeof me.pr === 'string' ? me.pr : '');
      ctl.setWeapon(+me.re ? 'recarregando…' : (typeof me.w === 'string' ? me.w.slice(0, 20) : 'arma'), P.num(me.am, 0, 999, 0) + ' / ' + P.num(me.rs, 0, 999, 0), !!+me.lo);
      ctl.setGren(P.num(me.gn, 0, 9, 0), P.num(me.gs, 0, 9, 0), !!+me.gy); ctl.tick();
      if (lastHp >= 0 && hp < lastHp) ctl.vib(hp <= 0 ? [60, 40, 120] : 40);
      var k = P.num(me.k, 0, 999, 0); if (lastK >= 0 && k > lastK) ctl.vib([15, 40, 15]);
      lastHp = hp; lastK = k;
    }
  }
  function loop(now) { readTv(now); send(now); requestAnimationFrame(loop); }
  requestAnimationFrame(loop);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) keepAwake(); else ctl.release(); });
  if (code && name) setTimeout(function () { if (!joined && !$('pgo').disabled) $('pgo').click(); }, 400);
})();
