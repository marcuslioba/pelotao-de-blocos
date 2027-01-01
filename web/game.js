/* Pelotão de Blocos — jogo (TV com tela dividida, rede com cada um na sua tela) */
(function () {
  'use strict';
  var P = window.PDB, W = P.World, ARS = P.ARS;
  var $ = function (id) { return document.getElementById(id); };
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function angDiff(a, b) { var d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
  function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  var rnd = Math.random;
  var hexRgb = W.hexRgb;

  // ======================================================================
  // Regras: armas, coletes, itens
  // ======================================================================
  var WEAPONS = {
    pistola: { name: 'Pistola P9', dmg: 22, rate: 0.2, mag: 12, reload: 1.2, spread: 0.018, range: 45, pellets: 1, auto: false, start: 36, kick: 0.02, tier: 0 },
    rajada: { name: 'Submetralhadora Vespa', dmg: 18, rate: 0.07, mag: 32, reload: 1.7, spread: 0.03, range: 38, pellets: 1, auto: true, start: 96, kick: 0.008, tier: 1 },
    fuzil: { name: 'Fuzil Garra', dmg: 26, rate: 0.11, mag: 30, reload: 1.8, spread: 0.013, range: 75, pellets: 1, auto: true, start: 90, kick: 0.012, tier: 2 },
    escopeta: { name: 'Escopeta Trovão', dmg: 13, rate: 0.75, mag: 6, reload: 2.1, spread: 0.075, range: 22, pellets: 8, auto: false, start: 18, kick: 0.05, tier: 2 },
    precisao: { name: 'Precisão Falcão', dmg: 96, rate: 1.05, mag: 5, reload: 2.4, spread: 0.0012, range: 110, pellets: 1, auto: false, start: 10, kick: 0.06, tier: 3 },
    // bazucas: foguete com explosão em área, destrói veículos; munição rara (1 no tubo + 1 de reserva)
    bazuca: { name: 'Bazuca Rojão', dmg: 170, rate: 1.4, mag: 1, reload: 2.6, spread: 0.002, range: 120, pellets: 1, auto: false, start: 1, kick: 0.09, tier: 3, rocket: 1 },
    teleguiada: { name: 'Bazuca Guia', dmg: 170, rate: 1.6, mag: 1, reload: 3.0, spread: 0.002, range: 140, pellets: 1, auto: false, start: 1, kick: 0.09, tier: 3, rocket: 2 }
  };
  var WLIST = ['pistola', 'rajada', 'fuzil', 'escopeta', 'precisao', 'bazuca', 'teleguiada'];
  var MELEE = {
    faca: { name: 'Faca de combate', dmg: 45, range: 1.7, rate: 0.4, col: '#c9ccd0', len: 0.28 },
    machadinha: { name: 'Machadinha', dmg: 62, range: 1.9, rate: 0.6, col: '#9aa0a4', len: 0.45 },
    facao: { name: 'Facão', dmg: 56, range: 2.1, rate: 0.5, col: '#c9ccd0', len: 0.55 },
    katana: { name: 'Katana', dmg: 78, range: 2.7, rate: 0.55, col: '#e6e9ec', len: 0.85 },
    taco: { name: 'Taco de beisebol', dmg: 50, range: 2.2, rate: 0.6, col: '#a07a4a', len: 0.75, knock: 1 },
    foice: { name: 'Foice', dmg: 72, range: 2.5, rate: 0.65, col: '#8f969a', len: 0.7 },
    espada: { name: 'Espada e escudo', dmg: 66, range: 2.3, rate: 0.55, col: '#d7dade', len: 0.75, shield: 150 }
  };
  var MLIST = ['faca', 'machadinha', 'facao', 'katana', 'taco', 'foice', 'espada'];
  var VEST = [{ name: 'Sem colete', abs: 0 }, { name: 'Colete leve', abs: 0.3 }, { name: 'Colete médio', abs: 0.45 }, { name: 'Colete pesado', abs: 0.6 }];
  var KINDS = ['band', 'med', 'ammo', 'vest1', 'vest2', 'vest3', 'w_pistola', 'w_rajada', 'w_fuzil', 'w_escopeta', 'w_precisao', 'gren', 'a_laser', 'a_holo', 'a_scope', 'm_machadinha', 'm_facao', 'm_katana', 'm_taco', 'm_foice', 'm_espada', 'smoke', 'w_bazuca', 'w_teleguiada', 'cash'];
  var KNAME = { band: 'Bandagem', med: 'Kit médico', ammo: 'Munição', vest1: 'Colete leve: +1 escudo', vest2: 'Colete médio: +1 escudo forte', vest3: 'Colete pesado: +1 escudo muito forte', gren: 'Granada de explosão', smoke: 'Granada de fumaça', a_laser: 'Mira laser', a_holo: 'Mira holográfica', a_scope: 'Luneta 4x', cash: 'Dinheiro' };
  // escudo em até 3 partes: cada colete enche uma parte; a qualidade diz quanto a parte aguenta
  // 31/12: perda de dano com a distância. [até aqui dano cheio, daqui em diante o mínimo, fração mínima]
  var FALLOFF = { pistola: [12, 40, 0.55], rajada: [10, 34, 0.55], fuzil: [25, 70, 0.75], precisao: [60, 110, 0.9] };
  var BULLET_V = { fuzil: 380, precisao: 560 }; // metros por segundo, para a queda da bala
  function dmgFall(wk, d) { var F = FALLOFF[wk]; if (!F) return 1; return d <= F[0] ? 1 : d >= F[1] ? F[2] : 1 - (1 - F[2]) * (d - F[0]) / (F[1] - F[0]); }
  var SEG_HP = [0, 25, 35, 50], SEG_COL = ['', '#9fd0ff', '#4aa8ff', '#8a7dff'];
  function syncAr(p) { var sg = p.segs || []; p.arL = sg.length; p.ar = Math.round(sg.reduce(function (s, q) { return s + q.hp; }, 0) / (3 * SEG_HP[3]) * 100); }
  function addVest(p, L) {
    p.segs = p.segs || [];
    if (p.segs.length < 3) { p.segs.push({ q: L, hp: SEG_HP[L] }); syncAr(p); return true; }
    var wi = 0; for (var i = 1; i < 3; i++) if (p.segs[i].hp < p.segs[wi].hp) wi = i;
    if (SEG_HP[L] > p.segs[wi].hp + 4) { p.segs[wi] = { q: L, hp: SEG_HP[L] }; p.segs.sort(function (a, b) { return a.hp - b.hp; }).reverse(); syncAr(p); return true; }
    return false;
  }
  var ZOOM = { none: 1.25, holo: 1.55, scope: 3.4 };
  ['machadinha', 'facao', 'katana', 'taco', 'foice', 'espada'].forEach(function (m) { KNAME['m_' + m] = MELEE[m].name; });
  WLIST.forEach(function (w) { KNAME['w_' + w] = WEAPONS[w].name; });
  var RARITY = { band: '#ffffff', med: '#7fe07a', ammo: '#ffffff', vest1: '#ffffff', vest2: '#5fb2ff', vest3: '#c57dff', w_pistola: '#ffffff', w_rajada: '#7fe07a', w_fuzil: '#5fb2ff', w_escopeta: '#5fb2ff', w_precisao: '#ffc34a', gren: '#7fe07a', a_laser: '#7fe07a', a_holo: '#5fb2ff', a_scope: '#c57dff', m_machadinha: '#ffffff', m_facao: '#ffffff', m_katana: '#c57dff', m_taco: '#7fe07a', m_foice: '#5fb2ff', m_espada: '#ffc34a', w_bazuca: '#ffc34a', w_teleguiada: '#ff6ad5' };
  RARITY.cash = '#ffd45a';
  var STATES = ['plane', 'fall', 'chute', 'alive', 'down', 'out'];
  var DIFF = [
    // 31/12: o Marcus achou o Difícil fácil. Fácil = o Normal antigo, Normal = o Difícil antigo, e mais dois níveis acima
    { name: 'Fácil', acc: 1, react: 0, hp: 100, dmg: 1, cover: 0.6, speed: 1 },
    { name: 'Normal', acc: 1.3, react: -0.25, hp: 100, dmg: 1.12, cover: 0.9, speed: 1.15 },
    { name: 'Difícil', acc: 1.55, react: -0.38, hp: 100, dmg: 1.24, cover: 1, speed: 1.25 },
    { name: 'Muito difícil', acc: 1.8, react: -0.48, hp: 100, dmg: 1.36, cover: 1, speed: 1.33 }
  ];

  // ======================================================================
  // Papel deste aparelho
  // ======================================================================
  var G = {
    role: 'menu',     // menu | host | client
    tv: false,        // host em modo TV (tela dividida + celulares)
    code: '', st: 'lobby', mn: 0, sd: 1, t: 0, win: false, endT: 0, kills: 0,
    myId: P.myId(), name: P.cleanName(P.store.get('pdb-name') || ''), diff: P.num(P.store.get('pdb-diff') || 0, 0, 3, 1), nbots: [16, 30, 50, 70, 100].indexOf(+P.store.get('pdb-nbots')) >= 0 ? +P.store.get('pdb-nbots') : 50, showFps: P.store.get('pdb-fps') !== '0',
    touch: P.isTouch()
  };

  // ======================================================================
  // Cena 3D
  // ======================================================================
  var canvas = $('gl'), renderer = null;
  // qualidade gráfica: predefinições e opções individuais (salvo neste aparelho)
  var GFX_PRESETS = {
    baixo: { res: 0.6, shadows: 0, aa: false, fx: false, dist: 95, lights: 0 },
    medio: { res: 0.8, shadows: 1, aa: true, fx: true, dist: 125, lights: 2 },
    alto: { res: 1, shadows: 1, aa: true, fx: true, dist: 160, lights: 4, bloom: 1, ao: 1, rays: 1, parts: 1 },
    ultra: { res: 1, shadows: 2, aa: true, fx: true, dist: 200, lights: 6, bloom: 1, ao: 1, rays: 1, parts: 1, dof: 1, mblur: 1, water: 1 }
  };
  var TV_UA = /SmartTV|SMART-TV|Tizen|Web0S|webOS|HbbTV|NetCast|VIDAA|Android TV|AFT[A-Z]|BRAVIA|Roku|CrKey|\bTV\b/i.test(navigator.userAgent);
  var gfx = (function () {
    var g = null; try { g = JSON.parse(P.store.get('pdb-gfx') || 'null'); } catch (e) { }
    if (!g || !g.preset) g = { preset: 'auto' };
    var ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    var base = GFX_PRESETS[g.preset] || GFX_PRESETS[ios || TV_UA ? 'baixo' : P.isTouch() ? 'medio' : 'alto'];
    for (var k in base) if (g[k] === undefined) g[k] = base[k];
    if (g.preset === 'auto' && TV_UA) g.res = 0.5;
    return g;
  })();
  function fail(msg) {
    $('err').hidden = false; $('errm').textContent = msg;
  }
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance' });
    if (!renderer.getContext()) throw new Error('sem contexto');
  } catch (e) {
    fail('Este navegador não conseguiu abrir os gráficos 3D (WebGL). Tente o Chrome atualizado, ou ative a aceleração de hardware nas configurações do navegador.');
    return;
  }
  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); fail('Os gráficos 3D pararam neste aparelho (falta de memória de vídeo). Recarregue a página e escolha a qualidade Leve.'); });
  renderer.setPixelRatio(1);
  (function () { // correção de cor: cores mais vivas, luz quente e sombra fria, um pouco mais de contraste (custa quase nada)
    var SC = THREE.ShaderChunk;
    SC.tonemapping_pars_fragment = SC.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{[^}]*\}/,
      'vec3 CustomToneMapping( vec3 c ) { c *= toneMappingExposure; float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); c = mix( vec3( l ), c, 1.14 );' +
      ' c += vec3( 0.03, 0.014, -0.022 ) * smoothstep( 0.45, 1.0, l ) + vec3( -0.014, 0.004, 0.028 ) * ( 1.0 - smoothstep( 0.0, 0.35, l ) );' +
      ' c = clamp( c, 0.0, 1.0 ); return mix( c, c * c * ( 3.0 - 2.0 * c ), 0.3 ); }');
    SC.tonemapping_fragment = '';
    SC.fog_fragment = SC.fog_fragment + '\n#if defined( TONE_MAPPING )\n\tgl_FragColor.rgb = toneMapping( gl_FragColor.rgb );\n#endif\n';
  })();
  renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = 1.04;
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  var SKY = ['#5f93c7', '#a9c7dd', '#e9e0c6'], FOG = '#c6d3d6';
  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(new THREE.Color(FOG), 38, 125);
  var hemi = new THREE.HemisphereLight(0xd7e8f4, 0x4f5a34, 0.55); scene.add(hemi);
  var sun = new THREE.DirectionalLight(0xfff0d2, 1.05);
  sun.position.set(W.CX + 50, 80, W.CZ - 35); sun.target.position.set(W.CX, 0, W.CZ);
  sun.castShadow = true; var smz = gfx.preset === 'ultra' ? 4096 : gfx.preset === 'alto' ? 2048 : 1536; sun.shadow.mapSize.set(smz, smz);
  var sc = sun.shadow.camera; sc.left = -75; sc.right = 75; sc.top = 75; sc.bottom = -75; sc.near = 10; sc.far = 260;
  var shadowFocus = { x: W.CX, z: W.CZ };
  sun.shadow.bias = -0.0015; sun.shadow.normalBias = 0.05;
  scene.add(sun); scene.add(sun.target);

  // pós-processamento num só passe: antisserrilhado (FXAA), contraste/saturação e vinheta
  var post = (function () {
    var rt = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false });
    var hasDepth = false; try { if (renderer.capabilities.isWebGL2 || renderer.extensions.get('WEBGL_depth_texture')) { rt.depthTexture = new THREE.DepthTexture(4, 4); rt.depthTexture.type = THREE.UnsignedIntType; hasDepth = true; } } catch (e) { hasDepth = false; }
    var mat0 = new THREE.ShaderMaterial({
      uniforms: { tD: { value: rt.texture }, res: { value: new THREE.Vector2(4, 4) }, aa: { value: 1 }, fx: { value: 1 }, night: { value: 0 }, hurt: { value: 0 }, gas: { value: 0 }, gt: { value: 0 }, tZ: { value: hasDepth ? rt.depthTexture : null }, tB: { value: null }, tR: { value: null }, tF: { value: null }, nf: { value: new THREE.Vector2(0.1, 260) }, eff: { value: new THREE.Vector4(0, 0, 0, 0) }, eff2: { value: new THREE.Vector4(0, 0, 0, 0) }, iVP: { value: new THREE.Matrix4() }, pVP: { value: new THREE.Matrix4() }, focus: { value: new THREE.Vector2(0, 0) }, camP: { value: new THREE.Vector3() }, sunD: { value: new THREE.Vector3(0, 1, 0) }, sunC: { value: new THREE.Color(1, 0.85, 0.6) }, hazeC: { value: new THREE.Color(0.8, 0.85, 0.9) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: [
        'uniform sampler2D tD; uniform vec2 res; uniform float aa; uniform float fx; uniform float night; uniform float hurt; uniform float gas; uniform float gt; varying vec2 vUv;',
        // efeitos do gráfico Alto/Ultra: eff = (bloom, oclusão, raios de sol, desfoque de fundo), eff2 = (desfoque de movimento, ...)
        'uniform sampler2D tZ; uniform sampler2D tB; uniform sampler2D tR; uniform sampler2D tF; uniform vec2 nf; uniform vec4 eff; uniform vec4 eff2; uniform mat4 iVP; uniform mat4 pVP; uniform vec2 focus; uniform vec3 camP; uniform vec3 sunD; uniform vec3 sunC; uniform vec3 hazeC;',
        'float lin(float d){ return nf.x * nf.y / (nf.y - d * (nf.y - nf.x)); }',
        'float lu(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }',
        'vec3 fxaa(vec2 uv){ vec2 px = 1.0 / res;',
        ' vec3 cM = texture2D(tD, uv).rgb; vec3 cNW = texture2D(tD, uv + vec2(-1.0,-1.0)*px).rgb; vec3 cNE = texture2D(tD, uv + vec2(1.0,-1.0)*px).rgb;',
        ' vec3 cSW = texture2D(tD, uv + vec2(-1.0,1.0)*px).rgb; vec3 cSE = texture2D(tD, uv + vec2(1.0,1.0)*px).rgb;',
        ' float lM = lu(cM), lNW = lu(cNW), lNE = lu(cNE), lSW = lu(cSW), lSE = lu(cSE);',
        ' float mn = min(lM, min(min(lNW, lNE), min(lSW, lSE))), mx = max(lM, max(max(lNW, lNE), max(lSW, lSE)));',
        ' if (mx - mn < max(0.04, mx * 0.12)) return cM;',
        ' vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));',
        ' float red = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125); float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + red);',
        ' dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * px;',
        ' vec3 a = 0.5 * (texture2D(tD, uv + dir * (1.0/3.0 - 0.5)).rgb + texture2D(tD, uv + dir * (2.0/3.0 - 0.5)).rgb);',
        ' vec3 b = a * 0.5 + 0.25 * (texture2D(tD, uv + dir * -0.5).rgb + texture2D(tD, uv + dir * 0.5).rgb);',
        ' float lb = lu(b); return (lb < mn || lb > mx) ? a : b; }',
        'void main(){ vec3 c = aa > 0.5 ? fxaa(vUv) : texture2D(tD, vUv).rgb;',
        ' float d0 = (eff.y + eff.w + eff2.x) > 0.0 ? texture2D(tZ, vUv).r : 1.0; float z0 = lin(d0);',
        ' if (eff2.x > 0.5) { vec4 wp = iVP * vec4(vUv * 2.0 - 1.0, d0 * 2.0 - 1.0, 1.0); wp /= wp.w; vec4 pp = pVP * wp; vec2 puv = pp.xy / pp.w * 0.5 + 0.5; vec2 vel = (vUv - puv) * eff2.y;',
        '  float vl = length(vel); if (vl > 0.0015 && pp.w > 0.0) { vel *= min(1.0, 0.035 / vl); vec3 mb = c; for (int i = 1; i < 7; i++) { mb += texture2D(tD, vUv - vel * (float(i) / 6.0 - 0.5)).rgb; } c = mb / 7.0; } }',
        ' if (eff.w > 0.5) { float coc = focus.y > 0.5 ? smoothstep(focus.x * 1.35 + 1.5, focus.x * 3.0 + 6.0, z0) : smoothstep(70.0, 140.0, z0) * 0.55; if (d0 >= 0.99999) coc = focus.y > 0.5 ? 1.0 : 0.4; c = mix(c, texture2D(tF, vUv).rgb, clamp(coc, 0.0, 1.0)); }',
        ' if (eff.y > 0.5 && d0 < 0.99999) { float r = clamp(36.0 / z0, 1.5, 22.0) * res.y / 720.0; float oc = 0.0;',
        '  for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854 + 0.39; vec2 o = vec2(cos(a), sin(a)) * r * (0.55 + 0.45 * mod(float(i), 2.0)) / res; float zs = lin(texture2D(tZ, vUv + o).r); float dz = z0 - zs; oc += step(0.06, dz) * (1.0 - smoothstep(0.4, 2.2 + z0 * 0.03, dz)); }',
        '  c *= 1.0 - clamp(oc / 8.0, 0.0, 1.0) * (eff2.z > 0.5 ? 0.85 : 0.55) * (1.0 - smoothstep(60.0, 110.0, z0)); }',
        // Ultra: luz do sol espalhada na névoa (dispersão), mais forte olhando para o sol e com a distância
        ' if (eff2.z > 0.5) { vec4 wq = iVP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); wq /= wq.w; vec3 vd = normalize(wq.xyz - camP); float mu = max(dot(vd, sunD), 0.0); float sky = step(0.99999, d0);',
        '  float fa = sky > 0.5 ? 1.0 : 1.0 - exp(-z0 * 0.016); vec3 sc = sunC * (pow(mu, 6.0) * 0.32 + pow(mu, 60.0) * 0.55) * fa * (1.0 - night * 0.9);',
        '  c = mix(c, mix(hazeC, sunC, pow(mu, 3.0)), (sky > 0.5 ? 0.0 : fa) * 0.28 * (1.0 - night * 0.6)) + sc * eff2.w; }',
        ' if (eff.x > 0.5) c += texture2D(tB, vUv).rgb * 0.45;',
        ' if (eff.z > 0.5) c += texture2D(tR, vUv).rgb * (1.0 - night * 0.8);',
        ' if (eff2.z > 0.5) { float l2 = lu(c); c = mix(c, c * vec3(0.92, 1.0, 1.08), (1.0 - smoothstep(0.0, 0.45, l2)) * 0.5); c = mix(c, c * vec3(1.08, 1.0, 0.9), smoothstep(0.5, 1.0, l2) * 0.6); c = (c - 0.5) * 1.08 + 0.5;',
        '  c += (fract(sin(dot(vUv * res + gt * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.025; }',
        ' if (fx > 0.5) { float l = lu(c); c = mix(vec3(l), c, 1.05 - night * 0.2); c = (c - 0.5) * 1.04 + 0.52;',
        '  c *= mix(vec3(1.0), vec3(0.78, 0.86, 1.12), night * 0.6);',
        '  vec2 q = vUv - 0.5; float v = smoothstep(0.85, 0.25, length(q * vec2(1.1, 1.0))); c *= mix(0.78 - night * 0.15, 1.0, v); }',
        ' if (gas > 0.01) { vec2 px = gas * 3.5 / res; vec2 w = vec2(sin(gt * 1.7 + vUv.y * 9.0), cos(gt * 1.3 + vUv.x * 7.0)) * px * 0.8; vec3 b = vec3(0.0);',
        '  b += texture2D(tD, vUv + w + vec2(px.x, 0.0)).rgb; b += texture2D(tD, vUv + w - vec2(px.x, 0.0)).rgb; b += texture2D(tD, vUv + w + vec2(0.0, px.y)).rgb; b += texture2D(tD, vUv + w - vec2(0.0, px.y)).rgb;',
        '  b += texture2D(tD, vUv + w + px).rgb; b += texture2D(tD, vUv + w - px).rgb; c = mix(c, b / 6.0, clamp(gas * 1.2, 0.0, 1.0));',
        '  c = mix(c, vec3(0.55, 0.7, 0.22) * (0.6 + 0.4 * dot(c, vec3(0.33))), gas * 0.35); }',
        ' c = mix(c, vec3(0.55, 0.0, 0.0), hurt * (1.0 - smoothstep(0.2, 0.75, length(vUv - 0.5))) * 0.0 + hurt * smoothstep(0.35, 0.75, length(vUv - 0.5)) * 0.45);',
        ' gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }'
      ].join('\n'), depthTest: false, depthWrite: false
    });
    var scn = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    var quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat0); quad.frustumCulled = false; scn.add(quad);
    return { rt: rt, mat: mat0, scene: scn, cam: cam };
  })();
  // passes extras do gráfico Alto/Ultra, em 1/4 da resolução (baratos): brilho (bloom), raios de sol (luz volumétrica) e fundo desfocado
  var fxp = (function () {
    var o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false };
    var A = new THREE.WebGLRenderTarget(4, 4, o), B = new THREE.WebGLRenderTarget(4, 4, o), R = new THREE.WebGLRenderTarget(4, 4, o), F = new THREE.WebGLRenderTarget(4, 4, o);
    var VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    function M(fs, u) { return new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false }); }
    var bright = M('uniform sampler2D tD; uniform vec2 px; varying vec2 vUv; void main(){ vec3 c = (texture2D(tD, vUv + px * vec2(-1.0,-1.0)).rgb + texture2D(tD, vUv + px * vec2(1.0,-1.0)).rgb + texture2D(tD, vUv + px * vec2(-1.0,1.0)).rgb + texture2D(tD, vUv + px).rgb) * 0.25; float l = dot(c, vec3(0.299, 0.587, 0.114)); gl_FragColor = vec4(c * smoothstep(0.9, 1.0, l), 1.0); }', { tD: { value: post.rt.texture }, px: { value: new THREE.Vector2() } });
    var down = M('uniform sampler2D tD; uniform vec2 px; varying vec2 vUv; void main(){ gl_FragColor = vec4((texture2D(tD, vUv + px * vec2(-1.0,-1.0)).rgb + texture2D(tD, vUv + px * vec2(1.0,-1.0)).rgb + texture2D(tD, vUv + px * vec2(-1.0,1.0)).rgb + texture2D(tD, vUv + px).rgb) * 0.25, 1.0); }', { tD: { value: post.rt.texture }, px: { value: new THREE.Vector2() } });
    var blur = M('uniform sampler2D tD; uniform vec2 dir; varying vec2 vUv; void main(){ vec3 c = texture2D(tD, vUv).rgb * 0.227; c += (texture2D(tD, vUv + dir * 1.385).rgb + texture2D(tD, vUv - dir * 1.385).rgb) * 0.316; c += (texture2D(tD, vUv + dir * 3.231).rgb + texture2D(tD, vUv - dir * 3.231).rgb) * 0.07; gl_FragColor = vec4(c, 1.0); }', { tD: { value: null }, dir: { value: new THREE.Vector2() } });
    var rays = M('uniform sampler2D tD; uniform sampler2D tZ; uniform vec2 sun; uniform float k; varying vec2 vUv; void main(){ vec2 d = (vUv - sun) / 28.0; vec2 uv = vUv; float w = 1.0; vec3 acc = vec3(0.0);' +
      ' for (int i = 0; i < 28; i++) { uv -= d; vec2 cu = clamp(uv, 0.001, 0.999); float sky = step(0.99999, texture2D(tZ, cu).r); vec3 s = texture2D(tD, cu).rgb; float near = 1.0 - smoothstep(0.0, 0.32, distance(cu, sun)); acc += (s * 0.5 + 0.5) * sky * max(near * near, smoothstep(0.6, 1.0, dot(s, vec3(0.333)))) * w; w *= 0.96; }' +
      ' float fall = 1.0 - smoothstep(0.05, 1.0, distance(vUv, sun)); gl_FragColor = vec4(acc / 28.0 * k * fall * vec3(1.0, 0.86, 0.66), 1.0); }', { tD: { value: post.rt.texture }, tZ: { value: post.mat.uniforms.tZ.value }, sun: { value: new THREE.Vector2(0.5, 0.5) }, k: { value: 1 } });
    var scn = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bright); quad.frustumCulled = false; scn.add(quad);
    function pass(m, target) { quad.material = m; renderer.setRenderTarget(target); renderer.render(scn, cam); }
    function blur2(src, tmp, w, h) { blur.uniforms.tD.value = src.texture; blur.uniforms.dir.value.set(1 / w, 0); pass(blur, tmp); blur.uniforms.tD.value = tmp.texture; blur.uniforms.dir.value.set(0, 1 / h); pass(blur, src); }
    return {
      A: A, R: R, F: F, rays: rays,
      size: function (w, h) { var qw = Math.max(8, w >> 2), qh = Math.max(8, h >> 2); [A, B, R, F].forEach(function (t) { t.setSize(qw, qh); }); bright.uniforms.px.value.set(1 / w, 1 / h); down.uniforms.px.value.set(1 / w, 1 / h); },
      run: function (doBloom, doRays, doBlur) {
        var qw = A.width, qh = A.height; renderer.setScissorTest(false);
        if (doBloom) { pass(bright, A); blur2(A, B, qw, qh); blur2(A, B, qw * 0.5, qh * 0.5); }
        if (doRays) pass(rays, R);
        if (doBlur) { pass(down, F); blur2(F, B, qw, qh); blur2(F, B, qw * 0.6, qh * 0.6); }
      }
    };
  })();
  post.mat.uniforms.tB.value = fxp.A.texture; post.mat.uniforms.tR.value = fxp.R.texture; post.mat.uniforms.tF.value = fxp.F.texture;
  var prevVP = new THREE.Matrix4(), curVP = new THREE.Matrix4(), hadVP = false, deferGuns = [], sunW = new THREE.Vector3();
  function needDepth() { return !!(post.mat.uniforms.tZ.value && (gfx.ao || gfx.dof || gfx.mblur || gfx.rays)); }
  var lamps = [], NL = gfx.lights || 0;
  for (var li = 0; li < NL; li++) { var pl = new THREE.PointLight(0xffc27a, 0, 16, 2); pl.position.set(64, -50, 64); scene.add(pl); lamps.push(pl); }
  var flashLight = new THREE.PointLight(0xffc46a, 0, 14, 2); flashLight.position.set(64, -50, 64); scene.add(flashLight);
  var GUN_LAYER = 1; // a arma na mão é desenhada por cima do cenário (não entra na parede quando você encosta ou gira perto dela)
  function gunLayerLights() { scene.traverse(function (o) { if (o.isLight) o.layers.enable(GUN_LAYER); }); }
  var torch = new THREE.SpotLight(0xfff2d6, 0, 34, 0.42, 0.55, 1.6); torch.position.set(64, -50, 64); scene.add(torch); scene.add(torch.target);
  var flatMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  var leafMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  leafMat.onBeforeCompile = function (sh) { // folhas contra o sol brilham por dentro (luz atravessando)
    sh.vertexShader = sh.vertexShader.replace('#include <lights_lambert_vertex>', '#include <lights_lambert_vertex>\n#if NUM_DIR_LIGHTS > 0\n{ vec3 vdd = normalize( mvPosition.xyz ); float bk = pow( max( dot( vdd, directionalLights[ 0 ].direction ), 0.0 ), 4.0 ); float leaf = step( color.r * 1.08, color.g ) * step( color.b * 1.25, color.g ); vLightFront += directionalLights[ 0 ].color * bk * 0.6 * leaf * color.rgb * 1.6; }\n#endif');
  };
  var groundTex = (function () { // textura de relevo do chão (normal map) feita aqui mesmo: torrões, pedrinhas e marcas
    var N = 128, cv = document.createElement('canvas'); cv.width = cv.height = N; var c = cv.getContext && cv.getContext('2d'); if (!c || !c.createImageData) return null; var img = c.createImageData(N, N); if (!img || !img.data) return null; var h = new Float32Array(N * N), r = P.mulberry(77);
    for (var k = 0; k < 900; k++) { var x0 = r() * N, y0 = r() * N, rad = 1 + r() * 4, a = (r() - 0.4) * 1.2; for (var y = -6; y <= 6; y++) for (var x = -6; x <= 6; x++) { var d = Math.hypot(x, y) / rad; if (d < 1) { var ix = ((Math.floor(x0 + x) % N) + N) % N, iy = ((Math.floor(y0 + y) % N) + N) % N; h[ix + iy * N] += a * (1 - d * d); } } }
    for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) { var dx = h[((i + 1) % N) + j * N] - h[((i + N - 1) % N) + j * N], dy = h[i + ((j + 1) % N) * N] - h[i + ((j + N - 1) % N) * N], l = Math.hypot(dx, dy, 1), o = (i + j * N) * 4; img.data[o] = (-dx / l * 0.5 + 0.5) * 255; img.data[o + 1] = (-dy / l * 0.5 + 0.5) * 255; img.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[o + 3] = 255; }
    c.putImageData(img, 0, 0); var t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  })();
  var groundMatHi = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 4, specular: 0x111111, normalMap: groundTex, normalScale: new THREE.Vector2(0.7, 0.7) });
  // Ultra: paredes, casas e objetos com relevo fino (bump), aspereza que varia (rugosidade) e reflexo do céu (mapa do ambiente)
  var propMeshes = [], SKY_LAYER = 3;
  var skyCube = new THREE.WebGLCubeRenderTarget(64, { format: THREE.RGBFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  var skyCubeCam = new THREE.CubeCamera(1, 400, skyCube); skyCubeCam.layers.set(SKY_LAYER); var skyCubeT = -1;
  var propMatHi = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 22, specular: 0x262626, envMap: skyCube.texture, reflectivity: 0.1, combine: THREE.MixOperation });
  propMatHi.onBeforeCompile = function (sh) {
    var NZ = 'float pdbH(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }\n' +
      'float pdbN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(pdbH(i), pdbH(i + vec3(1,0,0)), f.x), mix(pdbH(i + vec3(0,1,0)), pdbH(i + vec3(1,1,0)), f.x), f.y), mix(mix(pdbH(i + vec3(0,0,1)), pdbH(i + vec3(1,0,1)), f.x), mix(pdbH(i + vec3(0,1,1)), pdbH(i + vec3(1,1,1)), f.x), f.y), f.z); }\n';
    sh.vertexShader = 'varying vec3 vWP; varying vec3 vWN;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = 'varying vec3 vWP; varying vec3 vWN;\n' + NZ + sh.fragmentShader
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n { vec3 wp = vWP * 2.4; float e = 0.08, n0 = pdbN(wp) + 0.5 * pdbN(wp * 2.7); vec3 gr = vec3(pdbN(wp + vec3(e,0,0)) + 0.5 * pdbN((wp + vec3(e,0,0)) * 2.7) - n0, pdbN(wp + vec3(0,e,0)) + 0.5 * pdbN((wp + vec3(0,e,0)) * 2.7) - n0, pdbN(wp + vec3(0,0,e)) + 0.5 * pdbN((wp + vec3(0,0,e)) * 2.7) - n0) / e; gr -= dot(gr, vWN) * vWN; normal = normalize(normal - (viewMatrix * vec4(gr, 0.0)).xyz * 0.045); }')
      .replace('#include <specularmap_fragment>', '#include <specularmap_fragment>\n specularStrength *= 0.25 + 1.1 * pdbN(vWP * 0.8);');
  };
  function updateSkyCube() { if (gfx.preset !== 'ultra') return; if (Math.abs(tod.t - skyCubeT) < 0.01 && skyCubeT >= 0) return; skyCubeT = tod.t; var cp = locals()[0]; skyCubeCam.position.copy(cp && cp.cam ? cp.cam.position : sky.position); sky.position.copy(skyCubeCam.position); sky.updateMatrixWorld(true); skyCubeCam.update(renderer, scene); }
  var treeMeshes = [], detailMeshes = [], detailT = 0;
  function detailLOD(dt) {
    detailT -= dt; if (detailT > 0) return; detailT = 0.5;
    var on = gfx.preset !== 'baixo' && !(gfx.preset === 'auto' && TV_UA) && (gfx.dist || 125) >= 110, eyes = locals().filter(function (p) { return p.state !== 'plane'; }).map(function (p) { return p.cam ? p.cam.position : null; }).filter(Boolean);
    if (!eyes.length && attract) eyes = [attract.position];
    detailMeshes.forEach(function (m) { var v = false; if (on) for (var i = 0; i < eyes.length; i++) if (Math.hypot(eyes[i].x - m.userData.cx, eyes[i].z - m.userData.cz) < 75) { v = true; break; } m.visible = v; });
  }
  function richMats() { var hi = gfx.preset !== 'baixo' && !(gfx.preset === 'custom' && !gfx.fx) && !(gfx.preset === 'auto' && TV_UA); if (terrainMesh) terrainMesh.material = hi ? groundMatHi : flatMat; treeMeshes.forEach(function (m) { m.material = hi ? leafMat : flatMat; }); var ul = gfx.preset === 'ultra'; propMeshes.forEach(function (m) { m.material = ul ? propMatHi : flatMat; }); detailMeshes.forEach(function (m) { m.material = ul ? propMatHi : flatMat; }); }
  var basicV = new THREE.MeshBasicMaterial({ vertexColors: true });
  var terrainMesh, waterMesh, chunkMeshes = [];
  var worldReady = false, builtSeed = -1, builtMap = '';
  // mapa de Aquiraz: só aparece para escolher depois que o Marcus aprovar os prints (prévia: localStorage pdb-aqprev = 1)
  var AQ_ON = true; // aprovado pelo Marcus em 31/12
  G.map = AQ_ON && /^(vale|aquiraz)$/.test(P.store.get('pdb-map') || '') ? P.store.get('pdb-map') : 'vale';


  // ======================================================================
  // Aquiraz com vida: ônibus e carros circulando e figurantes andando nas calçadas.
  // Só enfeite: ninguém aqui pode ser atingido (não entram nos testes de tiro nem de explosão).
  // Com tiro ou explosão perto, os carros aceleram e os figurantes correm assustados.
  // ======================================================================
  var life = { on: false, cars: [], peds: [], g: null, alarms: [] };
  function lifeGeos() {
    if (GEO.life) return GEO.life;
    var L = {}, mk = function (fn) { var b = new W.Builder(); fn(b); return b.geometry(); };
    L.car = function (col) { return mk(function (b) {
      b.addGeo(B, mat(0, 0.55, 0, 0, 1.8, 0.6, 3.9), col); b.addGeo(B, mat(0, 1.05, 0.25, 0, 1.6, 0.5, 2.0), shade(col, 0.92));
      b.addGeo(B, mat(0, 1.06, 0.26, 0, 1.64, 0.36, 1.9), '#2b3a44'); b.addGeo(B, mat(0, 0.6, -1.96, 0, 1.5, 0.2, 0.04), '#d9d9d0');
      b.addGeo(B, mat(-0.62, 0.62, -1.96, 0, 0.3, 0.14, 0.04), '#fff6c0'); b.addGeo(B, mat(0.62, 0.62, -1.96, 0, 0.3, 0.14, 0.04), '#fff6c0');
      b.addGeo(B, mat(-0.62, 0.62, 1.96, 0, 0.3, 0.14, 0.04), '#d43a2a'); b.addGeo(B, mat(0.62, 0.62, 1.96, 0, 0.3, 0.14, 0.04), '#d43a2a');
      [[-0.9, -1.2], [0.9, -1.2], [-0.9, 1.25], [0.9, 1.25]].forEach(function (w) { b.addGeo(B, mat(w[0], 0.33, w[1], 0, 0.26, 0.66, 0.66), '#1d1d1b'); });
    }); };
    L.bus = mk(function (b) {
      b.addGeo(B, mat(0, 1.55, 0, 0, 2.5, 2.5, 10.5), '#f2efe4'); b.addGeo(B, mat(0, 0.75, 0, 0, 2.52, 0.6, 10.52), '#1f8a52'); b.addGeo(B, mat(0, 2.85, 0, 0, 2.4, 0.12, 10.3), '#d8d4c6');
      for (var i = -4; i <= 4; i++) { b.addGeo(B, mat(-1.26, 1.95, i * 1.1, 0, 0.04, 0.85, 0.95), '#2b3a44'); b.addGeo(B, mat(1.26, 1.95, i * 1.1, 0, 0.04, 0.85, 0.95), '#2b3a44'); }
      b.addGeo(B, mat(0, 1.85, -5.26, 0, 2.3, 1.3, 0.04), '#2b3a44'); b.addGeo(B, mat(0, 2.72, -5.27, 0, 1.6, 0.26, 0.04), '#ffcf4a');
      b.addGeo(B, mat(1.27, 1.35, -3.6, 0, 0.04, 2.0, 1.1), '#3a4a52');
      [[-1.1, -3.6], [1.1, -3.6], [-1.1, 3.4], [1.1, 3.4]].forEach(function (w) { b.addGeo(B, mat(w[0], 0.45, w[1], 0, 0.3, 0.9, 0.9), '#1d1d1b'); });
    });
    // figurantes em blocos: corpo (com cabeça e braços) e as duas pernas separadas para balançar
    L.person = function (t) {
      var skin = t.skin, top = t.top, hair = t.hair, k = t.h;
      var body = mk(function (b) {
        b.addGeo(B, mat(0, 1.15 * k, 0, 0, 0.5, 0.62 * k, 0.28), top);
        b.addGeo(B, mat(0, 1.62 * k, 0, 0, 0.3, 0.3, 0.3), skin);
        if (t.kind === 'mulher') { b.addGeo(B, mat(0, 1.7 * k, 0.05, 0, 0.34, 0.2, 0.36), hair); b.addGeo(B, mat(0, 1.42 * k, 0.14, 0, 0.32, 0.4, 0.08), hair); b.addGeo(B, mat(0, 0.78 * k, 0, 0, 0.56, 0.3, 0.34), t.legs); }
        else if (t.kind === 'jovem') { b.addGeo(B, mat(0, 1.8 * k, 0, 0, 0.34, 0.1, 0.34), t.cap); b.addGeo(B, mat(0, 1.77 * k, -0.2, 0, 0.3, 0.04, 0.16), t.cap); }
        else if (t.kind === 'idoso') { b.addGeo(B, mat(0, 1.79 * k, 0, 0, 0.32, 0.06, 0.32), hair); b.addGeo(B, mat(0.36, 0.5 * k, -0.12, 0, 0.05, 1.0 * k, 0.05), '#5b3e22'); }
        else b.addGeo(B, mat(0, 1.79 * k, 0, 0, 0.32, 0.07, 0.32), hair);
        b.addGeo(B, mat(-0.33, 1.13 * k, 0, 0, 0.14, 0.56 * k, 0.16), top); b.addGeo(B, mat(0.33, 1.13 * k, 0, 0, 0.14, 0.56 * k, 0.16), top);
        b.addGeo(B, mat(-0.33, 0.8 * k, 0, 0, 0.12, 0.12, 0.12), skin); b.addGeo(B, mat(0.33, 0.8 * k, 0, 0, 0.12, 0.12, 0.12), skin);
      });
      var leg = mk(function (b) { b.addGeo(B, mat(0, -0.38 * k, 0, 0, 0.2, 0.76 * k, 0.22), t.legs); b.addGeo(B, mat(0, -0.78 * k, -0.04, 0, 0.22, 0.08, 0.3), '#2a2420'); });
      return { body: body, leg: leg, hip: 0.84 * k };
    };
    var TYPES = [
      { kind: 'idoso', skin: '#c99a72', top: '#8a7a5c', legs: '#4a4a52', hair: '#d8d8d0', h: 0.95, spd: 0.8, run: 2.6, bend: 0.22 },
      { kind: 'mulher', skin: '#b07850', top: '#c0396b', legs: '#2f4a7a', hair: '#2a1a10', h: 0.97, spd: 1.2, run: 4.4, bend: 0 },
      { kind: 'homem', skin: '#d0a07a', top: '#3c6fb0', legs: '#2c3a50', hair: '#3a2a1a', h: 1.0, spd: 1.3, run: 4.8, bend: 0 },
      { kind: 'jovem', skin: '#8a5a3a', top: '#f0a020', legs: '#30302e', hair: '#1a1210', cap: '#c43a2a', h: 0.9, spd: 1.4, run: 5.4, bend: 0 },
      { kind: 'mulher', skin: '#e0b090', top: '#3aa07a', legs: '#6a4a8a', hair: '#7a4a20', h: 0.95, spd: 1.15, run: 4.2, bend: 0 },
      { kind: 'homem', skin: '#9a6a48', top: '#e8e2d0', legs: '#4a5a3a', hair: '#151010', h: 1.02, spd: 1.25, run: 4.9, bend: 0 }
    ];
    L.types = TYPES.map(function (t) { var g = L.person(t); g.t = t; return g; });
    L.carCols = ['#c8352b', '#e6e4dc', '#2f5fa0', '#3a3d40', '#d9b23a', '#6e7f86', '#8a2f2a'].map(function (c) { return L.car(c); });
    GEO.life = L; return L;
  }
  function clearLife() { if (life.g) { scene.remove(life.g); } life.g = null; life.cars = []; life.peds = []; life.on = false; life.alarms = []; }
  function roadPt(r, d) { // ponto a "d" metros do início da rua (polilinha), com a direção
    var p = r.p, acc = 0;
    for (var i = 0; i < p.length - 2; i += 2) { var dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz); if (acc + L >= d || i >= p.length - 4) { var t = L ? clamp((d - acc) / L, 0, 1) : 0; return { x: p[i] + dx * t, z: p[i + 1] + dz * t, dx: dx / (L || 1), dz: dz / (L || 1) }; } acc += L; }
    return { x: p[0], z: p[1], dx: 1, dz: 0 };
  }
  function roadLen(r) { if (r.len) return r.len; var p = r.p, L = 0; for (var i = 0; i < p.length - 2; i += 2) L += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); return (r.len = L); }
  function buildLife() {
    clearLife();
    if ((W.mapId !== 'aquiraz' && W.mapId !== 'grande') || !W.cityRoads) return;
    var L = lifeGeos(), low = gfx.preset === 'baixo' || G.tv, rr = P.mulberry(builtSeed + 77);
    var roads = W.cityRoads.filter(function (r) { return (r.k === 'A' || r.k === 'R') && roadLen(r) > 40; });
    var walks = W.cityRoads.filter(function (r) { return r.k !== 'P' && roadLen(r) > 25; });
    if (!roads.length) return;
    life.g = new THREE.Group(); scene.add(life.g); life.on = true;
    var nCars = low ? 4 : 9, nBus = low ? 1 : 2, nPed = low ? 10 : 24;
    for (var i = 0; i < nCars + nBus; i++) {
      var bus = i < nBus, r = roads[Math.floor(rr() * roads.length)], m = new THREE.Mesh(bus ? L.bus : L.carCols[i % L.carCols.length], flatMat);
      m.castShadow = !low; life.g.add(m);
      life.cars.push({ m: m, r: r, d: rr() * roadLen(r), dir: rr() < 0.5 ? 1 : -1, v: bus ? 5.5 : 7 + rr() * 3, bus: bus, len: bus ? 10.5 : 3.9, panic: 0 });
    }
    for (var j = 0; j < nPed; j++) {
      var ty = L.types[j % L.types.length], g = new THREE.Group(), bd = new THREE.Mesh(ty.body, flatMat), l1 = new THREE.Mesh(ty.leg, flatMat), l2 = new THREE.Mesh(ty.leg, flatMat);
      l1.position.set(-0.13, ty.hip, 0); l2.position.set(0.13, ty.hip, 0); g.add(bd); g.add(l1); g.add(l2); life.g.add(g);
      var wr = walks[Math.floor(rr() * walks.length)];
      life.peds.push({ g: g, bd: bd, l1: l1, l2: l2, t: ty.t, r: wr, d: rr() * roadLen(wr), dir: rr() < 0.5 ? 1 : -1, side: rr() < 0.5 ? 1 : -1, ph: rr() * 6, scare: 0, fx: 0, fz: 0, x: 0, z: 0, pause: 0 });
    }
  }
  function lifeAlarm(x, z, big) { if (life.on && life.alarms.length < 12) life.alarms.push({ x: x, z: z, r: big ? 45 : 32 }); }
  function updateLife(dt) {
    if (!life.on) return;
    var al = life.alarms; life.alarms = [];
    var watchers = locals();
    life.cars.forEach(function (c) {
      al.forEach(function (a) { if (Math.abs(a.x - c.m.position.x) + Math.abs(a.z - c.m.position.z) < a.r) c.panic = 5; });
      c.panic = Math.max(0, c.panic - dt);
      var len = roadLen(c.r), sp = c.v * (c.panic > 0 ? 1.7 : 1), pt = roadPt(c.r, c.d), hdx = pt.dx * c.dir, hdz = pt.dz * c.dir;
      var block = watchers.some(function (q) { var rx = q.x - pt.x, rz = q.z - pt.z, ah = rx * hdx + rz * hdz; return ah > 0 && ah < c.len / 2 + 5 && Math.abs(rx * hdz - rz * hdx) < 2.2; }) || vehicles.some(function (v) { if (v.dead) return false; var rx = v.x - pt.x, rz = v.z - pt.z, ah = rx * hdx + rz * hdz; return ah > 0 && ah < c.len / 2 + 6 && Math.abs(rx * hdz - rz * hdx) < 2.4; });
      c.spd = lerp(c.spd || 0, block ? 0 : sp, Math.min(1, dt * (block ? 4 : 1.2)));
      c.d += c.dir * c.spd * dt;
      if (c.d > len || c.d < 0) { // fim da rua: segue numa rua que encosta ali, ou faz o retorno
        var ex = roadPt(c.r, c.d > len ? len : 0), nx = null;
        W.cityRoads.forEach(function (r2) { if (nx || r2 === c.r || !(r2.k === 'A' || r2.k === 'R')) return; var p = r2.p, n = p.length; if (Math.hypot(p[0] - ex.x, p[1] - ex.z) < 7) nx = { r: r2, d: 1, dir: 1 }; else if (Math.hypot(p[n - 2] - ex.x, p[n - 1] - ex.z) < 7) nx = { r: r2, d: roadLen(r2) - 1, dir: -1 }; });
        if (nx && Math.random() < 0.8) { c.r = nx.r; c.d = nx.d; c.dir = nx.dir; } else { c.dir = -c.dir; c.d = clamp(c.d, 0, len); }
        pt = roadPt(c.r, c.d); hdx = pt.dx * c.dir; hdz = pt.dz * c.dir;
      }
      var lane = (c.r.w || 6) * 0.25 + (c.bus ? 0.3 : 0), px = pt.x - hdz * lane, pz = pt.z + hdx * lane;
      c.m.position.set(px, W.ground(px, pz) + 0.02, pz);
      var yaw = Math.atan2(-hdx, -hdz); c.m.rotation.y = c.yaw === undefined ? yaw : c.yaw + angDiff(c.yaw, yaw) * Math.min(1, dt * 5); c.yaw = c.m.rotation.y;
    });
    life.peds.forEach(function (h) {
      var t = h.t;
      al.forEach(function (a) { var d = Math.hypot(a.x - h.g.position.x, a.z - h.g.position.z); if (d < a.r) { h.scare = 6 + Math.random() * 3; var k = d || 1; h.fx = (h.g.position.x - a.x) / k; h.fz = (h.g.position.z - a.z) / k; h.cower = d < 10 && t.kind === 'idoso' ? 1.5 : 0; } });
      var moving, speed;
      if (h.scare > 0) { // correndo do tiro (sai da calçada), o idoso se encolhe antes de fugir
        h.scare -= dt; if (h.cower > 0) { h.cower -= dt; moving = false; speed = 0; }
        else { speed = t.run; var o = { x: h.g.position.x, y: h.g.position.y, z: h.g.position.z }, mx = h.fx * speed * dt, mz = h.fz * speed * dt; W.move(o, mx, mz, 0.001, 1.6); if (Math.hypot(o.x - h.g.position.x - mx, o.z - h.g.position.z - mz) > speed * dt * 0.5) { var tmp = h.fx; h.fx = -h.fz; h.fz = tmp; } h.g.position.x = clamp(o.x, 4, W.SIZE - 4); h.g.position.z = clamp(o.z, 4, W.SIZE - 4); h.g.rotation.y = Math.atan2(-h.fx, -h.fz); moving = true; }
        if (h.scare <= 0) { // passou o susto: volta a andar na calçada mais perto
          var best = null, bd2 = 1e9; W.cityRoads.forEach(function (r) { if (r.k === 'P') return; var L2 = roadLen(r); for (var d2 = 0; d2 < L2; d2 += 8) { var q = roadPt(r, d2), dd = Math.hypot(q.x - h.g.position.x, q.z - h.g.position.z); if (dd < bd2) { bd2 = dd; best = { r: r, d: d2 }; } } });
          if (best) { h.r = best.r; h.d = best.d; h.back = 1; }
        }
      } else {
        if (h.pause > 0) { h.pause -= dt; moving = false; speed = 0; }
        else {
          speed = t.spd; h.d += h.dir * speed * dt; var len2 = roadLen(h.r); if (h.d > len2 || h.d < 0) { h.dir = -h.dir; h.d = clamp(h.d, 0, len2); h.pause = 1 + Math.random() * 3; }
          if (Math.random() < dt * 0.02) h.pause = 2 + Math.random() * 4; // para um pouco (olha uma vitrine, conversa)
          var q2 = roadPt(h.r, h.d), off = (h.r.w || 6) / 2 + 1.3, tx = q2.x - q2.dz * off * h.side, tz = q2.z + q2.dx * off * h.side;
          if (h.back > 0) { h.back = Math.max(0, h.back - dt * 0.4); tx = lerp(tx, h.g.position.x, h.back); tz = lerp(tz, h.g.position.z, h.back); }
          h.g.position.x = tx; h.g.position.z = tz; h.g.rotation.y = Math.atan2(-q2.dx * h.dir, -q2.dz * h.dir); moving = true;
        }
      }
      h.g.position.y = W.floorAt(h.g.position.x, h.g.position.z, W.ground(h.g.position.x, h.g.position.z) + 0.6);
      h.ph += dt * (moving ? speed * 3.2 : 0); var sw = moving ? Math.sin(h.ph) * (h.scare > 0 ? 0.9 : 0.5) : 0;
      h.l1.rotation.x = sw; h.l2.rotation.x = -sw;
      h.bd.rotation.x = h.cower > 0 ? 0.6 : (h.scare > 0 ? 0.18 : t.bend || 0); h.bd.position.y = h.cower > 0 ? -0.3 : 0;
    });
  }
  function effMap() { return (G.kind || 'br') === 'br' ? 'grande' : G.map; } // Battle Royale usa o mapa grande; os outros modos usam pedaços (Vale ou Aquiraz)
  function buildWorld(seed) {
    [terrainMesh, waterMesh].concat(chunkMeshes).forEach(function (m) { if (m) { scene.remove(m); m.geometry.dispose(); } }); chunkMeshes = [];
    W.generate(seed, effMap()); builtSeed = seed; builtMap = W.mapId; setTimeout(buildLife, 0);
    terrainMesh = new THREE.Mesh(W.terrainGeometry(seed), flatMat); terrainMesh.receiveShadow = true;
    var tg0 = W.terrainGeometry && terrainMesh.geometry, pa = tg0.attributes.position, uv = new Float32Array(pa.count * 2);
    for (var ui = 0; ui < pa.count; ui++) { uv[ui * 2] = pa.getX(ui) / 3; uv[ui * 2 + 1] = pa.getZ(ui) / 3; } tg0.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    treeMeshes = [];
    propMeshes = []; W.propsGeometry().forEach(function (g) { var m = new THREE.Mesh(g, flatMat); m.castShadow = !g.userData.flat; m.receiveShadow = true; chunkMeshes.push(m); propMeshes.push(m); });
    W.treesGeometry().forEach(function (g) { var m = new THREE.Mesh(g, flatMat); m.castShadow = true; m.receiveShadow = true; chunkMeshes.push(m); treeMeshes.push(m); });
    // detalhes finos (móveis completos, faróis, capim): só do Médio para cima e só perto de alguém
    detailMeshes = []; var dk = W.detailCenters ? W.detailCenters() : [];
    (W.detailGeometry ? W.detailGeometry() : []).forEach(function (g, i) { var m = new THREE.Mesh(g, flatMat); m.receiveShadow = true; var kk = (dk[i] || '0_0').split('_'); m.userData.cx = +kk[0] * 64 + 32; m.userData.cz = +kk[1] * 64 + 32; m.visible = false; chunkMeshes.push(m); detailMeshes.push(m); });
    detailT = 0;
    richMats();
    waterMesh = new THREE.Mesh(W.waterGeometry(), waterMatFor());
    if (W.cityData && !W.cityData.water.length) waterMesh.visible = false; // cidade sem açude no recorte: sem água
    [terrainMesh, waterMesh].concat(chunkMeshes).forEach(function (m) { m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); });
    if (W.SIZE > 300) chunkMeshes.forEach(function (m) { var at = m.geometry.attributes; ['position', 'color', 'normal'].forEach(function (k) { if (at[k] && at[k].onUpload) at[k].onUpload(function () { this.array = null; }); }); }); // mapa grande: depois de ir para a placa de vídeo, a cópia na memória sai
    smokes.forEach(function (s) { scene.remove(s.s); }); smokes.length = 0;
    W.smokes.forEach(function (s) { addSmoke(s[0], s[1], s[2]); });
    renderer.shadowMap.needsUpdate = true;
    minimap = makeMinimap();
    makeChests(seed); makeVehicles(seed); placeLamps(); makeSigns(); buildRevanche(); buildResgate();
    worldReady = true;
  }

  // postes de luz nas casas (acendem ao anoitecer)
  var lampMeshes = [];
  function placeLamps() {
    lampMeshes.forEach(function (m) { scene.remove(m); }); lampMeshes = [];
    var spots = W.lootSpots.filter(function (a) { return a[2] === undefined; }).sort(function (a, b) { return Math.hypot(a[0] - W.CX, a[1] - W.CZ) - Math.hypot(b[0] - W.CX, b[1] - W.CZ); });
    var used = [];
    for (var i = 0; i < spots.length && used.length < Math.max(NL, 6); i++) {
      var s0 = spots[i]; if (used.some(function (u) { return Math.hypot(u[0] - s0[0], u[1] - s0[1]) < 12; })) continue;
      used.push(s0);
    }
    used.forEach(function (s0, k) {
      var gy = W.floorAt(s0[0], s0[1], W.ground(s0[0], s0[1]) + 3);
      var m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), new THREE.MeshBasicMaterial({ color: 0x4a4436 }));
      m.position.set(s0[0], gy + 2.4, s0[1]); scene.add(m); lampMeshes.push(m);
      if (lamps[k]) lamps[k].position.set(s0[0], gy + 2.3, s0[1]);
    });
  }
  // ciclo do dia: amanhecer, dia, entardecer e noite
  var TOD = [ // t, céu topo, céu meio, horizonte, névoa, sol cor, sol força, céu luz, chão luz, força hemi, altura do sol
    [0.00, '#3a4c7e', '#e09a7a', '#f2b27a', '#c4ae9e', '#ffb27a', 0.55, '#d9c7d4', '#6a5c48', 0.62, 0.12],
    [0.12, '#79ade0', '#bcd8ee', '#eef0e2', '#cddfe8', '#fff3dc', 0.85, '#e8f2ff', '#8a9468', 0.88, 0.55],
    [0.45, '#79ade0', '#bcd8ee', '#eef0e2', '#cddfe8', '#fff3dc', 0.85, '#e8f2ff', '#8a9468', 0.88, 0.75],
    [0.60, '#4a5f96', '#e8956a', '#f6b866', '#d0a487', '#ff9a55', 0.65, '#ecc6ae', '#6a5640', 0.62, 0.14],
    [0.72, '#0d1430', '#1f2c52', '#3a4566', '#283247', '#8fa8ff', 0.2, '#6a80b8', '#2a3244', 0.45, 0.5],
    [0.90, '#0d1430', '#1f2c52', '#3a4566', '#283247', '#8fa8ff', 0.2, '#6a80b8', '#2a3244', 0.45, 0.5],
    [1.00, '#24345e', '#d98a6a', '#f2b27a', '#b9a596', '#ffb27a', 0.55, '#c9b7c8', '#4a4030', 0.42, 0.12]
  ];
  var tod = { t: 0.15, night: 0, last: -1, shadowT: 0 };
  function mixHex(a, b, k) { var x = hexRgb(a), y = hexRgb(b); return [lerp(x[0], y[0], k), lerp(x[1], y[1], k), lerp(x[2], y[2], k)]; }
  function todSample(t) {
    t = ((t % 1) + 1) % 1; var i = 0; while (i < TOD.length - 2 && TOD[i + 1][0] <= t) i++;
    var a = TOD[i], b = TOD[i + 1], k = clamp((t - a[0]) / (b[0] - a[0]), 0, 1); k = k * k * (3 - 2 * k);
    var o = {}; ['top', 'mid', 'hor', 'fog', 'sun'].forEach(function (n, j) { o[n] = mixHex(a[1 + j], b[1 + j], k); });
    o.sunI = lerp(a[6], b[6], k); o.sky = mixHex(a[7], b[7], k); o.gnd = mixHex(a[8], b[8], k); o.hemiI = lerp(a[9], b[9], k); o.elev = lerp(a[10], b[10], k);
    o.night = t > 0.64 && t < 0.97 ? clamp(Math.min((t - 0.64) / 0.06, (0.97 - t) / 0.05), 0, 1) : 0;
    return o;
  }
  function applyTod(force) {
    if (!force && Math.abs(tod.t - tod.last) < 0.002) return;
    tod.last = tod.t;
    var o = todSample(tod.t), wet = weather.rain ? 1 : 0;
    // céu
    var g = sky.geometry, pp = g.attributes.position, col = g.attributes.color;
    for (var i = 0; i < pp.count; i++) {
      var y = pp.getY(i) / 150, c;
      if (y > 0.18) { var t1 = clamp((y - 0.18) / 0.7, 0, 1); c = [lerp(o.mid[0], o.top[0], t1), lerp(o.mid[1], o.top[1], t1), lerp(o.mid[2], o.top[2], t1)]; }
      else { var t2 = clamp((y + 0.05) / 0.23, 0, 1); c = [lerp(o.hor[0], o.mid[0], t2), lerp(o.hor[1], o.mid[1], t2), lerp(o.hor[2], o.mid[2], t2)]; }
      col.setXYZ(i, c[0], c[1], c[2]);
    }
    col.needsUpdate = true;
    var fogC = new THREE.Color(o.fog[0], o.fog[1], o.fog[2]); if (wet) fogC.lerp(FOG_WET, 0.6 * (1 - o.night));
    scene.fog.color.copy(fogC);
    scene.fog.far = (wet ? 95 : gfx.dist || 125) * (1 - o.night * 0.25); scene.fog.near = (wet ? 24 : 38) * (1 - o.night * 0.3);
    var farC = W.SIZE > 300 && (gfx.dist || 125) <= 95 ? scene.fog.far + 12 : Math.max(175, scene.fog.far + 15); // mapa grande no gráfico Baixo (TV): só desenha até a neblina players.forEach(function (pp) { if (pp && pp.cam && Math.abs(pp.cam.far - farC) > 1) { pp.cam.far = farC; pp.cam.updateProjectionMatrix(); } });
    sun.color.setRGB(o.sun[0], o.sun[1], o.sun[2]); sun.intensity = o.sunI * (wet ? 0.45 : 1);
    hemi.color.setRGB(o.sky[0], o.sky[1], o.sky[2]); hemi.groundColor.setRGB(o.gnd[0], o.gnd[1], o.gnd[2]); hemi.intensity = o.hemiI * (wet ? 0.9 : 1);
    var az = tod.t * Math.PI * 2 + 0.6, el = 25 + o.elev * 85;
    sun.position.set(shadowFocus.x + Math.cos(az) * 70, el, shadowFocus.z + Math.sin(az) * 70); sun.target.position.set(shadowFocus.x, 0, shadowFocus.z); sun.target.updateMatrixWorld();
    if (sunSprite) { sunSprite.position.set(Math.cos(az) * 90, 18 + o.elev * 80, Math.sin(az) * 90); sunSprite.material.color.setRGB(o.night ? 0.75 : 1, o.night ? 0.82 : 1, o.night ? 1 : 1); sunSprite.scale.setScalar(o.night ? 14 : 34); }
    clouds.material.emissive.setRGB(0.53 * (1 - o.night * 0.8), 0.6 * (1 - o.night * 0.8), 0.67 * (1 - o.night * 0.7));
    tod.night = o.night;
    lamps.forEach(function (l) { l.intensity = o.night * 1.6; });
    lampMeshes.forEach(function (m) { m.material.color.setHex(o.night > 0.3 ? 0xffd28a : 0x4a4436); });
    if (gfx.shadows === 1) renderer.shadowMap.needsUpdate = true;
  }
  // Céu em degradê, sol e nuvens low-poly
  var sunSprite = null;
  var sky = (function () {
    var g = new THREE.SphereGeometry(150, 20, 12), p = g.attributes.position, cols = [];
    var c0 = hexRgb(SKY[0]), c1 = hexRgb(SKY[1]), c2 = hexRgb(SKY[2]);
    for (var i = 0; i < p.count; i++) {
      var y = p.getY(i) / 150, c;
      if (y > 0.18) { var t = clamp((y - 0.18) / 0.7, 0, 1); c = [lerp(c1[0], c0[0], t), lerp(c1[1], c0[1], t), lerp(c1[2], c0[2], t)]; }
      else { var t2 = clamp((y + 0.05) / 0.23, 0, 1); c = [lerp(c2[0], c1[0], t2), lerp(c2[1], c1[1], t2), lerp(c2[2], c1[2], t2)]; }
      cols.push(c[0], c[1], c[2]);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    var m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    m.renderOrder = -10; scene.add(m);
    var cv = document.createElement('canvas'); cv.width = cv.height = 64;
    var sg = cv.getContext('2d'), gr = sg.createRadialGradient(32, 32, 3, 32, 32, 32);
    gr.addColorStop(0, '#fffdf0'); gr.addColorStop(0.25, 'rgba(255,246,215,.95)'); gr.addColorStop(1, 'rgba(255,236,190,0)');
    sg.fillStyle = gr; sg.fillRect(0, 0, 64, 64);
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), fog: false, depthWrite: false, transparent: true }));
    s.scale.set(34, 34, 1); s.position.set(70, 80, -50); m.add(s); sunSprite = s;
    return m;
  })();
  var clouds = (function () {
    var b = new W.Builder(), r = P.mulberry(42);
    for (var i = 0; i < 22; i++) {
      var x = r() * 220 - 46, z = r() * 220 - 46, y = 55 + r() * 12;
      for (var k = 0; k < 4; k++) b.addGeo(new THREE.IcosahedronGeometry(3 + r() * 4, 0), W.mat(x + k * 4 - 6, y + r() * 2, z + (r() - 0.5) * 5, r() * 6, 1.4, 0.55, 1), '#ffffff', 1.2, r);
    }
    var m = new THREE.Mesh(b.geometry(), new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x8899aa, fog: false }));
    scene.add(m); return m;
  })();

  sky.layers.enable(SKY_LAYER); clouds.layers.enable(SKY_LAYER); if (sunSprite) sunSprite.layers.enable(SKY_LAYER); // o céu também vai para o mapa do ambiente do Ultra
  // água do Alto/Ultra: ondas, brilho do sol e reflexo (no Ultra, reflexo de verdade do cenário)
  var waterLo = new THREE.MeshLambertMaterial({ color: 0x4fb3c4, transparent: true, opacity: 0.8 });
  var reflRT = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat });
  var waterHi = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: 0 }, refl: { value: 0 }, tRefl: { value: null }, tm: { value: new THREE.Matrix4() }, sunDir: { value: new THREE.Vector3(0.5, 0.8, -0.3) }, skyC: { value: new THREE.Color(SKY[1]) }, deepC: { value: new THREE.Color(0x1f7f93) } }]),
    vertexShader: ['#include <fog_pars_vertex>', 'uniform mat4 tm; varying vec4 vR; varying vec3 vW;', 'void main() {', ' vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vR = tm * wp;', ' vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;', ' #include <fog_vertex>', '}'].join('\n'),
    fragmentShader: ['#include <fog_pars_fragment>', 'uniform float t; uniform float refl; uniform sampler2D tRefl; uniform vec3 sunDir; uniform vec3 skyC; uniform vec3 deepC; varying vec4 vR; varying vec3 vW;', 'void main() {',
      ' vec2 p = vW.xz;',
      ' vec3 n = normalize(vec3(cos(p.x * 0.35 + t * 1.1) * 0.16 + cos((p.x + p.y) * 0.9 + t * 1.7) * 0.07 + cos(p.x * 2.3 - t * 2.6) * 0.03, 1.0, cos(p.y * 0.42 - t * 0.9) * 0.16 + sin((p.x - p.y) * 1.1 - t * 1.3) * 0.07 + sin(p.y * 2.1 + t * 2.2) * 0.03));',
      ' vec3 v = normalize(cameraPosition - vW); float fr = 0.2 + 0.72 * pow(1.0 - max(dot(v, n), 0.0), 3.0);',
      ' vec3 rc = mix(skyC, vec3(1.0), 0.15); if (refl > 0.5) { vec4 r = vR; r.xy += n.xz * 0.06 * r.w; rc = texture2DProj(tRefl, r).rgb; }',
      ' vec3 c = mix(deepC + vec3(0.0, 0.05, 0.04) * (n.x + n.z), rc, fr);',
      ' c += vec3(1.0, 0.95, 0.8) * pow(max(dot(reflect(-sunDir, n), v), 0.0), 220.0) * 0.45;',
      ' gl_FragColor = vec4(c, 0.88);', ' #include <fog_fragment>', '}'].join('\n'),
    transparent: true, fog: true
  });
  var mirror = { cam: new THREE.PerspectiveCamera(), plane: new THREE.Plane(), clip: new THREE.Vector4(), q: new THREE.Vector4(), v: new THREE.Vector3(), d: new THREE.Vector3(), up: new THREE.Vector3() };
  function waterMatFor() { return gfx.bloom || gfx.water ? waterHi : waterLo; }
  function renderReflection(cam) { // reflexo planar do Ultra: o cenário espelhado na água, numa imagem de meia resolução
    var h = W.WATER, mc = mirror.cam, cp = cam.position; if (cp.y < h + 0.3) return false;
    if (reflRT.width !== Math.max(8, RW >> 1)) reflRT.setSize(Math.max(8, RW >> 1), Math.max(8, RH >> 1));
    cam.getWorldDirection(mirror.d); mc.position.set(cp.x, 2 * h - cp.y, cp.z);
    mirror.up.set(0, 1, 0).applyQuaternion(cam.quaternion); mirror.up.y = -mirror.up.y; mc.up.copy(mirror.up);
    mirror.v.copy(cp).add(mirror.d); mirror.v.y = 2 * h - mirror.v.y; mc.lookAt(mirror.v);
    mc.near = cam.near; mc.far = cam.far; mc.projectionMatrix.copy(cam.projectionMatrix); mc.updateMatrixWorld(); mc.matrixWorldInverse.copy(mc.matrixWorld).invert();
    waterHi.uniforms.tm.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mc.projectionMatrix).multiply(mc.matrixWorldInverse);
    mirror.plane.set(new THREE.Vector3(0, 1, 0), -h).applyMatrix4(mc.matrixWorldInverse); mirror.clip.set(mirror.plane.normal.x, mirror.plane.normal.y, mirror.plane.normal.z, mirror.plane.constant);
    var e = mc.projectionMatrix.elements, q = mirror.q;
    q.x = (Math.sign(mirror.clip.x) + e[8]) / e[0]; q.y = (Math.sign(mirror.clip.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14];
    mirror.clip.multiplyScalar(2 / mirror.clip.dot(q)); e[2] = mirror.clip.x; e[6] = mirror.clip.y; e[10] = mirror.clip.z + 1; e[14] = mirror.clip.w;
    var wv = waterMesh.visible; waterMesh.visible = false; renderer.setRenderTarget(reflRT); renderer.setScissorTest(false); renderer.clear(); renderer.render(scene, mc); waterMesh.visible = wv;
    waterHi.uniforms.tRefl.value = reflRT.texture; return true;
  }
  // partículas no ar (poeira e pólen de dia, vaga-lumes de noite) em volta de quem joga: gráfico Alto e Ultra
  var motes = (function () {
    var N = 260, pos = new Float32Array(N * 3), base = new Float32Array(N * 3), r = P.mulberry(7);
    for (var i = 0; i < N * 3; i++) base[i] = r() * 30;
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var cv = document.createElement('canvas'); cv.width = cv.height = 32; var cx = cv.getContext('2d'), gr = cx.createRadialGradient(16, 16, 1, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(1, 'rgba(255,255,240,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, 32, 32);
    var m = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.09, map: new THREE.CanvasTexture(cv), transparent: true, opacity: 0.55, depthWrite: false, color: 0xfff6dc }));
    m.frustumCulled = false; m.visible = false; scene.add(m);
    return { m: m, update: function (cp, t, night) {
      for (var i = 0; i < N; i++) { var k = i * 3, ox = base[k] + Math.sin(t * 0.3 + i) * 0.8 + t * 0.25, oy = base[k + 1] + Math.sin(t * 0.21 + i * 1.7) * 0.6, oz = base[k + 2] + Math.cos(t * 0.27 + i) * 0.8;
        pos[k] = cp.x + ((ox - cp.x) % 30 + 30) % 30 - 15; pos[k + 1] = cp.y + ((oy - cp.y) % 12 + 12) % 12 - 5; pos[k + 2] = cp.z + ((oz - cp.z) % 30 + 30) % 30 - 15; }
      g.attributes.position.needsUpdate = true;
      m.material.color.setHex(night > 0.4 ? 0xd8ff7a : 0xfff6dc); m.material.size = night > 0.4 ? 0.14 : 0.09; m.material.opacity = night > 0.4 ? 0.9 : 0.5;
    } };
  })();

  // Fumaça
  var smokeTex = (function () {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(80,78,72,.9)'); gr.addColorStop(1, 'rgba(80,78,72,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  var smokes = [];
  function addSmoke(x, y, z) {
    for (var i = 0; i < 7; i++) {
      var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.5 }));
      scene.add(s); smokes.push({ s: s, x: x, y: y, z: z, t: i / 7 });
    }
  }

  // granada de fumaça: nuvem que tapa a visão de todos (jogadores e bots)
  var smokeTex2 = (function () {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    gr.addColorStop(0, 'rgba(225,226,222,1)'); gr.addColorStop(0.55, 'rgba(210,211,206,.85)'); gr.addColorStop(1, 'rgba(200,200,196,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
  })();
  var smokeClouds = [], SMOKE_LIFE = 18, SMOKE_R = 5.2, smokeCoreGeo = null;
  function addSmokeCloud(x, y, z) {
    var mt = new THREE.SpriteMaterial({ map: smokeTex2, transparent: true, depthWrite: false, opacity: 0, fog: true });
    var sp = [], r = P.mulberry(Math.round(x * 31 + z * 7));
    for (var i = 0; i < (gfx.preset === 'baixo' ? 30 : 44); i++) { var s0 = new THREE.Sprite(mt); var a = r() * 6.28, d = (i % 3 ? 0.6 + 0.45 * Math.sqrt(r()) : Math.sqrt(r()) * 0.6) * SMOKE_R; /* 2 de cada 3 bolas na borda: a borda fica tão densa quanto o meio */ s0.userData = { ox: Math.cos(a) * d, oz: Math.sin(a) * d, oy: r() < 0.7 ? r() * 2.2 : r() * 3.6, sz: 4.4 + r() * 2.8, ph: r() * 6 }; scene.add(s0); sp.push(s0); }
    // miolo denso: uma massa cinza sem buracos no meio da nuvem (as bolinhas sozinhas deixavam ver através)
    if (!smokeCoreGeo) { smokeCoreGeo = new THREE.IcosahedronGeometry(1, 1); }
    var core = new THREE.Mesh(smokeCoreGeo, new THREE.MeshLambertMaterial({ color: 0xc9cac4, transparent: true, opacity: 0, depthWrite: false, fog: true, flatShading: true })); core.renderOrder = -1; scene.add(core);
    smokeClouds.push({ x: x, y: y, z: z, t: 0, mt: mt, sp: sp, core: core });
    if (smokeClouds.length > 8) { var o = smokeClouds.shift(); o.sp.forEach(function (q) { scene.remove(q); }); scene.remove(o.core); }
  }
  function inSmoke(x, y, z) { var best = 0; smokeClouds.forEach(function (c) { var k = smokeK(c), d = Math.hypot(x - c.x, (y - c.y - 1.4) * 1.4, z - c.z), R = SMOKE_R * (0.6 + 0.4 * k); if (d < R) best = Math.max(best, k * clamp((R - d) / (R * 0.45), 0, 1)); }); return best; } // 0 a 1: quanto a câmera está dentro da fumaça
  function smokeK(c) { return c.t < 1.5 ? c.t / 1.5 : c.t > SMOKE_LIFE - 3 ? Math.max(0, (SMOKE_LIFE - c.t) / 3) : 1; }
  function updateSmokeClouds(dt) {
    for (var i = smokeClouds.length - 1; i >= 0; i--) {
      var c = smokeClouds[i]; c.t += dt; var k = smokeK(c);
      c.mt.opacity = 0.97 * k; c.core.position.set(c.x, c.y + 1.5 * k, c.z); c.core.scale.set(SMOKE_R * 0.95 * (0.4 + 0.6 * k), 2.6 * k + 0.2, SMOKE_R * 0.95 * (0.4 + 0.6 * k)); c.core.rotation.y += dt * 0.05; c.core.material.opacity = 0.96 * k; c.core.material.depthWrite = k > 0.9;
      c.sp.forEach(function (q) { var u = q.userData; u.ph += dt * 0.3; q.position.set(c.x + u.ox * (0.5 + k * 0.5) + Math.sin(u.ph) * 0.3, c.y + 0.6 + u.oy * k, c.z + u.oz * (0.5 + k * 0.5) + Math.cos(u.ph) * 0.3); q.scale.setScalar(u.sz * (0.4 + k * 0.6)); });
      if (c.t >= SMOKE_LIFE) { c.sp.forEach(function (q) { scene.remove(q); }); scene.remove(c.core); smokeClouds.splice(i, 1); }
    }
  }
  // a linha entre dois pontos passa por dentro de alguma nuvem de fumaça?
  function smokeBlocks(ax, ay, az, bx, by, bz) {
    for (var i = 0; i < smokeClouds.length; i++) {
      var c = smokeClouds[i], k = smokeK(c); if (k < 0.25) continue;
      var R = SMOKE_R * (0.75 + 0.45 * k), cx = c.x, cy = c.y + 1.6, cz = c.z; // bloqueia até um pouco além da borda que se vê
      if (Math.hypot(bx - cx, bz - cz) < R && by < c.y + 4.5) return true; if (Math.hypot(ax - cx, az - cz) < R && ay < c.y + 4.5) return true; // quem está dentro da nuvem não vê nem é visto
      var dx = bx - ax, dy = by - ay, dz = bz - az, l2 = dx * dx + dy * dy + dz * dz || 1;
      var t = clamp(((cx - ax) * dx + (cy - ay) * dy + (cz - az) * dz) / l2, 0, 1);
      var px = ax + dx * t - cx, py = (ay + dy * t - cy) * 0.5, pz = az + dz * t - cz;
      if (px * px + py * py + pz * pz < R * R) return true;
    }
    return false;
  }
  function clearSmokeClouds() { smokeClouds.forEach(function (c) { scene.remove(c.core); c.sp.forEach(function (q) { scene.remove(q); }); }); smokeClouds.length = 0; }

  // Parede da área segura
  // gás: parede animada na borda da área segura + nuvens rasteiras do lado de fora
  var GAS_COL = new THREE.Color(0.62, 0.76, 0.28);
  var gasMat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, col: { value: GAS_COL }, k: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform float t; uniform vec3 col; uniform float k; varying vec2 vUv;',
      'float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }',
      'void main(){ vec2 q = vec2(vUv.x * 160.0, vUv.y * 9.0);',
      ' float n = vn(q + vec2(t * 0.6, -t * 0.35)) * 0.6 + vn(q * 2.3 + vec2(-t * 0.9, t * 0.2)) * 0.4;',
      ' float a = (0.62 - vUv.y * 0.5) * (0.55 + n * 0.75) * k;',
      ' gl_FragColor = vec4(mix(col * 0.8, col * 1.15, n), clamp(a, 0.0, 0.85)); }'
    ].join('\n'), transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false
  });
  var zoneWall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 80, 96, 1, true), gasMat);
  zoneWall.position.y = 30; zoneWall.renderOrder = 2; scene.add(zoneWall);
  var gasPuffs = (function () {
    var cv = document.createElement('canvas'); cv.width = cv.height = 64; var g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.5, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    var N = 420, pos = new Float32Array(N * 3), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var m = new THREE.Points(geo, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(cv), color: 0xa9c652, size: 16, sizeAttenuation: true, transparent: true, opacity: 0.42, depthWrite: false, fog: false }));
    m.frustumCulled = false; m.renderOrder = 3; scene.add(m);
    var r = P.mulberry(7), A0 = [], O0 = [], H0 = [];
    for (var i = 0; i < N; i++) { A0.push(r() * 6.283); O0.push(1 + r() * 22); H0.push(r() * 6); }
    return { m: m, N: N, pos: pos, a: A0, o: O0, h: H0, t: 0 };
  })();
  function updateGas(dt) {
    var on = G.st === 'play'; zoneWall.visible = on; gasPuffs.m.visible = on; if (!on) return;
    gasMat.uniforms.t.value += dt;
    var q = gfx.preset === 'baixo' ? 120 : gfx.preset === 'medio' ? 230 : gfx.preset === 'ultra' ? 420 : 320;
    gasPuffs.geo = gasPuffs.m.geometry; gasPuffs.geo.setDrawRange(0, q);
    gasPuffs.t -= dt; if (gasPuffs.t > 0) return; gasPuffs.t = 0.2;
    var P0 = gasPuffs.pos, rr = Math.max(1, zone.r);
    for (var i = 0; i < q; i++) {
      gasPuffs.a[i] += 0.02 / Math.max(1, rr / 40);
      var a = gasPuffs.a[i], d = rr + gasPuffs.o[i], x = zone.cx + Math.cos(a) * d, z = zone.cz + Math.sin(a) * d;
      P0[i * 3] = x; P0[i * 3 + 1] = W.ground(clamp(x, 0, W.SIZE), clamp(z, 0, W.SIZE)) + 1.5 + gasPuffs.h[i]; P0[i * 3 + 2] = z;
    }
    gasPuffs.m.geometry.attributes.position.needsUpdate = true;
  }
  // quanto do gás cada jogador sente (0 = limpo, 1 = dentro do gás)
  function gasLevel(p) {
    if (G.st !== 'play' || !p || p.state === 'plane' || p.state === 'out') return 0;
    var d = Math.hypot(p.x - zone.cx, p.z - zone.cz) - zone.r;
    return d > 0 ? clamp(0.6 + d / 25, 0.6, 1) : clamp(1 + d / 10, 0, 1) * 0.3;
  }

  // Rastros, faíscas, sombras redondas
  var tracers = [];
  for (var ti = 0; ti < 56; ti++) {
    var tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 1], 3));
    var tl = new THREE.Line(tg, new THREE.LineBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0, fog: false }));
    tl.frustumCulled = false; tl.visible = false; scene.add(tl); tracers.push({ l: tl, t: 0 });
  }
  var tracerIx = 0;
  function tracer(a, b, col) {
    var T = tracers[tracerIx++ % tracers.length], p = T.l.geometry.attributes.position;
    p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y, b.z); p.needsUpdate = true;
    T.l.material.color.setHex(col || 0xffe9a0); T.t = 0.09; T.l.visible = true;
  }
  var partGeo = new THREE.TetrahedronGeometry(0.08, 0), parts = [], partIx = 0;
  var partMats = { gold: new THREE.MeshBasicMaterial({ color: 0xffd34a, fog: false }), armor: new THREE.MeshBasicMaterial({ color: 0x5fb2ff, fog: false }), dust: new THREE.MeshBasicMaterial({ color: 0xb9a985 }), hit: new THREE.MeshBasicMaterial({ color: 0xc9412c }), heal: new THREE.MeshBasicMaterial({ color: 0x8be37f, fog: false }), spark: new THREE.MeshBasicMaterial({ color: 0xffc35a, fog: false }) };
  for (var pi = 0; pi < 100; pi++) { var pm = new THREE.Mesh(partGeo, partMats.dust); pm.visible = false; scene.add(pm); parts.push({ m: pm, vx: 0, vy: 0, vz: 0, t: 0 }); }
  function burst(x, y, z, kind, n) {
    for (var i = 0; i < n; i++) {
      var p = parts[partIx++ % parts.length];
      p.m.material = partMats[kind]; p.m.position.set(x, y, z); p.m.visible = true;
      p.vx = (rnd() - 0.5) * 4; p.vy = rnd() * 4 + 1; p.vz = (rnd() - 0.5) * 4; p.t = 0.35 + rnd() * 0.3;
    }
  }
  var blobGeo = new THREE.CircleGeometry(0.42, 10); blobGeo.rotateX(-Math.PI / 2);
  var blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false });
  function blob() { var m = new THREE.Mesh(blobGeo, blobMat); scene.add(m); return m; }

  // ======================================================================
  // Modelos low-poly
  // ======================================================================
  var B = W.BOX, mat = W.mat, GEO = {};
  function cyl(rt, rb, h, seg) { return new THREE.CylinderGeometry(rt, rb, h, seg || 6); }
  function shade(h, k) { var n = parseInt(String(h).slice(1), 16) || 0, f = function (v) { return ('0' + Math.max(0, Math.min(255, Math.round(v * k))).toString(16)).slice(-2); }; return '#' + f(n >> 16 & 255) + f(n >> 8 & 255) + f(n & 255); }
  function gunInto(b, kind, ox, oy, oz, gold, skin) { // arma apontando para -z
    var G1 = gold ? '#b8902e' : skin || '#2b2e31', G2 = gold ? '#8f6f22' : skin ? shade(skin, 0.78) : '#3b3f43', WD = skin ? shade(skin, 0.62) : '#7a5532';
    function bx(x, y, z, w, h, d, c, rx) { b.addGeo(B, mat(ox + x, oy + y, oz + z, 0, w, h, d, rx || 0), c); }
    function br(x, y, z, r, l, c) { var g = cyl(r, r, l, 6); g.rotateX(Math.PI / 2); b.addGeo(g, mat(ox + x, oy + y, oz + z), c); }
    if (kind === 'pistola') {
      bx(0, 0, -0.14, 0.06, 0.07, 0.26, G1); bx(0, -0.08, -0.04, 0.055, 0.13, 0.07, G2, 0.25); br(0, 0.005, -0.3, 0.014, 0.06, '#111');
    } else if (kind === 'rajada') {
      bx(0, 0, -0.25, 0.08, 0.09, 0.42, G1); br(0, 0.01, -0.52, 0.018, 0.16, '#111'); bx(0, -0.13, -0.24, 0.05, 0.18, 0.07, G2, 0.1);
      bx(0, -0.08, -0.05, 0.06, 0.1, 0.07, G2, 0.3); bx(0, 0.01, 0.06, 0.04, 0.05, 0.22, G1); bx(0, 0.065, -0.22, 0.03, 0.04, 0.1, '#1b1d1f');
    } else if (kind === 'escopeta') {
      br(0, 0.02, -0.5, 0.03, 0.75, G1); br(0, -0.04, -0.45, 0.024, 0.55, G2); bx(0, -0.05, -0.42, 0.07, 0.06, 0.22, WD);
      bx(0, -0.01, -0.06, 0.075, 0.1, 0.18, G1); bx(0, -0.05, 0.16, 0.07, 0.11, 0.28, WD, -0.12);
    } else if (kind === 'precisao') {
      br(0, 0.02, -0.62, 0.016, 0.82, G1); bx(0, 0, -0.18, 0.08, 0.1, 0.4, '#4a5232'); br(0, 0.11, -0.2, 0.03, 0.32, '#1b1d1f');
      br(0, 0.11, -0.37, 0.036, 0.04, '#1b1d1f'); bx(0, 0.112, -0.395, 0.04, 0.04, 0.005, '#7fd0ff'); bx(0, -0.1, -0.08, 0.05, 0.12, 0.07, G2, 0.3);
      bx(0, -0.02, 0.15, 0.07, 0.12, 0.3, '#4a5232', -0.1); bx(0, -0.06, -0.42, 0.02, 0.12, 0.02, G2, 0.5);
    } else if (kind === 'bazuca' || kind === 'teleguiada') { // tubo verde-oliva, empunhadura e mira; a guiada tem o sensor com lente vermelha
      var TB = kind === 'bazuca' ? '#4f5a34' : '#3f4a52'; br(0, 0.03, -0.25, 0.065, 1.05, TB); br(0, 0.03, -0.79, 0.078, 0.08, '#2b2e31'); br(0, 0.03, 0.29, 0.075, 0.08, '#2b2e31');
      bx(0, -0.09, -0.18, 0.05, 0.14, 0.07, '#2b2e31', 0.25); bx(0, -0.09, 0.05, 0.05, 0.12, 0.06, '#2b2e31', 0.25); bx(0.075, 0.08, -0.35, 0.03, 0.06, 0.12, '#1b1d1f');
      if (kind === 'teleguiada') { bx(-0.085, 0.1, -0.3, 0.06, 0.08, 0.2, '#1b1d1f'); bx(-0.085, 0.1, -0.405, 0.04, 0.04, 0.01, '#ff3b2f'); }
      else bx(0, 0.11, -0.5, 0.02, 0.06, 0.02, '#c9b27a');
    } else { // fuzil
      br(0, 0.025, -0.62, 0.017, 0.5, G1); bx(0, 0.01, -0.36, 0.075, 0.08, 0.26, '#4b4f37'); bx(0, 0, -0.1, 0.08, 0.1, 0.32, G1);
      bx(0, -0.14, -0.13, 0.055, 0.2, 0.09, G2, -0.25); bx(0, -0.1, 0.03, 0.055, 0.11, 0.07, G2, 0.3);
      bx(0, -0.01, 0.2, 0.065, 0.12, 0.26, '#4b4f37', -0.08); bx(0, 0.075, -0.14, 0.035, 0.05, 0.12, '#1b1d1f'); bx(0, 0.06, -0.48, 0.015, 0.05, 0.015, G1);
    }
  }
  function meleeInto(b, kind, ox, oy, oz) { // lâmina apontando para cima
    var M = MELEE[kind], L = M.len;
    function bx(x, y, z, w, h, d, c, rz) { b.addGeo(B, mat(ox + x, oy + y, oz + z, 0, w, h, d, 0, rz || 0), c); }
    var grip = kind === 'taco' ? '#7a5532' : '#2b2420';
    bx(0, 0.06, 0, 0.04, 0.14, 0.04, grip);
    if (kind === 'taco') { var t = cyl(0.045, 0.025, L, 7); b.addGeo(t, mat(ox, oy + 0.13 + L / 2, oz), M.col); }
    else if (kind === 'machadinha') { bx(0, 0.13 + L / 2, 0, 0.035, L, 0.035, '#7a5532'); bx(0.06, 0.13 + L - 0.05, 0, 0.12, 0.1, 0.015, M.col); }
    else if (kind === 'foice') { bx(0, 0.13 + L / 2, 0, 0.035, L, 0.035, '#7a5532'); bx(0.12, 0.13 + L - 0.02, 0, 0.28, 0.05, 0.012, M.col, -0.35); bx(0.25, 0.13 + L - 0.1, 0, 0.06, 0.12, 0.012, M.col, -0.9); }
    else { bx(0, 0.14, 0, 0.12, 0.025, 0.05, '#6a5a3a'); bx(0, 0.15 + L / 2, 0, kind === 'faca' ? 0.04 : 0.055, L, 0.012, M.col); }
  }
  // soldado articulado: quadril, tronco, cabeça, braços com a arma, coxas e canelas (joelhos)
  var HIP = 0.86, SHO = 0.46, NECK = 0.6;
  function tint(col, k) { var c = parseInt(col.slice(1), 16), f2 = function (v) { return Math.min(255, Math.max(0, Math.round(v * k))); }; return '#' + ((1 << 24) + (f2((c >> 16) & 255) << 16) + (f2((c >> 8) & 255) << 8) + f2(c & 255)).toString(16).slice(1); }
  // visual do soldado (tela "Seu soldado"): uniforme, cabelo, blusa, calça, sapato e cor de destaque
  var AV_UNI = { verde: ['Verde-oliva', '#4a5d36', '#3b4b2b', '#3e4a2c', '#56683d', null], deserto: ['Deserto', '#b59a6a', '#9c8257', '#8a7450', '#a88f5f', ['#cbb488', '#8f7448', '#6f5a3a']], mata: ['Mata camuflado', '#4f6338', '#3e4f2c', '#3b4a2a', '#4d5f37', ['#2f3d22', '#6b7a43', '#5a4630']], urbano: ['Urbano cinza', '#6f7377', '#585c60', '#3f4347', '#5c6064', ['#8a8e92', '#3f4347', '#a3a7ab']], noite: ['Noite', '#2f3540', '#262b33', '#1d2129', '#2a303a', null], marinho: ['Marinho', '#2f4f7a', '#273f61', '#22344f', '#2d4a72', ['#3d6394', '#1f324d', '#5a7fae']] };
  var AV_CAB = { capacete: 'Capacete', bone: 'Boné', boina: 'Boina', curto: 'Cabelo curto', moicano: 'Moicano', cacheado: 'Cacheado', raspado: 'Raspado' };
  var AV_HAIR = { preto: '#1d1a16', castanho: '#4a2f1c', loiro: '#c9a24f', ruivo: '#9c3f1f', grisalho: '#8f8c86' };
  var AV_BLUSA = { colete: 'Colete tático', camiseta: 'Camiseta', regata: 'Regata', jaqueta: 'Jaqueta' };
  var AV_SAP = { coturno: 'Coturno', tenis: 'Tênis', bota: 'Bota curta' };
  var AV_COR = ['#c8272d', '#e07a1f', '#ffcf4a', '#2f7d3a', '#1d6fb8', '#7a3fa0', '#e85a9a', '#f4f1e8', '#1b1d1f'];
  var AV_DEF = { uni: 'verde', cab: 'capacete', cc: 'preto', bl: 'colete', blc: '', ca: '', sp: 'coturno', spc: '#2b241c', cor: '' };
  function avHas(t, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(t, k); }
  function avClean(a) { a = a && typeof a === 'object' ? a : {}; var o = {}, hx6 = /^#[0-9a-f]{6}$/i;
    o.uni = avHas(AV_UNI, a.uni) ? a.uni : AV_DEF.uni; o.cab = avHas(AV_CAB, a.cab) ? a.cab : AV_DEF.cab; o.cc = avHas(AV_HAIR, a.cc) ? a.cc : AV_DEF.cc; o.bl = avHas(AV_BLUSA, a.bl) ? a.bl : AV_DEF.bl;
    o.blc = hx6.test(a.blc || '') ? a.blc : ''; o.ca = hx6.test(a.ca || '') ? a.ca : ''; o.sp = avHas(AV_SAP, a.sp) ? a.sp : AV_DEF.sp; o.spc = hx6.test(a.spc || '') ? a.spc : AV_DEF.spc; o.cor = hx6.test(a.cor || '') ? a.cor : ''; return o; }
  function soldierGeo(bot, color, av) {
    av = bot ? null : av ? avClean(av) : null;
    var key = 'r' + (bot ? 'bot' : 'p') + (color || '') + (av ? JSON.stringify(av) : '');
    if (GEO[key]) return GEO[key];
    var U = av ? AV_UNI[av.uni] : null;
    var cloth = bot ? '#8a8467' : U ? U[1] : '#4a5d36', cloth2 = bot ? '#726c52' : U ? U[2] : '#3b4b2b', helm = bot ? '#4c4b43' : U ? U[4] : '#56683d';
    var skin = '#d8a97c', vest = bot ? '#5e5947' : U ? U[3] : '#3e4a2c', boot = av ? av.spc : '#2b241c', camo = U && U[5];
    if (av && av.ca) cloth2 = av.ca;
    var shirt = av && av.bl !== 'colete' ? (av.blc || cloth) : cloth, accent = av && av.cor ? av.cor : color, hair = av ? AV_HAIR[av.cc] : '#1d1a16';
    function part(fn) { var bb = new W.Builder(); fn(function (x, y, z, w, h, d, c, rx, ry) { bb.addGeo(B, mat(x, y, z, ry || 0, w, h, d, rx || 0), c); }, bb); return bb.geometry(); }
    function spots(bx, cx, cy, cz, w, h, dz, n, seed) { if (!camo) return; for (var k = 0; k < n; k++) { var r1 = ((seed * 9301 + k * 49297) % 233280) / 233280, r2 = ((seed * 7 + k * 131) % 97) / 97; bx(cx + (r1 - 0.5) * w * 0.75, cy + (r2 - 0.5) * h * 0.75, cz + dz, w * 0.34, h * 0.26, 0.014, camo[k % camo.length]); } }
    // tronco (origem no quadril)
    var torso = part(function (bx) {
      var bl = av ? av.bl : 'colete';
      bx(0, 0.28, 0, 0.5, 0.58, 0.28, shirt);
      if (bl === 'colete') { bx(0, 0.31, -0.02, 0.54, 0.44, 0.34, av && av.blc ? av.blc : vest); bx(-0.12, 0.18, -0.2, 0.12, 0.14, 0.06, '#3a3527'); bx(0.12, 0.18, -0.2, 0.12, 0.14, 0.06, '#3a3527'); bx(0, 0.28, 0.22, 0.42, 0.46, 0.18, bot ? '#5d573f' : (accent || '#55623a')); }
      else if (bl === 'jaqueta') { bx(0, 0.3, 0, 0.56, 0.6, 0.33, shirt); bx(0, 0.56, -0.02, 0.36, 0.08, 0.3, tint(shirt, 0.8)); bx(0, 0.3, -0.168, 0.03, 0.5, 0.01, '#1b1d1f'); bx(0.15, 0.2, -0.17, 0.12, 0.1, 0.02, tint(shirt, 0.8)); bx(-0.15, 0.2, -0.17, 0.12, 0.1, 0.02, tint(shirt, 0.8)); if (accent) bx(0, 0.4, 0.17, 0.3, 0.06, 0.02, accent); }
      else if (bl === 'regata') { bx(0, 0.3, 0, 0.46, 0.56, 0.27, shirt); bx(0, 0.5, -0.137, 0.16, 0.1, 0.01, skin); if (accent) bx(0, 0.3, -0.14, 0.14, 0.14, 0.01, accent); }
      else { bx(0, 0.3, 0, 0.5, 0.58, 0.29, shirt); if (accent) bx(0, 0.32, -0.15, 0.16, 0.12, 0.01, accent); }
      spots(bx, 0, 0.3, 0, 0.5, 0.5, bl === 'colete' ? -0.207 : bl === 'jaqueta' ? -0.172 : -0.152, 8, 3); spots(bx, 0, 0.3, 0, 0.5, 0.5, bl === 'colete' ? 0.312 : 0.16, 6, 7);
      bx(0, 0, 0, 0.52, 0.1, 0.3, '#2d2619');
      bx(0, 0.56, 0, 0.16, 0.08, 0.14, skin);
    });
    // cabeça (origem no pescoço)
    var head = part(function (bx, bb) {
      bb.addGeo(new THREE.IcosahedronGeometry(0.19, 0), mat(0, 0.16, 0, 0, 1, 1.08, 1), skin);
      var cab = av ? av.cab : 'capacete';
      if (bot || cab === 'capacete') {
        bb.addGeo(new THREE.SphereGeometry(0.24, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat(0, 0.24, 0.01), helm);
        bb.addGeo(cyl(0.27, 0.27, 0.04, 8), mat(0, 0.24, 0.01), helm);
        if (!bot && accent) bb.addGeo(cyl(0.245, 0.245, 0.05, 8), mat(0, 0.3, 0.01), accent);
      } else if (cab === 'bone') {
        bb.addGeo(new THREE.SphereGeometry(0.205, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat(0, 0.25, 0.01), accent || helm); bx(0, 0.26, -0.24, 0.3, 0.025, 0.16, accent ? tint(accent, 0.75) : '#2b2b2b'); bx(0, 0.2, 0.15, 0.28, 0.06, 0.06, hair);
      } else if (cab === 'boina') {
        bb.addGeo(new THREE.SphereGeometry(0.23, 8, 3), mat(0.04, 0.33, 0.02, 0, 1, 0.32, 1, -0.2), accent || '#7a1f24'); bx(-0.17, 0.24, 0.06, 0.03, 0.07, 0.18, hair); bx(0.17, 0.24, 0.06, 0.03, 0.07, 0.18, hair);
      } else if (cab === 'curto') {
        bb.addGeo(new THREE.SphereGeometry(0.205, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), mat(0, 0.2, 0.015, 0, 1, 0.95, 1), hair); bx(0, 0.3, -0.15, 0.28, 0.06, 0.06, hair);
      } else if (cab === 'moicano') {
        bx(0, 0.36, 0.02, 0.07, 0.14, 0.36, hair); bx(0, 0.3, 0.02, 0.1, 0.06, 0.38, tint(hair, 0.85));
      } else if (cab === 'cacheado') {
        for (var hc = 0; hc < 9; hc++) { var an = hc / 9 * Math.PI * 2; bb.addGeo(new THREE.IcosahedronGeometry(0.09, 0), mat(Math.cos(an) * 0.13, 0.3 + (hc % 2) * 0.04, Math.sin(an) * 0.13 + 0.03), hair); } bb.addGeo(new THREE.IcosahedronGeometry(0.12, 0), mat(0, 0.36, 0.02), hair);
      } else { bb.addGeo(new THREE.SphereGeometry(0.198, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2.4), mat(0, 0.2, 0.01), tint(skin, 0.82)); }
      if (bot) { bx(0, 0.19, -0.17, 0.32, 0.08, 0.05, '#18181a'); bx(-0.08, 0.19, -0.2, 0.09, 0.06, 0.02, '#ff3b2f'); bx(0.08, 0.19, -0.2, 0.09, 0.06, 0.02, '#ff3b2f'); bx(0, 0.06, -0.16, 0.22, 0.1, 0.06, '#3b3a33'); }
      else { bx(-0.07, 0.18, -0.175, 0.05, 0.04, 0.02, '#1d1a16'); bx(0.07, 0.18, -0.175, 0.05, 0.04, 0.02, '#1d1a16'); }
    });
    // braços e arma (origem nos ombros)
    var arms = part(function (bx, bb) {
      var o = -(HIP + SHO), bl = av ? av.bl : 'colete', up = bl === 'regata' ? skin : shirt, low = bl === 'camiseta' || bl === 'regata' ? skin : shirt;
      bx(-0.33, 1.2 + o, -0.12, 0.13, 0.34, 0.13, up, 0.6); bx(-0.22, 1.08 + o, -0.36, 0.12, 0.12, 0.3, low, 0, -0.4);
      bx(0.33, 1.2 + o, -0.1, 0.13, 0.34, 0.13, up, 0.5); bx(0.2, 1.05 + o, -0.3, 0.12, 0.12, 0.26, low, 0, 0.5);
      bx(-0.17, 1.06 + o, -0.5, 0.09, 0.09, 0.09, skin); bx(0.12, 1.02 + o, -0.42, 0.09, 0.09, 0.09, skin);
      if (!bot && accent) { bx(0.33, 1.32 + o, -0.06, 0.14, 0.08, 0.14, accent, 0.5); bx(-0.33, 1.32 + o, -0.06, 0.14, 0.08, 0.14, accent, 0.6); }
      gunInto(bb, 'fuzil', 0.02, 1.08 + o, -0.45);
    });
    // coxa (origem no quadril) e canela com sapato (origem no joelho)
    var thigh = part(function (bx) { bx(0, -0.2, 0, 0.2, 0.44, 0.23, cloth2); bx(0, -0.1, -0.02, 0.22, 0.1, 0.25, av && av.ca ? tint(cloth2, 0.85) : cloth); spots(bx, 0, -0.2, 0, 0.2, 0.4, -0.12, 3, 5); });
    var shin = part(function (bx) {
      var sp = av ? av.sp : 'coturno';
      bx(0, -0.18, 0, 0.18, 0.4, 0.2, cloth2);
      if (sp === 'tenis') { bx(0, -0.41, -0.05, 0.2, 0.1, 0.3, boot); bx(0, -0.465, -0.05, 0.21, 0.035, 0.31, '#f2efe6'); }
      else if (sp === 'bota') { bx(0, -0.38, -0.05, 0.2, 0.16, 0.3, boot); bx(0, -0.46, -0.05, 0.21, 0.04, 0.31, '#1b1712'); }
      else { bx(0, -0.4, -0.05, 0.2, 0.12, 0.3, boot); bx(0, -0.26, 0, 0.19, 0.16, 0.21, boot); }
      bx(0, -0.02, -0.08, 0.17, 0.1, 0.08, '#4a4434');
    });
    GEO[key] = { torso: torso, head: head, arms: arms, thigh: thigh, shin: shin };
    return GEO[key];
  }
  function soldierModel(bot, color) {
    var g = soldierGeo(bot, color), root = new THREE.Group();
    var hips = new THREE.Group(); hips.position.y = HIP; root.add(hips);
    var torso = new THREE.Mesh(g.torso, flatMat); hips.add(torso);
    var head = new THREE.Mesh(g.head, flatMat); head.position.y = NECK; torso.add(head);
    var arms = new THREE.Mesh(g.arms, flatMat); arms.position.y = SHO; torso.add(arms);
    function leg(x) { var t = new THREE.Mesh(g.thigh, flatMat), sh = new THREE.Mesh(g.shin, flatMat); t.position.set(x, HIP, 0); sh.position.y = -0.42; t.add(sh); root.add(t); return [t, sh]; }
    var L = leg(-0.12), R = leg(0.12);
    var flash = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), new THREE.MeshBasicMaterial({ color: 0xffd36a, fog: false }));
    flash.position.set(0.02, 1.1 - HIP - SHO, -1.25); flash.visible = false; arms.add(flash);
    var chute = new THREE.Mesh(chuteGeo(), flatMat); chute.position.y = 1.6; chute.visible = false; root.add(chute);
    [torso, head, arms, L[0], L[1], R[0], R[1]].forEach(function (m) { m.castShadow = gfx.shadows === 2; });
    scene.add(root);
    return { root: root, body: torso, hips: hips, torso: torso, head: head, arms: arms, legL: L[0], legR: R[0], shinL: L[1], shinR: R[1], flash: flash, chute: chute, blob: blob() };
  }
  // soldado escolhido na tela "Seu soldado" (aprovada pelo Marcus em 31/12): troca as peças do boneco deste jogador
  function setAv(p, raw) {
    if (!p || !p.model || raw === undefined || raw === null) return; var av;
    try { if (typeof raw === 'string') { if (raw.length > 600) return; raw = JSON.parse(raw); } av = avClean(raw); } catch (e) { return; }
    var k = JSON.stringify(av); if (p.avS === k) return; p.avS = k;
    var g = soldierGeo(false, p.color, av), m = p.model; m.torso.geometry = g.torso; m.head.geometry = g.head; m.arms.geometry = g.arms;
    m.legL.geometry = g.thigh; m.legR.geometry = g.thigh; m.shinL.geometry = g.shin; m.shinR.geometry = g.shin;
  }
  function chuteGeo() {
    if (GEO.chute) return GEO.chute;
    var b = new W.Builder();
    var dome = new THREE.SphereGeometry(2.2, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2.6);
    var pos = dome.toNonIndexed(), cols = [];
    b.addGeo(dome, mat(0, 2.2, 0, 0, 1, 0.7, 1), '#e8e2d0');
    b.addGeo(new THREE.SphereGeometry(2.24, 8, 1, 0, Math.PI * 2, 0, 0.35), mat(0, 2.2, 0, Math.PI / 8, 1, 0.7, 1), '#d9682c');
    for (var i = 0; i < 6; i++) { var a = i / 6 * Math.PI * 2; b.addGeo(B, mat(Math.cos(a) * 0.9, 1.1, Math.sin(a) * 0.9, 0, 0.02, 2.2, 0.02, Math.sin(a) * 0.35, -Math.cos(a) * 0.35), '#333'); }
    GEO.chute = b.geometry(); return GEO.chute;
  }
  // animação: andar, correr (inclinado e mais rápido), agachar, deslizar e tranco ao levar tiro
  // animação: passos medidos pela distância (sem deslizar), joelhos, balanço do quadril e do tronco,
  // cabeça e braços seguindo a mira, recuo ao atirar, tranco ao levar tiro, agachar, pular, sentar e deslizar
  function animate(m, walk, speed, pose, flinch, air, aim) {
    var d = m.lw === undefined ? 0 : walk - m.lw; m.lw = walk; if (d < 0 || d > 3) d = 0;
    m.spd = lerp(m.spd || 0, speed, 0.2); var spd = m.spd;
    var run = clamp((spd - 4.2) / 3, 0, 1), mv = clamp(spd / 1.2, 0, 1), cr = pose === 1 ? 1 : 0;
    m.crK = lerp(m.crK || 0, cr, 0.18); m.airK = lerp(m.airK || 0, air ? 1 : 0, 0.25); m.runK = lerp(m.runK || 0, run, 0.15);
    var amp = (0.42 + m.runK * 0.5) * (1 - m.crK * 0.4);
    var stride = 2 * 0.84 * Math.sin(amp);
    m.ph = (m.ph || 0) + d * Math.PI / Math.max(0.3, stride);
    if (mv < 0.05) m.ph += (Math.round(m.ph / Math.PI) * Math.PI - m.ph) * 0.12;
    m.tt = (m.tt || 0) + 0.016;
    var ph = m.ph, sL = Math.sin(ph), sR = Math.sin(ph + Math.PI), cL = Math.cos(ph), cR = Math.cos(ph + Math.PI);
    var kneeAmp = 0.35 + m.runK * 0.85;
    // pernas: coxa balança, joelho dobra quando a perna volta para a frente
    var tL = sL * amp * mv, tR = sR * amp * mv;
    var kL = -(0.06 + kneeAmp * Math.max(0, cL)) * mv - 0.04, kR = -(0.06 + kneeAmp * Math.max(0, cR)) * mv - 0.04;
    // agachado: coxas para a frente, joelhos bem dobrados
    tL = lerp(tL, 1.05 + sL * 0.3 * mv, m.crK); tR = lerp(tR, 0.75 + sR * 0.3 * mv, m.crK);
    kL = lerp(kL, -1.55 - Math.max(0, cL) * 0.3 * mv, m.crK); kR = lerp(kR, -1.25 - Math.max(0, cR) * 0.3 * mv, m.crK);
    // no ar: pernas encolhidas
    tL = lerp(tL, 0.75, m.airK); tR = lerp(tR, 0.25, m.airK); kL = lerp(kL, -1.1, m.airK); kR = lerp(kR, -0.5, m.airK);
    var bob = (Math.abs(cL) - 0.6) * (0.05 + m.runK * 0.05) * mv;
    var hipY = HIP + bob - m.crK * 0.36 - m.airK * 0.05 + (1 - mv) * Math.sin(m.tt * 2.1) * 0.006;
    var lean = -0.06 * mv - 0.3 * m.runK + m.crK * 0.12;
    var aimK = clamp(aim || 0, -0.9, 0.9);
    // recuo e tranco
    m.rec = Math.max(0, (m.rec || 0) - 0.12); if (m.flash && m.flash.visible) m.rec = 1;
    var fl = flinch > 0 ? flinch : 0;
    // aplica
    m.hips.position.y = hipY; m.hips.rotation.set(0, sL * 0.1 * mv, sL * 0.035 * mv);
    m.legL.position.y = m.legR.position.y = hipY;
    m.legL.rotation.set(tL, 0, -0.03); m.legR.rotation.set(tR, 0, 0.03);
    m.shinL.rotation.x = kL; m.shinR.rotation.x = kR;
    m.torso.rotation.set(lean + fl * 1.6, -sL * 0.16 * mv, 0);
    m.head.rotation.set(aimK * 0.45 - lean * 0.6 - fl * 0.8, (1 - mv) * Math.sin(m.tt * 0.37) * 0.25, 0);
    // braços: seguem a mira; correndo, arma abaixada e de lado
    m.arms.rotation.set(lerp(aimK - lean * 0.7, -0.75, m.runK) + m.rec * 0.12 + Math.sin(ph * 2) * 0.03 * mv, lerp(0, 0.5, m.runK), lerp(0, 0.35, m.runK));
    m.arms.position.set(0, SHO + Math.sin(ph * 2) * 0.015 * mv, m.rec * 0.07);
    if (pose === 4) { // sentado no veículo
      m.hips.position.y = HIP - 0.38; m.legL.position.y = m.legR.position.y = HIP - 0.38;
      m.legL.rotation.set(1.45, 0, -0.08); m.legR.rotation.set(1.45, 0, 0.08); m.shinL.rotation.x = m.shinR.rotation.x = -1.4;
      m.torso.rotation.set(0.05, 0, 0); m.arms.rotation.set(aimK, 0, 0);
    }
    if (pose === 3) { // deslizando
      m.hips.position.y = HIP - 0.6; m.legL.position.y = m.legR.position.y = HIP - 0.6;
      m.legL.rotation.set(1.35, 0, -0.1); m.legR.rotation.set(1.0, 0, 0.1); m.shinL.rotation.x = -0.2; m.shinR.rotation.x = -1.3;
      m.torso.rotation.set(0.55, 0.3, 0);
    }
  }
  function deathPose(b) {
    var t1 = clamp(b.dead / 0.35, 0, 1), t2 = clamp((b.dead - 0.2) / 0.5, 0, 1), e2 = t2 * t2;
    animateDeath(b.m, t1);
    var bounce = t2 >= 1 ? Math.max(0, Math.sin(Math.min(1, (b.dead - 0.7) / 0.25) * Math.PI)) * 0.06 : 0;
    b.m.root.rotation.x = -e2 * Math.PI / 2 * 0.92 + bounce;
    b.m.root.position.set(b.x, b.y - t1 * (1 - t2) * 0.3 + t2 * 0.18, b.z);
  }
  // queda ao morrer: joelhos cedem e o corpo tomba para trás
  function animateDeath(m, t) {
    t = clamp(t, 0, 1); var e = t * t * (3 - 2 * t);
    m.legL.rotation.x = lerp(m.legL.rotation.x, 0.9, e); m.legR.rotation.x = lerp(m.legR.rotation.x, 0.6, e);
    m.shinL.rotation.x = lerp(m.shinL.rotation.x, -1.2, e); m.shinR.rotation.x = lerp(m.shinR.rotation.x, -0.8, e);
    m.arms.rotation.x = lerp(m.arms.rotation.x, -1.1, e); m.head.rotation.x = lerp(m.head.rotation.x, 0.5, e);
  }
  function removeModel(m) { if (m) { scene.remove(m.root); scene.remove(m.blob); } }
  function fpGunGeo(kind, gold, att) {
    att = att || {};
    var sk = att.skin && att.skin !== 'ouro' ? ARS.skinCol(att.skin) : '';
    var k = 'fp_' + kind + (gold ? 'g' : '') + (att.laser ? 'l' : '') + (att.optic || '') + (att.grip ? 'G' : '') + (att.barrel ? 'B' : '') + (att.mag ? 'M' : '') + sk; if (GEO[k]) return GEO[k];
    var b = new W.Builder();
    gunInto(b, kind, 0.17, -0.17, -0.32, gold, sk);
    if (att.grip && kind !== 'pistola') b.addGeo(B, mat(0.17, -0.27, -0.6, 0, 0.035, 0.11, 0.04), '#1b1d1f'); // empunhadura embaixo do cano
    if (att.barrel) { var cb = cyl(0.02, 0.02, 0.16, 6); cb.rotateX(Math.PI / 2); b.addGeo(cb, mat(0.17, -0.145, kind === 'pistola' ? -0.56 : kind === 'precisao' ? -1.18 : kind === 'escopeta' ? -1.02 : -0.99), '#141516'); }
    if (att.mag) b.addGeo(B, mat(0.17, -0.32, kind === 'pistola' ? -0.3 : -0.47, 0, 0.05, 0.16, 0.07, 0.15), sk || '#2b2e31');
    if (att.laser) { b.addGeo(B, mat(0.17, -0.21, -0.62, 0, 0.04, 0.04, 0.12), '#2b2e31'); b.addGeo(B, mat(0.17, -0.21, -0.685, 0, 0.02, 0.02, 0.01), '#ff3b2f'); }
    if (att.optic === 'holo' && kind !== 'precisao') { b.addGeo(B, mat(0.17, -0.09, -0.42, 0, 0.07, 0.025, 0.1), '#2b2e31'); b.addGeo(B, mat(0.17, -0.055, -0.45, 0, 0.07, 0.06, 0.012), '#2b2e31'); }
    if (att.optic === 'scope' && kind !== 'precisao') { var sc2 = cyl(0.028, 0.028, 0.24, 8); sc2.rotateX(Math.PI / 2); b.addGeo(sc2, mat(0.17, -0.07, -0.42), '#1b1d1f'); }
    // mãos e mangas
    b.addGeo(B, mat(0.19, -0.27, -0.12, 0, 0.1, 0.1, 0.32, 0.2), '#4a5d36');
    b.addGeo(B, mat(0.18, -0.235, -0.3, 0, 0.08, 0.08, 0.08), '#2d2a24');
    if (kind !== 'pistola') { b.addGeo(B, mat(0.02, -0.25, -0.55, 0, 0.1, 0.1, 0.34, 0.3, 0.5), '#4a5d36'); b.addGeo(B, mat(0.12, -0.2, -0.68, 0, 0.08, 0.07, 0.08), '#2d2a24'); }
    else b.addGeo(B, mat(0.1, -0.29, -0.2, 0, 0.1, 0.1, 0.3, 0.2, 0.6), '#4a5d36');
    GEO[k] = b.geometry(); return GEO[k];
  }
  // Arsenal: arma grande em 3D, cada peça é um pedaço que encaixa com animação
  function gunPartGeo(kind, part, sk) {
    var b = new W.Builder(), Bx = B, X = 0, Y = 0, Z = 0;
    if (part === 'base') gunInto(b, kind, X, Y, Z, sk === 'ouro', sk && sk !== 'ouro' ? ARS.skinCol(sk) : '');
    else if (part === 'grip') { if (kind === 'pistola') return null; b.addGeo(Bx, mat(X, Y - 0.1, Z - 0.28, 0, 0.035, 0.11, 0.04), '#1b1d1f'); }
    else if (part === 'barrel') { var cb = cyl(0.02, 0.02, 0.16, 6); cb.rotateX(Math.PI / 2); b.addGeo(cb, mat(X, Y + 0.025, Z + (kind === 'pistola' ? -0.24 : kind === 'precisao' ? -0.86 : kind === 'escopeta' ? -0.7 : -0.67)), '#141516'); }
    else if (part === 'mag') b.addGeo(Bx, mat(X, Y - 0.15, Z + (kind === 'pistola' ? 0.02 : -0.15), 0, 0.05, 0.16, 0.07, 0.15), sk && sk !== 'ouro' ? ARS.skinCol(sk) : '#2b2e31');
    else if (part === 'laser') { b.addGeo(Bx, mat(X, Y - 0.04, Z - 0.3, 0, 0.04, 0.04, 0.12), '#2b2e31'); b.addGeo(Bx, mat(X, Y - 0.04, Z - 0.365, 0, 0.02, 0.02, 0.01), '#ff3b2f'); }
    else if (part === 'holo') { if (kind === 'precisao') return null; b.addGeo(Bx, mat(X, Y + 0.08, Z - 0.1, 0, 0.07, 0.025, 0.1), '#2b2e31'); b.addGeo(Bx, mat(X, Y + 0.115, Z - 0.13, 0, 0.07, 0.06, 0.012), '#2b2e31'); }
    else if (part === 'scope') { if (kind === 'precisao') return null; var sc2 = cyl(0.028, 0.028, 0.24, 8); sc2.rotateX(Math.PI / 2); b.addGeo(sc2, mat(X, Y + 0.1, Z - 0.1), '#1b1d1f'); }
    return b.geometry();
  }
  PDB.gunPreview = function (cv) {
    var R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }); R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    var sc = new THREE.Scene(); sc.add(new THREE.AmbientLight(0xffffff, 0.8)); sc.add(new THREE.HemisphereLight(0xfff4e0, 0x404858, 0.5)); /* vitrine: arma bem iluminada */
    var d1 = new THREE.DirectionalLight(0xffffff, 1.15); d1.position.set(3, 4, 5); sc.add(d1); var d2 = new THREE.DirectionalLight(0xffe2b0, 0.7); d2.position.set(-4, 2, 3); sc.add(d2); var d3 = new THREE.DirectionalLight(0xbfdcff, 0.5); d3.position.set(0, 3, -5); sc.add(d3);
    var cam = new THREE.PerspectiveCamera(26, 2, 0.05, 20), holder = new THREE.Group(), inner = new THREE.Group(); holder.add(inner); sc.add(holder);
    var meshes = {}, anim = {}, cur = null, raf = 0, t0 = performance.now(), spin = -0.55, drag = null, alive = true;
    var dims = null; /* tamanho da arma: a câmera chega perto até a arma ocupar quase o quadro todo */
    function frameGun() { if (!dims) return; var vf = cam.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * cam.aspect), L = dims.len, H = dims.h;
      var dw = (L * 0.5) / Math.tan(hf) / 0.86, dh = (H * 0.5) / Math.tan(vf) / 0.8; cam.position.set(0, 0.02, Math.max(dw, dh) + dims.dep * 0.5); cam.lookAt(0, 0, 0); }
    function fit() { var w = cv.clientWidth || 600, h = cv.clientHeight || 300; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); frameGun(); }
    function frame() {
      if (!alive) return; raf = requestAnimationFrame(frame);
      var now = performance.now(), dt = Math.min(0.05, (now - t0) / 1000); t0 = now;
      if (!drag) spin += dt * 0.35; holder.rotation.set(0.1, -Math.PI / 2 + Math.sin(spin) * 0.55 + (drag ? 0 : 0), 0); // de lado, balançando devagar (arrastar gira)
      Object.keys(anim).forEach(function (k) { var a = anim[k], m = meshes[k]; if (!m) { delete anim[k]; return; } a.t += dt / 0.38; var e = Math.min(1, a.t), ee = 1 - Math.pow(1 - e, 3); m.position.set(a.dx * (1 - ee), a.dy * (1 - ee), a.dz * (1 - ee)); if (a.t >= 1) { m.position.set(0, 0, 0); delete anim[k]; } });
      if (cv.clientWidth && cv.width !== Math.round(cv.clientWidth * R.getPixelRatio())) fit();
      R.render(sc, cam);
    }
    cv.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, s: spin }; try { cv.setPointerCapture(e.pointerId); } catch (er) { } });
    cv.addEventListener('pointermove', function (e) { if (drag) spin = drag.s + (e.clientX - drag.x) * 0.006; });
    cv.addEventListener('pointerup', function () { drag = null; }); cv.addEventListener('pointercancel', function () { drag = null; });
    var PARTS = ['grip', 'barrel', 'mag', 'laser', 'holo', 'scope'];
    var FROM = { grip: [0, -0.5, 0], barrel: [0, 0, -0.6], mag: [0, -0.6, 0], laser: [0.4, 0, 0], holo: [0, 0.5, 0], scope: [0, 0.6, 0] };
    function want(att) { var w = { base: 1 }; if (att.grip) w.grip = 1; if (att.barrel) w.barrel = 1; if (att.mag) w.mag = 1; if (att.laser) w.laser = 1; if (att.optic === 'holo') w.holo = 1; if (att.optic === 'scope') w.scope = 1; return w; }
    fit(); frame();
    return {
      set: function (wk, att) { // devolve quantas peças novas encaixaram
        att = att || {}; var sk = att.skin || '', key = wk + '|' + sk, w = want(att), snapped = 0, fresh = !cur || cur.key !== key;
        if (fresh) { Object.keys(meshes).forEach(function (k) { inner.remove(meshes[k]); }); meshes = {}; anim = {}; }
        var anime = cur && cur.wk === wk; cur = { key: key, wk: wk };
        ['base'].concat(PARTS).forEach(function (p) {
          if (w[p] && !meshes[p]) { var g = gunPartGeo(wk, p, sk); if (!g) return; var m = new THREE.Mesh(g, flatMat); meshes[p] = m; inner.add(m); if (p !== 'base' && anime) { var f = FROM[p]; anim[p] = { t: 0, dx: f[0], dy: f[1], dz: f[2] }; m.position.set(f[0], f[1], f[2]); snapped++; } }
          else if (!w[p] && meshes[p]) { inner.remove(meshes[p]); delete meshes[p]; }
        });
        if (fresh) { meshes.base.geometry.computeBoundingBox(); var bb = meshes.base.geometry.boundingBox, c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3()); inner.position.set(-c.x, -c.y, -c.z); dims = { len: Math.max(sz.z, sz.x) * 1.06, h: sz.y * 1.25 + 0.06, dep: Math.min(sz.z, sz.x) }; frameGun(); }
        return snapped;
      },
      stop: function () { alive = false; cancelAnimationFrame(raf); try { R.dispose(); R.forceContextLoss(); } catch (e) { } }
    };
  };
  function itemGeo(kind) {
    var k = 'it_' + kind; if (GEO[k]) return GEO[k];
    var b = new W.Builder();
    if (kind.indexOf('m_') === 0) { var mk = kind.slice(2); var tmp = new W.Builder(); meleeInto(tmp, mk, 0, 0, 0); b.addGeo(tmp.geometry(), new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0.4, 0.12, 0), '#ffffff');
      if (mk === 'espada') b.addGeo(cyl(0.3, 0.3, 0.06, 8), mat(-0.2, 0.06, 0.3), '#6b4a2b');
      var gg = b.geometry(); var cols = tmp.geometry().attributes.color; // mantém as cores originais
      GEO[k] = meleeItemGeo(mk); return GEO[k]; }
    function bx(x, y, z, w, h, d, c, ry) { b.addGeo(B, mat(x, y, z, ry || 0, w, h, d), c); }
    if (kind === 'band') { var r = cyl(0.12, 0.12, 0.14, 8); r.rotateZ(Math.PI / 2); b.addGeo(r, mat(0, 0.12, 0), '#f1ece0'); bx(0, 0.12, 0, 0.15, 0.08, 0.26, '#e6ddc8'); }
    else if (kind === 'med') { bx(0, 0.17, 0, 0.5, 0.32, 0.36, '#eeeae0'); bx(0, 0.18, -0.185, 0.1, 0.22, 0.01, '#3fae4a'); bx(0, 0.18, -0.185, 0.24, 0.08, 0.01, '#3fae4a'); bx(0, 0.36, 0, 0.14, 0.05, 0.08, '#8a8a80'); }
    else if (kind === 'cash') { for (var ci = 0; ci < 3; ci++) { bx((ci - 1) * 0.08, 0.05 + ci * 0.07, (ci % 2) * 0.05, 0.56, 0.07, 0.28, ci % 2 ? '#4f8f48' : '#5ea656', ci * 0.35); bx((ci - 1) * 0.08, 0.05 + ci * 0.07, (ci % 2) * 0.05, 0.1, 0.075, 0.29, '#e9dfa0', ci * 0.35); } }
    else if (kind === 'ammo') { bx(0, 0.15, 0, 0.6, 0.3, 0.38, '#5f6b3a'); bx(0, 0.15, 0, 0.62, 0.07, 0.4, '#d6b84a'); for (var i = 0; i < 4; i++) b.addGeo(cyl(0.03, 0.03, 0.14, 5), mat(-0.18 + i * 0.12, 0.36, 0), '#c99a3a'); }
    else if (kind.indexOf('vest') === 0) {
      var c = kind === 'vest1' ? '#6d6a55' : kind === 'vest2' ? '#35506e' : '#2c2c34';
      bx(0, 0.3, 0, 0.5, 0.5, 0.2, c); bx(-0.12, 0.6, 0, 0.12, 0.14, 0.2, c); bx(0.12, 0.6, 0, 0.12, 0.14, 0.2, c);
      for (var j = 0; j < (kind === 'vest3' ? 3 : kind === 'vest2' ? 2 : 1); j++) bx(-0.14 + j * 0.14, 0.2, -0.11, 0.1, 0.12, 0.03, '#d6b84a');
    } else if (kind === 'smoke') { var sc = cyl(0.08, 0.08, 0.26, 8); b.addGeo(sc, mat(0, 0.16, 0), '#8c8f92'); bx(0, 0.16, 0, 0.17, 0.05, 0.17, '#d9d9d2'); bx(0, 0.32, 0, 0.05, 0.06, 0.05, '#55585a');
    } else if (kind === 'gren') { b.addGeo(new THREE.IcosahedronGeometry(0.13, 0), mat(0, 0.16, 0, 0, 1, 1.2, 1), '#4f6a35'); bx(0, 0.33, 0, 0.06, 0.06, 0.06, '#8a8a80'); bx(0.05, 0.33, 0, 0.02, 0.1, 0.02, '#c9c9bd'); }
    else if (kind === 'a_laser') { bx(0, 0.12, 0, 0.1, 0.08, 0.22, '#2b2e31'); bx(0, 0.12, -0.115, 0.04, 0.04, 0.01, '#ff3b2f'); }
    else if (kind === 'a_holo') { bx(0, 0.08, 0, 0.16, 0.05, 0.2, '#2b2e31'); bx(0, 0.17, -0.08, 0.16, 0.14, 0.02, '#2b2e31'); bx(0, 0.17, -0.07, 0.12, 0.1, 0.01, '#7fd0ff'); }
    else if (kind === 'a_scope') { var sg = cyl(0.06, 0.06, 0.42, 8); sg.rotateX(Math.PI / 2); b.addGeo(sg, mat(0, 0.16, 0), '#1b1d1f'); var lg2 = cyl(0.08, 0.08, 0.06, 8); lg2.rotateX(Math.PI / 2); b.addGeo(lg2, mat(0, 0.16, -0.2), '#1b1d1f'); bx(0, 0.16, -0.235, 0.08, 0.08, 0.005, '#7fd0ff'); }
    else { gunInto(b, kind.slice(2), 0, 0.22, 0.3); }
    GEO[k] = b.geometry(); return GEO[k];
  }
  function meleeItemGeo(mk) {
    var b = new W.Builder();
    meleeInto(b, mk, 0, 0, 0);
    var g = b.geometry(); g.rotateZ(Math.PI / 2); g.translate(0.45, 0.12, 0);
    if (mk === 'espada') { var sh = new THREE.CylinderGeometry(0.3, 0.3, 0.06, 8).toNonIndexed(); var n = sh.attributes.position.count, c = []; for (var i = 0; i < n; i++) c.push(0.42, 0.29, 0.17); sh.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); sh.translate(-0.25, 0.05, 0.35); return mergeGeo([g, sh]); }
    return g;
  }
  function mergeGeo(list) {
    var pos = [], col = [];
    list.forEach(function (g) { var p = g.attributes.position, c = g.attributes.color; for (var i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(c.getX(i), c.getY(i), c.getZ(i)); } });
    var out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); out.computeVertexNormals(); return out;
  }
  function fpMeleeGeo(mk) {
    var k = 'fpm_' + mk; if (GEO[k]) return GEO[k];
    var b = new W.Builder(); meleeInto(b, mk, 0, 0, 0);
    b.addGeo(B, mat(0, 0.05, 0.02, 0, 0.09, 0.09, 0.09), '#2d2a24');
    GEO[k] = b.geometry(); return GEO[k];
  }
  var ringGeo = new THREE.RingGeometry(0.42, 0.55, 14); ringGeo.rotateX(-Math.PI / 2);
  var ringMats = {};
  // instâncias: todos os anéis de itens no chão saem num desenho só (antes era um desenho por item)
  var ringIM = new THREE.InstancedMesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false }), 1200);
  ringIM.count = 0; ringIM.frustumCulled = false; ringIM.setColorAt(0, new THREE.Color(1, 1, 1)); scene.add(ringIM);
  function fillRings() { var ri = 0; for (var id in items) { var r = items[id].ring; if (!r.visible) continue; r.updateMatrix(); ringIM.setMatrixAt(ri, r.matrix); ringIM.setColorAt(ri, r.userData.c); if (++ri >= 1200) break; } ringIM.count = ri; ringIM.instanceMatrix.needsUpdate = true; if (ringIM.instanceColor) ringIM.instanceColor.needsUpdate = true; }
  function ringMat(c) { if (!ringMats[c]) ringMats[c] = new THREE.MeshBasicMaterial({ color: new THREE.Color(c), transparent: true, opacity: 0.75, depthWrite: false }); return ringMats[c]; }

  // baú (abre com PEGAR)
  function chestGeos() { // baú militar: tábuas, cantoneiras de metal, alças, trava e forro dourado por dentro
    if (GEO.chest) return GEO.chest;
    var b = new W.Builder(), l = new W.Builder(), wd = '#7a5230', wd2 = '#6a4628', mt = '#3b3d38', mt2 = '#55584f', gd = '#e3b53a';
    b.addGeo(B, mat(0, 0.29, 0, 0, 1.06, 0.58, 0.66), wd);
    [0.12, 0.27, 0.42].forEach(function (y, k) { b.addGeo(B, mat(0, y, 0.332, 0, 1.0, 0.015, 0.01), k % 2 ? wd2 : '#5a3a20'); b.addGeo(B, mat(0, y, -0.332, 0, 1.0, 0.015, 0.01), wd2); }); // vãos entre as tábuas
    [[-0.5, -0.3], [0.5, -0.3], [-0.5, 0.3], [0.5, 0.3]].forEach(function (c) { b.addGeo(B, mat(c[0], 0.29, c[1], 0, 0.1, 0.6, 0.1), mt); }); // cantoneiras
    b.addGeo(B, mat(0, 0.04, 0, 0, 1.1, 0.08, 0.7), mt); b.addGeo(B, mat(0, 0.56, 0, 0, 1.1, 0.04, 0.7), mt2); // base e borda de metal
    [-1, 1].forEach(function (sd) { b.addGeo(B, mat(sd * 0.56, 0.36, 0, 0, 0.04, 0.05, 0.26), mt2); b.addGeo(B, mat(sd * 0.56, 0.3, -0.12, 0, 0.04, 0.12, 0.04), mt2); b.addGeo(B, mat(sd * 0.56, 0.3, 0.12, 0, 0.04, 0.12, 0.04), mt2); }); // alças
    b.addGeo(B, mat(0, 0.47, 0.34, 0, 0.16, 0.16, 0.03), mt2); b.addGeo(B, mat(0, 0.45, 0.355, 0, 0.06, 0.07, 0.02), gd); // trava
    b.addGeo(B, mat(0, 0.545, 0, 0, 0.96, 0.02, 0.56), '#f6d35a'); // forro dourado por dentro (aparece quando abre)
    var lid = cyl(0.33, 0.33, 1.06, 8, 1, false); lid.rotateZ(Math.PI / 2);
    l.addGeo(lid, mat(0, 0, 0.33, 0, 1, 0.55, 1), '#835a33');
    [-0.4, 0, 0.4].forEach(function (x) { var g = cyl(0.345, 0.345, 0.08, 8); g.rotateZ(Math.PI / 2); l.addGeo(g, mat(x, 0, 0.33, 0, 1, 0.56, 1), x ? mt : mt2); }); // cintas de metal
    l.addGeo(B, mat(0, 0.0, 0.0, 0, 1.1, 0.05, 0.05), mt2);
    l.addGeo(B, mat(0, -0.05, 0.66, 0, 0.14, 0.12, 0.04), mt2); l.addGeo(B, mat(0, -0.05, 0.68, 0, 0.05, 0.05, 0.02), gd);
    GEO.chest = { base: b.geometry(), lid: l.geometry() };
    return GEO.chest;
  }
  var chestFx = []; // abertura: facho dourado, brilho e faíscas subindo
  function chestBurst(x, y, z) {
    var fx = chestFx.filter(function (q) { return q.t <= 0; })[0];
    if (!fx) {
      if (chestFx.length >= 4) fx = chestFx[0]; else {
        var cv = document.createElement('canvas'); cv.width = cv.height = 64; var c2 = cv.getContext('2d'), gr = c2.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,240,170,1)'); gr.addColorStop(0.35, 'rgba(255,196,60,.65)'); gr.addColorStop(1, 'rgba(255,170,40,0)'); c2.fillStyle = gr; c2.fillRect(0, 0, 64, 64);
        var glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
        var bg = new THREE.CylinderGeometry(0.28, 0.4, 1, 10, 1, true); bg.translate(0, 0.5, 0);
        var beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xffc84a, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
        fx = { glow: glow, beam: beam, t: 0 }; scene.add(glow); scene.add(beam); chestFx.push(fx);
      }
    }
    fx.t = 1.6; fx.x = x; fx.y = y; fx.z = z; fx.glow.visible = fx.beam.visible = true;
    burst(x, y + 0.6, z, 'gold', 18); burst(x, y + 0.7, z, 'spark', 6);
  }
  function updateChestFx(dt) {
    chestFx.forEach(function (fx) {
      if (fx.t <= 0) return; fx.t -= dt; var k = 1 - fx.t / 1.6, up = Math.min(1, k / 0.18), fade = clamp(fx.t / 1.1, 0, 1);
      if (fx.t <= 0) { fx.glow.visible = fx.beam.visible = false; return; }
      fx.beam.position.set(fx.x, fx.y + 0.4, fx.z); fx.beam.scale.set(1 + k * 0.4, 0.2 + up * 6.5, 1 + k * 0.4); fx.beam.material.opacity = 0.3 * fade;
      var gs = 1 + up * 1.8 + Math.sin(k * 20) * 0.12; fx.glow.position.set(fx.x, fx.y + 0.9, fx.z); fx.glow.scale.set(gs, gs, 1); fx.glow.material.opacity = 0.95 * fade;
    });
  }
  var chests = [];
  function makeChests(seed) {
    chests.forEach(function (c) { scene.remove(c.g); }); chests.length = 0;
    var r = P.mulberry(seed + 99), spots = W.lootSpots.slice();
    for (var i = 0; i < spots.length && chests.length < 18; i++) {
      if (r() > 0.42) continue;
      var x = spots[i][0], z = spots[i][1], y = W.floorAt(x, z, (spots[i][2] !== undefined ? spots[i][2] : W.ground(x, z)) + 1.0);
      var g = new THREE.Group(), cg = chestGeos();
      var base = new THREE.Mesh(cg.base, flatMat), lid = new THREE.Mesh(cg.lid, flatMat);
      lid.position.set(0, 0.58, -0.33); base.castShadow = false;
      g.add(base); g.add(lid); g.position.set(x, y, z); g.rotation.y = r() * 6.28; scene.add(g);
      chests.push({ id: chests.length, x: x, y: y, z: z, g: g, lid: lid, open: false });
    }
  }

  // avião de transporte
  var plane = (function () {
    var b = new W.Builder();
    var fus = cyl(1.6, 1.3, 16, 8); fus.rotateX(Math.PI / 2); b.addGeo(fus, mat(0, 0, 0), '#5a6648');
    var nose = new THREE.ConeGeometry(1.3, 3, 8); nose.rotateX(-Math.PI / 2); b.addGeo(nose, mat(0, -0.1, -9.5), '#5a6648');
    var tail = new THREE.ConeGeometry(1.6, 5, 8); tail.rotateX(Math.PI / 2); b.addGeo(tail, mat(0, 0.3, 10.5), '#5a6648');
    b.addGeo(B, mat(0, 0.6, -1.5, 0, 26, 0.35, 3.6), '#4d583c'); b.addGeo(B, mat(0, 0.8, 11.5, 0, 9, 0.3, 2.2), '#4d583c');
    b.addGeo(B, mat(0, 2.6, 12, 0, 0.3, 4, 2.6), '#4d583c');
    [-5.5, 5.5].forEach(function (x) { var e = cyl(0.6, 0.6, 3, 8); e.rotateX(Math.PI / 2); b.addGeo(e, mat(x, 0.3, -2.4), '#3d4530'); b.addGeo(B, mat(x, 0.3, -4.1, 0, 3.4, 0.2, 0.12), '#222'); });
    b.addGeo(B, mat(0, 0.6, -7.5, 0, 2.2, 0.6, 1.2), '#2a3540');
    var m = new THREE.Mesh(b.geometry(), flatMat); m.visible = false; scene.add(m);
    return m;
  })();
  var route = { x0: 0, z0: 0, x1: 256, z1: 256, t: 0, dur: 46 };
  function routePos(t) { var k = clamp(t / route.dur, 0, 1); return { x: lerp(route.x0, route.x1, k), z: lerp(route.z0, route.z1, k), y: 82 }; }

  // suprimento aéreo
  var drop = { on: false, x: 0, z: 0, y: 0, gy: 0, open: false, g: null };
  (function () {
    var g = new THREE.Group(), b = new W.Builder();
    b.addGeo(B, mat(0, 0.5, 0, 0, 1.1, 1.0, 1.1), '#3f5a7a');
    b.addGeo(B, mat(0, 0.5, 0, 0, 1.14, 0.14, 1.14), '#e0b23a'); b.addGeo(B, mat(0, 0.5, 0, 0, 0.14, 1.04, 1.14), '#e0b23a');
    var crate = new THREE.Mesh(b.geometry(), flatMat); g.add(crate);
    var ch = new THREE.Mesh(chuteGeo(), flatMat); ch.position.y = 1.0; ch.scale.set(1.3, 1.3, 1.3); g.add(ch);
    var beam = new THREE.Mesh(cyl(0.25, 0.25, 40, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd04a, transparent: true, opacity: 0.35, depthWrite: false, fog: false }));
    beam.position.y = 20; g.add(beam);
    g.visible = false; scene.add(g);
    drop.g = g; drop.chute = ch; drop.beam = beam;
  })();

  // ======================================================================
  // Itens no chão
  // ======================================================================
  var items = {}; // id -> item
  // raridade das armas: normal, rara ou lendária (igual em todos os aparelhos, vem do número do item)
  var RAR = [
    { name: 'Normal', col: '#e8e4d8', dmg: 1, mag: 0, spread: 1 },
    { name: 'Rara', col: '#5fb2ff', dmg: 1.12, mag: 0.2, spread: 0.85 },
    { name: 'Lendária', col: '#ffc34a', dmg: 1.25, mag: 0.35, spread: 0.7 }
  ];
  function itemRar(id, kind) {
    if (!kind || kind.indexOf('w_') !== 0) return 0;
    var h = Math.imul((id | 0) ^ ((G.sd | 0) * 7 + 13), 2654435761) >>> 0, v = h % 100;
    if (kind === 'w_precisao') v += 12; if (kind === 'w_pistola') v -= 15;
    return v >= 90 ? 2 : v >= 62 ? 1 : 0;
  }
  var hlMats = {}, beamMats = {}, beamGeo = null;
  function hlMat(col) { if (!hlMats[col]) hlMats[col] = new THREE.MeshBasicMaterial({ color: col, side: THREE.BackSide, transparent: true, opacity: 0.8, depthWrite: false, fog: false }); return hlMats[col]; }
  function beamMat(col) { if (!beamGeo) beamGeo = new THREE.CylinderBufferGeometry ? new THREE.CylinderBufferGeometry(0.22, 0.32, 2.6, 8, 1, true) : new THREE.CylinderGeometry(0.22, 0.32, 2.6, 8, 1, true); if (!beamMats[col]) beamMats[col] = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }); return beamMats[col]; }
  function addItem(id, kind, x, y, z) {
    if (items[id]) return items[id];
    var m = new THREE.Mesh(itemGeo(kind), flatMat), rar = itemRar(id, kind);
    var ring = new THREE.Object3D(); ring.userData.c = new THREE.Color(kind.indexOf('w_') === 0 ? RAR[rar].col : RARITY[kind] || '#fff');
    m.position.set(x, y, z); ring.position.set(x, y + 0.04, z); scene.add(m);
    if (rar === 2) ring.scale.set(1.35, 1, 1.35);
    return (items[id] = { id: id, kind: kind, x: x, y: y, z: z, m: m, ring: ring, ph: rnd() * 6, rar: rar });
  }
  function removeItem(id) { var it = items[id]; if (!it) return; scene.remove(it.m); scene.remove(it.ring); if (it.beam) scene.remove(it.beam); delete items[id]; }
  function clearItems() { Object.keys(items).forEach(removeItem); }
  var initialLoot = []; // [kind,x,y,z]
  function genLoot(sd) {
    var r = P.mulberry(sd), L = [];
    var weights = [['m_machadinha', 3], ['m_facao', 3], ['m_katana', 2], ['m_taco', 3], ['m_foice', 2], ['m_espada', 2], ['band', 18], ['med', 9], ['ammo', 22], ['vest1', 10], ['vest2', 5], ['w_pistola', 8], ['w_rajada', 9], ['w_fuzil', 7], ['w_escopeta', 7], ['w_precisao', 3], ['gren', 8], ['smoke', 6], ['a_laser', 4], ['a_holo', 4], ['a_scope', 3], ['w_bazuca', 1.3], ['w_teleguiada', 0.6]]; if (rvOn()) weights.push(['cash', 16]); // Battle Royale: dinheiro no chão para o Posto de Resgate
    var tot = weights.reduce(function (s, w) { return s + w[1]; }, 0);
    function pick() { var v = r() * tot; for (var i = 0; i < weights.length; i++) { v -= weights[i][1]; if (v <= 0) return weights[i][0]; } return 'ammo'; }
    var RICH = ['w_fuzil', 'w_precisao', 'w_escopeta', 'w_rajada', 'vest2', 'vest3', 'vest2', 'a_scope', 'a_holo', 'med', 'gren', 'smoke', 'ammo', 'm_katana', 'm_espada'];
    function pickRich() { return RICH[Math.floor(r() * RICH.length)]; }
    W.lootSpots.forEach(function (s, i) {
      if (chests.some(function (c) { return Math.hypot(c.x - s[0], c.z - s[1]) < 1.5 && Math.abs(c.y - (s[2] !== undefined ? s[2] : c.y)) < 1.5; })) return;
      var x = s[0] + (r() - 0.5), z = s[1] + (r() - 0.5), by = s[2] !== undefined ? s[2] : W.ground(x, z), pk = s[3] ? pickRich : pick;
      L.push([pk(), x, W.floorAt(x, z, by + 1.0), z]);
      if (r() < (s[3] ? 0.7 : 0.35)) { var x2 = x + 0.9, z2 = z + 0.5; L.push([pk(), x2, W.floorAt(x2, z2, by + 1.0), z2]); }
    });
    for (var k = 0; k < 50; k++) { var sp = W.openSpot(r, null, 0); L.push([pick(), sp.x, sp.y, sp.z]); }
    return L;
  }
  function chestLoot(r) { // conteúdo de um baú
    var w = ['w_rajada', 'w_fuzil', 'w_escopeta', 'w_precisao', 'w_fuzil'][Math.floor(r() * 5)];
    return [w, r() < 0.5 ? 'vest2' : 'vest1', r() < 0.5 ? 'med' : 'band', 'ammo', ['a_laser', 'a_holo', 'a_scope', 'gren'][Math.floor(r() * 4)]];
  }
  function dropLoot(r) { return ['w_precisao', 'vest3', 'med', 'ammo', r() < 0.5 ? 'w_fuzil' : 'w_rajada', 'a_scope', 'gren']; }

  // ======================================================================
  // Jogadores e bots
  // ======================================================================
  var players = [null, null, null, null];
  var bots = [];
  function newPlayer(slot, src, id, name) {
    var p = { slot: slot, src: src, id: id, name: name || ('Jogador ' + (slot + 1)), color: P.COLORS[slot],
      x: W.CX, y: 70, z: W.CZ, vy: 0, ground: false, yaw: 0, pitch: 0, eye: 1.6, step: 0, walk: 0, bob: 0,
      hp: 100, ar: 0, arL: 0, state: 'alive', w: ['pistola', null], cur: 0, mag: [12, 0], res: {}, cd: 0, reload: 0, recoil: 0, flash: 0,
      kills: 0, hurt: 0, hurtDir: null, hitMark: 0, downT: 0, revive: 0, prompt: '', oz: false, afk: false, fs: 0,
      in: { mx: 0, my: 0, fire: false, tap: false, grab: false, jump: false, swap: false, ads: false, gren: false }, net: null, lastDm: 0,
      att: [{}, {}], ads: false, gren: 0, shake: 0, stepAcc: 0, lv: 1, melee: 'faca', swing: 0, mcd: 0, shield: 0 };
    if (src !== 'net' && src !== 'other') { p.prog = loadProg(id); p.lv = levelOf(p.prog.xp); }
    p.team = teamOf(slot);
    WLIST.forEach(function (w) { p.res[w] = 0; }); p.res.pistola = 36;
    p.model = soldierModel(false, p.color); if (src === 'dev') setAv(p, loadAv()); p.view = src === 'dev' || src === 'key' ? (P.store.get('pdb-view') === 'tp' ? 'tp' : 'fp') : 'fp';
    if (src !== 'net' && src !== 'other') {
      p.cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.15, 200); p.cam.rotation.order = 'YXZ'; scene.add(p.cam); // perto maior = profundidade mais precisa longe (a arma tem passada própria)
      p.gun = new THREE.Group(); p.cam.add(p.gun); p.gunBase = new THREE.Group(); p.gunBase.scale.set(0.5, 0.5, 0.5); p.gunBase.position.set(0.075, -0.03, 0); p.gun.add(p.gunBase);
      p.gunMesh = new THREE.Mesh(fpGunGeo('pistola'), flatMat); p.gunBase.add(p.gunMesh);
      p.muzzle = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: 0xffd36a, fog: false }));
      p.muzzle.position.set(0.17, -0.15, -0.75); p.muzzle.visible = false; p.gunBase.add(p.muzzle);
      var lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute([0.17, -0.21, -0.7, 0.17, -0.21, -30], 3));
      p.meleeMesh = new THREE.Mesh(fpMeleeGeo('faca'), flatMat); p.meleeMesh.position.set(0.22, -0.28, -0.42); p.meleeMesh.visible = false; p.gun.add(p.meleeMesh);
      var shg = new W.Builder(); shg.addGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 8), mat(0, 0, 0, 0, 1, 1, 1, Math.PI / 2), '#6b4a2b'); shg.addGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8), mat(0, 0, -0.01, 0, 1, 1, 1, Math.PI / 2), '#b7963c');
      p.shieldMesh = new THREE.Mesh(shg.geometry(), flatMat); p.shieldMesh.position.set(-0.3, -0.25, -0.45); p.shieldMesh.rotation.y = 0.5; p.shieldMesh.visible = false; p.gun.add(p.shieldMesh);
      p.laser = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.55, fog: false })); p.laser.visible = false; p.laser.frustumCulled = false; p.gunBase.add(p.laser);
    }
    return p;
  }
  function weapon(p) { return p.w[p.cur] || p.w[1 - p.cur] || 'pistola'; }
  // inventário: espaços 1 e 2 = armas de fogo, 3 = arma branca
  function curSlot(p) { return p.blade ? 2 : p.cur; }
  function slotList(p) { var L = []; if (p.w[0]) L.push(0); if (p.w[1]) L.push(1); L.push(2); return L; }
  function selectSlot(p, sl) {
    if (sl === 2) { if (!p.blade) { p.blade = true; p.reload = 0; p.ads = false; setGun(p); A.swap(); } return; }
    if (!p.w[sl]) return;
    if (p.blade || p.cur !== sl) { p.blade = false; p.cur = sl; p.reload = 0; p.ads = false; setGun(p); A.swap(); }
  }
  function cycleSlot(p, dir) { var L = slotList(p), i = L.indexOf(curSlot(p)); selectSlot(p, L[((i < 0 ? 0 : i) + dir + L.length * 2) % L.length]); }
  function bladeName(p) { return MELEE[p.melee] ? MELEE[p.melee].name : 'Faca'; }
  // soltar no chão o que está na mão
  function dropCurrent(p) {
    if (p.state !== 'alive' || p.veh) return;
    var fx = -Math.sin(p.yaw) * 1.1, fz = -Math.cos(p.yaw) * 1.1;
    if (p.blade) {
      if (p.melee === 'faca') { toast('A faca fica sempre com você', 1.5); return; }
      spawnDropItem('m_' + p.melee, p.x + fx, p.y, p.z + fz); toast(p.name + ' soltou ' + bladeName(p), 1.5);
      p.melee = 'faca'; p.shield = 0; if (p.meleeMesh) p.meleeMesh.geometry = fpMeleeGeo('faca');
    } else {
      var wk = p.w[p.cur]; if (!wk) return;
      var dIt = spawnDropItem('w_' + wk, p.x + fx, p.y, p.z + fz); if (dIt) { dIt.used = true; dIt.ammo = p.mag[p.cur]; } toast(p.name + ' soltou ' + WEAPONS[wk].name, 1.5); // a arma no chão guarda as balas do pente
      p.w[p.cur] = null; p.rar[p.cur] = 0; p.att[p.cur] = {}; p.mag[p.cur] = 0; p.reload = 0;
      if (p.w[1 - p.cur]) p.cur = 1 - p.cur; else p.blade = true;
      setGun(p);
    }
    p.noAuto = 3; p.dropAt = { x: p.x + fx, z: p.z + fz }; A.swap();
  }
  function versus() { return G.mode === 'ffa' || G.mode === 'ffab' || G.mode === 'sq'; }
  // inimigo? (no modo Squads, quem é do mesmo squad é aliado)
  function foe(p, o) { return versus() && !!o && o !== p && !(G.mode === 'sq' && p && o.team === p.team); }
  function teamOf(slot) { var t = G.teams && G.teams[slot]; return t === 0 || t === 1 ? t : slot % 2; }
  // dano de um jogador em outro (modo todos contra todos)
  function hitPlayer(o, dmg, from, head) {
    if (!o || o === from || o.state !== 'alive') return;
    if (from && players.indexOf(from) >= 0 && !foe(from, o)) return; // mesmo squad: sem fogo amigo
    dmg = Math.round(dmg);
    if (from) { o.lastHitBy = from; o.lastHitT = G.t; }
    if (o.src === 'net' && G.role !== 'client') { /* conta quando o aparelho dele avisar que caiu */ }
    else if (from && o.hp - dmg <= 0 && from.kills !== undefined) {
      from.kills++;
      if (from.src !== 'net' && from.src !== 'other') { toast((from.name || 'Você') + ' derrubou ' + o.name + (head ? ' com um HEADSHOT!' : '!'), 2); killFx(from, o.name, head, null, Math.hypot(o.x - from.x, o.z - from.z)); }
    }
    if (G.role === 'client') net.hs.push([++net.hseq, -(o.slot + 1), dmg]);
    else damagePlayer(o, dmg, from);
  }
  // marcar item ou lugar para o time
  var pings = [], pingSeq = 0, myPing = null;
  function addPing(slot, x, y, z, label, ttl) {
    pings = pings.filter(function (q) { return q.slot !== slot; });
    pings.push({ slot: slot, x: x, y: y, z: z, label: String(label || 'Aqui').slice(0, 24), t: ttl || 15 });
  }
  function makePing(p) {
    say(p, 'v-marquei', 6);
    if (p.state === 'plane' || p.state === 'out') return;
    var cp = Math.cos(p.pitch), dx = -Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch), dz = -Math.cos(p.yaw) * cp;
    var ox = p.x, oy = p.y + (p.eye || 1.6), oz = p.z, r = W.ray(ox, oy, oz, dx, dy, dz, 200), t = r.hit ? r.t : 120;
    var hx = ox + dx * t, hy = oy + dy * t, hz = oz + dz * t, label = 'Aqui', best = 3.2;
    bots.forEach(function (b) { if (b.dead) return; var h = hitActor(b, ox, oy, oz, dx, dy, dz); if (h && h.t < t + 1) { label = 'Inimigo'; hx = b.x; hy = b.y + 1; hz = b.z; best = 0; } });
    if (best > 0) Object.keys(items).forEach(function (id) { var it = items[id], d = Math.hypot(it.x - hx, it.y - hy, it.z - hz); if (d < best) { best = d; label = KNAME[it.kind] || (it.kind.indexOf('w_') === 0 ? WEAPONS[it.kind.slice(2)].name : it.kind.indexOf('m_') === 0 ? MELEE[it.kind.slice(2)].name : 'Item'); hx = it.x; hy = it.y; hz = it.z; } });
    if (label === 'Aqui') chests.forEach(function (c) { if (!c.open && Math.hypot(c.x - hx, c.z - hz) < 3) { label = 'Baú'; hx = c.x; hy = c.y; hz = c.z; } });
    if (label === 'Aqui') vehicles.forEach(function (v) { if (!v.dead && Math.hypot(v.x - hx, v.z - hz) < 4) { label = VT[v.t].name; hx = v.x; hy = v.y + 1; hz = v.z; } });
    addPing(p.slot, hx, hy, hz, label, 15); A.ui();
    if (G.role === 'client') myPing = [++pingSeq, q10(hx), q10(hy), q10(hz), label];
  }
  var shotMarks = []; // inimigo que atira aparece uns segundos no mapa (marca vermelha onde atirou)
  function botsHear(x, z, who) { // tiro de jogador: os bots por perto ouvem e vão cercar o lugar, cada um por um lado
    if (G.role === 'client' || G.st !== 'play' || (who && who.rv)) return 0; // tiro na Arena da Revanche: ninguém do mapa ouve
    var br = !isArena(); /* Battle Royale: poucos ouvem e cada um vem uma vez (antes até 9 bots a 72 m vinham a cada tiro, como zumbis) */
    var r = br ? [24, 28, 34, 40][G.diff] : [40, 52, 62, 72][G.diff], n = 0, lim = br ? [1, 1, 2, 2][G.diff] : [3, 5, 7, 9][G.diff];
    var near = bots.filter(function (b) { return !b.dead && !b.rv && !b.chute && !b.veh && b.state !== 'fight' && b !== who && !(br && G.t - (b.heardT || -99) < 25) && Math.abs(b.x - x) + Math.abs(b.z - z) < r * 1.4 && Math.hypot(b.x - x, b.z - z) < r && !(isArena() && carrying(b)); });
    near.sort(function (a, c) { return Math.hypot(a.x - x, a.z - z) - Math.hypot(c.x - x, c.z - z); });
    near.slice(0, lim).forEach(function (b, k) { var ang = Math.atan2(b.x - x, b.z - z) + (k % 2 ? 0.9 : -0.9) * Math.ceil(k / 2) * 0.6, rr = 6 + rnd() * 5; b.state = 'hunt'; b.lastSeen = { x: clamp(x + Math.sin(ang) * rr, 6, W.SIZE - 6), z: clamp(z + Math.cos(ang) * rr, 6, W.SIZE - 6) }; b.yaw = Math.atan2(-(x - b.x), -(z - b.z)); b.look = 0; b.holdT = 0; b.camp = null; b.heardT = G.t; n++; });
    return n;
  }
  function markShot(x, z) { lifeAlarm(x, z); for (var i = 0; i < shotMarks.length; i++) if (Math.abs(shotMarks[i].x - x) + Math.abs(shotMarks[i].z - z) < 3) { shotMarks[i].t = 3; return; } if (shotMarks.length < 80) shotMarks.push({ x: x, z: z, t: 3 }); }
  function updatePings(dt) { pings.forEach(function (q) { q.t -= dt; }); pings = pings.filter(function (q) { return q.t > 0; }); shotMarks.forEach(function (q) { q.t -= dt; }); shotMarks = shotMarks.filter(function (q) { return q.t > 0; }); }
  var pingV = null;
  function drawPings(p, vx, vy, vw, vh, u) {
    if (!pings.length || !p.cam) return;
    pingV = pingV || new THREE.Vector3();
    pings.forEach(function (q) {
      if (versus() && q.slot !== p.slot && foe(p, q)) return;
      pingV.set(q.x, q.y + 0.7, q.z).project(p.cam);
      var behind = pingV.z > 1, sx = (pingV.x + 1) / 2, sy = (1 - pingV.y) / 2;
      if (behind) { sx = 1 - sx; sy = 0.92; }
      sx = clamp(sx, 0.04, 0.96); sy = clamp(sy, 0.08, 0.92);
      var X = vx + sx * vw, Y = vy + sy * vh, col = P.COLORS[q.slot] || '#ffcf4a', d = Math.round(Math.hypot(q.x - p.x, q.z - p.z)), r = 9 * u, g = hx;
      g.save(); g.globalAlpha = Math.min(1, q.t / 2);
      g.fillStyle = col; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(X, Y - r); g.lineTo(X + r, Y); g.lineTo(X, Y + r); g.lineTo(X - r, Y); g.closePath(); g.fill(); g.stroke();
      txt(q.label + ' · ' + d + ' m', X, Y - r - 9 * u, 12 * u, '#fff', 'center');
      g.restore();
    });
  }
  var gtypeMem = {}; // o jogo lembra o último tipo de granada de cada jogador
  function switchGrenade(p) {
    p.gtype = p.gtype === 'smoke' ? 'frag' : 'smoke'; gtypeMem[p.id || p.slot] = p.gtype; A.ui();
    toast('Granada: ' + (p.gtype === 'smoke' ? 'fumaça ×' + (p.smk || 0) : 'explosão ×' + (p.gren || 0)), 1.2);
  }
  function buildOf(p, wk) { return (p && p.prog && p.prog.lo && p.prog.lo.b && p.prog.lo.b[wk]) || {}; }
  function buildAtt(p, wk) { if (!wk || !WEAPONS[wk]) return {}; var b = buildOf(p, wk), a = {}; if (b.optic) a.optic = b.optic; ['laser', 'grip', 'barrel', 'mag'].forEach(function (k) { if (b[k]) a[k] = 1; }); return a; }
  function applyBuilds(p) { if (!p.att) p.att = [{}, {}]; for (var i = 0; i < 2; i++) { var wk = p.w[i], a = p.att[i] || {}, b = buildAtt(p, wk); for (var k in b) a[k] = b[k]; ['grip', 'barrel', 'mag'].forEach(function (k) { if (!b[k]) delete a[k]; }); p.att[i] = a; } setGun(p); }
  function curAtt(p) { var a = p.att[p.cur] || {}, wk = weapon(p), b = buildOf(p, wk); return { laser: !!a.laser || wMastery(p, wk) >= 2, optic: wk === 'precisao' ? 'scope' : (a.optic || null), grip: !!a.grip, barrel: !!a.barrel, mag: !!a.mag, skin: b.skin || (wMastery(p, wk) >= 4 ? 'ouro' : '') }; }
  function setGun(p) {
    if (!p.gunMesh) return;
    var at = curAtt(p);
    p.gunMesh.geometry = fpGunGeo(weapon(p), at.skin === 'ouro', at);
    p.laser.visible = at.laser;
    p.muzzle.position.set(0.17, weapon(p) === 'pistola' ? -0.16 : -0.15, weapon(p) === 'pistola' ? -0.48 : weapon(p) === 'precisao' ? -1.1 : weapon(p) === 'escopeta' ? -0.95 : -0.92);
  }
  function dropPlayer(slot) { var p = players[slot]; if (!p) return; removeModel(p.model); if (p.cam) scene.remove(p.cam); players[slot] = null; }
  function playerCount() { return players.filter(Boolean).length; }
  var VPITCH = [1, 0.92, 1.08, 0.96];
  function say(p, key, gap) { if (p && p.src !== 'net' && p.src !== 'other') A.say(key, { pitch: VPITCH[p.slot] || 1, gap: gap }); }
  var hudDt = 0.016;
  function isLocalP(p) { return p && p.src !== 'net' && p.src !== 'other'; }
  function locals() { return players.filter(function (p) { return p && p.src !== 'net' && p.src !== 'other'; }); }
  function isGroundState(s) { return s === 'alive' || s === 'down'; }
  function distToPlayers(x, z) { var m = 999; players.forEach(function (p) { if (p) m = Math.min(m, Math.hypot(p.x - x, p.z - z)); }); return m; }

  function guardMate(b) { // colega de squad ferido, recuando para se curar, perto
    for (var i = 0; i < bots.length; i++) { var o = bots[i]; if (o === b || o.dead || o.sq !== b.sq || !o.retreat) continue; if (Math.hypot(o.x - b.x, o.z - b.z) > 30) continue; if (o.guardBy && o.guardBy !== b && !o.guardBy.dead) continue; o.guardBy = b; return o; }
    return null;
  }
  function spawnBots(n, airborne) {
    bots.forEach(function (b) { removeModel(b.m); }); bots = [];
    var r = Math.random;
    for (var i = 0; i < n; i++) {
      var s = W.openSpot(r, airborne ? null : distToPlayers, 30), sqd = Math.floor(i / 4);
      if (i % 4 && bots[i - (i % 4)]) { var ld = bots[i - (i % 4)], aa = r() * 6.28, ss = { x: clamp(ld.hx + Math.cos(aa) * (4 + r() * 5), 8, W.SIZE - 8), z: clamp(ld.hz + Math.sin(aa) * (4 + r() * 5), 8, W.SIZE - 8) }; ss.y = W.floorAt(ss.x, ss.z, 80); if (ss.y > W.WATER) s = ss; }
      var b = { i: i, x: s.x, y: s.y + (airborne ? 30 + r() * 25 : 0), z: s.z, vy: 0, ground: false, yaw: r() * 6.28, step: 0, walk: 0,
        hp: DIFF[G.diff].hp, ar: 0, weapon: ['fuzil', 'rajada', 'escopeta', 'fuzil', 'pistola'][Math.floor(r() * 5)], cover: null, coverT: 0, crouch: false, flinch: 0, state: 'wander', cd: 1 + r() * 2, think: r() * 0.3,
        target: null, seenT: 0, lastSeen: null, react: 0, rv: null, rvUsed: false, wx: s.x, wz: s.z, hx: s.x, hz: s.z, stuck: 0, lastX: s.x, lastZ: s.z, strafe: r() < 0.5 ? 1 : -1,
        dead: 0, flash: 0, burst: 0, f: 0, t: -1, chute: false, sq: sqd, m: soldierModel(true), lv: botLv(i), isBot: true };
      if (airborne) { b.inPlane = true; b.m.root.visible = false; } // vai no avião com todo mundo e salta com o squad ao longo da rota
      bots.push(b);
    }
    if (airborne) { // cada squad salta num ponto diferente da rota (uns logo, outros no fim) e plana para um lado
      var nsq = Math.ceil(n / 4), ord = []; for (var q = 0; q < nsq; q++) ord.push(q); for (var q2 = nsq - 1; q2 > 0; q2--) { var j = Math.floor(r() * (q2 + 1)), tq = ord[q2]; ord[q2] = ord[j]; ord[j] = tq; }
      sqJump = {}; ord.forEach(function (sq, k) { sqJump[sq] = { f: clamp(0.06 + (k + r() * 0.8) / nsq * 0.9, 0.04, 0.97), side: (r() < 0.5 ? -1 : 1) * (15 + r() * 60), land: null }; });
      bots.forEach(function (b) { b.jumpF = sqJump[b.sq].f + r() * 0.012; });
    }
  }
  function botLv(i) { return [2, 6, 10, 15][G.diff] + (i * 5 + 3) % [7, 9, 11, 15][G.diff]; } // patente do bot conforme o nível da partida (igual em todos os aparelhos)
  var sqJump = {};
  function botJump(b) { // salta do avião: pousa perto do squad, num lugar aberto ao lado da rota
    var J = sqJump[b.sq] || { side: 30, land: null }, rp = routePos(route.t), dx = route.x1 - route.x0, dz = route.z1 - route.z0, dl = Math.hypot(dx, dz) || 1;
    if (!J.land) { var lx = rp.x - dz / dl * J.side, lz = rp.z + dx / dl * J.side; for (var tr = 0; tr < 8; tr++) { var gx = clamp(lx + (rnd() - 0.5) * 20 * tr, 10, W.SIZE - 10), gz = clamp(lz + (rnd() - 0.5) * 20 * tr, 10, W.SIZE - 10); if (W.ground(gx, gz) > W.WATER + 0.3) { lx = gx; lz = gz; break; } } J.land = { x: lx, z: lz }; }
    var k = b.i % 4, a = k * 1.57 + rnd() * 0.5;
    b.inPlane = false; b.chute = true; b.x = rp.x + (rnd() - 0.5) * 3; b.z = rp.z + (rnd() - 0.5) * 3; b.y = rp.y - 2 - k * 1.5;
    b.lx = clamp(J.land.x + Math.cos(a) * (6 + k * 3), 8, W.SIZE - 8); b.lz = clamp(J.land.z + Math.sin(a) * (6 + k * 3), 8, W.SIZE - 8); // cada um num canto, 6 a 15 m do outro
    b.m.root.visible = true;
  }

  // ======================================================================
  // Partida (anfitrião)
  // ======================================================================
  var zone = { cx: 128, cz: 128, r: 180, fromX: 128, fromZ: 128, fromR: 180, toX: 128, toZ: 128, toR: 180, phase: 0, t: 0, shrinking: false, dps: 0, done: false };
  var PHASES = [{ wait: 75, shrink: 45, f: 0.55, dps: 2 }, { wait: 55, shrink: 40, f: 0.55, dps: 3 }, { wait: 45, shrink: 32, f: 0.52, dps: 5 }, { wait: 38, shrink: 28, f: 0.5, dps: 8 }, { wait: 30, shrink: 24, f: 0.45, dps: 11 }, { wait: 25, shrink: 25, f: 0.0, dps: 16 }];
  var taken = {}, opened = {}, dropped = [], nextDropId = 1000, dmgOut = {};

  function startMatch() {
    audio();
    G.st = 'play'; G.t = 0; G.win = false; G.kills = 0; G.mn++; liveClips = []; liveT = 20 + rnd() * 20;
    G.sd = (Math.random() * 1e9) | 0;
    zone.cx = zone.fromX = zone.toX = W.CX; zone.cz = zone.fromZ = zone.toZ = W.CZ; zone.r = zone.fromR = 182 * W.SIZE / 256; zone.toR = zone.r * PHASES[0].f;
    var a0 = rnd() * 6.28, rr0 = 10 + rnd() * 40; zone.toX = clamp(W.CX + Math.cos(a0) * rr0, 60, W.SIZE - 60); zone.toZ = clamp(W.CZ + Math.sin(a0) * rr0, 60, W.SIZE - 60);
    zone.phase = 0; zone.t = 0; zone.shrinking = false; zone.dps = 0; zone.done = false; rvReset();
    // rota do avião cruzando o mapa
    var a = rnd() * Math.PI * 2, rr = 150 * W.SIZE / 256, off = (rnd() - 0.5) * 70 * W.SIZE / 256; route.dur = W.SIZE > 300 ? 70 : 46; // mapa grande: rota maior, avião um pouco mais demorado
    route.x0 = W.CX + Math.cos(a) * rr - Math.sin(a) * off; route.z0 = W.CZ + Math.sin(a) * rr + Math.cos(a) * off; route.x1 = W.CX - Math.cos(a) * rr - Math.sin(a) * off; route.z1 = W.CZ - Math.sin(a) * rr + Math.cos(a) * off; route.t = 0;
    taken = {}; opened = {}; dropped = []; nextDropId = 1000; dmgOut = {};
    chests.forEach(function (c) { c.open = false; c.lid.rotation.x = 0; });
    clearItems(); initialLoot = genLoot(G.sd); initialLoot.forEach(function (L, i) { addItem(i, L[0], L[1], L[2], L[3]); });
    drop.on = false; drop.g.visible = false;
    makeVehicles(G.wseed); setWeather(rnd() < 0.4); grenades.forEach(function (g) { scene.remove(g.m); }); grenades.length = 0; hostGt.length = 0;
    players.forEach(function (p) { if (p) resetPlayer(p); });
    if (G.mode === 'ffa' && playerCount() < 2) toast('Só você na sala: no todos contra todos entram bots', 3);
    spawnBots(G.mode === 'ffa' && playerCount() > 1 ? 0 : G.mode === 'ffab' || G.mode === 'sq' ? G.nbots : G.nbots, true);
    G.winner = ''; G.winTeam = undefined; clearSmokeClouds(); pings = []; players.forEach(function (q, k) { if (q) q.team = teamOf(k); });
    bots.forEach(function (b, i) { b.name = botName(i); b.kills = 0; });
    showScreen(null);
    if (isArena()) { arenaStart(); return; }
    toast(G.tv ? 'Todos no avião! Aperte PULAR para saltar.' : G.touch ? 'Todos no avião! Toque em PULAR para saltar.' : 'Todos no avião! Aperte ESPAÇO para saltar.', 4); setTimeout(function () { A.say('v-bora', { gap: 30 }); }, 1500);
  }
  function resetPlayer(p) {
    var rp = routePos(0);
    p.x = rp.x; p.z = rp.z; p.y = rp.y; p.vy = 0; p.hp = 100; p.ar = 0; p.arL = 0; p.segs = []; p.state = 'plane'; p.deathCam = null; p.nemesis = null; p.qeOff = null; p.prone = false;
    p.w = ['pistola', null]; p.cur = 0; p.mag = [12, 0]; WLIST.forEach(function (w) { p.res[w] = 0; }); p.res.pistola = 36;
    p.veh = null; p.seat = -1; p.rar = [0, 0]; p.card = null; p.att = [buildAtt(p, 'pistola'), {}]; p.ads = false; p.hsK = 0; p.killMark = 0; p.chalPop = null; p.gren = skill(p, 'gren'); p.smk = 1; p.gtype = gtypeMem[p.id || p.slot] || 'frag'; p.blade = false; p.noAuto = 0; p.xpMatch = 0; p.shake = 0; p.melee = 'faca'; p.shield = 0; p.swing = 0;
    if (p.meleeMesh) { p.meleeMesh.geometry = fpMeleeGeo('faca'); p.shieldMesh.visible = false; }
    p.kills = 0; p.downT = 0; p.revive = 0; p.reload = 0; p.cd = 0; p.hurt = 0; p.lastDm = 0; p.cash = 0; p.cashPop = null; p.rv = null; p.rvUsed = false; p.rvSave = null;
    p.yaw = Math.atan2(-(route.x1 - route.x0), -(route.z1 - route.z0)); p.pitch = -0.25; setGun(p);
  }
  // ======================================================================
  // Modos de partida: Battle Royale (o de sempre), Mata-mata, Capturar a bandeira e Desarmar a bomba
  // Os três modos curtos acontecem na Cidade Velha, sem avião e sem gás.
  // ======================================================================
  var KINDS_M = { br: 'Battle Royale', dm: 'Mata-mata', ctf: 'Capturar a bandeira', bomb: 'Desarmar a bomba' };
  function isArena() { return G.kind === 'dm' || G.kind === 'ctf' || G.kind === 'bomb'; }
  function respawnMode() { return G.kind === 'dm' || G.kind === 'ctf'; }
  function dmFFA() { return G.kind === 'dm' && (G.mode === 'ffa' || G.mode === 'ffab'); }
  var AR = { cx: 128, cz: 128, ready: -1 };
  function openNear(x, z) {
    for (var r = 0; r < 14; r += 1.5) for (var a = 0; a < 6.28; a += 0.7) {
      var px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, g = W.ground(px, pz), fy = W.floorAt(px, pz, g + 1.2);
      if (fy - g > 0.8 || fy < W.WATER + 0.2) continue;
      if (clearAt(px, fy, pz, 1.75) && clearAt(px + 0.8, fy, pz, 1.75) && clearAt(px - 0.8, fy, pz, 1.75) && clearAt(px, fy, pz + 0.8, 1.75) && clearAt(px, fy, pz - 0.8, 1.75)) return { x: px, z: pz, y: fy };
    }
    return { x: x, z: z, y: W.floorAt(x, z, W.ground(x, z) + 1) };
  }
  function hiddenSite(tx, tz, other) { // ponto da bomba escondido: dentro de uma casa (térreo), perto do lugar planejado; senão, junto de uma parede
    var best = null, bd = 1e9;
    (W.houses || []).forEach(function (h) {
      if (h.tunnel || h.w < 4.5 || h.d < 4.5) return;
      var cx = h.x0 + h.w / 2, cz = h.z0 + h.d / 2, d = Math.hypot(cx - tx, cz - tz);
      if (d > 34 || d >= bd || (other && Math.hypot(cx - other.x, cz - other.z) < 30)) return;
      var g = W.ground(cx, cz), fy = W.floorAt(cx, cz, g + 1.2);
      if (fy - g > 0.8 || fy < W.WATER + 0.2 || !clearAt(cx, fy, cz, 1.75)) return;
      var ok = 0; for (var a = 0; a < 6.28; a += 1.57) if (clearAt(cx + Math.cos(a) * 1.2, fy, cz + Math.sin(a) * 1.2, 1.75)) ok++;
      if (ok < 3) return;
      bd = d; best = { x: cx, z: cz, y: fy, inside: true };
    });
    if (best) return best;
    for (var r = 6; r < 30; r += 3) for (var a2 = 0; a2 < 6.28; a2 += 0.5) { // atrás de um muro: ponto livre com parede bem do lado
      var px = tx + Math.cos(a2) * r, pz = tz + Math.sin(a2) * r, g2 = W.ground(px, pz), fy2 = W.floorAt(px, pz, g2 + 1.2);
      if (fy2 - g2 > 0.8 || fy2 < W.WATER + 0.2 || W.isRoad(px, pz) || !clearAt(px, fy2, pz, 1.75)) continue;
      var walls = 0; for (var a3 = 0; a3 < 6.28; a3 += 0.785) if (!clearAt(px + Math.cos(a3) * 2.2, fy2, pz + Math.sin(a3) * 2.2, 1.75)) walls++;
      if (walls >= 2 && !(other && Math.hypot(px - other.x, pz - other.z) < 30)) return { x: px, z: pz, y: fy2 };
    }
    return openNear(tx, tz);
  }
  function arenaSetup() {
    if (AR.ready === builtSeed + builtMap) return; AR.ready = builtSeed + builtMap;
    AR.base = { A: openNear(AR.cx - 34, AR.cz + 2), R: openNear(AR.cx + 34, AR.cz - 2) };
    AR.sites = [hiddenSite(AR.cx - 4, AR.cz - 24, null), null]; AR.sites[1] = hiddenSite(AR.cx + 4, AR.cz + 24, AR.sites[0]);
    arenaMeshes();
  }
  // bandeiras, pontos A e B e a bomba
  var arM = null;
  function arenaMeshes() {
    if (!arM) {
      arM = { flag: {}, site: [], bomb: null };
      ['A', 'R'].forEach(function (t) {
        var g = new THREE.Group();
        var pole = new THREE.Mesh(cyl(0.05, 0.05, 2.6, 6), new THREE.MeshLambertMaterial({ color: 0xdedad0 })); pole.position.y = 1.3; g.add(pole);
        var cloth = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.04), new THREE.MeshBasicMaterial({ color: t === 'A' ? 0x2f7bff : 0xe0352b, fog: false })); cloth.position.set(0.47, 2.25, 0); g.add(cloth);
        var ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.5, 24), new THREE.MeshBasicMaterial({ color: t === 'A' ? 0x2f7bff : 0xe0352b, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06;
        g.visible = false; scene.add(g); var hm = new THREE.Group(); hm.add(ring); hm.visible = false; scene.add(hm);
        arM.flag[t] = { g: g, home: hm, cloth: cloth };
      });
      for (var i = 0; i < 2; i++) {
        var sg = new THREE.Group();
        var rr = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.0, 32), new THREE.MeshBasicMaterial({ color: 0xffb02a, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false })); rr.rotation.x = -Math.PI / 2; rr.position.y = 0.06; sg.add(rr);
        var cv = document.createElement('canvas'); cv.width = cv.height = 64; var c2 = cv.getContext('2d'); c2.fillStyle = '#ffb02a'; c2.font = 'bold 54px Arial'; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.fillText(i ? 'B' : 'A', 32, 34);
        var sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true, fog: false })); sp.scale.set(1.4, 1.4, 1.4); sp.position.y = 3.2; sg.add(sp);
        sg.visible = false; scene.add(sg); arM.site.push(sg);
      }
      var bm = new THREE.Group();
      var bx = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.28, 0.34), new THREE.MeshLambertMaterial({ color: 0x3a3d33 })); bx.position.y = 0.14; bm.add(bx);
      var led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.12), new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false })); led.position.set(0, 0.31, 0); bm.add(led);
      bm.visible = false; scene.add(bm); arM.bomb = bm; arM.led = led;
    }
  }
  function arenaVisuals() {
    if (!arM) return;
    var ctf = G.st === 'play' && G.kind === 'ctf' && G.flags, bomb = G.st === 'play' && G.kind === 'bomb' && G.bomb && AR.sites;
    ['A', 'R'].forEach(function (t) {
      var F = arM.flag[t]; F.g.visible = F.home.visible = !!ctf; if (!ctf) return;
      var f = G.flags[t]; F.home.position.set(f.hx, f.hy, f.hz);
      var c = flagCarrier(f);
      if (c) F.g.position.set(c.x, c.y + 0.6, c.z); else F.g.position.set(f.x, f.y, f.z);
      F.cloth.rotation.y = Math.sin(performance.now() / 300) * 0.25;
    });
    arM.site.forEach(function (sg, i) { sg.visible = !!bomb; if (bomb) sg.position.set(AR.sites[i].x, AR.sites[i].y, AR.sites[i].z); });
    if (arM.bomb) {
      var B = G.bomb, show = !!bomb && B && !flagCarrierB(B);
      arM.bomb.visible = !!show; if (show) { arM.bomb.position.set(B.x, B.y, B.z); arM.led.visible = !B.planted || Math.floor(performance.now() / (B.left < 10 ? 150 : 450)) % 2 === 0; }
    }
  }
  // quem leva: número >= 0 é jogador (vaga), número < 0 é bot (-(i+1))
  function whoBy(n) { if (n === null || n === undefined || n === -999) return null; if (n >= 0) return players[n] || null; return bots[-n - 1] || null; }
  function idOf(a) { if (!a) return -999; var bi = bots.indexOf(a); return bi >= 0 ? -(bi + 1) : a.slot; }
  function flagCarrier(f) { return whoBy(f.c); }
  function flagCarrierB(B) { return B.planted ? null : whoBy(B.c); }
  function aliveA(a) { if (!a) return false; if (bots.indexOf(a) >= 0) return !a.dead; return a.state === 'alive'; }
  function carrying(b) { var id = idOf(b); return (G.kind === 'ctf' && G.flags && G.flags.A.c === id) || (G.kind === 'bomb' && G.bomb && !G.bomb.planted && G.bomb.c === id); }
  function teamOf(a) { return bots.indexOf(a) >= 0 ? 'R' : 'A'; }

  function arenaZone() { zone.done = true; zone.r = zone.fromR = zone.toR = 999; zone.dps = 0; zone.shrinking = false; zone.cx = zone.toX = AR.cx; zone.cz = zone.toZ = AR.cz; route.t = route.dur; }
  function arenaSpawn(p, side) {
    arenaSetup();
    if (side !== 'A' && side !== 'R') side = p.side === 'R' ? 'R' : 'A';
    var b = dmFFA() ? openNear(AR.cx + (rnd() - 0.5) * 70, AR.cz + (rnd() - 0.5) * 60) : AR.base[side || p.side || 'A'];
    var again = G.st === 'play' && G.t > 4 && (G.kind === 'dm' || G.kind === 'ctf'); if (again) { var sb = safeSpawn(p, G.kind === 'ctf' ? b : null); if (sb) b = sb; } // Mata-mata e Bandeira: renasce em lugares variados, longe dos inimigos (na Bandeira, dentro da base)
    var a = (p.slot || 0) * 1.6 + rnd() * 0.6;
    p.x = b.x + Math.cos(a) * 1.4; p.z = b.z + Math.sin(a) * 1.4; p.y = W.floorAt(p.x, p.z, b.y + 1.5); if (!clearAt(p.x, p.y, p.z, 1.75)) { p.x = b.x; p.z = b.z; p.y = b.y; }
    p.vy = 0; p.ground = true; p.state = 'alive'; p.hp = 100; p.veh = null; p.seat = -1; p.prone = false; p.downT = 0; p.revive = 0; p.respawnT = 0; p._dead = 0; p.vault = null; p.cover = null;
    p.prot = again ? 2.5 : 0; // 2,5 s de proteção ao renascer (acaba se atirar)
    var sw = (p.prog && p.prog.lo && p.prog.lo.start) || 'fuzil', sw2 = sw === 'pistola' ? 'rajada' : 'pistola';
    p.w = [sw, sw2]; p.cur = 0; p.rar = [0, 0]; p.att = [buildAtt(p, sw), buildAtt(p, sw2)]; WLIST.forEach(function (w) { p.res[w] = 0; }); p.mag = [magSize(p, sw), 0]; p.cur = 1; p.mag[1] = magSize(p, sw2); p.cur = 0; p.res[sw] = WEAPONS[sw].mag * 4; p.res[sw2] = WEAPONS[sw2].mag * 4;
    p.segs = []; addVest(p, 1); p.gren = Math.max(p.gren || 0, 1); p.smk = Math.max(p.smk || 0, 1); p.blade = false; p.reload = 0;
    p.yaw = Math.atan2(-(AR.cx - p.x), -(AR.cz - p.z)); p.pitch = 0; setGun(p);
  }
  // escolha da arma inicial no começo da partida (Mata-mata, Bandeira, Bomba). BR é só pistola.
  // luneta: balança com a respiração; Shift (ou PRENDER no celular) segura o ar uns 4 s, depois fica ofegante
  function scopedNow(p) { return !!(p.ads && p.state === 'alive' && !p.veh && p.att && (weapon(p) === 'precisao' || (p.att[p.cur] && p.att[p.cur].optic === 'scope'))); } /* a Precisão Falcão já vem com luneta */
  function breathStep(p, dt) {
    var I = p.in, sc = scopedNow(p);
    if (p.brAir === undefined) { p.brAir = 4; p.brTired = 0; p.swOx = 0; p.swOy = 0; p.brT = 0; }
    var want = sc && (I.sprint || I.hold), was = p.brHold;
    p.brHold = want && p.brTired <= 0 && p.brAir > 0;
    if (p.brHold) { p.brAir -= dt; if (!was && A.breathIn && isMine(p)) A.breathIn(); if (p.brAir <= 0) { p.brHold = false; p.brTired = 3.5; if (A.breathOut && isMine(p)) A.breathOut(); } }
    else { if (was && p.brTired <= 0 && A.breathOut && isMine(p)) A.breathOut(); p.brTired -= dt; if (p.brTired <= 0) p.brAir = Math.min(4, p.brAir + dt * 1.2); }
    if (sc) I.sprint = false; // mirando na luneta o Shift prende a respiração, não corre
    p.brT += dt;
    var amp = sc && !p.brHold ? 0.0042 * (p.prone ? 0.4 : p.crouch ? 0.7 : 1) * (p.brTired > 0 ? 2.4 : 1) : 0;
    var t = p.brT, ox = (Math.sin(t * 1.3) + Math.sin(t * 2.9 + 1) * 0.4) * amp, oy = (Math.sin(t * 1.7 + 2) * 0.8 + Math.sin(t * 3.7) * 0.3) * amp;
    p.yaw += ox - p.swOx; p.pitch += oy - p.swOy; p.swOx = ox; p.swOy = oy;
  }
  function isMine(p) { return p.src !== 'net' && p.src !== 'other'; }
  function offerPick(p) {
    if (!p || p.src === 'net' || p.src === 'other' || !isArena() || !p.prog) return;
    var st = (p.prog.lo && p.prog.lo.start) || 'fuzil';
    p.pick = { t: 12, i: Math.max(0, ARS.WL.indexOf(st)), hold: 0, warn: 0 };
  }
  function pickKills(p, wk) { var k = +(p.prog && p.prog.w && p.prog.w[wk]) || 0; return Math.max(0, 5 - k); }
  function pickStep(p, dt) {
    var k = p.pick, I = p.in, n = ARS.WL.length;
    k.t -= dt; k.warn -= dt;
    var dir = Math.abs(I.mx) > 0.5 ? (I.mx > 0 ? 1 : -1) : 0;
    if (I.wheel) dir = I.wheel > 0 ? 1 : -1;
    if (I.swap) dir = 1;
    if (dir && !k.hold) { k.i = (k.i + dir + n) % n; k.t = Math.max(k.t, 5); if (A.ui) A.ui(); }
    k.hold = dir ? 1 : 0;
    var ok = I.tap || I.jump || I.grab;
    if (ok || k.t <= 0) {
      var wk = ARS.WL[k.i];
      if (!ARS.canStart(p.prog, wk)) {
        if (k.t <= 0) { p.pick = null; return; } // tempo acabou: fica com a de sempre
        k.warn = 1.6; if (A.dry) A.dry(); return;
      }
      p.pick = null;
      if (!p.prog.lo) p.prog.lo = ARS.cleanLo({}, p.prog);
      if (p.prog.lo.start !== wk) { p.prog.lo.start = wk; saveProg(p); }
      var px = p.x, py = p.y, pz = p.z, yw = p.yaw; arenaSpawn(p, p.side || 'A'); p.x = px; p.y = py; p.z = pz; p.yaw = yw; // troca o kit sem mudar de lugar
      if (A.buy) A.buy(); toast(WEAPONS[wk].name + ' na mão. Boa partida!', 2);
    }
  }
  function drawPick(p, vx, vy, vw, vh, u) {
    var g = hx, k = p.pick, n = ARS.WL.length, cw = Math.min(118 * u, (vw - 40 * u) / n - 8 * u), ch = cw * 0.92, gap = 8 * u;
    var tw = n * cw + (n - 1) * gap, x0 = vx + (vw - tw) / 2, y0 = vy + vh * 0.5 - ch / 2;
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(vx, vy, vw, vh);
    plate(g, x0 - 14 * u, y0 - 46 * u, tw + 28 * u, ch + 92 * u, u);
    txt('COM QUAL ARMA VOCÊ COMEÇA?', vx + vw / 2, y0 - 26 * u, 15 * u, '#f2ead2', 'center', true);
    ARS.WL.forEach(function (wk, i) {
      var x = x0 + i * (cw + gap), on = i === k.i, can = ARS.canStart(p.prog, wk);
      g.fillStyle = on ? 'rgba(255,122,26,.28)' : 'rgba(0,0,0,.35)'; g.fillRect(x, y0, cw, ch);
      g.lineWidth = on ? 2.5 * u : 1 * u; g.strokeStyle = on ? '#ff9a3a' : 'rgba(200,185,138,.4)'; g.strokeRect(x, y0, cw, ch);
      g.save(); if (!can) g.globalAlpha = 0.35; drawWeaponIcon(g, wk, x + cw / 2, y0 + ch * 0.42, cw * 0.86, '#f2ead2', 'rgba(0,0,0,.8)'); g.restore();
      txt(WEAPONS[wk].name, x + cw / 2, y0 + ch * 0.84, 9.5 * u, can ? '#f2ead2' : '#9a937e', 'center');
      if (!can) { txt('🔒', x + cw / 2, y0 + ch * 0.4, 18 * u, '#fff', 'center'); txt(pickKills(p, wk) + ' abates', x + cw / 2, y0 + ch * 0.62, 9 * u, '#ffcf6a', 'center'); }
    });
    var hint = p.src === 'pad' ? 'Mova para os lados e aperte ATIRAR' : G.touch ? 'Arraste para os lados e toque em ATIRAR' : 'A / D ou rodinha para trocar · clique ou Espaço confirma';
    if (k.warn > 0) hint = 'Essa arma ainda está trancada: faça ' + pickKills(p, ARS.WL[k.i]) + ' abates com ela';
    txt(hint, vx + vw / 2, y0 + ch + 18 * u, 10 * u, k.warn > 0 ? '#ffcf6a' : '#d8d0b4', 'center');
    txt('Começa em ' + Math.max(0, Math.ceil(k.t)) + ' s', vx + vw / 2, y0 + ch + 34 * u, 9 * u, '#9a937e', 'center');
  }
  function safeSpawn(p, base) {
    var best = null, bs = -1e9, away = base ? Math.atan2(base.z - AR.cz, base.x - AR.cx) : 0; /* na base: metade dos pontos para o lado de trás da base (longe do meio do mapa) */
    for (var i = 0, bmd = 0; i < 36; i++) {
      if (i === 24 && (!base || bmd >= 15)) break; /* se ainda tem inimigo a menos de 15 m, procura mais atrás da base (20 a 40 m) */
      var a = base && (i % 2 || i >= 24) ? away + (rnd() - 0.5) * (i >= 24 ? 1.6 : 2.4) : rnd() * 6.28, rr = base ? (i < 12 ? 3 + rnd() * 13 : i < 24 ? 10 + rnd() * 18 : 20 + rnd() * 20) : 12 + rnd() * 38, c = base ? openNear(base.x + Math.cos(a) * rr, base.z + Math.sin(a) * rr) : openNear(AR.cx + Math.cos(a) * rr, AR.cz + Math.sin(a) * rr); if (!c) continue;
      var md = 1e9, seen = 0; bots.forEach(function (o) { if (o.dead || (versus() && o.side === p.side)) return; var d = Math.hypot(o.x - c.x, o.z - c.z); if (d < md) md = d; if (d < 45 && W.los(o.x, o.y + 1.6, o.z, c.x, c.y + 1.6, c.z)) seen++; });
      var sc = Math.min(md, 60) - seen * 18 - (md < 20 ? 40 : 0) - (Math.hypot(c.x - p.x, c.z - p.z) < 15 ? 25 : 0); /* longe de onde morreu; inimigo a menos de 20 m pesa muito */
      if (sc > bs) { bs = sc; best = c; bmd = md; }
    }
    return best;
  }
  function arenaBot(b, side) {
    arenaSetup();
    if (side !== 'A' && side !== 'R') side = 'R';
    var s = dmFFA() ? openNear(AR.cx + (rnd() - 0.5) * 70, AR.cz + (rnd() - 0.5) * 60) : AR.base[side || 'R'];
    var a = rnd() * 6.28, r = 1 + rnd() * 4;
    b.x = s.x + Math.cos(a) * r; b.z = s.z + Math.sin(a) * r; b.y = W.floorAt(b.x, b.z, s.y + 1.5);
    if (!clearAt(b.x, b.y, b.z, 1.75)) { b.x = s.x; b.z = s.z; b.y = s.y; }
    b.dead = 0; b.chute = false; b.hp = DIFF[G.diff].hp; b.state = 'wander'; b.target = null; b.lastSeen = null; b.cover = null; b.retreat = null; b.healed = false; b.flank = null; b.role = null;
    b.wx = b.x; b.wz = b.z; b.hx = b.x; b.hz = b.z; b.vy = 0; b.svx = b.svz = 0; b.side = side || 'R';
    b.m.root.visible = true; b.m.root.rotation.x = 0;
    // não saem todos juntos: ondas de saída, cada um por um lado (flanco esquerdo, meio, direito) e alguns ficam de tocaia
    var bi = bots.indexOf(b), wave = bi % 3, fresh = G.roundT < 1 || G.kind === 'bomb';
    b.holdT = fresh ? (wave === 0 ? rnd() * 1.5 : wave === 1 ? 4 + rnd() * 4 : 9 + rnd() * 6) : rnd() * 2.5;
    b.lane = [-1, 1, 0, -1, 1][bi % 5] * (0.7 + rnd() * 0.6); b.via = null; b.viaDone = false; b.camper = bi % 4 === 3; b.camp = null; b.campT = 0;
  }
  function arenaRoute(b, gg) { // rota do bot até o objetivo: passa por um ponto do flanco antes; os de tocaia esperam perto do objetivo
    var urgent = (G.kind === 'ctf' && G.flags && flagCarrier(G.flags.R)) || (G.kind === 'bomb' && G.bomb && G.bomb.planted);
    if (urgent) return gg;
    if (!b.viaDone && b.lane) {
      if (!b.via) { var mx = (b.x + gg.x) / 2, mz = (b.z + gg.z) / 2, dx = gg.x - b.x, dz = gg.z - b.z, L = Math.hypot(dx, dz) || 1, off = clamp(L * 0.45, 10, 30) * b.lane; b.via = { x: clamp(mx - dz / L * off, 8, W.SIZE - 8), z: clamp(mz + dx / L * off, 8, W.SIZE - 8) }; if (L < 18) b.viaDone = true; }
      if (!b.viaDone) { if (Math.hypot(b.via.x - b.x, b.via.z - b.z) < 5 || b.stuck > 1.2) b.viaDone = true; else return b.via; }
    }
    if (b.camper && !(G.kind === 'bomb' && carrying(b))) {
      if (!b.camp && Math.hypot(gg.x - b.x, gg.z - b.z) < 14) { b.camp = { x: b.x, z: b.z }; b.campT = 10 + rnd() * 12; b.crouchCamp = true; }
      if (b.camp && b.campT > 0) return b.camp;
    }
    return gg;
  }
  function arenaStart() {
    arenaSetup(); arenaZone();
    G.score = { A: 0, R: 0 }; G.round = 1; G.roundT = 0; G.pause = 0; G.atk = 'R';
    G.flags = null; G.bomb = null; G.arEnd = 0;
    var hum = playerCount();
    var n = G.kind === 'dm' ? (dmFFA() ? (G.mode === 'ffa' && hum > 1 ? 0 : 5 + hum) : 5 + hum * 2) : G.kind === 'ctf' ? 5 + hum * 2 : 4 + hum;
    bots.forEach(function (b) { scene.remove(b.m.root); scene.remove(b.m.blob); }); bots.length = 0;
    spawnBots(Math.min(14, n), false);
    bots.forEach(function (b, i) { b.name = botName(i); arenaBot(b, 'R'); });
    players.forEach(function (p) { if (p) { p.side = 'A'; arenaSpawn(p, 'A'); offerPick(p); } });
    if (G.kind === 'ctf') {
      G.flags = {};
      ['A', 'R'].forEach(function (t) { var b = AR.base[t]; G.flags[t] = { hx: b.x, hy: b.y, hz: b.z, x: b.x, y: b.y, z: b.z, c: -999, home: true, dropT: 0 }; });
      toast('Capturar a bandeira: pegue a bandeira vermelha e traga até a azul. 3 capturas vencem.', 6);
    } else if (G.kind === 'bomb') { bombRound(true); }
    else toast(dmFFA() ? 'Mata-mata, todos contra todos: quem fizer ' + DM_FFA + ' abates primeiro vence.' : 'Mata-mata: o pelotão contra os bots. ' + DM_TEAM + ' abates vencem.', 6);
  }
  var DM_TEAM = 25, DM_FFA = 12, CTF_WIN = 3, BOMB_WIN = 3, BOMB_TIME = 40, ROUND_TIME = 150;
  function bombRound(first) {
    if (!first) G.round++;
    G.atk = G.round % 2 === 1 ? 'R' : 'A'; // rodadas alternadas: os bots atacam nas ímpares, o pelotão nas pares
    G.roundT = 0; G.pause = 0;
    var aSide = G.atk === 'A' ? 'A' : 'R';
    players.forEach(function (p) { if (p) { p.side = 'A'; arenaSpawn(p, 'A'); } });
    bots.forEach(function (b) { arenaBot(b, 'R'); });
    var carrier = G.atk === 'R' ? bots[0] : players.filter(Boolean)[0];
    var bs = AR.base[aSide];
    G.bomb = { x: bs.x, y: bs.y, z: bs.z, c: idOf(carrier), planted: false, left: BOMB_TIME, site: -1, prog: 0, dprog: 0, target: Math.floor(rnd() * 2) };
    toast('Rodada ' + G.round + ': ' + (G.atk === 'A' ? 'o pelotão ATACA. Plante a bomba no ponto A ou B (fique parado 3 s em cima).' : 'o pelotão DEFENDE os pontos A e B. Bomba plantada: fique 5 s perto dela para desarmar.'), 6);
  }
  var BOT_NAMES = ['Sargento Silva', 'Cabo Rocha', 'Soldado Lima', 'Tenente Costa', 'Cabo Moura', 'Sargento Neves', 'Soldado Teixeira', 'Cabo Almeida', 'Tenente Barros', 'Soldado Pires', 'Sargento Duarte', 'Cabo Farias', 'Soldado Cunha', 'Tenente Prado', 'Cabo Batista', 'Sargento Ramos', 'Soldado Vieira', 'Cabo Torres', 'Tenente Freitas', 'Soldado Leal', 'Sargento Brito', 'Cabo Matos', 'Soldado Pacheco', 'Tenente Arruda', 'Cabo Siqueira', 'Sargento Viana', 'Soldado Queiroz', 'Cabo Bezerra', 'Tenente Macedo', 'Soldado Fontes', 'Sargento Tavares', 'Cabo Lacerda', 'Soldado Moreira', 'Tenente Sales'];
  function botName(i) { return BOT_NAMES[i % BOT_NAMES.length]; }

  // ======================================================================
  // Battle Royale: Arena da Revanche e Postos de Resgate (v38)
  // Na primeira eliminação, você vai para a Arena da Revanche: duelo 1 contra 1, a mesma arma para os dois. Quem vence volta de
  // paraquedas; quem perde sai. A arena fecha a partir do 4º fechamento do gás. Bots também duelam (entre eles, sem aparecer).
  // Dinheiro achado na partida (no chão, em baús e por inimigo abatido) paga o Posto de Resgate, que traz de volta um colega eliminado.
  // ======================================================================
  var RVA = { x0: 14, z0: 14, s: 26, y: 150 }, RV_CLOSE = 3, RV_TIME = 45, RV_PRICE = 1500, RV_KILL = 100;
  var RV_W = ['pistola', 'escopeta', 'rajada', 'fuzil'];
  var rvGroup = null, rvDuel = null, rvBotQ = [], rvBotDuels = [], rvBotT = 8, RESG = [], resgGroup = null;
  function rvOn() { return (G.kind || 'br') === 'br' && W.SIZE > 300 && !isArena(); }
  function rvOpen() { return rvOn() && G.st === 'play' && zone.phase < RV_CLOSE; }
  function rvSame(a, o) { return (a.rv || null) === (o.rv || null); }
  function rvNm(a) { return a.name || 'Bot'; }
  function isBotA(a) { return bots.indexOf(a) >= 0; }
  function rvReset() { rvDuel = null; rvBotQ = []; rvBotDuels = []; rvBotT = 8; }
  function labelTex(text, w, h, bg, fg) { var c = document.createElement('canvas'); c.width = w; c.height = h; var x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.font = 'bold ' + Math.round(h * 0.56) + 'px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 1); var t = new THREE.CanvasTexture(c); t.anisotropy = 2; return t; }
  function buildRevanche() {
    if (rvGroup) { scene.remove(rvGroup); rvGroup.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); rvGroup = null; }
    if (W.SIZE <= 300 || !W.addBox) return;
    var x0 = RVA.x0, z0 = RVA.z0, S = RVA.s, y = RVA.y, x1 = x0 + S, z1 = z0 + S, cx = x0 + S / 2, cz = z0 + S / 2, b = new W.Builder();
    function bx(x, yy, z, w, h, d, c, col) { b.addGeo(B, mat(x, yy + h / 2, z, 0, w, h, d), c); if (col) W.addBox(x - w / 2, yy, z - d / 2, x + w / 2, yy + h, z + d / 2, 3); }
    bx(cx, y - 1.4, cz, S + 1.4, 1.4, S + 1.4, '#6f6a60', true); // piso firme
    for (var i = 0; i < S / 2; i++) bx(x0 + 1 + i * 2, y, cz, 1.96, 0.02, S, i % 2 ? '#8a857a' : '#948f83'); // lajotas
    bx(cx, y + 0.02, cz, S, 0.02, 0.3, '#3fb6a8'); bx(cx, y + 0.03, z0 + 2.5, 3, 0.02, 3, '#3fb6a8'); bx(cx, y + 0.03, z1 - 2.5, 3, 0.02, 3, '#e0a040'); // linha do meio e as duas saídas
    var WH = 3.4, WC = '#a4583e', WT = '#d09a62';
    bx(cx, y, z0 - 0.35, S + 1.4, WH, 0.7, WC); bx(cx, y, z1 + 0.35, S + 1.4, WH, 0.7, WC); bx(x0 - 0.35, y, cz, 0.7, WH, S, WC); bx(x1 + 0.35, y, cz, 0.7, WH, S, WC);
    bx(cx, y + WH, z0 - 0.35, S + 1.6, 0.25, 0.9, WT); bx(cx, y + WH, z1 + 0.35, S + 1.6, 0.25, 0.9, WT); bx(x0 - 0.35, y + WH, cz, 0.9, 0.25, S, WT); bx(x1 + 0.35, y + WH, cz, 0.9, 0.25, S, WT);
    W.addBox(x0 - 1.2, y - 1.4, z0 - 1.2, x1 + 1.2, y + 16, z0, 3); W.addBox(x0 - 1.2, y - 1.4, z1, x1 + 1.2, y + 16, z1 + 1.2, 3); W.addBox(x0 - 1.2, y - 1.4, z0, x0, y + 16, z1, 3); W.addBox(x1, y - 1.4, z0, x1 + 1.2, y + 16, z1, 3); // ninguém sai
    [[x0 - 0.3, z0 - 0.3], [x1 + 0.3, z0 - 0.3], [x0 - 0.3, z1 + 0.3], [x1 + 0.3, z1 + 0.3]].forEach(function (q) { bx(q[0], y, q[1], 1.6, 5.4, 1.6, '#8e4a34'); bx(q[0], y + 5.4, q[1], 2.0, 0.3, 2.0, WT); });
    bx(cx, y, cz, 2.2, 2.6, 2.2, '#6e6a62', true); // pilar do meio
    [[-7, -5], [7, -5], [-7, 5], [7, 5]].forEach(function (q) { bx(cx + q[0], y, cz + q[1], 3.4, 1.15, 0.6, '#9a8f7a', true); });
    [[0, -8.5], [0, 8.5]].forEach(function (q) { bx(cx + q[0], y, cz + q[1], 4, 1.15, 0.6, '#9a8f7a', true); });
    [[-10.5, 0], [10.5, 0]].forEach(function (q) { bx(cx + q[0], y, cz + q[1], 1.4, 1.4, 1.4, '#8a6640', true); bx(cx + q[0], y + 1.4, cz + q[1] + 0.2, 0.9, 0.9, 0.9, '#7a5a38', true); });
    var m = new THREE.Mesh(b.geometry(), flatMat); m.castShadow = true; m.receiveShadow = true;
    rvGroup = new THREE.Group(); rvGroup.add(m);
    var glow = new THREE.MeshBasicMaterial({ color: 0xffb04a });
    [[x0 - 0.3, z0 - 0.3], [x1 + 0.3, z0 - 0.3], [x0 - 0.3, z1 + 0.3], [x1 + 0.3, z1 + 0.3]].forEach(function (q) { var gm = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.7), glow); gm.position.set(q[0], y + 5.95, q[1]); rvGroup.add(gm); });
    var tx = labelTex('ARENA DA REVANCHE', 512, 64, '#2a1c14', '#ffcf7a');
    [[z0 + 0.02, 0], [z1 - 0.02, Math.PI]].forEach(function (q) { var sm = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.125), new THREE.MeshBasicMaterial({ map: tx })); sm.position.set(cx, y + 2.5, q[0]); sm.rotation.y = q[1]; rvGroup.add(sm); });
    scene.add(rvGroup);
  }
  // Postos de Resgate: 7 pelo mapa grande, espalhados
  function buildResgate() {
    if (resgGroup) { scene.remove(resgGroup); resgGroup.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); resgGroup = null; }
    RESG = []; if (W.SIZE <= 300 || !W.addBox) return;
    var r = P.mulberry((builtSeed || 1) * 7 + 313), cand = [];
    for (var k = 0; k < 90; k++) { var sp = W.openSpot(r, null, 0); if (sp && W.ground(sp.x, sp.z) > W.WATER + 0.6 && Math.hypot(sp.x - (RVA.x0 + RVA.s / 2), sp.z - (RVA.z0 + RVA.s / 2)) > 30) cand.push(sp); }
    var pick = []; if (cand.length) { cand.sort(function (a, c) { return Math.hypot(a.x - W.CX, a.z - W.CZ) - Math.hypot(c.x - W.CX, c.z - W.CZ); }); pick.push(cand[0]); }
    while (pick.length < 7 && pick.length < cand.length) { var best = null, bd = -1; cand.forEach(function (c) { var d = 1e9; pick.forEach(function (q) { d = Math.min(d, Math.hypot(c.x - q.x, c.z - q.z)); }); if (d > bd) { bd = d; best = c; } }); if (!best || bd < 20) break; pick.push(best); }
    var b = new W.Builder(); resgGroup = new THREE.Group(); var glow = new THREE.MeshBasicMaterial({ color: 0x4af0d8 }), tx = labelTex('POSTO DE RESGATE', 512, 64, '#123c38', '#b8fff2');
    pick.forEach(function (sp) {
      var x = sp.x, z = sp.z, gy = W.floorAt(x, z, W.ground(x, z) + 1);
      function bx(xx, yy, zz, w, h, d, c, col) { b.addGeo(B, mat(xx, yy + h / 2, zz, 0, w, h, d), c); if (col) W.addBox(xx - w / 2, yy, zz - d / 2, xx + w / 2, yy + h, zz + d / 2, 3); }
      bx(x, gy, z, 2.8, 0.18, 2.8, '#5d6166');
      bx(x, gy, z, 0.55, 2.2, 0.55, '#e8e2d2', true);
      bx(x, gy + 1.25, z + 0.33, 0.95, 0.7, 0.1, '#1d6f68');
      [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]].forEach(function (q) { bx(x + q[0], gy + 0.18, z + q[1], 0.14, 2.7, 0.14, '#d9d2c0'); });
      bx(x, gy + 2.88, z, 3.0, 0.16, 3.0, '#2f8f86', true);
      var bm = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 0), glow); bm.position.set(x, gy + 3.45, z); resgGroup.add(bm);
      var sm = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.35), new THREE.MeshBasicMaterial({ map: tx })); sm.position.set(x, gy + 2.7, z + 1.52); resgGroup.add(sm);
      var sm2 = sm.clone(); sm2.position.z = z - 1.52; sm2.rotation.y = Math.PI; resgGroup.add(sm2);
      RESG.push({ x: x, z: z, y: gy, beacon: bm });
    });
    var m = new THREE.Mesh(b.geometry(), flatMat); m.castShadow = true; m.receiveShadow = true; resgGroup.add(m);
    scene.add(resgGroup);
  }
  function resgNear(p) { for (var i = 0; i < RESG.length; i++) { var s = RESG[i]; if (Math.hypot(s.x - p.x, s.z - p.z) < 2.6 && Math.abs(s.y - p.y) < 2) return s; } return null; }
  function resgTarget(p) { // colega eliminado que pode voltar: mesmo time, já fora da partida (não está na Arena)
    return players.filter(function (o) { return o && o !== p && o.state === 'out' && !foe(p, o) && o.src !== 'net'; }).sort(function (a, c) { return (a.outT || 0) - (c.outT || 0); })[0] || null;
  }
  function basicKit(p) {
    p.w = ['pistola', null]; p.cur = 0; p.rar = [0, 0]; p.att = [{}, {}]; WLIST.forEach(function (w) { p.res[w] = 0; }); p.mag = [WEAPONS.pistola.mag, 0]; p.res.pistola = WEAPONS.pistola.mag * 3;
    p.segs = []; addVest(p, 1); p.gren = 0; p.smk = 1; p.blade = false; p.reload = 0; setGun(p); syncAr(p);
  }
  function dropIn(a, tx, tz, hgt) { // volta ao mapa caindo: o jogador abre o paraquedas; o bot já desce de paraquedas
    if (tx === undefined) { var bestS = -1, bx0 = 0, bz0 = 0; for (var t = 0; t < 16; t++) { var an = rnd() * 6.28, rr = Math.max(8, zone.r) * (0.2 + rnd() * 0.6), qx = clamp(zone.cx + Math.cos(an) * rr, 12, W.SIZE - 12), qz = clamp(zone.cz + Math.sin(an) * rr, 12, W.SIZE - 12); if (W.ground(qx, qz) <= W.WATER + 0.3) continue; var dp = 999; players.forEach(function (o) { if (o && o !== a && (o.state === 'alive' || o.state === 'down')) dp = Math.min(dp, Math.hypot(o.x - qx, o.z - qz)); }); var sc = Math.min(dp, 80) + rnd() * 5; if (sc > bestS) { bestS = sc; bx0 = qx; bz0 = qz; } } tx = bestS >= 0 ? bx0 : zone.cx; tz = bestS >= 0 ? bz0 : zone.cz; } // volta longe de quem está vivo (não cai em cima de ninguém)
    var gy = W.floorAt(tx, tz, 400);
    if (isBotA(a)) { a.dead = 0; a.hp = DIFF[G.diff].hp; a.chute = true; a.inPlane = false; a.x = tx + (rnd() - 0.5) * 8; a.z = tz + (rnd() - 0.5) * 8; a.y = gy + (hgt || 60); a.lx = tx; a.lz = tz; a.state = 'wander'; a.target = null; a.lastSeen = null; a.cover = null; a.retreat = null; a.flank = null; a.role = null; a.vy = 0; a.m.root.visible = true; a.m.root.rotation.x = 0; a.prone = false; a.crouch = false; return; }
    a.state = 'fall'; a.x = tx; a.z = tz; a.y = gy + (hgt || 80); a.vy = 0; a.hp = 100; a.veh = null; a.seat = -1; a.prone = false; a.downT = 0; a.revive = 0; a.prot = 0; a.deathCam = null; a.ground = false; a.fallTop = null;
  }
  function rvOut(p) { // eliminado no Battle Royale: primeira vez vai para a Arena da Revanche
    if (rvOpen() && !p.rvUsed && p.src !== 'net' && G.role !== 'client') { p.state = 'rv'; p.rvT = G.t; p.outT = G.t; toast(p.name + ' vai para a ARENA DA REVANCHE: vença o duelo para voltar!', 3.5); return true; }
    p.state = 'out'; p.outT = G.t; return false;
  }
  function rvEnter(a, k, D) {
    var sx = RVA.x0 + RVA.s / 2 + (rnd() - 0.5) * 2, sz = k ? RVA.z0 + RVA.s - 2.5 : RVA.z0 + 2.5, face = k ? 0 : Math.PI;
    a.rv = D; a.rvUsed = true;
    if (isBotA(a)) {
      a.dead = 0; a.chute = false; a.inPlane = false; a.veh = null; a.hp = DIFF[G.diff].hp; a.x = sx; a.z = sz; a.y = RVA.y; a.vy = 0; a.yaw = face; a.weapon = D.w;
      a.state = 'fight'; a.target = D.a === a ? D.b : D.a; a.lastSeen = { x: RVA.x0 + RVA.s / 2, z: RVA.z0 + RVA.s / 2 }; a.seenT = 0; a.react = 3.3; a.cd = 3.3; a.burst = 0;
      a.cover = null; a.retreat = null; a.flank = null; a.flankHold = 0; a.role = 'avanca'; a.adv = null; a.prone = false; a.crouch = false; a.hx = a.wx = a.x; a.hz = a.wz = a.z; a.svx = a.svz = 0;
      a.m.root.visible = true; a.m.root.rotation.x = 0; return;
    }
    a.rvSave = { w: a.w.slice(), cur: a.cur, rar: (a.rar || [0, 0]).slice(), att: (a.att || [{}, {}]).slice(), mag: a.mag.slice(), res: Object.assign({}, a.res), gren: a.gren, smk: a.smk, segs: (a.segs || []).map(function (q) { return { q: q.q, hp: q.hp }; }), blade: a.blade };
    a.w = [D.w, null]; a.cur = 0; a.rar = [0, 0]; a.att = [{}, {}]; WLIST.forEach(function (w) { a.res[w] = 0; }); a.mag = [WEAPONS[D.w].mag, 0]; a.res[D.w] = WEAPONS[D.w].mag * 2;
    a.segs = []; a.gren = 0; a.smk = 0; a.blade = false; a.reload = 0; a.ads = false;
    a.state = 'alive'; a.hp = 100; a.x = sx; a.z = sz; a.y = RVA.y; a.vy = 0; a.ground = true; a.veh = null; a.seat = -1; a.prone = false; a.crouch = false; a.downT = 0; a.revive = 0; a.yaw = face; a.pitch = 0; a.prot = 0; a.deathCam = null; a.climb = null;
    setGun(a); syncAr(a);
  }
  function rvStart(a, b) {
    var w = RV_W[Math.floor(rnd() * RV_W.length)], D = rvDuel = { a: a, b: b, w: w, t: 0 };
    rvEnter(a, 0, D); rvEnter(b, 1, D);
    toast('ARENA DA REVANCHE: ' + rvNm(a) + ' × ' + rvNm(b) + ' · ' + WEAPONS[w].name + ' para os dois', 3.5);
  }
  function rvAlive(a) { return isBotA(a) ? !a.dead : a.state === 'alive'; }
  function rvHp(a) { return isBotA(a) ? a.hp / DIFF[G.diff].hp : a.hp / 100; }
  function rvRestore(p) { var s = p.rvSave; p.rvSave = null; if (!s) { basicKit(p); return; } p.w = s.w; p.cur = s.cur; p.rar = s.rar; p.att = s.att; p.mag = s.mag; p.res = s.res; p.gren = s.gren; p.smk = s.smk; p.segs = s.segs; p.blade = s.blade; p.reload = 0; setGun(p); syncAr(p); }
  function rvEnd(D, win) {
    rvDuel = null;
    [D.a, D.b].forEach(function (x) {
      x.rv = null;
      if (x === win) { if (isBotA(x)) dropIn(x); else { rvRestore(x); dropIn(x); toast(x.name + ': você venceu a Revanche! Abra o paraquedas', 3.5); } }
      else if (isBotA(x)) { if (!x.dead) x.dead = 0.001; x.dead = Math.max(x.dead, 26); x.m.root.visible = false; }
      else { if (x.state !== 'out') { x.state = 'out'; x.outT = G.t; } x.rvSave = null; toast(x.name + ' perdeu a Revanche e saiu da partida', 3); }
    });
    if (!win) toast('Revanche sem vencedor: os dois saíram', 3);
    else if (isBotA(win)) toast(rvNm(win) + ' venceu a Revanche e volta para o mapa', 2.5);
  }
  function rvTick(dt) {
    if (!rvOn() || G.st !== 'play' || G.role === 'client') return;
    var open = zone.phase < RV_CLOSE, D = rvDuel;
    if (D) {
      D.t += dt;
      var aA = rvAlive(D.a), bA = rvAlive(D.b);
      if (!aA || !bA || D.t > RV_TIME + 3) rvEnd(D, aA && !bA ? D.a : bA && !aA ? D.b : aA && bA ? (rvHp(D.a) > rvHp(D.b) + 0.02 ? D.a : rvHp(D.b) > rvHp(D.a) + 0.02 ? D.b : null) : null);
    }
    var wait = players.filter(function (p) { return p && p.state === 'rv'; });
    if (!open) {
      wait.forEach(function (p) { p.state = 'out'; p.outT = G.t; toast(p.name + ': a Arena da Revanche fechou (o gás já está no fim)', 3); });
      rvBotQ.length = 0;
    } else if (!rvDuel && wait.length) {
      wait.sort(function (a, c) { return a.rvT - c.rvT; });
      var p = wait[0], opp = wait.filter(function (o) { return o !== p && foe(p, o); })[0] || null;
      if (!opp) { rvBotQ = rvBotQ.filter(function (b) { return b.dead && !b.rvUsed; }); opp = rvBotQ.pop() || null; }
      if (!opp && G.t - p.rvT > 5) { var pool = bots.filter(function (b) { return b.dead && !b.rvUsed; }); opp = pool.length ? pool[Math.floor(rnd() * pool.length)] : null; }
      if (opp) rvStart(p, opp);
      else if (G.t - p.rvT > 25) { p.state = 'out'; p.outT = G.t; toast(p.name + ': ninguém para enfrentar na Arena da Revanche', 3); }
    }
    // bots contra bots, sem aparecer: a cada 8 s dois eliminados duelam e o vencedor volta de paraquedas 15 s depois
    rvBotT -= dt;
    if (rvBotT <= 0) {
      rvBotT = 8; rvBotQ = rvBotQ.filter(function (b) { return b.dead && !b.rvUsed; });
      if (open && rvBotQ.length >= 2 + (wait.length ? 1 : 0)) { var a = rvBotQ.shift(), c = rvBotQ.shift(); a.rvUsed = c.rvUsed = true; rvBotDuels.push({ b: rnd() < 0.5 ? a : c, t: G.t + 15 }); }
    }
    for (var i = rvBotDuels.length - 1; i >= 0; i--) if (G.t >= rvBotDuels[i].t) { var bw = rvBotDuels[i].b; rvBotDuels.splice(i, 1); if (bw.dead && zone.phase < RV_CLOSE + 1) dropIn(bw); }
  }
  function rvBotDied(b) { // bot eliminado: a primeira morte vai para a fila da Arena
    if (b.rv || b.rvUsed || !rvOpen()) return;
    rvBotQ.push(b);
  }
  function resgStep(p) { // perto de um Posto de Resgate: paga para trazer um colega eliminado
    if (!rvOn() || p.rv || G.role === 'client' || p.src === 'net') return;
    var st = resgNear(p); if (!st) return;
    var kbP = p.src === 'key' || (p.src === 'dev' && !G.touch), key = kbP ? 'E' : p.src === 'dev' ? 'PEGAR' : 'Botão verde', t = resgTarget(p), cash = p.cash || 0;
    if (!t) { p.prompt = 'Posto de Resgate: traz de volta um colega eliminado por $' + RV_PRICE + ' (você tem $' + cash + ')'; return; }
    if (cash < RV_PRICE) { p.prompt = 'Posto de Resgate: trazer ' + t.name + ' custa $' + RV_PRICE + ' (você tem $' + cash + ')'; if (p.in.grab) { p.in.grab = false; toast('Falta $' + (RV_PRICE - cash) + ' para trazer ' + t.name, 2); } return; }
    p.prompt = key + ': trazer ' + t.name + ' de volta ($' + RV_PRICE + ')';
    if (p.in.grab) { p.in.grab = false; p.cash = cash - RV_PRICE; t.rvSave = null; basicKit(t); dropIn(t, st.x, st.z, 70); toast(p.name + ' trouxe ' + t.name + ' de volta! Abra o paraquedas', 3.5); A.heal(); stat(p, 'rev'); }
  }
  function addCash(p, v, why) { if (!p || isBotA(p) || !rvOn()) return; p.cash = (p.cash || 0) + v; p.cashPop = { v: v, t: 1.6 }; }
  function rvCamWait(p) { // esperando o duelo: vista de cima da arena
    p.x = RVA.x0 + RVA.s / 2; p.z = RVA.z0 - 0.6; p.y = RVA.y + 6.5; p.yaw = Math.PI; p.pitch = -0.5; p.eye = 1.6; p.vy = 0;
  }

  // regras de cada modo, rodando no anfitrião
  function arenaTick(dt) {
    G.roundT += dt;
    // mortes dos jogadores contam ponto para os bots
    players.forEach(function (p) {
      if (!p) return;
      if (p.state === 'out' && !p._dead) { p._dead = 1; if (G.kind === 'dm') { if (dmFFA()) { var k = p.lastHitBy; if (k && bots.indexOf(k) >= 0) k.kills = (k.kills || 0) + 1; } else G.score.R++; } }
      if (p.state !== 'out') p._dead = 0;
    });
    if (G.kind === 'dm') {
      if (!dmFFA()) G.score.A = players.reduce(function (s, p) { return s + (p ? p.kills : 0); }, 0);
      var top = null, tk = -1; players.concat(bots).forEach(function (a) { if (a && (a.kills || 0) > tk) { tk = a.kills || 0; top = a; } });
      if (dmFFA() ? tk >= DM_FFA : (G.score.A >= DM_TEAM || G.score.R >= DM_TEAM)) arenaFinish(dmFFA() ? top : null);
      else if (G.t > 480) arenaFinish(dmFFA() ? top : null);
      return;
    }
    if (G.kind === 'ctf') { ctfTick(dt); if (G.score.A >= CTF_WIN || G.score.R >= CTF_WIN || G.t > 600) arenaFinish(null); return; }
    if (G.kind === 'bomb') bombTick(dt);
  }
  function arenaFinish(top) {
    if (dmFFA()) { G.winner = top ? (top.name || 'Bot') : ''; endMatch(!!top && bots.indexOf(top) < 0); }
    else { G.winner = G.score.A > G.score.R ? 'Pelotão' : G.score.R > G.score.A ? 'Bots' : ''; endMatch(G.score.A > G.score.R); }
  }
  function ctfTick(dt) {
    var F = G.flags, me, d;
    ['A', 'R'].forEach(function (t) {
      var f = F[t], c = flagCarrier(f);
      if (f.c !== -999 && !aliveA(c)) { // quem levava caiu: a bandeira fica no chão
        if (c) { f.x = c.x; f.y = W.floorAt(c.x, c.z, c.y + 0.5); f.z = c.z; }
        f.c = -999; f.home = false; f.dropT = 25; toast('A bandeira ' + (t === 'A' ? 'azul' : 'vermelha') + ' caiu no chão!', 2);
      }
      if (f.c === -999 && !f.home) { f.dropT -= dt; if (f.dropT <= 0) { f.x = f.hx; f.y = f.hy; f.z = f.hz; f.home = true; toast('A bandeira ' + (t === 'A' ? 'azul' : 'vermelha') + ' voltou para a base.', 2); } }
    });
    var actors = players.filter(function (p) { return p && p.state === 'alive'; }).concat(bots.filter(function (b) { return !b.dead; }));
    actors.forEach(function (a) {
      var my = teamOf(a), en = my === 'A' ? 'R' : 'A', ef = F[en], of = F[my];
      if (ef.c === -999 && Math.hypot(a.x - ef.x, a.z - ef.z) < 1.7) { ef.c = idOf(a); ef.home = false; toast((a.name || 'Bot') + ' pegou a bandeira ' + (en === 'A' ? 'azul' : 'vermelha') + '!', 2.5); A.pickup(); }
      if (of.c === -999 && !of.home && Math.hypot(a.x - of.x, a.z - of.z) < 1.7) { of.x = of.hx; of.y = of.hy; of.z = of.hz; of.home = true; toast((a.name || 'Bot') + ' devolveu a bandeira.', 2); }
      if (ef.c === idOf(a) && of.home && Math.hypot(a.x - of.hx, a.z - of.hz) < 2.6) { // capturou
        G.score[my]++; ef.c = -999; ef.x = ef.hx; ef.y = ef.hy; ef.z = ef.hz; ef.home = true;
        toast((my === 'A' ? 'PONTO DO PELOTÃO! ' : 'Os bots capturaram! ') + G.score.A + ' x ' + G.score.R, 3); if (my === 'A') A.levelUp(); else A.kill();
      }
    });
  }
  function bombTick(dt) {
    var B = G.bomb; if (!B) return;
    if (G.pause > 0) { G.pause -= dt; if (G.pause <= 0) { if (G.score.A >= BOMB_WIN || G.score.R >= BOMB_WIN || G.round >= 5) arenaFinish(null); else bombRound(false); } return; }
    var atkA = G.atk, defA = atkA === 'A' ? 'R' : 'A';
    var all = players.filter(Boolean).map(function (p) { return p; }).concat(bots);
    function alive(team) { return all.filter(function (a) { return teamOf(a) === team && aliveA(a); }); }
    var atks = alive(atkA), defs = alive(defA);
    function win(team, why) { G.score[team]++; G.pause = 5; toast(why + '  ' + G.score.A + ' x ' + G.score.R, 4.5); if (team === 'A') A.levelUp(); else A.kill(); }
    if (!B.planted) {
      var c = whoBy(B.c);
      if (B.c !== -999 && !aliveA(c)) { if (c) { B.x = c.x; B.y = W.floorAt(c.x, c.z, c.y + 0.5); B.z = c.z; } B.c = -999; toast('A bomba caiu no chão!', 2); }
      if (B.c === -999) atks.forEach(function (a) { if (B.c === -999 && Math.hypot(a.x - B.x, a.z - B.z) < 1.6) { B.c = idOf(a); toast((a.name || 'Bot') + ' pegou a bomba.', 2); } });
      c = whoBy(B.c);
      if (c) {
        B.x = c.x; B.y = c.y; B.z = c.z;
        var si = -1; AR.sites.forEach(function (s, i) { if (Math.hypot(c.x - s.x, c.z - s.z) < 3) si = i; });
        var still = bots.indexOf(c) >= 0 ? true : Math.hypot(c.in ? c.in.mx : 0, c.in ? c.in.my : 0) < 0.2;
        if (si >= 0 && still) { B.prog += dt; if (B.prog >= 3) { B.planted = true; B.site = si; B.left = BOMB_TIME; B.y = W.floorAt(c.x, c.z, c.y + 0.5); B.c = -999; toast('BOMBA PLANTADA no ponto ' + (si ? 'B' : 'A') + '! ' + BOMB_TIME + ' segundos.', 3); A.pin(); } }
        else B.prog = Math.max(0, B.prog - dt * 2);
      }
      if (!atks.length) return win(defA, defA === 'A' ? 'O pelotão segurou os pontos!' : 'Os bots seguraram os pontos!');
      if (!defs.length) return win(atkA, atkA === 'A' ? 'O pelotão limpou a área!' : 'Os bots limparam a área!');
      if (G.roundT > ROUND_TIME) return win(defA, 'O tempo acabou: vitória de quem defende!');
    } else {
      B.left -= dt; B.beep = (B.beep || 0) - dt; if (B.beep <= 0) { B.beep = B.left < 10 ? 0.3 : 1; A.tick(B.left < 10); }
      var near = defs.filter(function (a) { return Math.hypot(a.x - B.x, a.z - B.z) < 1.9; });
      if (near.length) { B.dprog += dt; if (B.dprog >= 5) return win(defA, 'BOMBA DESARMADA!'); } else B.dprog = Math.max(0, B.dprog - dt);
      if (B.left <= 0) { explode({ x: B.x, y: B.y, z: B.z, live: true, owner: null }); return win(atkA, 'A bomba explodiu!'); }
      if (!defs.length) return win(atkA, atkA === 'A' ? 'O pelotão segurou a bomba!' : 'Os bots seguraram a bomba!');
    }
  }
  // para onde cada bot vai em cada modo (quando não está trocando tiro)
  function arenaGoal(b) {
    var i = bots.indexOf(b);
    if (G.kind === 'ctf' && G.flags) {
      var F = G.flags;
      if (F.A.c === idOf(b)) return { x: F.R.hx, z: F.R.hz };
      var rc = flagCarrier(F.R); if (rc) return { x: rc.x, z: rc.z }; // alguém leva a nossa bandeira: todos atrás
      if (!F.R.home && F.R.c === -999) return { x: F.R.x, z: F.R.z };
      if (i % 3 === 0) { var ac = flagCarrier(F.A); /* só 1 de cada 3 vai buscar a bandeira: os outros não ficam acampando na sua base */ return ac ? { x: ac.x + (rnd() - 0.5) * 6, z: ac.z + (rnd() - 0.5) * 6 } : { x: F.A.x, z: F.A.z }; }
      return { x: F.R.hx + (rnd() - 0.5) * 14, z: F.R.hz + (rnd() - 0.5) * 14 };
    }
    if (G.kind === 'bomb' && G.bomb) {
      var B = G.bomb, site = AR.sites[B.planted ? B.site : B.target];
      if (G.atk === 'R') {
        if (B.c === idOf(b)) return { x: site.x, z: site.z };
        if (!B.planted && B.c === -999) return { x: B.x, z: B.z };
        return { x: site.x + (rnd() - 0.5) * 10, z: site.z + (rnd() - 0.5) * 10 };
      }
      if (B.planted) return { x: B.x, z: B.z };
      var s2 = AR.sites[i % 2]; return { x: s2.x + (rnd() - 0.5) * 10, z: s2.z + (rnd() - 0.5) * 10 };
    }
    // mata-mata: vai atrás de onde estão os jogadores
    var ps = players.filter(function (p) { return p && p.state === 'alive'; });
    if (ps.length && rnd() < 0.7) { var q = ps[Math.floor(rnd() * ps.length)]; return { x: q.x + (rnd() - 0.5) * 16, z: q.z + (rnd() - 0.5) * 16 }; }
    return { x: AR.cx + (rnd() - 0.5) * 60, z: AR.cz + (rnd() - 0.5) * 50 };
  }
  // o que os outros aparelhos precisam saber do modo
  function arenaPack() {
    var sc = G.score || {}, o = { s: [sc.A || 0, sc.R || 0], r: G.round, at: G.atk, rt: Math.round(G.roundT || 0) }; // na sala o placar ainda não existe
    if (G.flags) o.f = ['A', 'R'].map(function (t) { var f = G.flags[t]; return [Math.round(f.x * 10), Math.round(f.y * 10), Math.round(f.z * 10), f.c, f.home ? 1 : 0]; });
    if (G.bomb) { var B = G.bomb; o.b = [Math.round(B.x * 10), Math.round(B.y * 10), Math.round(B.z * 10), B.c, B.planted ? 1 : 0, Math.round(B.left * 10), Math.round(B.prog * 10), Math.round(B.dprog * 10), B.site]; }
    o.k = bots.map(function (b) { return b.kills || 0; });
    return o;
  }
  function arenaUnpack(o) {
    arenaSetup(); arenaZone();
    if (Array.isArray(o.s)) G.score = { A: +o.s[0] || 0, R: +o.s[1] || 0 };
    G.round = +o.r || 1; G.atk = o.at === 'A' ? 'A' : 'R'; G.roundT = +o.rt || 0;
    if (Array.isArray(o.f)) { G.flags = G.flags || {}; ['A', 'R'].forEach(function (t, i) { var r = o.f[i]; if (!Array.isArray(r)) return; var b = AR.base[t]; G.flags[t] = { hx: b.x, hy: b.y, hz: b.z, x: r[0] / 10, y: r[1] / 10, z: r[2] / 10, c: +r[3], home: !!r[4] }; }); }
    if (Array.isArray(o.b)) { var r = o.b; G.bomb = { x: r[0] / 10, y: r[1] / 10, z: r[2] / 10, c: +r[3], planted: !!r[4], left: r[5] / 10, prog: r[6] / 10, dprog: r[7] / 10, site: +r[8] }; }
    if (Array.isArray(o.k)) o.k.forEach(function (k, i) { if (bots[i]) bots[i].kills = +k || 0; });
  }
  function arenaText() {
    if (G.kind === 'dm') {
      if (dmFFA()) { var tops = players.filter(Boolean).concat(bots).sort(function (a, b) { return (b.kills || 0) - (a.kills || 0); }).slice(0, 2); return 'Mata-mata · ' + tops.map(function (a) { return (a.name || 'Bot') + ' ' + (a.kills || 0); }).join('  ') + ' · ' + DM_FFA + ' vence · ' + fmtTime(Math.max(0, 480 - G.t)); }
      return 'Mata-mata · Pelotão ' + G.score.A + ' x ' + G.score.R + ' Bots · ' + DM_TEAM + ' vence · ' + fmtTime(Math.max(0, 480 - G.t));
    }
    if (G.kind === 'ctf') return 'Bandeira · Pelotão ' + G.score.A + ' x ' + G.score.R + ' Bots · ' + CTF_WIN + ' capturas vencem';
    if (G.kind === 'bomb' && G.bomb) { var B = G.bomb; return 'Bomba · Rodada ' + G.round + ' · Pelotão ' + G.score.A + ' x ' + G.score.R + ' Bots · ' + (B.planted ? 'PLANTADA ' + Math.ceil(B.left) + ' s' : (G.atk === 'A' ? 'vocês atacam ' : 'vocês defendem ') + fmtTime(Math.max(0, ROUND_TIME - G.roundT))); }
    return '';
  }
  // barra de progresso de plantar/desarmar e dicas do modo para quem joga aqui
  function arenaHud(p, cx, cy, u) {
    if (!isArena() || p.state !== 'alive') return;
    if (G.kind === 'bomb' && G.bomb) {
      var B = G.bomb, pr = B.planted ? B.dprog / 5 : B.prog / 3;
      if (pr > 0.02) { var w = 180 * u; hx.fillStyle = 'rgba(10,12,8,.7)'; hx.fillRect(cx - w / 2, cy + 60 * u, w, 14 * u); hx.fillStyle = B.planted ? '#6ad25a' : '#ffb02a'; hx.fillRect(cx - w / 2, cy + 60 * u, w * Math.min(1, pr), 14 * u); txt(B.planted ? 'Desarmando…' : 'Plantando…', cx, cy + 86 * u, 13 * u, '#fff', 'center', true); }
      if (B.c === p.slot && !B.planted) txt('Você leva a bomba: vá ao ponto A ou B e fique parado', cx, cy + 104 * u, 12 * u, '#ffcf4a', 'center', true);
    }
    if (G.kind === 'ctf' && G.flags && G.flags.R.c === p.slot) txt('Você leva a bandeira! Volte para a base azul', cx, cy + 104 * u, 13 * u, '#5fb2ff', 'center', true);
  }
  var liveClips = [], liveT = 25;
  function endMatch(win) {
    if (G.st !== 'play') return;
    liveClips = []; // as falas captadas são apagadas no fim da partida
    G.st = 'end'; G.win = win; G.endT = 0;
    showEnd();
    if (win) A.levelUp(); else A.kill();
    awardEnd(win);
  }
  function showEnd() {
    $('endt').textContent = G.win ? 'Vitória do pelotão!' : 'O pelotão caiu';
    $('endt').className = G.win ? 'win' : 'lose';
    $('ends').textContent = G.win ? 'Vocês derrubaram todos os bots em ' + fmtTime(G.t) + '.' : 'Sobraram ' + bots.filter(function (b) { return !b.dead; }).length + ' bots. Tentem de novo!';
    $('endkh').textContent = versus() ? 'Abates' : 'Bots abatidos';
    if (versus()) {
      $('endt').textContent = G.winner ? 'Vitória de ' + G.winner + '!' : 'Ninguém sobrou de pé';
      $('endt').className = G.winner ? 'win' : 'lose';
      $('ends').textContent = 'Todos contra todos · ' + fmtTime(G.t);
    }
    if (isArena()) {
      $('endkh').textContent = 'Abates';
      if (dmFFA()) { $('endt').textContent = G.winner ? 'Vitória de ' + G.winner + '!' : 'Empate'; $('endt').className = G.win ? 'win' : 'lose'; $('ends').textContent = 'Mata-mata, todos contra todos · ' + fmtTime(G.t); }
      else { $('endt').textContent = G.win ? 'Vitória do pelotão!' : G.score.A === G.score.R ? 'Empate' : 'Os bots venceram'; $('endt').className = G.win ? 'win' : 'lose'; $('ends').textContent = KINDS_M[G.kind] + ' · Pelotão ' + G.score.A + ' x ' + G.score.R + ' Bots · ' + fmtTime(G.t); }
    }
    var tb = $('endb'); tb.textContent = '';
    players.forEach(function (p) {
      if (!p) return;
      var tr = document.createElement('tr');
      [p.name, String(p.kills), p.state === 'alive' ? 'de pé' : p.state === 'down' ? 'abatido' : 'fora'].forEach(function (t, i) {
        var td = document.createElement('td'); td.textContent = t; if (i === 0) td.style.color = p.color; tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    $('endhint').textContent = G.role === 'client' ? 'Toque em Jogar de novo para começar outra partida.' : G.tv ? 'Aperte Jogar de novo no celular ou OK no controle remoto.' : 'Toque em Jogar de novo para voltar à sala.';
    $('endgo').hidden = false; $('endlobby').hidden = G.role === 'client'; endShown = -1;
    focusFirst();
    showScreen('end');
  }
  // nova partida direto, com os mesmos jogadores
  function playAgain() { if (G.st !== 'end') return; backToLobby(); startMatch(); }
  var END_WAIT = 10, endShown = -1;
  function endCountdown() {
    if (G.st !== 'end' || G.role !== 'host') return;
    var left = Math.ceil(END_WAIT - G.endT);
    if (left !== endShown) { endShown = left; $('endhint').textContent = left > 0 ? 'Nova partida em ' + left + '… Aperte Jogar de novo para começar já.' : 'Começando…'; }
    if (G.endT >= END_WAIT) playAgain();
  }
  function backToLobby() {
    G.st = 'lobby'; showScreen('lobby'); setWeather(false);
    clearItems(); spawnBots(10, false); drop.on = false; drop.g.visible = false;
    players.forEach(function (p) { if (p && p.model) p.model.root.visible = false; });
  }

  function updateZone(dt) {
    if (zone.done) return;
    var ph = PHASES[zone.phase];
    zone.t += dt;
    if (!zone.shrinking) {
      if (zone.t >= ph.wait) {
        zone.shrinking = true; zone.t = 0; zone.fromX = zone.cx; zone.fromZ = zone.cz; zone.fromR = zone.r; zone.dps = ph.dps;
        toast('O gás está avançando! Corra para a área segura', 3); A.alarm();
        if (zone.phase < 3) launchDrop();
      }
    } else {
      var t = Math.min(1, zone.t / ph.shrink);
      zone.cx = lerp(zone.fromX, zone.toX, t); zone.cz = lerp(zone.fromZ, zone.toZ, t); zone.r = lerp(zone.fromR, zone.toR, t);
      if (t >= 1) {
        zone.shrinking = false; zone.t = 0; zone.phase++;
        if (zone.phase >= PHASES.length) { zone.done = true; zone.phase = PHASES.length - 1; }
        else {
          var n = PHASES[zone.phase]; zone.toR = zone.r * n.f;
          var a = rnd() * 6.28, off = rnd() * (zone.r - zone.toR) * 0.85;
          zone.toX = clamp(zone.cx + Math.cos(a) * off, 20, W.SIZE - 20); zone.toZ = clamp(zone.cz + Math.sin(a) * off, 20, W.SIZE - 20);
          toast('Nova área segura no mapa. O gás avança em ' + Math.round(n.wait) + ' s', 4);
        }
      }
    }
  }
  function zoneText() {
    if (zone.done) return 'Área final: gás parado';
    var ph = PHASES[zone.phase];
    return zone.shrinking ? 'Gás avançando: ' + fmtTime(ph.shrink - zone.t) : 'Gás avança em ' + fmtTime(ph.wait - zone.t);
  }
  function launchDrop() {
    var a = rnd() * 6.28, rr = rnd() * zone.toR * 0.6;
    drop.x = clamp(zone.toX + Math.cos(a) * rr, 20, W.SIZE - 20); drop.z = clamp(zone.toZ + Math.sin(a) * rr, 20, W.SIZE - 20);
    drop.gy = W.floorAt(drop.x, drop.z, 90); drop.y = drop.gy + 55; drop.on = true; drop.open = false; drop.id = (drop.id || 0) + 1;
    toast('Suprimento aéreo caindo! Veja no mapa.', 4); A.ui();
  }

  // ======================================================================
  // Física dos jogadores (vale para quem está neste aparelho)
  // ======================================================================
  function updatePlayer(p, dt) {
    var I = p.in;
    if (p.src === 'key') keyInput(p, dt);
    if (p.src === 'dev') devInput(p, dt);
    p.cd -= dt; p.hurt -= dt; p.hitMark -= dt; p.flash -= dt;
    p.recoil = Math.max(0, p.recoil - dt * 8);
    if (p.pick) { if (G.st !== 'play' || !isArena() || p.state !== 'alive') p.pick = null; else { pickStep(p, dt); I.mx = I.my = 0; I.fire = I.tap = I.jump = I.swap = I.grab = I.gren = I.melee = false; I.wheel = 0; I.sprint = false; } }
    breathStep(p, dt); if (p.prot > 0) p.prot -= dt;
    var s = p.state;
    if (s === 'rv') { rvCamWait(p); p.model.root.visible = false; placeCam(p, 0); I.tap = I.grab = I.swap = false; return; }
    if (p.rv && p.rv.t < 3) { I.mx = I.my = 0; I.fire = I.tap = I.jump = I.gren = I.melee = false; } // contagem da Arena da Revanche
    if (s === 'out') {
      if (isArena() && p.respawnT > 0) { p.respawnT -= dt; if (p.respawnT <= 0 && G.st === 'play') { arenaSpawn(p, p.side || 'A'); return; } }
      var mate = players.filter(function (q) { return q && q !== p && isGroundState(q.state); })[0];
      if (mate) { p.x = mate.x; p.y = mate.y; p.z = mate.z; p.yaw = mate.yaw; p.pitch = mate.pitch; p.eye = mate.eye || 1.6; }
      p.model.root.visible = false; placeCam(p, 0); return;
    }
    if (s === 'plane') {
      var rp = routePos(route.t); p.x = rp.x; p.z = rp.z; p.y = rp.y - 2;
      if (I.jump || route.t >= route.dur - 0.5) { p.state = 'fall'; p.vy = 0; I.jump = false; A.jump(); if (rnd() < 0.6) say(p, 'v-pular', 20); }
      p.model.root.visible = false; placeCam(p, 0, true); I.tap = false; I.grab = false; I.swap = false;
      return;
    }
    // queda: o paraquedas não abre sozinho. Pulo/Espaço abre (a mais de 4 m do chão); sem abrir, a queda machuca
    if (s === 'alive' && !p.veh && !p.climb) { if (p.ground) p.fallTop = p.y; else p.fallTop = Math.max(p.fallTop || p.y, p.y); }
    if (s === 'alive' && !p.veh && !p.climb && !p.ground && p.vy < -3 && I.jump && p.y - W.floorAt(p.x, p.z, p.y) > 4) { I.jump = false; p.state = s = 'chute'; p.fallTop = null; A.chute(); }
    if (s === 'fall' || s === 'chute') {
      var gnd = W.floorAt(p.x, p.z, p.y), y0f = p.y;
      if (s === 'fall' && I.jump && p.y - gnd > 2) { p.state = 'chute'; I.jump = false; A.chute(); }
      p.chuteWarn = s === 'fall' && p.y - gnd < 45; // aviso piscando: abra o paraquedas
      var sp = p.state === 'chute' ? 7 : 13, vy = p.state === 'chute' ? -5 : -19;
      var fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
      p.x = clamp(p.x + (fx * I.my + rx * I.mx) * sp * dt, 4, W.SIZE - 4); p.z = clamp(p.z + (fz * I.my + rz * I.mx) * sp * dt, 4, W.SIZE - 4);
      p.y += vy * dt;
      gnd = W.floorAt(p.x, p.z, y0f); // chão/telhado medido de onde estava antes de descer: queda rápida não atravessa telhado
      if (p.y <= gnd + 0.05) { var freeFall = p.state === 'fall'; p.y = gnd; p.state = 'alive'; p.ground = true; p.vy = 0; p.chuteWarn = false; p.fallTop = p.y; burst(p.x, p.y + 0.2, p.z, 'dust', freeFall ? 16 : 6); A.land(); if (freeFall) { p.shake = 1; hurtMe(p, 250, null, 'fall'); if (isLocalP(p)) toast(p.name + ': caiu sem abrir o paraquedas', 2.5); } }
      p.oz = false;
      placeModel(p, 0); placeCam(p, 0); I.tap = false; I.grab = false; I.swap = false;
      return;
    }
    if (p.veh) { inVehicle(p, dt); return; }
    if (p.climb) { // subindo pelo cabo: rápido, sem atirar, e desce no terraço por dentro da mureta
      var cc = p.climb.c; p.x = cc.x; p.z = cc.z; p.vy = 0; p.y = Math.min(cc.y1, p.y + 7.5 * dt); p.prompt = 'Subindo pelo cabo…';
      if (p.y >= cc.y1 - 0.01) { p.x = cc.tx; p.z = cc.tz; p.y = cc.ty + 0.05; p.climb = null; toast(p.name + ' chegou ao telhado', 1.4); }
      if (p.model) p.model.root.position.set(p.x, p.y, p.z);
      placeCam(p, 1); return;
    }
    // no chão
    if (p.reload > 0) {
      p.reload -= dt;
      if (p.reload <= 0) { var w0 = weapon(p), Wd = WEAPONS[w0], need = magSize(p, w0) - p.mag[p.cur], take = Math.min(need, p.res[w0]); p.mag[p.cur] += take; p.res[w0] -= take; p.reload = 0; }
    }
    var down = s === 'down';
    if (!down && p.reload <= 0 && p.cd <= 0 && p.mag[p.cur] === 0 && p.res[weapon(p)] > 0) startReload(p); // recarga automática
    p.ads = !!I.ads && !down && p.reload <= 0;
    if (I.prone) { I.prone = false; if (!down && !p.veh && p.state === 'alive') { p.prone = !p.prone; if (p.prone) { p.crouch = false; p.slide = 0; A.step('gravel', 1.1); } } } // deitar (Z / botão no celular)
    if (p.prone && (I.jump || p.veh || down || p.state !== 'alive' || (I.sprint && I.my > 0.3))) { p.prone = false; if (I.jump) { I.jump = false; p.crouch = true; } }
    if (I.crouch && p.prone) { I.crouch = false; p.prone = false; p.crouch = true; }
    if (I.crouch) { I.crouch = false; if (p.sprint && p.ground && !down) { p.slide = 0.75; p.crouch = true; A.step('gravel', 1.2); } else p.crouch = !p.crouch; }
    if (I.jump) p.crouch = false;
    p.sprintBlk = Math.max(0, (p.sprintBlk || 0) - dt);
    // Q / E: inclinar para espiar da cobertura (o corpo sai meio metro para o lado; andar cancela)
    var qe = p.state === 'alive' && !p.veh && !down && I.lean ? (I.lean > 0 ? 1 : -1) : 0;
    if (qe && Math.hypot(I.mx, I.my) > 0.3) qe = 0;
    p.qe = qe; // o corpo desliza meio metro para o lado aos poucos (entra e sai suave, sem salto)
    var qo = p.qeOff || (p.qeOff = { x: 0, z: 0 }), qtx = qe ? Math.cos(p.yaw) * 0.5 * qe : 0, qtz = qe ? -Math.sin(p.yaw) * 0.5 * qe : 0, qk = Math.min(1, dt * 7);
    var qsx = (qtx - qo.x) * qk, qsz = (qtz - qo.z) * qk;
    if (Math.abs(qsx) + Math.abs(qsz) > 0.0004) { var qx0 = p.x, qz0 = p.z; W.move(p, qsx, qsz, 0.001, down ? 0.7 : 1.75); qo.x += p.x - qx0; qo.z += p.z - qz0; if (!qe && Math.abs(qo.x) + Math.abs(qo.z) < 0.01) { qo.x = 0; qo.z = 0; } }
    p.sprint = !!I.sprint && I.my > 0.3 && !p.ads && !down && !p.crouch && !p.prone && p.reload <= 0 && !I.fire && !(p.sprintBlk > 0);
    if (p.slide > 0) p.slide -= dt;
    var spd = down ? 0.9 : p.prone ? 1.3 * skill(p, 'speed') : p.slide > 0 ? 6 + p.slide * 8 : (p.wet ? 3 : p.sprint ? 7.6 : p.crouch ? 2.6 : 5) * skill(p, 'speed') * (p.ads ? 0.6 : 1);
    var fx2 = -Math.sin(p.yaw), fz2 = -Math.cos(p.yaw), rx2 = Math.cos(p.yaw), rz2 = -Math.sin(p.yaw);
    var mx = I.mx, my = I.my, ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; ml = 1; }
    if (my < 0) my *= 0.72; mx *= 0.88; // andar de costas e de lado é um pouco mais lento
    // pulo: aceita o toque um pouco antes de pousar e logo depois de sair da beirada
    p.coy = p.ground ? 0.12 : (p.coy || 0) - dt;
    if (I.jump) p.jbuf = 0.15; else p.jbuf = (p.jbuf || 0) - dt;
    if (p.jbuf > 0 && p.coy > 0 && !down) { p.vy = 7.4; p.ground = false; p.coy = 0; p.jbuf = 0; p.slide = 0; A.jump(); }
    I.jump = false;
    // aceleração e parada suaves (no ar o controle é menor)
    var wantX, wantZ;
    if (p.slide > 0) { var sv = 6 + p.slide * 8; wantX = fx2 * sv; wantZ = fz2 * sv; }
    else { wantX = (fx2 * my + rx2 * mx) * spd; wantZ = (fz2 * my + rz2 * mx) * spd; }
    var rate = !p.ground ? 2.5 : p.slide > 0 ? 6 : ml > 0.05 ? 13 : 16;
    var ka = 1 - Math.exp(-rate * dt);
    p.hvx = (p.hvx || 0) + (wantX - (p.hvx || 0)) * ka; p.hvz = (p.hvz || 0) + (wantZ - (p.hvz || 0)) * ka;
    var wasGround = p.ground, fallV = p.vy;
    var ox = p.x, oz = p.z;
    // andando de frente contra janela, muro ou caixa baixa: sobe e passa sozinho
    if (!p.vault && !down && p.ground && my > 0.45 && p.blockT > 0.28) tryVault(p, fx2, fz2); // continuar andando contra o obstáculo baixo: passa por cima
    if (p.vault) {
      var V = p.vault; V.t += dt; var vk = Math.min(1, V.t / V.dur), ve = vk * vk * (3 - 2 * vk);
      p.x = lerp(V.x0, V.x1, ve); p.z = lerp(V.z0, V.z1, ve);
      p.y = lerp(V.y0, V.y1, ve) + Math.max(0, V.top + 0.12 - Math.max(V.y0, V.y1)) * Math.sin(Math.PI * Math.min(1, vk * 1.15));
      p.vy = 0; p.hvx = fx2 * 2.5; p.hvz = fz2 * 2.5; p.crouchK = 0.6;
      if (vk >= 1) { p.vault = null; p.y = V.y1; p.ground = true; p.blockT = 0; A.land(); }
    } else {
      W.move(p, p.hvx * dt, p.hvz * dt, dt, down ? 0.7 : 1.75);
      if (vehicles.length) pushFromVehicles(p);
      p.blockT = p.blocked && p.ground ? (p.blockT || 0) + dt : 0;
    }
    if (p.blocked && !p.vault) { p.hvx = (p.x - ox) / Math.max(dt, 0.001); p.hvz = (p.z - oz) / Math.max(dt, 0.001); }
    // cobertura automática: encostou andando num muro, carro ou caixa e parou = se abaixa e fica abrigado
    var wl = Math.hypot(wantX, wantZ);
    if (p.blocked && p.ground && ml > 0.3 && !p.vault) { p.touchT = 0.6; p.touchDx = wantX / (wl || 1); p.touchDz = wantZ / (wl || 1); } else p.touchT = (p.touchT || 0) - dt;
    if (!p.cover && !down && !p.vault && p.ground && p.touchT > 0 && ml < 0.15) {
      var cxp = p.x + p.touchDx * 0.6, czp = p.z + p.touchDz * 0.6, ch = W.floorAt(cxp, czp, p.y + 2.2) - p.y, tall = !clearAt(cxp, p.y + 1.0, czp, 0.9);
      if (ch > 0.7 || tall) { p.cover = { x: p.x, z: p.z, dx: p.touchDx, dz: p.touchDz, low: !tall && ch < 1.5 }; p.covN = ((p.covN || 0) + 1) % 1000; p.touchT = 0; if (p.cover.low) p.crouch = true; p.seenCover = 1; A.step('gravel', 0.6); }
    }
    if (p.cover) {
      var away = ml > 0.3 && (wantX * p.cover.dx + wantZ * p.cover.dz) / (wl || 1) < 0.2;
      if (away || Math.hypot(p.x - p.cover.x, p.z - p.cover.z) > 0.9 || down || !p.ground) { if (p.cover.low) p.crouch = false; p.cover = null; }
      else if (p.cover.low) p.crouch = !p.ads; // mirando (dois toques) ele levanta e espia por cima; soltou a mira, abaixa de novo
    }
    if (p.ground && !wasGround && fallV < -4) { p.land = clamp(-fallV / 14, 0.15, 0.6); A.land();
      var fh = (p.fallTop || p.y) - p.y; if (fh > 4.5 && p.state === 'alive') { p.shake = Math.max(p.shake, 0.6); hurtMe(p, Math.round((fh - 4.5) * 10), null, 'fall'); } } // dano de queda: até 4,5 m nada; uns 14 m já matam
    if (p.ground) p.fallTop = p.y;
    p.land = Math.max(0, (p.land || 0) - dt * 2.2);
    var moved = Math.hypot(p.x - ox, p.z - oz);
    p.walk += moved; if (moved > 0.001) p.bob += moved * 2.4;
    p.stepAcc += moved;
    if (p.stepAcc > (down ? 1.2 : p.sprint ? 2.1 : 1.6) && p.ground && p.slide <= 0) { p.stepAcc = 0; A.step(surface(p), 0.8 / Math.sqrt(locals().length)); }
    p.step = Math.max(0, p.step - dt * 6);
    p.eye = lerp(p.eye, down ? 0.45 : p.prone ? 0.42 : p.slide > 0 ? 0.8 : p.crouch ? 1.05 : 1.6, Math.min(1, dt * 9));
    p.speedNow = moved / Math.max(dt, 0.001);
    p.oz = !p.rv && Math.hypot(p.x - zone.cx, p.z - zone.cz) > zone.r;
    if (G.st === 'play' && p.oz) {
      if (s === 'alive') { hurtMe(p, zone.dps * dt, null, true); }
      else if (down) p.downT -= dt * 2;
    }
    if (down) {
      p.downT -= dt;
      var helper = players.filter(function (o) { return o && o !== p && o.state === 'alive' && !foe(p, o) && Math.hypot(o.x - p.x, o.z - p.z) < 2.4; })[0];
      if (helper) { p.revive += dt * skill(helper, 'revive'); if (rnd() < dt * 10) burst(p.x, p.y + 0.5, p.z, 'heal', 1); } else p.revive = Math.max(0, p.revive - dt);
      if (p.revive >= 3.5) { stat(helper, 'rev'); gainXP(helper, 150); p.state = 'alive'; p.hp = 35; p.revive = 0; toast(p.name + ' voltou para a luta!', 2); A.heal(); say(p, 'v-levantou', 10); }
      else if (p.downT <= 0) { if (!rvOut(p)) toast(p.name + ' saiu da partida.', 2); }
    }
    // ajudar um colega abatido (mostra aviso)
    p.prompt = ''; p.card = null;
    if (p.state === 'alive') {
      players.forEach(function (o) { if (o && o !== p && o.state === 'down' && Math.hypot(o.x - p.x, o.z - p.z) < 2.4) p.prompt = 'Levantando ' + o.name + '…'; });
      if (I.swap) cycleSlot(p, 1);
      if (I.wheel) { cycleSlot(p, I.wheel > 0 ? 1 : -1); I.wheel = 0; }
      if (I.slot !== undefined && I.slot !== null) { selectSlot(p, I.slot); I.slot = null; }
      if (I.gswap) switchGrenade(p);
      if (I.drop) dropCurrent(p);
      if (I.ping) makePing(p);
      resgStep(p); aimItemScan(p, dt); hintsFor(p, dt);
      if (I.jump) p.used_pulo = 1; if (I.gren) p.used_granada = 1; if (I.swap || I.wheel || I.slot !== undefined && I.slot !== null) p.used_troca = 1; if (I.ads) p.used_mira = 1; if (p.cover || p.vault) p.used_abrigo = 1;
      if (p.aimItem && (I.tap || (I.fire && !p.aimHeld))) { equipAimed(p, p.aimItem); I.tap = false; p.aimHeld = true; p.aimItem = null; } // mirando num item: o toque de atirar pega
      if (!I.fire) p.aimHeld = false;
      var af = autoFireNow(p, dt);
      if (p.aimHeld) { I.fire = false; af = false; }
      if (p.blade) { if (I.fire || I.tap) meleeAttack(p); }
      else if ((I.fire && (WEAPONS[weapon(p)].auto || (p.holdBurst && !WEAPONS[weapon(p)].rocket))) || I.tap || af) fire(p); // celular: segurar FOGO = rajada
      if (I.gren) throwGrenade(p);
      if (I.melee) meleeAttack(p);
      interact(p);
    }
    I.tap = false; I.grab = false; I.swap = false; I.gren = false; I.melee = false; I.gswap = false; I.drop = false; I.ping = false; I.wheel = 0;
    if (p.dropAt && Math.hypot(p.x - p.dropAt.x, p.z - p.dropAt.z) < 3) p.noAuto = Math.max(p.noAuto || 0, 0.5); else p.dropAt = null;
    p.noAuto = Math.max(0, (p.noAuto || 0) - dt);
    p.mcd -= dt; if (p.swing > 0) p.swing -= dt;
    p.shake = Math.max(0, p.shake - dt * 1.5);
    placeModel(p, moved / Math.max(dt, 0.001)); placeCam(p, moved);
  }
  function inVehicle(p, dt) {
    var v = p.veh, I = p.in;
    if (v.dead) { p.veh = null; return; }
    if (I.grab) { I.grab = false; exitVehicle(p); placeModel(p, 0); placeCam(p, 0); return; }
    if (p.seat === 0) driveVehicle(v, I, dt, p);
    var sp = seatPos(v, p.seat); p.x = sp.x; p.y = sp.y - 0.55; p.z = sp.z;
    p.oz = Math.hypot(p.x - zone.cx, p.z - zone.cz) > zone.r;
    if (G.st === 'play' && p.oz) hurtMe(p, zone.dps * dt, null, true);
    var kbP = p.src === 'key' || (p.src === 'dev' && !G.touch);
    p.prompt = (kbP ? 'E' : 'Botão verde') + ': sair do veículo';
    if (v.t === 'heli' && p.seat === 0) p.prompt = kbP ? 'W acelera · A/D vira · Espaço sobe · C desce · E sai' : p.src === 'dev' ? 'Joystick pilota · SUBIR e DESCER nos botões · Toque: sair do helicóptero' : 'Analógico pilota · Pular sobe · Agachar desce · Botão verde: sair do helicóptero';
    if (p.seat !== 0 && p.state === 'alive') { if ((I.fire && WEAPONS[weapon(p)].auto) || I.tap) fire(p); if (I.gren) throwGrenade(p); }
    if (p.reload > 0) { p.reload -= dt; if (p.reload <= 0) { var w0 = weapon(p), need = magSize(p, w0) - p.mag[p.cur], take = Math.min(need, p.res[w0]); p.mag[p.cur] += take; p.res[w0] -= take; p.reload = 0; } }
    I.tap = false; I.swap = false; I.gren = false; I.melee = false; I.jump = false; I.crouch = false; I.prone = false;
    p.ads = false; p.sprint = false; p.crouch = false;
    p.cd -= 0; p.shake = Math.max(0, p.shake - dt * 1.5);
    p.model.root.visible = true; p.model.root.position.set(p.x, p.y, p.z); p.model.root.rotation.set(0, p.seat === 0 ? v.yaw : p.yaw, 0);
    animate(p.model, 0, 0, 4, 0); p.model.blob.visible = false; p.model.chute.visible = false;
    p.model.flash.visible = p.flash > 0;
    var c = p.cam;
    if (p.seat === 0 && p.view === 'fp' && v.t !== 'heli') { // dirigindo em 1ª pessoa: de dentro, vendo o capô
      var hx0 = -Math.sin(v.yaw), hz0 = -Math.cos(v.yaw), vfh = { carro: [0.95, 1.42], jipe: [0.6, 1.5], caminhao: [1.6, 2.6], trator: [0.2, 2.3], moto: [0.1, 1.55], quadri: [0.1, 1.5] }[v.t] || [0.8, 1.5]; c.position.set(v.x + hx0 * vfh[0], v.y + vfh[1], v.z + hz0 * vfh[0]); c.rotation.set(-0.1, v.yaw, 0); p.gun.visible = false; p.yaw = v.yaw; p.pitch = -0.06; p.model.root.visible = false;
    } else if (p.seat === 0) { // câmera de perseguição
      var fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), back = VT[v.t].l * 1.1 + 4;
      var tx = v.x - fx * back, tz = v.z - fz * back, ty = Math.max(v.y + (v.t === 'heli' ? 5 : 3.2), W.ground(tx, tz) + 1.5);
      c.position.set(lerp(c.position.x, tx, 0.25), lerp(c.position.y, ty, 0.25), lerp(c.position.z, tz, 0.25));
      c.lookAt(v.x + fx * 4, v.y + 1.2, v.z + fz * 4); p.gun.visible = false; p.yaw = v.yaw; p.pitch = -0.1;
    } else { c.position.set(p.x, p.y + 1.45, p.z); c.rotation.set(p.pitch, p.yaw, 0); }
    p.zoom = 1; p.runK = 0;
  }
  function placeModel(p, speed) {
    var m = p.model, s = p.state; if (s === 'out' && p.deathCam && G.t < p.deathCam.end) s = 'down'; // na câmera de morte o corpo aparece caído
    m.root.visible = s !== 'plane' && s !== 'out' && s !== 'rv';
    m.root.position.set(p.x, p.y - p.step, p.z); m.root.rotation.y = p.yaw;
    m.root.rotation.order = 'YXZ';
    var tr = angDiff(p.lastYawM === undefined ? p.yaw : p.lastYawM, p.yaw); p.lastYawM = p.yaw; p.turnK = lerp(p.turnK || 0, clamp(tr * 30, -1, 1), 0.12);
    var sk = clamp((speed || 0) / 7.6, 0, 1);
    var lie = s === 'down' || (s === 'alive' && (p.prone || p.pose === 5)); m.root.rotation.x = lie ? -Math.PI / 2 * 0.9 : -sk * sk * 0.12; m.root.rotation.z = s === 'alive' ? -p.turnK * 0.14 * sk - (p.in ? p.in.mx || 0 : 0) * 0.05 * sk : 0;
    if (lie) m.root.position.y += 0.25;
    animate(m, p.walk, speed, s === 'chute' ? 4 : p.pose !== undefined ? p.pose : p.slide > 0 ? 3 : p.crouch ? 1 : p.sprint ? 2 : 0, p.flinch || 0, s === 'alive' && p.ground === false, p.pitch);
    var tt = performance.now() / 1000;
    if (s === 'fall') { // queda livre de paraquedista: barriga para baixo, braços e pernas abertos, balançando com o vento
      m.root.position.y += 0.9;
      var sw = Math.sin(tt * 2.3) * 0.06, turn = clamp((p.in ? p.in.mx || 0 : 0), -1, 1), dive = clamp(p.in ? p.in.my || 0 : 0, -1, 1);
      m.root.rotation.x = -Math.PI / 2 + 0.18 - dive * 0.25; m.root.rotation.z = -turn * 0.35 + sw;
      m.legL.rotation.set(-0.25, 0, -0.45); m.legR.rotation.set(-0.25, 0, 0.45); m.shinL.rotation.x = m.shinR.rotation.x = -0.85 + Math.sin(tt * 3.1) * 0.08;
      m.torso.rotation.set(-0.12, 0, 0); m.head.rotation.set(0.75, 0, 0);
      m.arms.rotation.set(1.9 + Math.sin(tt * 2.7) * 0.1, 0, 0); m.arms.position.set(0, SHO + 0.05, 0);
    }
    if (s === 'chute') { // pendurado nas alças, mãos nos comandos
      m.arms.rotation.set(2.7, 0, 0); m.torso.rotation.set(0.05, 0, Math.sin(tt * 1.4) * 0.05);
      m.legL.rotation.set(0.35 + Math.sin(tt * 1.7) * 0.1, 0, -0.1); m.legR.rotation.set(0.25 - Math.sin(tt * 1.7) * 0.1, 0, 0.1); m.shinL.rotation.x = -0.35; m.shinR.rotation.x = -0.25;
      m.hips.position.y = HIP; m.legL.position.y = m.legR.position.y = HIP;
      m.root.rotation.z = Math.sin(tt * 1.1) * 0.06;
    }
    // paraquedas abre com animação: cresce e se enche em meio segundo
    if (s === 'chute') { m.chuteT = Math.min(1, (m.chuteT || 0) + 0.035); var e2 = 1 - Math.pow(1 - m.chuteT, 3); m.chute.scale.set(0.25 + 0.75 * e2, 0.2 + 0.8 * e2 + Math.sin(m.chuteT * 9) * 0.06 * (1 - m.chuteT), 0.25 + 0.75 * e2); }
    else m.chuteT = 0;
    m.flash.visible = p.flash > 0; m.chute.visible = s === 'chute';
    m.blob.visible = m.root.visible && s !== 'chute' && s !== 'fall';
    m.blob.position.set(p.x, W.floorAt(p.x, p.z, p.y + 0.1) + 0.05, p.z);
  }
  function placeCam(p, moved, inPlane) {
    if (!p.cam) return;
    var c = p.cam;
    if (window.__camOv && p === players[0]) { var co = window.__camOv; c.position.set(co.x, co.y, co.z); c.rotation.set(co.pitch, co.yaw, 0); p.gun.visible = false; return; } // só para fotos de teste
    var dc = p.deathCam; if (dc && G.t < dc.end && (p.state === 'down' || p.state === 'out')) { // câmera de morte: por cima do ombro de quem atirou, olhando para você
      var kk = dc.k, kdx = p.x - kk.x, kdz = p.z - kk.z, kdl = Math.hypot(kdx, kdz) || 1, kux = kdx / kdl, kuz = kdz / kdl;
      c.position.set(kk.x - kux * 2.6 - kuz * 1.2, (kk.y || 0) + 2.5, kk.z - kuz * 2.6 + kux * 1.2); c.lookAt(p.x, p.y + 0.8, p.z);
      p.gun.visible = false; p.zoom = 1; p.runK = 0; return;
    }
    if (inPlane) { // vista de fora do avião, girando em volta dele com mouse, toque ou controle
      var rp = routePos(route.t), pt = clamp(p.pitch, -1.1, 0.5), dd = 16;
      c.position.set(rp.x + Math.sin(p.yaw) * Math.cos(pt) * dd, rp.y + 2 - Math.sin(pt) * dd, rp.z + Math.cos(p.yaw) * Math.cos(pt) * dd);
      c.lookAt(rp.x, rp.y, rp.z); p.gun.visible = false; return;
    }
    if (p.state === 'fall' || p.state === 'chute') { // terceira pessoa: câmera atrás do soldado
      var pt2 = clamp(p.pitch, -1.2, 0.6), d2 = p.state === 'chute' ? 7.5 : 5.5, ty = p.y + (p.state === 'chute' ? 1.6 : 0.6);
      var cx = p.x + Math.sin(p.yaw) * Math.cos(pt2) * d2, cz = p.z + Math.cos(p.yaw) * Math.cos(pt2) * d2, cy = ty - Math.sin(pt2) * d2 + 1.2;
      cy = Math.max(cy, W.ground(cx, cz) + 0.8);
      c.position.set(cx, cy, cz); c.lookAt(p.x, ty, p.z);
      p.gun.visible = false; p.zoom = 1; p.runK = 0; return;
    }
    var sp01 = clamp((p.speedNow || 0) / 7.6, 0, 1); p.bobK = lerp(p.bobK || 0, p.state === 'alive' && p.ground !== false ? sp01 : 0, 0.12);
    var amp = (p.ads ? 0.012 : 0.03 + 0.03 * (p.runK || 0)) * p.bobK;
    var bobY = -Math.abs(Math.sin(p.bob)) * amp * 1.4 + amp * 0.7, bobX = Math.cos(p.bob) * amp * 0.6;
    var tt = performance.now() / 1000, sh = p.shake * 0.08;
    var shx = (Math.sin(tt * 37) + Math.sin(tt * 23.7)) * 0.5 * sh, shy = (Math.sin(tt * 41) + Math.sin(tt * 29.3)) * 0.5 * sh;
    var rgx = Math.cos(p.yaw), rgz = -Math.sin(p.yaw);
    c.position.set(p.x + rgx * (bobX + shx), p.y + (p.eye || 1.6) - p.step + bobY + shy - (p.land || 0) * 0.35, p.z + rgz * (bobX + shx));
    var lean = (p.in ? p.in.mx || 0 : 0) * (p.state === 'alive' ? 1 : 0);
    p.leanK = lerp(p.leanK || 0, lean, 0.1); p.qeK = lerp(p.qeK || 0, p.qe || 0, 0.18);
    c.rotation.set(p.pitch + (p.land || 0) * -0.06, p.yaw, -p.leanK * 0.018 - shx * 0.15 - p.qeK * 0.2);
    if (p.view === 'tp' && !p.veh && isGroundState(p.state) && !scopedNow(p)) { // 3ª pessoa: câmera atrás do ombro direito, sem atravessar parede
      var ex = c.position.x, ey = c.position.y + 0.6, ez = c.position.z, bk = p.ads ? 1.8 : 3.4, sd = p.ads ? 0.75 : 1.2, cp = Math.cos(p.pitch);
      var bx0 = Math.sin(p.yaw) * cp * bk + rgx * sd, by0 = -Math.sin(p.pitch) * bk, bz0 = Math.cos(p.yaw) * cp * bk + rgz * sd, bl = Math.hypot(bx0, by0, bz0);
      var hit = W.ray(ex, ey, ez, bx0 / bl, by0 / bl, bz0 / bl, bl + 0.3), kk = hit && hit.hit ? clamp((hit.t - 0.3) / bl, 0.12, 1) : 1;
      p.tpK = Math.min(kk, lerp(p.tpK === undefined ? kk : p.tpK, kk, 0.2)); c.position.set(ex + bx0 * p.tpK, ey + by0 * p.tpK, ez + bz0 * p.tpK);
    }
    var at = curAtt(p);
    p.zoom = (p.ads && !p.blade ? ZOOM[at.optic || 'none'] : 1) * (p.brHold ? 1.18 : 1); // com arma branca o botão direito defende (sem zoom)
    // a arma acompanha com atraso o giro da câmera e balança com o passo
    var dYaw = angDiff(p.lastYawC === undefined ? p.yaw : p.lastYawC, p.yaw), dPit = p.pitch - (p.lastPitC === undefined ? p.pitch : p.lastPitC); p.lastYawC = p.yaw; p.lastPitC = p.pitch;
    p.swX = lerp(p.swX || 0, clamp(-dYaw * 0.9, -0.05, 0.05), 0.18); p.swY = lerp(p.swY || 0, clamp(-dPit * 0.9, -0.04, 0.04), 0.18);
    var swk = p.ads ? 0.25 : 1, gbob = p.ads ? 0 : Math.abs(Math.sin(p.bob)) * amp * 0.9 * (1 + (p.runK || 0));
    p.gunBase.position.x = (p.ads ? -0.005 : 0.075) + p.swX * swk + Math.cos(p.bob) * amp * 0.5 * swk; p.gunBase.position.y = (p.ads ? 0.03 : -0.03) + p.swY * swk - gbob;
    p.gunBase.rotation.z = p.swX * 2.2 * swk - (p.leanK || 0) * 0.05 * swk;
    p.gunBase.visible = !(p.ads && at.optic === 'scope') && !(p.swing > 0) && !p.blade;
    if (p.meleeMesh) {
      p.meleeMesh.visible = p.swing > 0 || !!p.blade;
      var k = p.swing > 0 ? 1 - p.swing / 0.3 : 0;
      p.meleeMesh.rotation.set(-0.4 - Math.sin(k * Math.PI) * 1.5, 0.3, -0.3 - k * 1.2);
      p.shieldMesh.visible = p.shield > 0 && !!p.blade && isGroundState(p.state); // escudo só aparece com a espada e escudo na mão
      var gd = guarding(p); p.guardK = lerp(p.guardK || 0, gd ? 1 : 0, 0.25); // defendendo: escudo vem para a frente do corpo
      p.shieldMesh.position.set(-0.3 + p.guardK * 0.27, -0.25 + p.guardK * 0.1, -0.45 + p.guardK * 0.05); p.shieldMesh.rotation.set(0, 0.5 * (1 - p.guardK), 0);
    }
    p.gun.position.set(Math.sin(p.bob) * (p.ads ? 0.004 : 0.015), -Math.abs(Math.cos(p.bob)) * 0.015 - (p.reload > 0 ? 0.22 : 0) - (p.state === 'down' ? 0.5 : 0), p.recoil * 0.06);
    p.gun.rotation.x = p.recoil * 0.07 + (p.reload > 0 ? -0.5 : 0) + (p.sprint ? -0.35 : 0);
    p.gun.rotation.z = p.sprint ? 0.5 + Math.sin(p.bob) * 0.08 : Math.sin(p.bob) * 0.02;
    p.gun.rotation.y = p.sprint ? 0.35 : 0;
    p.runK = lerp(p.runK || 0, p.sprint ? 1 : 0, 0.15);
    p.muzzle.visible = p.flash > 0;
  }
  function hurtMe(p, dmg, from, zoneHurt) { // dano em quem joga NESTE aparelho
    if (p.state !== 'alive') return;
    if (!zoneHurt && p.segs && p.segs.length) { // o escudo de cima segura parte do tiro; quando acaba, quebra aquela parte
      var sg = p.segs[p.segs.length - 1], ab = Math.min(sg.hp, dmg * (0.6 + skill(p, 'armor'))); sg.hp -= ab; dmg -= ab;
      if (sg.hp <= 0.5) { p.segs.pop(); p.armorBreak = 0.8; p.armorAll = !p.segs.length; A.armor(); if (locals().length > 1) burst(p.x, p.y + 1.2, p.z, 'armor', 14); }
      syncAr(p);
    }
    if (!zoneHurt) { p.shake = Math.max(p.shake, 0.35); if (p.src === 'dev' && G.touch && touchCtl) touchCtl.vib(40); }
    p.hp -= dmg; p.hurt = Math.max(p.hurt, zoneHurt ? 0.15 : 0.4);
    p.hurtDir = from ? angDiff(p.yaw, Math.atan2(-(from.x - p.x), -(from.z - p.z))) : null; p.hurtW = from ? Math.atan2(-(from.x - p.x), -(from.z - p.z)) : null; // seta acompanha quando você gira
    if (!zoneHurt) { A.hurt(); if (from && G.t - (p.calmT || -99) > 10) say(p, 'v-inimigo', 15); p.calmT = G.t; }
    else if (zoneHurt !== 'fall') say(p, 'v-gas', 25);
    if (p.hp <= 0) {
      p.hp = 0; p.reload = 0;
      var others = players.filter(function (o) { return o && o !== p && isGroundState(o.state) && o.state === 'alive' || (o && o !== p && (o.state === 'plane' || o.state === 'fall' || o.state === 'chute')); });
      if (p.rv) { p.state = 'out'; p.outT = G.t; A.kill(); } // perdeu o duelo da Arena da Revanche
      else if (isArena()) { p.state = 'out'; p.respawnT = respawnMode() ? 4 : 0; toast(p.name + (respawnMode() ? ' caiu! Volta em 4 s.' : ' caiu! Volta na próxima rodada.'), 2); A.kill(); }
      else if (versus() && !(G.mode === 'sq' && others.some(function (o) { return o.team === p.team; }))) { if (!rvOut(p)) toast(p.name + ' foi eliminado!', 2.5); A.kill(); }
      else if (G.mode === 'sq') { p.state = 'down'; p.downT = 30; p.revive = 0; toast(p.name + ' foi abatido! O squad pode levantar.', 3); setTimeout(function () { say(p, 'v-ajuda', 4); }, 600); }
      else if (others.length) { p.state = 'down'; p.downT = 35; p.revive = 0; toast(p.name + ' foi abatido! Fiquem perto para levantar.', 3); setTimeout(function () { say(p, 'v-ajuda', 4); }, 600); }
      else rvOut(p);
      if (from && !zoneHurt && from.x !== undefined) { // câmera de morte: alguns segundos pela visão de quem te abateu; e ele vira o alvo da vingança
        var kw = from.weapon && WEAPONS[from.weapon] ? WEAPONS[from.weapon].name : from.w && WEAPONS[weapon(from)] ? WEAPONS[weapon(from)].name : '';
        p.deathCam = { k: from, end: G.t + 3.5, nm: from.name || 'Inimigo', wn: kw }; p.nemesis = from.name || null;
      }
    }
  }

  // pegar itens, abrir baús e o suprimento aéreo
  // mirar num item no chão (arma, colete, acessório, arma branca): mostra o alvo e o toque de atirar pega
  var EQUIP = function (k) { return k.indexOf('w_') === 0 || k.indexOf('vest') === 0 || k.indexOf('a_') === 0 || k.indexOf('m_') === 0; };
  function aimItemScan(p, dt) {
    p.aimScanT = (p.aimScanT || 0) - dt; if (p.aimScanT > 0) return; p.aimScanT = 0.08;
    p.aimItem = null; if (p.veh || p.state !== 'alive') return;
    var cp = Math.cos(p.pitch), ox = p.x, oy = p.y + (p.eye || 1.6), oz = p.z, fx = -Math.sin(p.yaw) * cp, fy = Math.sin(p.pitch), fz = -Math.cos(p.yaw) * cp, best = null, bs = 9;
    Object.keys(items).forEach(function (id) {
      var it = items[id]; if (!EQUIP(it.kind)) return;
      var tx = it.x - ox, ty = it.y + 0.15 - oy, tz = it.z - oz, d = Math.sqrt(tx * tx + ty * ty + tz * tz); if (d > 5.5 || d < 0.3) return;
      var dot = (tx * fx + ty * fy + tz * fz) / d; if (dot < 0.8) return;
      var off = Math.sqrt(Math.max(0, 1 - dot * dot)) * d; if (off > 0.5 + d * 0.04) return;
      var sc = off + d * 0.05; if (sc < bs && W.los(ox, oy, oz, it.x, it.y + 0.2, it.z)) { bs = sc; best = it; }
    });
    if (!best) return;
    // inimigo na linha da mira tem prioridade sobre o item
    var dItem = Math.hypot(best.x - ox, best.z - oz);
    for (var i = 0; i < bots.length; i++) { var b = bots[i]; if (b.dead) continue; var h = hitActor(b, ox, oy, oz, fx, fy, fz); if (h && h.t < dItem + 30) return; }
    p.aimItem = best;
  }
  function equipAimed(p, it) {
    var k = it.kind;
    if (k.indexOf('w_') === 0) {
      var wk = k.slice(2), have = p.w[0] === wk ? 0 : p.w[1] === wk ? 1 : -1;
      takeWeapon(p, it, have >= 0 ? have : p.w[0] === null ? 0 : p.w[1] === null ? 1 : p.cur);
    } else if (k.indexOf('vest') === 0) {
      if (addVest(p, +k.slice(4))) { pick(p, it); A.armor(); say(p, 'v-colete', 30); toast(p.name + ': escudo ' + p.segs.length + '/3', 1.4); } else toast('Escudo já está cheio e mais forte', 1.4);
    } else if (k.indexOf('a_') === 0) {
      var a = p.att[p.cur] || (p.att[p.cur] = {}), wk0 = weapon(p);
      if (k === 'a_laser') { a.laser = true; pick(p, it); A.pickup(); setGun(p); toast('Mira laser na ' + WEAPONS[wk0].name, 2); }
      else if (wk0 === 'precisao') toast('A Precisão já tem luneta', 1.4);
      else { a.optic = k.slice(2); pick(p, it); A.pickup(); setGun(p); toast(KNAME[k] + ' na ' + WEAPONS[wk0].name, 2); }
    } else if (k.indexOf('m_') === 0) {
      var om = p.melee; p.melee = k.slice(2); p.shield = MELEE[p.melee].shield || 0;
      if (p.meleeMesh) p.meleeMesh.geometry = fpMeleeGeo(p.melee);
      pick(p, it); if (om !== 'faca') spawnDropItem('m_' + om, p.x + 0.6, p.y, p.z + 0.3);
      toast(p.name + ' pegou ' + MELEE[p.melee].name, 2); A.swap();
    }
    p.seenAimPick = 1;
  }
  function interact(p) {
    var I = p.in, best = null, bd = 2.2;
    Object.keys(items).forEach(function (id) {
      var it = items[id], d = Math.hypot(it.x - p.x, it.z - p.z);
      if (d > 2.1 || Math.abs(it.y - p.y) > 1.8) return;
      var k = it.kind;
      if (k === 'band' && p.hp < 100) { p.hp = Math.min(100, p.hp + 20 * skill(p, 'heal')); pick(p, it); A.heal(); }
      else if (k === 'med' && p.hp < 100) { p.hp = Math.min(100, p.hp + 60 * skill(p, 'heal')); pick(p, it); A.heal(); }
      else if (k === 'cash' && rvOn()) { var cv = 100 + (it.id % 5) * 50; addCash(p, cv); pick(p, it); A.pickup(); }
      else if (k === 'ammo') { var w = p.w[p.cur] || p.w[1 - p.cur] || 'pistola'; p.res[w] += WEAPONS[w].rocket ? 1 : WEAPONS[w].mag * 2; pick(p, it); A.pickup(); }
      else if (k === 'gren' && p.gren < 3) { p.gren++; pick(p, it); A.pickup(); toast('+1 granada de explosão', 1); }
      else if (k === 'smoke' && (p.smk || 0) < 3) { p.smk = (p.smk || 0) + 1; pick(p, it); A.pickup(); toast('+1 granada de fumaça', 1); }
      else if (k.indexOf('a_') === 0) { if (d < bd) { bd = d; best = { t: 'item', it: it }; } }
      else if (k.indexOf('m_') === 0) { if (k.slice(2) !== p.melee && d < bd) { bd = d; best = { t: 'item', it: it }; } }
      else if (k.indexOf('vest') === 0) { if (d < bd) { bd = d; best = { t: 'item', it: it }; } }
      else if (k.indexOf('w_') === 0) {
        var wk = k.slice(2), rr = it.rar || 0, have = p.w[0] === wk ? 0 : p.w[1] === wk ? 1 : -1;
        if (have >= 0 && rr <= ((p.rar && p.rar[have]) || 0)) { p.res[wk] += WEAPONS[wk].mag; pick(p, it); A.pickup(); toast('+ munição de ' + WEAPONS[wk].name, 1.2); }
        else if (d < bd) { bd = d; best = { t: 'item', it: it, slot: have >= 0 ? have : p.cur }; }
      }
    });
    chests.forEach(function (c) { if (!c.open && Math.hypot(c.x - p.x, c.z - p.z) < 2.4) best = { t: 'chest', c: c }; });
    if (!best && !p.climb) (W.cables || []).forEach(function (c) { if (Math.hypot(c.x - p.x, c.z - p.z) < 1.4 && p.y > c.y0 - 1 && p.y < c.y0 + 2) best = { t: 'cable', c: c }; });
    if (drop.on && !drop.open && drop.y <= drop.gy + 0.1 && Math.hypot(drop.x - p.x, drop.z - p.z) < 2) best = { t: 'drop' };
    if (!best) { var nv = nearVehicle(p); if (nv) best = { t: 'veh', v: nv }; }
    if (!best) return;
    var lbl = p.src === 'key' ? 'Aperte E' : p.src === 'dev' && !G.touch ? 'Aperte E' : 'Botão verde';
    if (best.t === 'item' && best.it.kind.indexOf('w_') === 0) { p.card = best.it; p.cardSlot = best.slot; p.prompt = lbl + ': trocar por ' + KNAME[best.it.kind]; }
    else if (best.t === 'item') p.prompt = lbl + ': pegar ' + KNAME[best.it.kind];
    else if (best.t === 'chest') p.prompt = lbl + ': abrir o baú';
    else if (best.t === 'cable') p.prompt = lbl + ': subir pelo cabo até o telhado';
    else if (best.t === 'veh') p.prompt = lbl + ': ' + (best.v.t === 'heli' ? (best.v.seats[0] === -1 ? 'pilotar o ' : 'embarcar no ') : best.v.seats[0] === -1 ? 'dirigir ' : 'carona no ') + VT[best.v.t].name;
    else p.prompt = lbl + ': abrir o suprimento';
    if (!I.grab) return;
    if (best.t === 'item' && best.it.kind.indexOf('m_') === 0) {
      var om = p.melee; p.melee = best.it.kind.slice(2); p.shield = MELEE[p.melee].shield || 0;
      if (p.meleeMesh) p.meleeMesh.geometry = fpMeleeGeo(p.melee);
      pick(p, best.it); if (om !== 'faca') spawnDropItem('m_' + om, p.x + 0.6, p.y, p.z + 0.3);
      toast(p.name + ' pegou ' + MELEE[p.melee].name + (p.shield ? (G.touch && !G.tv ? ' (segure MIRA para defender com o escudo)' : ' (segure o botão direito para defender com o escudo)') : ''), 2.5); A.swap();
    } else if (best.t === 'item' && best.it.kind.indexOf('w_') !== 0) { // luneta, mira, colete pelo E: antes caía em pegar arma e travava o jogo
      I.grab = false; equipAimed(p, best.it);
    } else if (best.t === 'item') {
      var wk2 = best.it.kind.slice(2), have2 = p.w[0] === wk2 ? 0 : p.w[1] === wk2 ? 1 : -1; /* mesma arma: troca no lugar dela (não fica a mesma arma nas duas vagas) */
      takeWeapon(p, best.it, have2 >= 0 ? have2 : p.w[0] === null ? 0 : p.w[1] === null ? 1 : best.slot !== undefined ? best.slot : p.cur);
    } else if (best.t === 'veh') { enterVehicle(p, best.v); }
    else if (best.t === 'chest') { openChest(best.c, true); gainXP(p, 20); }
    else if (best.t === 'cable') { p.climb = { c: best.c }; p.x = best.c.x; p.z = best.c.z; p.vy = 0; A.swap(); }
    else { openDrop(true); gainXP(p, 40); }
  }
  function takeWeapon(p, it, slot) {
    var nw = it.kind.slice(2), old = p.w[slot];
    p.rar = p.rar || [0, 0];
    var oldMag = p.mag[slot] || 0;
    // arma que alguém soltou volta com as balas que tinha (sem pente cheio nem munição de brinde: soltar e pegar de novo não cria bala)
    p.w[slot] = nw; p.rar[slot] = it.rar || 0; p.cur = slot; p.blade = false; if (!it.used && old !== nw) p.res[nw] += WEAPONS[nw].start; p.att[slot] = buildAtt(p, nw); p.mag[slot] = it.used ? Math.min(magSize(p, nw), it.ammo | 0) : magSize(p, nw); p.reload = 0; setGun(p);
    pick(p, it); p.card = null;
    if (old) { var oIt = spawnDropItem('w_' + old, p.x + 0.6, p.y, p.z + 0.3); if (oIt) { oIt.used = true; oIt.ammo = oldMag; } }
    A.swap(); toast(p.name + ' pegou ' + WEAPONS[nw].name + (it.rar ? ' (' + RAR[it.rar].name + ')' : ''), 2);
  }
  function pick(p, it) {
    removeItem(it.id);
    if (it.id < 1000) taken[it.id] = 1; else dropped = dropped.filter(function (d) { return d[0] !== it.id; });
    if (G.role === 'client') net.tk.push(it.id);
    burst(p.x, p.y + 1, p.z, 'heal', 3);
  }
  function spawnDropItem(kind, x, y, z) {
    if (G.role === 'client') { net.dp.push([++net.dseq, KINDS.indexOf(kind), Math.round(x * 10), Math.round(y * 10), Math.round(z * 10)]); return; }
    var id = nextDropId++; dropped.push([id, KINDS.indexOf(kind), Math.round(x * 10), Math.round(y * 10), Math.round(z * 10)]);
    if (dropped.length > 45) { var old = dropped.shift(); removeItem(old[0]); }
    return addItem(id, kind, x, y, z);
  }
  function openChest(c, local) {
    if (c.open) return;
    c.open = true; c.openT = 0; opened[c.id] = 1; chestBurst(c.x, c.y, c.z); A.chestOpen(local ? 0 : Math.hypot(c.x - (locals()[0] || c).x, c.z - (locals()[0] || c).z)); if (local && rnd() < 0.5) A.say('v-bau', { gap: 30 });
    if (G.role === 'client') { if (local) net.op.push(c.id); return; }
    var r = P.mulberry(G.sd + c.id * 7);
    var cl = chestLoot(r); if (rvOn()) cl.push('cash');
    cl.forEach(function (k, i) { var a = i / cl.length * 6.28 + c.g.rotation.y; spawnDropItem(k, c.x + Math.cos(a) * 1.1, c.y, c.z + Math.sin(a) * 1.1); });
  }
  function openDrop(local) {
    if (drop.open) return;
    drop.open = true; if (local) A.chest();
    if (G.role === 'client') { if (local) net.od = drop.id; return; }
    var r = P.mulberry(G.sd + drop.id * 31);
    dropLoot(r).forEach(function (k, i) { var a = i / 7 * 6.28; spawnDropItem(k, drop.x + Math.cos(a) * 1.3, drop.gy, drop.z + Math.sin(a) * 1.3); });
  }

  // ======================================================================
  // Tiros
  // ======================================================================
  // tiro automático: a mira passou em cima de um inimigo visível e no alcance da arma
  function autoFireNow(p, dt) {
    var on = p.src === 'pad' ? p.autoFire !== false : p.src === 'dev' && G.touch ? P.store.get('pdb-autofire') !== '0' : false;
    if (!on || p.state !== 'alive' || p.veh || p.blade || p.sprint || G.st !== 'play') { p.afT = 0; return false; }
    p.afC = (p.afC || 0) - dt;
    if (p.afC <= 0) {
      p.afC = 0.08; p.afHit = false;
      var Wd = WEAPONS[weapon(p)], cp = Math.cos(p.pitch), ox = p.x, oy = p.y + (p.eye || 1.6), oz = p.z;
      var fx = -Math.sin(p.yaw) * cp, fy = Math.sin(p.pitch), fz = -Math.cos(p.yaw) * cp;
      var test = function (x, y, z) {
        var tx = x - ox, ty = y - oy, tz = z - oz, d = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (d > Wd.range * (curAtt(p).barrel ? 1.15 : 1) || d < 0.5) return false;
        var dot = (tx * fx + ty * fy + tz * fz) / d; if (dot < 0.9) return false;
        var off = Math.sqrt(Math.max(0, 1 - dot * dot)) * d; // distância da linha da mira até o alvo, em metros
        return off < (p.ads ? 0.42 : 0.55) && W.los(ox, oy, oz, x, y, z) && !smokeBlocks(ox, oy, oz, x, y, z);
      };
      // testa pernas, peito e cabeça: com a mira aberta a pessoa costuma mirar na cabeça
      var tb = function (a, cr) { var hy = cr ? 1.2 : 1.62; return test(a.x, a.y + 0.9, a.z) || test(a.x, a.y + hy * 0.8, a.z) || test(a.x, a.y + hy, a.z); };
      for (var i = 0; i < bots.length && !p.afHit; i++) { var b = bots[i]; if (!b.dead && !b.chute && tb(b, b.crouch)) p.afHit = true; }
      if (!p.afHit && versus()) players.forEach(function (o) { if (foe(p, o) && o.state === 'alive' && tb(o, o.crouch)) p.afHit = true; });
    }
    return !!p.afHit && p.cd <= 0 && p.reload <= 0;
  }
  function fire(p) {
    p.prot = 0;
    var wk = weapon(p), Wd = WEAPONS[wk];
    if (p.sprint) { p.sprint = false; p.sprintBlk = 0.6; } // atirar correndo: para de correr e atira
    if (p.reload > 0 || p.cd > 0) return;
    if (p.mag[p.cur] <= 0) { if (p.res[wk] <= 0) { A.dry(); say(p, 'v-semBala', 12); } startReload(p); return; }
    p.lastWith = wk; p.mag[p.cur]--; p.cd = Wd.rate; p.recoil = 1; p.flash = 0.05; p.fs++;
    var cp = Math.cos(p.pitch), ox = p.x, oy = p.y + p.eye, oz = p.z;
    var fx = -Math.sin(p.yaw) * cp, fy = Math.sin(p.pitch), fz = -Math.cos(p.yaw) * cp;
    if (Wd.rocket) { // foguete: sai da ponta do tubo; a guiada segue a mira de quem atirou
      var rx0 = ox + fx * 0.9 + Math.cos(p.yaw) * 0.18, ry0 = oy - 0.05, rz0 = oz + fz * 0.9 - Math.sin(p.yaw) * 0.18;
      spawnRocket(rx0, ry0, rz0, fx, fy, fz, p, Wd.rocket === 2, true); p.shake = Math.max(p.shake || 0, 0.35);
      var rrow = [q10(rx0), q10(ry0), q10(rz0), Math.round(fx * 100), Math.round(fy * 100), Math.round(fz * 100), Wd.rocket + 1];
      if (G.role === 'client') net.gt.push([++net.gseq].concat(rrow)); else hostGt.push(['h' + (++gtSeq)].concat(rrow));
      if (hostGt.length > 8) hostGt.shift();
      return;
    }
    // ajuda de mira
    var assist = (p.src === 'key' ? 0.14 : p.kbm ? 0.02 : G.touch || p.src === 'pad' ? 0.07 : 0.02) /* mouse mira sozinho: ajuda pequena, igual ao PC */ * skill(p, 'assist') * (p.ads ? 0.6 : 1), best = null, bestA = assist;
    bots.forEach(function (b) {
      if (b.dead || b.chute) return;
      // a ajuda puxa para a parte do corpo mais perto da mira: mirando na cabeça, continua na cabeça (tiro na cabeça vale o dobro)
      var hy = (b.prone ? 0.55 : b.crouch ? 1.25 : 1.67), ty0 = b.y + (b.prone ? 0.2 : 1.1) - oy, tyH = b.y + hy - oy, tx = b.x - ox, tz = b.z - oz;
      var d = Math.sqrt(tx * tx + ty0 * ty0 + tz * tz);
      if (d > Wd.range) return;
      var ah = Math.abs(angDiff(Math.atan2(-fx, -fz), Math.atan2(-tx, -tz)));
      var dH = Math.sqrt(tx * tx + tyH * tyH + tz * tz), avB = Math.abs(Math.asin(clamp(ty0 / d, -1, 1)) - p.pitch), avH = Math.abs(Math.asin(clamp(tyH / dH, -1, 1)) - p.pitch);
      var useH = p.src !== 'key' && avH < avB, ty = useH ? tyH : ty0, dd = useH ? dH : d;
      var av = p.src === 'key' ? 0 : (useH ? avH : avB);
      var a = ah + av * 0.7;
      if (a < bestA && W.los(ox, oy, oz, b.x, b.y + 1.1, b.z) && !smokeBlocks(ox, oy, oz, b.x, b.y + 1.1, b.z)) { bestA = a; best = { x: tx / dd, y: ty / dd, z: tz / dd, d: dd }; }
    });
    if (versus()) players.forEach(function (o) {
      if (!foe(p, o) || o.state !== 'alive') return;
      var tx = o.x - ox, ty = o.y + 1.1 - oy, tz = o.z - oz, d = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (d > Wd.range || d < 0.5) return;
      var a = Math.abs(angDiff(Math.atan2(-fx, -fz), Math.atan2(-tx, -tz))) + Math.abs(Math.asin(clamp(ty / d, -1, 1)) - p.pitch) * 0.7;
      if (a < bestA * 0.7 && W.los(ox, oy, oz, o.x, o.y + 1.1, o.z) && !smokeBlocks(ox, oy, oz, o.x, o.y + 1.1, o.z)) { bestA = a / 0.7; best = { x: tx / d, y: ty / d, z: tz / d, d: d }; }
    });
    if (best) { var mix = p.src === 'key' ? 1 : 0.6 * clamp(1 - (best.d - 15) / 45, 0.25, 1); /* de longe a ajuda de mira quase some */ fx = lerp(fx, best.x, mix); fy = lerp(fy, best.y, mix); fz = lerp(fz, best.z, mix); }
    var moving = Math.hypot(p.in.mx, p.in.my) > 0.2 ? 1.6 : 1, ma = wMastery(p, wk), at = curAtt(p), RNG = Wd.range * (at.barrel ? 1.15 : 1);
    var spreadK = moving * (p.prone ? 0.5 : p.crouch ? 0.7 : 1) * skill(p, 'spread') * (1 - 0.08 * ma) * (p.ads ? (Wd.pellets > 1 ? 0.7 : 0.35) : 1) * (at.laser && !p.ads ? 0.6 : 1) * (wk === 'precisao' && !p.ads ? 25 : 1);
    for (var k = 0; k < Wd.pellets; k++) {
      var s = Wd.spread * spreadK * curRar(p).spread * (at.barrel ? 0.85 : 1) * (at.grip && moving > 1 ? 0.85 : 1);
      var dx = fx + (rnd() - 0.5) * 2 * s, dy = fy + (rnd() - 0.5) * 2 * s, dz = fz + (rnd() - 0.5) * 2 * s;
      var l = Math.sqrt(dx * dx + dy * dy + dz * dz); dx /= l; dy /= l; dz /= l;
      var w, hitB, ht, head, limb, hitP;
      var trace = function () {
        w = W.ray(ox, oy, oz, dx, dy, dz, RNG); hitB = null; ht = w.t; head = false; limb = false; hitP = null;
        bots.forEach(function (b) {
          if (b.dead || !rvSame(b, p)) return;
          var h = hitActor(b, ox, oy, oz, dx, dy, dz);
          if (h && h.t < ht) { ht = h.t; hitB = b; head = h.head; limb = h.limb; }
        });
        if (versus()) players.forEach(function (o) {
          if (!foe(p, o) || o.state !== 'alive' || o.veh) return;
          var h = hitActor(o, ox, oy, oz, dx, dy, dz);
          if (h && h.t < ht) { ht = h.t; hitP = o; hitB = null; head = h.head; limb = h.limb; }
        });
      };
      trace();
      var vel = BULLET_V[wk]; // fuzil e precisão: a bala cai um pouco de longe (mire um pouco acima)
      if (vel && ht > 25) { var tf = ht / vel, drop = 0.5 * 9.8 * tf * tf; dy -= drop / ht; l = Math.sqrt(dx * dx + dy * dy + dz * dz); dx /= l; dy /= l; dz /= l; trace(); }
      var fall = dmgFall(wk, ht);
      var ex = ox + dx * ht, ey = oy + dy * ht, ez = oz + dz * ht;
      if (k === 0 || k % 3 === 0) tracer({ x: ox + dx * 0.9 + Math.cos(p.yaw) * 0.14, y: oy - 0.13, z: oz + dz * 0.9 - Math.sin(p.yaw) * 0.14 }, { x: ex, y: ey, z: ez });
      if (hitB) {
        var wasAlive = !hitB.dead;
        var dmg = Wd.dmg * curRar(p).dmg * (1 + 0.05 * ma) * (head ? 2.2 * skill(p, 'head') / 1.8 : limb ? 0.75 : 1) * (Wd.pellets > 1 ? clamp(1.4 - ht / Wd.range, 0.3, 1.2) : fall);
        if (k === 0) { if (head) { A.head(); p.hsN = ((p.hsN || 0) + 1) % 1000; } else A.hit(); }
        if (G.role === 'client') { net.hs.push([++net.hseq, hitB.i, Math.round(dmg)]); hitB.flinch = 0.16; }
        else damageBot(hitB, dmg, p, head);
        dmgNum(ex, ey + 0.3, ez, dmg, head, wasAlive && !!hitB.dead);
        burst(ex, ey, ez, 'hit', head ? 6 : 3); p.hitMark = head ? 0.25 : 0.15;
      } else if (hitP) {
        var dmgP = Wd.dmg * curRar(p).dmg * (1 + 0.05 * ma) * (head ? 2.2 : limb ? 0.75 : 1) * (Wd.pellets > 1 ? clamp(1.4 - ht / Wd.range, 0.3, 1.2) : fall);
        if (k === 0) { if (head) { A.head(); p.hsN = ((p.hsN || 0) + 1) % 1000; } else A.hit(); }
        hitPlayer(hitP, dmgP, p, head); dmgNum(ex, ey + 0.3, ez, dmgP, head, false);
        burst(ex, ey, ez, 'hit', head ? 6 : 3); p.hitMark = head ? 0.25 : 0.15;
      } else if (w.hit) burst(ex - dx * 0.05, ey - dy * 0.05, ez - dz * 0.05, 'dust', 4);
    }
    p.shotN = ((p.shotN || 0) + 1) % 1000; // o celular dessa pessoa vibra a cada tiro dela
    A.gun(wk, 0, 0, true); A.afterShot(wk); lifeAlarm(p.x, p.z); if (!(p.att[p.cur] && p.att[p.cur].muzzle === 'sil')) botsHear(p.x, p.z, p);
    p.pitch = clamp(p.pitch + Wd.kick * (p.src === 'key' ? 0.3 : 1) * skill(p, 'spread') * (p.ads ? 0.6 : 1) * (at.grip ? 0.7 : 1), -1.4, 1.4);
    if (p.mag[p.cur] <= 0) startReload(p);
  }

  // passar por cima: janela (peitoril de 1 m), muro baixo, caixa, sacos
  function clearAt(x, y, z, h) { var c = { x: x, y: y, z: z }; W.collide(c, h); return Math.hypot(c.x - x, c.z - z) < 0.04; }
  function tryVault(p, fx, fz) {
    var mx = p.x + fx * 0.55, mz = p.z + fz * 0.55, top = W.floorAt(mx, mz, p.y + 1.3), rise = top - p.y;
    if (rise < 0.45 || rise > 1.35) return false;
    if (!clearAt(mx, top + 0.02, mz, 1.1)) return false; // tem espaço para passar agachado (vão da janela)
    var ds = [1.15, 1.5, 1.9];
    for (var i = 0; i < ds.length; i++) {
      var tx = p.x + fx * ds[i], tz = p.z + fz * ds[i], ly = W.floorAt(tx, tz, top + 0.25);
      if (ly > top + 0.3 || top - ly > 3.5) continue;
      if (!clearAt(tx, ly, tz, 1.75) || !clearAt((mx + tx) / 2, Math.max(ly, top) + 0.02, (mz + tz) / 2, 1.1)) continue;
      p.vault = { t: 0, dur: 0.42 + rise * 0.12, x0: p.x, y0: p.y, z0: p.z, x1: tx, y1: ly, z1: tz, top: top };
      A.jump(); p.seenVault = 1; return true;
    }
    return false;
  }
  function hitActor(a, ox, oy, oz, dx, dy, dz) {
    if (a.prone || a.pose === 5) { // deitado: corpo baixo e comprido, cabeça na frente
      var fx = -Math.sin(a.yaw || 0), fz = -Math.cos(a.yaw || 0);
      var tb = W.rayBox(ox, oy, oz, dx, dy, dz, a.x - 0.6, a.y, a.z - 0.6, a.x + 0.6, a.y + 0.5, a.z + 0.6);
      var thb = W.rayBox(ox, oy, oz, dx, dy, dz, a.x + fx * 0.85 - 0.2, a.y + 0.1, a.z + fz * 0.85 - 0.2, a.x + fx * 0.85 + 0.2, a.y + 0.55, a.z + fz * 0.85 + 0.2);
      if (thb >= 0 && (tb < 0 || thb < tb)) return { t: thb, head: true };
      return tb < 0 ? null : { t: tb, head: false, limb: false };
    }
    var t = W.rayBox(ox, oy, oz, dx, dy, dz, a.x - 0.32, a.y, a.z - 0.32, a.x + 0.32, a.y + 1.45, a.z + 0.32);
    var th = W.rayBox(ox, oy, oz, dx, dy, dz, a.x - 0.22, a.y + 1.45, a.z - 0.22, a.x + 0.22, a.y + 1.9, a.z + 0.22);
    if (th >= 0 && (t < 0 || th < t)) return { t: th, head: true };
    if (t < 0) return null;
    var hy = oy + dy * t - a.y, low = a.crouch ? 0.45 : 0.75; // pernas: abaixo do quadril
    return { t: t, head: false, limb: hy < low };
  }
  function meleeAttack(p) {
    if (p.mcd > 0 || p.state !== 'alive') return;
    var M = MELEE[p.melee]; p.mcd = M.rate; p.swing = 0.3; p.reload = 0; p.ads = false; p.lastWith = 'm_' + p.melee;
    A.swing(p.melee);
    var hitAny = false;
    bots.forEach(function (b) {
      if (b.dead) return;
      var dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz);
      if (d > M.range || Math.abs(b.y - p.y) > 1.6) return;
      if (Math.abs(angDiff(p.yaw, Math.atan2(-dx, -dz))) > 0.75) return;
      var dmg = M.dmg * (1 + 0.08 * wMastery(p, 'm_' + p.melee));
      var wasAlive = !b.dead;
      if (G.role === 'client') net.hs.push([++net.hseq, b.i, Math.round(dmg)]); else damageBot(b, dmg, p, false, 'mel');
      if (M.knock && G.role !== 'client') W.move(b, dx / (d || 1) * 1.2, dz / (d || 1) * 1.2, 0.001, 1.75);
      dmgNum(b.x, b.y + 1.6, b.z, dmg, false, wasAlive && !!b.dead); burst(b.x, b.y + 1.1, b.z, 'hit', 6); hitAny = true;
    });
    if (versus()) players.forEach(function (o) {
      if (!foe(p, o) || o.state !== 'alive') return;
      var dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
      if (d > M.range || Math.abs(o.y - p.y) > 1.6 || Math.abs(angDiff(p.yaw, Math.atan2(-dx, -dz))) > 0.75) return;
      var dmg = M.dmg * (1 + 0.08 * wMastery(p, 'm_' + p.melee));
      hitPlayer(o, dmg, p); dmgNum(o.x, o.y + 1.6, o.z, dmg, false, false); burst(o.x, o.y + 1.1, o.z, 'hit', 6); hitAny = true;
    });
    if (hitAny) { p.hitMark = 0.15; A.meleeHit(p.melee); }
  }
  function startReload(p) {
    if (p.blade || !p.w[p.cur]) return;
    var wk = weapon(p), Wd = WEAPONS[wk];
    if (p.reload > 0 || p.mag[p.cur] >= magSize(p, wk) || p.res[wk] <= 0) return;
    p.reload = Wd.reload * skill(p, 'reload'); p.ads = false; A.reload(wk); if (rnd() < 0.55) say(p, 'v-recarregando', 8);
  }
  var dmgNums = [];
  function dmgNum(x, y, z, v, head, kill) { dmgNums.push({ x: x, y: y, z: z, v: Math.round(v), head: head, kill: kill, t: 0.9 }); if (dmgNums.length > 30) dmgNums.shift(); }
  function damageBot(b, dmg, by, head, how) {
    if (b.dead) return;
    b.hp -= dmg; b.react = Math.min(b.react, 0.2); b.flinch = 0.16; b.prone = false;
    if (b.ground && !b.dead && rnd() < [0.12, 0.22, 0.3, 0.38][G.diff]) { b.vy = 5.2; var dg = (rnd() < 0.5 ? 1 : -1) * 1.4; W.move(b, Math.cos(b.yaw) * dg, -Math.sin(b.yaw) * dg, 0.001, 1.75); b.coverT = 0; b.advWait = 0; } // levou tiro: pula de lado e procura abrigo
    if (rnd() < 0.3) A.say('b-dor', { dist: nearestLocal(b.x, b.z), gap: 4 });
    if (by && by.x !== undefined) { var kx = b.x - by.x, kz = b.z - by.z, kl = Math.hypot(kx, kz) || 1; W.move(b, kx / kl * 0.12, kz / kl * 0.12, 0.001, 1.75); }
    if (by && !b.target && by.x !== undefined) { b.target = by; b.state = 'fight'; b.lastSeen = { x: by.x, z: by.z }; }
    if (b.hp <= 0) {
      b.dead = 0.001; G.kills++;
      if (by) { by.kills = (by.kills || 0) + 1; by.killMark = 0.6; }
      if (by && players.indexOf(by) >= 0) addCash(by, RV_KILL); rvBotDied(b); // dinheiro por abate; a primeira morte do bot vai para a Arena da Revanche
      if (by && by.src !== 'net' && players.indexOf(by) >= 0) { setTimeout(function () { say(by, 'v-abati', 5); }, 350); A.kill(); killFx(by, b.name || 'Bot', head, how, Math.hypot(b.x - by.x, b.z - by.z)); }
      if (by && head && players.indexOf(by) >= 0) by.hsK = (by.hsK || 0) + 1;
      var r = rnd(), kind = r < 0.45 ? 'ammo' : r < 0.65 ? 'band' : r < 0.75 ? 'med' : r < 0.85 ? 'vest1' : 'w_' + b.weapon;
      spawnDropItem(kind, b.x, W.floorAt(b.x, b.z, b.y + 0.5), b.z);
      burst(b.x, b.y + 1, b.z, 'hit', 8);
    }
  }
  // quantos bots atacam o mesmo jogador ao mesmo tempo: 2 nos níveis Fácil e Normal, 3 no Difícil e no Muito difícil; os outros flanqueiam ou seguram posição
  function engCap() { return (isArena() ? [2, 2, 3, 3] : [2, 3, 3, 4])[G.diff] + (!isArena() && zone.phase >= 3 ? 1 : 0); }
  function engagedOn(p, except) { var n = 0; for (var i = 0; i < bots.length; i++) { var o = bots[i]; if (o !== except && !o.dead && o.state === 'fight' && o.target === p) n++; } return n; }
  function flankHold(b, p) { // vai para um ponto ao lado do jogador, a 18-28 m, e espera abrigado
    var side = (b.fside || (b.i % 2 ? 1 : -1)), ang = Math.atan2(b.x - p.x, b.z - p.z) + side * (0.9 + rnd() * 0.6), rr = 18 + rnd() * 10;
    var fx = clamp(p.x + Math.sin(ang) * rr, 6, W.SIZE - 6), fz = clamp(p.z + Math.cos(ang) * rr, 6, W.SIZE - 6);
    b.state = 'hunt'; b.lastSeen = { x: fx, z: fz }; b.flankHold = G.t; b.target = null; b.fside = side;
  }
  function protectedNow(p) { return p.prot > 0 && p.state === 'alive'; }
  function guarding(p) { return p.shield > 0 && !!p.blade && !!p.ads && !(p.swing > 0) && p.state === 'alive'; }
  function damagePlayer(p, dmg, from) { // chamado no anfitrião
    if (p.veh && !p.veh.dead) { damageVehicle(p.veh, dmg * 0.7); dmg *= 0.3; }
    if (protectedNow(p) && from) return; // acabou de renascer
    if (guarding(p) && from && p.src !== 'net') { // o escudo só segura com espada e escudo na mão, defendendo (botão direito), e de frente
      var face = Math.abs(angDiff(p.yaw, Math.atan2(-(from.x - p.x), -(from.z - p.z))));
      if (face < 1.45) { /* de frente (até uns 80° para cada lado): o escudo segura tudo, parado ou andando */ p.shield -= dmg; burst(p.x - Math.sin(p.yaw) * 0.6, p.y + 1.2, p.z - Math.cos(p.yaw) * 0.6, 'spark', 4); A.bounce(0); if (p.shield <= 0) { p.shield = 0; toast(p.name + ': o escudo quebrou!', 1.5); A.armor(); } return; }
    }
    if (p.src === 'net') { dmgOut[p.id] = (dmgOut[p.id] || 0) + dmg; return; }
    hurtMe(p, dmg, from);
  }

  // ======================================================================
  // Bots (só o anfitrião decide)
  // ======================================================================
  // muitos bots (mais de 50): os que estão longe de todo mundo pensam 1 vez a cada 3 quadros; os de perto, sempre
  var lodFrame = 0;
  function botsTick(dt) {
    lodFrame++;
    if (bots.length <= 50) { bots.forEach(function (b) { updateBot(b, dt); }); return; }
    var hs = players.filter(function (p) { return p && p.state !== 'out'; });
    bots.forEach(function (b, i) {
      if (b.dead || b.inPlane || b.chute || b.veh || b.state === 'fight' || b.state === 'hunt') { b.lodT = 0; updateBot(b, dt); return; }
      var near = 1e9; for (var k = 0; k < hs.length; k++) { var d = Math.abs(hs[k].x - b.x) + Math.abs(hs[k].z - b.z); if (d < near) near = d; }
      if (near < 110) { b.lodT = 0; updateBot(b, dt); return; }
      b.lodT = (b.lodT || 0) + dt;
      if ((i + lodFrame) % 3 === 0) { updateBot(b, Math.min(0.2, b.lodT)); b.lodT = 0; }
    });
  }
  function updateBot(b, dt) {
    if (b.rkT > 0) b.rkT -= dt;
    var playing = G.st === 'play';
    if (b.veh && (b.dead || !b.veh)) botLeave(b, true);
    if (b.dead) {
      b.dead += dt;
      deathPose(b);
      b.m.chute.visible = false; b.m.flash.visible = false; b.m.blob.visible = false;
      if (b.dead > 25) b.m.root.visible = false;
      if (playing && respawnMode() && b.dead > 5) arenaBot(b, b.side || 'R');
      return;
    }
    if (b.inPlane) { if (G.st === 'play' && (route.t >= (b.jumpF || 0) * route.dur || route.t >= route.dur - 0.4) && G.role !== 'client') botJump(b); else { b.m.root.visible = false; b.m.blob.visible = false; b.m.chute.visible = false; return; } }
    if (b.chute) {
      if (b.lx !== undefined) { var gx2 = b.lx - b.x, gz2 = b.lz - b.z, gd2 = Math.hypot(gx2, gz2); if (gd2 > 0.5) { var gs = Math.min(gd2, 12 * dt); b.x += gx2 / gd2 * gs; b.z += gz2 / gd2 * gs; b.yaw = Math.atan2(-gx2, -gz2); } }
      var by0 = b.y; b.y -= (b.y - W.floorAt(b.x, b.z, b.y) > 30 ? 9 : 5) * dt; var gnd = W.floorAt(b.x, b.z, by0);
      if (b.y <= gnd) { b.y = gnd; b.chute = false; b.lx = undefined;
        for (var cq = 0; cq < bots.length; cq++) { var o5 = bots[cq]; if (o5 === b || o5.dead || o5.inPlane || o5.chute) continue; var ddx = b.x - o5.x, ddz = b.z - o5.z, dd5 = Math.hypot(ddx, ddz); if (dd5 < 6) { var pu = (6 - dd5) + 1, ux = dd5 > 0.01 ? ddx / dd5 : Math.cos(b.i), uz = dd5 > 0.01 ? ddz / dd5 : Math.sin(b.i); W.move(b, ux * pu, uz * pu, 0.001, 1.75); b.y = W.floorAt(b.x, b.z, b.y + 1); } } // pousou colado em alguém: dá uns passos para o lado
        b.hx = b.wx = b.x; b.hz = b.wz = b.z; }
      b.m.root.visible = true;
      b.m.root.position.set(b.x, b.y, b.z); b.m.root.rotation.y = b.yaw; b.m.chute.visible = b.chute; b.m.blob.visible = false;
      return;
    }
    if (b.veh) { botRide(b, dt); return;
    }
    b.think -= dt; b.cd -= dt; b.react -= dt; b.flash -= dt;
    if (playing && !b.rv && Math.hypot(b.x - zone.cx, b.z - zone.cz) > zone.r) { b.hp -= zone.dps * dt; if (b.hp <= 0) damageBot(b, 1, null); }
    if (b.think <= 0 && playing) {
      b.think = 0.25 + rnd() * 0.1;
      if (botBoard(b)) return;
      // no começo os bots estão saqueando: só notam quem chega perto (dá tempo de pegar arma)
      var best = null, bd = (G.t < 45 ? [20, 30, 38, 44][G.diff] : G.t < 90 ? [34, 44, 52, 58][G.diff] : [48, 56, 64, 72][G.diff]) * (1 - tod.night * 0.3);
      if (b.state !== 'fight') { b.lookT = (b.lookT || 0) - 0.3; if (b.lookT <= 0) { b.lookT = 1.5 + rnd() * 2.5; b.look = (rnd() - 0.5) * [1.6, 2.6, 3.2, 3.8][G.diff]; } } else b.look = 0; // olha em volta como numa guerra
      players.forEach(function (p) {
        if (!p || p.state !== 'alive' || !rvSame(b, p)) return;
        var hT = p.veh && p.veh.t === 'heli', d = Math.hypot(p.x - b.x, p.z - b.z); if (d > (hT ? Math.max(bd, 75) : bd)) return; // o helicóptero se ouve de longe
        var face = Math.abs(angDiff(b.yaw + (b.look || 0), Math.atan2(-(p.x - b.x), -(p.z - b.z))));
        if (d > [10, 14, 18, 22][G.diff] && face > [1.6, 1.9, 2.2, 2.5][G.diff] && b.target !== p && !hT) return;
        if (p.sprint && !p.crouch && d < [10, 14, 17, 20][G.diff] && b.state !== 'fight') { b.state = 'hunt'; b.lastSeen = { x: p.x, z: p.z }; } // ouve passos correndo perto
        // no máximo alguns bots atacam o mesmo jogador ao mesmo tempo (os outros esperam a vez)
        if (b.target !== p && engagedOn(p, b) >= engCap() && d > 6) { if ((isArena() || d < 30) && (b.state !== 'hunt' || !b.flankHold)) flankHold(b, p); return; } /* no BR, quem está longe não vem cercar */ // já tem gente atirando nele: este vai flanquear ou segurar posição
        if (W.los(b.x, b.y + 1.6, b.z, p.x, p.y + 1.4, p.z) && !smokeBlocks(b.x, b.y + 1.6, b.z, p.x, p.y + 1.4, p.z)) { best = p; bd = d; }
      });
      if (!isArena()) { /* Battle Royale é todos contra todos: o bot também briga com bots de outros squads, e escolhe o inimigo mais perto (não só você) */
        var ob = null, od = best ? bd : Math.min(bd, 60), oFace = [1.6, 1.9, 2.2, 2.5][G.diff];
        for (var oi = 0; oi < bots.length; oi++) { var o = bots[oi]; if (o === b || o.dead || o.inPlane || o.chute || !rvSame(b, o) || (b.sq !== undefined && o.sq === b.sq && !b.rv)) continue;
          var odd = Math.hypot(o.x - b.x, o.z - b.z); if (odd >= od) continue;
          if (odd > 12 && b.target !== o && Math.abs(angDiff(b.yaw + (b.look || 0), Math.atan2(-(o.x - b.x), -(o.z - b.z)))) > oFace) continue;
          ob = o; od = odd; }
        if (ob && W.los(b.x, b.y + 1.6, b.z, ob.x, ob.y + 1.4, ob.z) && !smokeBlocks(b.x, b.y + 1.6, b.z, ob.x, ob.y + 1.4, ob.z)) { best = ob; bd = od; }
      }
      if (best) {
        if (b.target !== best || b.state !== 'fight') {
          b.react = Math.max(0.12, 0.4 + rnd() * 0.45 + DIFF[G.diff].react); // viu: atira logo
          // tática de esquadrão: o primeiro dá cobertura (fogo de supressão), o segundo flanqueia pelo lado, os outros avançam de abrigo em abrigo
          var eng2 = 0; for (var bj = 0; bj < bots.length; bj++) { var o2 = bots[bj]; if (o2 !== b && !o2.dead && o2.state === 'fight' && o2.target === best && (isArena() || o2.sq === b.sq)) eng2++; }
          b.role = eng2 === 0 ? 'cobre' : eng2 === 1 ? 'flanco' : 'avanca'; b.fside = rnd() < 0.5 ? 1 : -1; b.coverT = 0; // fside: lado do flanco (b.side é o time nos modos de arena)
        }
        b.target = best; b.state = 'fight'; b.seenT = 0; b.lastSeen = { x: best.x, z: best.z };
      }
      else if (b.state !== 'fight' && (isArena() || b.sq !== undefined)) { // o squad avisa: quem está em combate chama os colegas (até 70 m; nos modos de arena, o time até 45 m)
        for (var sk = 0; sk < bots.length; sk++) { var mt = bots[sk]; if (b.rv || mt.rv || mt === b || mt.dead || (!isArena() && mt.sq !== b.sq) || mt.state !== 'fight' || !mt.target || (mt.target.isBot ? mt.target.dead : mt.target.state !== 'alive')) continue; if (Math.hypot(mt.x - b.x, mt.z - b.z) > (isArena() ? 45 : 70)) continue;
          var eng3 = 0; for (var bk = 0; bk < bots.length; bk++) { var o3 = bots[bk]; if (o3 !== b && !o3.dead && (isArena() || o3.sq === b.sq) && o3.state === 'fight' && o3.target === mt.target) eng3++; }
          if (engagedOn(mt.target, b) >= engCap()) { flankHold(b, mt.target); b.called = G.t; break; } // o time chamou, mas já tem gente atirando: vai pelo lado, sem atirar ainda
          b.target = mt.target; b.state = 'fight'; b.seenT = 1.2; b.lastSeen = { x: mt.target.x, z: mt.target.z }; b.react = 0.5 + rnd() * 0.5; b.coverT = 0;
          b.role = eng3 === 0 ? 'cobre' : eng3 === 1 ? 'flanco' : 'avanca'; b.fside = mt.fside ? -mt.fside : (rnd() < 0.5 ? 1 : -1); b.called = G.t; break; }
      }
      else if (b.state === 'fight') { b.seenT += 0.3; if (b.seenT > 3.5) { b.state = b.lastSeen ? 'hunt' : 'wander'; b.target = null; } }
      if (b.target && (b.target.isBot ? b.target.dead : b.target.state !== 'alive')) { b.target = null; b.state = 'wander'; }
    }
    var mx = 0, mz = 0, spd = 3, D = DIFF[G.diff];
    var inZone = Math.hypot(b.x - zone.cx, b.z - zone.cz) < zone.r - 2;
    b.flinch = Math.max(0, b.flinch - dt); b.crouch = false;
    if (b.state === 'fight' && b.target && !(isArena() && carrying(b))) {
      var p = b.target, dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz) || 1;
      b.aimP = Math.atan2(p.y - b.y, d);
      b.yaw += angDiff(b.yaw, Math.atan2(-dx, -dz)) * Math.min(1, dt * 9);
      var range = b.weapon === 'escopeta' ? 7 : b.weapon === 'pistola' ? 12 : 18, hpK = b.hp / D.hp;
      b.coverT -= dt; b.grenCd = (b.grenCd || 0) - dt;
      var goTo = null, run = 6.2, shootOk = true;
      if (hpK < 0.35 && !b.healed) {
        // ferido: recua para um abrigo longe do alvo e se cura
        if (!b.retreat || b.coverT <= 0) { b.coverT = 3; b.retreat = findCover(b, p, 1) || { x: clamp(b.x - dx / d * 9, 6, W.SIZE - 6), z: clamp(b.z - dz / d * 9, 6, W.SIZE - 6) }; }
        goTo = b.retreat; shootOk = false;
        if (Math.hypot(goTo.x - b.x, goTo.z - b.z) < 0.8) { b.crouch = true; b.hp = Math.min(D.hp, b.hp + 9 * dt); if (b.hp / D.hp > 0.7) { b.healed = true; b.retreat = null; } }
      } else if (!isArena() && b.sq !== undefined && b.role !== 'flanco' && (b.guard = guardMate(b)) && d > 5) {
        var gm = b.guard, gx0 = gm.x + (p.x - gm.x) / (Math.hypot(p.x - gm.x, p.z - gm.z) || 1) * 2.5, gz0 = gm.z + (p.z - gm.z) / (Math.hypot(p.x - gm.x, p.z - gm.z) || 1) * 2.5;
        goTo = { x: gx0, z: gz0 }; run = 6.4; if (Math.hypot(gx0 - b.x, gz0 - b.z) < 1.2) { goTo = null; b.crouch = rnd() < 0.3; }
      } else if (b.role === 'flanco' && d > 6) {
        // dá a volta pelo lado do alvo, correndo
        if (!b.flank || b.coverT <= 0) { b.coverT = 2.5; var ang = Math.atan2(b.x - p.x, b.z - p.z) + (b.fside || 1) * 1.25, fr = Math.min(range, d * 0.8); b.flank = { x: clamp(p.x + Math.sin(ang) * fr, 6, W.SIZE - 6), z: clamp(p.z + Math.cos(ang) * fr, 6, W.SIZE - 6) }; }
        goTo = b.flank; run = 6.4;
        if (Math.hypot(b.flank.x - b.x, b.flank.z - b.z) < 2) { b.role = 'avanca'; b.flank = null; }
      } else {
        if (b.coverT <= 0) {
          b.coverT = (b.role === 'cobre' ? 4 : 2.2) + rnd() * 2.5;
          // quem avança procura abrigo mais perto do alvo; quem cobre fica a média distância
          b.cover = rnd() < D.cover + 0.15 ? findCover(b, p, 0, b.role === 'avanca' ? Math.max(5, d * 0.6) : 14) : null;
          if (!b.cover && rnd() < 0.5) b.strafe *= -1;
        }
        if (b.cover && Math.hypot(b.cover.x - b.x, b.cover.z - b.z) > 0.6) goTo = b.cover;
        else if (b.cover) {
          // no abrigo: agachado, levanta para espiar e atirar
          b.peekT = (b.peekT || 0) - dt; if (b.peekT <= 0) { b.peeking = !b.peeking; b.peekT = b.peeking ? 0.9 + rnd() * 0.9 : 1.1 + rnd() * 1.3; }
          b.crouch = !b.peeking; shootOk = b.peeking;
        }
      }
      if (goTo) { var gx = goTo.x - b.x, gz = goTo.z - b.z, gl = Math.hypot(gx, gz); if (gl > 0.6) { mx = gx / gl; mz = gz / gl; spd = run; } }
      else if (!b.cover) {
        if (d > range + 4) {
          if (b.role === 'cobre' && d < 36) { b.crouch = (G.t + b.i) % 3 < 1.6; spd = 0; } // quem dá cobertura fica a meia distância atirando, não avança
          else { // avança em lances: corre até um abrigo ou um ponto de lado, para, agacha, e só então corre de novo
            b.advT = (b.advT || 0) - dt;
            if (b.advWait > 0) { b.advWait -= dt; b.crouch = true; spd = 0; }
            else {
              if (!b.adv || b.advT <= 0) { b.advT = 2.2 + rnd() * 1.6; var cv0 = rnd() < 0.7 ? findCover(b, p, 0, Math.max(6, d * 0.65)) : null, side0 = (b.fside || (b.i % 2 ? 1 : -1)) * (4 + rnd() * 6); b.adv = cv0 || { x: clamp(b.x + dx / d * Math.min(12, d * 0.4) - dz / d * side0, 6, W.SIZE - 6), z: clamp(b.z + dz / d * Math.min(12, d * 0.4) + dx / d * side0, 6, W.SIZE - 6) }; }
              var ax = b.adv.x - b.x, az = b.adv.z - b.z, al0 = Math.hypot(ax, az);
              if (al0 < 1) { b.adv = null; b.advWait = 0.7 + rnd() * 1.1; } else { mx = ax / al0; mz = az / al0; spd = 6; b.sprinting = true; }
            }
          }
        }
        else if (d < range * 0.4) { mx = -dx / d; mz = -dz / d; spd = 3.4; }
        else { mx = -dz / d * b.strafe + dx / d * 0.25; mz = dx / d * b.strafe + dz / d * 0.25; spd = 3.6; if (rnd() < dt * 0.9) b.strafe *= -1; }
      }
      b.prone = b.weapon === 'precisao' && d > 26 && !goTo && spd < 0.5 && b.state === 'fight' && b.hp / D.hp > 0.35; if (b.prone) { b.crouch = false; spd = 0; mx = mz = 0; } // atirador de precisão deita para atirar de longe
      spd *= D.speed;
      if (!inZone && playing && !b.rv) { var zx = zone.cx - b.x, zz = zone.cz - b.z, zl = Math.hypot(zx, zz) || 1; mx = zx / zl; mz = zz / zl; spd = 3.4; }
      if (shootOk && b.react <= 0 && b.cd <= 0 && b.seenT < 0.3 && d < (b.weapon === 'escopeta' ? 14 : 50)) botShoot(b, p, d);
      else if (b.role === 'cobre' && shootOk && b.react <= 0 && b.cd <= 0 && b.seenT >= 0.3 && b.seenT < 2.5 && d < 40) botShoot(b, p, d, true); // fogo de supressão onde o alvo sumiu
      // alvo escondido: granada onde foi visto pela última vez
      if (b.seenT > 1 && b.seenT < 4 && b.lastSeen && b.grenCd <= 0 && G.mode !== 'ffa') {
        var lx = b.lastSeen.x - b.x, lz = b.lastSeen.z - b.z, ld = Math.hypot(lx, lz);
        b.grenCd = 10 + rnd() * 8;
        if (ld > 7 && ld < 26 && rnd() < [0.35, 0.6, 0.75, 0.9][G.diff]) {
          var T = 0.9 + ld / 30, ty = W.floorAt(b.lastSeen.x, b.lastSeen.z, b.y + 3);
          spawnGrenade(b.x, b.y + 1.5, b.z, lx / T, (ty - b.y - 1.5) / T + 9 * T, lz / T, b, G.role !== 'client', 0);
          A.say('b-granada', { dist: nearestLocal(b.x, b.z), gap: 6 }); b.crouch = false;
        }
      }
    } else {
      var tx, tz; b.prone = false;
      if (b.state === 'hunt' && b.lastSeen) { tx = b.lastSeen.x; tz = b.lastSeen.z; if (Math.hypot(tx - b.x, tz - b.z) < 1.5 || b.stuck > 2) { b.state = 'wander'; b.lastSeen = null; b.stuck = 0; if (b.flankHold && G.t - b.flankHold < 12) { b.holdT = 2 + rnd() * 2.5; b.crouch = true; } b.flankHold = 0; } } // preso contra parede: desiste da caça
      else {
        var early = playing && zone.phase === 0 && !zone.shrinking && !isArena(); // começo: cada bot saqueia perto de onde caiu
        if (isArena() && playing && b.holdT > 0) { b.holdT -= dt; b.wx = b.x; b.wz = b.z; }
        else if (isArena() && playing) { if (b.camp && b.campT > 0) b.campT -= dt; b.goalT = (b.goalT || 0) - dt; if (b.goalT <= 0 || Math.hypot(b.wx - b.x, b.wz - b.z) < 1.5 || b.stuck > 1.2) { var gg = arenaRoute(b, arenaGoal(b)); b.wx = clamp(gg.x, 6, W.SIZE - 6); b.wz = clamp(gg.z, 6, W.SIZE - 6); b.goalT = 1.5 + rnd(); b.stuck = 0; } }
        else if (Math.hypot(b.wx - b.x, b.wz - b.z) < 1.5 || (playing && !early && Math.hypot(b.wx - zone.toX, b.wz - zone.toZ) > zone.toR) || b.stuck > 1.2) {
          var a = rnd() * 6.28, rr = early ? 4 + rnd() * 14 : rnd() * Math.max(5, (playing ? zone.toR : 36) * 0.8);
          var cx = early ? b.hx : playing ? zone.toX : W.CX, cz = early ? b.hz : playing ? zone.toZ : W.CZ;
          b.wx = clamp(cx + Math.cos(a) * rr, 6, W.SIZE - 6); b.wz = clamp(cz + Math.sin(a) * rr, 6, W.SIZE - 6); b.stuck = 0;
        }
        tx = b.wx; tz = b.wz;
        if (!isArena() && playing && !early && b.sq !== undefined) {
          var lead = null; for (var li = 0; li < bots.length; li++) { var lo = bots[li]; if (!lo.dead && !lo.chute && lo.sq === b.sq) { lead = lo; break; } }
          if (lead && lead !== b && Math.hypot(lead.x - b.x, lead.z - b.z) > 14) { var ofa = (b.i % 4) * 1.57 + 0.6; tx = lead.x + Math.cos(ofa) * 9; tz = lead.z + Math.sin(ofa) * 9; } // formação aberta: cada um a uns 9 m do líder
        }
      }
      var ddx = tx - b.x, ddz = tz - b.z, dd = Math.hypot(ddx, ddz) || 1;
      mx = ddx / dd; mz = ddz / dd; spd = playing ? (isArena() ? (carrying(b) ? 5.6 : 4.6) : inZone ? 2.3 : 3.5) : 1.3;
      b.yaw += angDiff(b.yaw, Math.atan2(-mx, -mz)) * Math.min(1, dt * 5);
    }
    for (var i = 0; i < bots.length; i++) {
      var o = bots[i]; if (o === b || o.dead) continue;
      var sx = b.x - o.x, sz = b.z - o.z, sd = sx * sx + sz * sz;
      var sep = b.state === 'fight' ? 7 : b.state === 'hunt' ? 5.5 : 4.5; // metros: ninguém anda colado no outro (antes a conta usava o quadrado e dava menos de 1 m)
      if (sd < sep * sep && sd > 0.0001) { var sdl = Math.sqrt(sd), k = (b.state === 'fight' ? 1.4 : 1) * (1 - sdl / sep) / sdl; mx += sx * k * 2; mz += sz * k * 2; }
    }
    // desvio: preso numa parede, contorna por um ponto ao lado em vez de empurrar a parede para sempre
    if (b.detour) { b.detour.t -= dt; var dvx = b.detour.x - b.x, dvz = b.detour.z - b.z, dvl = Math.hypot(dvx, dvz); if (b.detour.t <= 0 || dvl < 1) b.detour = null; else { mx = dvx / dvl; mz = dvz / dvl; spd = Math.max(spd, 3.6); } }
    var ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    // aceleração e frenagem suaves (não muda de direção num quadro)
    var ka = 1 - Math.exp(-7 * dt); b.svx = (b.svx || 0) + (mx * spd - (b.svx || 0)) * ka; b.svz = (b.svz || 0) + (mz * spd - (b.svz || 0)) * ka;
    var blocked = W.move(b, b.svx * dt, b.svz * dt, dt, 1.75);
    if (vehicles.length && !b.chute) { pushFromVehicles(b); blocked = b.blocked; }
    if (playing && blocked && ml > 0.1 && !b.detour) { b.blockT = (b.blockT || 0) + dt; if (b.blockT > 0.5) { b.blockT = 0; b.detour = findDetour(b, mx, mz); } } else b.blockT = Math.max(0, (b.blockT || 0) - dt);
    b.sprint = Math.hypot(b.svx, b.svz) > 5;
    if (blocked && b.ground) b.vy = 6.5;
    var moved = Math.hypot(b.x - b.lastX, b.z - b.lastZ);
    b.stuck = moved < spd * dt * 0.3 && ml > 0.1 ? b.stuck + dt : Math.max(0, b.stuck - dt);
    b.lastX = b.x; b.lastZ = b.z; b.walk += moved;
    poseBot(b, moved / Math.max(dt, 0.001), dt);
  }
  function findDetour(b, mx, mz) {
    var a0 = Math.atan2(mx, mz), sg = b.dsign || (b.dsign = rnd() < 0.5 ? 1 : -1), ang = [1.2, -1.2, 1.9, -1.9, 2.6, -2.6];
    for (var r = 0; r < 2; r++) for (var i = 0; i < ang.length; i++) {
      var a = a0 + ang[i] * sg, d = r ? 4 : 7.5, x = clamp(b.x + Math.sin(a) * d, 6, W.SIZE - 6), z = clamp(b.z + Math.cos(a) * d, 6, W.SIZE - 6);
      var y = W.floorAt(x, z, b.y + 1.5); if (Math.abs(y - b.y) > 1.3 || y < W.WATER) continue;
      if (W.los(b.x, b.y + 1.0, b.z, x, y + 1.0, z)) { if (i > 1) b.dsign = -sg; return { x: x, z: z, t: 2.4 }; }
    }
    b.dsign = -sg; return null;
  }
  function findCover(b, p, away, want) { // ponto perto que esconde o corpo agachado, mas deixa atirar em pé
    var best = null, bs = -1; want = want || 14;
    for (var i = 0; i < 10; i++) {
      var a = i / 10 * 6.28 + rnd() * 0.5, r = 3 + rnd() * 6, x = clamp(b.x + Math.cos(a) * r, 5, W.SIZE - 5), z = clamp(b.z + Math.sin(a) * r, 5, W.SIZE - 5);
      var y = W.floorAt(x, z, b.y + 1);
      if (Math.abs(y - b.y) > 1.2 || y < W.WATER) continue;
      var hidden = !W.los(x, y + 0.8, z, p.x, p.y + 1.3, p.z), peek = W.los(x, y + 1.6, z, p.x, p.y + 1.3, p.z), dp = Math.hypot(x - p.x, z - p.z);
      var sc = (hidden ? 2 : 0) + (away ? (hidden ? 1 : 0) + dp * 0.05 : (peek ? 1 : 0) - Math.abs(dp - want) * 0.05);
      for (var j = 0; j < bots.length; j++) { var o = bots[j]; if (o !== b && !o.dead && o.cover && Math.hypot(o.cover.x - x, o.cover.z - z) < 3) sc -= 1.5; } // abrigos diferentes
      if (sc > bs) { bs = sc; best = { x: x, z: z }; }
    }
    return bs >= 2 ? best : null;
  }
  function poseBot(b, speed, dt) {
    var m = b.m;
    m.root.visible = true; m.root.rotation.x = b.prone ? -Math.PI / 2 * 0.9 : 0; if (b.prone) m.root.position.y += 0.25;
    animate(m, b.walk, speed, b.crouch ? 1 : 0, b.flinch || 0, !b.ground && b.vy > 0, b.aimP || 0);
    b.step = Math.max(0, (b.step || 0) - dt * 6);
    m.root.position.set(b.x, b.y - b.step, b.z); m.root.rotation.y = b.yaw; m.root.rotation.order = 'YXZ';
    var tr = angDiff(b.lastYawM === undefined ? b.yaw : b.lastYawM, b.yaw); b.lastYawM = b.yaw; b.turnK = lerp(b.turnK || 0, clamp(tr * 30, -1, 1), 0.12);
    var sk = clamp(speed / 7, 0, 1); m.root.rotation.x = -sk * sk * 0.12; m.root.rotation.z = -b.turnK * 0.14 * sk;
    m.flash.visible = b.flash > 0; m.chute.visible = !!b.chute;
    m.blob.visible = !b.chute; m.blob.position.set(b.x, W.floorAt(b.x, b.z, b.y + 0.1) + 0.05, b.z);
  }
  // ---- bots e helicóptero: um squad de bots longe da zona pega um helicóptero parado, voa até a zona, pousa e desce ----
  function botBoard(b) {
    if (isArena() || G.st !== 'play' || G.t < 40 || b.sq === undefined || b.state === 'fight' || b.veh || b.dead || b.chute) return false;
    if (Math.hypot(b.x - zone.cx, b.z - zone.cz) < Math.max(60, zone.r * 0.6)) return false;
    var hv = null;
    for (var i = 0; i < vehicles.length; i++) { var v = vehicles[i]; if (v.t !== 'heli' || v.dead || (v.botCd || 0) > G.t || v.seats.some(function (s) { return s !== -1; })) continue; if (v.y - W.floorAt(v.x, v.z, v.y + 1.2) > 0.6) continue; if (Math.hypot(v.x - b.x, v.z - b.z) < 24 && Math.abs(v.y - b.y) < 4) { hv = v; break; } }
    if (!hv) return false;
    var crew = [b]; bots.forEach(function (o) { if (crew.length < 4 && o !== b && !o.dead && !o.chute && !o.veh && o.sq === b.sq && o.state !== 'fight' && Math.hypot(o.x - b.x, o.z - b.z) < 26) crew.push(o); });
    crew.forEach(function (o, k) { hv.seats[k] = 100 + o.i; o.veh = hv; o.seat = k; o.target = null; o.state = 'wander'; });
    var a = rnd() * 6.28, rr = zone.r * 0.3 * rnd(); hv.goal = { x: clamp(zone.cx + Math.cos(a) * rr, 24, W.SIZE - 24), z: clamp(zone.cz + Math.sin(a) * rr, 24, W.SIZE - 24) };
    hv.arrived = false; hv.flyT = 0; hv.botCd = G.t + 120; hv.alt = 16;
    return true;
  }
  function botLeave(b, boom) {
    var v = b.veh; if (!v) return;
    var si = v.seats.indexOf(100 + b.i); if (si >= 0) v.seats[si] = -1;
    b.veh = null; b.seat = -1; b.leaveT = 0;
    var side = si % 2 ? 1 : -1, rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    b.x = clamp(v.x + rx * side * (VT[v.t].w / 2 + 1.0), 4, W.SIZE - 4); b.z = clamp(v.z + rz * side * (VT[v.t].w / 2 + 1.0), 4, W.SIZE - 4);
    var fl = W.floorAt(b.x, b.z, v.y + 2);
    if (!b.dead && v.y - fl > 4) { b.y = v.y + 0.5; b.chute = true; } else b.y = fl;
    b.hx = b.wx = b.x; b.hz = b.wz = b.z; b.vy = 0;
  }
  function botPilot(b, v, dt) {
    var I = { mx: 0, my: 0, jump: false, crouch: false }, g = v.goal || { x: v.x, z: v.z };
    v.flyT = (v.flyT || 0) + dt;
    if (v.hp < VT.heli.hp * 0.35 || v.flyT > 75) { v.arrived = true; }
    var dx = g.x - v.x, dz = g.z - v.z, d = Math.hypot(dx, dz);
    if (d < 26) v.arrived = true;
    if (!v.arrived) {
      var df = angDiff(v.yaw, Math.atan2(-dx, -dz));
      I.mx = clamp(-df * 1.8, -1, 1); I.my = Math.abs(df) < 0.7 ? clamp(d / 30, 0.3, 1) : 0.1;
      v.alt = Math.max(v.alt || 0, 16);
    } else { v.alt = 0; I.my = v.speed > 1 ? -0.6 : 0; }
    driveHeli(v, I, dt, null);
  }
  function botRide(b, dt) {
    var v = b.veh;
    if (v.dead || v.seats[b.seat] !== 100 + b.i) { botLeave(b, true); return; }
    if (b.seat === 0) botPilot(b, v, dt);
    var sp = seatPos(v, b.seat); b.x = sp.x; b.y = sp.y - 0.55; b.z = sp.z;
    b.cd -= dt; b.think -= dt; b.react -= dt; b.flash -= dt;
    if (b.seat !== 0 && G.st === 'play') { // quem vai atrás atira pela porta
      if (b.think <= 0) {
        b.think = 0.3; var best = null, bd = 70;
        players.forEach(function (p) { if (!p || p.state !== 'alive' || p.veh === v || p.rv) return; var d = Math.hypot(p.x - b.x, p.z - b.z); if (d < bd && W.los(b.x, b.y + 1.5, b.z, p.x, p.y + 1.4, p.z)) { best = p; bd = d; } });
        if (best && b.target !== best) b.react = 0.5 + rnd() * 0.6;
        b.target = best;
      }
      var t = b.target;
      if (t && t.state === 'alive') { b.yaw = Math.atan2(-(t.x - b.x), -(t.z - b.z)); if (b.cd <= 0 && b.react <= 0) botShoot(b, t, Math.hypot(t.x - b.x, t.z - b.z)); }
    }
    b.m.root.visible = true; b.m.root.position.set(b.x, b.y, b.z); b.m.root.rotation.set(0, b.seat === 0 ? v.yaw : b.yaw, 0);
    animate(b.m, 0, 0, 4, 0); b.m.blob.visible = false; b.m.chute.visible = false; b.m.flash.visible = b.flash > 0;
    var landed = v.y - W.floorAt(v.x, v.z, v.y + 1.2) < 0.4;
    if (landed && v.alt === 0 && v.arrived && Math.abs(v.speed) < 1) { b.leaveT = (b.leaveT || 0) + dt; if (b.leaveT > 1 + b.seat * 0.4) botLeave(b); } else b.leaveT = 0;
  }
  function botShoot(b, p, d, sup) {
    if (smokeBlocks(b.x, b.y + 1.5, b.z, p.x, p.y + 1.3, p.z)) { b.cd = 0.4; return; }
    markShot(b.x, b.z); if (!isArena() && b.burst % 6 === 0) botsHear(b.x, b.z, b); /* no BR os tiros dos bots também chamam atenção (todos contra todos) */
    var sg = b.weapon === 'escopeta';
    // bots sabem usar a bazuca: contra veículo, de vez em quando, um foguete (munição rara: um a cada 14 s, só alguns bots)
    var hT = p.veh && p.veh.t === 'heli';
    if (p.veh && b.i % 4 === 0 && !(b.rkT > 0) && !(hT && G.t - (p.veh.boardT || -99) < 8) && d > 8 && d < (hT ? 95 : 70) && b.veh !== p.veh) { b.rkT = hT ? 16 : 14; p.veh.rkWarn = G.t + 2.5; var tv = p.veh, ld3 = Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) / 30, ldx = p.x - Math.sin(tv.yaw) * tv.speed * ld3 - b.x, ldy = p.y + (hT ? 0.9 : 0.8) + (tv.vy || 0) * ld3 - (b.y + 1.5), ldz = p.z - Math.cos(tv.yaw) * tv.speed * ld3 - b.z; spawnRocket(b.x, b.y + 1.5, b.z, ldx, ldy, ldz, b, false, G.role !== 'client'); b.cd = 1.6; return; }
    b.burst++;
    b.cd = sg ? 1.3 + rnd() * 0.6 : b.weapon === 'pistola' ? 0.6 + rnd() * 0.5 : (b.burst % 3 ? 0.14 : 1.1 + rnd() * 0.9);
    b.flash = 0.06; b.f = (b.f + 1) % 100; b.t = p.isBot ? -1 : p.slot;
    var pm = p.isBot ? (p.state === 'fight' ? 0.18 : 0) : Math.hypot(p.in.mx, p.in.my) > 0.3 || (p.net && p.net.mv) ? 0.18 : 0;
    var warm = 0.8 + 0.2 * clamp(G.t / 90, 0, 1); // pontaria melhora com o tempo da partida
    var acc = Math.min(0.88, (sg ? clamp(0.85 - d * 0.06, 0.1, 0.85) : clamp(0.6 - d * 0.0085 - pm * 0.6, 0.12, 0.6)) * DIFF[G.diff].acc * warm * (p.prone ? 0.55 : p.crouch ? 0.8 : 1) * (p.sprint ? 0.75 : 1) * (p.veh ? 0.7 : 1));
    var hit = rnd() < acc * (sup ? 0.12 : 1);
    // a bala não atravessa parede, telhado nem rocha: confere a linha do cano até o corpo do alvo (peito e cabeça)
    var bey = b.y + (b.prone ? 0.5 : 1.5), tys = p.prone ? [0.3, 0.5] : p.crouch ? [0.8, 1.15] : [1.1, 1.6], open = false;
    for (var ti = 0; ti < tys.length && !open; ti++) open = W.los(b.x, bey, b.z, p.x, p.y + tys[ti], p.z);
    if (!open) { hit = false; var wdx = p.x - b.x, wdy = p.y + 1.1 - bey, wdz = p.z - b.z, wl = Math.hypot(wdx, wdy, wdz) || 1, wr = W.ray(b.x, bey, b.z, wdx / wl, wdy / wl, wdz / wl, wl), wt = Math.max(0.5, wr.t);
      var wp = { x: b.x + wdx / wl * wt, y: bey + wdy / wl * wt, z: b.z + wdz / wl * wt }; tracer({ x: b.x - Math.sin(b.yaw) * 0.9, y: bey - 0.3, z: b.z - Math.cos(b.yaw) * 0.9 }, wp, 0xff9a6a); if (wt > 1.2 && wt < 60) burst(wp.x, wp.y, wp.z, 'dust', 3); }
    else botTracer(b, p, hit);
    var bd = nearestLocal(b.x, b.z); A.gun(b.weapon, bd, localPan(b.x, b.z)); fightT = 6;
    if (bd < 40) { if (b.burst === 1 || b.lastT !== p) { b.lastT = p; A.say('b-viu', { dist: bd, gap: 5 }); } else if (rnd() < 0.05) A.say('b-ataque', { dist: bd, gap: 7 }); }
    if (hit && p.isBot) damageBot(p, (sg ? 28 : b.weapon === "pistola" ? 15 : b.weapon === "rajada" ? 12 : 16) * 0.6 * (1 + zone.phase * 0.05) * (sg ? 1 : dmgFall(b.weapon, d)), b); /* bot contra bot */
    else if (hit) damagePlayer(p, (sg ? 28 : b.weapon === 'pistola' ? 15 : b.weapon === 'rajada' ? 12 : 16) * (1 + zone.phase * 0.05) * DIFF[G.diff].dmg * (sg ? 1 : dmgFall(b.weapon, d)), b); // 31/12: cair mais rápido, sem exagero; de longe o tiro perde força
  }
  function botTracer(b, p, hit) {
    var from = { x: b.x - Math.sin(b.yaw) * 1.2, y: b.y + 1.1, z: b.z - Math.cos(b.yaw) * 1.2 };
    var to = hit ? { x: p.x + (rnd() - 0.5) * 0.3, y: p.y + 1.1, z: p.z + (rnd() - 0.5) * 0.3 } : { x: p.x + (rnd() - 0.5) * 3, y: p.y + rnd() * 2.2, z: p.z + (rnd() - 0.5) * 3 };
    tracer(from, to, 0xff9a6a);
  }
  // de que lado o som vem (só com uma pessoa jogando aqui; na tela dividida todos ouvem pela mesma caixa)
  function localPan(x, z) { var ls = locals(); if (ls.length !== 1) return 0; var p = ls[0], dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz) || 1; return Math.max(-0.85, Math.min(0.85, (dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / l)); }
  function nearestLocal(x, z) { var m = 999; locals().forEach(function (p) { m = Math.min(m, Math.hypot(p.x - x, p.z - z)); }); return m; }

  // ======================================================================
  // Entradas locais: teclado/controle remoto (TV), teclado e mouse (PC), toque (celular/tablet)
  // ======================================================================
  var key = {};
  var KEYS = { 38: 'up', 87: 'up', 40: 'down', 83: 'down', 37: 'left', 39: 'right', 65: 'sl', 68: 'sr', 13: 'fire', 32: 'jump', 415: 'fire', 81: 'leanL', 69: 'grab', 82: 'reload', 403: 'grab', 404: 'jump', 405: 'swap', 406: 'gren', 71: 'gren', 67: 'crouch', 16: 'sprint', 17: 'crouch', 86: 'view', 77: 'melee', 72: 'gswap', 88: 'drop', 84: 'ping', 90: 'prone' };
  function keyPlayer() { return players.filter(function (p) { return p && p.src === 'key'; })[0]; }
  function devPlayer() { return players.filter(function (p) { return p && p.src === 'dev'; })[0]; }
  document.addEventListener('keydown', function (e) {
    audio();
    var c = e.keyCode, k = KEYS[c];
    if (arsOpen()) {
      if (c === 9 || c === 27 || c === 461 || c === 10009 || (c === 8 && !(document.activeElement && document.activeElement.tagName === 'INPUT'))) { e.preventDefault(); var ab = document.getElementById('arsBack'); if (ab) ab.click(); return; }
      if ((c === 13 || c === 415) && document.activeElement && document.activeElement.tagName === 'BUTTON' && !e.repeat) { e.preventDefault(); document.activeElement.click(); }
      return;
    }
    if (c === 9 && !(document.activeElement && document.activeElement.tagName === 'INPUT')) { e.preventDefault(); key.fire = key.up = key.down = key.sl = key.sr = 0; try { if (document.exitPointerLock) document.exitPointerLock(); } catch (e2) { } openArsenal(); return; }
    if (c >= 37 && c <= 40 || c === 13) document.body.classList.add('kbd');
    if (c === 70 && !(document.activeElement && document.activeElement.tagName === 'INPUT')) { toggleFull(); return; }
    // tecla Voltar do controle remoto (ou Esc): volta uma tela; na partida abre o menu com Sair da partida
    if ((c === 27 || c === 461 || c === 10009 || (c === 8 && !(document.activeElement && document.activeElement.tagName === 'INPUT'))) && goBack()) { e.preventDefault(); return; }
    if (G.role === 'menu' || !$('menu').hidden || !$('joinDev').hidden) { menuKey(e); return; }
    if ((G.st === 'lobby' || G.st === 'end') && (!$('lobby').hidden || !$('end').hidden)) {
      var fe = document.activeElement, onBtn = fe && fe.tagName === 'BUTTON' && !fe.hidden && !fe.disabled && !!fe.closest('.screen:not([hidden])');
      if (c >= 37 && c <= 40) { menuKey(e); return; }
      if ((c === 13 || c === 415) && onBtn) { e.preventDefault(); if (!e.repeat) fe.click(); return; } // OK aperta o botão em foco (navegadores de TV nem sempre fazem isso sozinhos)
    }
    if (k) e.preventDefault();
    if (G.tv && (c === 13 || c === 415)) {
      if (G.st === 'lobby') {
        if (e.repeat) return;
        if (!keyPlayer()) { var slot = players.indexOf(null); if (slot >= 0) { players[slot] = newPlayer(slot, 'key', 'remoto00', 'Controle remoto'); players[slot].model.root.visible = false; toast('Controle remoto entrou. Aperte OK de novo para começar.', 3); } }
        else startMatch();
        return;
      }
      if (G.st === 'end') { if (G.endT > 1.5 && !e.repeat) playAgain(); return; }
    }
    var p = G.tv ? keyPlayer() : devPlayer();
    if (!p) return;
    if (k === 'fire' && !key.fire) p.in.tap = true;
    if (k === 'jump' && !e.repeat) p.in.jump = true;
    if (k === 'grab') { if (!G.tv && !p.prompt) key.leanR = 1; else p.in.grab = true; } // E inclina para a direita quando não há nada para pegar (igual ao Q para a esquerda)
    if (k === 'swap' && !e.repeat) p.in.swap = true;
    if (k === 'gren') p.in.gaim = true;
    if (k === 'crouch' && !e.repeat) p.in.crouch = true;
    if (k === 'prone' && !e.repeat) p.in.prone = true;
    if (k === 'melee' && !e.repeat) p.in.melee = true;
    if (k === 'view' && !e.repeat) toggleView(p);
    if (k === 'reload') startReload(p);
    if (c >= 49 && c <= 51) p.in.slot = c - 49;
    if (k === 'gswap' && !e.repeat) p.in.gswap = true;
    if (k === 'drop' && !e.repeat) p.in.drop = true;
    if (k === 'ping' && !e.repeat) p.in.ping = true;
    if (k) key[k] = 1;
  });
  function releaseKeys() { for (var kk in key) key[kk] = 0; mouse.down = false; mouse.ads = false; mouse.dx = mouse.dy = 0; }
  window.addEventListener('blur', releaseKeys); document.addEventListener('visibilitychange', function () { if (document.hidden) releaseKeys(); });
  document.addEventListener('pointerlockchange', function () { if (!document.pointerLockElement) releaseKeys(); });
  document.addEventListener('keyup', function (e) { var k = KEYS[e.keyCode]; if (k) key[k] = 0; if (k === 'grab') key.leanR = 0; if (k === 'gren') { var p = G.tv ? keyPlayer() : devPlayer(); if (p && p.in.gaim) { p.in.gaim = false; p.in.gren = true; } } });
  function keyInput(p, dt) {
    var I = p.in;
    I.my = (key.up ? 1 : 0) - (key.down ? 1 : 0); I.mx = (key.sr ? 1 : 0) - (key.sl ? 1 : 0); I.fire = !!key.fire; I.sprint = !!key.sprint; I.lean = G.tv ? 0 : (key.leanL ? -1 : 0) + (key.leanR ? 1 : 0);
    if (p.veh && p.seat === 0) { I.mx = clamp(I.mx + (key.right ? 1 : 0) - (key.left ? 1 : 0), -1, 1); return; }
    p.yaw -= ((key.right ? 1 : 0) - (key.left ? 1 : 0)) * 2.3 * dt;
    if (p.state !== 'alive') return;
    var tgt = null, ta = 0.35;
    bots.forEach(function (b) {
      if (b.dead || b.chute) return;
      var dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz); if (d > 45) return;
      var a = Math.abs(angDiff(p.yaw, Math.atan2(-dx, -dz)));
      if (a < ta) { ta = a; tgt = Math.atan2(b.y + 1.1 - (p.y + p.eye), d); }
    });
    p.pitch = lerp(p.pitch, tgt !== null ? tgt : 0, Math.min(1, dt * 4));
  }
  // PC: mouse e teclado
  var mouse = { locked: false, down: false, dx: 0, dy: 0, drag: false };
  canvas.addEventListener('mousedown', function (e) {
    audio();
    if (G.touch || G.tv || G.st !== 'play') return;
    if (!mouse.locked && !mouse.drag) { if (!canvas.requestPointerLock) mouse.drag = true; else { try { var r = canvas.requestPointerLock(); if (r && r.catch) r.catch(function () { mouse.drag = true; }); } catch (x) { mouse.drag = true; } } }
    if (e.button === 0) { mouse.down = true; var p = devPlayer(); if (p) p.in.tap = true; }
    if (e.button === 2) mouse.ads = true;
  });
  document.addEventListener('mouseup', function (e) { if (e.button === 0) mouse.down = false; if (e.button === 2) mouse.ads = false; });
  document.addEventListener('pointerlockchange', function () { mouse.locked = document.pointerLockElement === canvas; });
  // se a página não deixar prender o mouse, a câmera segue o mouse livre
  document.addEventListener('pointerlockerror', function () { mouse.drag = true; });
  document.addEventListener('mousemove', function (e) {
    var me = G.touch || G.tv ? null : devPlayer(), air = me && G.st === 'play' && (me.state === 'plane' || me.state === 'fall' || me.state === 'chute');
    if (mouse.locked || mouse.drag || mouse.down || air) { var mxv = e.movementX || 0, myv = e.movementY || 0; if (Math.abs(mxv) > 300 || Math.abs(myv) > 300) return; mouse.dx += mxv; mouse.dy += myv; } // salto falso do mouse (Chrome no Windows) não gira a câmera
  });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  // rodinha do mouse troca de arma (fogo 1, fogo 2, arma branca); botão do meio marca para o time
  canvas.addEventListener('wheel', function (e) { if (G.touch || G.tv || G.st !== 'play') return; e.preventDefault(); var p = devPlayer(); if (p && Math.abs(e.deltaY) > 2) { if (p.in.gaim) p.in.gswap = true; else p.in.wheel = e.deltaY > 0 ? 1 : -1; } }, { passive: false });
  canvas.addEventListener('auxclick', function (e) { if (e.button === 1) { e.preventDefault(); var p = devPlayer(); if (p) p.in.ping = true; } });
  canvas.addEventListener('mousedown', function (e) { if (e.button === 1) e.preventDefault(); });
  // toque
  var touchCtl = null, touchLast = null;
  function devInput(p, dt) {
    var I = p.in;
    if (touchCtl) {
      var st = touchCtl.st;
      if (!touchLast) touchLast = { pn: st.pn || 0, yaw: st.yaw, pit: st.pit, s: st.s, j: st.j, r: st.r, i: st.i, w: st.w, wb: st.wb || 0, n: st.n, c: st.c, mm: st.mm, gt: st.gt || 0, dr: st.dr || 0, pg: st.pg || 0, sls: st.sls || 0 };
      I.mx = st.mx; I.my = st.my; I.fire = !!st.f; p.holdBurst = !touchCtl.tapFire; I.hold = !!st.ih && scopedNow(p) && !shortPrompt(p);
      if ((st.sls || 0) > touchLast.sls) I.slot = P.num(st.sl, 0, 2, 0); // tocar no ícone da arma troca para ela
      p.yaw -= st.yaw - touchLast.yaw; p.pitch = clamp(p.pitch + st.pit - touchLast.pit, -1.4, 1.4);
      if (st.s > touchLast.s) I.tap = true; if (st.j > touchLast.j) I.jump = true; if (st.r > touchLast.r) startReload(p);
      if (st.i > touchLast.i) I.grab = true; if (st.w > touchLast.w) I.swap = true; if ((st.wb || 0) > (touchLast.wb || 0)) I.wheel = -1;
      if (st.n > touchLast.n) I.gren = true; if (st.c > touchLast.c) I.crouch = true; if ((st.pn || 0) > (touchLast.pn || 0)) I.prone = true; if (st.mm > touchLast.mm) I.melee = true;
      if ((st.gt || 0) > (touchLast.gt || 0)) I.gswap = true; if ((st.dr || 0) > (touchLast.dr || 0)) I.drop = true; if ((st.pg || 0) > (touchLast.pg || 0)) I.ping = true;
      I.ads = !!st.a; I.sprint = !!st.sp; I.gaim = !!st.ga; if (st.gp !== undefined) p.gpow = st.gp;
      touchLast = { pn: st.pn || 0, yaw: st.yaw, pit: st.pit, s: st.s, j: st.j, r: st.r, i: st.i, w: st.w, wb: st.wb || 0, n: st.n, c: st.c, mm: st.mm, gt: st.gt || 0, dr: st.dr || 0, pg: st.pg || 0, sls: st.sls || 0 };
    } else {
      I.my = (key.up ? 1 : 0) - (key.down ? 1 : 0); I.mx = (key.sr ? 1 : 0) - (key.sl ? 1 : 0); I.fire = !!key.fire || mouse.down; I.lean = (key.leanL ? -1 : 0) + (key.leanR ? 1 : 0);
      I.ads = !!mouse.ads; I.sprint = !!key.sprint;
      p.yaw -= ((key.right ? 1 : 0) - (key.left ? 1 : 0)) * 2.3 * dt;
      var sens = 0.0006 * (P.num(P.store.get('pdb-msens'), 2, 20, 8) / 8);
      p.yaw -= mouse.dx * sens; p.pitch = clamp(p.pitch - mouse.dy * sens, -1.4, 1.4); mouse.dx = mouse.dy = 0;
    }
  }

  // ======================================================================
  // Rede (sala ao vivo do claude.ai)
  // ======================================================================
  var room = null, netState = 'connecting';
  var net = { kicked: {}, hs: [], hseq: 0, tk: [], op: [], dp: [], dseq: 0, od: 0, known: {}, host: null, lastHost: 0, clientsSeen: {}, gt: [], gseq: 0 };
  function setNet(s) {
    netState = s;
    var el = $('net'); if (!el) return;
    el.className = 'net ' + (s === 'on' ? 'ok' : s === 'none' ? 'bad' : ''); if (el.parentNode) el.parentNode.style.display = s === 'on' ? 'none' : ''; // pronta não precisa aparecer
    el.textContent = s === 'on' ? 'pronta' : s === 'off' ? 'reconectando…' : s === 'none' ? (P.LOCAL ? 'sem sala: confira se o programa do jogo continua aberto no PC.' : 'sem sala ao vivo: neste link, todos precisam estar logados na mesma conta do Claude.') : 'ligando…';
  }
  function connect() { setNet('connecting'); return P.connectRoom(G.code, setNet).then(function (r) { room = r; if (r && netState === 'connecting') setNet('on'); return r; }); }
  function q10(v) { return Math.round(v * 10); }

  // ---- anfitrião: lê celulares-controle e jogadores em rede ----
  function hostRead(now) {
    if (!room) return;
    var peers; try { peers = room.peers(); } catch (e) { return; }
    var seenIds = {};
    for (var i = 0; i < peers.length; i++) {
      var pe = peers[i], pr = pe.presence;
      if (!pr || pe.sameTab || typeof pr.id !== 'string' || !/^[a-z0-9]{8}$/.test(pr.id)) continue;
      var isPad = pr.pad === G.code, isCl = pr.cl === G.code;
      if (!isPad && !isCl) continue;
      if (pr.bye || net.kicked[pr.id]) { // saiu do controle (ou foi tirado no PC): sai da tela na hora
        players.forEach(function (q, si) { if (q && q.id === pr.id) { toast(q.name + ' saiu', 2); dropPlayer(si); } }); if (pr.bye) delete net.kicked[pr.id]; continue;
      }
      seenIds[pr.id] = 1;
      var k = net.known[pr.id];
      if (!k) k = net.known[pr.id] = { g: +pr.g || 0, s: +pr.s || 0, j: +pr.j || 0, r: +pr.r || 0, i: +pr.i || 0, w: +pr.w || 0, yaw: +pr.yaw || 0, pit: +pr.pit || 0, hseq: 0, dseq: 0, tk: {}, op: {}, od: 0 };
      k.seen = now;
      var p = players.filter(function (q) { return q && q.id === pr.id; })[0];
      if (!p) {
        var slot = players.indexOf(null);
        if (slot < 0 || G.st === 'end') continue;
        if (isCl && G.tv) continue; // a TV só aceita celulares-controle
        p = players[slot] = newPlayer(slot, isPad ? 'pad' : 'net', pr.id, P.cleanName(pr.n));
        if (G.st === 'play') { var mate = players.filter(function (q) { return q && q !== p && isGroundState(q.state); })[0]; if (mate && !versus()) { p.x = mate.x + 1; p.z = mate.z; p.y = W.floorAt(p.x, p.z, mate.y + 1); p.state = 'alive'; } else { resetPlayer(p); if (route.t > route.dur - 2) { var a9 = Math.random() * 6.28; p.x = clamp(zone.cx + Math.cos(a9) * 12, 8, W.SIZE - 8); p.z = clamp(zone.cz + Math.sin(a9) * 12, 8, W.SIZE - 8); p.y = 80; p.state = 'fall'; p.vy = 0; } } toast(p.name + ' entrou na partida!', 2.5); }
        else p.model.root.visible = false;
        toast(p.name + ' entrou no time', 2); A.ui();
        k.yaw = +pr.yaw || 0; k.pit = +pr.pit || 0;
      }
      var nm = P.cleanName(pr.n); if (nm) p.name = nm;
      p.afk = false;
      var g = +pr.g || 0;
      if (g > k.g) { k.g = g; if (G.st === 'lobby') startMatch(); else if (G.st === 'end' && G.endT > 1.5) playAgain(); }
      if (isPad) readPad(p, pr, k); else readClient(p, pr, k);
    }
    players.forEach(function (p, slot) {
      if (!p || (p.src !== 'pad' && p.src !== 'net')) return;
      if (!seenIds[p.id]) {
        if (G.st === 'lobby') dropPlayer(slot);
        else { if (!p.afk) p.goneT = now; p.afk = true; p.in.mx = p.in.my = 0; p.in.fire = false; if (now - (p.goneT || now) > 20000) { toast(p.name + ' saiu', 2); dropPlayer(slot); } } // sem conexão por 20 s: sai da tela
      }
    });
  }
  function readPad(p, pr, k) {
    if (typeof pr.av === 'string') setAv(p, pr.av);
    var I = p.in;
    I.mx = P.num(pr.mx, -1, 1, 0); I.my = P.num(pr.my, -1, 1, 0); I.fire = !!pr.f; p.autoFire = pr.af !== 0; p.kbm = !!pr.km; // notebook com teclado e mouse
    p.arsOpen = !!pr.ao; // Arsenal aberto no celular/notebook: manda os dados dele
    if (Array.isArray(pr.lo) && pr.lo[0] !== p.loSeq && p.prog && pr.lo[1] && typeof pr.lo[1] === 'object') { p.loSeq = pr.lo[0]; p.prog.lo = ARS.cleanLo(pr.lo[1], p.prog); saveProg(p); if (G.st === 'play') applyBuilds(p); }
    var yaw = P.num(pr.yaw, -1e6, 1e6, k.yaw), pit = P.num(pr.pit, -1e6, 1e6, k.pit);
    var dy = clamp(yaw - k.yaw, -1.2, 1.2), dp = clamp(pit - k.pit, -1, 1); k.yaw = yaw; k.pit = pit;
    if (p.state !== 'out' && p.state !== 'rv') { p.yaw -= dy; p.pitch = clamp(p.pitch + dp, -1.4, 1.4); }
    var s = +pr.s || 0; if (s > k.s) I.tap = true; k.s = s;
    var j = +pr.j || 0; if (j > k.j) I.jump = true; k.j = j;
    var r = +pr.r || 0; if (r > k.r && G.st === 'play') startReload(p); k.r = r;
    var ii = +pr.i || 0; if (ii > k.i && !(p.kbm && !p.prompt) && !(scopedNow(p) && !p.kbm)) I.grab = true; k.i = ii; /* na luneta o botão verde é PRENDER, não pega item */ // no notebook, abrigado, o E inclina em vez de pegar
    I.lean = p.kbm ? (pr.lq ? -1 : 0) + (pr.ih && !p.prompt ? 1 : 0) : 0;
    var w = +pr.w || 0; if (w > k.w) I.swap = true; k.w = w;
    var wb = +pr.wb || 0; if (k.wb !== undefined && wb > k.wb) I.wheel = -1; k.wb = wb;
    I.ads = !!pr.a; I.sprint = !!pr.sp; I.hold = !!pr.ih && scopedNow(p) && (!p.prompt || !p.kbm);
    var n = +pr.gr || 0; if (n > (k.n || 0)) I.gren = true; k.n = n; if (pr.ga && !I.gaim) p.gpow = 0.5; I.gaim = !!pr.ga; if (pr.gp !== undefined) p.gpow = P.num(pr.gp, 0, 1, 0.5);
    p.micOn = !!pr.mic; p.kbm = !!pr.kb;
    if (pr.vc && typeof pr.vc.d === 'string' && +pr.vc.s > (k.vcs || 0)) { k.vcs = +pr.vc.s; if (G.st === 'play' && pr.vc.d.length < 60000) { var cb = A.decodeClip(pr.vc.d); if (cb) { liveClips.push({ b: cb, slot: p.slot }); if (liveClips.length > 16) liveClips.shift(); } } }
    var c = +pr.c || 0; if (c > (k.c || 0)) I.crouch = true; k.c = c;
    var vw = +pr.vw || 0; if (vw > (k.vw || 0)) toggleView(p); k.vw = vw;
    var pn = +pr.pn || 0; if (pn > (k.pn || 0)) I.prone = true; k.pn = pn;
    var mm = +pr.mm || 0; if (mm > (k.mm || 0)) I.melee = true; k.mm = mm;
    var gt = +pr.gt || 0; if (gt > (k.gt || 0)) I.gswap = true; k.gt = gt;
    var sls = +pr.sls || 0; if (k.sls !== undefined && sls > k.sls) I.slot = P.num(pr.sl, 0, 2, 0); k.sls = sls;
    var dr = +pr.dr || 0; if (dr > (k.dr || 0)) I.drop = true; k.dr = dr;
    var pg = +pr.pg || 0; if (pg > (k.pg || 0)) I.ping = true; k.pg = pg;
  }
  function readClient(p, pr, k) {
    if (typeof pr.av === 'string') setAv(p, pr.av);
    // posição e estado vêm do próprio aparelho do jogador
    p.net = p.net || {};
    var nx = P.num(pr.x, 0, 2560, 1280) / 10, ny = P.num(pr.y, -100, 1000, 0) / 10, nz = P.num(pr.z, 0, 2560, 1280) / 10, nyaw = P.num(pr.yw, -1e5, 1e5, 0) / 100;
    if (p.tx === undefined || Math.hypot(nx - p.x, nz - p.z) > 8 || Math.abs(ny - p.y) > 6) { p.x = nx; p.y = ny; p.z = nz; p.yaw = nyaw; }
    p.tx = nx; p.ty = ny; p.tz = nz; p.tyaw = nyaw; p.pitch = P.num(pr.pt, -200, 200, 0) / 100;
    var si = STATES[P.num(pr.sa, 0, 5, 3)];
    if (versus() && p.state === 'alive' && (si === 'out' || si === 'down') && p.lastHitBy && G.t - p.lastHitT < 6 && !p.lastHitBy.counted) { p.lastHitBy.kills = (p.lastHitBy.kills || 0) + 1; toast(p.lastHitBy.name + ' derrubou ' + p.name + '!', 2); p.lastHitBy = null; }
    p.state = si;
    p.hp = P.num(pr.hp, 0, 100, 100); p.ar = P.num(pr.ar, 0, 100, 0); p.arL = P.num(pr.al, 0, 3, 0);
    var wi = WLIST[P.num(pr.wp, 0, 6, 0)]; p.w = [wi, null]; p.cur = 0;
    p.net.mv = !!pr.mv; p.oz = !!pr.oz;
    var fs = +pr.fs || 0; if (fs > (p.fs || 0)) { if (p.fs) remoteShot(p, wi); p.fs = fs; }
    // acertos nos bots
    if (Array.isArray(pr.hs)) pr.hs.forEach(function (h) {
      if (!Array.isArray(h)) return; var sq = +h[0] || 0; if (sq <= k.hseq) return; k.hseq = Math.max(k.hseq, sq);
      var bi = +h[1];
      if (bi < 0) { var tgt = players[P.num(-bi - 1, 0, 3, -1)]; if (tgt && versus()) { tgt.lastHitBy = p; tgt.lastHitT = G.t; damagePlayer(tgt, P.num(h[2], 0, 300, 0), p); } return; }
      var b = bots[P.num(bi, 0, 99, -1)]; if (b) damageBot(b, P.num(h[2], 0, 300, 0), p);
    });
    if (Array.isArray(pr.pg) && (+pr.pg[0] || 0) > (k.pgseq || 0)) { k.pgseq = +pr.pg[0]; addPing(p.slot, pr.pg[1] / 10, pr.pg[2] / 10, pr.pg[3] / 10, typeof pr.pg[4] === 'string' ? pr.pg[4] : 'Aqui', 15); }
    if (Array.isArray(pr.tk)) pr.tk.forEach(function (id) { id = +id; if (!isFinite(id) || k.tk[id]) return; k.tk[id] = 1; if (id < 1000) taken[id] = 1; else dropped = dropped.filter(function (d) { return d[0] !== id; }); removeItem(id); });
    if (Array.isArray(pr.op)) pr.op.forEach(function (id) { id = +id; if (k.op[id]) return; k.op[id] = 1; var c = chests[id]; if (c) { c.open = false; openChest(c, false); } });
    if (Array.isArray(pr.dp)) pr.dp.forEach(function (d) {
      if (!Array.isArray(d)) return; var sq = +d[0] || 0; if (sq <= k.dseq) return; k.dseq = sq;
      var kind = KINDS[P.num(d[1], 0, KINDS.length - 1, 2)]; spawnDropItem(kind, P.num(d[2], 0, 2560, 1280) / 10, P.num(d[3], -100, 1000, 0) / 10, P.num(d[4], 0, 2560, 1280) / 10);
    });
    var od = +pr.od || 0; if (od && od === drop.id && od !== k.od) { k.od = od; drop.open = false; openDrop(false); }
    p.lv = P.num(pr.lv, 1, 30, 1); p.pose = P.num(pr.po, 0, 5, 0);
    if (Array.isArray(pr.ve) && +pr.ve[0] > (k.ve || 0)) {
      k.ve = +pr.ve[0]; var vv = vehicles[P.num(pr.ve[1], 0, 99, -1)];
      if (vv) { var si = vv.seats.indexOf(p.slot); if (+pr.ve[2] === 1 && si < 0) { var fs0 = vv.seats.indexOf(-1); if (fs0 >= 0) vv.seats[fs0] = p.slot; } else if (+pr.ve[2] === 0 && si >= 0) vv.seats[si] = -1; }
    }
    if (Array.isArray(pr.vd)) { var dv = vehicles[P.num(pr.vd[0], 0, 99, -1)]; if (dv && dv.seats[0] === p.slot && !dv.dead) { dv.x = pr.vd[1] / 10; dv.z = pr.vd[2] / 10; dv.yaw = pr.vd[3] / 100; dv.speed = pr.vd[4] / 10; if (dv.t === 'heli' && isFinite(+pr.vd[5])) dv.y = pr.vd[5] / 10; dv.spin += dv.speed * 0.016 / 0.4; placeVeh(dv); } }
    if (Array.isArray(pr.gt)) pr.gt.forEach(function (g) {
      if (!Array.isArray(g)) return; var sq = +g[0] || 0; if (sq <= (k.gseq || 0)) return; k.gseq = sq;
      if (+g[7] >= 2) spawnRocket(g[1] / 10, g[2] / 10, g[3] / 10, g[4] / 100, g[5] / 100, g[6] / 100, null, false, false);
      else spawnGrenade(g[1] / 10, g[2] / 10, g[3] / 10, g[4] / 10, g[5] / 10, g[6] / 10, null, false, +g[7] ? 1 : 0);
      hostGt.push([p.id + ':' + sq, g[1], g[2], g[3], g[4], g[5], g[6], +g[7] ? 1 : 0]); if (hostGt.length > 8) hostGt.shift();
    });
  }
  function smoothNet(dt) { // anfitrião: movimento suave de quem joga em outro aparelho
    var k = Math.min(1, dt * 12);
    players.forEach(function (p) {
      if (!p || p.src !== 'net' || p.tx === undefined) return;
      var ox = p.x, oz = p.z;
      if (!p.veh) { p.x = lerp(p.x, p.tx, k); p.y = lerp(p.y, p.ty, k); p.z = lerp(p.z, p.tz, k); }
      p.yaw += angDiff(p.yaw, p.tyaw) * k;
      var mvd = Math.hypot(p.x - ox, p.z - oz); p.walk += mvd;
      placeModel(p, mvd / Math.max(dt, 0.001));
    });
  }
  function remoteShot(p, wk) {
    if (players.some(function (q) { return q && q !== p && foe(q, p); })) markShot(p.x, p.z);
    botsHear(p.x, p.z, p);
    p.flash = 0.06;
    var cp = Math.cos(p.pitch), dx = -Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch), dz = -Math.cos(p.yaw) * cp;
    var o = { x: p.x + dx * 0.8, y: p.y + 1.45, z: p.z + dz * 0.8 }, t = W.ray(o.x, o.y, o.z, dx, dy, dz, 60).t;
    tracer(o, { x: o.x + dx * t, y: o.y + dy * t, z: o.z + dz * t });
    A.gun(wk, nearestLocal(p.x, p.z), localPan(p.x, p.z));
  }
  function bitset(obj, n) { var s = ''; for (var i = 0; i < n; i += 4) { var v = 0; for (var j = 0; j < 4; j++) if (obj[i + j]) v |= 1 << j; s += v.toString(16); } return s; }
  function unbit(s) { var o = {}; if (typeof s !== 'string') return o; for (var i = 0; i < s.length; i++) { var v = parseInt(s[i], 16) || 0; for (var j = 0; j < 4; j++) if (v & (1 << j)) o[i * 4 + j] = 1; } return o; }
  function hostPublish() {
    if (!room) return;
    var pl = [], ap = [];
    players.forEach(function (p) {
      if (!p) return;
      if (p.src === 'pad') pl.push(padArs(p, { id: p.id, sl: p.slot, hp: Math.round(p.hp), ar: Math.round(p.ar), am: p.mag[p.cur], rs: p.res[weapon(p)], w: WEAPONS[weapon(p)].name, s: p.state, k: p.kills, oz: p.oz ? 1 : 0, dv: p.veh ? (p.seat === 0 ? (p.veh.t === 'heli' ? 3 : 1) : 2) : 0, pr: isGroundState(p.state) || p.veh ? (scopedNow(p) ? (p.brTired > 0 ? 'OFEGANTE' : 'PRENDER') : shortPrompt(p) || '') : '', gn: p.gren || 0, gs: p.smk || 0, gy: p.gtype === 'smoke' ? 1 : 0, bl: p.blade ? 1 : 0, lo: ammoInfo(p).low ? 1 : 0, re: p.reload > 0 ? 1 : 0, sh: p.shotN || 0, hs: p.hsN || 0, cv: p.covN || 0 }));
      ap.push([p.slot, p.id, p.name.slice(0, 12), q10(p.x), q10(p.y), q10(p.z), Math.round(p.yaw * 100), Math.round(p.pitch * 100), STATES.indexOf(p.state === 'rv' ? 'out' : p.state), WLIST.indexOf(weapon(p)), p.fs || 0, Math.round(p.hp), p.kills, Math.hypot(p.in.mx, p.in.my) > 0.2 ? 1 : 0, p.lv || 1, p.pose !== undefined && p.src === 'net' ? p.pose : p.prone ? 5 : p.slide > 0 ? 3 : p.crouch ? 1 : p.sprint ? 2 : 0, p.hsK || 0, p.team || 0, p.title || '']);
    });
    var pres = { tv: G.code, h: 1, tvm: G.tv ? 1 : 0, st: G.st, win: G.win ? 1 : 0, md: G.mode || 'coop', gk: G.kind || 'br', ar: isArena() ? arenaPack() : null, wn: G.winner || '', wt: G.winTeam === 0 || G.winTeam === 1 ? G.winTeam : -1, tm: G.mode === 'sq' ? G.teams || null : null, mn: G.mn, sd: G.sd, ws: G.wseed, mp: G.map, pl: pl, ap: ap, wx: weather.rain ? 1 : 0, nb: G.nbots, df: G.diff, gt: hostGt };
    var avs = null; players.forEach(function (q) { if (q && q.avS) { avs = avs || {}; avs[q.id] = q.avS; } }); if (avs) pres.avs = avs; // soldado escolhido de cada um, para todos verem
    if (G.st === 'play' || G.st === 'end') {
      pres.z = [q10(zone.cx), q10(zone.cz), q10(zone.r), q10(zone.toX), q10(zone.toZ), q10(zone.toR), zone.phase, zone.shrinking ? 1 : 0, Math.round(zone.t), zone.done ? 1 : 0];
      pres.b = bots.map(function (b) { return [q10(b.x), q10(b.y), q10(b.z), Math.round(b.yaw * 100) % 10000, b.dead ? 1 : b.inPlane ? 5 : b.chute ? 2 : b.prone ? 4 : b.crouch ? 3 : 0, b.f, b.t, b.flinch > 0 ? 1 : 0]; });
      pres.tk = bitset(taken, initialLoot.length);
      pres.ch = bitset(opened, chests.length);
      pres.dr = dropped.slice(-40);
      pres.ad = drop.on ? [q10(drop.x), q10(drop.z), q10(drop.y), drop.open ? 1 : 0, drop.id, q10(drop.gy)] : 0;
      pres.dm = dmgOut;
      pres.pg = pings.map(function (q) { return [q.slot, q10(q.x), q10(q.y), q10(q.z), q.label, Math.round(q.t)]; });
      pres.rt = [q10(route.x0), q10(route.z0), q10(route.x1), q10(route.z1), q10(route.t)];
      pres.t = Math.round(G.t);
      pres.vh = vehicles.map(function (v) { return [v.id, q10(v.x), q10(v.z), Math.round(v.yaw * 100), Math.round(v.speed * 10), Math.round(v.hp), v.dead ? 1 : 0].concat(v.seats, [q10(v.y || 0)]); });
    }
    try { room.presence(pres).catch(function () { }); } catch (e) { }
  }

  // ---- cliente: lê o anfitrião e manda o próprio estado ----
  var others = {}; // slot -> modelo de outros jogadores no cliente
  function clientRead(now) {
    if (!room) return;
    var peers; try { peers = room.peers(); } catch (e) { return; }
    var h = null;
    for (var i = 0; i < peers.length; i++) { var pr = peers[i].presence; if (pr && pr.h === 1 && pr.tv === G.code && !peers[i].sameTab) { h = pr; break; } }
    if (!h) { if (now - net.lastHost > 4000 && G.st !== 'wait') clientLost(); return; }
    net.lastHost = now;
    if (h.tvm) { $('jmsg').textContent = 'Essa sala é de TV: use este link como controle.'; return; }
    if (typeof h.mp === 'string' && /^(vale|aquiraz)$/.test(h.mp) && h.mp !== G.map) { G.map = h.mp; markMap(); }
    if (h.ws && (h.ws !== builtSeed || effMap() !== builtMap)) { buildWorld(h.ws); spawnBots(0, false); }
    if (!worldReady) return;
    var meRow = null;
    if (h.avs && typeof h.avs === 'object') players.forEach(function (q) { if (q && q.src === 'other' && typeof h.avs[q.id] === 'string') setAv(q, h.avs[q.id]); });
    (Array.isArray(h.ap) ? h.ap : []).forEach(function (r) { if (Array.isArray(r) && r[1] === G.myId) meRow = r; });
    // outros jogadores
    var seen = {};
    (Array.isArray(h.ap) ? h.ap : []).forEach(function (r) {
      if (!Array.isArray(r) || r[1] === G.myId) return;
      var slot = P.num(r[0], 0, 3, 0); seen[slot] = 1;
      var o = players[slot];
      if (!o || o.src !== 'other') { if (o) dropPlayer(slot); o = players[slot] = newPlayer(slot, 'other', String(r[1]), P.cleanName(r[2])); o.tx = r[3] / 10; o.ty = r[4] / 10; o.tz = r[5] / 10; o.x = o.tx; o.y = o.ty; o.z = o.tz; }
      o.name = P.cleanName(r[2]) || o.name;
      o.tx = P.num(r[3], 0, 2560, 1280) / 10; o.ty = P.num(r[4], -100, 1000, 0) / 10; o.tz = P.num(r[5], 0, 2560, 1280) / 10;
      o.tyaw = P.num(r[6], -1e5, 1e5, 0) / 100; o.pitch = P.num(r[7], -200, 200, 0) / 100;
      o.state = STATES[P.num(r[8], 0, 5, 3)]; o.hp = P.num(r[11], 0, 100, 100); o.kills = P.num(r[12], 0, 999, 0); o.mv = !!r[13]; o.lv = P.num(r[14], 1, 30, 1); o.pose = P.num(r[15], 0, 5, 0);
      var wk = WLIST[P.num(r[9], 0, 6, 0)], fs = +r[10] || 0;
      if (o.fs && fs > o.fs) remoteShot(o, wk); o.fs = fs;
    });
    players.forEach(function (p, slot) { if (p && p.src === 'other' && !seen[slot]) dropPlayer(slot); });
    // meu lugar
    var me = devPlayer();
    if (meRow) {
      var mySlot = P.num(meRow[0], 0, 3, 0);
      if (!me) { me = players[mySlot] = newPlayer(mySlot, 'dev', G.myId, G.name || ('Jogador ' + (mySlot + 1))); me.model.root.visible = false; }
      else if (me.slot !== mySlot) { players[me.slot] = null; players[mySlot] = me; me.slot = mySlot; me.color = P.COLORS[mySlot]; }
      var nk = P.num(meRow[12], 0, 999, 0);
      var nh = P.num(meRow[16], 0, 999, 0), hsNew = Math.max(0, nh - (me.hsK || 0));
      if (me.kills !== undefined && nk > me.kills && G.st === 'play') { for (var kk = me.kills; kk < nk; kk++) killFx(me, 'Inimigo', kk - me.kills < hsNew, null, 0); A.kill(); }
      me.kills = nk; me.hsK = nh;
    }
    // estado da partida
    var st = h.st;
    if (typeof h.wn === 'string') G.winner = h.wn.slice(0, 12);
    if (typeof h.gk === 'string' && KINDS_M[h.gk]) { if (G.kind !== h.gk) { G.kind = h.gk; markKind(); } }
    if (h.ar && isArena()) arenaUnpack(h.ar);
    if (st === 'play' && (G.st !== 'play' || G.mn !== h.mn)) {
      G.mn = h.mn; G.sd = h.sd; G.st = 'play'; G.t = 0; showScreen(null);
      chests.forEach(function (c) { c.open = false; c.lid.rotation.x = 0; });
      clearItems(); initialLoot = genLoot(G.sd); initialLoot.forEach(function (L, i) { addItem(i, L[0], L[1], L[2], L[3]); });
      readRoute(h.rt);
      makeVehicles(builtSeed);
      if (me) {
        resetPlayer(me); me.lastDm = 0; me.veh = null;
        if (isArena()) { arenaZone(); me.side = 'A'; arenaSpawn(me, 'A'); offerPick(me); }
        else
        if (route.t > route.dur - 1) { // entrou com a partida andando: salta perto da área segura
          var a = rnd() * 6.28; me.x = clamp(zone.cx + Math.cos(a) * 10, 8, W.SIZE - 8); me.z = clamp(zone.cz + Math.sin(a) * 10, 8, W.SIZE - 8); me.y = 80; me.state = 'fall'; me.vy = 0;
          toast('Você entrou na partida: escolha onde cair', 3);
        }
      }
      net.hs = []; net.tk = []; net.op = []; net.dp = []; net.od = 0; net.gt = [];
      if (!isArena()) toast(G.touch ? 'Todos no avião! Toque em PULAR para saltar.' : 'Todos no avião! Aperte ESPAÇO para saltar.', 4); else toast(KINDS_M[G.kind] + '!', 3);
    } else if (st === 'lobby' && G.st !== 'lobby') { G.st = 'lobby'; clearItems(); showScreen('lobby'); }
    else if (st === 'end' && G.st !== 'end') { G.st = 'end'; G.win = !!h.win; if (typeof h.wn === 'string') G.winner = h.wn; if (h.wt === 0 || h.wt === 1) G.winTeam = h.wt; if (me) { if (wonBy(me, G.win)) stat(me, 'win'); gainXP(me, (G.win ? 500 : 100) + Math.round(G.t)); } showEnd(); }
    if (typeof h.md === 'string' && /^(coop|ffa|ffab|sq)$/.test(h.md)) { if (G.mode !== h.md) { G.mode = h.md; markMode(); } }
    if (Array.isArray(h.tm)) { G.teams = h.tm.map(function (t) { return t ? 1 : 0; }); players.forEach(function (q, k) { if (q) q.team = teamOf(k); }); }
    if (G.st === 'lobby') { updateLobby(); return; }
    if (G.st !== 'play') return;
    G.t = +h.t || G.t; G.diff = P.num(h.df, 0, 3, 1); if ([16, 30, 50, 70, 100].indexOf(+h.nb) >= 0 && +h.nb !== G.nbots) { G.nbots = +h.nb; markNb(); }
    if (!!h.wx !== weather.rain) setWeather(!!h.wx);
    if (Array.isArray(h.vh)) h.vh.forEach(function (r) {
      if (!Array.isArray(r)) return; var v = vehicles[P.num(r[0], 0, 99, -1)]; if (!v) return;
      var mine = me && me.veh === v && me.seat === 0;
      if (!mine) { v.tx = r[1] / 10; v.tz = r[2] / 10; v.tyaw = r[3] / 100; v.speed = r[4] / 10; }
      v.hp = +r[5] || 0; if (r[6] && !v.dead) explodeVehicle(v);
      for (var si = 0; si < v.seats.length; si++) v.seats[si] = P.num(r[7 + si], -1, 199, -1);
      if (!mine && isFinite(+r[7 + v.seats.length])) v.ty = r[7 + v.seats.length] / 10;
      if (me && me.veh === v && v.seats.indexOf(me.slot) < 0 && now - (net.veT || 0) > 1500) { me.veh = null; }
    });
    if (Array.isArray(h.gt)) h.gt.forEach(function (r) {
      if (!Array.isArray(r) || seenGt[r[0]]) return; seenGt[r[0]] = 1;
      if (String(r[0]).indexOf(G.myId + ':') === 0) return;
      if (+r[7] >= 2) spawnRocket(r[1] / 10, r[2] / 10, r[3] / 10, r[4] / 100, r[5] / 100, r[6] / 100, null, false, false);
      else spawnGrenade(r[1] / 10, r[2] / 10, r[3] / 10, r[4] / 10, r[5] / 10, r[6] / 10, null, false, +r[7] ? 1 : 0);
    });
    readRoute(h.rt);
    if (Array.isArray(h.pg)) { var myS = me ? me.slot : -1, keep = pings.filter(function (q) { return q.slot === myS; }); pings = keep; h.pg.forEach(function (r) { if (Array.isArray(r) && +r[0] !== myS) pings.push({ slot: P.num(r[0], 0, 3, 0), x: r[1] / 10, y: r[2] / 10, z: r[3] / 10, label: typeof r[4] === 'string' ? r[4].slice(0, 24) : 'Aqui', t: P.num(r[5], 0, 20, 5) }); }); }
    if (Array.isArray(h.z)) {
      var z = h.z; zone.cx = z[0] / 10; zone.cz = z[1] / 10; zone.r = z[2] / 10; zone.toX = z[3] / 10; zone.toZ = z[4] / 10; zone.toR = z[5] / 10;
      zone.phase = P.num(z[6], 0, PHASES.length - 1, 0); zone.shrinking = !!z[7]; zone.t = +z[8] || 0; zone.done = !!z[9]; zone.dps = PHASES[zone.phase].dps;
    }
    // bots
    if (Array.isArray(h.b)) {
      while (bots.length < h.b.length) bots.push({ i: bots.length, x: W.CX, y: 0, z: W.CZ, yaw: 0, m: soldierModel(true), f: 0, dead: 0, chute: false, walk: 0, step: 0, flash: 0, tx: 64, ty: 0, tz: 64 });
      while (bots.length > h.b.length) removeModel(bots.pop().m);
      h.b.forEach(function (r, i) {
        var b = bots[i]; if (!Array.isArray(r)) return;
        var nx = P.num(r[0], 0, 2560, 1280) / 10, ny = P.num(r[1], -100, 2000, 0) / 10, nz = P.num(r[2], 0, 2560, 1280) / 10;
        if (b.first === undefined) { b.x = nx; b.y = ny; b.z = nz; b.first = 1; }
        b.tx = nx; b.ty = ny; b.tz = nz; b.tyaw = (+r[3] || 0) / 100;
        var fl = +r[4] || 0; if (fl === 1 && !b.dead) b.dead = 0.001; if (fl !== 1) b.dead = 0; b.chute = fl === 2; b.crouch = fl === 3; b.prone = fl === 4; b.inPlane = fl === 5; if (r[7]) b.flinch = 0.16;
        var f = +r[5] || 0;
        if (b.f !== f && b.first === 1 && b.seenF) { b.flash = 0.06; var tgt = players[P.num(r[6], 0, 3, 0)]; if (tgt) botTracer(b, tgt, rnd() < 0.4); A.gun('fuzil', nearestLocal(b.x, b.z), localPan(b.x, b.z)); fightT = 6; }
        b.f = f; b.seenF = 1; b.target = P.num(r[6], -1, 3, -1);
      });
    }
    // itens
    var tk = unbit(h.tk);
    initialLoot.forEach(function (L, i) { if (tk[i]) removeItem(i); });
    var live = {};
    (Array.isArray(h.dr) ? h.dr : []).forEach(function (d) {
      if (!Array.isArray(d)) return; var id = +d[0]; live[id] = 1;
      if (!items[id] && net.tk.indexOf(id) < 0) addItem(id, KINDS[P.num(d[1], 0, KINDS.length - 1, 2)], P.num(d[2], 0, 2560, 1280) / 10, P.num(d[3], -100, 1000, 0) / 10, P.num(d[4], 0, 2560, 1280) / 10);
    });
    Object.keys(items).forEach(function (id) { id = +id; if (id >= 1000 && !live[id]) removeItem(id); });
    var ch = unbit(h.ch); chests.forEach(function (c) { if (ch[c.id]) c.open = true; });
    if (Array.isArray(h.ad)) {
      var ad = h.ad; if (drop.id !== ad[4]) { drop.id = ad[4]; drop.open = false; toast('Suprimento aéreo caindo! Veja no mapa.', 4); }
      drop.on = true; drop.x = ad[0] / 10; drop.z = ad[1] / 10; drop.y = ad[2] / 10; drop.gy = ad[5] / 10; if (ad[3]) drop.open = true;
    } else drop.on = false;
    // dano que os bots me deram
    if (me && h.dm && typeof h.dm === 'object') {
      var tot = P.num(h.dm[G.myId], 0, 1e6, 0);
      if (tot > me.lastDm) {
        var shooter = null; bots.forEach(function (b) { if (b.target === me.slot && b.flash > 0) shooter = b; });
        var dd0 = tot - me.lastDm, sh0 = shooter || bots.filter(function (b) { return !b.dead && b.target === me.slot; })[0];
        if (me.state === 'alive' && guarding(me) && sh0 && Math.abs(angDiff(me.yaw, Math.atan2(-(sh0.x - me.x), -(sh0.z - me.z)))) < 1.0) { me.shield -= dd0; A.bounce(0); if (me.shield <= 0) { me.shield = 0; toast(me.name + ': o escudo quebrou!', 1.5); A.armor(); } }
        else if (me.state === 'alive') hurtMe(me, dd0, shooter);
        me.lastDm = tot;
      }
    }
  }
  function readRoute(rt) { if (Array.isArray(rt)) { route.x0 = rt[0] / 10; route.z0 = rt[1] / 10; route.x1 = rt[2] / 10; route.z1 = rt[3] / 10; route.t = rt[4] / 10; route.dur = W.SIZE > 300 ? 70 : 46; } }
  function clientLost() {
    if (G.st === 'play') toast('Perdi a conexão com quem criou a sala…', 2);
    else { $('lstatus').textContent = 'Procurando a sala ' + G.code + '… ' + (P.LOCAL ? 'Ela só aparece no endereço do PC onde foi criada (' + location.host + ' é este). Confira se é o mesmo PC e se o programa está aberto.' : 'Quem criou precisa estar com o jogo aberto.'); }
  }
  var clientPubT = 0;
  function clientPublish() {
    var me = devPlayer(); if (!room) return;
    var pr = { cl: G.code, id: G.myId, n: G.name, g: net.g || 0 }; var myAv = P.store.get('pdb-av'); if (myAv && myAv.length < 600) pr.av = myAv;
    if (me && G.st === 'play') {
      pr.x = q10(me.x); pr.y = q10(me.y); pr.z = q10(me.z); pr.yw = Math.round(me.yaw * 100); pr.pt = Math.round(me.pitch * 100);
      pr.sa = STATES.indexOf(me.state); pr.hp = Math.round(me.hp); pr.ar = Math.round(me.ar); pr.al = me.arL; pr.wp = WLIST.indexOf(weapon(me));
      pr.mv = Math.hypot(me.in.mx, me.in.my) > 0.2 ? 1 : 0; pr.oz = me.oz ? 1 : 0; pr.fs = me.fs;
      if (myPing) pr.pg = myPing;
      pr.hs = net.hs.slice(-14); pr.tk = net.tk.slice(-16); pr.op = net.op.slice(-8); pr.dp = net.dp.slice(-6); pr.od = net.od;
      pr.gt = net.gt.slice(-4); pr.lv = me.lv; pr.po = me.veh ? 4 : me.prone ? 5 : me.slide > 0 ? 3 : me.crouch ? 1 : me.sprint ? 2 : 0;
      if (net.ve) pr.ve = net.ve;
      if (me.veh && me.seat === 0) pr.vd = [me.veh.id, q10(me.veh.x), q10(me.veh.z), Math.round(me.veh.yaw * 100), Math.round(me.veh.speed * 10), q10(me.veh.y || 0)];
    }
    try { room.presence(pr).catch(function () { }); } catch (e) { }
  }
  function smoothOthers(dt) {
    var k = Math.min(1, dt * 10), me = devPlayer();
    vehicles.forEach(function (v) {
      if (v.tx === undefined || (me && me.veh === v && me.seat === 0)) return;
      v.x = lerp(v.x, v.tx, k); v.z = lerp(v.z, v.tz, k); v.yaw += angDiff(v.yaw, v.tyaw) * k; v.spin += v.speed * dt / 0.4; if (v.t === 'heli' && v.ty !== undefined) v.y = lerp(v.y, v.ty, k); placeVeh(v);
    });
    players.forEach(function (o) {
      if (!o || o.src !== 'other') return;
      var ox = o.x, oz = o.z;
      o.x = lerp(o.x, o.tx, k); o.y = lerp(o.y, o.ty, k); o.z = lerp(o.z, o.tz, k); o.yaw += angDiff(o.yaw, o.tyaw) * k;
      o.walk += Math.hypot(o.x - ox, o.z - oz); o.flash -= dt;
      placeModel(o, Math.hypot(o.x - ox, o.z - oz) / Math.max(dt, 0.001));
    });
    bots.forEach(function (b) {
      var ox = b.x, oz = b.z;
      if (b.dead) { b.dead += dt; deathPose(b); b.m.blob.visible = false; b.m.chute.visible = false; return; }
      if (b.inPlane) { b.m.root.visible = false; b.m.blob.visible = false; b.m.chute.visible = false; b.x = b.tx; b.y = b.ty; b.z = b.tz; return; } // ainda no avião
      b.x = lerp(b.x, b.tx, k); b.y = lerp(b.y, b.ty, k); b.z = lerp(b.z, b.tz, k); b.yaw += angDiff(b.yaw, b.tyaw) * k; b.flash -= dt; b.flinch = Math.max(0, (b.flinch || 0) - dt);
      b.walk += Math.hypot(b.x - ox, b.z - oz);
      poseBot(b, Math.hypot(b.x - ox, b.z - oz) / Math.max(dt, 0.001), dt);
    });
  }

  // ======================================================================
  // Som
  // ======================================================================
  var A = P.Audio;
  function musicWanted() { return G.st !== 'play' ? 'menu' : (zone.phase >= PHASES.length - 2 && zone.shrinking) || zone.done ? 'final' : fightT > 0 ? 'fight' : 'calm'; }
  function audio() { var c = A.init(); if (c) A.musicMode(musicWanted()); return c; }
  // ======================================================================
  // Progressão: nível do jogador e maestria das armas (guardado neste aparelho)
  // ======================================================================
  var SKILLS = [
    [2, 'reload', 'Recarga ágil', 'recarrega 10% mais rápido'],
    [3, 'steady', 'Mão firme', 'a arma treme 15% menos'],
    [4, 'legs', 'Pernas fortes', 'corre 6% mais rápido'],
    [5, 'assist', 'Olho de águia', 'mais ajuda de mira'],
    [6, 'gren1', 'Granadeiro', 'começa com 1 granada'],
    [8, 'medic', 'Médico de campo', 'levanta colegas e se cura mais rápido'],
    [10, 'armor', 'Couraça', 'o colete segura 8% a mais'],
    [12, 'head', 'Atirador de elite', 'tiro na cabeça tira mais vida'],
    [15, 'vet', 'Veterano', 'começa com 2 granadas e recarrega ainda mais rápido']
  ];
  var MASTERY = [0, 5, 15, 30, 50];
  function progKey(id) { return 'pdb-prog-' + id; }
  function loadProg(id) {
    var o = {}; try { o = JSON.parse(P.store.get(progKey(id)) || '{}') || {}; } catch (e) { o = {}; }
    var pr = { xp: P.num(o.xp, 0, 1e8, 0), w: (o.w && typeof o.w === 'object') ? o.w : {}, s: (o.s && typeof o.s === 'object') ? o.s : {}, u: Array.isArray(o.u) ? o.u.filter(function (x) { return typeof x === 'string'; }) : [], done: Array.isArray(o.done) ? o.done.filter(function (x) { return typeof x === 'string'; }) : [], n: typeof o.n === 'string' ? P.cleanName(o.n) : '' };
    pr.lo = ARS.cleanLo(o.lo, pr); ARS.check(pr); return pr;
  }
  function saveProg(p) { if (p.prog && p.src !== 'net' && p.src !== 'other') { if (p.name && p.src !== 'key') p.prog.n = p.name; P.store.set(progKey(p.id), JSON.stringify(p.prog)); var L = profIds(); if (L.indexOf(p.id) < 0 && p.src !== 'key') { L.push(p.id); P.store.set('pdb-profiles', JSON.stringify(L.slice(-12))); } } }
  function profIds() { try { var a = JSON.parse(P.store.get('pdb-profiles') || '[]'); return Array.isArray(a) ? a.filter(function (x) { return typeof x === 'string' && /^[a-z0-9]{8}$/.test(x); }) : []; } catch (e) { return []; } }
  // desafios: conta o que a pessoa fez e avisa quando cumpre um
  function stat(p, k, n) { if (!p || !p.prog || p.src === 'net' || p.src === 'other') return; p.prog.s[k] = (+p.prog.s[k] || 0) + (n || 1); var b = levelOf(p.prog.xp); chalCheck(p); levelUp(p, b); saveProg(p); }
  function chalCheck(p) {
    ARS.check(p.prog).forEach(function (c) {
      p.prog.xp += c.xp; p.xpMatch = (p.xpMatch || 0) + c.xp;
      p.chalPop = { t: 5, txt: c.t, rw: c.r.map(ARS.rewardName).join(' + ') + ' + ' + c.xp + ' XP' };
      toast(p.name + ': desafio cumprido! ' + c.t + '. Ganhou ' + c.r.map(ARS.rewardName).join(' + ') + '. Equipe no Arsenal.', 5); A.levelUp();
    });
  }
  function levelUp(p, before) { var after = levelOf(p.prog.xp); p.lv = after; if (after > before) { var sk = SKILLS.filter(function (s) { return s[0] === after; })[0]; toast(p.name + ' chegou ao nível ' + after + (sk ? ': ' + sk[2] + ', ' + sk[3] : ''), 4);
    var r0 = PDB.rankIdx(before), r1 = PDB.rankIdx(after); if (r1 > r0) { p.promo = { idx: r1, t: 0 }; A.promote(); } else A.levelUp(); } }
  // promoção: distintivo grande no meio da tela, com raios girando e o nome da patente
  function drawPromo(g, p, vx, vy, vw, vh, u, dt) {
    var pr = p.promo; if (!pr) return; pr.t += dt; if (pr.t > 3.6) { p.promo = null; return; }
    var k = Math.min(1, pr.t / 0.45), out = pr.t > 3.0 ? 1 - (pr.t - 3.0) / 0.6 : 1, e = 1 - Math.pow(1 - k, 3), bounce = 1 + Math.sin(Math.min(1, pr.t / 0.7) * Math.PI) * 0.12;
    var cx = vx + vw / 2, cy = vy + vh * 0.4, R = Math.min(vw, vh) * 0.13 * e * bounce;
    g.save(); g.globalAlpha = out;
    g.translate(cx, cy); g.rotate(pr.t * 0.6); g.fillStyle = 'rgba(255,207,74,.18)';
    for (var i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(R * 2.6, -R * 0.22); g.lineTo(R * 2.6, R * 0.22); g.closePath(); g.fill(); }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = out;
    PDB.drawRank(g, pr.idx, cx, cy, R);
    if (pr.t > 0.35) { var ty = cy + R * 1.35; txt('PROMOVIDO!', cx, ty, 22 * u, '#ffcf4a', 'center', true); txt(PDB.RANKS[pr.idx][0].toUpperCase(), cx, ty + 30 * u, 34 * u, '#fff', 'center', true); }
    g.restore();
  }
  // abate: HEADSHOT, XP, contagem para os desafios e aviso na tela
  function killFx(by, nm, head, how, dist) {
    var wk = how === 'gren' || how === 'veh' ? null : (by.lastWith || weapon(by)), xp = head ? 150 : 100;
    var rev = !!(by.nemesis && nm === by.nemesis); if (rev) { xp += 150; by.nemesis = null; } // vingança: abateu quem te abateu
    by.killMark = rev ? 2.2 : 1.6; by.killInfo = { nm: nm, hs: !!head, xp: xp, how: how || '', rev: rev }; if (head) A.head();
    if (by.prog && by.src !== 'net' && by.src !== 'other') {
      var S = by.prog.s, inc = function (k) { S[k] = (+S[k] || 0) + 1; };
      inc('k'); if (head) { inc('hs'); if (wk && WEAPONS[wk]) inc('hs_' + wk); }
      if (dist > 50) inc('far'); if (how === 'gren') inc('gren'); if (how === 'veh') inc('veh'); if (how === 'mel' || (wk && String(wk).indexOf('m_') === 0)) inc('mel');
    }
    gainXP(by, xp, wk);
  }
  function levelOf(xp) { return Math.min(30, Math.floor(Math.sqrt(xp / 250)) + 1); }
  function xpFor(l) { return 250 * (l - 1) * (l - 1); }
  function hasSkill(p, k) { var L = levelOf(p.prog ? p.prog.xp : 0); return SKILLS.some(function (s) { return s[1] === k && L >= s[0]; }); }
  function skill(p, what) {
    if (!p || !p.prog) return what === 'armor' || what === 'gren' ? 0 : what === 'head' ? 1.8 : 1;
    if (what === 'reload') return (hasSkill(p, 'reload') ? 0.9 : 1) * (hasSkill(p, 'vet') ? 0.9 : 1);
    if (what === 'spread') return hasSkill(p, 'steady') ? 0.85 : 1;
    if (what === 'speed') return hasSkill(p, 'legs') ? 1.06 : 1;
    if (what === 'assist') return hasSkill(p, 'assist') ? 1.5 : 1;
    if (what === 'revive') return hasSkill(p, 'medic') ? 1.4 : 1;
    if (what === 'heal') return hasSkill(p, 'medic') ? 1.25 : 1;
    if (what === 'armor') return hasSkill(p, 'armor') ? 0.08 : 0;
    if (what === 'head') return hasSkill(p, 'head') ? 2.1 : 1.8;
    if (what === 'gren') return hasSkill(p, 'vet') ? 2 : hasSkill(p, 'gren1') ? 1 : 0;
    return 1;
  }
  function wName(k) { return WEAPONS[k] ? WEAPONS[k].name : MELEE[String(k).slice(2)] ? MELEE[String(k).slice(2)].name : k; }
  function curRar(p) { return RAR[(p.rar && p.rar[p.cur]) || 0]; }
  function magSize(p, wk) { var sl = p && p.w ? (p.w[p.cur] === wk ? p.cur : p.w[0] === wk ? 0 : p.w[1] === wk ? 1 : -1) : -1, r = sl >= 0 && p.rar ? RAR[p.rar[sl] || 0].mag : 0, ex = sl >= 0 && p.att && p.att[sl] && p.att[sl].mag ? 0.2 : 0; return Math.round(WEAPONS[wk].mag * ((wMastery(p, wk) >= 3 ? 1.3 : 1) + r + ex)); }
  function wMastery(p, wk) { var k = p && p.prog && p.prog.w[wk] ? p.prog.w[wk] : 0, l = 0; for (var i = 1; i < MASTERY.length; i++) if (k >= MASTERY[i]) l = i; return l; }
  function gainXP(p, xp, wk) {
    if (!p || !p.prog || p.src === 'net' || p.src === 'other') return;
    var before = levelOf(p.prog.xp), mb = wk ? wMastery(p, wk) : 0;
    p.prog.xp += xp; p.xpMatch = (p.xpMatch || 0) + xp;
    if (wk) {
      p.prog.w[wk] = (p.prog.w[wk] || 0) + 1;
      var ma = wMastery(p, wk);
      if (ma > mb) { var melee = String(wk).indexOf('m_') === 0; toast(p.name + ': ' + wName(wk) + ' subiu para o nível ' + ma + (melee ? (ma >= 2 ? ' (golpe mais forte)' : '') : ma === 2 ? ' (mira laser liberada)' : ma === 3 ? ' (pente maior)' : ma === 4 ? ' (pintura dourada)' : ''), 3); setGun(p); A.levelUp(); }
    }
    chalCheck(p); levelUp(p, before);
    saveProg(p);
  }
  function padArs(p, e) { e.ws = [p.w[0] || '', p.w[1] || '', p.melee || 'faca', curSlot(p), p.gtype === 'smoke' ? 'smoke' : 'gren', p.gtype === 'smoke' ? (p.smk || 0) : (p.gren || 0), 0, 0, (p.gren || 0) + (p.smk || 0)]; if (p.arsOpen && p.prog) e.ars = { n: p.name, lv: p.lv, xp: p.prog.xp, w: p.prog.w, s: p.prog.s, u: p.prog.u, done: p.prog.done, lo: p.prog.lo }; e.tm = p.team; return e; }
  // Arsenal neste aparelho (menu da TV, notebook ou "cada um no seu aparelho"); Tab abre e fecha na partida
  function arsOpen() { var r = document.getElementById('ars'); return !!(r && !r.hidden); }
  function openArsenal(pid) {
    var me = G.tv ? null : devPlayer(), ids = profIds().slice();
    if (!G.tv && ids.indexOf(G.myId) < 0) ids.unshift(G.myId);
    players.forEach(function (q) { if (q && q.src !== 'net' && q.src !== 'other' && q.src !== 'key' && ids.indexOf(q.id) < 0) ids.push(q.id); });
    if (!ids.length) ids = [G.myId];
    pid = pid || (me ? me.id : ids[ids.length - 1]);
    var live = players.filter(function (q) { return q && q.id === pid && q.prog; })[0], pr = live ? live.prog : loadProg(pid);
    var profiles = ids.map(function (id) { var q = players.filter(function (x) { return x && x.id === id; })[0]; return { id: id, name: (q && q.name) || loadProg(id).n || (id === G.myId ? (G.name || 'Este aparelho') : 'Jogador') }; });
    var nm = (live && live.name) || pr.n || (pid === G.myId ? G.name : '') || 'Jogador';
    ARS.ui({ name: nm, lv: levelOf(pr.xp), prog: pr, lo: pr.lo, profiles: G.tv ? profiles : null, pid: pid, inMatch: G.st === 'play' && G.role !== 'menu', kbd: !G.touch }, {
      change: function (lo) { pr.lo = lo; if (A.buy) A.buy(); if (live) { saveProg(live); if (G.st === 'play') applyBuilds(live); } else P.store.set(progKey(pid), JSON.stringify(pr)); A.ui(); },
      close: function () { focusFirst(); },
      snap: function () { if (A.snap) A.snap(); },
      profile: function (id) { openArsenal(id); }
    });
  }
  function wonBy(p, win) { if (!win) return false; if (G.mode === 'sq') return G.winTeam === undefined || G.winTeam === p.team; if (versus() && !isArena() && G.winner) return G.winner === p.name; return true; }
  function awardEnd(win) {
    players.forEach(function (p) { if (p && p.src !== 'net' && p.src !== 'other') { if (wonBy(p, win)) stat(p, 'win'); gainXP(p, (win ? 500 : 100) + Math.round(G.t)); } });
    showEnd();
  }

  // ======================================================================
  // Granadas
  // ======================================================================
  var grenades = [], gtSeq = 0, hostGt = [], seenGt = {};
  var grenGeo = new THREE.IcosahedronGeometry(0.11, 0), grenMat = new THREE.MeshLambertMaterial({ color: 0x4f6a35 });
  var blasts = [];
  for (var bi2 = 0; bi2 < 6; bi2++) { var bm2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffa23a, transparent: true, opacity: 0, fog: false, depthWrite: false })); bm2.visible = false; scene.add(bm2); blasts.push({ m: bm2, t: 0 }); }
  var blastIx = 0;
  // explosão caprichada: clarão branco, bola de fogo, coluna de fumaça escura e marca queimada no chão (tudo pré-criado: sem travar na 1ª explosão)
  var flashes = [], puffs = [], scorches = [], fires = [], fxIx = 0;
  (function () {
    var fg = new THREE.IcosahedronGeometry(1, 1), sg = new THREE.CircleGeometry(1, 14); sg.rotateX(-Math.PI / 2);
    var pmat = function () { return new THREE.SpriteMaterial({ map: smokeTex2, color: 0x3a342c, transparent: true, depthWrite: false, opacity: 0, fog: true }); };
    for (var i = 0; i < 6; i++) {
      var f = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0, fog: false, depthWrite: false })); f.visible = false; scene.add(f); flashes.push({ m: f, t: 0 });
      var sc = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x14110d, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); sc.visible = false; scene.add(sc); scorches.push({ m: sc, t: 0 });
    }
    for (var k2 = 0; k2 < 24; k2++) { var fs = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex2, color: 0xffa040, transparent: true, depthWrite: false, opacity: 0, blending: THREE.AdditiveBlending, fog: false })); fs.visible = false; scene.add(fs); fires.push({ s: fs, t: 0, life: 1, vx: 0, vy: 0, vz: 0 }); }
    for (var j = 0; j < 30; j++) { var ps = new THREE.Sprite(pmat()); ps.visible = false; scene.add(ps); puffs.push({ s: ps, t: 0, life: 1, vx: 0, vy: 0, vz: 0 }); }
  })();
  function blastFx(x, y, z) {
    var low = gfx.preset === 'baixo', f = flashes[fxIx % flashes.length], sc = scorches[fxIx % scorches.length]; fxIx++;
    f.m.position.set(x, y + 0.4, z); f.m.visible = true; f.t = 0.12;
    sc.m.position.set(x, W.floorAt(x, z, y + 1) + 0.03, z); sc.m.scale.setScalar(2.2 + rnd() * 0.6); sc.m.visible = true; sc.t = 25;
    var nf = low ? 5 : 9;
    for (var j = 0; j < nf; j++) { var fq = fires[(fxIx * 9 + j) % fires.length], fa = rnd() * 6.28, fsp = 1 + rnd() * 3; fq.s.position.set(x, y + 0.4 + rnd() * 0.4, z); fq.vx = Math.cos(fa) * fsp; fq.vz = Math.sin(fa) * fsp; fq.vy = 0.8 + rnd() * 2.5; fq.life = fq.t = 0.35 + rnd() * 0.3; fq.s.visible = true; fq.s.material.color.setHex(rnd() < 0.5 ? 0xffb050 : 0xff6a20); }
    var n = low ? 6 : 12;
    for (var i = 0; i < n; i++) { var q = puffs[(fxIx * 7 + i) % puffs.length], a = rnd() * 6.28, sp = 0.6 + rnd() * 1.6; q.s.position.set(x + Math.cos(a) * 0.6, y + 0.5 + rnd(), z + Math.sin(a) * 0.6); q.vx = Math.cos(a) * sp; q.vz = Math.sin(a) * sp; q.vy = 1.4 + rnd() * 2.2; q.life = q.t = 2.2 + rnd() * 1.6; q.s.visible = true; q.s.scale.setScalar(1.5); }
  }
  function updateBlastFx(dt) {
    fires.forEach(function (q) { if (q.t > 0) { q.t -= dt; var k = 1 - q.t / q.life; q.s.position.x += q.vx * dt; q.s.position.y += q.vy * dt; q.s.position.z += q.vz * dt; q.s.scale.setScalar(1.2 + k * 2.6); q.s.material.opacity = 0.95 * (1 - k); if (q.t <= 0) q.s.visible = false; } });
    flashes.forEach(function (f) { if (f.t > 0) { f.t -= dt; var k = 1 - f.t / 0.12; f.m.scale.setScalar(1 + k * 3.5); f.m.material.opacity = Math.max(0, 0.85 * (1 - k)); if (f.t <= 0) f.m.visible = false; } });
    scorches.forEach(function (c) { if (c.t > 0) { c.t -= dt; c.m.material.opacity = Math.min(0.55, c.t / 6); if (c.t <= 0) c.m.visible = false; } });
    puffs.forEach(function (q) { if (q.t > 0) { q.t -= dt; var k = 1 - q.t / q.life; q.s.position.x += q.vx * dt; q.s.position.y += q.vy * dt; q.s.position.z += q.vz * dt; q.vx *= 0.97; q.vz *= 0.97; q.s.scale.setScalar(1.5 + k * 4.5); q.s.material.opacity = Math.min(0.8, k * 6) * (1 - k); if (q.t <= 0) q.s.visible = false; } });
  }
  function throwGrenade(p) {
    if (p.state !== 'alive') return;
    var smoke = p.gtype === 'smoke';
    if (smoke ? !p.smk : !p.gren) {
      toast(smoke ? 'Sem granada de fumaça' + (p.gren ? ' (troque para a explosiva)' : '') : 'Sem granada explosiva' + (p.smk ? ' (troque para a fumaça)' : ''), 1.6); A.dry(); return; // nunca joga a outra sem avisar (a fumaça virava explosiva e feria)
    }
    if (smoke) p.smk--; else p.gren--; A.pin(); say(p, smoke ? 'v-fumaca' : 'v-granada', 3);
    var cp = Math.cos(p.pitch), dx = -Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch) + 0.32, dz = -Math.cos(p.yaw) * cp, sp = 8 + 14 * (p.gpow === undefined ? 0.5 : p.gpow);
    var x = p.x + dx * 0.5, y = p.y + p.eye - 0.15, z = p.z + dz * 0.5;
    spawnGrenade(x, y, z, dx * sp, dy * sp, dz * sp, p, true, smoke ? 1 : 0);
    var row = [q10(x), q10(y), q10(z), q10(dx * sp), q10(dy * sp), q10(dz * sp), smoke ? 1 : 0];
    if (G.role === 'client') net.gt.push([++net.gseq].concat(row));
    else hostGt.push(['h' + (++gtSeq)].concat(row));
    if (hostGt.length > 8) hostGt.shift();
  }
  var smokeGMat = new THREE.MeshLambertMaterial({ color: 0x9a9d9f });
  // previsão da granada: arco vermelho e marca onde cai, enquanto o jogador segura para jogar
  var ARC_N = 40, arcs = {};
  function arcFor(p) {
    var a = arcs[p.slot]; if (a) return a;
    var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_N * 3), 3));
    var line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xff3a2a, depthTest: false, transparent: true, opacity: 0.9 }));
    line.renderOrder = 5; line.frustumCulled = false;
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.85, 20), new THREE.MeshBasicMaterial({ color: 0xff3a2a, side: THREE.DoubleSide, depthTest: false, transparent: true, opacity: 0.85 }));
    ring.rotation.x = -Math.PI / 2; ring.renderOrder = 5;
    var dots = [], dg = new THREE.SphereGeometry(0.09, 6, 4), dm = new THREE.MeshBasicMaterial({ color: 0xff2a1a, depthTest: false });
    for (var i = 0; i < ARC_N; i += 2) { var d = new THREE.Mesh(dg, dm); d.renderOrder = 6; d.frustumCulled = false; scene.add(d); dots.push(d); }
    scene.add(line); scene.add(ring); a = arcs[p.slot] = { line: line, ring: ring, dots: dots }; return a;
  }
  function updateArcs() {
    players.forEach(function (p) {
      if (!p) return; var show = p.src !== 'net' && p.src !== 'other' && p.state === 'alive' && !p.veh && !!p.in && !!p.in.gaim && (p.gren || p.smk);
      var a = arcs[p.slot]; if (!show) { if (a) { a.line.visible = false; a.ring.visible = false; a.dots.forEach(function (d) { d.visible = false; }); } return; }
      a = arcFor(p);
      var cp = Math.cos(p.pitch), dx = -Math.sin(p.yaw) * cp, dy = Math.sin(p.pitch) + 0.32, dz = -Math.cos(p.yaw) * cp, sp = 8 + 14 * (p.gpow === undefined ? 0.5 : p.gpow);
      var x = p.x + dx * 0.5, y = p.y + p.eye - 0.15, z = p.z + dz * 0.5, vx = dx * sp, vy = dy * sp, vz = dz * sp, pos = a.line.geometry.attributes.position.array, n = 0, end = null, st = 0.05;
      for (var i = 0; i < ARC_N; i++) {
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; n = i + 1;
        if (end) { pos[i * 3] = end.x; pos[i * 3 + 1] = end.y; pos[i * 3 + 2] = end.z; continue; }
        vy -= 18 * st; var nx = x + vx * st, ny = y + vy * st, nz = z + vz * st;
        var gy = W.floorAt(nx, nz, ny + 0.5);
        if (ny <= gy + 0.1) { end = { x: nx, y: gy + 0.06, z: nz }; } else { x = nx; y = ny; z = nz; }
      }
      if (!end) end = { x: x, y: W.floorAt(x, z, y + 0.5) + 0.06, z: z };
      a.line.geometry.attributes.position.needsUpdate = true; a.line.visible = true;
      a.ring.position.set(end.x, end.y, end.z); a.ring.visible = true;
      a.dots.forEach(function (d, k) { var i3 = k * 2 * 3; d.position.set(pos[i3], pos[i3 + 1], pos[i3 + 2]); d.visible = k >= 2 && k * 2 < n; });
    });
  }
  function spawnGrenade(x, y, z, vx, vy, vz, owner, live, type) {
    var m = new THREE.Mesh(grenGeo, type ? smokeGMat : grenMat); m.position.set(x, y, z); scene.add(m);
    grenades.push({ x: x, y: y, z: z, vx: vx, vy: vy, vz: vz, t: type ? 1.8 : 2.3, owner: owner, live: live, m: m, type: type ? 1 : 0 });
  }
  // ---- foguetes das bazucas ----
  var rockets = [], rocketGeo = null, rocketMat = null;
  function spawnRocket(x, y, z, dx, dy, dz, owner, guided, live) {
    if (!rocketGeo) { var bb = new W.Builder(), c1 = cyl(0.06, 0.06, 0.5, 6); c1.rotateX(Math.PI / 2); bb.addGeo(c1, mat(0, 0, 0), '#4f5a34'); var c2 = new THREE.ConeGeometry(0.06, 0.18, 6); c2.rotateX(-Math.PI / 2); bb.addGeo(c2, mat(0, 0, -0.34), '#8a2a20'); bb.addGeo(B, mat(0, 0, 0.22, 0, 0.22, 0.02, 0.1), '#2b2e31'); bb.addGeo(B, mat(0, 0, 0.22, 0, 0.02, 0.22, 0.1), '#2b2e31'); rocketGeo = bb.geometry(); rocketMat = new THREE.MeshBasicMaterial({ color: 0xffb04a, fog: false }); }
    var l = Math.hypot(dx, dy, dz) || 1, m = new THREE.Mesh(rocketGeo, flatMat), fl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), rocketMat); fl.position.z = 0.34; m.add(fl); scene.add(m);
    rockets.push({ x: x, y: y, z: z, dx: dx / l, dy: dy / l, dz: dz / l, owner: owner, guided: guided, live: live, t: 0, m: m, tr: 0 });
    A.rocket(nearestLocal(x, z));
  }
  function rocketBoom(r) {
    explode({ x: r.x, y: r.y, z: r.z, live: r.live, owner: r.owner, type: 0, rocket: 1 });
    if (G.role !== 'client') vehicles.forEach(function (v) { if (v.dead) return; var d = Math.hypot(v.x - r.x, v.y + (v.t === 'heli' ? 1.6 : 0.8) - r.y, v.z - r.z); if (d < 6) damageVehicle(v, v.t === 'heli' ? 540 * (1 - d / 9) : 520 * (1 - d / 7)); }); // helicóptero: dois foguetes derrubam; tiro comum precisa de muitos acertos
    scene.remove(r.m);
  }
  function updateRockets(dt) {
    for (var i = rockets.length - 1; i >= 0; i--) {
      var r = rockets[i]; r.t += dt;
      if (r.guided && r.owner && r.owner.state === 'alive') { // guiada: vira na direção de onde o dono está mirando
        var o = r.owner, tx, ty, tz;
        if (o.yaw !== undefined && o.pitch !== undefined && !o.ai) { var cpp = Math.cos(o.pitch), vx = -Math.sin(o.yaw) * cpp, vy = Math.sin(o.pitch), vz = -Math.cos(o.yaw) * cpp, oy2 = o.y + (o.eye || 1.6), hit = W.ray(o.x, oy2, o.z, vx, vy, vz, 140); tx = o.x + vx * hit.t; ty = oy2 + vy * hit.t; tz = o.z + vz * hit.t; }
        else if (o.target) { tx = o.target.x; ty = o.target.y + 1; tz = o.target.z; }
        if (tx !== undefined) { var ax = tx - r.x, ay = ty - r.y, az = tz - r.z, al = Math.hypot(ax, ay, az) || 1, k = Math.min(1, 2.4 * dt); r.dx += (ax / al - r.dx) * k; r.dy += (ay / al - r.dy) * k; r.dz += (az / al - r.dz) * k; var nl = Math.hypot(r.dx, r.dy, r.dz) || 1; r.dx /= nl; r.dy /= nl; r.dz /= nl; }
      }
      var sp = (r.guided ? 26 : 34) * dt, hitW = W.ray(r.x, r.y, r.z, r.dx, r.dy, r.dz, sp + 0.3), boom = hitW.t < sp + 0.3 || r.t > 5;
      var nx = r.x + r.dx * Math.min(sp, hitW.t), ny = r.y + r.dy * Math.min(sp, hitW.t), nz = r.z + r.dz * Math.min(sp, hitW.t);
      if (!boom && r.t > 0.08) {
        bots.forEach(function (b) { if (!boom && !b.dead && Math.hypot(b.x - nx, b.y + 1 - ny, b.z - nz) < 1.1) boom = true; });
        players.forEach(function (q) { if (!boom && q && q !== r.owner && isGroundState(q.state) && Math.hypot(q.x - nx, q.y + 1 - ny, q.z - nz) < 1.1) boom = true; });
        vehicles.forEach(function (v) { if (boom || v.dead || (r.owner && r.owner.veh === v)) return; var hv = v.t === 'heli'; if (Math.hypot(v.x - nx, v.y + (hv ? 1.6 : 0.9) - ny, v.z - nz) < (hv ? 3.0 : 2.2)) boom = true; });
      }
      r.x = nx; r.y = ny; r.z = nz; r.m.position.set(nx, ny, nz); r.m.lookAt(nx - r.dx, ny - r.dy, nz - r.dz);
      r.tr -= dt; if (r.tr <= 0) { r.tr = gfx.preset === 'baixo' ? 0.06 : 0.03; burst(nx - r.dx * 0.4, ny - r.dy * 0.4, nz - r.dz * 0.4, 'dust', 1); }
      if (boom) { rocketBoom(r); rockets.splice(i, 1); }
    }
  }
  function updateGrenades(dt) {
    updateRockets(dt);
    for (var i = grenades.length - 1; i >= 0; i--) {
      var g = grenades[i];
      g.vy -= 18 * dt;
      var nx = g.x + g.vx * dt, ny = g.y + g.vy * dt, nz = g.z + g.vz * dt;
      var sp = Math.hypot(g.vx, g.vy, g.vz);
      if (sp > 0.5) {
        var r = W.ray(g.x, g.y, g.z, (nx - g.x) / (sp * dt), (ny - g.y) / (sp * dt), (nz - g.z) / (sp * dt), sp * dt + 0.1);
        if (r.hit) {
          var gy = W.ground(nx, nz);
          if (ny <= gy + 0.12) { g.vy = Math.abs(g.vy) * 0.35; ny = gy + 0.12; g.vx *= 0.6; g.vz *= 0.6; }
          else { g.vx *= -0.4; g.vz *= -0.4; nx = g.x; nz = g.z; }
          if (sp > 3) A.bounce(nearestLocal(g.x, g.z));
        }
      }
      var fl = W.floorAt(nx, nz, ny + 0.2);
      if (ny < fl + 0.1) { ny = fl + 0.1; g.vy = Math.abs(g.vy) * 0.3; g.vx *= 0.7; g.vz *= 0.7; }
      g.x = nx; g.y = ny; g.z = nz; g.m.position.set(nx, ny, nz); g.m.rotation.x += dt * 8;
      g.t -= dt;
      if (g.t <= 0) { explode(g); scene.remove(g.m); grenades.splice(i, 1); }
    }
    blasts.forEach(function (b) { if (b.t > 0) { b.t -= dt; var k = 1 - b.t / 0.35; b.m.scale.setScalar(0.6 + Math.sqrt(k) * 2.6); b.m.material.opacity = Math.max(0, 0.9 * (1 - k)); b.m.material.color.setRGB(1, 0.75 - k * 0.45, 0.3 - k * 0.25); if (b.t <= 0) b.m.visible = false; } });
    updateBlastFx(dt);
  }
  function explode(g) { lifeAlarm(g.x, g.z, true);
    if (g.type) { addSmokeCloud(g.x, W.floorAt(g.x, g.z, g.y + 0.5), g.z); A.gasBreath(1.4); burst(g.x, g.y + 0.2, g.z, 'dust', 10); return; }
    var b = blasts[blastIx++ % blasts.length]; b.m.position.set(g.x, g.y + 0.3, g.z); b.m.visible = true; b.t = 0.35;
    burst(g.x, g.y + 0.3, g.z, 'spark', gfx.preset === 'baixo' ? 22 : 34); burst(g.x, g.y + 0.2, g.z, 'dust', gfx.preset === 'baixo' ? 16 : 26); blastFx(g.x, g.y, g.z);
    var near = nearestLocal(g.x, g.z); A.explosion(near);
    locals().forEach(function (p) { var d = Math.hypot(p.x - g.x, p.z - g.z); if (d < 24) p.shake = Math.max(p.shake, 1.35 * (1 - d / 24)); });
    if (!g.live) return;
    var R = 6.5;
    var byBot = g.owner && bots.indexOf(g.owner) >= 0;
    if (byBot) players.forEach(function (o) { // granada de bot fere os jogadores
      if (!o || o.state !== 'alive' || o.veh) return;
      var d = Math.hypot(o.x - g.x, o.y + 0.9 - g.y, o.z - g.z);
      if (d > R || !W.los(g.x, g.y + 0.3, g.z, o.x, o.y + 1, o.z)) return;
      damagePlayer(o, 110 * (1 - d / R) + 12, g.owner);
    });
    bots.forEach(function (bt) {
      if (bt.dead || byBot) return;
      var d = Math.hypot(bt.x - g.x, bt.y + 0.9 - g.y, bt.z - g.z);
      if (d > R || !W.los(g.x, g.y + 0.3, g.z, bt.x, bt.y + 1, bt.z)) return;
      var dmg = 150 * (1 - d / R) + 20;
      if (G.role === 'client') net.hs.push([++net.hseq, bt.i, Math.round(dmg)]);
      else damageBot(bt, dmg, g.owner, false, 'gren');
    });
    if (versus() && g.owner) players.forEach(function (o) {
      if (!foe(g.owner, o) || o.state !== 'alive') return;
      var d = Math.hypot(o.x - g.x, o.y + 0.9 - g.y, o.z - g.z);
      if (d > R || !W.los(g.x, g.y + 0.3, g.z, o.x, o.y + 1, o.z)) return;
      hitPlayer(o, 150 * (1 - d / R) + 20, g.owner);
    });
    if (g.owner && g.owner.hitMark !== undefined) g.owner.hitMark = 0.2;
  }

  // ======================================================================
  // Clima: chuva com trovões (o anfitrião sorteia)
  // ======================================================================
  var rainMesh = (function () {
    var n = 1600, pos = new Float32Array(n * 6);
    for (var i = 0; i < n; i++) { var x = (rnd() - 0.5) * 44, y = rnd() * 26 - 6, z = (rnd() - 0.5) * 44; pos.set([x, y, z, x + 0.05, y - 0.55, z + 0.03], i * 6); }
    var g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb9c6d2, transparent: true, opacity: 0.5, fog: false }));
    m.frustumCulled = false; m.visible = false; scene.add(m); return m;
  })();
  var weather = { rain: false, lightT: 8, flash: 0, drop: 0 };
  var FOG_DRY = new THREE.Color(FOG), FOG_WET = new THREE.Color('#87939a');
  function setWeather(on) {
    weather.rain = !!on; rainMesh.visible = weather.rain;
    scene.fog.color.copy(on ? FOG_WET : FOG_DRY); scene.fog.near = on ? 24 : 38; scene.fog.far = on ? 95 : 125;
    sky.material.color.setScalar(on ? 0.62 : 1); clouds.material.color.setScalar(on ? 0.55 : 1);
    applyTod(true);
    A.setRain(on && G.st === 'play');
  }
  function updateWeather(dt) {
    if (!weather.rain) return;
    weather.drop = (weather.drop + dt * 22) % 26;
    weather.inT = (weather.inT || 0) - dt; if (weather.inT <= 0) { weather.inT = 0.5; var lp = locals().filter(function (q) { return isGroundState(q.state); })[0]; if (lp && A.rainIndoor) A.rainIndoor(W.ray(lp.x, lp.y + 1.9, lp.z, 0, 1, 0, 7).hit ? 1 : 0); } // dentro de casa: chuva abafada
    weather.lightT -= dt;
    if (weather.lightT <= 0) { weather.lightT = 8 + rnd() * 16; weather.flash = 0.18; A.thunder(40 + rnd() * 160); }
    if (weather.flash > 0) { weather.flash -= dt; if (weather.flash > 0) { hemi.intensity = 1.7; sky.material.color.setScalar(1.1); } else { sky.material.color.setScalar(0.62); applyTod(true); } }
  }

  // tipo de chão para o som dos passos
  function surface(p) {
    var g = W.ground(p.x, p.z), fl = W.floorAt(p.x, p.z, p.y + 0.1);
    if (g < W.WATER - 0.1) return 'water';
    if (fl > g + 0.08) return 'hard';
    if (W.isRoad(p.x, p.z)) return 'gravel';
    return 'grass';
  }
  var fightT = 0;
  // ======================================================================
  // Veículos: dá para dirigir e levar o time (quem vai de carona pode atirar)
  // ======================================================================
  var VT = {
    jipe: { name: 'Jipe', seats: 4, speed: 15, acc: 7, turn: 1.7, hp: 320, w: 2.0, l: 3.6, col: '#5d6b3f' },
    moto: { name: 'Moto', seats: 2, speed: 19, acc: 10, turn: 2.5, hp: 130, w: 0.7, l: 2.0, col: '#2f3134' },
    carro: { name: 'Carro', seats: 4, speed: 16, acc: 7, turn: 1.8, hp: 260, w: 1.9, l: 4.0, col: '#a33a2a' },
    caminhao: { name: 'Caminhão', seats: 4, speed: 12, acc: 4.5, turn: 1.15, hp: 600, w: 2.4, l: 6.0, col: '#4b5636' },
    quadri: { name: 'Quadriciclo', seats: 2, speed: 15, acc: 9, turn: 2.2, hp: 170, w: 1.3, l: 2.0, col: '#d0731a' },
    trator: { name: 'Trator', seats: 1, speed: 9, acc: 4, turn: 1.3, hp: 480, w: 1.8, l: 3.0, col: '#3f7a2a' },
    golfe: { name: 'Carrinho de golfe blindado', seats: 2, speed: 17, acc: 9, turn: 2.0, hp: 420, w: 1.4, l: 2.4, col: '#6d6a55' },
    heli: { name: 'Helicóptero', seats: 4, speed: 30, acc: 9, turn: 1.25, hp: 1000, w: 2.0, l: 7.0, col: '#4a5a3c', air: 1 }
  };
  var VLIST = ['jipe', 'moto', 'carro', 'caminhao', 'quadri', 'trator', 'golfe'];
  var vehicles = [];
  function vehGeo(t) {
    var k = 'veh_' + t; if (GEO[k]) return GEO[k];
    var b = new W.Builder(), V = VT[t], c = V.col, dk = '#2a2b24', gl = '#6f8a9a';
    function bx(x, y, z, w, h, d, col, rx, ry) { b.addGeo(B, mat(x, y, z, ry || 0, w, h, d, rx || 0), col); }
    var wheels = [];
    if (t === 'jipe') {
      bx(0, 0.75, 0, 1.9, 0.6, 3.5, c); bx(0, 1.1, -1.1, 1.8, 0.25, 1.2, c); bx(0, 1.45, -0.35, 1.8, 0.6, 0.06, gl, -0.2);
      bx(-0.85, 1.6, 0.6, 0.08, 0.9, 0.08, dk); bx(0.85, 1.6, 0.6, 0.08, 0.9, 0.08, dk); bx(0, 2.05, 0.6, 1.78, 0.08, 0.08, dk);
      bx(-0.45, 1.15, 0.5, 0.6, 0.35, 0.6, '#4a3a2a'); bx(0.45, 1.15, 0.5, 0.6, 0.35, 0.6, '#4a3a2a'); bx(0, 1.15, 1.3, 1.4, 0.35, 0.6, '#4a3a2a');
      var sp = cyl(0.38, 0.38, 0.25, 8); sp.rotateX(Math.PI / 2); b.addGeo(sp, mat(0, 1.0, 1.9), dk);
      bx(0, 0.75, -1.78, 1.6, 0.3, 0.1, '#c9b27a');
      bx(-0.62, 0.95, -1.77, 0.26, 0.2, 0.06, '#fff4c8'); bx(0.62, 0.95, -1.77, 0.26, 0.2, 0.06, '#fff4c8'); bx(0, 0.92, -1.77, 0.6, 0.3, 0.05, '#2b2b28'); // faróis e grade
      bx(-0.7, 0.85, 1.77, 0.2, 0.14, 0.05, '#c8281c'); bx(0.7, 0.85, 1.77, 0.2, 0.14, 0.05, '#c8281c'); bx(-1.0, 1.15, -0.45, 0.14, 0.12, 0.12, '#222'); bx(1.0, 1.15, -0.45, 0.14, 0.12, 0.12, '#222');
      wheels = [[-0.95, 0.42, -1.15], [0.95, 0.42, -1.15], [-0.95, 0.42, 1.15], [0.95, 0.42, 1.15]];
    } else if (t === 'moto') {
      bx(0, 0.75, 0, 0.3, 0.35, 1.3, c); bx(0, 0.98, 0.25, 0.32, 0.12, 0.6, '#1c1c1c'); bx(0, 0.95, -0.4, 0.4, 0.3, 0.4, '#c9b27a');
      bx(0, 1.25, -0.6, 0.7, 0.05, 0.05, '#888'); bx(0, 1.05, -0.65, 0.06, 0.45, 0.06, '#888', 0.3);
      wheels = [[0, 0.36, -0.75], [0, 0.36, 0.75]];
    } else if (t === 'carro') {
      bx(0, 0.65, 0, 1.85, 0.5, 3.9, c); bx(0, 1.15, 0.2, 1.65, 0.55, 2.0, c); bx(0, 1.15, -0.82, 1.6, 0.5, 0.06, gl, 0.45); bx(0, 1.15, 1.2, 1.6, 0.45, 0.06, gl, -0.4);
      bx(-0.84, 1.18, 0.2, 0.04, 0.4, 1.6, gl); bx(0.84, 1.18, 0.2, 0.04, 0.4, 1.6, gl);
      bx(0, 0.62, -1.97, 0.9, 0.22, 0.05, '#2b2b28'); bx(-0.62, 0.74, -1.97, 0.38, 0.14, 0.06, '#fff4c8'); bx(0.62, 0.74, -1.97, 0.38, 0.14, 0.06, '#fff4c8'); // grade e faróis
      bx(-0.62, 0.76, 1.97, 0.36, 0.13, 0.06, '#c8281c'); bx(0.62, 0.76, 1.97, 0.36, 0.13, 0.06, '#c8281c'); bx(0, 0.42, 2.0, 1.86, 0.16, 0.12, '#3a3a38'); bx(0, 0.42, -2.0, 1.86, 0.16, 0.12, '#3a3a38'); // lanternas e para-choques
      bx(-0.94, 0.65, 0.05, 0.03, 0.42, 0.04, shade(c, 0.65)); bx(0.94, 0.65, 0.05, 0.03, 0.42, 0.04, shade(c, 0.65)); bx(-0.98, 1.0, -0.75, 0.14, 0.1, 0.12, '#222'); bx(0.98, 1.0, -0.75, 0.14, 0.1, 0.12, '#222'); // portas e retrovisores
      bx(0, 0.92, 1.4, 0.3, 0.1, 0.02, '#e8e4d0'); // placa
      wheels = [[-0.9, 0.38, -1.25], [0.9, 0.38, -1.25], [-0.9, 0.38, 1.25], [0.9, 0.38, 1.25]];
    } else if (t === 'caminhao') {
      bx(0, 1.0, 0, 2.3, 0.4, 5.9, dk); bx(0, 1.7, -2.2, 2.3, 1.5, 1.5, c); bx(0, 2.0, -2.97, 2.0, 0.6, 0.05, gl);
      bx(0, 1.55, 0.8, 2.3, 0.8, 4.0, c);
      bx(-0.8, 1.25, -2.97, 0.3, 0.2, 0.05, '#fff4c8'); bx(0.8, 1.25, -2.97, 0.3, 0.2, 0.05, '#fff4c8'); bx(0, 1.25, -2.97, 1.0, 0.35, 0.04, '#2b2b28'); bx(-1.2, 2.0, -2.5, 0.12, 0.3, 0.12, '#222'); bx(1.2, 2.0, -2.5, 0.12, 0.3, 0.12, '#222');
      var tarp = new THREE.CylinderGeometry(1.2, 1.2, 4.0, 6, 1, false, 0, Math.PI); tarp.rotateZ(Math.PI / 2); tarp.rotateY(Math.PI / 2);
      b.addGeo(tarp, mat(0, 1.95, 0.8, 0, 1, 0.8, 1), '#7a7a55');
      wheels = [[-1.1, 0.5, -2.2], [1.1, 0.5, -2.2], [-1.1, 0.5, 0.9], [1.1, 0.5, 0.9], [-1.1, 0.5, 2.1], [1.1, 0.5, 2.1]];
    } else if (t === 'quadri') {
      bx(0, 0.7, 0, 1.0, 0.35, 1.6, c); bx(0, 0.95, 0.25, 0.5, 0.15, 0.7, '#1c1c1c'); bx(0, 0.85, -0.65, 1.1, 0.15, 0.4, c);
      bx(0, 1.25, -0.45, 0.8, 0.05, 0.05, '#888'); bx(0, 1.05, -0.45, 0.06, 0.4, 0.06, '#888');
      wheels = [[-0.62, 0.38, -0.6], [0.62, 0.38, -0.6], [-0.62, 0.38, 0.6], [0.62, 0.38, 0.6]];
    } else if (t === 'trator') {
      bx(0, 1.0, -0.6, 0.9, 0.8, 1.8, c); bx(0, 1.9, 0.6, 1.2, 1.2, 1.1, c); bx(0, 2.6, 0.6, 1.4, 0.1, 1.3, '#c9b27a');
      bx(0, 1.9, 0.05, 1.1, 0.9, 0.05, gl); bx(0.3, 1.9, -1.2, 0.12, 0.9, 0.12, '#333');
      wheels = [[-0.85, 0.8, 0.7, 0.8, 0.5], [0.85, 0.8, 0.7, 0.8, 0.5], [-0.6, 0.4, -1.1], [0.6, 0.4, -1.1]];
    } else if (t === 'heli') { // helicóptero de transporte (frente para -z): cabine, bico envidraçado, cauda, esquis
      bx(0, 1.45, -0.5, 2.0, 1.5, 3.2, c); bx(0, 1.25, -2.45, 1.7, 1.1, 0.9, c); bx(0, 0.82, -2.95, 1.3, 0.35, 0.3, c);
      bx(0, 1.9, -2.15, 1.72, 0.62, 0.75, gl, 0.55); bx(0, 1.35, -2.92, 1.2, 0.5, 0.05, gl, -0.35);
      bx(-1.01, 1.85, -1.35, 0.04, 0.5, 1.0, gl); bx(1.01, 1.85, -1.35, 0.04, 0.5, 1.0, gl);
      bx(-1.02, 1.35, 0.35, 0.03, 1.05, 1.5, dk); bx(1.02, 1.35, 0.35, 0.03, 1.05, 1.5, dk); // portas laterais abertas (de onde o squad atira)
      bx(-1.03, 1.95, 0.35, 0.05, 0.08, 1.6, '#6b6f63'); bx(1.03, 1.95, 0.35, 0.05, 0.08, 1.6, '#6b6f63');
      bx(0, 2.42, -0.2, 1.3, 0.45, 2.0, '#3d4a31'); bx(-0.66, 2.35, 0.3, 0.06, 0.3, 0.5, '#222'); bx(0.66, 2.35, 0.3, 0.06, 0.3, 0.5, '#222');
      bx(0, 2.85, -0.2, 0.2, 0.45, 0.2, dk); bx(0, 3.08, -0.2, 0.5, 0.14, 0.5, dk);
      bx(0, 1.85, 3.2, 0.5, 0.5, 4.2, c); bx(0, 1.85, 1.4, 0.9, 0.8, 0.8, c); bx(0, 2.6, 5.2, 0.12, 1.4, 0.9, c, 0.25); bx(0, 1.95, 4.6, 1.8, 0.08, 0.5, c);
      bx(0, 1.62, 3.1, 0.52, 0.06, 3.8, '#c8b24a'); bx(-0.26, 1.88, 2.3, 0.02, 0.22, 0.6, '#e8e2c8'); bx(0.26, 1.88, 2.3, 0.02, 0.22, 0.6, '#e8e2c8');
      bx(-0.9, 0.12, -0.5, 0.12, 0.1, 4.0, dk); bx(0.9, 0.12, -0.5, 0.12, 0.1, 4.0, dk); bx(-0.9, 0.22, -2.52, 0.12, 0.1, 0.3, dk, -0.5); bx(0.9, 0.22, -2.52, 0.12, 0.1, 0.3, dk, -0.5);
      bx(-0.78, 0.45, -1.4, 0.08, 0.65, 0.08, dk, 0, 0); bx(0.78, 0.45, -1.4, 0.08, 0.65, 0.08, dk); bx(-0.78, 0.45, 0.6, 0.08, 0.65, 0.08, dk); bx(0.78, 0.45, 0.6, 0.08, 0.65, 0.08, dk);
      bx(-1.02, 1.0, -1.9, 0.05, 0.14, 0.14, '#ff3b30'); bx(1.02, 1.0, -1.9, 0.05, 0.14, 0.14, '#34c759'); bx(0, 2.15, 5.65, 0.1, 0.12, 0.12, '#f5f5f0');
      bx(0, 0.62, -0.5, 1.9, 0.08, 2.9, '#2f3529');
      wheels = [];
    } else { // golfe blindado
      bx(0, 0.6, 0, 1.3, 0.4, 2.3, c); bx(0, 1.1, 0.2, 1.2, 0.5, 1.2, '#5d6466'); bx(0, 1.85, 0.1, 1.4, 0.1, 1.8, '#5d6466');
      bx(-0.62, 1.4, -0.65, 0.08, 0.9, 0.08, '#444'); bx(0.62, 1.4, -0.65, 0.08, 0.9, 0.08, '#444'); bx(0, 1.25, -0.72, 1.2, 0.45, 0.06, '#5d6466');
      bx(0, 1.15, -0.73, 0.9, 0.12, 0.02, '#1a1a1a'); bx(0, 0.95, 1.05, 1.1, 0.35, 0.3, '#c9b58a');
      wheels = [[-0.65, 0.3, -0.75], [0.65, 0.3, -0.75], [-0.65, 0.3, 0.75], [0.65, 0.3, 0.75]];
    }
    GEO[k] = { body: b.geometry(), wheels: wheels };
    return GEO[k];
  }
  var wheelGeo = (function () { var g = new W.Builder(); var w = cyl(1, 1, 1, 8); w.rotateZ(Math.PI / 2); g.addGeo(w, mat(0, 0, 0), '#1e1f1c'); var h = cyl(0.5, 0.5, 1.05, 6); h.rotateZ(Math.PI / 2); g.addGeo(h, mat(0, 0, 0), '#6b6b62'); return g.geometry(); })();
  function makeVehicles(seed) {
    bots.forEach(function (b) { b.veh = null; b.seat = -1; });
    vehicles.forEach(function (v) { scene.remove(v.g); }); vehicles.length = 0;
    var r = P.mulberry(seed + 777), spots = [];
    var R0 = W.regions;
    spots.push([64 + 5, 64 + 12, 0], [30, 64 + 5, 1.57], [128 + 5, 128 + 22, 0], [128 - 22, 128 + 5, 1.57], [128 + 5, 128 - 40, 0], [180, 62 + 5, 1.57], [205, 62 - 2, 0], [196 + 18, 196 + 8, 0], [150, 196 + 5, 1.57], [84 + 12, 198 - 6, 0], [60 + 5, 150, 0], [128 + 5, 200, 0], [100, 128 + 5, 1.57], [170, 128 + 5, 1.57]);
    if (W.mapId === 'grande') { // mapa grande: os veículos do Vale em cada bloco do Vale, e os carros da cidade em Aquiraz
      var vs = spots.slice(); spots = [];
      (W.tiles || []).forEach(function (t) { if (t.g !== 'vale') return; vs.forEach(function (q) { var p2 = W.tilePoint(t, q[0], q[1]); spots.push([p2[0], p2[1], (q[2] || 0) + t.rot * Math.PI / 180, q[3]]); }); });
      var CTY2 = ['carro', 'carro', 'jipe', 'moto', 'carro', 'caminhao', 'carro', 'quadri', 'moto', 'carro', 'golfe'];
      (W.parkSpots || []).forEach(function (q, k) { if (k % 2 === 0) spots.push([q[0], q[1], q[2], CTY2[k % CTY2.length]]); });
      (W.heliSpots || []).forEach(function (q) { spots.push([q[0], q[1], 0.6, 'heli']); });
      (W.tiles || []).forEach(function (t) { if (t.g !== 'vale') return; var hp = W.tilePoint(t, 214, 58); spots.push([hp[0], hp[1], 0.6, 'heli']); });
    } else if (W.parkSpots) { // cidade: carros estacionados nas ruas e helicópteros nos estacionamentos
      var CTY = ['carro', 'carro', 'jipe', 'moto', 'carro', 'caminhao', 'carro', 'quadri', 'moto', 'carro', 'golfe'];
      spots = W.parkSpots.map(function (q, k) { return [q[0], q[1], q[2], CTY[k % CTY.length]]; });
      (W.heliSpots || []).forEach(function (q) { spots.push([q[0], q[1], 0.6, 'heli']); });
    } else {
    for (var j = 0; j < 2; j++) { var sp = W.openSpot(r, null, 0); spots.push([sp.x, sp.z, r() * 6.28]); }
    var RB = R0 && R0[2]; spots.push([RB ? RB.x + 18 : 214, RB ? RB.z - 4 : 58, 0.6, 'heli']);
    var sph = W.openSpot(r, null, 0); spots.push([sph.x, sph.z, r() * 6.28, 'heli']);
    }
    spots.forEach(function (s0, i) {
      var t = s0[3] || VLIST[i % VLIST.length], gm = vehGeo(t), grp = new THREE.Group();
      var body = new THREE.Mesh(gm.body, flatMat); body.castShadow = false; grp.add(body);
      var wh = gm.wheels.map(function (w) { var m = new THREE.Mesh(wheelGeo, flatMat); var rr = w[3] || (t === 'trator' ? 0.4 : t === 'caminhao' ? 0.5 : t === 'golfe' ? 0.3 : 0.38); m.scale.set(w[4] || (t === 'moto' ? 0.15 : 0.3), rr, rr); m.position.set(w[0], w[1], w[2]); grp.add(m); return m; });
      var sh = new THREE.Mesh(new THREE.PlaneGeometry(VT[t].w * 1.1, VT[t].l * 1.05), blobMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.04; grp.add(sh);
      scene.add(grp);
      var v = { id: i, t: t, x: clamp(s0[0], 6, W.SIZE - 6), z: clamp(s0[1], 6, W.SIZE - 6), yaw: s0[2], y: 0, speed: 0, hp: VT[t].hp, seats: [], g: grp, wheels: wh, roll: 0, dead: false, spin: 0, smoke: 0 };
      if (t === 'heli') { // rotores separados para girar
        var rot = new THREE.Group(); rot.position.set(0, 3.2, -0.2);
        var bl = new THREE.BoxGeometry(9.4, 0.05, 0.3); var b1 = new THREE.Mesh(bl, rotorMat), b2 = new THREE.Mesh(bl, rotorMat); b2.rotation.y = Math.PI / 2; rot.add(b1); rot.add(b2);
        var disc = new THREE.Mesh(new THREE.CircleGeometry(4.7, 20), rotorDiscMat); disc.rotation.x = -Math.PI / 2; disc.visible = false; rot.add(disc);
        var tr = new THREE.Group(); tr.position.set(0.18, 2.65, 5.45);
        var tb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.4, 0.16), rotorMat), tb2 = tb.clone(); tb2.rotation.x = Math.PI / 2; tr.add(tb); tr.add(tb2);
        grp.add(rot); grp.add(tr); v.rot = rot; v.trot = tr; v.disc = disc; v.sh = sh; v.rpm = 0; v.rs = 0; v.alt = 0; v.vy = 0; v.tilt = 0;
      }
      for (var k = 0; k < VT[t].seats; k++) v.seats.push(-1);
      v.y = W.ground(v.x, v.z); placeVeh(v);
      vehicles.push(v);
    });
  }
  function placeVeh(v) {
    if (v.t === 'heli') { placeHeli(v); return; }
    var V = VT[v.t], fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), rx = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    var top = (v.y || W.ground(v.x, v.z)) + 1.0, gq = function (x, z) { return W.floorAt(x, z, top); };
    var hf = gq(v.x + fx * V.l * 0.4, v.z + fz * V.l * 0.4), hb = gq(v.x - fx * V.l * 0.4, v.z - fz * V.l * 0.4);
    var hl = gq(v.x - rx * V.w * 0.45, v.z - rz * V.w * 0.45), hr = gq(v.x + rx * V.w * 0.45, v.z + rz * V.w * 0.45);
    v.y = Math.max((hf + hb) / 2, gq(v.x, v.z), W.WATER - 0.6);
    v.g.position.set(v.x, v.y, v.z);
    v.g.rotation.order = 'YXZ'; v.g.rotation.set(Math.atan2(hf - hb, V.l * 0.8) * 0.9, v.yaw, Math.atan2(hl - hr, V.w * 0.9) * 0.9 + v.roll);
    v.wheels.forEach(function (w) { w.rotation.x = v.spin; });
  }
  function placeHeli(v) {
    var now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - (v.lt || now)) / 1000)); v.lt = now;
    if (v.y === undefined || v.y === null || isNaN(v.y)) v.y = W.ground(v.x, v.z);
    var on = !v.dead && (v.seats[0] !== -1 || v.y - W.floorAt(v.x, v.z, v.y + 1.2) > 0.6);
    v.rpm = lerp(v.rpm || 0, on ? 1 : 0, Math.min(1, dt * (on ? 0.9 : 0.35)));
    v.rs = ((v.rs || 0) + v.rpm * 26 * dt) % (Math.PI * 2);
    if (v.rot) { v.rot.rotation.y = v.rs; v.trot.rotation.x = v.rs * 1.6; v.disc.visible = v.rpm > 0.55; v.rot.children[0].visible = v.rot.children[1].visible = v.rpm < 0.85; }
    v.g.position.set(v.x, v.y, v.z);
    v.g.rotation.order = 'YXZ'; v.g.rotation.set(v.tilt || 0, v.yaw, v.roll || 0);
    if (v.sh) { var gh = W.floorAt(v.x, v.z, v.y + 1.2), hh = v.y - gh; v.sh.position.y = -hh + 0.06; var ss = Math.max(0.35, 1 - hh / 45); v.sh.scale.set(ss, ss, ss); v.sh.rotation.x = -Math.PI / 2 - (v.tilt || 0); }
  }
  // pilotar helicóptero: o mesmo controle do carro (frente/trás e virar). Ele sobe sozinho ao acelerar e segue o relevo;
  // pular = subir mais, agachar = descer (de nível em nível; no nível mais baixo ele pousa)
  function driveHeli(v, I, dt, p) {
    var V = VT.heli, thr = clamp(I.my || 0, -1, 1), steer = clamp(I.mx || 0, -1, 1);
    if (v.dead) return;
    var below = W.floorAt(v.x, v.z, v.y + 1.2), h = v.y - below;
    if (I.jump) { v.alt = v.alt < 3 ? 12 : Math.min(42, v.alt + 6); if (p && isLocalP(p)) toast('Subindo: ' + Math.round(v.alt) + ' m', 1.2); }
    if (I.crouch) { v.alt = v.alt <= 8 ? 0 : v.alt - 6; if (!v.alt) v.noTO = true; if (p && isLocalP(p)) toast(v.alt ? 'Descendo: ' + Math.round(v.alt) + ' m' : 'Pousando', 1.2); }
    if (thr < 0.2) v.noTO = false; /* depois de mandar pousar, só decola de novo se soltar o joystick e empurrar outra vez (antes, com o joystick para frente, DESCER fazia subir) */
    if (I.jump) v.noTO = false;
    if (v.alt < 1 && thr > 0.3 && !v.noTO && h < 2) { v.alt = 14; if (p && isLocalP(p)) toast('Decolando', 1.2); }
    var fly = h > 1.2 || v.alt > 0;
    if (fly) {
      if (thr > 0.1) v.speed += V.acc * thr * dt * (v.speed < 0 ? 2 : 1);
      else if (thr < -0.1) v.speed += V.acc * thr * dt * (v.speed > 0 ? 2 : 0.7);
      else v.speed *= Math.pow(0.4, dt);
      v.speed = clamp(v.speed, -V.speed * 0.3, V.speed);
    } else v.speed *= Math.pow(0.05, dt);
    v.yaw -= steer * V.turn * dt * (fly ? 1 : 0);
    var fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), mv = v.speed * dt;
    // altura alvo: acompanha o chão e os telhados embaixo e um pouco à frente
    var ty;
    if (v.alt > 0) {
      var la = Math.max(6, Math.abs(v.speed) * 1.3), ax = clamp(v.x + fx * la * Math.sign(v.speed || 1), 4, W.SIZE - 4), az = clamp(v.z + fz * la * Math.sign(v.speed || 1), 4, W.SIZE - 4);
      var g0 = Math.max(W.floorAt(v.x, v.z, 400), W.floorAt(ax, az, 400), W.WATER);
      ty = Math.min(g0 + v.alt, 88);
    } else ty = below;
    v.vy = lerp(v.vy || 0, clamp((ty - v.y) * 1.3, -7, 9), Math.min(1, dt * 3));
    var ny = v.y + v.vy * dt;
    // batida na frente (corpo e rotor)
    var sg = Math.sign(mv || 1), len = V.l / 2 + Math.abs(mv) + 0.3;
    var hit = W.ray(v.x, v.y + 1.4, v.z, fx * sg, 0, fz * sg, len).hit || (W.ray(v.x, v.y + 3.1, v.z, fx * sg, 0, fz * sg, len + 1.5).hit && fly);
    var nx = v.x + fx * mv, nz = v.z + fz * mv;
    if (hit || nx < 6 || nz < 6 || nx > W.SIZE - 6 || nz > W.SIZE - 6) {
      if (Math.abs(v.speed) > 9 && G.role !== 'client') { damageVehicle(v, Math.abs(v.speed) * 3); burst(v.x + fx * 3, v.y + 1.5, v.z + fz * 3, 'spark', 8); A.bounce(0); if (p) p.shake = Math.max(p.shake, 0.5); }
      v.speed *= -0.3;
    } else { v.x = nx; v.z = nz; }
    var fl = W.floorAt(v.x, v.z, Math.max(v.y, ny) + 1.2);
    if (ny < fl) { if (v.vy < -6 && G.role !== 'client') damageVehicle(v, (-v.vy - 6) * 12); ny = fl; v.vy = 0; }
    v.y = ny;
    v.roll = lerp(v.roll || 0, -steer * 0.22 * (fly ? 1 : 0), Math.min(1, dt * 3));
    v.tilt = lerp(v.tilt || 0, fly ? -clamp(v.speed / V.speed, -0.4, 1) * 0.16 : 0, Math.min(1, dt * 2.5));
    v.spin += 0;
    // atropelar não existe no ar; perto do chão o rotor machuca quem está embaixo
    placeHeli(v);
  }
  // sem piloto: pousa devagar (autorrotação); destruído: cai
  function heliIdle(v, dt) {
    var fl = W.floorAt(v.x, v.z, v.y + 1.2);
    if (v.dead) { v.vy = (v.vy || 0) - 9.8 * dt; v.yaw += dt * 1.8; v.y += v.vy * dt; v.speed *= Math.pow(0.5, dt); v.x = clamp(v.x - Math.sin(v.yaw) * v.speed * dt, 6, W.SIZE - 6); v.z = clamp(v.z - Math.cos(v.yaw) * v.speed * dt, 6, W.SIZE - 6); if (v.y <= fl) { if (v.vy < -4) { burst(v.x, fl + 0.5, v.z, 'dust', 14); burst(v.x, fl + 1, v.z, 'spark', 10); A.bounce(0); } v.y = fl; v.vy = 0; v.speed = 0; } v.tilt = lerp(v.tilt || 0, 0.25, dt); placeHeli(v); return; }
    if (v.y > fl + 0.02) { v.vy = lerp(v.vy || 0, -3.2, Math.min(1, dt * 2)); v.y = Math.max(fl, v.y + v.vy * dt); v.speed *= Math.pow(0.4, dt); v.x = clamp(v.x - Math.sin(v.yaw) * v.speed * dt, 6, W.SIZE - 6); v.z = clamp(v.z - Math.cos(v.yaw) * v.speed * dt, 6, W.SIZE - 6); }
    else { v.y = fl; v.vy = 0; v.speed = 0; }
    v.alt = 0; v.roll = lerp(v.roll || 0, 0, dt * 2); v.tilt = lerp(v.tilt || 0, 0, dt * 2);
    placeHeli(v);
  }
  function seatPos(v, i) {
    if (v.t === 'heli') {
      var hf = -Math.sin(v.yaw), hfz = -Math.cos(v.yaw), hr = Math.cos(v.yaw), hrz = -Math.sin(v.yaw), ho = [[-0.42, -1.55], [0.42, -1.55], [-0.62, 0.45], [0.62, 0.45]][i] || [0, 0];
      return { x: v.x + hr * ho[0] - hf * ho[1], z: v.z + hrz * ho[0] - hfz * ho[1], y: v.y + 1.25 };
    }
    var V = VT[v.t], f = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), r = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    var off = V.seats === 1 ? [0, 0.3] : V.seats === 2 ? [[0, -0.1], [0, 0.55]][i] : [[-0.45, 0.45], [0.45, 0.45], [-0.45, 1.3], [0.45, 1.3]][i];
    if (V.seats === 1) off = [0, 0.6];
    var lat = off[0], lon = off[1];
    return { x: v.x + r * lat - f * lon, z: v.z + rz * lat - fz * lon, y: v.y + (v.t === 'caminhao' ? 1.3 : v.t === 'trator' ? 1.3 : v.t === 'carro' ? 0.42 : v.t === 'jipe' ? 0.5 : 0.75) }; // carro e jipe: sentado baixo, a cabeça fica dentro
  }
  function nearVehicle(p) {
    var best = null, bd = 99;
    vehicles.forEach(function (v) {
      if (v.dead || Math.abs((v.y || 0) - p.y) > 3 || v.seats.some(function (s) { return s >= 100; })) return;
      var d = Math.hypot(v.x - p.x, v.z - p.z) - VT[v.t].l * 0.35;
      if (d < 2.2 && d < bd && v.seats.indexOf(-1) >= 0) { bd = d; best = v; }
    });
    return best;
  }
  function enterVehicle(p, v) {
    var s = v.seats.indexOf(-1); if (s < 0) return;
    if (G.role === 'client') { net.ve = [(net.ve ? net.ve[0] : 0) + 1, v.id, 1]; net.veT = performance.now(); }
    v.seats[s] = p.slot; p.veh = v; p.seat = s; v.boardT = G.t; // bots dão uns segundos antes de mirar a bazuca no helicóptero p.ads = false; p.crouch = false; p.sprint = false;
    toast(v.t === 'heli' ? (s === 0 ? (G.touch && !G.tv ? 'Pilotando: empurre o joystick para decolar. SUBIR e DESCER nos botões.' : 'Pilotando: acelere para decolar. Pular sobe, agachar desce.') : 'No helicóptero. Pode atirar pela porta!') : s === 0 ? 'Dirigindo ' + VT[v.t].name + '. ' + (G.tv ? 'Botão verde sai.' : G.touch ? 'Toque em Sair do veículo para sair.' : 'Aperte E para sair.') : 'De carona no ' + VT[v.t].name + '. Pode atirar!', 3); A.ui();
  }
  function exitVehicle(p) {
    var v = p.veh; if (!v) return;
    if (G.role === 'client') net.ve = [(net.ve ? net.ve[0] : 0) + 1, v.id, 0];
    if (v.seats[p.seat] === p.slot) v.seats[p.seat] = -1;
    var side = p.seat % 2 ? 1 : -1, r = Math.cos(v.yaw), rz = -Math.sin(v.yaw);
    p.x = clamp(v.x + r * side * (VT[v.t].w / 2 + 0.9), 4, W.SIZE - 4); p.z = clamp(v.z + rz * side * (VT[v.t].w / 2 + 0.9), 4, W.SIZE - 4);
    p.y = W.floorAt(p.x, p.z, v.y + 2); p.vy = 0; p.veh = null; p.seat = -1;
    if (v.t === 'heli') { var gfl = W.floorAt(p.x, p.z, v.y + 1); if (v.y - gfl > 4) { p.y = v.y + 0.5; if (p.state === 'alive') { p.state = 'fall'; p.vy = 0; if (isLocalP(p)) toast('Abra o paraquedas!', 2); } } } // saiu do helicóptero no alto: o paraquedas é com você
  }
  // ---- colisão de veículos (cápsulas no chão) ----
  function vehCap(v, x, z, yaw) {
    var V = VT[v.t], r = V.w / 2, h = Math.max(0, V.l / 2 - r), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    return [x + fx * h, z + fz * h, x - fx * h, z - fz * h, r];
  }
  function capDist(a, b) { // menor distância entre dois segmentos (2D) e a normal de b para a
    var d1x = a[2] - a[0], d1z = a[3] - a[1], d2x = b[2] - b[0], d2z = b[3] - b[1], rx = a[0] - b[0], rz = a[1] - b[1];
    var A1 = d1x * d1x + d1z * d1z, E = d2x * d2x + d2z * d2z, F = d2x * rx + d2z * rz, s = 0, t = 0;
    if (A1 < 1e-6 && E < 1e-6) { s = t = 0; }
    else if (A1 < 1e-6) { t = clamp(F / E, 0, 1); }
    else {
      var C = d1x * rx + d1z * rz;
      if (E < 1e-6) { s = clamp(-C / A1, 0, 1); }
      else {
        var Bd = d1x * d2x + d1z * d2z, den = A1 * E - Bd * Bd;
        s = den > 1e-6 ? clamp((Bd * F - C * E) / den, 0, 1) : 0;
        t = (Bd * s + F) / E;
        if (t < 0) { t = 0; s = clamp(-C / A1, 0, 1); } else if (t > 1) { t = 1; s = clamp((Bd - C) / A1, 0, 1); }
      }
    }
    var px = a[0] + d1x * s, pz = a[1] + d1z * s, qx = b[0] + d2x * t, qz = b[1] + d2z * t, dx = px - qx, dz = pz - qz, d = Math.hypot(dx, dz);
    if (d < 1e-4) { dx = rx || 1; dz = rz; d = Math.hypot(dx, dz) || 1; return { d: 0, nx: dx / d, nz: dz / d, cx: px, cz: pz }; }
    return { d: d, nx: dx / d, nz: dz / d, cx: (px + qx) / 2, cz: (pz + qz) / 2 };
  }
  function vehHit(v, x, z, yaw) {
    var ca = vehCap(v, x, z, yaw), best = null, la = VT[v.t].l / 2;
    for (var i = 0; i < vehicles.length; i++) {
      var o = vehicles[i]; if (o === v) continue;
      var lo = VT[o.t].l / 2, ex = o.x - x, ez = o.z - z, mr = la + lo + 0.3;
      if (ex * ex + ez * ez > mr * mr || Math.abs((o.y || 0) - (v.y || 0)) > 2.5) continue;
      var cb = vehCap(o, o.x, o.z, o.yaw), r = capDist(ca, cb), pen = ca[4] + cb[4] - r.d;
      if (pen > 0 && (!best || pen > best.pen)) best = { o: o, pen: pen, nx: r.nx, nz: r.nz, cx: r.cx, cz: r.cz };
    }
    return best;
  }
  function vehFree(v, x, z) { // o veículo pode ir para (x,z) sem entrar no cenário?
    if (x < 4 || z < 4 || x > W.SIZE - 4 || z > W.SIZE - 4) return false;
    var dx = x - v.x, dz = z - v.z, d = Math.hypot(dx, dz); if (d < 1e-4) return true;
    var V = VT[v.t], fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), ux = dx / d, uz = dz / d;
    var ext = Math.abs(ux * fx + uz * fz) * V.l / 2 + Math.abs(ux * fz - uz * fx) * V.w / 2;
    if (W.ray(v.x, (v.y || 0) + 0.8, v.z, ux, 0, uz, ext + d + 0.1).hit) return false;
    return W.floorAt(x + ux * ext, z + uz * ext, (v.y || 0) + 1.0) - (v.y || 0) <= 1.6;
  }
  function shoveVeh(o, dx, dz) { if (vehFree(o, o.x + dx, o.z + dz)) { o.x += dx; o.z += dz; placeVeh(o); return true; } return false; }
  function vehHeavy(o) { return o.dead || o.seats[0] >= 0 || o.t === 'caminhao' || o.t === 'trator'; }
  // separa veículos encostados e faz o empurrado deslizar um pouco (só quem manda na partida)
  function vehPhysics(dt) {
    var n = vehicles.length;
    for (var i = 0; i < n; i++) {
      var v = vehicles[i];
      if (v.t === 'heli') { if (v.dead || v.seats[0] === -1) heliIdle(v, dt); continue; }
      if (v.kvx || v.kvz) {
        if (v.seats[0] >= 0 || v.dead) { v.kvx = v.kvz = 0; }
        else {
          var mx = v.kvx * dt, mz = v.kvz * dt;
          if (!shoveVeh(v, mx, mz)) v.kvx = v.kvz = 0;
          var dmp = Math.pow(0.05, dt); v.kvx *= dmp; v.kvz *= dmp; v.spin += Math.hypot(mx, mz) / 0.4;
          if (Math.abs(v.kvx) + Math.abs(v.kvz) < 0.2) v.kvx = v.kvz = 0;
        }
      }
    }
    for (var a = 0; a < n; a++) for (var b = a + 1; b < n; b++) {
      var p = vehicles[a], q = vehicles[b], lr = (VT[p.t].l + VT[q.t].l) / 2 + 0.2, ex = p.x - q.x, ez = p.z - q.z;
      if (ex * ex + ez * ez > lr * lr || Math.abs((p.y || 0) - (q.y || 0)) > 2.5) continue;
      var r = capDist(vehCap(p, p.x, p.z, p.yaw), vehCap(q, q.x, q.z, q.yaw)), pen = VT[p.t].w / 2 + VT[q.t].w / 2 - r.d;
      if (pen <= 0.01) continue;
      var pd = p.seats[0] >= 0, qd = q.seats[0] >= 0;
      if (pd && qd) continue; // os dois motoristas já se bloqueiam ao dirigir
      var pm = pd ? 0 : qd ? 1 : 0.5, qm = 1 - pm; pen += 0.02;
      if (pm && !shoveVeh(p, r.nx * pen * pm, r.nz * pen * pm)) qm = 1;
      if (qm && !shoveVeh(q, -r.nx * pen * qm, -r.nz * pen * qm) && pm < 1 && !pd) shoveVeh(p, r.nx * pen * (1 - pm), r.nz * pen * (1 - pm));
    }
  }
  // tira pessoas e bots de dentro dos veículos
  function vehHeight(t) { return t === 'caminhao' ? 3.0 : t === 'trator' ? 2.4 : t === 'moto' || t === 'quadri' ? 1.3 : 2.0; }
  function pushFromVehicles(a) {
    for (var i = 0; i < vehicles.length; i++) {
      var v = vehicles[i]; if (a.veh === v) continue;
      var V = VT[v.t], dx = a.x - v.x, dz = a.z - v.z, rr = V.l / 2 + 0.4;
      if (dx * dx + dz * dz > rr * rr || a.y > (v.y || 0) + vehHeight(v.t) || a.y + 1.6 < (v.y || 0) + 0.2) continue;
      var fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), lon = dx * fx + dz * fz, lat = dx * -fz + dz * fx;
      var hl = V.l / 2 + 0.3, hw = V.w / 2 + 0.3, pl = hl - Math.abs(lon), pw = hw - Math.abs(lat);
      if (pl <= 0 || pw <= 0) continue;
      var ox = a.x, oz = a.z;
      if (pw < pl) lat = lat < 0 ? -hw : hw; else lon = lon < 0 ? -hl : hl;
      a.x = v.x + fx * lon - fz * lat; a.z = v.z + fz * lon + fx * lat;
      var bx = a.x, bz = a.z; W.collide(a, 1.75);
      if (Math.hypot(a.x - bx, a.z - bz) > 0.05) { a.x = ox; a.z = oz; } // parede do outro lado: deixa onde estava
      a.blocked = true;
    }
  }
  function driveVehicle(v, I, dt, p) {
    if (v.t === 'heli') { driveHeli(v, I, dt, p); return; }
    var V = VT[v.t];
    var thr = I.my, steer = I.mx;
    if (v.dead) thr = 0;
    var wet = W.ground(v.x, v.z) < W.WATER - 0.2;
    var top = V.speed * (wet ? 0.35 : 1);
    if (thr > 0.1) v.speed += V.acc * thr * dt * (v.speed < 0 ? 2.2 : 1);
    else if (thr < -0.1) v.speed += V.acc * thr * dt * (v.speed > 0 ? 2.2 : 0.6);
    else v.speed *= Math.pow(0.35, dt);
    v.speed = clamp(v.speed, -top * 0.35, top);
    var sk = clamp(Math.abs(v.speed) / 6, 0, 1) * (v.speed < 0 ? -1 : 1);
    v.yaw -= steer * V.turn * sk * dt;
    v.roll = lerp(v.roll, -steer * sk * 0.12 * (v.t === 'moto' ? 3 : 1), dt * 4);
    var fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), mv = v.speed * dt;
    var nx = v.x + fx * mv, nz = v.z + fz * mv;
    // batida
    var probe = W.ray(v.x, v.y + 0.8, v.z, fx * Math.sign(mv || 1), 0, fz * Math.sign(mv || 1), V.l / 2 + Math.abs(mv) + 0.2);
    var slope = W.floorAt(nx + fx * V.l * 0.5 * Math.sign(mv || 1), nz + fz * V.l * 0.5 * Math.sign(mv || 1), v.y + 1.0) - v.y;
    if (probe.hit || slope > 1.6 || nx < 4 || nz < 4 || nx > W.SIZE - 4 || nz > W.SIZE - 4) {
      if (Math.abs(v.speed) > 8) { var dmg = Math.abs(v.speed) * 3; v.hp -= dmg; burst(v.x + fx * V.l / 2, v.y + 1, v.z + fz * V.l / 2, 'spark', 8); A.bounce(0); if (p) p.shake = Math.max(p.shake, 0.5); }
      v.speed *= -0.25;
    } else {
      var vh = vehHit(v, nx, nz, v.yaw);
      if (vh) {
        var o = vh.o, imp = Math.abs(v.speed), host = G.role !== 'client';
        if (imp > 8) {
          var dmg2 = imp * 2; v.hp -= dmg2; if (host) damageVehicle(o, dmg2);
          burst(vh.cx, v.y + 1, vh.cz, 'spark', 8); A.bounce(0); if (p) p.shake = Math.max(p.shake, 0.45);
        }
        if (!vehHeavy(o) && host && imp > 1) { // empurra o parado
          var kx = -vh.nx * imp * 0.7, kz = -vh.nz * imp * 0.7;
          o.kvx = (o.kvx || 0) + kx; o.kvz = (o.kvz || 0) + kz; shoveVeh(o, -vh.nx * vh.pen, -vh.nz * vh.pen);
          v.speed *= 0.45;
        } else v.speed *= imp > 3 ? -0.25 : 0;
        var rx2 = nx + vh.nx * (vh.pen + 0.02), rz2 = nz + vh.nz * (vh.pen + 0.02);
        var still = vehHit(v, rx2, rz2, v.yaw);
        if ((!still || still.pen < vh.pen) && vehFree(v, rx2, rz2)) { v.x = rx2; v.z = rz2; }
        else { var cur = vehHit(v, v.x, v.z, v.yaw); if (cur && vh.pen < cur.pen - 0.001) { v.x = nx; v.z = nz; } }
      } else { v.x = nx; v.z = nz; }
    }
    v.spin += v.speed * dt / 0.4;
    // atropelar bots
    if (Math.abs(v.speed) > 5) bots.forEach(function (b) {
      if (b.dead || b.chute) return;
      var dx = b.x - v.x, dz = b.z - v.z;
      var lon = dx * fx + dz * fz, lat = dx * Math.cos(v.yaw) + dz * -Math.sin(v.yaw);
      if (Math.abs(lon) < V.l / 2 + 0.3 && Math.abs(lat) < V.w / 2 + 0.3 && Math.abs(b.y - v.y) < 2) {
        var d2 = Math.abs(v.speed) * 6;
        if (G.role === 'client') net.hs.push([++net.hseq, b.i, Math.round(d2)]); else damageBot(b, d2, p, false, 'veh');
        dmgNum(b.x, b.y + 1.6, b.z, d2, false, false); burst(b.x, b.y + 1, b.z, 'hit', 6);
        if (G.role !== 'client') W.move(b, fx * 2, fz * 2, 0.001, 1.75);
        v.speed *= 0.8;
      }
    });
    placeVeh(v);
  }
  function damageVehicle(v, dmg) {
    if (v.dead) return;
    v.hp -= dmg;
    if (v.hp <= 0) explodeVehicle(v);
  }
  function explodeVehicle(v) {
    v.dead = true; v.speed = 0; v.hp = 0;
    explode({ x: v.x, y: v.y + 0.6, z: v.z, live: G.role !== 'client', owner: null });
    v.g.children[0].material = burntMat;
    players.forEach(function (p) { if (p && p.veh === v) { exitVehicle(p); if (p.src !== 'net' && p.src !== 'other') hurtMe(p, 45, null); } });
    bots.forEach(function (b) { if (b.veh === v) botLeave(b, true); });
    if (v.t === 'heli') { v.vy = 0; v.rpm = 0.6; }
    for (var i = 0; i < v.seats.length; i++) v.seats[i] = -1;
    toast(VT[v.t].name + ' explodiu!', 2);
  }
  var burntMat = new THREE.MeshLambertMaterial({ color: 0x2d2d29 });
  var rotorMat = new THREE.MeshLambertMaterial({ color: 0x1e1f1c }), rotorDiscMat = new THREE.MeshBasicMaterial({ color: 0x1e1f1c, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
  // ======================================================================
  // Desenho
  // ======================================================================
  var hud = $('hud'), hx = hud.getContext('2d');
  var quality = gfx.res || 1, autoQ = gfx.preset === 'auto', frameAvg = 16, qTimer = 0, shadowsOn = true;
  function applyGfx() {
    autoQ = gfx.preset === 'auto';
    quality = gfx.res || 1;
    setShadows(gfx.shadows > 0);
    renderer.shadowMap.autoUpdate = gfx.shadows === 2;
    players.concat(bots.map(function (b) { return { model: b.m }; })).forEach(function (p) { if (p && p.model) p.model.root.traverse(function (o) { if (o.isMesh && o !== p.model.chute) o.castShadow = gfx.shadows === 2; }); });
    tod.last = -1; applyTod(true); richMats(); if (waterMesh) waterMesh.material = waterMatFor();
    resize();
  }
  var RW = 0, RH = 0, gunLights = false;
  function resize() {
    var cw = Math.max(320, innerWidth), ch = Math.max(180, innerHeight);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cap = Math.min(dpr, 1600 / cw);
    RW = Math.round(cw * cap * quality); RH = Math.round(ch * cap * quality);
    renderer.setSize(RW, RH, false);
    post.rt.setSize(RW, RH); post.mat.uniforms.res.value.set(RW, RH); fxp.size(RW, RH);
    var hs = Math.min(dpr, 1600 / cw);
    hud.width = Math.round(cw * hs); hud.height = Math.round(ch * hs);
  }
  addEventListener('resize', resize);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { setTimeout(resize, 60); });
  function setShadows(on) {
    if (shadowsOn === on) return; shadowsOn = on;
    renderer.shadowMap.enabled = on; sun.castShadow = on;
    flatMat.needsUpdate = true; renderer.shadowMap.needsUpdate = true;
  }
  function layout(n) {
    if (n <= 1) return [[0, 0, 1, 1]];
    if (n === 2) return [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]];
    return [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]];
  }
  var attract = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 260); attract.rotation.order = 'YXZ';

  var minimap = null;
  function makeMinimap() {
    var M = 2, S = W.SIZE, c = document.createElement('canvas'); c.width = c.height = S * M;
    var g = c.getContext('2d');
    if (W.cityData) return cityMinimap(c, g, M, S);
    for (var x = 0; x < S; x += 2) for (var z = 0; z < S; z += 2) {
      var y = W.ground(x + 1, z + 1), col;
      if (y < W.WATER) col = '#4f8fb0'; else if (y < W.WATER + 0.5) col = '#d8c58f'; else if (y > 14) col = y > 22 ? '#c9c6bd' : '#9a968b';
      else { var l = 0.75 + y / 34; col = 'rgb(' + Math.round(127 * l) + ',' + Math.round(163 * l) + ',' + Math.round(74 * l) + ')'; }
      g.fillStyle = col; g.fillRect(x * M, z * M, 2 * M, 2 * M);
    }
    g.strokeStyle = '#a28459'; g.lineWidth = 4 * M; g.lineCap = 'round';
    W.roads.forEach(function (r) { g.beginPath(); g.moveTo(r[0] * M, r[1] * M); g.lineTo(r[2] * M, r[3] * M); g.stroke(); });
    W.houses.forEach(function (h) {
      g.fillStyle = h.tunnel ? 'rgba(40,36,30,.75)' : h.floors > 2 ? '#bfb39a' : '#d9cdb0'; g.fillRect(h.x0 * M, h.z0 * M, h.w * M, h.d * M);
      g.strokeStyle = '#5a4a36'; g.lineWidth = 1; g.strokeRect(h.x0 * M + 0.5, h.z0 * M + 0.5, h.w * M - 1, h.d * M - 1);
    });
    return c;
  }
  function cityMinimap(c, g, M, S) {
    var D = W.cityData;
    g.fillStyle = '#d8c99c'; g.fillRect(0, 0, S * M, S * M);
    for (var x = 0; x < S; x += 2) for (var z = 0; z < S; z += 2) { var y = W.ground(x + 1, z + 1); if (y < W.WATER) { g.fillStyle = '#4f8fb0'; g.fillRect(x * M, z * M, 2 * M, 2 * M); } else if (y > 4) { g.fillStyle = '#e6d8ae'; g.fillRect(x * M, z * M, 2 * M, 2 * M); } }
    function polyF(P0, col) { g.fillStyle = col; g.beginPath(); g.moveTo(P0[0] * M, P0[1] * M); for (var i = 2; i < P0.length; i += 2) g.lineTo(P0[i] * M, P0[i + 1] * M); g.closePath(); g.fill(); }
    D.parks.forEach(function (P0) { polyF(P0, '#86b85a'); }); D.pitches.forEach(function (P0) { polyF(P0, '#6aa84a'); }); D.parking.forEach(function (P0) { polyF(P0, '#8d8a82'); });
    g.lineCap = 'round'; g.lineJoin = 'round';
    [['#e9e3d3', 3.4], ['#55534f', 0]].forEach(function (L) { D.roads.forEach(function (r) { if (L[1] && r.k !== 'A' && r.k !== 'R') return; g.strokeStyle = L[1] ? L[0] : (r.k === 'T' ? '#b39a6a' : L[0]); g.lineWidth = (r.w + L[1]) * M; g.beginPath(); g.moveTo(r.p[0] * M, r.p[1] * M); for (var i = 2; i < r.p.length; i += 2) g.lineTo(r.p[i] * M, r.p[i + 1] * M); g.stroke(); }); });
    D.rounds.forEach(function (rc) { g.fillStyle = '#6fa83f'; g.beginPath(); g.arc(rc[0] * M, rc[1] * M, Math.max(3, rc[2] - 5.2) * M, 0, 6.29); g.fill(); });
    D.blds.forEach(function (b) {
      var c0 = Math.cos(b.yaw), s0 = Math.sin(b.yaw); g.fillStyle = b.col; g.strokeStyle = 'rgba(60,40,25,.8)'; g.lineWidth = 1; g.beginPath();
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (e, i) { var lx = e[0] * b.w / 2, lz = e[1] * b.d / 2, px = (b.x + c0 * lx - s0 * lz) * M, pz = (b.z + s0 * lx + c0 * lz) * M; if (i) g.lineTo(px, pz); else g.moveTo(px, pz); });
      g.closePath(); g.fill(); g.stroke();
    });
    return c;
  }
  // placas das lojas com nomes: todas numa só textura (um desenho só)
  var signMesh = null;
  function makeSigns() {
    if (signMesh) { scene.remove(signMesh); signMesh.geometry.dispose(); if (signMesh.material.map) signMesh.material.map.dispose(); signMesh = null; }
    var L = W.signs || []; if (!L.length) return;
    var CW = 1024, rowH = 64, cv = document.createElement('canvas'), cols = 2, rows = Math.ceil(L.length / cols); cv.width = CW; cv.height = Math.min(4096, Math.pow(2, Math.ceil(Math.log2(rows * rowH))));
    var g = cv.getContext('2d'), cellW = CW / cols, pos = [], uv = [];
    L.forEach(function (sg, i) {
      var cx = (i % cols) * cellW, cy = Math.floor(i / cols) * rowH;
      if (sg.st === 'letreiro') { // letras coloridas grandes, uma cor por letra
        g.clearRect(cx, cy, cellW, rowH); var LC = ['#e8463a', '#f2b632', '#3aa0e8', '#4cbf5a', '#e86aa8', '#f28a32', '#8a5ae8'];
        g.font = '900 54px Impact, Arial Black, sans-serif'; g.textBaseline = 'middle'; var tw = g.measureText(sg.t).width, x0 = cx + (cellW - tw) / 2;
        for (var k = 0; k < sg.t.length; k++) { var ch = sg.t[k], cw = g.measureText(ch).width; g.lineWidth = 6; g.strokeStyle = '#ffffff'; g.strokeText(ch, x0, cy + rowH / 2 + 2); g.fillStyle = LC[k % LC.length]; g.fillText(ch, x0, cy + rowH / 2 + 2); x0 += cw; }
      } else {
        g.fillStyle = sg.bg || '#222'; g.fillRect(cx, cy, cellW, rowH); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.strokeRect(cx + 3, cy + 3, cellW - 6, rowH - 6);
        var fs = 40; g.font = '700 ' + fs + 'px "Black Ops One", Arial Black, Impact, sans-serif'; while (g.measureText(sg.t).width > cellW - 24 && fs > 16) { fs -= 2; g.font = '700 ' + fs + 'px Arial Black, Impact, sans-serif'; }
        g.fillStyle = sg.fg || '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(sg.t, cx + cellW / 2, cy + rowH / 2 + 2); g.textAlign = 'left';
      }
      // quadro na fachada (os dois lados quando é letreiro)
      var u0 = cx / CW, u1 = (cx + cellW) / CW, v0 = 1 - (cy + rowH) / cv.height, v1 = 1 - cy / cv.height;
      var hw = sg.w / 2, ca = Math.cos(sg.ry), sa = Math.sin(sg.ry);
      function quad(flip, off) {
        var dx = ca * hw, dz = -sa * hw, nx = -sa * off, nz = -ca * off; // eixo x local girado
        var A0 = [sg.x - dx + nx, sg.y, sg.z - dz + nz], B0 = [sg.x + dx + nx, sg.y, sg.z + dz + nz], C0 = [sg.x + dx + nx, sg.y + sg.h, sg.z + dz + nz], D0 = [sg.x - dx + nx, sg.y + sg.h, sg.z - dz + nz];
        var ua = flip ? u1 : u0, ub = flip ? u0 : u1;
        if (flip) { pos.push.apply(pos, A0.concat(C0, B0, A0, D0, C0)); uv.push(ua, v0, ub, v1, ub, v0, ua, v0, ua, v1, ub, v1); }
        else { pos.push.apply(pos, A0.concat(B0, C0, A0, C0, D0)); uv.push(ua, v0, ub, v0, ub, v1, ua, v0, ub, v1, ua, v1); }
      }
      if (sg.both) { quad(false, -0.03); quad(true, 0.03); } else quad(false, 0.02); // dos dois lados: cada face fica na frente do seu lado (nada espelhado)
    });
    var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeBoundingSphere();
    var tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4;
    signMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide }));
    signMesh.matrixAutoUpdate = false; scene.add(signMesh);
  }
  // mapa: inteiro (com nomes das regiões) no avião, na queda e no mapa da TV; perto do jogador durante a partida
  /* o minimapa é desenhado num quadro separado e depois colado na tela: assim o círculo do gás nunca sai do quadrado (no iPhone o recorte falhava) */
  var mapOff = null, mapOffG = null;
  function drawMap(x0, y0, s0, focus, big) {
    if (!mapOff) { mapOff = document.createElement('canvas'); mapOffG = mapOff.getContext('2d'); }
    var pad = 4, need = Math.ceil(s0 + pad * 2), needH = need + Math.ceil(Math.max(9, s0 / 8) * 1.6) + 12; /* altura a mais: o nome do lugar embaixo do minimapa */
    if (mapOff.width !== need || mapOff.height !== needH) { mapOff.width = need; mapOff.height = needH; }
    var hx0 = hx; mapOffG.setTransform(1, 0, 0, 1, 0, 0); mapOffG.clearRect(0, 0, need, needH); hx = mapOffG;
    try { drawMapIn(pad, pad, s0, focus, big); } finally { hx = hx0; }
    hx.drawImage(mapOff, Math.round(x0 - pad), Math.round(y0 - pad));
  }
  function drawMapIn(x, y, s, focus, big) {
    var g = hx, S = W.SIZE, M = 2;
    var whole = big || !focus || focus.state === 'plane' || focus.state === 'fall' || focus.state === 'chute' || G.st !== 'play';
    var span = whole ? S : 96, ox = 0, oz = 0;
    if (!whole) { ox = clamp(focus.x - span / 2, 0, S - span); oz = clamp(focus.z - span / 2, 0, S - span); }
    var k = s / span;
    function X(wx) { return x + (wx - ox) * k; } function Z(wz) { return y + (wz - oz) * k; }
    g.save();
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x - 3, y - 3, s + 6, s + 6);
    g.imageSmoothingEnabled = true; g.drawImage(minimap, ox * M, oz * M, span * M, span * M, x, y, s, s);
    g.beginPath(); g.rect(x, y, s, s); g.clip();
    if (whole && s > 60) {
      var fs = Math.max(8, Math.min(13, s / 20));
      mapLabels(s, fs, X, Z).forEach(function (L) { txt(L.n, x + L.x, y + L.y, L.fs, '#fff', 'center'); });
    }
    if (G.st === 'play') {
      g.fillStyle = 'rgba(255,90,40,.25)'; g.beginPath(); g.rect(x, y, s, s); g.arc(X(zone.cx), Z(zone.cz), Math.max(0.1, zone.r * k), 0, 6.29, true); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = Math.max(1, s / 100); g.beginPath(); g.arc(X(zone.cx), Z(zone.cz), Math.max(0.1, zone.r * k), 0, 6.29); g.stroke();
      if (!zone.done) { g.strokeStyle = '#7fd0ff'; g.setLineDash([4, 4]); g.beginPath(); g.arc(X(zone.toX), Z(zone.toZ), Math.max(0.1, zone.toR * k), 0, 6.29); g.stroke(); g.setLineDash([]); }
      if (route.t < route.dur || locals().some(function (p) { return p.state === 'plane'; })) {
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.setLineDash([6, 4]); g.beginPath(); g.moveTo(X(route.x0), Z(route.z0)); g.lineTo(X(route.x1), Z(route.z1)); g.stroke(); g.setLineDash([]);
        var rp = routePos(route.t); g.fillStyle = '#fff'; g.fillRect(X(rp.x) - 3, Z(rp.z) - 3, 6, 6);
      }
      if (RESG.length && rvOn()) RESG.forEach(function (st) { var rs = Math.max(4, s / 30); g.fillStyle = '#4af0d8'; g.strokeStyle = '#0b2e2a'; g.lineWidth = 1.5; g.beginPath(); g.arc(X(st.x), Z(st.z), rs / 2, 0, 6.283); g.fill(); g.stroke(); g.fillStyle = '#0b2e2a'; g.fillRect(X(st.x) - rs * 0.08, Z(st.z) - rs * 0.3, rs * 0.16, rs * 0.6); g.fillRect(X(st.x) - rs * 0.3, Z(st.z) - rs * 0.08, rs * 0.6, rs * 0.16); }); // Postos de Resgate
      if (drop.on && !drop.open) { g.fillStyle = '#ffd04a'; g.strokeStyle = '#000'; var ds = Math.max(5, s / 22); g.fillRect(X(drop.x) - ds / 2, Z(drop.z) - ds / 2, ds, ds); g.strokeRect(X(drop.x) - ds / 2, Z(drop.z) - ds / 2, ds, ds); }
    }
    shotMarks.forEach(function (q) { var a = clamp(q.t / 3, 0, 1); g.fillStyle = 'rgba(255,48,32,' + (0.35 + 0.6 * a).toFixed(2) + ')'; var mr = Math.max(3.5, s / (big ? 55 : 30)); g.beginPath(); g.arc(X(q.x), Z(q.z), mr, 0, 6.29); g.fill(); g.strokeStyle = 'rgba(255,90,60,' + (a * 0.9).toFixed(2) + ')'; g.lineWidth = Math.max(1.5, s / 110); g.beginPath(); g.arc(X(q.x), Z(q.z), mr * (1.4 + (1 - a) * 1.8), 0, 6.29); g.stroke(); });
    players.forEach(function (p) {
      if (!p || p.state === 'out' || p.state === 'plane') return;
      var px = X(p.x), pz = Z(p.z), r = Math.max(3, s / 30);
      g.save(); g.translate(px, pz); g.rotate(-p.yaw);
      g.fillStyle = p.state === 'down' ? '#ff5a3a' : p.color; g.strokeStyle = '#000'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, -r * 1.4); g.lineTo(r, r); g.lineTo(-r, r); g.closePath(); g.fill(); g.stroke(); g.restore();
      if (p === focus) { g.strokeStyle = '#fff'; g.beginPath(); g.arc(px, pz, r * 2.1, 0, 6.29); g.stroke(); }
    });
    g.restore();
    if (!whole && focus) txt(W.regionAt(focus.x, focus.z), x + s / 2, y + s + 9, Math.max(9, s / 8), '#e9dfc4', 'center');
  }
  if (document.fonts && document.fonts.load) ['700 20px "Barlow Condensed"', '500 20px "Barlow Condensed"', '20px "Black Ops One"'].forEach(function (f) { try { document.fonts.load(f); } catch (e) { } }); // fontes do jogo prontas para o HUD
  function plate(g, x, y, w, h, u, accent) { // placa no estilo do jogo: verde-oliva, cantos cortados, borda areia e faixa de cor
    var c = Math.min(8 * u, h * 0.35); g.save(); g.beginPath(); g.moveTo(x + c, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h - c); g.lineTo(x + w - c, y + h); g.lineTo(x, y + h); g.lineTo(x, y + c); g.closePath();
    var gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(46,56,33,.92)'); gr.addColorStop(1, 'rgba(22,28,15,.92)'); g.fillStyle = gr; g.fill();
    g.lineWidth = Math.max(1, 1.5 * u); g.strokeStyle = 'rgba(200,185,138,.55)'; g.stroke(); g.clip(); g.fillStyle = accent || '#ff7a1a'; g.fillRect(x, y, 4 * u, h); g.restore();
  }
  function font(px, stencil) { return (stencil ? '' : '700 ') + Math.round(px) + 'px ' + (stencil ? '"Black Ops One",Impact,sans-serif' : '"Barlow Condensed","Arial Narrow",Arial,sans-serif'); }
  /* nomes das regiões no mapa inteiro: dentro do quadro e sem um em cima do outro (posições guardadas por tamanho de mapa) */
  var labelCache = { key: '', list: [] };
  function mapLabels(s, fs, X, Z) {
    var key = (document.fonts ? document.fonts.status : '') + Math.round(s) + '|' + fs.toFixed(1) + '|' + W.SIZE + '|' + W.regions.length + '|' + (W.regions[0] ? W.regions[0].n + W.regions[0].x : '');
    if (labelCache.key === key) return labelCache.list;
    var g = hx, out = [], boxes = [], x0 = X(0), y0 = Z(0), pad = 3;
    function hit(b) { for (var i = 0; i < boxes.length; i++) { var o = boxes[i]; if (b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) return true; } return false; }
    W.regions.forEach(function (R) {
      var cx = X(R.x + (R.lx || 0)) - x0, cy = Z(R.z + (R.lz || 0)) - y0, done = false;
      [fs, fs * 0.85, fs * 0.72].forEach(function (f) {
        if (done) return; g.font = font(f); var w = g.measureText(R.n).width + 4, h = f * 1.3;
        var tries = [[0, 0], [0, -h], [0, h], [-w * 0.35, 0], [w * 0.35, 0], [0, -2 * h], [0, 2 * h], [-w * 0.35, -h], [w * 0.35, h], [-w * 0.35, h], [w * 0.35, -h]];
        for (var i = 0; i < tries.length && !done; i++) {
          var px = clamp(cx + tries[i][0], w / 2 + pad, s - w / 2 - pad), py = clamp(cy + tries[i][1], h / 2 + pad, s - h / 2 - pad);
          var b = { x0: px - w / 2, x1: px + w / 2, y0: py - h / 2, y1: py + h / 2 };
          if (!hit(b)) { boxes.push(b); out.push({ n: R.n, x: px, y: py, fs: f }); done = true; }
        }
      });
    });
    labelCache = { key: key, list: out }; return out;
  }
  function txt(s, x, y, px, col, align, stencil) {
    var g = hx; g.font = font(px, stencil); g.textAlign = align || 'left'; g.textBaseline = 'middle';
    g.lineWidth = Math.max(2, px / 6); g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(s, x, y); g.fillStyle = col || '#fff'; g.fillText(s, x, y);
  }
  function wStats(wk, rar, at) {
    var W0 = WEAPONS[wk], R = RAR[rar || 0]; at = at || {};
    return [['Dano', Math.round(W0.dmg * W0.pellets * R.dmg), 125], ['Tiros por seg.', Math.round(10 / W0.rate) / 10, 15], ['Alcance', Math.round(W0.range * (at.barrel ? 1.15 : 1)), 120],
      ['Precisão', Math.round(100 - W0.spread * R.spread * (at.barrel ? 0.85 : 1) * 1000), 100], ['Recarga', W0.reload, 3, 1], ['Pente', Math.round(W0.mag * (1 + R.mag + (at.mag ? 0.2 : 0))), 45]];
  }
  function helmetX(g, x, y, r, col) { // capacete com X (abatido)
    g.save(); g.translate(x, y); g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-r * 1.25, r * 0.35); g.lineTo(-r, -r * 0.2); g.quadraticCurveTo(-r * 0.9, -r * 1.05, 0, -r * 1.08); g.quadraticCurveTo(r * 0.9, -r * 1.05, r, -r * 0.2); g.lineTo(r * 1.25, r * 0.35); g.closePath();
    g.fillStyle = 'rgba(0,0,0,.7)'; g.lineWidth = Math.max(2, r * 0.42); g.strokeStyle = 'rgba(0,0,0,.7)'; g.stroke(); g.fillStyle = col; g.fill();
    g.strokeStyle = '#1a1209'; g.lineWidth = Math.max(1.5, r * 0.2); g.beginPath(); g.moveTo(-r * 0.42, -r * 0.78); g.lineTo(r * 0.42, -r * 0.05); g.moveTo(r * 0.42, -r * 0.78); g.lineTo(-r * 0.42, -r * 0.05); g.stroke();
    g.restore();
  }
  function cardTarget(p) { // arma no chão em destaque: a que você mira, ou a que está perto
    if (p.state !== 'alive' || p.veh) return null;
    if (p.aimItem && items[p.aimItem.id] && p.aimItem.kind.indexOf('w_') === 0) { var wk = p.aimItem.kind.slice(2), have = p.w[0] === wk ? 0 : p.w[1] === wk ? 1 : -1; return { it: p.aimItem, slot: have >= 0 ? have : p.w[0] === null ? 0 : p.w[1] === null ? 1 : p.cur, aimed: true }; }
    if (p.card && items[p.card.id]) return { it: p.card, slot: p.cardSlot !== undefined ? p.cardSlot : p.cur, aimed: false };
    return null;
  }
  // janela da arma no chão: raridade e comparação com a arma que vai sair
  function drawCard(p, vx, vy, vw, vh, u, touch) { // quadro compacto da arma no chão: num canto, sem tapar a mira
    var ct = cardTarget(p); if (!ct) return;
    var it = ct.it, nk = it.kind.slice(2), R = RAR[it.rar || 0], slot = ct.slot;
    var ok = p.w[slot], orar = (p.rar && p.rar[slot]) || 0, g = hx;
    u = Math.min(u, vw * 0.3 / 210, vh * (touch ? 0.25 : 0.32) / 128);
    var cw = 210 * u, ch = 128 * u, x = touch ? vx + vw / 2 - cw - 30 * u : vx + vw - cw - 14 * u, y = touch ? vy + 46 * u : vy + vh * 0.36; // celular: em cima, à esquerda do centro, longe do botão de trocar e da mira
    var pulse = 0.75 + Math.sin(performance.now() / 1000 * 3.2) * 0.25;
    plate(g, x, y, cw, ch, u, R.col);
    var lg = g.createRadialGradient(x + 40 * u, y + 26 * u, 2 * u, x + 40 * u, y + 26 * u, 46 * u); lg.addColorStop(0, R.col); lg.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.3 * pulse; g.fillStyle = lg; g.fillRect(x + 4 * u, y, 84 * u, 52 * u); g.globalAlpha = 1;
    drawWeaponIcon(g, nk, x + 42 * u, y + 27 * u, 70 * u, '#f2ead2', 'rgba(0,0,0,.8)');
    var rx = x + 86 * u;
    txt(WEAPONS[nk].name, rx, y + 16 * u, 13 * u, '#fff', 'left', true);
    g.font = font(10 * u); var rw = g.measureText(R.name.toUpperCase()).width + 10 * u; g.fillStyle = R.col; g.fillRect(rx, y + 27 * u, rw, 14 * u);
    txt(R.name.toUpperCase(), rx + 5 * u, y + 34.5 * u, 10 * u, '#1a1209', 'left');
    var ml = wMastery(p, nk); if (ml) txt('★ ' + ml, rx + rw + 6 * u, y + 34.5 * u, 10 * u, '#ffd37a', 'left');
    // atributos em duas colunas, com a diferença para a arma que está no mesmo lugar
    var a = wStats(nk, it.rar, buildAtt(p, nk)), b = ok ? wStats(ok, orar, p.att[slot] || {}) : null;
    for (var i = 0; i < a.length && i < 6; i++) {
      var col = i % 2, row = Math.floor(i / 2), sx = x + 10 * u + col * 100 * u, sy = y + 62 * u + row * 15 * u, low = !!a[i][3];
      var dlt = b ? a[i][1] - b[i][1] : 0, better = low ? dlt < 0 : dlt > 0, worse = low ? dlt > 0 : dlt < 0;
      txt(a[i][0].replace('Tiros por seg.', 'Cadência').replace('Recarga (s)', 'Recarga'), sx, sy, 10 * u, '#cfc7ad', 'left');
      txt(String(a[i][1]) + (b && dlt ? (better ? ' ▲' : ' ▼') : ''), sx + 90 * u, sy, 10 * u, better ? '#8be37f' : worse ? '#ff7a5a' : '#fff', 'right', true);
    }
    var kbd = p.src === 'key' || (p.src === 'dev' && !G.touch) || p.kbm;
    var act = ct.aimed ? (kbd ? 'Clique ou E: ' : 'Toque: ') + (ok ? 'trocar' : 'pegar') : (kbd ? 'E: ' : 'Botão verde: ') + (ok ? 'trocar' : 'pegar');
    txt(act + (ok ? ' pela ' + WEAPONS[ok].name.split(' ')[0] : ''), x + cw / 2, y + ch - 11 * u, 11 * u, '#ffd37a', 'center', true);
    return;
    var cw = 250 * u, ch = 186 * u, x = touch ? vx + 14 * u : vx + vw - cw - 16 * u, y = touch ? Math.max(vy + vh * 0.3, vy + 100 * u) : vy + vh - ch - 70 * u;
    var g = hx;
    g.fillStyle = 'rgba(12,14,10,.86)'; g.fillRect(x, y, cw, ch);
    g.fillStyle = R.col; g.fillRect(x, y, cw, 4 * u); g.strokeStyle = R.col; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, cw - 2, ch - 2);
    txt(WEAPONS[nk].name, x + 12 * u, y + 22 * u, 16 * u, '#fff', 'left', true);
    txt(R.name.toUpperCase(), x + cw - 12 * u, y + 22 * u, 12 * u, R.col, 'right', true);
    var a = wStats(nk, it.rar), b = ok ? wStats(ok, orar) : null;
    for (var i = 0; i < a.length; i++) {
      var ry = y + 44 * u + i * 21 * u;
      txt(a[i][0], x + 12 * u, ry + 4 * u, 11 * u, '#cfc7ad', 'left');
      bar(x + 100 * u, ry - 3 * u, 92 * u, 7 * u, a[i][1] / a[i][2], R.col);
      if (b) { var dlt = a[i][1] - b[i][1]; txt(String(a[i][1]) + (dlt > 0 ? ' ▲' : dlt < 0 ? ' ▼' : ''), x + cw - 12 * u, ry + 4 * u, 11 * u, dlt > 0 ? '#8be37f' : dlt < 0 ? '#ff7a5a' : '#fff', 'right'); }
      else txt(String(a[i][1]), x + cw - 12 * u, ry + 4 * u, 11 * u, '#fff', 'right');
    }
    var key = p.src === 'key' || (p.src === 'dev' && !G.touch) ? 'E' : 'Botão verde';
    txt(ok ? key + ': trocar pela ' + WEAPONS[ok].name + (orar ? ' ' + RAR[orar].name.toLowerCase() : '') : key + ': pegar', x + cw / 2, y + ch - 12 * u, 12 * u, '#ffd37a', 'center', true);
  }
  function bar(x, y, w, h, v, col) { hx.fillStyle = 'rgba(0,0,0,.55)'; hx.fillRect(x, y, w, h); hx.fillStyle = col; hx.fillRect(x, y, w * clamp(v, 0, 1), h); }
  // dicas curtas na hora certa: cada uma aparece algumas vezes; volta se a pessoa parece não usar o recurso
  var hintStore = (function () { try { return JSON.parse(P.store.get('pdb-hintc') || '{}') || {}; } catch (e) { return {}; } })(), hintSave = 0;
  function hint(p, key, pad, kb, own) { if (scopedNow(p) && key !== 'mira') return;
    if (P.store.get('pdb-hints') === '0' || p.src === 'net' || p.hintT > 0 || p.veh) return;
    var kbd = p.src === 'key' || (p.src === 'dev' && !G.touch) || p.kbm, t = kbd ? kb : p.src === 'dev' && own !== undefined ? own : pad; if (!t) return;
    var n = hintStore[key] || 0, last = (p.hintLast || {})[key] || -999, used = p['used_' + key];
    if (n >= 3 && (used || G.t - last < 180)) return; if (G.t - last < 45) return;
    hintStore[key] = n + 1; (p.hintLast = p.hintLast || {})[key] = G.t; p.hintTxt = t; p.hintT = 6;
    clearTimeout(hintSave); hintSave = setTimeout(function () { P.store.set('pdb-hintc', JSON.stringify(hintStore)); }, 500);
  }
  function hintsFor(p, dt) {
    p.hintT = (p.hintT || 0) - dt; p.hintCk = (p.hintCk || 0) - dt; if (p.hintCk > 0 || p.state !== 'alive' || p.veh) return; p.hintCk = 0.5;
    if (G.t < 30 && !p.used_pulo) hint(p, 'pulo', 'Botão PULAR no canto direito: pula', 'Espaço: pula · Shift: corre', '');
    if ((p.gren || 0) + (p.smk || 0) > 0 && G.t > 20) hint(p, 'granada', 'Toque no ícone da granada no alto para jogar; segure o ícone para trocar o tipo. Segurar o dedo no lado direito atira seguido', 'G ou 4: granada (segure para ver a linha) · H troca o tipo', 'Botão GRAN.: joga a granada · ícone dela embaixo troca o tipo');
    if (p.w[0] && p.w[1]) hint(p, 'troca', 'Toque no ícone da arma lá em cima para trocar', '1 e 2: armas · 3: arma branca · rodinha troca', 'Toque no ícone da arma embaixo para trocar');
    if (weapon(p) === 'precisao' || (p.att[p.cur] && p.att[p.cur].optic)) hint(p, 'mira', 'Dois toques no lado direito: entra e sai da mira', 'Clique direito: mira', 'Botão MIRA: entra e sai da mira');
    if (p.aimItem) hint(p, 'pegar', 'Mirando num item: toque para pegar', 'Mirando num item: clique para pegar');
    if (p.blockT > 0.05 && !p.cover) hint(p, 'abrigo', 'Encostou: pare para se abrigar, ou continue andando para passar por cima', 'Encostou: pare para se abrigar, ou continue andando para passar por cima');
    if (G.t > 45 && !p.prone) hint(p, 'deitar', 'Segure AGACHAR para deitar', 'Z: deita (mira mais firme, mais difícil de acertar)', 'Segure AGACHAR para deitar');
    if (p.hp < 30) hint(p, 'vida', 'Pouca vida: procure abrigo e use bandagem ou kit médico', 'Pouca vida: procure abrigo e use bandagem ou kit médico');
    if (p.segs && p.segs.length && G.t > 40) hint(p, 'escudo', 'A barra azul em 3 partes é o escudo: cada colete enche uma parte', 'A barra azul em 3 partes é o escudo: cada colete enche uma parte');
  }
  // nome em cima da cabeça: aliado em azul, inimigo em vermelho; encolhe e some com a distância; inimigo só aparece se está à vista
  var nameV = new THREE.Vector3(), losCache = {};
  function drawNames(p, vx, vy, vw, vh, u) {
    if (!p.cam || p.state === 'plane' || G.st !== 'play') return;
    var g = hx, list = [];
    players.forEach(function (o) { if (o && o !== p && o.state !== 'out' && o.state !== 'rv' && o.state !== 'plane' && o.state !== 'down' && rvSame(o, p)) list.push({ a: o, en: foe(p, o) && !(isArena() && !dmFFA()), nm: o.name }); });
    bots.forEach(function (b, i) { if (!b.dead && !b.chute) list.push({ a: b, en: true, nm: b.name || botName(i), bot: i }); });
    var tnow = performance.now();
    // quem caiu: capacete com X em cima, some aos poucos
    var downs = [];
    bots.forEach(function (b) { if (b.dead && b.dead < 9 && !b.chute) downs.push({ a: b, t: b.dead, y: 1.0, en: true }); });
    players.forEach(function (o) { if (o && o !== p && (o.state === 'down' || (o.state === 'out' && G.t - (o.outT || 0) < 9))) downs.push({ a: o, t: 0, y: o.state === 'down' ? 1.0 : 0.8, en: foe(p, o), mate: o.state === 'down' && !foe(p, o) }); });
    downs.forEach(function (D0) {
      var a = D0.a, d = Math.hypot(a.x - p.x, a.z - p.z); if (d > 45 || d < 0.8) return;
      nameV.set(a.x, a.y + D0.y + 0.6, a.z).project(p.cam); if (nameV.z > 1 || Math.abs(nameV.x) > 1.05 || Math.abs(nameV.y) > 1.05) return;
      var sx = vx + (nameV.x + 1) / 2 * vw, sy = vy + (1 - nameV.y) / 2 * vh, k = clamp(1.3 - d / 45, 0.45, 1.1);
      g.globalAlpha = clamp((9 - D0.t) / 2, 0, 1) * clamp((45 - d) / 10, 0, 1);
      helmetX(g, sx, sy, 10 * u * k, D0.mate ? '#8be37f' : D0.en ? '#ff6a5a' : '#6ab8ff');
      if (D0.mate) txt('levante!', sx, sy + 15 * u * k, 10 * u * k + 2, '#8be37f', 'center', true);
      g.globalAlpha = 1;
    });
    var placed = []; // nomes que se cruzam sobem um em cima do outro (o mais perto fica embaixo)
    list.forEach(function (L) { L.d = Math.hypot(L.a.x - p.x, L.a.z - p.z); }); list.sort(function (A, B) { return A.d - B.d; });
    list.forEach(function (L) {
      var a = L.a, d = Math.hypot(a.x - p.x, a.z - p.z), max = L.en ? 22 : 45; if (d > max || d < 1.2) return; // nomes pequenos: inimigo só de perto
      if (L.en) { var key = p.slot + ':' + (L.bot !== undefined ? 'b' + L.bot : 'p' + a.slot), c = losCache[key]; if (!c || tnow - c.t > 300) { c = losCache[key] = { t: tnow, v: W.los(p.x, p.y + 1.6, p.z, a.x, a.y + 1.7, a.z) && !smokeBlocks(p.x, p.y + 1.6, p.z, a.x, a.y + 1.7, a.z) }; } if (!c.v) return; }
      nameV.set(a.x, a.y + 2.15, a.z).project(p.cam); if (nameV.z > 1 || Math.abs(nameV.x) > 1.05 || Math.abs(nameV.y) > 1.05) return;
      var sx = vx + (nameV.x + 1) / 2 * vw, sy = vy + (1 - nameV.y) / 2 * vh, k = clamp(1.25 - d / max, 0.45, 1), al = clamp((max - d) / (max * 0.25), 0, 1);
      var fs = 7.5 * u * k + 2; g.font = font(fs); var tw = g.measureText(L.nm).width + fs * 1.6;
      for (var tries = 0; tries < 6; tries++) { var hit = placed.some(function (R) { return Math.abs(R.x - sx) < (R.w + tw) / 2 && Math.abs(R.y - sy) < (R.h + fs) / 2; }); if (!hit) break; sy -= fs * 1.05; }
      placed.push({ x: sx, y: sy, w: tw, h: fs });
      g.globalAlpha = al * 0.92; txt(L.nm, sx + fs * 0.7, sy, fs, L.en ? '#ff8a7a' : '#8ac8ff', 'center'); if (PDB.drawRank) PDB.drawRank(g, PDB.rankIdx(a.lv || (L.bot !== undefined ? botLv(L.bot) : 1)), sx - tw / 2 + fs * 0.55, sy, fs * 0.62); g.globalAlpha = 1; // patente ao lado do nome
    });
  }
  function drawHud(p, vx, vy, vw, vh, n, touch) {
    var g = hx, u = Math.min(vh / 360, vw / 520) * (touch ? 0.82 : 1); /* celular: painel menor, sobra tela para o jogo */
    drawNames(p, vx, vy, vw, vh, u);
    if (p.pick) { drawPick(p, vx, vy, vw, vh, u); return; }
    if (p.prot > 0 && p.state === 'alive') txt('PROTEGIDO ' + Math.ceil(p.prot) + ' s', vx + vw / 2, vy + vh * 0.62, 11 * u, '#9fe08a', 'center'); // acabou de renascer
    g.save(); g.beginPath(); g.rect(vx, vy, vw, vh); g.clip();
    if (p.hurt > 0 && p.state !== 'out') {
      var a = clamp(p.hurt, 0, 0.4) * 1.2, cx0 = vx + vw / 2, cy0 = vy + vh / 2;
      var gr = g.createRadialGradient(cx0, cy0, Math.min(vw, vh) * 0.3, cx0, cy0, Math.max(vw, vh) * 0.7);
      gr.addColorStop(0, 'rgba(200,0,0,0)'); gr.addColorStop(1, 'rgba(200,20,10,' + a.toFixed(2) + ')'); g.fillStyle = gr; g.fillRect(vx, vy, vw, vh);
      if (p.hurtDir !== null && p.hurtDir !== undefined) { g.save(); g.translate(cx0, cy0); g.rotate(-(p.hurtW != null ? angDiff(p.yaw, p.hurtW) : p.hurtDir)); g.fillStyle = 'rgba(255,60,40,' + Math.min(1, a * 1.6).toFixed(2) + ')'; g.beginPath(); g.moveTo(-26 * u, -95 * u); g.lineTo(26 * u, -95 * u); g.lineTo(0, -120 * u); g.closePath(); g.fill(); g.restore(); }
    }
    if (p.state === 'down') { g.fillStyle = 'rgba(120,0,0,.3)'; g.fillRect(vx, vy, vw, vh); }
    if (p.state === 'alive' && p.hp < 30) { // morrendo: borda vermelha pulsando no ritmo do coração
      var lk = 1 - p.hp / 30, pul = 0.55 + 0.45 * Math.abs(Math.sin(performance.now() / 1000 * (2.6 + lk * 1.8)));
      var cx1 = vx + vw / 2, cy1 = vy + vh / 2, gr2 = g.createRadialGradient(cx1, cy1, Math.min(vw, vh) * (0.42 - lk * 0.12), cx1, cy1, Math.max(vw, vh) * 0.66);
      gr2.addColorStop(0, 'rgba(160,0,0,0)'); gr2.addColorStop(1, 'rgba(190,10,0,' + ((0.35 + lk * 0.4) * pul).toFixed(2) + ')'); g.fillStyle = gr2; g.fillRect(vx, vy, vw, vh);
    }
    if ((p.gas || 0) > 0.03 && p.state !== 'out') {
      var gk2 = p.gas, cxg = vx + vw / 2, cyg = vy + vh / 2, pul = 0.85 + Math.sin(performance.now() / 260) * 0.15;
      var gg = g.createRadialGradient(cxg, cyg, Math.min(vw, vh) * 0.15, cxg, cyg, Math.max(vw, vh) * 0.75);
      gg.addColorStop(0, 'rgba(150,190,60,' + (0.12 * gk2).toFixed(3) + ')'); gg.addColorStop(1, 'rgba(70,100,20,' + (0.55 * gk2 * pul).toFixed(3) + ')');
      g.fillStyle = gg; g.fillRect(vx, vy, vw, vh);
      if (p.oz && isGroundState(p.state)) { // seta para a área segura
        var zd = angDiff(p.yaw, Math.atan2(-(zone.cx - p.x), -(zone.cz - p.z)));
        g.save(); g.translate(cxg, cyg); g.rotate(-zd); g.fillStyle = 'rgba(235,255,150,.95)'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, -92 * u); g.lineTo(16 * u, -66 * u); g.lineTo(6 * u, -66 * u); g.lineTo(6 * u, -50 * u); g.lineTo(-6 * u, -50 * u); g.lineTo(-6 * u, -66 * u); g.lineTo(-16 * u, -66 * u); g.closePath(); g.fill(); g.stroke(); g.restore();
      }
    }
    var cx = vx + vw / 2, cy = vy + vh / 2;
    var at = curAtt(p);
    if (p.ads && at.optic === 'scope' && p.state === 'alive') { // luneta
      var rr = Math.min(vw, vh) * 0.44;
      g.fillStyle = '#050505'; g.beginPath(); g.rect(vx, vy, vw, vh); g.arc(cx, cy, rr, 0, 6.29, true); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineWidth = 1.5 * u; g.beginPath(); g.moveTo(cx - rr, cy); g.lineTo(cx + rr, cy); g.moveTo(cx, cy - rr); g.lineTo(cx, cy + rr); g.stroke();
      g.strokeStyle = '#ff3b2f'; g.beginPath(); g.arc(cx, cy, 3 * u, 0, 6.29); g.stroke();
      if (p.brAir !== undefined) { // fôlego: barra fina embaixo da luneta
        var bw2 = 70 * u, bx2 = cx - bw2 / 2, by2 = cy + rr - 18 * u, k2 = p.brTired > 0 ? 1 - p.brTired / 3.5 : p.brAir / 4;
        g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(bx2, by2, bw2, 3 * u); g.fillStyle = p.brTired > 0 ? '#ff8a3a' : p.brHold ? '#9fe08a' : 'rgba(230,225,205,.75)'; g.fillRect(bx2, by2, bw2 * clamp(k2, 0, 1), 3 * u);
        txt(p.brHold ? 'PRENDENDO A RESPIRAÇÃO' : p.brTired > 0 ? 'OFEGANTE' : (touch || p.src === 'pad' ? 'PRENDER: segura o ar' : 'SHIFT: prender a respiração'), cx, by2 - 8 * u, 8 * u, p.brTired > 0 ? '#ff9a5a' : '#d8d0b4', 'center');
      }
    } else if (p.ads && at.optic === 'holo' && p.state === 'alive') {
      g.strokeStyle = 'rgba(255,60,40,.9)'; g.lineWidth = 2 * u; g.beginPath(); g.arc(cx, cy, 11 * u, 0, 6.29); g.stroke(); g.fillStyle = '#ff3b2f'; g.beginPath(); g.arc(cx, cy, 2.2 * u, 0, 6.29); g.fill();
    }
    // números de dano subindo
    dmgNums.forEach(function (d) {
      var v = new THREE.Vector3(d.x, d.y + (0.9 - d.t) * 1.2, d.z).project(p.cam);
      if (v.z > 1 || v.x < -1 || v.x > 1 || v.y < -1 || v.y > 1) return;
      g.globalAlpha = clamp(d.t / 0.4, 0, 1);
      txt(String(d.v), vx + (v.x + 1) / 2 * vw, vy + (1 - v.y) / 2 * vh, (d.head ? 19 : 15) * u, d.kill ? '#ff5a3a' : d.head ? '#ffd04a' : '#fff', 'center', true);
      g.globalAlpha = 1;
    });
    if (p.state === 'alive' && !(p.ads && at.optic)) {
      var gap = (6 + p.recoil * 10 + (Math.hypot(p.in.mx, p.in.my) > 0.2 ? 4 : 0)) * u, len = 7 * u;
      var cross = function () { g.beginPath(); g.moveTo(cx - gap - len, cy); g.lineTo(cx - gap, cy); g.moveTo(cx + gap, cy); g.lineTo(cx + gap + len, cy); g.moveTo(cx, cy - gap - len); g.lineTo(cx, cy - gap); g.moveTo(cx, cy + gap); g.lineTo(cx, cy + gap + len); g.stroke(); };
      g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 4 * u; cross(); g.strokeStyle = '#fff'; g.lineWidth = 2 * u; cross();
      if (p.aimItem && items[p.aimItem.id]) { // item na mira: cantos travados na cor da raridade e o nome
        var it = p.aimItem, rc = it.kind.indexOf('w_') === 0 ? RAR[it.rar || 0].col : RARITY[it.kind] || '#fff', q = 16 * u, ql = 7 * u;
        g.strokeStyle = rc; g.lineWidth = 3 * u; g.beginPath();
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) { g.moveTo(cx + c[0] * q, cy + c[1] * (q - ql)); g.lineTo(cx + c[0] * q, cy + c[1] * q); g.lineTo(cx + c[0] * (q - ql), cy + c[1] * q); });
        g.stroke();
        if (it.kind.indexOf('w_') !== 0) {
          var nm = KNAME[it.kind] || (it.kind.indexOf('m_') === 0 && MELEE[it.kind.slice(2)] ? MELEE[it.kind.slice(2)].name + ' (dano ' + MELEE[it.kind.slice(2)].dmg + ', sua: ' + MELEE[p.melee || 'faca'].dmg + ')' : 'Item');
          txt(nm, cx, cy + 36 * u, 16 * u, rc, 'center', true);
          txt(p.src === 'key' || (p.src === 'dev' && !G.touch) || p.kbm ? 'Clique ou E: pegar' : 'Toque para pegar', cx, cy + 54 * u, 13 * u, '#e9dfc4', 'center', true);
        }
      }
      if (p.hitMark > 0 || p.killMark > 0) { g.strokeStyle = p.killMark > 0 ? '#ff2a1a' : p.hitMark > 0.2 ? '#ffd04a' : '#fff'; g.lineWidth = (p.killMark > 0 ? 4.5 : 3) * u; var h = (p.killMark > 0 ? 13 : 9) * u; g.beginPath(); g.moveTo(cx - h, cy - h); g.lineTo(cx - h / 2, cy - h / 2); g.moveTo(cx + h, cy - h); g.lineTo(cx + h / 2, cy - h / 2); g.moveTo(cx - h, cy + h); g.lineTo(cx - h / 2, cy + h / 2); g.moveTo(cx + h, cy + h); g.lineTo(cx + h / 2, cy + h / 2); g.stroke(); }
    }
    // vida, colete, nome
    var bw = Math.min(150 * u, vw * 0.36), bx, by;
    if (touch) { bx = vx + 14 * u; by = vy + 40 * u + 40; } else { bx = vx + 14 * u; by = vy + vh - 46 * u; }
    g.fillStyle = p.color; g.fillRect(bx, by - 19 * u, 10 * u, 10 * u);
    PDB.drawRank(g, PDB.rankIdx(p.lv || 1), bx + 28 * u, by - 14 * u, 10 * u);
    txt(p.name + ' · ' + PDB.rankName(p.lv || 1) + ' · Nv ' + (p.lv || 1) + (p.afk ? ' (sem conexão)' : ''), bx + 42 * u, by - 14 * u, 14 * u, '#fff');
    drawPromo(g, p, vx, vy, vw, vh, u, hudDt);
    if (p.armorBreak > 0 && p.state === 'alive') { // colete quebrando no meio da tela: o ícone racha e as metades se separam (rápido, acima da mira)
      var ab0 = 1 - p.armorBreak / 0.8, abA = ab0 < 0.15 ? ab0 / 0.15 : 1 - (ab0 - 0.15) / 0.85, abX = vx + vw / 2, abY = vy + vh / 2 - 92 * u, abS = (p.armorAll ? 34 : 26) * u * (1 + ab0 * 0.35), abD = ab0 * 26 * u;
      g.save(); g.globalAlpha = clamp(abA, 0, 1);
      [-1, 1].forEach(function (sd) { g.save(); g.beginPath(); if (sd < 0) { g.moveTo(abX - abS * 2, abY - abS * 2); g.lineTo(abX + abS * 0.1, abY - abS * 2); g.lineTo(abX - abS * 0.25, abY - abS * 0.3); g.lineTo(abX + abS * 0.2, abY + abS * 0.25); g.lineTo(abX - abS * 0.1, abY + abS * 2); g.lineTo(abX - abS * 2, abY + abS * 2); } else { g.moveTo(abX + abS * 2, abY - abS * 2); g.lineTo(abX + abS * 0.1, abY - abS * 2); g.lineTo(abX - abS * 0.25, abY - abS * 0.3); g.lineTo(abX + abS * 0.2, abY + abS * 0.25); g.lineTo(abX - abS * 0.1, abY + abS * 2); g.lineTo(abX + abS * 2, abY + abS * 2); } g.clip(); g.translate(abX + sd * abD, abY + abD * 0.4); g.rotate(sd * ab0 * 0.35); var vk = abS / 30; g.beginPath(); ICONS.vest.forEach(function (pl) { g.moveTo(pl[0] * vk, pl[1] * vk); for (var q = 2; q < pl.length; q += 2) g.lineTo(pl[q] * vk, pl[q + 1] * vk); g.closePath(); }); g.fillStyle = '#7fb8e8'; g.fill(); g.lineWidth = 3 * u; g.strokeStyle = 'rgba(10,20,30,.9)'; g.stroke(); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(-12 * vk, -9 * vk, 24 * vk, 4 * vk); g.restore(); });
      for (var abi = 0; abi < 7; abi++) { var aa = abi * 0.9 + 0.3, ar = abS * (0.6 + ab0 * 1.6); g.fillStyle = '#cfe8ff'; g.fillRect(abX + Math.cos(aa) * ar - 2 * u, abY + Math.sin(aa) * ar - 2 * u, 4 * u, 4 * u); }
      txt(p.armorAll ? 'COLETE DESTRUÍDO' : 'COLETE QUEBROU', abX, abY + abS + 18 * u, 15 * u, '#9fd0ff', 'center', true); g.restore();
    }
    bar(bx, by, bw, 11 * u, p.hp / 100, p.hp > 50 ? '#6ad25a' : p.hp > 25 ? '#ffb02e' : '#ff5a3a');
    // escudo: 3 partes (cada colete enche uma), com o ícone do colete
    var sgw = (bw - 4 * u) / 3, sgs = p.segs || [];
    for (var si2 = 0; si2 < 3; si2++) { var sq = sgs[si2]; g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(bx + si2 * (sgw + 2 * u), by + 14 * u, sgw, 8 * u); if (sq) { g.fillStyle = SEG_COL[sq.q]; g.fillRect(bx + si2 * (sgw + 2 * u), by + 14 * u, sgw * clamp(sq.hp / SEG_HP[sq.q], 0, 1), 8 * u); } }
    if (!sgs.length && p.arL && p.ar > 0) bar(bx, by + 14 * u, bw, 8 * u, p.ar / 100, '#4aa8ff'); // jogador de outro aparelho
    txt(String(Math.ceil(p.hp)), bx + bw + 8 * u, by + 6 * u, 15 * u, '#fff', 'left', true);
    drawWeaponIcon(g, 'vest', bx + bw + 16 * u, by + 18 * u, 16 * u, '#9fd0ff', 'rgba(0,0,0,.7)');
    var stK = p.state === 'down' ? 2 : p.prone ? 3 : p.crouch || (p.slide > 0) ? 1 : 0;
    if (stK === 1 || stK === 3) { // postura: só aparece agachado ou deitado (em pé é o normal), pequena e discreta
      var sx0 = bx + 9 * u, sy0 = touch ? by + 40 * u : by - 34 * u, sk = 0.62 * u;
      g.save(); g.globalAlpha = 0.85; g.translate(sx0, sy0); g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(0, 0, 9 * u, 0, 6.29); g.fill();
      var stC = stK === 2 ? '#ff8a5a' : stK === 3 ? '#9fe08a' : stK === 1 ? '#ffd37a' : '#e9dfc4', R = function (x, y, w, h) { g.fillRect(x * sk, y * sk, w * sk, h * sk); };
      g.fillStyle = stC;
      if (stK === 0) { g.beginPath(); g.arc(0, -9.5 * sk, 2.6 * sk, 0, 6.29); g.fill(); R(-3, -6.5, 6, 8); R(-3, 1.5, 2.4, 9); R(0.6, 1.5, 2.4, 9); R(-5, -6, 2, 6); R(3, -6, 2, 6); }
      else if (stK === 1) { g.beginPath(); g.arc(1.5, -5 * sk, 2.6 * sk, 0, 6.29); g.fill(); g.save(); g.rotate(0.35); R(-2.5, -2.5, 6, 7); g.restore(); R(-4.5, 4.5, 8, 2.6); R(1.5, 4.5, 2.6, 5.5); R(-5, 6.5, 2.6, 3.5); }
      else if (stK === 3) { g.beginPath(); g.arc(-9 * sk, 2 * sk, 2.6 * sk, 0, 6.29); g.fill(); R(-6.5, 0.5, 9, 4); R(2.5, 1.5, 8, 2); R(2.5, 3.4, 8, 1.8); R(-10, 4.5, 6, 1.6); }
      else { g.beginPath(); g.arc(-9 * sk, 3 * sk, 2.6 * sk, 0, 6.29); g.fill(); R(-6.5, 1, 9, 4.5); R(2.5, 1.5, 8, 2.2); R(2.5, 3.6, 8, 2.2); }
      g.restore();
    }
    if (!touch) txt((sgs.length || p.arL || 0) + '/3', bx + bw + 27 * u, by + 19 * u, 11 * u, '#9fd0ff');
    // arma e munição
    var wk = weapon(p), Wd = WEAPONS[wk], ax = vx + vw - 14 * u, ay = touch ? vy + 40 * u : vy + vh - 30 * u;
    if (touch) ax = vx + vw - (n !== 3 ? 104 : 14) * u;
    if (p.killMark > 0) {
      var dShow = p.deathCam && G.t < p.deathCam.end && (p.state === 'down' || p.state === 'out'); // morreu na mesma hora: o aviso do abate vai para baixo do quadro de quem te abateu
      var ki = p.killInfo || {}, kal = clamp(p.killMark / 0.4, 0, 1), kpop = dShow ? 1 : 1 + Math.max(0, p.killMark - 1.3) * 1.2, ky = dShow ? deathY(p, vy, vh, u) + 108 * u : cy - 64 * u; /* sem crescer, abaixo do quadro (que termina 48 abaixo do topo dele) */
      g.globalAlpha = kal;
      if (ki.rev) { helmetX(g, cx, ky - 30 * u, 15 * u * kpop, '#ff9a2e'); txt('VINGANÇA!', cx, ky, 28 * u * kpop, '#ff9a2e', 'center', true); }
      else if (ki.hs) { helmetX(g, cx, ky - 30 * u, 15 * u * kpop, '#ffd04a'); txt('HEADSHOT', cx, ky, 26 * u * kpop, '#ffd04a', 'center', true); }
      else { helmetX(g, cx, ky - 26 * u, 12 * u * kpop, '#ff6a5a'); txt('ABATIDO', cx, ky, 20 * u * kpop, '#ff5a3a', 'center', true); }
      txt((ki.nm || 'Inimigo') + '   +' + (ki.xp || 100) + ' XP', cx, ky + 21 * u, 13 * u, '#fff', 'center', true);
      g.globalAlpha = 1;
    }
    var dcm = p.deathCam; if (dcm && G.t < dcm.end && (p.state === 'down' || p.state === 'out')) { // câmera de morte: quem te abateu e com qual arma
      var da = clamp((dcm.end - G.t) / 0.4, 0, 1); g.globalAlpha = da; var dy0 = deathY(p, vy, vh, u);
      g.fillStyle = 'rgba(40,6,4,.72)'; g.fillRect(cx - 190 * u, dy0 - 26 * u, 380 * u, 74 * u);
      txt('ABATIDO POR', cx, dy0 - 8 * u, 11 * u, '#ffb0a0', 'center'); txt(dcm.nm, cx, dy0 + 14 * u, 22 * u, '#ff5a3a', 'center', true);
      txt((dcm.wn ? dcm.wn + ' · ' : '') + 'Abata ' + dcm.nm + ' para a VINGANÇA: +150 XP', cx, dy0 + 36 * u, 10 * u, '#ffe0b0', 'center');
      g.globalAlpha = 1;
    } else if (p.nemesis && p.state === 'alive' && G.st === 'play') txt('Vingança: ' + p.nemesis, vx + vw - 12 * u, vy + vh * 0.42, 10 * u, '#ff9a2e', 'right', true);
    if (G.st === 'play' && p.state !== 'plane') { // contador de abates da partida, sempre à vista
      var qbB = 0; if (!touch && vy < 4) { var qbe = document.getElementById('qbar'); if (qbe && !qbe.hidden) qbB = (qbe.getBoundingClientRect().bottom + 6) * (hud.width / Math.max(1, innerWidth)); } // no PC o contador fica abaixo dos botões do canto
      var kcx = touch ? bx : vx + 12 * u, kcy = touch ? by + 46 * u : Math.max(vy + 10 * u, qbB), kw = 74 * u, khh = 34 * u;
      g.fillStyle = 'rgba(12,14,10,.72)'; g.fillRect(kcx, kcy, kw, khh); g.fillStyle = p.color; g.fillRect(kcx, kcy, 3 * u, khh);
      g.strokeStyle = '#ffcf4a'; g.lineWidth = 2 * u; g.beginPath(); g.arc(kcx + 18 * u, kcy + khh / 2, 8 * u, 0, 6.29); g.moveTo(kcx + 6 * u, kcy + khh / 2); g.lineTo(kcx + 30 * u, kcy + khh / 2); g.moveTo(kcx + 18 * u, kcy + 5 * u); g.lineTo(kcx + 18 * u, kcy + khh - 5 * u); g.stroke();
      txt(String(p.kills || 0), kcx + 36 * u, kcy + 13 * u, 21 * u, p.killMark > 0 ? '#ffd04a' : '#fff', 'left', true);
      txt('ABATES', kcx + 36 * u, kcy + 28 * u, 8.5 * u, '#cfc7ad', 'left');
      if (rvOn() && p.src !== 'net') { // dinheiro da partida (paga o Posto de Resgate)
        var mcx = kcx + kw + 4 * u, mw = 78 * u; g.fillStyle = 'rgba(12,14,10,.72)'; g.fillRect(mcx, kcy, mw, khh); g.fillStyle = '#ffd45a'; g.fillRect(mcx, kcy, 3 * u, khh);
        txt('$' + (p.cash || 0), mcx + 10 * u, kcy + 13 * u, 19 * u, p.cashPop && p.cashPop.t > 0 ? '#fff3b0' : '#ffd45a', 'left', true); txt('DINHEIRO', mcx + 10 * u, kcy + 28 * u, 8.5 * u, '#cfc7ad', 'left');
        if (p.cashPop && p.cashPop.t > 0) { p.cashPop.t -= hudDt || 0.016; g.save(); g.globalAlpha = clamp(p.cashPop.t, 0, 1); txt('+$' + p.cashPop.v, mcx + mw + 6 * u, kcy + 13 * u - (1.6 - p.cashPop.t) * 10 * u, 13 * u, '#ffe98a', 'left', true); g.restore(); }
      }
    }
    if (p.chalPop && p.chalPop.t > 0) {
      var cpw = Math.min(vw * 0.8, 360 * u), cpx = cx - cpw / 2, cpy = vy + (touch ? 120 : 44) * u, cal = clamp(p.chalPop.t, 0, 1);
      g.globalAlpha = cal; g.fillStyle = 'rgba(18,22,12,.9)'; g.fillRect(cpx, cpy, cpw, 58 * u); g.fillStyle = '#8be37f'; g.fillRect(cpx, cpy, cpw, 3 * u);
      txt('DESAFIO CUMPRIDO', cx, cpy + 14 * u, 15 * u, '#8be37f', 'center', true);
      txt(p.chalPop.txt, cx, cpy + 31 * u, 12 * u, '#fff', 'center');
      txt('Ganhou ' + p.chalPop.rw + '. Equipe no Arsenal.', cx, cpy + 46 * u, 11 * u, '#ffd37a', 'center');
      g.globalAlpha = 1;
    }
    if (p.veh) {
      var V = VT[p.veh.t]; txt(V.name + '  ' + Math.round(Math.abs(p.veh.speed) * 3.6) + ' km/h', cx, vy + vh - 30 * u, 15 * u, '#fff', 'center', true);
      bar(cx - 70 * u, vy + vh - 18 * u, 140 * u, 7 * u, p.veh.hp / V.hp, p.veh.hp / V.hp > 0.35 ? '#e9dfc4' : '#ff5a3a');
      var vwarn = p.veh.rkWarn > G.t ? 'BAZUCA MIRANDO EM VOCÊ!' : p.veh.hp / V.hp < 0.35 ? (p.veh.t === 'heli' ? 'HELICÓPTERO EM PERIGO: POUSE!' : 'VEÍCULO EM PERIGO!') : '';
      if (vwarn && (G.t * 3 | 0) % 2 === 0) txt(vwarn, cx, vy + vh - 52 * u, 16 * u, '#ff5a3a', 'center', true);
    }
    if (isGroundState(p.state) && p.in && p.in.gaim && (p.gren || p.smk)) {
      // preparando a granada: mostra qual tipo vai sair (deslize o dedo para cima ou para baixo para trocar)
      var gS = p.gtype === 'smoke', gn = gS ? (p.smk || 0) : (p.gren || 0), gy1 = cy - 92 * u, bw = 190 * u;
      g.fillStyle = 'rgba(12,14,10,.72)'; g.fillRect(cx - bw / 2, gy1 - 18 * u, bw, 36 * u);
      iconCard(g, cx - bw / 2 + 6 * u, gy1 - 13 * u, 34 * u, 26 * u, true, gS ? 'smoke' : 'gren', false);
      txt((gS ? 'Fumaça' : 'Granada explosiva') + ' ×' + gn, cx - bw / 2 + 48 * u, gy1 - 3 * u, 15 * u, gn ? '#ffcf4a' : '#ff7a5a', 'left', true);
      txt(p.src === 'pad' || G.touch ? 'deslize: ' + Math.round(8 + 14 * (p.gpow === undefined ? 0.5 : p.gpow)) + ' de força · solte: joga' : 'H troca', cx - bw / 2 + 48 * u, gy1 + 11 * u, 10 * u, '#cfc9b4', 'left');
    }
    arenaHud(p, cx, cy, u);
    var ins = smokeClouds.length ? inSmoke(p.cam.position.x, p.cam.position.y, p.cam.position.z) : 0; if (ins > 0.02) { g.fillStyle = 'rgba(200,201,196,' + (0.93 * ins).toFixed(2) + ')'; g.fillRect(vx, vy, vw, vh); } // dentro da fumaça não se vê nada
    var fallHi = p.state === 'alive' && !p.ground && !p.veh && p.vy < -6 && p.y - W.floorAt(p.x, p.z, p.y) > 5;
    if ((p.chuteWarn || fallHi) && (performance.now() / 300 | 0) % 2 === 0) { var cwT = 'ABRA O PARAQUEDAS! ' + (touch || p.src === 'pad' ? '(PULAR)' : '(ESPAÇO)'); g.font = font(22 * u, true); var cww = g.measureText(cwT).width + 30 * u; plate(g, cx - cww / 2, vy + vh * 0.3 - 18 * u, cww, 36 * u, u, '#ff3a2a'); txt(cwT, cx, vy + vh * 0.3, 22 * u, '#ff6a4a', 'center', true); }
    if (p.hintT > 0 && p.hintTxt) { var ha = clamp(p.hintT, 0, 1); g.globalAlpha = ha; var hf = touch ? 10.5 : 11; g.font = font(hf * u); var hw2 = g.measureText(p.hintTxt).width + 26 * u, hy2 = vy + (touch ? 66 * u : vh * 0.84); /* no celular: pequeno, lá em cima, longe da mira */
      if (touch && vy < 4) { var te2 = document.getElementById('toast'); if (te2 && !te2.hidden) { var tr2 = te2.getBoundingClientRect(); if (tr2.height) hy2 = Math.max(hy2, (tr2.bottom + 6) * (hud.width / Math.max(1, innerWidth)) + hf * u); } } /* com aviso grande na tela, a dica fica logo abaixo dele */ plate(g, cx - hw2 / 2 - 8 * u, hy2 - hf * 0.95 * u, hw2 + 16 * u, hf * 1.9 * u, u, '#ffcf4a'); g.fillStyle = '#ffcf4a'; g.beginPath(); var chx = cx - hw2 / 2 + 2 * u; g.moveTo(chx, hy2 - 4 * u); g.lineTo(chx + 5 * u, hy2); g.lineTo(chx, hy2 + 4 * u); g.fill(); txt(p.hintTxt, cx + 6 * u, hy2, hf * u, '#ffe9a0', 'center'); g.globalAlpha = 1; }
    if (isGroundState(p.state)) {
      var totalAmmo = p.mag[p.cur] + p.res[wk];
      if (!p.blade && p.w[p.cur]) {
        if (totalAmmo === 0) txt('SEM MUNIÇÃO: procure caixas, baús ou troque de arma', cx, cy + 46 * u, 13 * u, '#ff7a5a', 'center');
        else if (p.res[wk] === 0 && p.mag[p.cur] <= Wd.mag * 0.3) txt('Munição acabando', cx, cy + 46 * u, 13 * u, '#ffb45a', 'center');
        else if (p.mag[p.cur] === 0 && p.reload <= 0) txt('Recarregue', cx, cy + 46 * u, 13 * u, '#ffb45a', 'center');
      }
      if (!touch) {
        // inventário: cartões com o desenho de cada arma; a que está na mão fica amarela, as outras cinza
        var cw2 = 58 * u, ch2 = 26 * u, cs = curSlot(p), bx0 = ax - (cw2 * 3 + 12 * u), by0 = ay - 70 * u;
        for (var si = 0; si < 3; si++) {
          var wkS = si < 2 ? p.w[si] : (p.melee || 'faca');
          iconCard(g, bx0 + si * (cw2 + 6 * u), by0, cw2, ch2, si === cs, wkS, !wkS);
        }
        if (p.blade) txt(bladeName(p), ax, ay - 8 * u, 20 * u, '#fff', 'right', true);
        else {
          var rr0 = (p.rar && p.rar[p.cur]) || 0;
          txt(p.reload > 0 ? 'recarregando…' : Wd.name + (rr0 ? ' · ' + RAR[rr0].name : '') + (wMastery(p, wk) ? ' ★' + wMastery(p, wk) : ''), ax, ay - 24 * u, 13 * u, rr0 ? RAR[rr0].col : '#e9dfc4', 'right');
          txt(p.mag[p.cur] + ' / ' + p.res[wk], ax, ay - 4 * u, 22 * u, p.mag[p.cur] === 0 ? '#ff7a5a' : '#fff', 'right', true);
        }
        var gtS = p.gtype === 'smoke', kb = p.src === 'dev', gw = 26 * u, gh = 20 * u, gx = ax - gw * 2 - 54 * u, gy0 = ay + 6 * u;
        iconCard(g, gx, gy0, gw, gh, !gtS, 'gren', !(p.gren > 0)); txt('×' + (p.gren || 0), gx + gw + 3 * u, gy0 + gh / 2, 12 * u, !gtS ? '#ffcf4a' : '#cfc9b4', 'left', true);
        iconCard(g, gx + gw + 26 * u, gy0, gw, gh, gtS, 'smoke', !(p.smk > 0)); txt('×' + (p.smk || 0), gx + gw * 2 + 29 * u, gy0 + gh / 2, 12 * u, gtS ? '#ffcf4a' : '#cfc9b4', 'left', true);
        if (kb) txt('G granada   H troca o tipo', ax, ay + 36 * u, 10 * u, '#b9d38a', 'right');
        if (kb) txt('Rodinha: trocar   G segurado: mira da granada   X: soltar   T: marcar', ax, ay + 48 * u, 10 * u, '#cfc7ad', 'right');
      }
    }
    var air = p.state === 'plane' || p.state === 'fall' || p.state === 'chute';
    if (n !== 3) { var ms = air ? Math.min(150 * u, vh * 0.34) : (touch ? 74 : 84) * u; drawMap(vx + vw - ms - 10 * u, vy + (touch ? 52 : 10) * u, ms, p); }
    drawPings(p, vx, vy, vw, vh, u);
    if (air) { var rp2 = p.state === 'plane' ? routePos(route.t) : p; txt('Embaixo: ' + W.regionAt(rp2.x, rp2.z), cx, vy + (touch ? 110 : 62) * u, (touch ? 18 : 12) * u, '#ffe08a', 'center', true); }
    // avisos
    var msg = '', mcol = '#fff', msgLow = false;
    if (p.state === 'plane') { msg = (p.src === 'key' ? 'Setas: olhar em volta · OK/espaço: saltar' : p.src === 'dev' && !G.touch ? 'Mexa o mouse para olhar em volta · ESPAÇO para saltar' : 'Arraste para olhar em volta · toque PULAR para saltar'); mcol = '#ffe08a'; }
    else if (p.state === 'fall') msg = 'Caindo! Mire o lugar e use o movimento para planar';
    else if (p.state === 'chute') msg = 'Paraquedas aberto: escolha onde pousar';
    else if (p.state === 'down') msg = 'ABATIDO: fique perto de um colega ' + fmtTime(p.downT);
    else if (p.state === 'rv') { msg = rvDuel ? 'ARENA DA REVANCHE: duelo em andamento, você é o próximo' : 'ARENA DA REVANCHE: procurando um adversário…'; mcol = '#ffcf7a'; }
    else if (p.state === 'out') msg = isArena() && p.respawnT > 0 ? 'Você volta em ' + Math.ceil(p.respawnT) + ' s' : isArena() && G.st === 'play' ? 'Você volta na próxima rodada. Assistindo o time.' : 'Você está fora. Assistindo o time.';
    else if (p.oz && G.st === 'play') { msg = 'NO GÁS! Siga a seta até a área segura'; mcol = '#d9f27a'; }
    else if (p.prompt && (!touch || p.prompt.indexOf(': ') < 0)) msg = p.prompt;
    if (!msg && p.src === 'dev' && !G.touch && !mouse.locked && !mouse.drag && G.st === 'play') { msg = 'Clique na tela para girar a câmera com o mouse'; msgLow = true; }
    if (cardTarget(p)) { drawCard(p, vx, vy, vw, vh, u, touch); if (msg === p.prompt) msg = ''; }
    if (p.rv && p.state === 'alive') { // duelo da Arena da Revanche: faixa no alto e contagem
      var D0 = p.rv, op0 = D0.a === p ? D0.b : D0.a, left0 = Math.max(0, RV_TIME + 3 - D0.t);
      txt('ARENA DA REVANCHE · vença para voltar ao mapa · ' + fmtTime(left0), cx, vy + (touch ? 150 : 128) * u, (touch ? 15 : 13) * u, '#ffcf7a', 'center', true);
      txt('contra ' + rvNm(op0) + ' · ' + WEAPONS[D0.w].name + ' para os dois', cx, vy + (touch ? 168 : 146) * u, 11 * u, '#f0e6cc', 'center', true);
      if (D0.t < 3.7) txt(D0.t < 3 ? String(3 - Math.floor(D0.t)) : 'LUTEM!', cx, vy + vh * 0.6, 54 * u, '#ffcf7a', 'center', true);
    }
    if (msg && p.state === 'out' && p.killMark > 0 && p.deathCam && G.t < p.deathCam.end) msgLow = true; /* abate e morte juntos: o aviso de baixo não cobre o +XP */
    if (msg) txt(msg, cx, msgLow ? vy + vh * 0.94 : touch ? vy + vh * 0.62 - (p.hintT > 0 && p.hintTxt ? 34 * u : 0) : vy + vh * 0.64, msgLow ? 10 * u : touch ? 15 * u : 13 * u, mcol, 'center'); // aviso do mouse: pequeno, lá embaixo // com dica na tela, o aviso sobe para não ficar um texto em cima do outro
    if (p.state === 'down' && p.revive > 0) { bar(cx - 60 * u, vy + vh * 0.76, 120 * u, 8 * u, p.revive / 3.5, '#8be37f'); }
    g.restore();
    if (n > 1) { g.strokeStyle = p.color; g.lineWidth = 3; g.strokeRect(vx + 1.5, vy + 1.5, vw - 3, vh - 3); }
  }
  function other0(p) { return !!p.w[1 - p.cur]; }
  var fpsShow = 60, fpsAcc = 0, fpsN = 0, sigCol = '#6ad25a', sigTxt = '';
  var joinQR = null, joinQRUrl = '';
  // desenhos simples das armas para as bolinhas do inventário
  // desenhos próprios das armas (caixa de 100 x 40, apontando para a direita): cada item é um polígono [x, y, x, y, ...]
  var ICONS = {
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
  // ícones de verdade: o próprio modelo 3D do item, desenhado uma vez numa imagem pequena (fica guardado)
  var ICON3D = {}, icoScene = null, icoCam = null, icoRT = null, icoPix = null;
  function icon3dKey(k) { k = k === 'branca' ? 'faca' : k; if (WEAPONS[k]) return 'w_' + k; if (MELEE[k]) return 'm_' + k; if (k === 'vest') return 'vest2'; return k; }
  function icon3d(kind) {
    var key = icon3dKey(kind); if (ICON3D[key] !== undefined) return ICON3D[key];
    ICON3D[key] = null;
    try {
      var wide = key[0] === 'w' || key[0] === 'm', Wd = wide ? 256 : 128, Ht = 128;
      if (!icoScene) {
        icoScene = new THREE.Scene(); icoScene.add(new THREE.AmbientLight(0xffffff, 0.6));
        var d1 = new THREE.DirectionalLight(0xffffff, 0.85); d1.position.set(2, 4, 3); icoScene.add(d1);
        var d2 = new THREE.DirectionalLight(0xffe2b0, 0.5); d2.position.set(-3, 1, -2); icoScene.add(d2);
        icoRT = new THREE.WebGLRenderTarget(256, 128); icoPix = new Uint8Array(256 * 128 * 4);
      }
      var m = new THREE.Mesh(itemGeo(key), flatMat), grp = new THREE.Group(); grp.add(m);
      if (key[0] === 'w') { m.rotation.y = Math.PI / 2; grp.rotation.y = -0.45; grp.rotation.x = 0.32; } else if (key[0] === 'm') { grp.rotation.y = 0.5; grp.rotation.x = 0.3; } else { grp.rotation.x = 0.45; grp.rotation.y = 0.6; }
      icoScene.add(grp); grp.updateMatrixWorld(true);
      var bb = new THREE.Box3().setFromObject(grp), c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3()), asp = Wd / Ht, hh = Math.max(sz.y, sz.x / asp) * 0.56;
      icoCam = new THREE.OrthographicCamera(-hh * asp, hh * asp, hh, -hh, -50, 50); icoCam.position.set(c.x, c.y, c.z + 10); icoCam.lookAt(c);
      icoRT.setSize(Wd, Ht);
      var oc = renderer.getClearColor(new THREE.Color()).getHex(), oa = renderer.getClearAlpha(), fog = icoScene.fog;
      renderer.setRenderTarget(icoRT); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(icoScene, icoCam);
      renderer.readRenderTargetPixels(icoRT, 0, 0, Wd, Ht, icoPix);
      renderer.setRenderTarget(null); renderer.setClearColor(oc, oa);
      icoScene.remove(grp);
      var cv = document.createElement('canvas'); cv.width = Wd; cv.height = Ht; var cx2 = cv.getContext('2d'), im = cx2.createImageData(Wd, Ht);
      for (var y = 0; y < Ht; y++) for (var x = 0; x < Wd * 4; x++) im.data[y * Wd * 4 + x] = icoPix[(Ht - 1 - y) * Wd * 4 + x];
      cx2.putImageData(im, 0, 0); cv.wide = wide; ICON3D[key] = cv;
    } catch (e) { ICON3D[key] = null; }
    return ICON3D[key];
  }
  PDB.iconURL = function (kind) { var c = icon3d(kind); try { return c ? c.toDataURL() : ''; } catch (e) { return ''; } };
  function drawWeaponIcon(g, kind, cx, cy, wdt, col, outline) {
    var key = kind === 'branca' ? 'faca' : kind, shapes = ICONS[key];
    var im3 = shapes ? icon3d(kind) : null;
    if (im3) { var iw = im3.wide ? wdt * 1.05 : wdt * 0.82, ih = im3.wide ? iw / 2 : iw; g.save(); if (/\.35\)$/.test(col)) g.globalAlpha = 0.45; g.drawImage(im3, cx - iw / 2, cy - ih / 2, iw, ih); g.restore(); return; }
    g.save(); g.translate(cx, cy);
    if (!shapes) { g.strokeStyle = col; g.lineWidth = wdt * 0.03; g.setLineDash([wdt * 0.05, wdt * 0.05]); g.beginPath(); g.arc(0, 0, wdt * 0.14, 0, 6.283); g.stroke(); g.restore(); return; }
    var k = wdt / (key === 'gren' || key === 'smoke' || key === 'vest' ? 42 : 100);
    g.beginPath();
    shapes.forEach(function (pl) { g.moveTo(pl[0] * k, pl[1] * k); for (var q = 2; q < pl.length; q += 2) g.lineTo(pl[q] * k, pl[q + 1] * k); g.closePath(); });
    g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = wdt * 0.05; g.shadowOffsetY = wdt * 0.02;
    g.fillStyle = col; g.fill('nonzero');
    g.shadowColor = 'transparent'; g.lineJoin = 'round'; g.lineWidth = Math.max(1, wdt * 0.018); g.strokeStyle = outline || 'rgba(0,0,0,.7)'; g.stroke();
    g.restore();
  }
  function iconCard(g, x, y, w, h, on, kind, empty) {
    var r = h * 0.28;
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
    g.fillStyle = on ? 'rgba(255,207,74,.92)' : 'rgba(18,20,14,.58)'; g.fill();
    g.lineWidth = Math.max(1, h * 0.05); g.strokeStyle = on ? '#fff1b8' : 'rgba(255,255,255,.22)'; g.stroke();
    drawWeaponIcon(g, kind, x + w / 2, y + h / 2, w * 0.86, on ? '#2a2410' : empty ? 'rgba(200,194,174,.35)' : '#cfc9b4', on ? 'rgba(255,241,184,.9)' : 'rgba(0,0,0,.75)');
  }
  function drawMicNote() {
    var on = players.filter(function (q) { return q && q.micOn; }); if (!on.length || !G.tv) return;
    var u = Math.min(hud.height / 720, hud.width / 1000), s = 'Microfone ligado: ' + on.map(function (q) { return q.name; }).join(', ');
    hx.font = font(13 * u); var w = hx.measureText(s).width + 34 * u, x = hud.width / 2 - w / 2, y = 32 * u;
    hx.fillStyle = 'rgba(150,20,14,.85)'; hx.fillRect(x, y, w, 22 * u);
    hx.fillStyle = '#ff4a3a'; hx.beginPath(); hx.arc(x + 12 * u, y + 11 * u, 5 * u, 0, 6.283); hx.fill();
    txt(s, x + 22 * u, y + 11 * u, 13 * u, '#fff', 'left');
  }
  var qrTop = 0, qrTopT = 0;
  function drawJoinQR() {
    if (!G.tv || G.st !== 'play' || G.role !== 'host') return;
    var free = players.filter(function (q) { return !q; }).length; if (!free) return;
    var url = roomUrl(); if (!url) return;
    if (url !== joinQRUrl) { joinQRUrl = url; joinQR = document.createElement('canvas'); paintQR(joinQR, url); }
    if (!joinQR || joinQR.hidden) return;
    var g = hx, u = Math.min(hud.height / 720, hud.width / 1000), sz = (players.filter(Boolean).length < 2 ? 76 : 60) * u;
    if (!(qrTopT-- > 0)) { qrTopT = 60; var qb = $('qbar'), r0 = qb && !qb.hidden ? qb.getBoundingClientRect() : null; qrTop = r0 && r0.bottom > 0 ? r0.bottom * hud.height / Math.max(1, window.innerHeight) : 0; }
    var x = 10 * u, y = Math.max(34 * u, qrTop + 8 * u) + 22 * u; // canto de cima à esquerda, abaixo dos botões ⚙ 🔊 e longe do nome e da vida de cada jogador
    g.fillStyle = 'rgba(10,12,8,.72)'; g.fillRect(x - 6 * u, y - 24 * u, sz + 12 * u, sz + 30 * u);
    txt('Entrar: ' + G.code, x + sz / 2, y - 11 * u, 13 * u, '#ffcf4a', 'center', true);
    g.imageSmoothingEnabled = false; g.drawImage(joinQR, x, y, sz, sz); g.imageSmoothingEnabled = true;
  }
  function drawCorner() {
    var g = hx, u = Math.min(hud.height / 720, hud.width / 1000) * (G.touch && !G.tv ? 1.25 : 1);
    var x = 10 * u, y = hud.height - 10 * u;
    if (G.role === 'menu') return;
    // sinal
    var bars = sigCol === '#6ad25a' ? 3 : sigCol === '#ffcf4a' ? 2 : 1;
    for (var i = 0; i < 3; i++) { g.fillStyle = i < bars ? sigCol : 'rgba(255,255,255,.25)'; g.fillRect(x + i * 6 * u, y - (5 + i * 4) * u, 4 * u, (5 + i * 4) * u); }
    var t = (G.showFps ? fpsShow + ' FPS' : '') + (sigTxt ? '  ' + sigTxt : '');
    if (t) txt(t, x + 22 * u, y - 7 * u, 12 * u, sigTxt ? '#ffcf4a' : '#e9dfc4');
  }
  var lastHostSeq = -1, lastHostSeqT = 0;
  function netSignal(now) {
    var connected = room && (typeof room.connected !== 'function' || room.connected());
    if (!room) { sigCol = '#ff5a3a'; sigTxt = G.role === 'menu' ? '' : 'sem sala'; return; }
    if (!connected) { sigCol = '#ff5a3a'; sigTxt = 'Reconectando…'; return; }
    if (G.role === 'client') {
      var age = now - net.lastHost;
      sigCol = age < 400 ? '#6ad25a' : age < 1500 ? '#ffcf4a' : '#ff5a3a';
      sigTxt = age > 3000 ? 'Reconectando…' : '';
    } else { sigCol = '#6ad25a'; sigTxt = ''; }
  }
  // jogadores um embaixo do outro: nome, abates, vida e escudo (por squad no modo Squads)
  function drawSquad(n, hw, hh) {
    var L = players.filter(function (q) { return q && q.src !== 'key' || (q && q.src === 'key' && G.st === 'play'); });
    if (L.length < 2 || G.st !== 'play') return;
    L.sort(function (a, b) { return (a.team || 0) - (b.team || 0) || a.slot - b.slot; });
    var tch = G.touch && !G.tv, g = hx, u = Math.min(hh / 720, hw / 1000) * (tch ? 0.82 : 1), rw = (tch ? 180 : 214) * u, rh = 34 * u, gap = 4 * u, sq = G.mode === 'sq';
    var tot = L.length * (rh + gap) + (sq ? 18 * u : 0), x, y;
    if (n === 1) { x = 10 * u; y = hh * (tch ? 0.43 : 0.3); } /* no celular: abaixo do contador de abates (antes ficava em cima dele) */
    else if (n === 3) { x = hw / 2 + 12 * u; y = hh / 2 + 12 * u; }
    else { x = hw / 2 - rw / 2; y = hh / 2 - tot / 2; }
    g.fillStyle = 'rgba(10,12,8,.62)'; g.fillRect(x - 4 * u, y - 4 * u, rw + 8 * u, tot + 6 * u);
    var lastT = -1;
    L.forEach(function (q) {
      if (sq && q.team !== lastT) { lastT = q.team; txt('Squad ' + (q.team ? 'B' : 'A'), x + 4 * u, y + 7 * u, 11 * u, q.team ? '#6ab8ff' : '#7fe07a', 'left', true); y += 16 * u; }
      var dead = q.state === 'out', down = q.state === 'down';
      g.fillStyle = q.color; g.fillRect(x, y, 5 * u, rh);
      g.globalAlpha = dead ? 0.45 : 1;
      PDB.drawRank(g, PDB.rankIdx(q.lv || 1), x + 18 * u, y + 10 * u, 6.5 * u);
      txt(q.name.slice(0, 12), x + 28 * u, y + 10 * u, 13.5 * u, '#fff', 'left', true);
      // abates
      g.strokeStyle = '#ffcf4a'; g.lineWidth = 1.6 * u; g.beginPath(); g.arc(x + rw - 44 * u, y + 10 * u, 5 * u, 0, 6.29); g.stroke();
      txt(String(q.kills || 0), x + rw - 35 * u, y + 10.5 * u, 14 * u, '#ffcf4a', 'left', true);
      // vida e escudo
      var hp = clamp((q.hp || 0) / 100, 0, 1), bw = rw - 16 * u;
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x + 11 * u, y + 20 * u, bw, 6 * u);
      g.fillStyle = dead ? '#555' : down ? '#ff5a3a' : hp > 0.5 ? '#6ad25a' : hp > 0.25 ? '#ffb02e' : '#ff5a3a'; g.fillRect(x + 11 * u, y + 20 * u, bw * (dead ? 1 : down ? clamp((q.downT || 0) / 35, 0, 1) : hp), 6 * u);
      var segs = q.segs || [], sw = (bw - 4 * u) / 3;
      for (var i = 0; i < 3; i++) { g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x + 11 * u + i * (sw + 2 * u), y + 28 * u, sw, 3.5 * u); var sg = segs[i]; if (sg) { g.fillStyle = SEG_COL[sg.q]; g.fillRect(x + 11 * u + i * (sw + 2 * u), y + 28 * u, sw * clamp(sg.hp / SEG_HP[sg.q], 0, 1), 3.5 * u); } else if (!segs.length && q.arL > i) { g.fillStyle = '#4aa8ff'; g.fillRect(x + 11 * u + i * (sw + 2 * u), y + 28 * u, sw, 3.5 * u); } }
      if (dead || down) helmetX(g, x + rw - 62 * u, y + 13 * u, 6 * u, down ? '#ff6a5a' : '#888');
      g.globalAlpha = 1;
      y += rh + gap;
    });
  }
  function drawTop() {
    var g = hx, u = Math.min(hud.height / 720, hud.width / 1000) * (G.touch && !G.tv ? 1.3 : 1);
    var left = bots.filter(function (b) { return !b.dead; }).length;
    var vivos = players.filter(function (p) { return p && p.state !== 'out'; }).length;
    var s = isArena() ? arenaText() + (G.tv && G.code ? '    Sala ' + G.code : '') : (versus() ? 'Vivos: ' + vivos + (left ? '  Bots: ' + left : '') : 'Bots: ' + left) + '    ' + zoneText() + (G.tv && G.code ? '    Sala ' + G.code : '');
    g.font = font(17 * u); var w = g.measureText(s).width + 30 * u;
    var tx0 = hud.width / 2 - w / 2, tc = 12 * u; g.beginPath(); g.moveTo(tx0, 0); g.lineTo(tx0 + w, 0); g.lineTo(tx0 + w - tc, 30 * u); g.lineTo(tx0 + tc, 30 * u); g.closePath(); // aba do topo no estilo do jogo
    var tgr = g.createLinearGradient(0, 0, 0, 30 * u); tgr.addColorStop(0, 'rgba(22,28,15,.94)'); tgr.addColorStop(1, 'rgba(46,56,33,.94)'); g.fillStyle = tgr; g.fill(); g.lineWidth = Math.max(1, 1.5 * u); g.strokeStyle = 'rgba(200,185,138,.55)'; g.stroke(); g.fillStyle = '#ff7a1a'; g.fillRect(tx0 + tc, 30 * u - 2 * u, w - tc * 2, 2 * u);
    txt(s, hud.width / 2, 14 * u, 17 * u, '#f6efd8', 'center');
  }
  var toastT = 0;
  function deathY(p, vy, vh, u) { /* topo do quadro "ABATIDO POR": abaixo do aviso de cima (nível novo etc.) quando ele está na tela */
    var y = vy + vh * 0.2, te = document.getElementById('toast');
    if (te && !te.hidden && vy < 4) { var r = te.getBoundingClientRect(); if (r.height) y = Math.max(y, (r.bottom + 8) * (hud.width / Math.max(1, innerWidth)) + 26 * u); }
    return y;
  }
  function toast(s, t) { var el = $('toast'); el.textContent = s; el.hidden = false; toastT = t || 2; }

  // ======================================================================
  // Laço principal
  // ======================================================================
  var last = performance.now(), pubT = 0, orbit = 0.6;
  function frame(now) {
    requestAnimationFrame(frame);
    var rawDt = Math.min(0.25, Math.max(0, (now - last) / 1000)); // tempo real do quadro (o FPS mostrado não pode mentir quando a TV fica lenta)
    var dt = Math.min(0.05, rawDt); last = now; hudDt = dt;
    frameAvg = lerp(frameAvg, rawDt * 1000, 0.05);
    qTimer += dt;
    if (autoQ && qTimer > 2.5 && G.st === 'play') {
      qTimer = 0;
      if (frameAvg > 36) { if (shadowsOn) setShadows(false); else if (quality > 0.5) { quality = Math.max(0.5, quality - 0.1); resize(); } }
      else if (frameAvg < 19 && quality < 1) { quality = Math.min(1, quality + 0.05); resize(); }
    }
    if (!worldReady) return;
    if (G.role === 'host') {
      hostRead(now);
      if (G.st === 'play') { G.t += dt; route.t = Math.min(route.dur, route.t + dt); updateZone(dt); }
      if (G.st === 'play' && liveClips.length) { liveT -= dt; if (liveT <= 0) { liveT = 18 + rnd() * 40; var lc = liveClips[Math.floor(rnd() * liveClips.length)]; A.playClip(lc.b, 0.85 + rnd() * 0.4); } } // repete uma fala captada num momento qualquer
      if (G.st === 'end') { G.endT += dt; endCountdown(); }
      players.forEach(function (p) { if (p && p.src !== 'net' && G.st === 'play') updatePlayer(p, dt); });
      smoothNet(dt);
      if (RESG.length) { var bph = performance.now() / 1000; RESG.forEach(function (st, i) { st.beacon.rotation.y = bph * 1.6 + i; st.beacon.position.y = st.y + 3.45 + Math.sin(bph * 2 + i) * 0.12; }); }
      var bt0 = performance.now(); botsTick(dt); G.botMs = lerp(G.botMs || 0, performance.now() - bt0, 0.1); // tempo gasto com os bots por quadro
      if (G.st === 'play' && route.t > 2) {
        var alive = bots.filter(function (b) { return !b.dead; }).length;
        var humans = players.filter(function (p) { return p && p.state !== 'out' && p.state !== 'down'; });
        if (isArena()) arenaTick(dt);
        else rvTick(dt);
        if (isArena()) { }
        else if (G.mode === 'sq' && playerCount() > 1) {
          var tAlive = {}; players.forEach(function (q) { if (q && (q.state === 'alive' || q.state === 'down' || q.state === 'fall' || q.state === 'chute' || q.state === 'plane' || q.state === 'rv')) tAlive[q.team] = 1; });
          var tl = Object.keys(tAlive);
          if (tl.length === 0) { players.forEach(function (q) { if (q && q.state === 'down') q.state = 'out'; }); endMatch(false); }
          else if (tl.length === 1 && alive === 0) { G.winTeam = +tl[0]; G.winner = 'Squad ' + (G.winTeam ? 'B' : 'A'); endMatch(true); }
        }
        else if (versus() && playerCount() > 1) {
          if (humans.length <= 1 && (alive === 0 || humans.length === 0)) { G.winner = humans.length ? humans[0].name : ''; endMatch(humans.length > 0); }
        }
        else if (alive === 0) endMatch(true);
        else if (playerCount() > 0 && !players.some(function (p) { return p && p.state !== 'down' && p.state !== 'out'; })) { players.forEach(function (p) { if (p && p.state === 'down') p.state = 'out'; }); endMatch(false); }
      }
      if (drop.on && drop.y > drop.gy) drop.y = Math.max(drop.gy, drop.y - 4 * dt);
      pubT -= dt; if (pubT <= 0) { pubT = 0.1; hostPublish(); }
    } else if (G.role === 'client') {
      clientRead(now);
      if (G.st === 'play') { route.t = Math.min(route.dur, route.t + dt); var me = devPlayer(); if (me) updatePlayer(me, dt); }
      smoothOthers(dt);
      clientPubT -= dt; if (clientPubT <= 0) { clientPubT = 0.066; clientPublish(); }
    } else {
      bots.forEach(function (b) { updateBot(b, dt); });
    }
    if (G.role !== 'client' && vehicles.length) vehPhysics(dt);
    updateGrenades(dt); updateWeather(dt); updateSmokeClouds(dt); updatePings(dt); updateArcs(); arenaVisuals(); detailLOD(dt);
    dmgNums.forEach(function (d) { d.t -= dt; }); while (dmgNums.length && dmgNums[0].t <= 0) dmgNums.shift();
    players.forEach(function (p) { if (p) { if (p.killMark > 0) p.killMark -= dt; if (p.armorBreak > 0) p.armorBreak -= dt; if (p.chalPop && p.chalPop.t > 0) p.chalPop.t -= dt; } });
    var nl = locals().length;
    locals().forEach(function (p) { if (G.st === 'play' && p.state === 'alive' && p.hp < 30) { p.heartT = (p.heartT || 0) - dt; if (p.heartT <= 0) { p.heartT = 1.15 - (1 - p.hp / 30) * 0.4; A.heart(nl > 1 ? 0.45 : 1); } } else p.heartT = 0; });
    fightT -= dt;
    if (A.ready()) {
      A.musicMode(musicWanted());
      if (G.st === 'play') A.ambience(dt, weather.rain);
      A.plane(G.st === 'play' && locals().some(function (p) { return p.state === 'plane'; }));
      var drv = locals().filter(function (p) { return p.veh; })[0];
      A.engine(!!drv && G.st === 'play', drv ? Math.abs(drv.veh.speed) / VT[drv.veh.t].speed : 0, drv ? drv.veh.t : '');
      var rv = 0, rr = 1, cam0 = locals()[0]; // hélices por perto (a sua ou a dos outros)
      if (A.rotor) { vehicles.forEach(function (v) { if (v.t !== 'heli' || !(v.rpm > 0.05) || !cam0) return; var lp = cam0.veh === v, dd = lp ? 0 : Math.hypot(v.x - cam0.x, v.y - cam0.y, v.z - cam0.z), vv = v.rpm * (lp ? 0.75 : Math.max(0, 1 - dd / 140) * 0.9); if (vv > rv) { rv = vv; rr = 0.75 + v.rpm * 0.3; } }); A.rotor(G.st === 'play' ? rv : 0, rr); }
    }
    if (touchCtl) syncTouch();
    updateLights(dt);
    sndBadge(dt);
    // FPS e sinal
    fpsAcc += rawDt; fpsN++; if (fpsAcc >= 0.5) { fpsShow = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; netSignal(now); }
    // avião
    var inPlane = G.st === 'play' && route.t < route.dur;
    plane.visible = inPlane;
    if (inPlane) { var rp = routePos(route.t); plane.position.set(rp.x, rp.y, rp.z); plane.rotation.y = Math.atan2(-(route.x1 - route.x0), -(route.z1 - route.z0)); }
    // suprimento
    drop.g.visible = drop.on && G.st === 'play';
    if (drop.on) { drop.g.position.set(drop.x, drop.y, drop.z); drop.chute.visible = drop.y > drop.gy + 0.1; drop.beam.visible = !drop.open && drop.y <= drop.gy + 0.1; }
    // efeitos
    tracers.forEach(function (T) { if (T.t > 0) { T.t -= dt; T.l.material.opacity = clamp(T.t / 0.09, 0, 1); if (T.t <= 0) T.l.visible = false; } });
    parts.forEach(function (p) { if (p.t > 0) { p.t -= dt; p.vy -= 12 * dt; p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt; if (p.t <= 0) p.m.visible = false; } });
    var aimedSet = locals().map(function (p) { var c = cardTarget(p); return c ? c.it : p.aimItem; });
    Object.keys(items).forEach(function (id) { var it = items[id]; it.ph += dt; it.m.rotation.y = it.ph * (it === aimedSet[0] || aimedSet.indexOf(it) >= 0 ? 0.5 : 1.3); it.m.position.y = it.y + 0.12 + Math.sin(it.ph * 2.4) * 0.07;
      var on = aimedSet.indexOf(it) >= 0, sc = on ? 1.5 + Math.sin(it.ph * 9) * 0.25 : it.rar === 2 ? 1.35 : 1; it.ring.scale.set(sc, 1, sc); it.ring.position.y = it.y + (on ? 0.25 : 0.04);
      // em destaque: contorno brilhante na cor da raridade e um facho de luz subindo
      if (on && !it.hl) { var col = it.kind.indexOf('w_') === 0 ? RAR[it.rar || 0].col : RARITY[it.kind] || '#fff'; it.hl = new THREE.Mesh(it.m.geometry, hlMat(col)); it.hl.scale.set(1.14, 1.14, 1.14); it.m.add(it.hl); var bmM = beamMat(col); it.beam = new THREE.Mesh(beamGeo, bmM); scene.add(it.beam); }
      if (it.hl) { it.hl.visible = on; it.beam.visible = on; if (on) { it.beam.position.set(it.x, it.y + 1.3, it.z); it.hl.material.opacity = 0.55 + Math.sin(it.ph * 7) * 0.35; it.beam.material.opacity = 0.16 + Math.sin(it.ph * 5) * 0.06; } } });
    chests.forEach(function (c) { // tampa abre com mola (passa um pouco e volta) e o baú dá um pulinho
      if (!c.open) return;
      if (c.openT === undefined) { c.lid.rotation.x = -1.9; return; }
      if (c.openT > 1) return; c.openT += dt;
      var k = Math.min(1, c.openT / 0.5), e = 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2);
      c.lid.rotation.x = -1.9 * (c.openT < 0.08 ? 0 : e); c.lid.position.y = 0.58 + (c.openT < 0.08 ? Math.sin(c.openT / 0.08 * Math.PI) * 0.04 : 0);
      c.g.position.y = c.y + (c.openT < 0.22 ? Math.sin(c.openT / 0.22 * Math.PI) * 0.1 : 0);
    });
    updateChestFx(dt);
    smokes.forEach(function (s) {
      s.t += dt * 0.1; if (s.t > 1) s.t -= 1;
      s.s.position.set(s.x + Math.sin(s.t * 5 + s.x) * 0.8 + s.t * 3, s.y + s.t * 18, s.z + s.t * 2);
      var sc2 = 1.5 + s.t * 7; s.s.scale.set(sc2, sc2, 1); s.s.material.opacity = 0.5 * (1 - s.t) * Math.min(1, s.t * 6);
    });
    clouds.position.x = (now / 1000 * 0.5) % 60 - 30;
    updateGas(dt);
    zoneWall.position.set(zone.cx, 30, zone.cz); zoneWall.scale.set(Math.max(0.1, zone.r), 1, Math.max(0.1, zone.r));
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').hidden = true; }
    render(dt);
    if (G.st === 'lobby' && G.role === 'host') updateLobby();
  }
  // hora do dia: começa num horário sorteado pela partida e dá a volta completa em 8 minutos
  var TOD_START = [0.02, 0.14, 0.42, 0.56, 0.7];
  function updateLights(dt) {
    var t = G.st === 'play' || G.st === 'end' ? TOD_START[Math.abs(G.sd | 0) % TOD_START.length] + (G.t || 0) / 480 : 0.3;
    tod.t = ((t % 1) + 1) % 1; applyTod(false);
    var fp = locals()[0];
    if (fp && G.st === 'play' && Math.hypot(fp.x - shadowFocus.x, fp.z - shadowFocus.z) > 18) { shadowFocus.x = fp.x; shadowFocus.z = fp.z; tod.last = -1; applyTod(true); renderer.shadowMap.needsUpdate = true; }
    if (gfx.shadows === 1 && G.st === 'play') { tod.shadowT -= dt; if (tod.shadowT <= 0) { tod.shadowT = 2; renderer.shadowMap.needsUpdate = true; } }
    // clarão do tiro e lanterna (só à noite, só na tela de um jogador)
    var list = locals(), shooter = null;
    list.forEach(function (p) { if (p.flash > 0) shooter = p; });
    bots.forEach(function (b) { if (!shooter && b.flash > 0 && !b.dead && list.length && Math.hypot(b.x - list[0].x, b.z - list[0].z) < 40) shooter = { x: b.x - Math.sin(b.yaw) * 1.2, y: b.y, z: b.z - Math.cos(b.yaw) * 1.2, eye: 1.2, yaw: b.yaw }; });
    if (shooter) { flashLight.position.set(shooter.x - Math.sin(shooter.yaw) * 0.8, shooter.y + (shooter.eye || 1.4), shooter.z - Math.cos(shooter.yaw) * 0.8); flashLight.intensity = 1.2 + tod.night * 2.5; }
    else flashLight.intensity = Math.max(0, flashLight.intensity - dt * 30);
    var me = list.length === 1 ? list[0] : null;
    if (me && tod.night > 0.2 && me.cam && isGroundState(me.state)) {
      var c = me.cam, fx = -Math.sin(me.yaw) * Math.cos(me.pitch), fy = Math.sin(me.pitch), fz = -Math.cos(me.yaw) * Math.cos(me.pitch);
      torch.position.set(c.position.x + Math.cos(me.yaw) * 0.25, c.position.y - 0.2, c.position.z - Math.sin(me.yaw) * 0.25);
      torch.target.position.set(c.position.x + fx * 10, c.position.y + fy * 10, c.position.z + fz * 10); torch.target.updateMatrixWorld();
      torch.intensity = tod.night * 1.7;
    } else torch.intensity = 0;
  }
  function usePost() { return !!(gfx.aa || gfx.fx); }
  function bindTarget(x, y, w, h, scissor) {
    if (!usePost()) { renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.setScissorTest(!!scissor); return; }
    post.rt.viewport.set(x, y, w, h); post.rt.scissor.set(x, y, w, h); post.rt.scissorTest = !!scissor; renderer.setRenderTarget(post.rt);
  }
  function finishPost() {
    if (!usePost()) return;
    renderer.setRenderTarget(null); renderer.setScissorTest(false); renderer.setViewport(0, 0, RW, RH);
    var U = post.mat.uniforms; U.aa.value = gfx.aa ? 1 : 0; U.fx.value = gfx.fx ? 1 : 0; U.night.value = tod.night || 0;
    var ls = locals(); U.gas.value = ls.length === 1 && G.st === 'play' ? (ls[0].gas || 0) : 0; U.gt.value = gasMat.uniforms.t.value;
    var one = !G.st || G.st !== 'play' || ls.length <= 1, dz = needDepth(), cam1 = G.st === 'play' && ls.length === 1 ? ls[0].cam : attract;
    var sunOk = false;
    if (dz && gfx.rays && one && cam1 && sunSprite && (tod.night || 0) < 0.7) { sunW.copy(sunSprite.position).add(cam1.position).project(cam1); sunOk = sunW.z < 1 && Math.abs(sunW.x) < 1.6 && Math.abs(sunW.y) < 1.6; if (sunOk) fxp.rays.uniforms.sun.value.set(sunW.x * 0.5 + 0.5, sunW.y * 0.5 + 0.5); }
    fxp.run(!!gfx.bloom, sunOk, dz && !!gfx.dof);
    U.eff.value.set(gfx.bloom ? 1 : 0, dz && gfx.ao ? 1 : 0, sunOk ? 1 : 0, dz && gfx.dof && one ? 1 : 0);
    if (cam1) { U.nf.value.set(cam1.near, cam1.far); curVP.multiplyMatrices(cam1.projectionMatrix, cam1.matrixWorldInverse); U.iVP.value.copy(curVP).invert(); U.pVP.value.copy(hadVP ? prevVP : curVP); }
    var me1 = G.st === 'play' && ls.length === 1 ? ls[0] : null;
    var ultra = gfx.preset === 'ultra' && dz && one; fxp.rays.uniforms.k.value = ultra ? 2.1 : 1.1;
    U.eff2.value.set(dz && gfx.mblur && one && hadVP && me1 && isGroundState(me1.state) ? 1 : 0, 0.6, ultra ? 1 : 0, 1);
    if (ultra && cam1 && sunSprite) { U.camP.value.copy(cam1.position); U.sunD.value.copy(sunSprite.position).normalize(); U.sunC.value.copy(sun.color).multiplyScalar(0.9); U.hazeC.value.copy(scene.fog.color); }
    U.focus.value.set(me1 && me1.ads ? 8 : 0, me1 && me1.ads && (me1.zoom || 1) > 1.05 ? 1 : 0);
    if (me1 && me1.ads && dz) { var hit = W.ray(me1.cam.position.x, me1.cam.position.y, me1.cam.position.z, -Math.sin(me1.yaw) * Math.cos(me1.pitch), Math.sin(me1.pitch), -Math.cos(me1.yaw) * Math.cos(me1.pitch), 120); U.focus.value.x = hit.hit ? hit.t : 60; }
    if (cam1) { prevVP.copy(curVP); hadVP = true; }
    renderer.setRenderTarget(null); renderer.setScissorTest(false); renderer.setViewport(0, 0, RW, RH);
    renderer.render(post.scene, post.cam);
    if (deferGuns.length) { // a arma na mão vem por último, por cima da imagem pronta (assim a profundidade do cenário fica certa para os efeitos)
      if (!gunLights) { gunLayerLights(); gunLights = true; }
      deferGuns.forEach(function (g) { var p = g.p, sk0 = sky.visible; renderer.setViewport(g.x, g.y, g.w, g.h); renderer.setScissor(g.x, g.y, g.w, g.h); renderer.setScissorTest(true); renderer.clearDepth();
        sky.visible = false; p.cam.layers.set(GUN_LAYER); var cn0 = p.cam.near, cf0 = p.cam.far; p.cam.near = 0.02; p.cam.far = 4; p.cam.updateProjectionMatrix(); renderer.render(scene, p.cam); p.cam.near = cn0; p.cam.far = cf0; p.cam.updateProjectionMatrix(); p.cam.layers.set(0); sky.visible = sk0; });
      deferGuns.length = 0; renderer.setScissorTest(false);
    }
  }
  var gasCount = -1, GAS_FOG = new THREE.Color(0.55, 0.66, 0.3), fogBase = { c: new THREE.Color(), n: 0, f: 0 };
  function gasFx(dt) {
    locals().forEach(function (p) {
      var target = gasLevel(p); p.gas = lerp(p.gas || 0, target, Math.min(1, dt * 2.5));
      if (G.st === 'play' && p.oz && isGroundState(p.state)) {
        p.coughT = (p.coughT === undefined ? 0.6 : p.coughT) - dt;
        if (p.coughT <= 0) { p.coughT = 1.8 + Math.random() * 1.6; A.cough(0.9 / Math.sqrt(locals().length)); p.shake = Math.max(p.shake || 0, 0.25); if (p.src === 'pad' && p.padId) {} }
        p.breathT = (p.breathT || 0) - dt; if (p.breathT <= 0) { p.breathT = 1.4; A.gasBreath(0.8); }
      } else p.coughT = 0.6;
    });
    // contagem antes do gás avançar
    if (G.st === 'play' && !zone.done && !zone.shrinking) {
      var left = Math.ceil(PHASES[zone.phase].wait - zone.t);
      if (left !== gasCount) { gasCount = left; if (left === 10 || left === 5) { toast('O gás avança em ' + left + ' s', 1.5); A.tick(false); } else if (left > 0 && left <= 3) { toast(String(left), 0.9); A.tick(left === 1); } }
    } else gasCount = -1;
  }
  var qroomMini = null;
  function render(dt) {
    gasFx(dt); updateSkyCube(); updateLife(dt);
    var qr0 = $('qroom'); if (qr0) qr0.style.display = !$('lobby').hidden ? 'none' : '';
    var qm = G.st === 'play'; if (qm !== qroomMini) { qroomMini = qm; var qr = $('qroom'); if (qr) qr.classList.toggle('mini', qm); } // na partida o botão fica só com o código, sem cobrir o contador de abates
    renderer.setRenderTarget(null); renderer.setScissorTest(false); renderer.setViewport(0, 0, RW, RH); renderer.setClearColor(0x0b0f08); renderer.clear();
    bindTarget(0, 0, RW, RH, false); renderer.clear();
    hx.clearRect(0, 0, hud.width, hud.height);
    var list = locals();
    if (G.st === 'play' && list.length) {
      var L = layout(list.length), many = list.length > 1;
      if (many && shadowsOn && list.length > 2 && frameAvg > 30) setShadows(false);
      var botVis = bots.map(function (b) { return b.m.root.visible; }), blobVis = bots.map(function (b) { return b.m.blob.visible; });
      var vehVis = vehicles.map(function (v) { return v.g.visible; });
      // matrizes do mundo atualizadas uma vez por quadro (antes eram 1 vez por tela: 4x na TV dividida em 4)
      scene.updateMatrixWorld(); scene.autoUpdate = false;
      list.forEach(function (p, i) {
        var r = L[i], x = Math.round(r[0] * RW), y = Math.round((1 - r[1] - r[3]) * RH), w = Math.round(r[2] * RW), h = Math.round(r[3] * RH);
        bindTarget(x, y, w, h, true);
        p.cam.aspect = w / h; p.cam.fov = w / h < 1.1 ? 80 : 72; p.cam.updateProjectionMatrix();
        list.forEach(function (q) { q.gun.visible = !window.__camOv && !(q.deathCam && G.t < q.deathCam.end) && q === p && isGroundState(q.state) && !(q.veh && q.seat === 0) && !(q.view === 'tp' && !q.veh) ? true : false; q.model.root.visible = (q !== p || !!(q.veh && q.seat === 0 && q.view !== 'fp') || (q.view === 'tp' && !q.veh && isGroundState(q.state)) || q.state === 'fall' || q.state === 'chute' || !!(q.deathCam && G.t < q.deathCam.end)) && q.state !== 'plane' && (q.state !== 'out' || !!(q.deathCam && G.t < q.deathCam.end)); });
        sky.position.copy(p.cam.position); sky.updateMatrixWorld(true);
        if (weather.rain) {
          if (!(p.covT > 0)) { p.covT = 0.3; p.covered = isGroundState(p.state) && W.ray(p.x, p.y + 1.9, p.z, 0, 1, 0, 14).hit; } p.covT -= dt / Math.max(1, list.length);
          rainMesh.visible = !p.covered; rainMesh.position.set(p.cam.position.x, p.cam.position.y - weather.drop + 13, p.cam.position.z); rainMesh.updateMatrixWorld(true);
        }
        p.cam.fov = (w / h < 1.1 ? 80 : 72) / (p.zoom || 1) + (p.runK || 0) * 6; p.cam.updateProjectionMatrix();
        if (i === 0) { fogBase.c.copy(scene.fog.color); fogBase.n = scene.fog.near; fogBase.f = scene.fog.far; }
        var gk = p.gas || 0; scene.fog.color.copy(fogBase.c).lerp(GAS_FOG, Math.min(1, gk * 0.9)); scene.fog.near = lerp(fogBase.n, 1.5, gk); scene.fog.far = lerp(fogBase.f, 26, gk * 0.95);
        gasMat.uniforms.k.value = 1 - gk * 0.6;
        // itens no chão longe desta câmera não são desenhados (cada item são 2 desenhos; na TV dividida isso pesava muito)
        var ivd = (many ? 40 : 60) * Math.max(1, p.zoom || 1), ivd2 = ivd * ivd, icx = p.cam.position.x, icz = p.cam.position.z;
        for (var iid in items) { var itv = items[iid], idx = itv.x - icx, idz = itv.z - icz, iv = idx * idx + idz * idz < ivd2; itv.m.visible = iv; itv.ring.visible = iv; } fillRings();
        // soldados além da névoa ficam invisíveis de qualquer jeito: não desenha (só nesta câmera)
        var bfd = scene.fog.far + 4, bfd2 = bfd * bfd;
        for (var vi2 = 0; vi2 < vehicles.length; vi2++) { var vv = vehicles[vi2], vdx = vv.x - icx, vdz = vv.z - icz; vv.g.visible = vehVis[vi2] && vdx * vdx + vdz * vdz < bfd2; }
        var sfd = bfd + 10, sfd2 = sfd * sfd; for (var si2 = 0; si2 < smokes.length; si2++) { var sm = smokes[si2], sdx = sm.x - icx, sdz = sm.z - icz; sm.s.visible = sdx * sdx + sdz * sdz < sfd2; }
        for (var bi2 = 0; bi2 < bots.length; bi2++) { var bb = bots[bi2], bdx = bb.x - icx, bdz = bb.z - icz, bin = bdx * bdx + bdz * bdz < bfd2; bb.m.root.visible = botVis[bi2] && bin; bb.m.blob.visible = blobVis[bi2] && bin; }
        var gunOn = p.gun.visible;
        if (gunOn) p.gun.traverse(function (o) { o.layers.set(GUN_LAYER); });
        motes.m.visible = !!gfx.parts && !many && !weather.rain; if (motes.m.visible) { motes.update(p.cam.position, gasMat.uniforms.t.value, tod.night || 0); motes.m.updateMatrixWorld(true); }
        waterHi.uniforms.t.value = gasMat.uniforms.t.value; waterHi.uniforms.sunDir.value.copy(sun.position).sub(sun.target.position).normalize();
        waterHi.uniforms.refl.value = 0;
        if (gfx.water && !many && waterMesh && waterMesh.visible && waterMesh.material === waterHi) { if (renderReflection(p.cam)) waterHi.uniforms.refl.value = 1; bindTarget(x, y, w, h, true); }
        renderer.render(scene, p.cam);
        if (gunOn && usePost() && needDepth()) deferGuns.push({ p: p, x: x, y: y, w: w, h: h });
        else if (gunOn) { // segunda passada: só a arma, com a profundidade limpa
          if (!gunLights) { gunLayerLights(); gunLights = true; }
          var sk0 = sky.visible; sky.visible = false; p.cam.layers.set(GUN_LAYER); var cn0 = p.cam.near, cf0 = p.cam.far; p.cam.near = 0.02; p.cam.far = 4; p.cam.updateProjectionMatrix(); renderer.clearDepth(); renderer.render(scene, p.cam); p.cam.near = cn0; p.cam.far = cf0; p.cam.updateProjectionMatrix(); p.cam.layers.set(0); sky.visible = sk0;
        }
        if (i === list.length - 1) { scene.fog.color.copy(fogBase.c); scene.fog.near = fogBase.n; scene.fog.far = fogBase.f; }
      });
      scene.autoUpdate = true;
      bots.forEach(function (b, k) { b.m.root.visible = botVis[k]; b.m.blob.visible = blobVis[k]; });
      vehicles.forEach(function (v, k) { v.g.visible = vehVis[k]; });
      finishPost();
      var hw = hud.width, hh = hud.height, touch = G.touch && !G.tv;
      if (document.body.classList.contains('tch') !== touch) document.body.classList.toggle('tch', touch); // celular: avisos mais baixos, longe do nome
      list.forEach(function (p, i) { var r = L[i]; drawHud(p, r[0] * hw, r[1] * hh, r[2] * hw, r[3] * hh, list.length, touch); });
      if (list.length === 3) { var s = Math.min(hw, hh) * 0.42; hx.fillStyle = '#10150b'; hx.fillRect(hw / 2, hh / 2, hw / 2, hh / 2); drawMap(hw * 0.75 - s / 2, hh * 0.75 - s / 2 + 10, s, null, true); txt('Mapa do pelotão', hw * 0.75, hh / 2 + 22 * hh / 720, 20 * hh / 720, '#e9dfc4', 'center', true); }
      drawSquad(list.length, hw, hh); drawTop(); drawCorner(); drawJoinQR(); drawMicNote();
    } else {
      orbit += dt * 0.05;
      attract.position.set(W.CX + Math.cos(orbit) * 62, 38, W.CZ + Math.sin(orbit) * 62);
      attract.lookAt(W.CX, 8, W.CZ);
      attract.aspect = RW / RH; attract.fov = RW / RH < 1 ? 75 : 58; attract.updateProjectionMatrix();
      players.forEach(function (q) { if (q) { if (q.gun) q.gun.visible = false; if (q.src !== 'other') q.model.root.visible = false; } });
      for (var aid in items) { items[aid].m.visible = true; items[aid].ring.visible = true; } fillRings();
      smokes.forEach(function (sm) { sm.s.visible = true; });
      sky.position.copy(attract.position);
      renderer.render(scene, attract);
      finishPost();
    }
  }

  // ======================================================================
  // Telas: menu, sala, entrar, fim
  // ======================================================================
  // telas de menu sempre cabendo inteiras (TV, notebook, celular deitado): encolhe por altura e largura
  var hasZoom = 'zoom' in document.documentElement.style;
  function fitScreen() {
    var sc = document.querySelector('.screen:not([hidden])'); if (!sc) return;
    var kids = Array.prototype.filter.call(sc.children, function (c) { return getComputedStyle(c).position !== 'absolute'; });
    kids.forEach(function (c) { if (hasZoom) c.style.zoom = ''; else { c.style.transform = ''; } });
    var cs = getComputedStyle(sc), padV = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom), padH = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    var availH = sc.clientHeight - padV, availW = sc.clientWidth - padH, needH = 0, needW = 0;
    kids.forEach(function (c) { needH += c.scrollHeight; needW = Math.max(needW, c.scrollWidth); });
    if (!needH || !availH) return;
    var k = Math.min(1, (availH - 4) / needH, (availW - 4) / Math.max(1, needW));
    k = Math.max(0.45, k);
    if (k > 0.985) return;
    kids.forEach(function (c) { if (hasZoom) c.style.zoom = k; else { c.style.transformOrigin = 'top center'; c.style.transform = 'scale(' + k + ')'; c.style.marginBottom = (-(1 - k) * c.scrollHeight) + 'px'; } });
  }
  addEventListener('resize', function () { setTimeout(fitScreen, 80); });
  setInterval(function () { if (G.st !== 'play' || !$('end').hidden) fitScreen(); }, 900);
  function showScreen(id) {
    if ($('sleave')) $('sleave').hidden = G.role === 'menu' || !G.role;
    ['menu', 'lobby', 'joinDev', 'end'].forEach(function (s) { $(s).hidden = s !== id; });
    setTimeout(fitScreen, 30);
    var playing = id === null && G.st === 'play';
    $('touch').hidden = !(playing && G.touch && !G.tv && devPlayer());
    if (touchCtl && !$('touch').hidden) setTimeout(function () { touchCtl.layout(); }, 30);
    $('qbar').hidden = !(G.role !== 'menu' && (playing || id === 'lobby' || id === 'end'));
    $('qcode').textContent = G.code || '----'; $('qroom').hidden = !G.code;
    $('rotg').classList.toggle('on', !!(playing && G.touch && !G.tv));
    if (playing && touchCtl) touchCtl.release();
    if (id) focusFirst();
  }
  function focusFirst() { setTimeout(function () { var b = document.querySelector('.screen:not([hidden]) button:not([hidden])'); if (b) try { b.focus(); } catch (e) { } }, 30); }
  function menuKey(e) { // navegação com setas do controle remoto
    var list = Array.prototype.slice.call(document.querySelectorAll('.screen:not([hidden]) button:not([hidden]), .screen:not([hidden]) input'));
    if (!list.length) return;
    var i = list.indexOf(document.activeElement);
    if (e.keyCode === 40 || e.keyCode === 39) { if (document.activeElement && document.activeElement.tagName === 'INPUT' && e.keyCode === 39) return; e.preventDefault(); list[(i + 1) % list.length].focus(); }
    else if (e.keyCode === 38 || e.keyCode === 37) { if (document.activeElement && document.activeElement.tagName === 'INPUT' && e.keyCode === 37) return; e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
  }
  function startHost(tvMode) {
    if ((tvMode || TV_UA) && !P.store.get('pdb-nbots')) { G.nbots = 30; markNb(); } // TV dividida pesa mais: começa com 30 bots
    var b100 = document.querySelector('[data-nb="100"]'); if (b100) b100.style.display = tvMode || TV_UA ? 'none' : ''; if ((tvMode || TV_UA) && G.nbots > 70) { G.nbots = 70; markNb(); } // 100 bots só no PC: a TV não aguenta
    audio();
    G.role = 'host'; G.tv = tvMode; G.st = 'lobby';
    if (tvMode && gfx.preset === 'auto') { var bx = GFX_PRESETS.baixo; for (var gk in bx) gfx[gk] = bx[gk]; gfx.res = 0.5; applyGfx(); } // TV: começa leve para não travar
    var saved = P.store.get('pdb-tvcode'); G.code = P.validCode(saved) ? saved : P.newCode(); P.store.set('pdb-tvcode', G.code);
    if (window.claude && window.claude.hot && window.claude.hot.snapshot) { try { window.claude.hot.snapshot(function () { return { code: G.code, tv: G.tv }; }); } catch (e) { } }
    G.wseed = 1000 + (G.code.charCodeAt(0) * 131 + G.code.charCodeAt(1) * 31 + G.code.charCodeAt(2) * 7 + G.code.charCodeAt(3));
    if (!tvMode) {
      G.name = P.cleanName($('hname').value) || G.name; P.store.set('pdb-name', G.name);
      var me = players[0] = newPlayer(0, 'dev', G.myId, G.name || 'Jogador 1'); me.model.root.visible = false;
      if (G.touch) makeTouch();
    }
    buildWorld(G.wseed); spawnBots(10, false);
    connect();
    drawQR(); updateLobby(true);
    $('lmode').textContent = tvMode ? 'TV com celulares' : 'Cada um no seu aparelho';
    $('lhint1').textContent = tvMode ? 'Cada um aponta a câmera do celular para o código, vira o celular de lado e aperta Começar quando todos entrarem.' : 'Outro aparelho: abra o jogo, toque em Entrar numa sala e digite o código, ou aponte a câmera. ' || 'Os outros abrem este jogo no próprio aparelho (computador, tablet ou celular), tocam em Entrar numa sala e digitam o código. Ou apontam a câmera para o QR.';
    $('lhint2').hidden = !tvMode;
    $('lstart').hidden = tvMode;
    showScreen('lobby');
  }
  function startClient(code) {
    audio();
    G.role = 'client'; G.tv = false; G.st = 'wait'; G.code = code; spawnBots(0, false);
    G.name = P.cleanName($('jname').value) || G.name; P.store.set('pdb-name', G.name);
    if (G.touch) makeTouch();
    $('jmsg').textContent = 'Conectando à sala ' + code + '…';
    $('jgo').disabled = true;
    connect().then(function (r) {
      $('jgo').disabled = false;
      if (!r) { $('jmsg').textContent = (P.LOCAL ? 'Não consegui entrar. Confira se o programa do jogo continua aberto no PC e se este aparelho está na mesma Wi-Fi.' : 'Não deu para entrar. Neste link do Claude, só entra quem está logado na mesma conta de quem criou a sala. Para jogar com aparelhos de outras pessoas, use a versão de casa (programa no PC).'); G.role = 'menu'; return; }
      G.st = 'lobby'; showScreen('lobby');
      $('lmode').textContent = 'Sala ' + code; $('lhint1').textContent = 'Você já está na sala. Qualquer um pode tocar em Começar.'; $('lhint2').hidden = true; $('lstart').hidden = false; $('lstart').textContent = 'Começar';
      $('qrbox').hidden = true;
    });
  }
  function shortPrompt(p) {
    var t = p && p.prompt || '', i = t.indexOf(': ');
    if (i < 0) return '';
    t = t.slice(i + 2); return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function ctlMode(p) { var s = p.state; return s === 'plane' || s === 'fall' || s === 'chute' ? 'air' : p.veh ? (p.seat === 0 ? (p.veh.t === 'heli' ? 'heli' : 'drive') : 'ride') : ''; }
  function ammoInfo(p) {
    if (p.blade) return { name: bladeName(p), ammo: 'arma branca', low: false };
    var wk = weapon(p), Wd = WEAPONS[wk], m = p.mag[p.cur], r = p.res[wk];
    var rr = (p.rar && p.rar[p.cur]) || 0;
    return { name: p.reload > 0 ? 'recarregando…' : Wd.name + (rr ? ' · ' + RAR[rr].name : '') + (wMastery(p, wk) ? ' ★' + wMastery(p, wk) : ''), ammo: m + ' / ' + r, low: m + r === 0 || (r === 0 && m <= Wd.mag * 0.3) };
  }
  function syncTouch() {
    var p = devPlayer(); if (!p) return;
    touchCtl.mode(ctlMode(p));
    var spT = isGroundState(p.state) || p.veh ? shortPrompt(p) : ''; if (!spT && scopedNow(p)) spT = p.brTired > 0 ? 'OFEGANTE' : 'PRENDER';
    touchCtl.setAction(spT);
    var a = ammoInfo(p); touchCtl.setWeapon(a.name, a.ammo, a.low); if (touchCtl.setSlots) { var nm3 = [0, 1].map(function (i) { var k = p.w[i]; return k && WEAPONS[k] ? WEAPONS[k].name.split(' ')[0] : ''; }).concat([bladeName(p).split(' ')[0]]), am3 = [0, 1].map(function (i) { var k = p.w[i]; return k && WEAPONS[k] ? (p.mag[i] | 0) + '/' + (p.res[k] | 0) : ''; }).concat(['']); touchCtl.setSlots([p.w[0] || '', p.w[1] || '', p.melee || 'faca', curSlot(p), p.gtype === 'smoke' ? 'smoke' : 'gren', p.gtype === 'smoke' ? (p.smk || 0) : (p.gren || 0), nm3, am3, (p.gren || 0) + (p.smk || 0)]); } touchCtl.setGren(p.gren, p.smk, p.gtype === 'smoke');
    touchCtl.tick();
  }
  // som: o navegador só libera o áudio depois de um toque. Avisamos se ainda estiver mudo.
  var sndT = 0;
  function sndBadge(dt) {
    sndT += dt; if (sndT < 0.5) return; sndT = 0;
    var need = G.st === 'play' && !G.isPad && !A.ready() && A.vol > 0;
    $('sndon').hidden = !need;
    $('qsnd').textContent = A.vol > 0 ? '🔊' : '🔇';
  }
  ['pointerdown', 'touchend', 'mousedown', 'keydown', 'click'].forEach(function (ev) {
    document.addEventListener(ev, function () { if (!A.ready()) audio(); }, { capture: true, passive: true });
  });
  $('sndon').addEventListener('click', function () { audio(); if (A.vol <= 0) A.setVolume(0.8); $('svol').value = Math.round(A.vol * 100); A.ui(); $('sndon').hidden = true; });
  var volBefore = 0.8;
  $('qsnd').addEventListener('click', function () { audio(); if (A.vol > 0) { volBefore = A.vol; A.setVolume(0); } else A.setVolume(volBefore || 0.8); $('svol').value = Math.round(A.vol * 100); sndT = 1; sndBadge(0); });
  function makeTouch() {
    if (touchCtl) return;
    touchCtl = new P.Controls($('touch'), { top: 0, own: true, onTouch: function () { if (!A.ready()) audio(); } });
    markLook();
    $('sens').value = touchCtl.sens; $('inv').checked = touchCtl.inv;
  }
  function roomUrl() { return P.BASE_URL.indexOf('http') === 0 ? P.BASE_URL.replace(/#.*$/, '') + '#' + (G.tv ? 'controle-' : 'sala-') + String(G.code).toLowerCase() : ''; }
  function paintQR(cv, url) {
    if (!url || !window.qrcode) { cv.hidden = true; return; }
    var q = window.qrcode(0, 'M'); q.addData(url); q.make();
    var n = q.getModuleCount(), m = 2, g = cv.getContext('2d'); cv.width = cv.height = n + m * 2; cv.hidden = false;
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#111';
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect(x + m, y + m, 1, 1);
  }
  function openInvite() {
    $('icode').textContent = G.code; var url = roomUrl();
    $('iurl').textContent = url; paintQR($('iqr'), url);
    $('ihint').textContent = G.tv ? 'Aponte a câmera do celular para o código: o celular vira controle e a tela da TV se divide.' : 'No outro aparelho, aponte a câmera para o código, ou abra o jogo, toque em Entrar numa sala e digite o código.';
    $('invite').hidden = false; A.ui();
  }
  $('qroom').addEventListener('click', openInvite);
  $('iclose').addEventListener('click', function () { $('invite').hidden = true; });
  $('icopy').addEventListener('click', function () {
    var url = roomUrl() || G.code, done = function () { toast('Link da sala copiado', 2); };
    try { navigator.clipboard.writeText(url).then(done, function () { fallbackCopy(url); done(); }); } catch (e) { fallbackCopy(url); done(); }
  });
  function fallbackCopy(t) { try { var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); } catch (e) { } }
  function drawQR() {
    $('code').textContent = G.code;
    var hasUrl = P.BASE_URL.indexOf('http') === 0;
    var url = hasUrl ? P.BASE_URL.replace(/#.*$/, '') + '#' + (G.tv ? 'controle-' : 'sala-') + G.code.toLowerCase() : '';
    var cv = $('qr'), g = cv.getContext('2d');
    $('qrbox').hidden = false;
    if (hasUrl && window.qrcode) {
      var q = window.qrcode(0, 'M'); q.addData(url); q.make();
      var n = q.getModuleCount(), m = 2; cv.width = cv.height = n + m * 2; cv.hidden = false;
      g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#111';
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect(x + m, y + m, 1, 1);
      $('url').textContent = '';
    } else { cv.hidden = true; $('url').textContent = 'No outro aparelho, abra este jogo e use o código abaixo.'; }
  }
  var lobbySig = '';
  function updateLobby(force) {
    var sig = players.map(function (p) { return p ? p.name + p.src : '-'; }).join('|');
    if (sig === lobbySig && !force) return; lobbySig = sig;
    var box = $('slots'); box.textContent = '';
    for (var i = 0; i < 4; i++) {
      var p = players[i], d = document.createElement('div');
      d.className = 'slot' + (p ? ' on' : ''); d.style.color = P.COLORS[i];
      var b = document.createElement('b'); b.textContent = 'Jogador ' + (i + 1);
      var s = document.createElement('small');
      s.textContent = p ? (p.src === 'key' ? 'Controle remoto' : p.id === G.myId ? (p.name + ' (você)') : p.name) : 'Vago';
      if (p) s.style.color = '#fff';
      d.appendChild(b); d.appendChild(s); box.appendChild(d);
    }
    drawSqRow();
  }

  function showProgress() {
    var me = devPlayer() || { prog: loadProg(G.myId), id: G.myId };
    var pr = me.prog || loadProg(G.myId), L = levelOf(pr.xp), nx = xpFor(L + 1), cur = xpFor(L);
    $('pglv').textContent = 'Nível ' + L;
    $('pgxp').textContent = pr.xp + ' XP' + (L < 30 ? ' (faltam ' + (nx - pr.xp) + ' para o nível ' + (L + 1) + ')' : '');
    $('pgbar').style.width = (L < 30 ? Math.round((pr.xp - cur) / (nx - cur) * 100) : 100) + '%';
    var sk = $('pgsk'); sk.textContent = '';
    SKILLS.forEach(function (s0) { var li = document.createElement('li'); li.className = L >= s0[0] ? 'on' : ''; li.textContent = 'Nível ' + s0[0] + ': ' + s0[2] + ' (' + s0[3] + ')'; sk.appendChild(li); });
    var ws = $('pgw'); ws.textContent = '';
    WLIST.concat(MLIST.map(function (m) { return 'm_' + m; })).forEach(function (wk) {
      var k = pr.w[wk] || 0, l = 0; for (var i = 1; i < MASTERY.length; i++) if (k >= MASTERY[i]) l = i;
      var li = document.createElement('li'); li.className = l ? 'on' : '';
      var next = l < 4 ? ' · ' + (MASTERY[l + 1] - k) + ' abates para o próximo' : ' · máximo';
      li.textContent = wName(wk) + ': nível ' + l + ' (' + k + ' abates)' + next; ws.appendChild(li);
    });
    $('prog').hidden = false; focusFirst();
  }
  // botões das telas
  // versão de casa: endereço e QR para os outros aparelhos da Wi-Fi já no menu
  if (P.LOCAL && P.BASE_URL.indexOf('http') === 0) {
    var lh = document.createElement('div'); lh.className = 'localhint';
    lh.style.cssText = 'display:flex;gap:12px;align-items:center;margin:12px 0 4px;padding:10px;border-radius:10px;background:rgba(0,0,0,.35);max-width:520px';
    var lq = document.createElement('canvas'); lq.style.cssText = 'width:92px;height:92px;image-rendering:pixelated;flex:none;border-radius:4px';
    var lt = document.createElement('div'); lt.style.cssText = 'font-size:15px;line-height:1.35';
    var l1 = document.createElement('div'); l1.textContent = 'Outros aparelhos na mesma Wi-Fi: leia o código ou abra';
    var l2 = document.createElement('div'); l2.textContent = P.BASE_URL; l2.style.cssText = 'font-weight:700;font-size:18px;color:#ffcf4a;overflow-wrap:anywhere';
    lt.appendChild(l1); lt.appendChild(l2);
    var more = (P.LOCAL_URLS || []).filter(function (u) { return u !== P.BASE_URL; });
    if (more.length) { var l3 = document.createElement('div'); l3.style.cssText = 'font-size:13px;opacity:.85;margin-top:4px'; l3.textContent = 'Se não abrir, tente: ' + more.join('  ou  '); lt.appendChild(l3); }
    lh.appendChild(lq); lh.appendChild(lt);
    var mm = $('menuMain'); mm.parentNode.insertBefore(lh, mm);
    paintQR(lq, P.BASE_URL);
  }
  // salas abertas na mesma Wi-Fi (versão de casa): anunciar a minha e listar as dos outros no menu
  if (P.LOCAL) {
    var annOn = false;
    setInterval(function () {
      if (G.role === 'host' && G.code) { annOn = true; P.announceSala({ c: G.code, k: G.kind || 'br', tv: G.tv ? 1 : 0, n: G.name || '', np: playerCount(), st: G.st, h: G.myId }); }
      else if (annOn) { annOn = false; P.announceSala(null); }
    }, 2000);
    var sbox = document.createElement('div'); sbox.id = 'salas'; sbox.hidden = true;
    sbox.style.cssText = 'margin:10px 0 6px;padding:10px 12px;border-radius:10px;background:rgba(47,107,58,.35);border:2px solid #8be37f;max-width:560px';
    var mm2 = $('menuMain'); mm2.parentNode.insertBefore(sbox, mm2);
    var sbox2 = sbox.cloneNode(false); sbox2.id = 'salas2'; var jd = $('joinDev'); if (jd) { var jh = jd.querySelector('h2') || jd.firstElementChild; if (jh && jh.nextSibling) jd.insertBefore(sbox2, jh.nextSibling); else jd.appendChild(sbox2); } // também na tela Entrar na sala
    P.watchSalas(function (list) {
      list = list.filter(function (s) { return !s.tv || G.touch; }); // sala de TV: só celular entra (vira controle)
      [sbox, sbox2].forEach(function (box) {
        box.textContent = ''; box.hidden = !list.length; if (!list.length) return;
        var h = document.createElement('div'); h.textContent = 'Partidas abertas na sua Wi-Fi (toque para entrar)'; h.style.cssText = 'font-weight:700;color:#c8f5b8;margin-bottom:6px'; box.appendChild(h);
        list.forEach(function (s) {
          var b = document.createElement('button'); b.className = 'big'; b.style.cssText = 'margin:4px 8px 4px 0';
          b.textContent = (s.tv ? 'Controle da TV' : 'Entrar') + ': ' + (KINDS_M[s.k] || 'Partida') + (s.n ? ' de ' + s.n : '') + (s.st === 'play' ? ' (em andamento)' : '') + ' · ' + s.c;
          b.addEventListener('click', function () { try { history.replaceState(null, '', location.pathname + location.search + (s.tv ? '#controle-' : '#sala-') + s.c.toLowerCase()); } catch (e) { location.hash = (s.tv ? '#controle-' : '#sala-') + s.c.toLowerCase(); } if (s.tv) P.store.set('pdb-padmode', '1'); location.reload(); });
          box.appendChild(b);
        });
        if (box === sbox2) { var nt = document.createElement('div'); nt.textContent = 'Só aparecem as partidas deste endereço (' + location.host + '). Se a sala foi criada em outro PC, abra o endereço daquele PC.'; nt.style.cssText = 'font-size:12px;opacity:.8;margin-top:4px'; box.appendChild(nt); }
      });
      if (!list.length && sbox2) { sbox2.hidden = false; sbox2.textContent = 'Nenhuma partida aberta neste endereço (' + location.host + '). Se a sala foi criada em outro PC, abra o endereço daquele PC.'; }
    });
  }
  // ---------------- tela "Seu soldado" (prévia para aprovar: só aparece com localStorage pdb-avprev = 1) ----------------
  var AV_ON = true; // aprovado pelo Marcus em 31/12
  function loadAv() { try { return avClean(JSON.parse(P.store.get('pdb-av') || '{}')); } catch (e) { return avClean({}); } }
  var avt = null;
  function openAvatar() {
    var av = loadAv(), tab = 'uni';
    if (!avt) {
      avt = document.createElement('div'); avt.id = 'avt'; avt.setAttribute('data-ui', '1'); document.body.appendChild(avt);
      var cs = document.createElement('style'); cs.textContent = '#avt{position:fixed;inset:0;z-index:41;background:#140e07;color:#f2ead2;font-family:"Barlow Condensed","Arial Narrow",Arial,sans-serif;display:flex;flex-direction:column;padding:max(10px,1.8vh) max(12px,2.4vw);box-sizing:border-box;gap:max(6px,1.2vh)}' +
        '#avt h2{margin:0;font-family:"Black Ops One",Impact,sans-serif;font-weight:400;font-size:clamp(24px,5vh,52px);color:#ffb34a;line-height:1}#avt .ah{display:flex;gap:10px;align-items:center;flex-wrap:wrap}#avt .ah .sp{flex:1}' +
        '#avt button{font:inherit;font-size:clamp(14px,2.3vh,24px);font-weight:700;color:#f2ead2;background:rgba(255,255,255,.07);border:2px solid rgba(255,217,160,.28);border-radius:6px;padding:.25em .7em;cursor:pointer}#avt button.sel{background:#ffb34a;color:#1a1209;border-color:#ffb34a}' +
        '#avt .bd{display:grid;grid-template-columns:minmax(200px,1fr) minmax(280px,1.3fr);gap:max(10px,1.6vw);flex:1;min-height:0}#avt .pv{position:relative;background:radial-gradient(circle at 50% 60%,#3a2c18,#140e07 70%);border:2px solid rgba(255,217,160,.2);border-radius:10px;min-height:0;overflow:hidden}#avt .pv canvas{width:100%;height:100%;display:block;touch-action:none}#avt .pv small{position:absolute;bottom:8px;left:0;right:0;text-align:center;opacity:.65}' +
        '#avt .op{display:flex;flex-direction:column;gap:max(6px,1vh);min-height:0;overflow-y:auto}#avt .tabs{display:flex;gap:6px;flex-wrap:wrap}#avt .row{display:flex;gap:6px;flex-wrap:wrap}#avt h3{margin:.2em 0 0;font-size:clamp(14px,2.2vh,22px);color:#ffcf8a;font-weight:700}' +
        '#avt .sw{width:clamp(30px,5.2vh,48px);height:clamp(30px,5.2vh,48px);padding:0;border-radius:50%}#avt .sw.sel{outline:3px solid #fff;outline-offset:2px;background:inherit}#avt .none{font-size:clamp(12px,1.8vh,16px)}' +
        '@media (max-height:560px){#avt .bd{grid-template-columns:1fr 1.3fr}}';
      document.head.appendChild(cs);
    }
    avt.innerHTML = '<div class="ah"><h2>Seu soldado</h2><span class="sp"></span><button class="rnd">Aleatório</button><button class="sel ok">Pronto</button></div><div class="bd"><div class="pv"><canvas></canvas><small>arraste para girar</small></div><div class="op"><div class="tabs"></div><div class="body"></div></div></div>';
    avt.hidden = false;
    var cv = avt.querySelector('canvas'), rr = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true }), sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    rr.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    sc.add(new THREE.HemisphereLight(0xfff2dc, 0x3a2c18, 0.9)); var dl = new THREE.DirectionalLight(0xffffff, 0.8); dl.position.set(-2, 4, -3); sc.add(dl);
    var floor = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.06, 24), new THREE.MeshLambertMaterial({ color: 0x4a3a22 })); floor.position.y = -0.03; sc.add(floor);
    cam.position.set(0, 1.25, -4.2); cam.lookAt(0, 0.95, 0);
    var grp = null, rot = 0.5, drag = null, alive = true;
    function build() {
      if (grp) sc.remove(grp);
      var g = soldierGeo(false, P.COLORS ? P.COLORS[0] : '#3fae49', av); grp = new THREE.Group();
      var hips = new THREE.Group(); hips.position.y = HIP; grp.add(hips);
      var torso = new THREE.Mesh(g.torso, flatMat); hips.add(torso); var head = new THREE.Mesh(g.head, flatMat); head.position.y = NECK; torso.add(head);
      var arms = new THREE.Mesh(g.arms, flatMat); arms.position.y = SHO; torso.add(arms);
      [-0.12, 0.12].forEach(function (x) { var t = new THREE.Mesh(g.thigh, flatMat), sh = new THREE.Mesh(g.shin, flatMat); t.position.set(x, HIP, 0); sh.position.y = -0.42; sh.rotation.x = -0.04; t.add(sh); grp.add(t); });
      sc.add(grp);
    }
    function size() { var r = cv.parentNode.getBoundingClientRect(); rr.setSize(Math.max(50, r.width), Math.max(50, r.height), false); cam.aspect = r.width / Math.max(1, r.height); cam.fov = cam.aspect < 0.8 ? 38 : 30; cam.updateProjectionMatrix(); }
    function loop() { if (!alive) return; if (!drag) rot += 0.006; if (grp) grp.rotation.y = rot; rr.render(sc, cam); requestAnimationFrame(loop); }
    cv.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, r: rot }; try { cv.setPointerCapture(e.pointerId); } catch (x) { } });
    cv.addEventListener('pointermove', function (e) { if (drag) rot = drag.r + (e.clientX - drag.x) * 0.012; });
    cv.addEventListener('pointerup', function () { drag = null; });
    var TABS = [['uni', 'Uniforme'], ['cab', 'Cabelo'], ['bl', 'Blusa'], ['ca', 'Calça'], ['sp', 'Sapato'], ['cor', 'Cor']];
    var SW = ['#4a5d36', '#b59a6a', '#6f7377', '#2f3540', '#2f4f7a', '#7a1f24', '#c8272d', '#e07a1f', '#ffcf4a', '#f4f1e8', '#1b1d1f', '#e85a9a', '#3d8f8a', '#6b4a2e'];
    function opt(label, on, fn) { var b = document.createElement('button'); b.textContent = label; if (on) b.className = 'sel'; b.addEventListener('click', function () { fn(); save(); draw(); }); return b; }
    function sw(col, on, fn) { var b = document.createElement('button'); b.className = 'sw' + (on ? ' sel' : ''); b.style.background = col; b.setAttribute('aria-label', 'cor'); b.addEventListener('click', function () { fn(); save(); draw(); }); return b; }
    function sec(t, kids) { var h = document.createElement('h3'); h.textContent = t; var r = document.createElement('div'); r.className = 'row'; kids.forEach(function (k) { r.appendChild(k); }); return [h, r]; }
    function draw() {
      var tb = avt.querySelector('.tabs'), body = avt.querySelector('.body'); tb.textContent = ''; body.textContent = '';
      TABS.forEach(function (t) { tb.appendChild(opt(t[1], t[0] === tab, function () { tab = t[0]; })); });
      var parts = [];
      if (tab === 'uni') parts = sec('Uniforme', Object.keys(AV_UNI).map(function (k) { return opt(AV_UNI[k][0], av.uni === k, function () { av.uni = k; av.ca = ''; av.blc = ''; }); }));
      if (tab === 'cab') parts = sec('Estilo', Object.keys(AV_CAB).map(function (k) { return opt(AV_CAB[k], av.cab === k, function () { av.cab = k; }); })).concat(sec('Cor do cabelo', Object.keys(AV_HAIR).map(function (k) { return sw(AV_HAIR[k], av.cc === k, function () { av.cc = k; }); })));
      if (tab === 'bl') parts = sec('Modelo', Object.keys(AV_BLUSA).map(function (k) { return opt(AV_BLUSA[k], av.bl === k, function () { av.bl = k; }); })).concat(sec('Cor da blusa', [opt('Do uniforme', !av.blc, function () { av.blc = ''; })].concat(SW.map(function (c) { return sw(c, av.blc === c, function () { av.blc = c; }); }))));
      if (tab === 'ca') parts = sec('Cor da calça', [opt('Do uniforme', !av.ca, function () { av.ca = ''; })].concat(SW.map(function (c) { return sw(c, av.ca === c, function () { av.ca = c; }); })));
      if (tab === 'sp') parts = sec('Modelo', Object.keys(AV_SAP).map(function (k) { return opt(AV_SAP[k], av.sp === k, function () { av.sp = k; }); })).concat(sec('Cor do sapato', ['#2b241c', '#1b1d1f', '#6b4a2e', '#f4f1e8', '#c8272d', '#1d6fb8', '#e07a1f'].map(function (c) { return sw(c, av.spc === c, function () { av.spc = c; }); })));
      if (tab === 'cor') parts = sec('Cor de destaque (braçadeira, faixa do capacete, boné)', [opt('Cor do jogador', !av.cor, function () { av.cor = ''; })].concat(AV_COR.map(function (c) { return sw(c, av.cor === c, function () { av.cor = c; }); })));
      parts.forEach(function (n) { body.appendChild(n); });
      build();
    }
    function save() { P.store.set('pdb-av', JSON.stringify(av)); }
    avt.querySelector('.rnd').addEventListener('click', function () { var pk = function (o) { var k = Object.keys(o); return k[Math.floor(Math.random() * k.length)]; }; av = avClean({ uni: pk(AV_UNI), cab: pk(AV_CAB), cc: pk(AV_HAIR), bl: pk(AV_BLUSA), sp: pk(AV_SAP), spc: ['#2b241c', '#1b1d1f', '#f4f1e8', '#6b4a2e'][Math.floor(Math.random() * 4)], cor: AV_COR[Math.floor(Math.random() * AV_COR.length)] }); save(); draw(); });
    avt.querySelector('.ok').addEventListener('click', function () { alive = false; try { rr.dispose(); } catch (e) { } avt.hidden = true; players.forEach(function (q) { if (q && q.src === 'dev') setAv(q, av); }); focusFirst(); });
    draw(); size(); setTimeout(size, 50); loop();
    window.addEventListener('resize', size);
  }
  if (AV_ON) (function () {
    var mb = document.createElement('button'); mb.className = 'choice'; mb.id = 'mavt'; mb.innerHTML = '<b>Seu soldado</b><small>Uniforme, cabelo, roupa, sapato e cor</small>';
    var mm = $('menuMain'), mp = $('mprog'); if (mp && mp.parentNode === mm) mm.insertBefore(mb, mp); else mm.appendChild(mb);
    mb.addEventListener('click', openAvatar);
  })();
  $('mtv').addEventListener('click', function () { startHost(true); });
  $('mprog').addEventListener('click', showProgress);
  // botão Arsenal: menu principal, sala de espera e ajustes da partida
  (function () {
    var ic = '<i><svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true" fill="none" stroke="#1a1209" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"><path d="M5 30h24l4-5h10v6l-6 2v5h-8l-2-4H13l-3 5H5z" fill="#ffd9a0"/><path d="M14 25V19h10v6M33 25v-4" /><circle cx="38" cy="12" r="6" fill="#ffcf4a"/><path d="M38 8v8M34 12h8"/></svg></i>';
    var mb = document.createElement('button'); mb.className = 'choice'; mb.id = 'mars'; mb.innerHTML = ic + '<b>Arsenal</b><small>Armas, miras, skins e desafios</small>';
    var mm = $('menuMain'), mp = $('mprog'); if (mp && mp.parentNode === mm) mm.insertBefore(mb, mp); else mm.appendChild(mb);
    mb.addEventListener('click', function () { openArsenal(); });
    var lb = document.createElement('button'); lb.className = 'big alt'; lb.id = 'lars'; lb.textContent = 'Arsenal';
    var lr = $('lstart') && $('lstart').parentNode; if (lr) lr.insertBefore(lb, $('lleave'));
    lb.addEventListener('click', function () { openArsenal(); });
    var sb = document.createElement('button'); sb.className = 'big alt'; sb.id = 'sars'; sb.textContent = 'Arsenal (Tab)';
    var sr = $('sclose') && $('sclose').parentNode; if (sr) sr.insertBefore(sb, $('sclose'));
    sb.addEventListener('click', function () { $('set').hidden = true; openArsenal(); });
  })();
  $('pgclose').addEventListener('click', function () { $('prog').hidden = true; focusFirst(); });
  $('mdev').addEventListener('click', function () { $('menuMain').hidden = true; $('menuDev').hidden = false; $('hname').value = G.name; focusFirst(); });
  $('mback').addEventListener('click', function () { $('menuMain').hidden = false; $('menuDev').hidden = true; focusFirst(); });
  $('mhost').addEventListener('click', function () { if (G.touch) P.fullscreen(); startHost(false); });
  $('mjoin').addEventListener('click', function () { G.name = P.cleanName($('hname').value) || G.name; P.store.set('pdb-name', G.name); $('jname').value = G.name; showScreen('joinDev'); });
  $('jgo').addEventListener('click', function () {
    var c = ($('jcode').value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!P.validCode(c)) { $('jmsg').textContent = 'Digite as 4 letras do código da sala.'; return; }
    if (G.touch) P.fullscreen();
    startClient(c);
  });
  $('jback').addEventListener('click', function () { G.role = 'menu'; showScreen('menu'); });
  $('lstart').addEventListener('click', function () {
    if (G.touch) P.fullscreen();
    if (G.role === 'host') { if (playerCount() > 0) startMatch(); }
    else { net.g = (net.g || 0) + 1; $('lhint1').textContent = 'Começando…'; } // na casa dele não precisa de aceite: o PC que criou a sala começa na hora
  });
  $('endgo').addEventListener('click', function () { if (G.role === 'host') playAgain(); else if (G.role === 'client') { net.g = (net.g || 0) + 1; $('endhint').textContent = 'Começando de novo…'; } });
  $('endlobby').addEventListener('click', function () { if (G.role === 'host') backToLobby(); });
  // sair da sala: volta ao menu inicial (recarrega a página sem o código da sala)
  function leaveRoom() { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { } try { location.reload(); } catch (e) { location.hash = ''; } }
  $('lleave').addEventListener('click', leaveRoom);
  $('mpad').addEventListener('click', function () { P.store.set('pdb-padmode', '1'); try { history.replaceState(null, '', location.pathname + location.search + '#controle'); } catch (e) { location.hash = '#controle'; } location.reload(); });
  $('endleave').addEventListener('click', leaveRoom);
  var sleaveArm = 0;
  $('sleave').addEventListener('click', function () {
    if (Date.now() - sleaveArm < 4000) { leaveRoom(); return; }
    sleaveArm = Date.now(); $('sleave').textContent = 'Toque de novo para sair';
    setTimeout(function () { $('sleave').textContent = 'Sair da partida'; }, 4000);
  });
  // ajustes no PC/TV: tirar da partida um controle ou jogador de outro aparelho
  var kickBox = document.createElement('div'); kickBox.className = 'setline'; kickBox.hidden = true;
  (function () { var sr0 = $('sclose') && $('sclose').parentNode; if (sr0) sr0.parentNode.insertBefore(kickBox, sr0); })();
  function fillKick() {
    kickBox.textContent = ''; var list = G.role === 'host' ? players.filter(function (q) { return q && (q.src === 'pad' || q.src === 'net'); }) : [];
    kickBox.hidden = !list.length; if (!list.length) return;
    var sp = document.createElement('span'); sp.textContent = 'Tirar da partida:'; kickBox.appendChild(sp);
    list.forEach(function (q) { var b = document.createElement('button'); b.className = 'qbtn'; b.textContent = q.name + (q.src === 'pad' ? ' (controle)' : ''); b.addEventListener('click', function () { net.kicked[q.id] = 1; var si = players.indexOf(q); if (si >= 0) { toast(q.name + ' saiu', 2); dropPlayer(si); } fillKick(); }); kickBox.appendChild(b); });
  }
  $('qset').addEventListener('click', function () { fillKick(); $('set').hidden = false; });
  // tela Como jogar (menu e pausa)
  function openHelp() { $('help').hidden = false; $('hintson').checked = P.store.get('pdb-hints') !== '0'; setTimeout(function () { try { $('hclose').focus(); } catch (e) { } }, 30); }
  $('mhelp').addEventListener('click', openHelp); $('shelp').addEventListener('click', function () { openHelp(); });
  $('hclose').addEventListener('click', function () { $('help').hidden = true; });
  $('hintson').addEventListener('change', function () { P.store.set('pdb-hints', $('hintson').checked ? '1' : '0'); });
  function goBack() {
    if (!$('help').hidden) { $('help').hidden = true; return true; }
    if (touchCtl && touchCtl.editing) { touchCtl.edit(false); return true; }
    if (!$('set').hidden) { $('set').hidden = true; return true; }
    if ($('prog') && !$('prog').hidden) { $('pgclose').click(); return true; }
    var ids = ['mback', 'jback', 'lleave', 'endleave'];
    for (var i = 0; i < ids.length; i++) { var b = $(ids[i]); if (b && !b.hidden && b.closest('.screen:not([hidden])') && !b.closest('[hidden]')) { b.click(); return true; } }
    if (G.st === 'play' && G.role !== 'menu') { $('set').hidden = false; setTimeout(function () { try { $('sclose').focus(); } catch (e) { } }, 30); return true; }
    return false;
  }
  $('sclose').addEventListener('click', function () { $('set').hidden = true; });
  function setTab(t) { // Ajustes em abas: Gráfico, Controles e Som
    if (!document.querySelector('.spage[data-page="' + t + '"]')) t = 'gfx';
    Array.prototype.forEach.call(document.querySelectorAll('.spage'), function (pg) { pg.hidden = pg.getAttribute('data-page') !== t; });
    Array.prototype.forEach.call(document.querySelectorAll('.stab'), function (b) { b.classList.toggle('sel', b.getAttribute('data-tab') === t); });
    P.store.set('pdb-stab', t);
  }
  Array.prototype.forEach.call(document.querySelectorAll('.stab'), function (b) { b.addEventListener('click', function () { setTab(b.getAttribute('data-tab')); A.ui(); }); });
  setTab(P.store.get('pdb-stab') || 'gfx');
  $('sens').addEventListener('input', function () { if (touchCtl) touchCtl.setSens($('sens').value); P.store.set('pdb-msens', $('sens').value); });
  $('inv').addEventListener('change', function () { if (touchCtl) touchCtl.setInv($('inv').checked); });
  // menu de gráficos
  function saveGfx() { try { P.store.set('pdb-gfx', JSON.stringify(gfx)); } catch (e) { } }
  function markGfx() {
    Array.prototype.forEach.call(document.querySelectorAll('.gp'), function (b) { b.classList.toggle('sel', b.getAttribute('data-g') === gfx.preset); });
    $('gaa').checked = !!gfx.aa; $('gfx').checked = !!gfx.fx; $('gsh').value = String(gfx.shadows); $('gres').value = Math.round(gfx.res * 100); $('gdist').value = gfx.dist;
  }
  function setPreset(name) {
    var oldL = gfx.lights;
    var base = GFX_PRESETS[name] || GFX_PRESETS[/iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'baixo' : G.touch ? 'medio' : 'alto'];
    gfx = { preset: name }; for (var k in base) gfx[k] = base[k];
    saveGfx(); applyGfx(); markGfx();
    if (gfx.lights !== oldL) toast('As luzes da noite mudam quando você recarregar a página.', 3);
  }
  function custom() { gfx.preset = 'custom'; saveGfx(); applyGfx(); markGfx(); }
  Array.prototype.forEach.call(document.querySelectorAll('.gp'), function (b) { b.addEventListener('click', function () { setPreset(b.getAttribute('data-g')); A.ui(); }); });
  $('gaa').addEventListener('change', function () { gfx.aa = $('gaa').checked; custom(); });
  $('gfx').addEventListener('change', function () { gfx.fx = $('gfx').checked; custom(); });
  $('gsh').addEventListener('change', function () { gfx.shadows = +$('gsh').value; custom(); });
  $('gres').addEventListener('change', function () { gfx.res = P.num($('gres').value, 50, 100, 100) / 100; custom(); });
  $('gdist').addEventListener('change', function () { gfx.dist = P.num($('gdist').value, 80, 220, 140); custom(); });
  markGfx();
  function markLook() {
    var sz = P.store.get('pdb-bsize') || 'm', lf = P.store.get('pdb-lefty') === '1';
    Array.prototype.forEach.call(document.querySelectorAll('#set .bsz'), function (b) { b.classList.toggle('sel', b.getAttribute('data-s') === sz); });
    Array.prototype.forEach.call(document.querySelectorAll('#set .lefty'), function (c) { c.checked = lf; });
  }
  Array.prototype.forEach.call(document.querySelectorAll('#set .bsz'), function (b) { b.addEventListener('click', function () { P.store.set('pdb-bsize', b.getAttribute('data-s')); if (touchCtl) touchCtl.applyLook(); markLook(); }); });
  Array.prototype.forEach.call(document.querySelectorAll('#set .lefty'), function (c) { c.addEventListener('change', function () { P.store.set('pdb-lefty', c.checked ? '1' : '0'); if (touchCtl) touchCtl.applyLook(); markLook(); }); });
  Array.prototype.forEach.call(document.querySelectorAll('#set .tapfire'), function (c) { c.checked = P.store.get('pdb-tapfire') !== '0'; c.addEventListener('change', function () { P.store.set('pdb-tapfire', c.checked ? '1' : '0'); if (touchCtl) touchCtl.setTapFire(c.checked); }); });
  Array.prototype.forEach.call(document.querySelectorAll('#set .autofire'), function (c) { c.checked = P.store.get('pdb-autofire') !== '0'; c.addEventListener('change', function () { P.store.set('pdb-autofire', c.checked ? '1' : '0'); }); });
  Array.prototype.forEach.call(document.querySelectorAll('#set .bedit'), function (b) { b.addEventListener('click', function () { if (!touchCtl) { toast('Os botões aparecem quando a partida começa.', 2); return; } $('set').hidden = true; touchCtl.edit(true); }); });
  function fullFail() { toast('A tela cheia foi bloqueada nesta página. Abra o jogo direto no navegador ou use F11 no computador.', 4); }
  function toggleFull() { P.toggleFullscreen(fullFail); }
  function toggleView(p) { if (!p) return; p.view = p.view === 'tp' ? 'fp' : 'tp'; if (p.src === 'dev' || p.src === 'key') P.store.set('pdb-view', p.view); toast(p.name + ': ' + (p.view === 'tp' ? '3ª pessoa' : '1ª pessoa'), 1.2); A.ui(); }
  if ($('qcam')) $('qcam').addEventListener('click', function () { toggleView(devPlayer() || players.filter(Boolean)[0]); });
  $('sfull').addEventListener('click', toggleFull); $('qfull').addEventListener('click', toggleFull); $('mfull').addEventListener('click', toggleFull);
  ['fullscreenchange', 'webkitfullscreenchange'].forEach(function (ev) { document.addEventListener(ev, function () { var on = P.isFull(); Array.prototype.forEach.call(document.querySelectorAll('.qfull'), function (b) { b.textContent = on ? '🗗' : '⛶'; b.title = on ? 'Sair da tela cheia (F)' : 'Tela cheia (F)'; }); setTimeout(resize, 50); }); });
  $('svol').value = Math.round(A.vol * 100); $('smus').checked = A.music; $('sfps').checked = G.showFps;
  $('svol').addEventListener('input', function () { A.setVolume($('svol').value / 100); });
  $('svstep').value = Math.round(A.stepVol * 100); $('svmus').value = Math.round(A.musVol * 100); $('svfx').value = Math.round(A.fxVol * 100);
  $('svstep').addEventListener('input', function () { A.setStepVol($('svstep').value / 100); });
  $('svmus').addEventListener('input', function () { A.setMusVol($('svmus').value / 100); });
  $('svfx').addEventListener('input', function () { A.setFxVol($('svfx').value / 100); });
  $('svvox').value = Math.round(A.voxVol * 100); $('svvox').addEventListener('input', function () { A.setVoxVol($('svvox').value / 100); });
  $('smus').addEventListener('change', function () { A.setMusic($('smus').checked); });
  $('sfps').addEventListener('change', function () { G.showFps = $('sfps').checked; P.store.set('pdb-fps', G.showFps ? '1' : '0'); });
  Array.prototype.forEach.call(document.querySelectorAll('[data-d]'), function (b) {
    b.addEventListener('click', function () { G.diff = +b.getAttribute('data-d'); P.store.set('pdb-diff', String(G.diff)); markDiff(); A.ui(); });
  });
  Array.prototype.forEach.call(document.querySelectorAll('[data-m]'), function (b) {
    b.addEventListener('click', function () { if (G.role === 'client') return; G.mode = b.getAttribute('data-m'); P.store.set('pdb-mode', G.mode); markMode(); A.ui(); });
  });
  var KIND_HINT = { br: 'Salto do avião, gás fechando, último de pé vence.', dm: 'Cidade Velha, volta em 4 s ao cair. Juntos: 25 abates do pelotão vencem. Todos contra todos: 12 abates.', ctf: 'Pegue a bandeira vermelha e leve até a azul. Bots também tentam pegar a de vocês. 3 capturas vencem.', bomb: 'Rodadas: numa vocês plantam a bomba no ponto A ou B, na outra defendem e desarmam. 3 rodadas vencem.' };
  Array.prototype.forEach.call(document.querySelectorAll('[data-k]'), function (b) {
    b.addEventListener('click', function () { if (G.role === 'client') return; G.kind = b.getAttribute('data-k'); P.store.set('pdb-kind', G.kind); markKind(); A.ui(); if (worldReady && effMap() !== builtMap) { buildWorld(G.wseed); spawnBots(10, false); } });
  });
  // escolha do modo com cartões e desenhos (cara de jogo) + modo Squads
  (function () {
    var css = document.createElement('style');
    css.textContent = '#kindrow{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:.5em 0}#kindrow>span{display:none}' +
      '#kindrow button.kcard{display:flex;flex-direction:column;align-items:stretch;gap:0;padding:0;min-height:0;text-align:left;border-radius:0;line-height:1.15;background:rgba(255,255,255,.07);border:2px solid rgba(255,217,160,.3);overflow:hidden}' +
      '#kindrow button.kcard img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}#kindrow button.kcard b{font-family:"Black Ops One",Impact,sans-serif;font-weight:400;padding:.45em .6em 0}#kindrow button.kcard small{padding:.3em .7em .6em;color:#ffd9a0}' +
      '#kindrow button.kcard svg{display:none}#kindrow button.kcard b{font-size:clamp(15px,1.35vw,25px)}#kindrow button.kcard small{font-size:clamp(11px,.95vw,17px);opacity:.82;font-weight:400}' +
      '#kindrow button.kcard.sel{border-color:#ffb34a;outline:3px solid #fff;outline-offset:2px;background:rgba(255,179,74,.16)}#kindhint{display:none}' +
      '#moderow button svg{width:1.25em;height:1.25em;vertical-align:-.25em;margin-right:.3em}#sqrow{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:.3em 0}#sqrow button{min-height:40px}' +
      '@media (max-width:760px){#kindrow{grid-template-columns:repeat(2,minmax(0,1fr))}}';
    document.head.appendChild(css);
    var IC = {
      br: '<svg viewBox="0 0 64 64"><path d="M8 26C10 12 22 6 32 6s22 6 24 20z" fill="#ff8a3a" stroke="#1a1209" stroke-width="2.5"/><path d="M20 26 32 8 44 26M32 8v18" stroke="#1a1209" stroke-width="2" fill="none"/><path d="M8 26 29 44M56 26 35 44M20 26 30 44M44 26 34 44" stroke="#e9dfc4" stroke-width="1.6"/><rect x="28" y="42" width="8" height="12" rx="1" fill="#5d7a3a" stroke="#1a1209" stroke-width="2"/><rect x="28.5" y="38" width="7" height="6" fill="#d8a878" stroke="#1a1209" stroke-width="1.6"/><path d="M4 60h56" stroke="#7fb05a" stroke-width="4"/></svg>',
      dm: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="22" fill="none" stroke="#ff5a3a" stroke-width="5"/><circle cx="32" cy="32" r="11" fill="none" stroke="#ffcf4a" stroke-width="4"/><circle cx="32" cy="32" r="3.5" fill="#ff5a3a"/><path d="M32 2v14M32 48v14M2 32h14M48 32h14" stroke="#f2ead2" stroke-width="4" stroke-linecap="round"/></svg>',
      ctf: '<svg viewBox="0 0 64 64"><path d="M14 6v54" stroke="#e9dfc4" stroke-width="4" stroke-linecap="round"/><path d="M16 8h26l-6 8 6 8H16z" fill="#ff5a3a" stroke="#1a1209" stroke-width="2"/><path d="M48 18v42" stroke="#e9dfc4" stroke-width="4" stroke-linecap="round"/><path d="M46 20H24l6 7-6 7h22z" fill="#4aa8ff" stroke="#1a1209" stroke-width="2"/></svg>',
      bomb: '<svg viewBox="0 0 64 64"><rect x="10" y="26" width="38" height="28" rx="4" fill="#4b4f37" stroke="#1a1209" stroke-width="2.5"/><rect x="16" y="32" width="18" height="10" rx="2" fill="#1a1209"/><text x="25" y="40.5" font-size="9" font-family="Impact,sans-serif" fill="#ff5a3a" text-anchor="middle">0:30</text><path d="M40 32h4M40 38h4M40 44h4" stroke="#ffcf4a" stroke-width="2.5"/><path d="M44 26c2-8 6-12 12-14" fill="none" stroke="#e9dfc4" stroke-width="2.5"/><path d="M56 6l2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z" fill="#ffcf4a"/></svg>'
    };
    var SUB = { br: 'Salte do avião, fuja do gás, último de pé vence. Até 4 por squad.', dm: 'Abates rápidos na Cidade Velha. Volta em 4 s ao cair.', ctf: 'Roube a bandeira vermelha e leve até a azul. 3 capturas.', bomb: 'Plante no ponto A ou B, ou desarme. Rodadas.' };
    Array.prototype.forEach.call(document.querySelectorAll('#kindrow [data-k]'), function (b) { var k = b.getAttribute('data-k'); b.className = 'kcard' + (b.classList.contains('sel') ? ' sel' : ''); b.innerHTML = '<img alt="" src="modo-' + k + '.jpg">' + (IC[k] || '') + '<b>' + KINDS_M[k] + '</b><small>' + (SUB[k] || '') + '</small>'; });
    var MI = {
      coop: '<svg viewBox="0 0 24 24"><path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" fill="#5fd35a"/></svg>',
      ffa: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="#ff5a3a" stroke-width="3"/><circle cx="12" cy="12" r="2.5" fill="#ff5a3a"/></svg>',
      ffab: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="#ffb02e" stroke-width="3"/><path d="M8 12h8M12 8v8" stroke="#ffb02e" stroke-width="2.5"/></svg>',
      sq: '<svg viewBox="0 0 24 24"><rect x="2" y="6" width="9" height="12" rx="2" fill="#5fd35a"/><rect x="13" y="6" width="9" height="12" rx="2" fill="#4aa8ff"/></svg>'
    };
    var mr = $('moderow');
    if (mr && !mr.querySelector('[data-m="sq"]')) { var sb = document.createElement('button'); sb.setAttribute('data-m', 'sq'); sb.textContent = 'Squads'; mr.appendChild(sb); sb.addEventListener('click', function () { if (G.role === 'client') return; G.mode = 'sq'; P.store.set('pdb-mode', G.mode); markMode(); A.ui(); }); }
    if (mr) Array.prototype.forEach.call(mr.querySelectorAll('[data-m]'), function (b) { var m = b.getAttribute('data-m'); if (MI[m]) b.innerHTML = MI[m] + b.textContent; });
    // escolha do mapa (antes da partida; vale para todos os modos)
    if (mr && !$('maprow') && AQ_ON) {
      var mpr = document.createElement('div'); mpr.id = 'maprow'; mpr.className = 'diff';
      mpr.innerHTML = '<span class="hint" style="margin:0">Mapa:</span><button data-map="vale">Vale das Ruínas</button><button data-map="aquiraz">Aquiraz (cidade)</button>';
      mr.parentNode.insertBefore(mpr, mr);
      Array.prototype.forEach.call(mpr.querySelectorAll('[data-map]'), function (b) { b.addEventListener('click', function () { if (G.role === 'client' || G.st === 'play') return; var m = b.getAttribute('data-map'); if (m === G.map) return; G.map = m; P.store.set('pdb-map', m); markMap(); A.ui(); if (worldReady) { buildWorld(G.wseed); spawnBots(10, false); } }); });
    }
    // squads: cada vaga escolhe Squad A ou B (o controle remoto aperta)
    var row = document.createElement('div'); row.id = 'sqrow'; row.hidden = true; if (mr) mr.parentNode.insertBefore(row, mr.nextSibling);
    // 31/12: sala reorganizada. Opções agrupadas num painel; jogadores, QR e código juntos à direita
    var br = document.querySelector('#lobby .brand'), qb = $('qrbox'), sl = $('slots'), h1 = $('lhint1');
    if (br && qb && sl) {
      var box = document.createElement('div'); box.className = 'opts'; var after = $('kindhint') || $('kindrow');
      ['maprow', 'moderow', 'sqrow', 'diffrow', 'nbrow'].forEach(function (id) { var e = $(id); if (e) box.appendChild(e); });
      after.parentNode.insertBefore(box, after.nextSibling);
      var ttl = document.createElement('p'); ttl.className = 'qttl'; ttl.textContent = 'Jogadores'; qb.insertBefore(ttl, qb.firstChild); qb.insertBefore(sl, ttl.nextSibling);
      if (h1) qb.appendChild(h1);
      var lb = { maprow: 'Mapa', moderow: 'Modo', diffrow: 'Dificuldade', nbrow: 'Bots' };
      Object.keys(lb).forEach(function (id) { var sp = document.querySelector('#' + id + '>span.hint'); if (sp) sp.textContent = lb[id]; });
    }
  })();
  function drawSqRow() {
    var row = $('sqrow'); if (!row) return; row.hidden = false; row.style.visibility = ''; row.style.display = G.mode !== 'sq' || G.kind === 'ctf' || G.kind === 'bomb' ? 'none' : ''; if (G.mode !== 'sq') return;
    G.teams = G.teams || [0, 1, 0, 1]; row.textContent = '';
    var lab = document.createElement('span'); lab.className = 'hint'; lab.style.margin = '0'; lab.textContent = 'Squads:'; row.appendChild(lab);
    for (var i = 0; i < 4; i++) {
      var p = players[i]; if (!p) continue;
      (function (i, p) {
        var b = document.createElement('button'), t = teamOf(i); b.textContent = (p.name || 'Jogador ' + (i + 1)) + ' · ' + (t ? 'B' : 'A') + ' ⇄'; b.title = 'Toque para trocar de squad';
        b.style.borderColor = t ? '#4aa8ff' : '#5fd35a';
        b.addEventListener('click', function () { if (G.role === 'client') return; G.teams[i] = 1 - teamOf(i); players.forEach(function (q, k) { if (q) q.team = teamOf(k); }); drawSqRow(); A.ui(); });
        row.appendChild(b);
      })(i, p);
    }
  }
  function markMap() { Array.prototype.forEach.call(document.querySelectorAll('[data-map]'), function (b) { b.classList.toggle('sel', b.getAttribute('data-map') === (G.map || 'vale')); }); }
  setTimeout(markMap, 0);
  function markKind() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-k]'), function (b) { b.classList.toggle('sel', b.getAttribute('data-k') === (G.kind || 'br')); });
    var kh = $('kindhint'); if (kh) kh.textContent = KIND_HINT[G.kind || 'br'] || '';
    var mr = $('moderow'); if (mr) { mr.style.visibility = ''; mr.style.display = G.kind === 'ctf' || G.kind === 'bomb' ? 'none' : ''; }
    var nr = $('nbrow'); if (nr) nr.style.display = (G.kind || 'br') === 'br' ? '' : 'none'; // bots só valem no Battle Royale
    var mpw = $('maprow'); if (mpw) mpw.style.display = (G.kind || 'br') === 'br' ? 'none' : ''; // o Battle Royale usa o mapa grande, com Vale e Aquiraz juntos
  }
  G.kind = KINDS_M[P.store.get('pdb-kind') || ''] ? P.store.get('pdb-kind') : 'br'; markKind();
  function markMode() { setTimeout(drawSqRow, 0); Array.prototype.forEach.call(document.querySelectorAll('[data-m]'), function (b) { b.classList.toggle('sel', b.getAttribute('data-m') === (G.mode || 'coop')); }); var dr = $('diffrow'); if (dr) dr.style.opacity = G.mode === 'ffa' ? 0.45 : 1; }
  G.mode = /^(coop|ffa|ffab|sq)$/.test(P.store.get('pdb-mode') || '') ? P.store.get('pdb-mode') : 'coop'; markMode();
  function markNb() { Array.prototype.forEach.call(document.querySelectorAll('[data-nb]'), function (b) { b.classList.toggle('sel', +b.getAttribute('data-nb') === G.nbots); }); }
  function markDiff() { Array.prototype.forEach.call(document.querySelectorAll('[data-d]'), function (b) { b.classList.toggle('sel', +b.getAttribute('data-d') === G.diff); }); }
  markDiff(); markNb();
  Array.prototype.forEach.call(document.querySelectorAll('[data-nb]'), function (b) { b.addEventListener('click', function () { if (G.role === 'client') return; G.nbots = +b.getAttribute('data-nb'); P.store.set('pdb-nbots', String(G.nbots)); markNb(); A.ui(); }); });

  // ======================================================================
  // Início
  // ======================================================================
  resize();
  if (P.isJoin()) {
    var jc = P.hashCode();
    $('jname').value = G.name; if (jc) $('jcode').value = jc;
    G.wseed = 1;
    buildWorld(4242); spawnBots(8, false);
    showScreen('joinDev');
  } else {
    buildWorld(4242); spawnBots(10, false);
    showScreen('menu');
  }
  requestAnimationFrame(function (t) { last = t; frame(t); });

  // para testes automáticos
  applyGfx();
  window.__PDB = { get labels() { return labelCache.list; }, get scene() { return scene; }, get rv() { return { duel: rvDuel, q: rvBotQ.length, bd: rvBotDuels.length, RESG: RESG, RVA: RVA }; }, rvOut: function (p) { return rvOut(p); }, resetPlayer: function (p) { resetPlayer(p); }, openAvatar: function () { openAvatar(); }, damagePlayer: function (p, d, f) { damagePlayer(p, d, f); }, smokeBlocks: function (a, b, c, d, e, f) { return smokeBlocks(a, b, c, d, e, f); }, addSmoke: function (x, y, z) { addSmokeCloud(x, y, z); }, hurtMe: function (p, d, f) { hurtMe(p, d, f); }, get shotMarks() { return shotMarks; }, get AR() { return AR; }, get life() { return life; }, lifeAlarm: function (x, z) { lifeAlarm(x, z); }, sunPos: function () { return sunSprite ? sunSprite.position.clone() : null; }, setWeather: function (on) { setWeather(on); }, get rockets() { return rockets; }, setMap: function (m) { G.map = m; markMap(); buildWorld(G.wseed); spawnBots(10, false); }, get renderer() { return renderer; }, spawnRocket: spawnRocket, botBoard: function (b) { return botBoard(b); }, get bots() { return bots; }, explodeVehicle: explodeVehicle, gainXP: gainXP, iconGeo: function (k) { return itemGeo(k); }, get flatMat() { return flatMat; }, get grenades() { return grenades; }, get smokeN() { return smokeClouds.length; }, spawnDropItem: spawnDropItem, damageBotT: damageBot, openArsenal: openArsenal, killFx: killFx, endMatch: endMatch, get pings() { return pings; }, get smokeClouds() { return smokeClouds; }, vehicles: vehicles, enterVehicle: enterVehicle, weapon: weapon, frameMs: function () { return frameAvg; }, setGun: setGun, G: G, players: players, zone: zone, items: items, chests: chests, route: route, drop: drop, startHost: startHost, startMatch: startMatch, newPlayer: newPlayer, key: key, launchDrop: launchDrop,
    damageBot: damageBot, AR: AR, arenaText: function () { return arenaText(); },
    setQuality: function (q, sh) { autoQ = false; quality = q; setShadows(sh); resize(); }, setPreset: setPreset, setWeather: setWeather, sky: sky, hemi: hemi, sun: sun, fogc: function () { return scene.fog.color; }, gfx: function () { return gfx; }, tod: tod, setTod: function (t) { TOD_START[0] = TOD_START[1] = TOD_START[2] = TOD_START[3] = TOD_START[4] = t; } };
  Object.defineProperty(window.__PDB, 'bots', { get: function () { return bots; } });
})();
