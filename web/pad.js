/* Pelotão de Blocos — celular como controle da TV */
(function () {
  'use strict';
  var P = window.PDB;
  if (!P.isPad()) return;
  var $ = function (id) { return document.getElementById(id); };
  $('pad').hidden = false;
  document.title = 'Controle — Pelotão de Blocos';

  var code = P.hashCode();
  var myId = P.myId();
  var name = P.cleanName(P.store.get('pdb-name') || '');
  $('pname').value = name;
  if (!code) $('pcodebox').hidden = false;

  var room = null, joined = false, joinedAt = 0, dirty = true, lastSend = 0;
  var ctl = new P.Controls($('pctl'), { top: 52, onChange: function () { dirty = true; } });
  $('pammo').hidden = true;
  function markLook() {
    var sz = P.store.get('pdb-bsize') || 'm', lf = P.store.get('pdb-lefty') === '1';
    Array.prototype.forEach.call(document.querySelectorAll('#pset .bsz'), function (b) { b.classList.toggle('sel', b.getAttribute('data-s') === sz); });
    Array.prototype.forEach.call(document.querySelectorAll('#pset .lefty'), function (c) { c.checked = lf; });
  }
  Array.prototype.forEach.call(document.querySelectorAll('#pset .bsz'), function (b) { b.addEventListener('click', function () { P.store.set('pdb-bsize', b.getAttribute('data-s')); ctl.applyLook(); markLook(); }); });
  Array.prototype.forEach.call(document.querySelectorAll('#pset .lefty'), function (c) { c.addEventListener('change', function () { P.store.set('pdb-lefty', c.checked ? '1' : '0'); ctl.applyLook(); markLook(); }); });
  markLook();
  var st = ctl.st;
  if ($('pleave')) $('pleave').addEventListener('click', function () { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { } location.reload(); });
  $('psens').value = ctl.sens; $('pinv').checked = ctl.inv;
  $('psens').addEventListener('input', function () { ctl.setSens($('psens').value); });
  $('pinv').addEventListener('change', function () { ctl.setInv($('pinv').checked); });

  function send(now) {
    if (!room || !joined) return;
    if (!dirty && now - lastSend < 2000) return;
    dirty = false; lastSend = now;
    var pr = { pad: code, id: myId, n: name, mx: st.mx, my: st.my, yaw: st.yaw, pit: st.pit, f: st.f, s: st.s, j: st.j, r: st.r, i: st.i, ih: st.ih, w: st.w, a: st.a, gr: st.n, c: st.c, sp: st.sp, mm: st.mm, g: gCount, t: Math.round(now) };
    try { room.presence(pr).catch(function () { }); } catch (e) { }
  }
  var gCount = 0;
  var wake = null;
  function keepAwake() { try { if (navigator.wakeLock && !wake) navigator.wakeLock.request('screen').then(function (w) { wake = w; w.addEventListener('release', function () { wake = null; }); }).catch(function () { }); } catch (e) { } }

  $('pgo').addEventListener('click', function () {
    P.fullscreen(); keepAwake();
    if (!code) {
      var c = ($('pcode').value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!P.validCode(c)) { $('pjmsg').textContent = 'Digite as 4 letras do código que aparece na TV.'; return; }
      code = c; try { history.replaceState(null, '', '#controle-' + code.toLowerCase()); } catch (e) { }
    }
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
      if (now - joinedAt > 3000 && now - lastSeenTv > 3000) {
        $('plobby').hidden = false; $('plt').textContent = 'Procurando a TV…';
        $('plm').textContent = 'Deixe a TV aberta no jogo com o código ' + code + '. Ela precisa estar na mesma conta do Claude.';
        $('pstart').hidden = true; $('pst').textContent = 'sem TV';
      }
      return;
    }
    lastSeenTv = now;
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
      ctl.setGren(P.num(me.gn, 0, 9, 0)); ctl.tick();
      if (lastHp >= 0 && hp < lastHp) ctl.vib(hp <= 0 ? [60, 40, 120] : 40);
      var k = P.num(me.k, 0, 999, 0); if (lastK >= 0 && k > lastK) ctl.vib([15, 40, 15]);
      lastHp = hp; lastK = k;
    }
  }
  function loop(now) { readTv(now); send(now); requestAnimationFrame(loop); }
  requestAnimationFrame(loop);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) keepAwake(); else ctl.release(); });
})();
