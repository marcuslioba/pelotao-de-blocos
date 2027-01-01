/* Pelotão de Blocos — mundo low-poly: terreno, vila em ruínas, colisão e raios */
(function () {
  'use strict';
  var P = window.PDB;

  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function hexRgb(c) { var n = parseInt(c.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
  P.mulberry = mulberry;

  var SIZE = 256, STEP = 2, N = SIZE / STEP + 1, WATER = 1.0, CX = 128, CZ = 128, VX = 64, VZ = 64, NMAX = 257;
  // mapa grande (v32): 4 blocos de 256 m; TILE diz onde o bloco que está sendo gerado fica no mapa todo
  var TILE = null, KEEPB = false, TM = new THREE.Matrix4(), TM2 = new THREE.Matrix4();
  function setSize(s) { SIZE = s; N = s / STEP + 1; CX = CZ = s / 2; if (World) { World.SIZE = SIZE; World.CX = CX; World.CZ = CZ; } }
  function tileP(x, z) { var t = TILE; if (!t) return [x, z]; var r = t.rot, S = 256, X = r === 0 ? x : r === 90 ? z : r === 180 ? S - x : S - z, Z = r === 0 ? z : r === 90 ? S - x : r === 180 ? S - z : x; return [t.ox + X, t.oz + Z]; }
  function tileM(m) { if (!TILE) return m; return TM2.copy(TILE.M).multiply(m); }

  var PAL = {
    grass: ['#7aab3e', '#82b344', '#74a439', '#89ba4b', '#6f9f35'],
    grassHi: ['#9cc55a', '#a9cc64'],
    sand: '#d8c58f', rock: ['#9fa1a4', '#8e9094', '#b3b4b6'], road: '#a28459', roadDark: '#8e7149', crater: '#5c4b39',
    water: '#4fb0c2',
    plaster: ['#dccfb1', '#d2c4a4', '#c6b593', '#e2d7bd'], brick: '#a65a42', base: '#8c7c64', roof: ['#a24a36', '#8f3f2f'], wood: '#8a6640', woodDark: '#6a4c2e',
    concrete: '#9d9b92', concreteDark: '#7f7d75', sand1: '#cdb98d', sand2: '#bea97c',
    tank: '#59633f', tankDark: '#3f4530', burnt: '#3a3a33',
    trunk: '#6b4a2e', pine: ['#4b9439', '#57a243', '#428533'], leaf: ['#86bb47', '#96c650', '#76aa40', '#a2cc59'],
    crate: '#9a7448', crateBand: '#6e5232', steel: '#55595a'
  };

  // ---------------- geometria mesclada (cores por vértice, faces planas) ----------------
  function Builder() { this.pos = []; this.col = []; }
  Builder.prototype.tri = function (a, b, c, col) {
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    for (var i = 0; i < 3; i++) this.col.push(col[0], col[1], col[2]);
  };
  Builder.prototype.addGeo = function (geo, mat4, color, jitter, rng) {
    var g = geo.index ? geo.toNonIndexed() : geo;
    var p = g.attributes.position, v = new THREE.Vector3(), c = Array.isArray(color) ? color : hexRgb(color);
    var cache = {};
    for (var i = 0; i < p.count; i++) {
      v.set(p.getX(i), p.getY(i), p.getZ(i));
      if (jitter) {
        var key = v.x.toFixed(3) + ',' + v.y.toFixed(3) + ',' + v.z.toFixed(3);
        if (!cache[key]) cache[key] = [(rng() - 0.5) * jitter, (rng() - 0.5) * jitter, (rng() - 0.5) * jitter];
        v.x += cache[key][0]; v.y += cache[key][1]; v.z += cache[key][2];
      }
      v.applyMatrix4(mat4);
      this.pos.push(v.x, v.y, v.z);
      var k = 1;
      if (this.ao) { // sombra assada na base: escurece o que está perto do chão (árvores, casas, caixas, carros)
        var hh = v.y - World.ground(v.x, v.z);
        if (hh > -0.3 && hh < 1.8) { var q = clamp(hh / 1.8, 0, 1); k = 0.6 + 0.4 * q * q * (3 - 2 * q); }
      }
      this.col.push(c[0] * k, c[1] * k, c[2] * k);
    }
  };
  Builder.prototype.geometry = function () {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  };
  // construtor em pedaços de 64 m: cada pedaço vira uma malha, e o que está fora da vista não é desenhado
  var CH = 64;
  function ChunkBuilder() { this.parts = {}; }
  ChunkBuilder.prototype.addGeo = function (geo, m, color, jitter, rng) {
    m = tileM(m); var GS = TILE ? TILE.gs : SIZE;
    var e = m.elements, k = Math.floor(clamp(e[12], 0, GS - 1) / CH) + '_' + Math.floor(clamp(e[14], 0, GS - 1) / CH);
    if (!this.parts[k]) { this.parts[k] = new Builder(); this.parts[k].ao = true; }
    this.parts[k].addGeo(geo, m, color, jitter, rng);
  };
  ChunkBuilder.prototype.geometries = function () { var o = []; for (var k in this.parts) { var pt = this.parts[k]; if (!pt.g) { pt.g = pt.geometry(); pt.pos = []; pt.col = []; } o.push(pt.g); } return o; }; // depois de virar malha, solta as listas (economiza memória)
  var M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S3 = new THREE.Vector3(), T3 = new THREE.Vector3();
  function tint(col, k) { var c = parseInt(col.slice(1), 16), r = Math.min(255, Math.max(0, Math.round(((c >> 16) & 255) * k))), g = Math.min(255, Math.max(0, Math.round(((c >> 8) & 255) * k))), b = Math.min(255, Math.max(0, Math.round((c & 255) * k))); return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1); }
  function hsh(x, z) { var v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v); }
  function mat(x, y, z, ry, sx, sy, sz, rx, rz) {
    E.set(rx || 0, ry || 0, rz || 0); Q.setFromEuler(E);
    T3.set(x, y, z); S3.set(sx || 1, sy || 1, sz || 1);
    return M4.compose(T3, Q, S3);
  }
  var BOX = new THREE.BoxGeometry(1, 1, 1);

  // ---------------- mundo ----------------
  var World = null; World = P.World = {
    SIZE: SIZE, WATER: WATER, CX: CX, CZ: CZ, PAL: PAL,
    H: new Float32Array(NMAX * NMAX), road: new Uint8Array(NMAX * NMAX), boxes: [], cyls: [], houses: [], smokes: [], lootSpots: [], spawns: [], stairs: [], cables: []
  };
  var H = World.H;

  function noiseFactory(rng, G) {
    var grid = []; for (var i = 0; i < G * G; i++) grid.push(rng());
    return function (x, z) {
      var gx = clamp(x, 0, 0.9999) * (G - 1), gz = clamp(z, 0, 0.9999) * (G - 1), x0 = Math.floor(gx), z0 = Math.floor(gz);
      var fx = gx - x0, fz = gz - z0; fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
      var a = grid[x0 + z0 * G], b = grid[x0 + 1 + z0 * G], c = grid[x0 + (z0 + 1) * G], d = grid[x0 + 1 + (z0 + 1) * G];
      return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
    };
  }

  World.ground = function (x, z) {
    var gx = clamp(x, 0, SIZE - 0.001) / STEP, gz = clamp(z, 0, SIZE - 0.001) / STEP;
    var i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j;
    var h00 = H[i + j * N], h10 = H[i + 1 + j * N], h01 = H[i + (j + 1) * N], h11 = H[i + 1 + (j + 1) * N];
    if ((i + j) % 2 === 0) { // diagonal (0,0)-(1,1)
      return fx > fz ? h00 + (h10 - h00) * fx + (h11 - h10) * fz : h00 + (h11 - h01) * fx + (h01 - h00) * fz;
    } else { // diagonal (1,0)-(0,1)
      return fx + fz < 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
    }
  };

  function addCollBox(x0, y0, z0, x1, y1, z1, kind) {
    var b = { x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), kind: kind || 0 };
    b.cx = (b.x0 + b.x1) / 2; b.cy = (b.y0 + b.y1) / 2; b.cz = (b.z0 + b.z1) / 2;
    b.r = Math.hypot(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0) / 2;
    World.boxes.push(b);
    return b;
  }
  function addCollCyl(x, z, r, y0, y1) { World.cyls.push({ x: x, z: z, r: r, y0: y0, y1: y1, br: Math.hypot(r, (y1 - y0) / 2) }); }

  // regiões com nome (aparecem no mapa e no salto)
  var REGIONS = [
    { n: 'Vila Cardo', x: 64, z: 64, r: 30, flat: 3.2 },
    { n: 'Cidade Velha', x: 128, z: 128, r: 44, flat: 3.4, lz: -8 },
    { n: 'Base Ferro', x: 196, z: 62, r: 32, flat: 4.0 },
    { n: 'Fábrica Rubra', x: 196, z: 196, r: 32, flat: 3.6 },
    { n: 'Porto Azul', x: 84, z: 198, r: 22, flat: 2.2 },
    { n: 'Túneis do Vale', x: 210, z: 128, r: 18, flat: 0, lx: -4, lz: 16 },
    { n: 'Mata Funda', x: 40, z: 136, r: 26, flat: 0 },
    { n: 'Serra Norte', x: 128, z: 36, r: 26, flat: 0 }
  ];
  World.regions = REGIONS;
  World.regionAt = function (x, z) { var best = null, bd = 1e9; REGIONS.forEach(function (r) { var d = Math.hypot(x - r.x, z - r.z) - r.r; if (d < bd) { bd = d; best = r; } }); if (bd < 18) return best.n; if (World.mapId === 'grande') return x > 256 && z < 256 ? 'Aquiraz' : 'Campo aberto'; return World.cityKind ? 'Centro de Aquiraz' : 'Campo aberto'; };
  // estradas: segmentos entre as regiões
  var ROADS = [[128, 18, 128, 238], [18, 128, 238, 128], [64, 24, 64, 108], [24, 64, 108, 64], [64, 64, 128, 64], [128, 62, 200, 62], [128, 196, 200, 196], [60, 128, 60, 196], [60, 196, 128, 196], [128, 128, 210, 128]];
  World.roads = ROADS;
  function riverZ(x) { return 162 + Math.sin(x * 0.045) * 9; }
  World.riverZ = riverZ;
  function edgeE(x, z) { if (!TILE) return Math.min(x, z, SIZE - x, SIZE - z); var g = tileP(x, z); return Math.min(g[0], g[1], TILE.gs - g[0], TILE.gs - g[1]); }
  function segDist(x, z, s0) { var ax = s0[0], az = s0[1], bx = s0[2], bz = s0[3], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1); return Math.hypot(x - ax - dx * t, z - az - dz * t); }
  World.tunnels = [];
  World.bridges = [128, 60];
  World.generate = function (seed, mapId) {
    if (mapId === 'grande') return generateBig(seed);
    setSize(256); TILE = null; KEEPB = false; World.tiles = null;
    var cd = window.PDB_MAPS && window.PDB_MAPS[mapId];
    World.mapId = cd ? mapId : 'vale';
    if (cd) return generateCity(seed, cd);
    generateVale(seed);
  };
  function generateVale(seed) {
    REGIONS.length = 0; VALE_REGIONS.forEach(function (r) { REGIONS.push(r); }); ROADS.length = 0; VALE_ROADS.forEach(function (r) { ROADS.push(r); });
    World.bridges = [128, 60]; World.cityRoads = null; World.cityData = null; World.parkSpots = null; World.heliSpots = null; World.signs = []; World.cityKind = null;
    openings = [];
    var rng = mulberry(seed);
    World.boxes.length = 0; World.cyls.length = 0; World.houses.length = 0; World.smokes.length = 0; World.lootSpots.length = 0; World.tunnels.length = 0; World.stairs.length = 0; World.cables.length = 0;
    var n1 = noiseFactory(rng, 13), n2 = noiseFactory(rng, 33), n3 = noiseFactory(rng, 7);
    var lake = { x: 50, z: 214, r: 20 };
    var craters = [];
    for (var c = 0; c < 26; c++) craters.push({ x: 20 + rng() * 216, z: 20 + rng() * 216, r: 2.2 + rng() * 1.8 });
    World.lake = lake;
    for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
      var x = i * STEP, z = j * STEP;
      var h = 1.8 + n1(x / SIZE, z / SIZE) * 9 + n2(x / SIZE, z / SIZE) * 2.4 + n3(x / SIZE, z / SIZE) * 4;
      // serra ao norte e morros do leste
      h += Math.max(0, 1 - Math.hypot((x - 128) / 70, (z - 30) / 18)) * 14;
      h += Math.max(0, 1 - Math.hypot((x - 222) / 26, (z - 128) / 30)) * 9;
      // regiões planas
      for (var ri = 0; ri < REGIONS.length; ri++) {
        var R = REGIONS[ri]; if (!R.flat) continue;
        var d = Math.hypot(x - R.x, z - R.z), t = clamp((d - R.r) / 14, 0, 1); t = t * t * (3 - 2 * t);
        h = lerp(R.flat, h, t);
      }
      var e = edgeE(x, z);
      if (e < 18) h += Math.pow((18 - e) / 18, 1.6) * 20 + (rng() - 0.5) * 1.6;
      // lago do porto e rio
      var dl = Math.hypot(x - lake.x, z - lake.z);
      if (dl < lake.r + 6) { var k = clamp(1 - (dl - lake.r * 0.4) / (lake.r * 0.6 + 6), 0, 1); h = lerp(h, -0.8, k * k * (3 - 2 * k)); }
      if (x > 14 && x < 242) { var dr = Math.abs(z - riverZ(x)); if (dr < 9) { var kr = clamp(1 - (dr - 2) / 7, 0, 1); h = lerp(h, -0.6, kr * kr * (3 - 2 * kr)); } }
      craters.forEach(function (cr) { var dc = Math.hypot(x - cr.x, z - cr.z); if (dc < cr.r * 1.6) h -= Math.cos(clamp(dc / (cr.r * 1.6), 0, 1) * Math.PI / 2) * 0.9; });
      H[i + j * N] = h;
      var onRoad = false;
      if (e > 16) for (var si = 0; si < ROADS.length; si++) if (segDist(x, z, ROADS[si]) < 2.6) { onRoad = true; break; }
      World.road[i + j * N] = onRoad ? 1 : 0;
    }
    // margens baixas e iguais onde ficam as pontes
    World.bridges.forEach(function (bx) {
      for (var j3 = 0; j3 < N; j3++) for (var i3 = 0; i3 < N; i3++) {
        var px = i3 * STEP, pz = j3 * STEP, dx = Math.abs(px - bx); if (dx > 14) continue;
        var dz = Math.abs(pz - riverZ(px)); if (dz < 6 || dz > 34) continue;
        var kz = clamp(1 - (dz - 20) / 14, 0, 1), kx = clamp(1 - (dx - 6) / 8, 0, 1), k = kz * kx; k = k * k * (3 - 2 * k);
        H[i3 + j3 * N] = Math.min(H[i3 + j3 * N], lerp(H[i3 + j3 * N], 3.4, k));
      }
    });
    // aplaina estradas (sobre o rio fica a ponte)
    for (var j2 = 0; j2 < N; j2++) for (var i2 = 0; i2 < N; i2++) if (World.road[i2 + j2 * N]) {
      var s = 0, cnt = 0;
      for (var a = -2; a <= 2; a++) for (var b = -2; b <= 2; b++) { var ii = clamp(i2 + a, 0, N - 1), jj = clamp(j2 + b, 0, N - 1); s += H[ii + jj * N]; cnt++; }
      H[i2 + j2 * N] = lerp(H[i2 + j2 * N], s / cnt, 0.7);
    }
    // túneis: cava corredores no morro do leste (o teto de concreto fica na altura original)
    [[200, 118, 0], [214, 136, 1], [226, 120, 0]].forEach(function (T) {
      var len = 26, w = 5, horiz = !T[2], x0 = T[0] - (horiz ? len / 2 : w / 2), z0 = T[1] - (horiz ? w / 2 : len / 2), x1 = x0 + (horiz ? len : w), z1 = z0 + (horiz ? w : len);
      var top = 0; for (var q = 0; q < 6; q++) top = Math.max(top, World.ground(lerp(x0, x1, q / 5), lerp(z0, z1, q / 5)));
      var floor = top - 4.2;
      var R0 = 9; // rampa de entrada nas duas pontas
      var ex0 = horiz ? x0 - R0 : x0, ex1 = horiz ? x1 + R0 : x1, ez0 = horiz ? z0 : z0 - R0, ez1 = horiz ? z1 : z1 + R0;
      for (var jj2 = Math.floor(ez0 / STEP); jj2 <= Math.ceil(ez1 / STEP); jj2++) for (var ii2 = Math.floor(ex0 / STEP); ii2 <= Math.ceil(ex1 / STEP); ii2++) {
        if (ii2 < 0 || jj2 < 0 || ii2 >= N || jj2 >= N) continue;
        var px = ii2 * STEP, pz = jj2 * STEP, out = horiz ? Math.max(x0 - px, px - x1, 0) : Math.max(z0 - pz, pz - z1, 0);
        var target = out > 0 ? lerp(floor, H[ii2 + jj2 * N], clamp(out / R0, 0, 1)) : floor;
        H[ii2 + jj2 * N] = Math.min(H[ii2 + jj2 * N], target);
      }
      World.tunnels.push({ x0: x0, z0: z0, x1: x1, z1: z1, floor: floor, top: top, horiz: horiz });
    });
    World.craters = craters;
    buildStructures(rng);
    buildIndex();
  };

  // ======================================================================
  // Mapa grande do Battle Royale (v32): 512 x 512 m em 4 blocos
  //   Vale das Ruínas (0,0) · Aquiraz (256,0) · Vale Sul girado 180° (0,256) · Serra Leste girada 90° (256,256)
  // ======================================================================
  var BIG_NAMES = {
    180: { 'Vila Cardo': 'Vila Palmas', 'Cidade Velha': 'Forte Sul', 'Base Ferro': 'Base Cobre', 'Fábrica Rubra': 'Usina Cinza', 'Porto Azul': 'Porto Verde', 'Túneis do Vale': 'Minas Velhas', 'Mata Funda': 'Mata do Rio', 'Serra Norte': 'Serra Sul' },
    90: { 'Vila Cardo': 'Vila Areia', 'Cidade Velha': 'Pátio Real', 'Base Ferro': 'Base Aço', 'Fábrica Rubra': 'Fábrica Velha', 'Porto Azul': 'Cais Leste', 'Túneis do Vale': 'Túneis da Serra', 'Mata Funda': 'Mata Alta', 'Serra Norte': 'Serra Leste' }
  };
  function trRecords(list, rot, recs) {
    // copia os registros do bloco para o mapa todo (posições, caixas, giros)
    var th = rot * Math.PI / 180, out = [];
    function P2(x, z) { return tileP(x, z); }
    function box(o, kx0, kx1, kz0, kz1) { var a = P2(o[kx0], o[kz0]), b = P2(o[kx1], o[kz1]); o[kx0] = Math.min(a[0], b[0]); o[kx1] = Math.max(a[0], b[0]); o[kz0] = Math.min(a[1], b[1]); o[kz1] = Math.max(a[1], b[1]); }
    list.forEach(function (o) {
      if (Array.isArray(o)) { var p = P2(o[0], o[1]); var c = o.slice(); c[0] = p[0]; c[1] = p[1]; if (recs === 'yaw' && typeof c[2] === 'number') c[2] += th; if (recs === 'seg') { var q = P2(o[2], o[3]); c[2] = q[0]; c[3] = q[1]; } if (recs === 'xyz') { var p3 = P2(o[0], o[2]); c[0] = p3[0]; c[1] = o[1]; c[2] = p3[1]; } out.push(c); return; }
      if (o.x0 !== undefined && o.x1 !== undefined) box(o, 'x0', 'x1', 'z0', 'z1');
      else if (o.x0 !== undefined && o.w !== undefined) { var A = P2(o.x0, o.z0), B2 = P2(o.x0 + o.w, o.z0 + o.d); var nx0 = Math.min(A[0], B2[0]), nz0 = Math.min(A[1], B2[1]); var nw = Math.abs(B2[0] - A[0]), nd = Math.abs(B2[1] - A[1]); o.x0 = nx0; o.z0 = nz0; o.w = nw; o.d = nd; }
      if (o.x !== undefined && o.z !== undefined) { var p2 = P2(o.x, o.z); o.x = p2[0]; o.z = p2[1]; }
      if (o.cx !== undefined && o.cz !== undefined) { var pc = P2(o.cx, o.cz); o.cx = pc[0]; o.cz = pc[1]; }
      if (o.lx !== undefined && o.lz !== undefined && recs !== 'region') { var pl = P2(o.lx, o.lz); o.lx = pl[0]; o.lz = pl[1]; }
      if (typeof o.yaw === 'number') o.yaw += th; if (typeof o.ry === 'number') o.ry += th;
      if (o.horiz !== undefined && (rot === 90 || rot === 270)) o.horiz = !o.horiz;
      out.push(o);
    });
    return out;
  }
  World.tiles = null;
  World.tilePoint = function (t, x, z) { var o = TILE; TILE = { ox: t.ox, oz: t.oz, rot: t.rot }; var p = tileP(x, z); TILE = o; return p; };
  function generateBig(seed) {
    var GS = 512, GN2 = GS / STEP + 1;
    var gH = new Float32Array(GN2 * GN2), gRoad = new Uint8Array(GN2 * GN2), gKind = new Uint8Array(GN2 * GN2); gKind.fill(255);
    var acc = { boxes: [], cyls: [], houses: [], smokes: [], lootSpots: [], tunnels: [], stairs: [], cables: [], signs: [], spawns: [], parkSpots: [], heliSpots: [], regions: [], roads: [], craters: [], cityRoads: [] };
    props = new ChunkBuilder(); trees = new ChunkBuilder(); detail = new ChunkBuilder(); flatB = new NoAoChunks(); KEEPB = true;
    var cd = window.PDB_MAPS && window.PDB_MAPS.aquiraz;
    var tiles = [{ g: 'vale', sd: seed, ox: 0, oz: 0, rot: 0 }, { g: cd ? 'city' : 'vale', sd: seed + 7, ox: 256, oz: 0, rot: 0 }, { g: 'vale', sd: seed + 101, ox: 0, oz: 256, rot: 180 }, { g: 'vale', sd: seed + 202, ox: 256, oz: 256, rot: 90 }];
    tiles.forEach(function (t) {
      setSize(256); gridB = []; gridC = [];
      var M = new THREE.Matrix4().makeTranslation(t.ox + 128, 0, t.oz + 128).multiply(new THREE.Matrix4().makeRotationY(-t.rot * Math.PI / 180)).multiply(new THREE.Matrix4().makeTranslation(-128, 0, -128));
      TILE = { ox: t.ox, oz: t.oz, rot: t.rot, gs: GS, M: M };
      // confere o giro da matriz com o giro dos pontos (os dois têm que bater)
      var tv = new THREE.Vector3(10, 0, 30).applyMatrix4(M), tp = tileP(10, 30); if (Math.abs(tv.x - tp[0]) > 0.01 || Math.abs(tv.z - tp[1]) > 0.01) { TILE.M = new THREE.Matrix4().makeTranslation(t.ox + 128, 0, t.oz + 128).multiply(new THREE.Matrix4().makeRotationY(t.rot * Math.PI / 180)).multiply(new THREE.Matrix4().makeTranslation(-128, 0, -128)); }
      if (t.g === 'city') { World.cityKind = null; generateCity(t.sd, cd); } else { World.cityKind = null; generateVale(t.sd); }
      // terreno do bloco para o mapa todo
      for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) { var p = tileP(i * STEP, j * STEP), gi = Math.round(p[0] / STEP), gj = Math.round(p[1] / STEP); if (gi < 0 || gj < 0 || gi >= GN2 || gj >= GN2) continue; var k = gi + gj * GN2; gH[k] = H[i + j * N]; gRoad[k] = World.road[i + j * N]; if (World.cityKind) gKind[k] = World.cityKind[i + j * N]; }
      ['boxes', 'cyls', 'houses', 'tunnels', 'stairs', 'cables', 'signs', 'craters'].forEach(function (key) { if (World[key]) acc[key] = acc[key].concat(trRecords(World[key], t.rot)); });
      acc.smokes = acc.smokes.concat(trRecords(World.smokes || [], t.rot, 'xyz'));
      acc.lootSpots = acc.lootSpots.concat(trRecords(World.lootSpots || [], t.rot));
      acc.spawns = acc.spawns.concat(trRecords(World.spawns || [], t.rot));
      acc.parkSpots = acc.parkSpots.concat(trRecords(World.parkSpots || [], t.rot, 'yaw'));
      acc.heliSpots = acc.heliSpots.concat(trRecords(World.heliSpots || [], t.rot));
      acc.roads = acc.roads.concat(trRecords(ROADS.map(function (r) { return r.slice(); }), t.rot, 'seg'));
      var nm = BIG_NAMES[t.rot] || {};
      acc.regions = acc.regions.concat(trRecords(REGIONS.map(function (r) { var c = {}; for (var q in r) c[q] = r[q]; c.n = nm[r.n] || r.n; return c; }), t.rot, 'region'));
      if (t.g === 'city' && cd) acc.cityRoads = cd.roads.map(function (r) { var c = {}; for (var q in r) c[q] = r[q]; c.p = r.p.map(function (v, ii) { return ii % 2 ? v + t.oz : v + t.ox; }); return c; });
    });
    TILE = null; KEEPB = false; setSize(GS);
    for (var q = 0; q < GN2 * GN2; q++) { H[q] = gH[q]; World.road[q] = gRoad[q]; }
    // emendas entre os blocos: suaviza o chão numa faixa de 16 m
    [[256, 'x'], [256, 'z']].forEach(function (sm) {
      var c = sm[0] / STEP, band = 8;
      for (var a = 0; a < GN2; a++) {
        var h0 = sm[1] === 'x' ? H[(c - band) + a * GN2] : H[a + (c - band) * GN2], h1 = sm[1] === 'x' ? H[(c + band) + a * GN2] : H[a + (c + band) * GN2];
        for (var b = -band + 1; b < band; b++) { var t2 = (b + band) / (2 * band), k2 = sm[1] === 'x' ? (c + b) + a * GN2 : a + (c + b) * GN2, w = 1 - Math.abs(b) / band; H[k2] = lerp(H[k2], lerp(h0, h1, t2), w * w * (3 - 2 * w) * 0.85 + 0.15); }
      }
    });
    // estradas ligando os blocos (atravessam as emendas)
    var LINKS = [[128, 232, 128, 280], [232, 128, 266, 134], [232, 384, 280, 384], [384, 232, 384, 280]];
    LINKS.forEach(function (L0) {
      var len = Math.hypot(L0[2] - L0[0], L0[3] - L0[1]), n = Math.ceil(len / STEP);
      var ha = World.ground(L0[0], L0[1]), hb = World.ground(L0[2], L0[3]);
      for (var jj = 0; jj < GN2; jj++) for (var ii = 0; ii < GN2; ii++) {
        var px = ii * STEP, pz = jj * STEP, d = segDist(px, pz, L0); if (d > 6) continue;
        var tt = clamp(((px - L0[0]) * (L0[2] - L0[0]) + (pz - L0[1]) * (L0[3] - L0[1])) / (len * len), 0, 1), k = ii + jj * GN2, w = clamp(1 - (d - 2.6) / 3.4, 0, 1);
        H[k] = lerp(H[k], Math.max(WATER + 0.6, lerp(ha, hb, tt)), w); if (d < 2.6) World.road[k] = 1;
      }
      acc.roads.push(L0.slice());
    });
    function put(key) { World[key].length = 0; acc[key].forEach(function (o) { World[key].push(o); }); }
    ['boxes', 'cyls', 'houses', 'smokes', 'lootSpots', 'stairs', 'cables'].forEach(put);
    World.tunnels = acc.tunnels; World.signs = acc.signs; World.craters = acc.craters; World.spawns = acc.spawns;
    World.parkSpots = acc.parkSpots.length ? acc.parkSpots : null; World.heliSpots = acc.heliSpots.length ? acc.heliSpots : null;
    REGIONS.length = 0; acc.regions.forEach(function (r) { REGIONS.push(r); }); ROADS.length = 0; acc.roads.forEach(function (r) { ROADS.push(r); });
    World.cityKind = gKind; World.cityData = null; World.cityRoads = acc.cityRoads.length ? acc.cityRoads : null;
    World.lake = { x: -999, z: -999, r: 0 }; World.bridges = [];
    World.tiles = tiles.map(function (t) { return { g: t.g, ox: t.ox, oz: t.oz, rot: t.rot }; });
    World.mapId = 'grande';
    buildIndex();
  }
  // ---------------- malha do terreno ----------------
  World.terrainGeometry = function (seed) {
    var rng = mulberry(seed + 5), bld = new Builder();
    function vtx(i, j) { return [i * STEP, H[i + j * N], j * STEP]; }
    for (var j = 0; j < N - 1; j++) for (var i = 0; i < N - 1; i++) {
      var a = vtx(i, j), b = vtx(i + 1, j), c = vtx(i, j + 1), d = vtx(i + 1, j + 1);
      var tris = (i + j) % 2 === 0 ? [[a, c, d], [a, d, b]] : [[a, c, b], [b, c, d]];
      var road = World.road[i + j * N] || World.road[i + 1 + j * N];
      tris.forEach(function (T) {
        var ux = T[1][0] - T[0][0], uy = T[1][1] - T[0][1], uz = T[1][2] - T[0][2];
        var vx = T[2][0] - T[0][0], vy = T[2][1] - T[0][1], vz = T[2][2] - T[0][2];
        var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz);
        ny = Math.abs(ny / nl);
        var my = (T[0][1] + T[1][1] + T[2][1]) / 3, mx = (T[0][0] + T[1][0] + T[2][0]) / 3, mz = (T[0][2] + T[1][2] + T[2][2]) / 3;
        var col;
        if (World.cityKind && World.cityKind[clamp(Math.round(mx / STEP), 0, N - 1) + clamp(Math.round(mz / STEP), 0, N - 1) * N] !== 255) {
          var ck = World.cityKind[clamp(Math.round(mx / STEP), 0, N - 1) + clamp(Math.round(mz / STEP), 0, N - 1) * N];
          if (ck === 255) ck = -1;
          col = my < WATER + 0.5 ? PAL.sand : ck === 2 ? PAL.grass[Math.floor(rng() * 3)] : ck === 1 || ck === 3 ? '#6a665c' : ck === 4 ? '#a9a291' : my > 4 ? (rng() < 0.6 ? '#d9cba0' : '#cfc195') : (rng() < 0.5 ? '#ada276' : rng() < 0.6 ? '#a39b72' : '#949766');
          var rcC = hexRgb(col), vC = (ck === 2 ? 0.95 : 0.78) + rng() * 0.06; // chão da cidade um pouco mais escuro (o sol forte estourava) bld.tri(T[0], T[1], T[2], [rcC[0] * vC, rcC[1] * vC, rcC[2] * vC]); return;
        }
        var inCrater = World.craters.some(function (cr) { return Math.hypot(mx - cr.x, mz - cr.z) < cr.r * 1.1; });
        if (my < WATER + 0.5) col = PAL.sand;
        else if (ny < 0.72) col = PAL.rock[Math.floor(rng() * 3)];
        else if (inCrater) col = PAL.crater;
        else if (road) col = rng() < 0.5 ? PAL.road : PAL.roadDark;
        else if (my > 13) col = rng() < 0.5 ? PAL.rock[2] : PAL.grassHi[1];
        else if (my > 8) col = PAL.grassHi[Math.floor(rng() * 2)];
        else col = PAL.grass[Math.floor(rng() * PAL.grass.length)];
        var rc = hexRgb(col), v = 0.95 + rng() * 0.07, occ = 0;
        var nbx = boxesAt(mx, mz); for (var ob = 0; ob < nbx.length; ob++) { var B = nbx[ob]; if (B.y0 > my + 0.6 || B.y1 < my + 0.3) continue; var ddx = Math.max(B.x0 - mx, 0, mx - B.x1), ddz = Math.max(B.z0 - mz, 0, mz - B.z1), dd = Math.hypot(ddx, ddz); if (dd < 1.6) occ = Math.max(occ, 1 - dd / 1.6); }
        var ncy = cylsAt(mx, mz); for (var oc = 0; oc < ncy.length; oc++) { var C = ncy[oc]; if (C.y0 > my + 0.6) continue; var dc = Math.hypot(C.x - mx, C.z - mz) - C.r; if (dc < 1.3) occ = Math.max(occ, (1 - dc / 1.3) * 0.75); }
        v *= 1 - occ * 0.32;
        bld.tri(T[0], T[1], T[2], [rc[0] * v, rc[1] * v, rc[2] * v]);
      });
    }
    return bld.geometry();
  };
  World.waterGeometry = function () {
    var g = new THREE.PlaneGeometry(SIZE, SIZE, 1, 1);
    g.rotateX(-Math.PI / 2); g.translate(SIZE / 2, WATER, SIZE / 2);
    return g;
  };

  // ---------------- estruturas ----------------
  var props = null, trees = null;
  function box(x, y, z, w, h, d, col, ry, collide, kind) {
    props.addGeo(BOX, mat(x, y + h / 2, z, ry || 0, w, h, d), col);
    if (collide) {
      if (ry && Math.abs(Math.sin(ry)) > 0.5) { var t = w; w = d; d = t; }
      addCollBox(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, kind);
    }
  }
  function buildStructures(rng) {
    if (!KEEPB) { props = new ChunkBuilder(); trees = new ChunkBuilder(); }
    var G = World.ground;
    function plaster() { return PAL.plaster[Math.floor(rng() * PAL.plaster.length)]; }
    // lugares novos onde o enfeite antigo da vila não deve cair
    function inNew(x, z) {
      for (var i = 1; i < REGIONS.length; i++) { var R = REGIONS[i]; if (R.flat && Math.hypot(x - R.x, z - R.z) < R.r + 6) return true; }
      for (var k = 0; k < World.roads.length; k++) if (segDist(x, z, World.roads[k]) < 4.5) return true;
      if (Math.abs(z - riverZ(x)) < 10) return true;
      return false;
    }

    // ---- casas em ruínas ----
    var lots = [[46, 46, 0], [82, 46, 0], [46, 82, 0], [82, 82, 0], [64, 40, 1], [40, 64, 1], [88, 64, 1], [64, 88, 1], [52, 30, 0], [78, 98, 0]];
    lots.forEach(function (L, li) {
      var w = 7 + Math.floor(rng() * 3), d = 6 + Math.floor(rng() * 3), hh = 3.2;
      var x0 = L[0] - w / 2, z0 = L[1] - d / 2, fy = G(L[0], L[1]);
      // assenta o chão
      // variedade: casas inteiras, casas danificadas (buraco no telhado, rachaduras) e ruínas
      var col = plaster(), kind = [0, 2, 1, 0, 2, 1, 1, 0, 2, 1][li % 10], ruin = kind === 2, dmg = kind === 1;
      box(L[0], fy - 0.4, L[1], w + 0.6, 0.55, d + 0.6, PAL.base, 0, true, 1);
      fy += 0.15;
      box(L[0], fy - 0.05, L[1], w - 0.2, 0.06, d - 0.2, PAL.wood, 0, false);
      var th = 0.3;
      // lados: frente (z0), fundo (z0+d), esquerda (x0), direita (x0+w)
      var doorSide = Math.abs(L[0] - VX) > Math.abs(L[1] - VZ) ? (L[0] < VX ? 3 : 2) : (L[1] < VZ ? 1 : 0);
      for (var side = 0; side < 4; side++) {
        var horiz = side < 2, len = horiz ? w : d;
        var openings = [];
        if (side === doorSide) openings.push([len / 2 - 0.7, len / 2 + 0.7, 0, 2.3]);
        else if (side === (doorSide ^ 1)) openings.push([len / 2 - 0.6, len / 2 + 0.6, 0, 2.2]);
        for (var wx = 1.3; wx < len - 1.3; wx += 2.6) if (!openings.some(function (o) { return wx + 0.5 > o[0] - 0.4 && wx - 0.5 < o[1] + 0.4; })) openings.push([wx - 0.5, wx + 0.5, 1.1, 2.1]);
        // janelas com peitoril, batente e venezianas; porta com batente e folha aberta (sempre visível, no Baixo também)
        if (!ruin) openings.forEach(function (op, oi) {
          var mid2 = (op[0] + op[1]) / 2, gw = op[1] - op[0], out = side === 0 || side === 2 ? -1 : 1;
          var cx = horiz ? x0 + mid2 : (side === 2 ? x0 : x0 + w), cz = horiz ? (side === 0 ? z0 : z0 + d) : z0 + mid2;
          var ax = horiz ? 1 : 0, az = horiz ? 0 : 1, nx2 = horiz ? 0 : out, nz2 = horiz ? out : 0, frm = '#efe6d2', trim2 = tint(col, 0.7);
          var shc2 = ['#3f6b4a', '#2f5a7a', '#7a4a2c', '#8a3a2e', '#5c6a3a'][li % 5];
          function bb(x, y, z, a, b, c, cl) { box(x, y, z, horiz ? a : c, b, horiz ? c : a, cl, 0, false); }
          if (op[2] > 0.5) {
            bb(cx, fy + op[2] - 0.1, cz, gw + 0.3, 0.1, th + 0.22, frm);
            bb(cx, fy + op[3], cz, gw + 0.2, 0.15, th + 0.1, trim2);
            [-1, 1].forEach(function (sg) {
              bb(cx + ax * sg * (gw / 2 - 0.04), fy + op[2], cz + az * sg * (gw / 2 - 0.04), 0.08, op[3] - op[2], th + 0.06, frm);
              if (!(dmg && sg > 0 && oi % 2)) bb(cx + ax * sg * (gw / 2 + 0.27) + nx2 * (th / 2 + 0.03), fy + op[2] + 0.02, cz + az * sg * (gw / 2 + 0.27) + nz2 * (th / 2 + 0.03), 0.5, op[3] - op[2] - 0.04, 0.05, shc2);
            });
            bb(cx, fy + (op[2] + op[3]) / 2, cz, gw - 0.1, 0.05, 0.05, frm);
          } else {
            bb(cx, fy + op[3] - 0.02, cz, gw + 0.3, 0.18, th + 0.14, trim2);
            [-1, 1].forEach(function (sg) { bb(cx + ax * sg * (gw / 2 + 0.03), fy, cz + az * sg * (gw / 2 + 0.03), 0.12, op[3], th + 0.1, trim2); });
            bb(cx + nx2 * 0.25, fy - 0.05, cz + nz2 * 0.25, gw + 0.2, 0.08, 0.5, PAL.base);
            if (side === doorSide) { var lx = cx - ax * (gw / 2 - 0.05) - nx2 * 0.68, lz = cz - az * (gw / 2 - 0.05) - nz2 * 0.68; box(lx, fy + 0.03, lz, horiz ? 0.07 : 1.3, op[3] - 0.08, horiz ? 1.3 : 0.07, shc2, 0, false); }
          }
        });
        // corta a parede em pedaços de 0.5m em torno das aberturas
        var stepL = 0.5;
        for (var s = 0; s < len - 0.001; s += stepL) {
          var s1 = Math.min(len, s + stepL), mid = (s + s1) / 2;
          var top = hh;
          if (ruin) top = hh - Math.max(0, Math.sin(mid * 1.7 + li) * 1.4 + (rng() - 0.5) * 0.8);
          if (ruin && side === (li % 4) && mid < len * 0.45) top = Math.min(top, 0.6 + rng() * 0.8);
          var o = null; openings.forEach(function (op) { if (mid > op[0] && mid < op[1]) o = op; });
          var segs = o ? [[0, o[2]], [o[3], top]] : [[0, top]];
          segs.forEach(function (sg) {
            if (sg[1] - sg[0] < 0.08) return;
            var px, pz, sw, sd;
            if (horiz) { px = x0 + mid; pz = side === 0 ? z0 : z0 + d; sw = s1 - s; sd = th; }
            else { pz = z0 + mid; px = side === 2 ? x0 : x0 + w; sw = th; sd = s1 - s; }
            var c = sg[0] < 0.4 ? PAL.base : col;
            if (sg[0] < 0.4 && sg[1] > 0.7) { box(px, fy, pz, sw + 0.02, 0.4, sd + 0.04, PAL.base, 0, false); box(px, fy + 0.4, pz, sw, sg[1] - 0.4, sd, col, 0, false); }
            else box(px, fy + sg[0], pz, sw, sg[1] - sg[0], sd, c, 0, false);
            addCollBox(px - sw / 2, fy + sg[0], pz - sd / 2, px + sw / 2, fy + sg[1], pz + sd / 2, 2);
          });
        }
      }
      // telhado de duas águas (casas inteiras) ou vigas quebradas
      if (!ruin) {
        var rh = 1.6, rcol = PAL.roof[li % 2];
        var slope = Math.atan2(rh, d / 2), rl = Math.hypot(rh, d / 2) + 0.3;
        props.addGeo(BOX, mat(L[0], fy + hh + rh / 2, z0 + d / 4, 0, w + 0.6, 0.18, rl, slope), rcol);
        if (!dmg) props.addGeo(BOX, mat(L[0], fy + hh + rh / 2, z0 + d * 3 / 4, 0, w + 0.6, 0.18, rl, -slope), rcol);
        else {
          // metade do telhado caiu: sobra um pedaço, as vigas aparecem e as telhas estão no chão
          var keep = (w + 0.6) * 0.45;
          props.addGeo(BOX, mat(x0 - 0.3 + keep / 2, fy + hh + rh / 2, z0 + d * 3 / 4, 0, keep, 0.18, rl, -slope), rcol);
          for (var vb = 0; vb < 3; vb++) props.addGeo(BOX, mat(x0 - 0.3 + keep + 0.6 + vb * ((w - keep) / 3), fy + hh + rh / 2, z0 + d * 3 / 4, 0, 0.16, 0.16, rl, -slope), PAL.woodDark);
          props.addGeo(BOX, mat(x0 + w * 0.68, fy + 0.5, z0 + d * 0.66, 0.4, w * 0.4, 0.16, rl * 0.8, 0.55), rcol);
          for (var tb = 0; tb < 4; tb++) props.addGeo(BOX, mat(x0 + w * (0.5 + tb * 0.1), fy + 0.08, z0 + d * (0.4 + (tb % 2) * 0.25), tb, 0.5, 0.08, 0.35), rcol);
          // rachaduras escuras nas paredes
          props.addGeo(BOX, mat(x0 + w * 0.3, fy + hh * 0.62, z0 - 0.17, 0, 0.06, 1.3, 0.02, 0, 0.5), PAL.woodDark);
          props.addGeo(BOX, mat(x0 + w + 0.17, fy + hh * 0.55, z0 + d * 0.4, 0, 0.02, 1.1, 0.06, -0.4), PAL.woodDark);
          World.smokes.push([L[0] + w * 0.2, fy + hh + 1, L[1] + d * 0.2]);
        }
        // empenas
        var tri = new THREE.BufferGeometry();
        tri.setAttribute('position', new THREE.Float32BufferAttribute([-d / 2, 0, 0, d / 2, 0, 0, 0, rh, 0, -d / 2, 0, -0.01, 0, rh, -0.01, d / 2, 0, -0.01], 3));
        props.addGeo(tri, mat(x0, fy + hh, L[1], Math.PI / 2), col);
        props.addGeo(tri, mat(x0 + w, fy + hh, L[1], Math.PI / 2), col);
        addCollBox(x0, fy + hh, z0, x0 + w, fy + hh + 0.2, z0 + d, 3);
        /* telhado firme: faixas em degrau seguindo as duas águas (quem cai de paraquedas pousa em cima do telhado, não dentro) */
        for (var rk = 0; rk < 6; rk++) {
          var rtop = fy + hh + rh * (rk + 0.5) / 6 + 0.1, za = z0 - 0.15 + (d / 2 + 0.15) * rk / 6, zb = z0 - 0.15 + (d / 2 + 0.15) * (rk + 1) / 6;
          addCollBox(x0 - 0.3, rtop - 0.35, za, x0 + w + 0.3, rtop, zb, 3);
          var zc = z0 + d + 0.15 - (d / 2 + 0.15) * (rk + 1) / 6, zd = z0 + d + 0.15 - (d / 2 + 0.15) * rk / 6;
          addCollBox(x0 - 0.3, rtop - 0.35, zc, dmg ? x0 - 0.3 + (w + 0.6) * 0.45 : x0 + w + 0.3, rtop, zd, 3);
        }
      } else {
        for (var bm = 0; bm < 3; bm++) props.addGeo(BOX, mat(x0 + 1 + bm * (w - 2) / 2, fy + hh - 0.3 - rng() * 0.8, L[1], rng() * 0.4 - 0.2, 0.22, 0.22, d + 0.2, (rng() - 0.5) * 0.5), PAL.woodDark);
        // entulho
        for (var rb = 0; rb < 7; rb++) {
          var rx = x0 + 0.8 + rng() * (w - 1.6), rz = z0 + 0.8 + rng() * (d - 1.6), rs = 0.3 + rng() * 0.5;
          props.addGeo(new THREE.DodecahedronGeometry(rs, 0), mat(rx, fy + rs * 0.4, rz, rng() * 6), rng() < 0.5 ? col : PAL.concreteDark);
        }
        World.smokes.push([L[0], fy + 2, L[1]]);
      }
      World.houses.push({ x0: x0, z0: z0, w: w, d: d, fy: fy });
      for (var q = 0; q < 2; q++) World.lootSpots.push([x0 + 1.2 + rng() * (w - 2.4), z0 + 1.2 + rng() * (d - 2.4)]);
    });

    // ---- torre da igreja em ruínas (marco no centro) ----
    (function () {
      var x = VX + 6, z = VZ - 6, fy = G(x, z) - 0.2, s = 4.2;
      box(x, fy, z, s + 0.6, 0.6, s + 0.6, PAL.concreteDark, 0, true, 1);
      var levels = [[0.6, 3.2], [3.2, 6.4], [6.4, 9.6], [9.6, 11.2]];
      levels.forEach(function (lv, k) {
        var hgt = lv[1] - lv[0];
        for (var sd = 0; sd < 4; sd++) {
          var horiz = sd < 2, off = (sd % 2 ? 1 : -1) * (s / 2 - 0.2);
          for (var p = 0; p < 3; p++) {
            if (k === 0 && sd === 0 && p === 1) continue; // porta
            if (k >= 1 && p === 1 && (sd + k) % 2 === 0) continue; // janelas
            if (k === 3 && rng() < 0.4) continue;
            var pl = (p - 1) * s / 3, pw = s / 3;
            var px = horiz ? x + pl : x + off, pz = horiz ? z + off : z + pl;
            box(px, fy + lv[0], pz, horiz ? pw : 0.4, hgt, horiz ? 0.4 : pw, k % 2 ? PAL.plaster[3] : PAL.plaster[1], 0, true, 2);
          }
        }
      });
      props.addGeo(new THREE.ConeGeometry(s * 0.6, 2.4, 4), mat(x + 0.6, fy + 12.2, z, Math.PI / 4, 1, 1, 1, 0.35, 0.1), PAL.roof[1]);
      World.lootSpots.push([x + 0.8, z + 0.8]);
    })();

    // ---- casamatas de concreto ----
    [[64, 24], [104, 64], [64, 104], [24, 64]].forEach(function (L, k) {
      var x = L[0], z = L[1], fy = Math.min(G(x - 3, z - 3), G(x + 3, z + 3), G(x, z)) - 0.3;
      var w = 6, d = 5, hgt = 2.4;
      box(x - w / 2 + 0.25, fy, z, 0.5, hgt, d, PAL.concrete, 0, true, 2);
      box(x + w / 2 - 0.25, fy, z, 0.5, hgt, d, PAL.concrete, 0, true, 2);
      box(x, fy, z - d / 2 + 0.25, w, 1.2, 0.5, PAL.concrete, 0, true, 2); // fenda de tiro acima
      box(x, fy + 1.9, z - d / 2 + 0.25, w, 0.5, 0.5, PAL.concrete, 0, true, 2);
      box(x - 1.8, fy, z + d / 2 - 0.25, 2.4, hgt, 0.5, PAL.concrete, 0, true, 2);
      box(x + 1.8, fy, z + d / 2 - 0.25, 2.4, hgt, 0.5, PAL.concrete, 0, true, 2);
      box(x, fy + hgt, z, w + 0.6, 0.5, d + 0.6, PAL.concreteDark, 0, true, 3);
      World.lootSpots.push([x, z]);
      // sacos de areia em volta
      for (var a = 0; a < 3; a++) {
        var an = k * 1.57 + (a - 1) * 0.6, rr = 7;
        sandbagWall(x + Math.sin(an) * rr, z - Math.cos(an) * rr, an, 3);
      }
    });

    function sandbagWall(x, z, ang, len) {
      var fy = G(x, z) - 0.05;
      var hexg = new THREE.CylinderGeometry(0.26, 0.26, 0.72, 6); hexg.rotateZ(Math.PI / 2);
      var ca = Math.cos(ang), sa = Math.sin(ang);
      var n = Math.round(len / 0.7);
      for (var row = 0; row < 2; row++) for (var i = 0; i < n - row; i++) {
        var o = (i - (n - 1 - row) / 2) * 0.7;
        var px = x + ca * o, pz = z + sa * o;
        props.addGeo(hexg, mat(px, G(px, pz) + 0.14 + row * 0.3, pz, -ang + (rng() - 0.5) * 0.1, 1, 0.62, 1.3), row ? PAL.sand1 : PAL.sand2);
      }
      // colisão aproximada em blocos
      for (var s = 0; s < n; s += 2) {
        var oo = (s - (n - 1) / 2) * 0.7, cx2 = x + ca * oo, cz2 = z + sa * oo, gy = G(cx2, cz2);
        addCollBox(cx2 - 0.55, gy - 0.2, cz2 - 0.55, cx2 + 0.55, gy + 0.62, cz2 + 0.55, 4);
      }
    }
    for (var sb = 0; sb < 16; sb++) {
      var sx = 22 + rng() * 84, sz = 22 + rng() * 84;
      if (inNew(sx, sz) || Math.hypot(sx - VX, sz - VZ) < 24 || Math.hypot(sx - World.lake.x, sz - World.lake.z) < World.lake.r + 4) continue;
      sandbagWall(sx, sz, rng() * Math.PI, 3 + rng() * 3);
    }

    // ---- tanques destruídos ----
    for (var tk = 0; tk < 4; tk++) {
      var tx = 26 + rng() * 76, tz = 26 + rng() * 76;
      if (inNew(tx, tz) || Math.hypot(tx - VX, tz - VZ) < 20 || Math.hypot(tx - World.lake.x, tz - World.lake.z) < World.lake.r + 5) { tk--; if (rng() < 0.02) break; continue; }
      var ty = World.ground(tx, tz) - 0.1, ta = Math.round(rng()) * Math.PI / 2;
      var burnt = tk % 2 === 0;
      box(tx, ty + 0.5, tz, 3.4, 0.9, 2.2, burnt ? PAL.burnt : PAL.tank, ta, true, 5);
      box(tx, ty, tz, 3.8, 0.6, 2.6, PAL.tankDark, ta, false);
      var tur = new THREE.CylinderGeometry(0.85, 1.0, 0.6, 8);
      props.addGeo(tur, mat(tx, ty + 1.7, tz, ta + 0.4), burnt ? PAL.burnt : PAL.tank);
      var barrel = new THREE.CylinderGeometry(0.09, 0.11, 2.6, 6); barrel.rotateZ(Math.PI / 2); barrel.translate(1.6, 0, 0);
      props.addGeo(barrel, mat(tx, ty + 1.75, tz, ta + 0.4, 1, 1, 1, 0, burnt ? -0.25 : 0.05), PAL.tankDark);
      for (var wh = -1; wh <= 1; wh++) {
        var wg = new THREE.CylinderGeometry(0.32, 0.32, 0.2, 8); wg.rotateX(Math.PI / 2);
        var ox = Math.cos(ta) * wh * 1.1, oz = -Math.sin(ta) * wh * 1.1;
        props.addGeo(wg, mat(tx + ox + Math.sin(ta) * 1.32, ty + 0.35, tz + oz + Math.cos(ta) * 1.32, ta), '#2a2b24');
        props.addGeo(wg, mat(tx + ox - Math.sin(ta) * 1.32, ty + 0.35, tz + oz - Math.cos(ta) * 1.32, ta), '#2a2b24');
      }
      addCollBox(tx - 1, ty + 1.4, tz - 1, tx + 1, ty + 2.0, tz + 1, 5);
      if (burnt) World.smokes.push([tx, ty + 2, tz]);
    }

    // ---- ouriços tcheco (barreiras) e caixotes ----
    for (var hg = 0; hg < 14; hg++) {
      var hx = 20 + rng() * 88, hz = 20 + rng() * 88;
      if (inNew(hx, hz) || Math.hypot(hx - VX, hz - VZ) < 22) continue;
      var hy = World.ground(hx, hz);
      for (var bb = 0; bb < 3; bb++) props.addGeo(BOX, mat(hx, hy + 0.55, hz, bb * 1.05, 0.16, 1.6, 0.16, 0.8, bb * 0.6), PAL.steel);
      addCollCyl(hx, hz, 0.55, hy, hy + 1.1);
    }
    for (var cr = 0; cr < 22; cr++) {
      var cx3 = 16 + rng() * 96, cz3 = 16 + rng() * 96;
      if (Math.hypot(cx3 - World.lake.x, cz3 - World.lake.z) < World.lake.r + 3) continue;
      if (Math.abs(cx3 - VX) < 4 || Math.abs(cz3 - VZ) < 4) continue;
      var cy3 = World.ground(cx3, cz3) - 0.05, cs = rng() < 0.5 ? 1 : 0.8, ca2 = rng() * 0.3;
      crate(cx3, cy3, cz3, cs, ca2);
      if (rng() < 0.5) crate(cx3 + 1.05, World.ground(cx3 + 1.05, cz3) - 0.05, cz3, 0.8, ca2);
      if (rng() < 0.35) crate(cx3, cy3 + cs, cz3, 0.7, ca2 + 0.4);
      World.lootSpots.push([cx3 + 1.6, cz3 + 1.2]);
    }
    function crate(x, y, z, s, a) {
      box(x, y, z, s, s, s, PAL.crate, a, true, 6);
      props.addGeo(BOX, mat(x, y + s * 0.5, z, a, s + 0.02, s * 0.12, s + 0.02), PAL.crateBand);
      props.addGeo(BOX, mat(x, y + s * 0.5, z, a, s * 0.12, s + 0.02, s + 0.02), PAL.crateBand);
    }

    // ---- cercas na estrada ----
    for (var f = 0; f < 6; f++) {
      var along = f < 3, base = 20 + f % 3 * 30, side = (f % 2 ? 1 : -1) * 4.5;
      for (var pp = 0; pp < 6; pp++) {
        var fx = along ? VX + side : base + pp * 1.8, fz = along ? base + pp * 1.8 : VZ + side;
        if (Math.hypot(fx - VX, fz - VZ) < 26) continue;
        var fy2 = World.ground(fx, fz);
        props.addGeo(BOX, mat(fx, fy2 + 0.55, fz, 0, 0.14, 1.1, 0.14), PAL.woodDark);
        if (pp < 5 && rng() < 0.8) props.addGeo(BOX, mat(fx + (along ? 0 : 0.9), fy2 + 0.75, fz + (along ? 0.9 : 0), along ? Math.PI / 2 : 0, 1.8, 0.1, 0.08, 0, (rng() - 0.5) * 0.3), PAL.wood);
      }
    }

    // ---- pedras ----
    for (var rk = 0; rk < 50; rk++) {
      var rx2 = 6 + rng() * 116, rz2 = 6 + rng() * 116;
      if (inNew(rx2, rz2) || Math.hypot(rx2 - VX, rz2 - VZ) < 26) continue;
      var rs2 = 0.5 + rng() * 1.3, ry2 = World.ground(rx2, rz2);
      var rg = new THREE.DodecahedronGeometry(rs2, 0);
      props.addGeo(rg, mat(rx2, ry2 + rs2 * 0.25, rz2, rng() * 6, 1, 0.65 + rng() * 0.3, 1), PAL.rock[Math.floor(rng() * 3)], rs2 * 0.35, rng);
      addCollCyl(rx2, rz2, rs2 * 0.85, ry2 - 1, ry2 + rs2 * 0.8);
    }

    // ---- árvores (pinheiros e copas redondas) ----
    var placed = 0, guard = 0;
    while (placed < 0 && guard++ < 4000) { // árvores agora vêm de buildNewWorld
      var x = 4 + rng() * 120, z = 4 + rng() * 120;
      var dc = Math.hypot(x - VX, z - VZ);
      if (dc < 25) continue;
      if (Math.abs(x - VX) < 5 || Math.abs(z - VZ) < 5) continue;
      if (Math.hypot(x - World.lake.x, z - World.lake.z) < World.lake.r + 2) continue;
      var y = World.ground(x, z);
      if (y < WATER + 0.6) continue;
      // agrupa em bosques
      if (n1d(x, z) < 0.42 && rng() < 0.75) continue;
      var tall = 0.8 + rng() * 0.6;
      if (rng() < 0.6) {
        trees.addGeo(new THREE.CylinderGeometry(0.16, 0.24, 1.4 * tall, 5), mat(x, y + 0.7 * tall, z), PAL.trunk);
        var layers = 3;
        for (var l = 0; l < layers; l++) {
          var r = (1.7 - l * 0.45) * tall, hh2 = 1.9 * tall;
          trees.addGeo(new THREE.ConeGeometry(r, hh2, 7), mat(x, y + (1.3 + l * 1.05) * tall + hh2 / 2, z, rng() * 6), PAL.pine[Math.floor(rng() * 3)], 0.18, rng);
        }
      } else {
        trees.addGeo(new THREE.CylinderGeometry(0.18, 0.26, 2.2 * tall, 5), mat(x, y + 1.1 * tall, z), PAL.trunk);
        var cr2 = 1.5 * tall;
        trees.addGeo(new THREE.IcosahedronGeometry(cr2, 0), mat(x, y + 2.6 * tall + cr2 * 0.4, z, rng() * 6, 1, 0.85, 1), PAL.leaf[Math.floor(rng() * 4)], 0.35, rng);
        trees.addGeo(new THREE.IcosahedronGeometry(cr2 * 0.7, 0), mat(x + 0.7 * tall, y + 2.2 * tall + cr2 * 0.3, z + 0.3, rng() * 6), PAL.leaf[Math.floor(rng() * 4)], 0.25, rng);
      }
      addCollCyl(x, z, 0.32, y - 1, y + 4 * tall);
      placed++;
    }
    function n1d(x, z) { return (Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09 - 0.7) + 1) / 2; }


    // ======== mapa novo: cidade, base, fábrica, porto, pontes, túneis, florestas ========
    function buildNewWorld(rng) {
      var FH = 3.2, TH = 0.3;
      // parede com janelas (e porta opcional) entre (ax,az) e (bx,bz), na altura y0
      // tom levemente diferente por pedaço de parede (tira o aspecto de bloco liso) e cores de janela/porta por prédio
      var SHUT = ['#3f6b4a', '#2f5a7a', '#7a4a2c', '#8a3a2e', '#5c6a3a', '#4a4f57'];
      function deco(x, y, z, ry, w, h, d, c) { props.addGeo(BOX, mat(x, y + h / 2, z, ry, w, h, d), c); }
      function wall(ax, az, bx, bz, y0, h, col, door, windows) {
        var len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, ang = Math.atan2(-uz, ux);
        var nx = uz, nz = -ux, onGround = y0 - World.ground((ax + bx) / 2, (az + bz) / 2) < 0.6 && h > 2;
        var shc = SHUT[Math.floor(hsh(Math.round(ax / 6), Math.round(az / 6)) * SHUT.length)], trim = tint(col, 0.72), frame = '#efe6d2';
        if (onGround) deco((ax + bx) / 2, y0, (az + bz) / 2, ang, len + 0.02, 0.42, TH + 0.1, tint(col, 0.6)); // rodapé mais escuro
        if (h > 2) deco((ax + bx) / 2, y0 + h - 0.16, (az + bz) / 2, ang, len + 0.04, 0.16, TH + 0.12, trim); // friso no alto de cada andar
        var seg = 2.6, n = Math.max(1, Math.round(len / seg)), sl = len / n, mid = Math.floor(n / 2);
        for (var i = 0; i < n; i++) {
          var c0 = i * sl, cm = c0 + sl / 2, px = ax + ux * cm, pz = az + uz * cm;
          var isDoor = door && i === mid, isWin = windows && !isDoor && i % 2 === 1;
          if (!isDoor && !isWin) { piece(px, pz, sl, y0, h); continue; }
          var gap = isDoor ? 1.5 : 1.3, side = (sl - gap) / 2; openings.push([px, pz]);
          piece(ax + ux * (c0 + side / 2), az + uz * (c0 + side / 2), side, y0, h);
          piece(ax + ux * (c0 + sl - side / 2), az + uz * (c0 + sl - side / 2), side, y0, h);
          if (isWin) piece(px, pz, gap, y0, 1.0);
          var top = isDoor ? 2.4 : 2.2; if (h > top) piece(px, pz, gap, y0 + top, h - top);
          if (isWin && h > 2.3) { // janela: peitoril, verga, batentes e venezianas abertas dos dois lados
            deco(px, y0 + 0.92, pz, ang, gap + 0.3, 0.1, TH + 0.22, frame);
            deco(px, y0 + top, pz, ang, gap + 0.22, 0.16, TH + 0.12, trim);
            [-1, 1].forEach(function (sg) {
              var fx = px + ux * sg * (gap / 2 - 0.04), fz = pz + uz * sg * (gap / 2 - 0.04);
              deco(fx, y0 + 1.0, fz, ang, 0.08, top - 1.0, TH + 0.06, frame);
              [-1, 1].forEach(function (fs) { var sx = px + ux * sg * (gap / 2 + 0.33) + nx * fs * (TH / 2 + 0.03), sz = pz + uz * sg * (gap / 2 + 0.33) + nz * fs * (TH / 2 + 0.03); deco(sx, y0 + 1.02, sz, ang, 0.6, top - 1.06, 0.05, shc); deco(sx + nx * fs * 0.02, y0 + 1.25, sz + nz * fs * 0.02, ang, 0.5, 0.05, 0.03, tint(shc, 0.7)); deco(sx + nx * fs * 0.02, y0 + 1.7, sz + nz * fs * 0.02, ang, 0.5, 0.05, 0.03, tint(shc, 0.7)); });
            });
            deco(px, y0 + 1.58, pz, ang, gap - 0.1, 0.06, 0.06, frame); // travessa da janela
          }
          if (isDoor) { // porta: batente, soleira e folha aberta encostada
            deco(px, y0 + top - 0.02, pz, ang, gap + 0.3, 0.18, TH + 0.14, trim);
            [-1, 1].forEach(function (sg) { deco(px + ux * sg * (gap / 2 + 0.02), y0, pz + uz * sg * (gap / 2 + 0.02), ang, 0.12, top, TH + 0.1, trim); });
            deco(px, y0 - 0.02, pz, ang, gap + 0.2, 0.06, TH + 0.5, tint(col, 0.55));
            var hx = px - ux * (gap / 2 - 0.05) + nx * 0.72, hz = pz - uz * (gap / 2 - 0.05) + nz * 0.72, dc = SHUT[(Math.floor(hsh(px, pz) * 6) + 2) % 6];
            deco(hx, y0 + 0.04, hz, ang + Math.PI / 2, 1.35, top - 0.1, 0.07, dc);
            deco(hx + ux * 0.04, y0 + 0.5, hz + uz * 0.04, ang + Math.PI / 2, 1.0, 0.6, 0.02, tint(dc, 0.78)); deco(hx + ux * 0.04, y0 + 1.35, hz + uz * 0.04, ang + Math.PI / 2, 1.0, 0.6, 0.02, tint(dc, 0.78));
            deco(hx + ux * 0.06 + nx * 0.5, y0 + 1.1, hz + uz * 0.06 + nz * 0.5, ang + Math.PI / 2, 0.12, 0.05, 0.05, '#d8b84a');
          }
        }
        function piece(x, z, l, yy, hh) {
          props.addGeo(BOX, mat(x, yy + hh / 2, z, ang, l, hh, TH), tint(col, 0.94 + hsh(x, z + yy) * 0.12));
          var hx = Math.abs(ux) * l / 2 + Math.abs(uz) * TH / 2, hz = Math.abs(uz) * l / 2 + Math.abs(ux) * TH / 2;
          addCollBox(x - hx, yy, z - hz, x + hx, yy + hh, z + hz, 2);
        }
      }
      function slab(x0, z0, x1, z1, y, col, th) { th = th || 0.22; if (x1 - x0 < 0.05 || z1 - z0 < 0.05) return; props.addGeo(BOX, mat((x0 + x1) / 2, y - th / 2, (z0 + z1) / 2, 0, x1 - x0, th, z1 - z0), col); addCollBox(x0, y - th, z0, x1, y, z1, 1); }
      // prédio com andares, escada interna, janelas, porta e terraço com mureta
      function building(cx, cz, w, d, floors, col, doorSide, rich) {
        var x0 = cx - w / 2, z0 = cz - d / 2, x1 = x0 + w, z1 = z0 + d, fy = World.ground(cx, cz) + 0.15;
        box(cx, fy - 0.6, cz, w + 0.6, 0.6, d + 0.6, PAL.base, 0, true, 1);
        slab(x0, z0, x1, z1, fy + 0.02, PAL.wood, 0.1);
        // escadas em zigue-zague: cada lance fica numa faixa diferente do anterior, então o lance de cima nunca fica sobre a cabeça de quem sobe
        var sx0 = x0 + 0.9, run = 4.0, LANE = [[z1 - 1.7, z1 - TH / 2 - 0.05], [z1 - 3.45, z1 - 1.75]];
        function holeSlab(y, ln, col) { var hz0 = LANE[ln][0], hz1 = ln === 0 ? z1 : LANE[ln][1], hx0 = sx0 - (ln ? 0.3 : 0), hx1 = sx0 + run + (ln ? 0 : 0.2);
          slab(x0, z0, x1, hz0, y, col); slab(x0, hz0, hx0, hz1, y, col); slab(hx1, hz0, x1, hz1, y, col); if (hz1 < z1 - 0.01) slab(x0, hz1, x1, z1, y, col); }
        for (var f = 0; f < floors; f++) {
          var y = fy + f * FH, ln = f % 2, lz0 = LANE[ln][0], lz1 = LANE[ln][1];
          if (f > 0) holeSlab(y, (f - 1) % 2, '#8f8573'); // piso com abertura para o lance de baixo
          var dS = f === 0 ? doorSide : -1;
          wall(x0, z0, x1, z0, y, FH, col, dS === 0, true); wall(x0, z1, x1, z1, y, FH, col, dS === 1, true);
          wall(x0, z0, x0, z1, y, FH, col, dS === 2, true); wall(x1, z0, x1, z1, y, FH, col, dS === 3, true);
          // lance até o próximo andar (ou o terraço): faixa A sobe para +x, faixa B volta para -x
          World.stairs.push(ln ? { x: sx0 + run + 0.7, z: (lz0 + lz1) / 2, yaw: Math.PI / 2, y: y, top: y + FH, kind: 'predio' } : { x: sx0 - 0.38, z: (lz0 + lz1) / 2, yaw: -Math.PI / 2, y: y, top: y + FH, kind: 'predio' });
          for (var st = 0; st < 8; st++) { var h = (st + 1) * 0.4, sx = ln ? sx0 + run - 0.5 - st * 0.5 : sx0 + st * 0.5; props.addGeo(BOX, mat(sx + 0.25, y + h / 2, (lz0 + lz1) / 2, 0, 0.5, h, lz1 - lz0), '#6f6656'); props.addGeo(BOX, mat(sx + 0.25, y + h - 0.03, (lz0 + lz1) / 2, 0, 0.52, 0.06, lz1 - lz0 + 0.02), '#8a8070'); addCollBox(sx, y, lz0, sx + 0.5, y + h, lz1, 1); }
          for (var q = 0; q < 2; q++) World.lootSpots.push([x0 + 1.4 + rng() * (w - 2.8), z0 + 1.2 + rng() * (d - 4.6), y + 0.05, rich ? 1 : 0]);
          props.addGeo(BOX, mat(cx, y + FH - 0.05, z0 - 0.02, 0, w + 0.05, 0.12, 0.06), '#5f574a');
        }
        var ry = fy + floors * FH;
        holeSlab(ry, (floors - 1) % 2, '#7c7466');
        if (floors >= 3) { // cabo de subida por fora: E (ou o botão verde) sobe rápido até o terraço
          var cs = doorSide === 0 ? 1 : 0, ccx = x0 + w * 0.78, ccz = cs ? z1 + 0.5 : z0 - 0.5, inz = cs ? z1 - 0.9 : z0 + 0.9, cg2 = new THREE.CylinderGeometry(0.035, 0.035, ry + 1.2 - fy, 5);
          props.addGeo(cg2, mat(ccx, (fy + ry + 1.2) / 2, ccz), '#1f1f1c');
          props.addGeo(BOX, mat(ccx, ry + 1.05, (ccz + (cs ? z1 : z0)) / 2, 0, 0.18, 0.12, 0.6), '#3a3a36');
          props.addGeo(BOX, mat(ccx, fy + 0.03, ccz, 0, 0.9, 0.06, 0.9), '#e0b030'); props.addGeo(BOX, mat(ccx, fy + 0.07, ccz, Math.PI / 4, 0.5, 0.03, 0.12), '#1a1a18');
          World.cables.push({ x: ccx, z: ccz, y0: fy, y1: ry + 0.9, tx: ccx, tz: inz, ty: ry });
        }
        wall(x0, z0, x1, z0, ry, 0.9, col); wall(x0, z1, x1, z1, ry, 0.9, col); wall(x0, z0, x0, z1, ry, 0.9, col); wall(x1, z0, x1, z1, ry, 0.9, col);
        if (rng() < 0.4) World.smokes.push([cx + 1, ry + 1, cz]);
        World.houses.push({ x0: x0, z0: z0, w: w, d: d, floors: floors });
        World.lootSpots.push([cx, cz - 1, ry + 0.05, 1]);
      }
      // ---- Cidade Velha: quarteirões de prédios ----
      var CC = REGIONS[1], CITY = ['#d6c7a6', '#c9b38e', '#b9a585', '#d9cfb8', '#a8a08f', '#c4a07e'];
      [-31, -13, 13, 31].forEach(function (ox) { [-31, -13, 13, 31].forEach(function (oz) {
        if (Math.abs(ox) === 31 && Math.abs(oz) === 31 && rng() < 0.5) return;
        var near = Math.abs(ox) < 20 && Math.abs(oz) < 20, w = 9 + Math.floor(rng() * 3), d = 9 + Math.floor(rng() * 3);
        var floors = near ? 3 + Math.floor(rng() * 3) : 2 + Math.floor(rng() * 2);
        var ds = Math.abs(ox) < Math.abs(oz) ? (ox < 0 ? 3 : 2) : (oz < 0 ? 1 : 0);
        building(CC.x + ox, CC.z + oz, w, d, floors, CITY[Math.floor(rng() * CITY.length)], ds, near && rng() < 0.5);
      }); });
      // calçadas e postes ao longo das ruas da cidade
      [[CC.x, CC.z - 40, CC.x, CC.z + 40], [CC.x - 40, CC.z, CC.x + 40, CC.z]].forEach(function (R) {
        var horiz = R[1] === R[3];
        for (var t = 0; t <= 80; t += 8) { var px = horiz ? R[0] + t : R[0] + 3.6, pz = horiz ? R[1] + 3.6 : R[1] + t; var gy = World.ground(px, pz); props.addGeo(BOX, mat(px, gy + 2, pz, 0, 0.14, 4, 0.14), '#3d3d3a'); props.addGeo(BOX, mat(px, gy + 4, pz - (horiz ? 0.4 : 0), 0, 0.3, 0.12, 0.9), '#3d3d3a'); addCollCyl(px, pz, 0.12, gy, gy + 4); }
      });
      // carros abandonados na cidade
      for (var ca = 0; ca < 8; ca++) { var cx2 = CC.x + (rng() < 0.5 ? -1 : 1) * 1.6 + (ca % 2 ? 0 : (rng() - 0.5) * 60), cz2 = CC.z + (ca % 2 ? (rng() - 0.5) * 60 : (rng() < 0.5 ? -1 : 1) * 1.6); if (ca % 2) cx2 = CC.x + (rng() < 0.5 ? -1.6 : 1.6); var cy = World.ground(cx2, cz2); var a2 = ca % 2 ? 0 : Math.PI / 2; props.addGeo(BOX, mat(cx2, cy + 0.6, cz2, a2, 1.8, 0.8, 3.8), '#5b5a57'); props.addGeo(BOX, mat(cx2, cy + 1.25, cz2 + 0.2, a2, 1.6, 0.6, 2), '#3c3b39'); addCollBox(cx2 - (a2 ? 1.9 : 0.9), cy, cz2 - (a2 ? 0.9 : 1.9), cx2 + (a2 ? 1.9 : 0.9), cy + 1.5, cz2 + (a2 ? 0.9 : 1.9), 2); }
      // ---- Base Ferro: cerca, torres, alojamentos, hangar e heliponto ----
      var BB = REGIONS[2], bw = 58, bd = 46, bx0 = BB.x - bw / 2, bz0 = BB.z - bd / 2;
      function fence(ax, az, bx, bz, gapAt) {
        var len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
        for (var t = 0; t <= len; t += 3) { var px = ax + ux * t, pz = az + uz * t, gy = World.ground(px, pz); if (gapAt !== undefined && Math.abs(t - gapAt) < 4) continue; props.addGeo(BOX, mat(px, gy + 1.1, pz, 0, 0.12, 2.2, 0.12), '#4b4d4a'); }
        var segs = gapAt === undefined ? [[0, len]] : [[0, gapAt - 4], [gapAt + 4, len]];
        segs.forEach(function (sg) { var l = sg[1] - sg[0]; if (l <= 0) return; var cxm = ax + ux * (sg[0] + l / 2), czm = az + uz * (sg[0] + l / 2), gy = World.ground(cxm, czm), ang = Math.atan2(-uz, ux);
          [0.6, 1.3, 2.0].forEach(function (hh) { props.addGeo(BOX, mat(cxm, gy + hh, czm, ang, l, 0.04, 0.04), '#77796f'); });
          var hx = Math.abs(ux) * l / 2 + 0.06, hz = Math.abs(uz) * l / 2 + 0.06; addCollBox(cxm - hx, gy, czm - hz, cxm + hx, gy + 2.2, czm + hz, 2); });
      }
      fence(bx0, bz0, bx0 + bw, bz0); fence(bx0, bz0 + bd, bx0 + bw, bz0 + bd); fence(bx0 + bw, bz0, bx0 + bw, bz0 + bd); fence(bx0, bz0, bx0, bz0 + bd, bd / 2);
      [[bx0 + 2, bz0 + 2], [bx0 + bw - 2, bz0 + 2], [bx0 + 2, bz0 + bd - 2], [bx0 + bw - 2, bz0 + bd - 2]].forEach(function (T) {
        var gy = World.ground(T[0], T[1]), ph = 5.2;
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (l) { props.addGeo(BOX, mat(T[0] + l[0] * 1.2, gy + ph / 2, T[1] + l[1] * 1.2, 0, 0.2, ph, 0.2), PAL.woodDark); addCollCyl(T[0] + l[0] * 1.2, T[1] + l[1] * 1.2, 0.12, gy, gy + ph); });
        slab(T[0] - 1.6, T[1] - 1.6, T[0] + 1.6, T[1] + 1.6, gy + ph, PAL.wood, 0.2);
        wall(T[0] - 1.6, T[1] - 1.6, T[0] + 1.6, T[1] - 1.6, gy + ph, 1.0, PAL.wood); wall(T[0] - 1.6, T[1] + 1.6, T[0] + 1.6, T[1] + 1.6, gy + ph, 1.0, PAL.wood); wall(T[0] + 1.6, T[1] - 1.6, T[0] + 1.6, T[1] + 1.6, gy + ph, 1.0, PAL.wood);
        props.addGeo(new THREE.ConeGeometry(2.4, 1.2, 4), mat(T[0], gy + ph + 2.6, T[1], Math.PI / 4), PAL.roof[0]);
        // escada da torre: degraus maciços até o chão e degraus extras onde o terreno desce (o primeiro degrau nunca fica alto demais)
        var stx0 = T[0] - 1.6 - 0.6 - 12 * 0.45, extra = 0;
        while (extra < 6 && gy + 0.4 - (extra * 0.4) - World.ground(stx0 - (extra + 1) * 0.45, T[1] + 0.9) > 0.45) extra++;
        for (var st = -extra; st < 13; st++) { var h = (st + 1) * 0.4, sx = T[0] - 1.6 - 0.6 - (12 - st) * 0.45; if (st === 12) h = ph; var gb = Math.min(World.ground(sx, T[1] + 0.9), gy) - 0.3; if (gy + h <= gb + 0.35) continue;
          props.addGeo(BOX, mat(sx, gy + h - 0.1, T[1] + 0.9, 0, 0.45, 0.2, 0.9), PAL.woodDark); props.addGeo(BOX, mat(sx, (gb + gy + h - 0.2) / 2, T[1] + 0.9, 0, 0.3, Math.max(0.05, gy + h - 0.2 - gb), 0.7), '#4a3a28');
          addCollBox(sx - 0.225, gb, T[1] + 0.45, sx + 0.225, gy + h, T[1] + 1.35, 1); }
        World.stairs.push({ x: stx0 - extra * 0.45 - 0.8, z: T[1] + 0.9, yaw: -Math.PI / 2, y: World.ground(stx0 - extra * 0.45 - 0.8, T[1] + 0.9), top: gy + ph, kind: 'torre' });
        World.lootSpots.push([T[0], T[1], gy + ph + 0.05, 1]);
      });
      for (var bk = 0; bk < 3; bk++) building(BB.x - 14 + bk * 14, BB.z + 12, 10, 6, 1, '#8e8a6e', 0, false);
      // hangar aberto
      (function () { var hx0 = BB.x - 8, hz0 = BB.z - 18, gy = World.ground(BB.x, BB.z - 11); wall(hx0, hz0, hx0 + 18, hz0, gy, 7, '#7d7f78'); wall(hx0, hz0, hx0, hz0 + 13, gy, 7, '#7d7f78'); wall(hx0 + 18, hz0, hx0 + 18, hz0 + 13, gy, 7, '#7d7f78'); props.addGeo(BOX, mat(hx0 + 9, gy + 7.2, hz0 + 6.5, 0, 18.6, 0.4, 13.6), '#5f625c'); addCollBox(hx0 - 0.3, gy + 6.95, hz0 - 0.3, hx0 + 18.3, gy + 7.4, hz0 + 13.3, 3); /* teto firme: quem cai de paraquedas pousa em cima */ World.houses.push({ x0: hx0, z0: hz0, w: 18, d: 13 }); World.lootSpots.push([hx0 + 5, hz0 + 6], [hx0 + 13, hz0 + 7]); })();
      (function () { var gy = World.ground(BB.x + 18, BB.z - 4); props.addGeo(new THREE.CylinderGeometry(5, 5, 0.12, 16), mat(BB.x + 18, gy + 0.06, BB.z - 4), '#5a5c58'); props.addGeo(BOX, mat(BB.x + 18, gy + 0.14, BB.z - 4, 0, 0.6, 0.05, 3.4), '#e9e3c8'); props.addGeo(BOX, mat(BB.x + 17, gy + 0.14, BB.z - 4, 0, 0.5, 0.05, 0.5), '#e9e3c8'); props.addGeo(BOX, mat(BB.x + 18.8, gy + 0.14, BB.z - 4, 0, 1.6, 0.05, 0.5), '#e9e3c8'); })();
      for (var sb = 0; sb < 5; sb++) sandbagWall(BB.x - 20 + sb * 9, BB.z + 2, (sb % 2) * 0.6, 4 + rng() * 3);
      // ---- Fábrica Rubra: galpão com passarela, chaminé, contêineres ----
      var FF = REGIONS[3];
      (function () {
        var w = 30, d = 18, x0 = FF.x - w / 2, z0 = FF.z - d / 2, gy = World.ground(FF.x, FF.z) + 0.1, h = 8;
        slab(x0, z0, x0 + w, z0 + d, gy + 0.02, '#6b665e', 0.1);
        wall(x0, z0, x0 + w, z0, gy, h, '#9c4a36', true, true); wall(x0, z0 + d, x0 + w, z0 + d, gy, h, '#9c4a36', true, true); wall(x0, z0, x0, z0 + d, gy, h, '#8b4232', true, false); wall(x0 + w, z0, x0 + w, z0 + d, gy, h, '#8b4232', true, false);
        for (var r = 0; r < 5; r++) { props.addGeo(BOX, mat(x0 + 3 + r * 6, gy + h + 0.6, z0 + d / 2, 0, 5.6, 0.3, d + 0.8, 0, 0), r % 2 ? '#4f4a44' : '#5c5650'); addCollBox(x0 + 0.2 + r * 6, gy + h + 0.45, z0 - 0.4, x0 + 5.8 + r * 6, gy + h + 0.75, z0 + d + 0.4, 3); } // telhado firme
        slab(x0 + 0.2, z0 + d - 3, x0 + w - 0.2, z0 + d - 0.2, gy + 4, '#4a4d4f', 0.18); // passarela
        World.stairs.push({ x: x0 + 1.3, z: z0 + d - 4.2, yaw: -Math.PI / 2, y: gy, top: gy + 4, kind: 'fabrica' });
        for (var st = 0; st < 10; st++) { var hh = (st + 1) * 0.4, sx = x0 + 2 + st * 0.5; props.addGeo(BOX, mat(sx + 0.25, gy + hh / 2, z0 + d - 4.2, 0, 0.5, hh, 1.2), '#55585a'); addCollBox(sx, gy, z0 + d - 4.8, sx + 0.5, gy + hh, z0 + d - 3.6, 1); }
        for (var m = 0; m < 4; m++) { var mx = x0 + 6 + m * 6; box(mx, gy, z0 + 6, 3, 1.6, 2, '#3f4245', 0, true, 2); box(mx, gy + 1.6, z0 + 6, 1.2, 0.8, 1.2, '#b5862f', 0, true, 2); }
        World.houses.push({ x0: x0, z0: z0, w: w, d: d });
        World.lootSpots.push([x0 + 4, z0 + 9, gy + 0.05], [x0 + 26, z0 + 4, gy + 0.05], [x0 + 10, z0 + d - 1.6, gy + 4.05, 1], [x0 + 22, z0 + d - 1.6, gy + 4.05, 1]);
        var chx = x0 + w + 4, chz = z0 + 3, cgy = World.ground(chx, chz);
        props.addGeo(new THREE.CylinderGeometry(1.1, 1.6, 24, 8), mat(chx, cgy + 12, chz), '#8e3e2e'); props.addGeo(new THREE.CylinderGeometry(1.25, 1.25, 1, 8), mat(chx, cgy + 23.4, chz), '#3c3c3a');
        addCollCyl(chx, chz, 1.5, cgy, cgy + 24); World.smokes.push([chx, cgy + 25, chz]);
      })();
      function container(x, y, z, a, col) { props.addGeo(BOX, mat(x, y + 1.3, z, a, 2.4, 2.6, 6), col); for (var r = -2; r <= 2; r++) props.addGeo(BOX, mat(x + Math.cos(a) * 0 + (a ? r * 1.1 : 0), y + 1.3, z + (a ? 0 : r * 1.1), a, 2.46, 2.4, 0.08), '#00000033'.slice(0, 7)); var hx = a ? 3 : 1.2, hz = a ? 1.2 : 3; addCollBox(x - hx, y, z - hz, x + hx, y + 2.6, z + hz, 1); }
      var CCOL = ['#b0483a', '#3d6e8f', '#c79a3a', '#4c7a4a', '#8a8a86'];
      for (var cc = 0; cc < 9; cc++) { var cxp = FF.x - 18 + (cc % 3) * 3, czp = FF.z + 16 + Math.floor(cc / 3) * 0, gyc = World.ground(cxp, FF.z + 17); container(FF.x + 6 + (cc % 3) * 2.6, gyc + (cc >= 6 ? 2.6 : 0), FF.z + 17, 0, CCOL[cc % CCOL.length]); if (cc === 2) World.lootSpots.push([FF.x + 11.2, FF.z + 17, gyc + 5.25, 1]); }
      for (var sh = 0; sh < 2; sh++) building(FF.x - 20 + sh * 0, FF.z - 16 + sh * 30, 8, 7, 1, '#9a8e78', 3, false);
      // ---- Porto Azul: píer, armazém, contêineres e guindaste ----
      var PP = REGIONS[4], lk = World.lake;
      (function () {
        var dx = lk.x - PP.x, dz = lk.z - PP.z, dl = Math.hypot(dx, dz), ux = dx / dl, uz = dz / dl;
        for (var pr = 0; pr < 2; pr++) { // dois píeres entrando no lago
          var sx = PP.x + ux * 8 + (pr ? -uz : uz) * 6, sz = PP.z + uz * 8 + (pr ? ux : -ux) * 6;
          for (var t = 0; t < 14; t += 2) { var px = sx + ux * t, pz = sz + uz * t; props.addGeo(BOX, mat(px, WATER + 0.3, pz, Math.atan2(-uz, ux), 2.1, 0.2, 3.2), PAL.wood); addCollBox(px - 1.4, WATER - 0.2, pz - 1.4, px + 1.4, WATER + 0.4, pz + 1.4, 1); props.addGeo(new THREE.CylinderGeometry(0.15, 0.15, 2.4, 5), mat(px + uz * 1.5, WATER - 0.6, pz - ux * 1.5), PAL.woodDark); }
          World.lootSpots.push([sx + ux * 12, sz + uz * 12, WATER + 0.45]);
        }
        building(PP.x - uz * 10 - ux * 6, PP.z + ux * 10 - uz * 6, 14, 9, 2, '#8a9aa3', 0, false);
        for (var c4 = 0; c4 < 6; c4++) { var qx = PP.x + uz * (6 + (c4 % 3) * 2.6) - ux * 4, qz = PP.z - ux * (6 + (c4 % 3) * 2.6) - uz * 4, gy = World.ground(qx, qz); container(qx, gy + (c4 >= 3 ? 2.6 : 0), qz, 0, CCOL[(c4 + 2) % CCOL.length]); }
        var gx = PP.x + ux * 5, gz = PP.z + uz * 5, gy2 = World.ground(gx, gz); // guindaste
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (l) { props.addGeo(BOX, mat(gx + l[0] * 1.3, gy2 + 6, gz + l[1] * 1.3, 0, 0.3, 12, 0.3), '#c79a3a'); addCollCyl(gx + l[0] * 1.3, gz + l[1] * 1.3, 0.2, gy2, gy2 + 12); });
        props.addGeo(BOX, mat(gx + ux * 6, gy2 + 12.3, gz + uz * 6, Math.atan2(-uz, ux), 16, 0.6, 0.8), '#c79a3a');
        props.addGeo(BOX, mat(gx + ux * 11, gy2 + 9, gz + uz * 11, 0, 0.05, 6, 0.05), '#333'); props.addGeo(BOX, mat(gx + ux * 11, gy2 + 5.8, gz + uz * 11, 0, 1.4, 0.5, 1.4), '#444');
      })();
      // ---- pontes sobre o rio ----
      World.bridges.forEach(function (bxp) {
        var rz = riverZ(bxp), za = rz - 12, zb = rz + 12, ya = World.ground(bxp, za), yb = World.ground(bxp, zb), top = Math.max(ya, yb, WATER + 1.2);
        for (var t = 0; t < 24; t += 2) { var pz = za + t + 1, yy = top; props.addGeo(BOX, mat(bxp, yy - 0.2, pz, 0, 6, 0.4, 2.05), '#7d6a4e'); addCollBox(bxp - 3, yy - 0.4, pz - 1.03, bxp + 3, yy, pz + 1.03, 1); }
        [-3, 3].forEach(function (sx) { props.addGeo(BOX, mat(bxp + sx, top + 0.5, rz, 0, 0.2, 1.0, 24), '#5a4a36'); addCollBox(bxp + sx - 0.1, top, za, bxp + sx + 0.1, top + 1, zb, 2); });
        for (var pl2 = -8; pl2 <= 8; pl2 += 8) props.addGeo(BOX, mat(bxp, (top + WATER - 1) / 2, rz + pl2, 0, 1, top - WATER + 1.4, 1), '#6b6256');
        // rampas de terra até a ponte
        [za - 3, zb + 3].forEach(function (rz2) { var gy = World.ground(bxp, rz2); if (top - gy > 0.3) for (var s2 = 0; s2 < 6; s2++) { var hh = (top - gy) * (s2 + 1) / 6, zz = rz2 + (rz2 < rz ? s2 * 0.5 - 2.5 : 2.5 - s2 * 0.5); addCollBox(bxp - 3, gy, zz - 0.25, bxp + 3, gy + hh, zz + 0.25, 1); props.addGeo(BOX, mat(bxp, gy + hh / 2, zz, 0, 6, hh, 0.5), '#8a7556'); } });
      });
      // ---- Túneis do Vale: corredores cobertos dentro do morro, com loot melhor ----
      World.tunnels.forEach(function (T) {
        var h = T.top - T.floor, cut = 3.5;
        if (T.horiz) {
          wall(T.x0, T.z0, T.x1, T.z0, T.floor, h, PAL.concrete); wall(T.x0, T.z1, T.x1, T.z1, T.floor, h, PAL.concrete);
          slab(T.x0 + cut, T.z0 - 0.4, T.x1 - cut, T.z1 + 0.4, T.top + 0.25, PAL.concreteDark, 0.5);
        } else {
          wall(T.x0, T.z0, T.x0, T.z1, T.floor, h, PAL.concrete); wall(T.x1, T.z0, T.x1, T.z1, T.floor, h, PAL.concrete);
          slab(T.x0 - 0.4, T.z0 + cut, T.x1 + 0.4, T.z1 - cut, T.top + 0.25, PAL.concreteDark, 0.5);
        }
        var mg = T.floor; for (var q0 = 0; q0 <= 10; q0++) mg = Math.min(mg, World.ground(lerp(T.x0, T.x1, T.horiz ? q0 / 10 : 0.5), lerp(T.z0, T.z1, T.horiz ? 0.5 : q0 / 10)));
        slab(T.x0, T.z0, T.x1, T.z1, T.floor + 0.02, '#5d5a52', T.floor - mg + 0.4);
        for (var lq = 1; lq < 4; lq++) { var lx = lerp(T.x0, T.x1, T.horiz ? lq / 4 : 0.5), lz = lerp(T.z0, T.z1, T.horiz ? 0.5 : lq / 4); props.addGeo(BOX, mat(lx, T.top - 0.08, lz, 0, 0.5, 0.1, 0.5), '#ffe7a0'); }
        for (var q = 0; q < 4; q++) { var f = 0.2 + q * 0.2; World.lootSpots.push([lerp(T.x0 + 1, T.x1 - 1, T.horiz ? f : 0.5), lerp(T.z0 + 1, T.z1 - 1, T.horiz ? 0.5 : f), T.floor + 0.05, 1]); }
        crate(lerp(T.x0, T.x1, 0.5) + 0.8, T.floor, lerp(T.z0, T.z1, 0.5) + 0.8, 1, 0);
        World.houses.push({ x0: T.x0, z0: T.z0, w: T.x1 - T.x0, d: T.z1 - T.z0, tunnel: 1 });
      });
      // ---- árvores pelo mapa todo (mais densas na Mata Funda) e pedras grandes ----
      function freeSpot(x, z) {
        for (var i = 0; i < REGIONS.length; i++) { var R = REGIONS[i]; if (R.flat && Math.hypot(x - R.x, z - R.z) < R.r + 4) return false; }
        for (var k = 0; k < World.roads.length; k++) if (segDist(x, z, World.roads[k]) < 4) return false;
        if (Math.abs(z - riverZ(x)) < 9 || Math.hypot(x - lk.x, z - lk.z) < lk.r + 4) return false;
        for (var t2 = 0; t2 < World.tunnels.length; t2++) { var T = World.tunnels[t2]; if (x > T.x0 - 12 && x < T.x1 + 12 && z > T.z0 - 12 && z < T.z1 + 12) return false; }
        return World.ground(x, z) > WATER + 0.6;
      }
      function tree(x, z) {
        var y = World.ground(x, z), tall = 0.8 + rng() * 0.7;
        if (rng() < 0.62) {
          trees.addGeo(new THREE.CylinderGeometry(0.16, 0.24, 1.4 * tall, 5), mat(x, y + 0.7 * tall, z), PAL.trunk);
          for (var l = 0; l < 3; l++) { var r = (1.7 - l * 0.45) * tall, hh2 = 1.9 * tall; trees.addGeo(new THREE.ConeGeometry(r, hh2, 7), mat(x, y + (1.3 + l * 1.05) * tall + hh2 / 2, z, rng() * 6), PAL.pine[Math.floor(rng() * 3)], 0.18, rng); }
        } else {
          trees.addGeo(new THREE.CylinderGeometry(0.18, 0.26, 2.2 * tall, 5), mat(x, y + 1.1 * tall, z), PAL.trunk);
          var cr2 = 1.5 * tall;
          trees.addGeo(new THREE.IcosahedronGeometry(cr2, 0), mat(x, y + 2.6 * tall + cr2 * 0.4, z, rng() * 6, 1, 0.85, 1), PAL.leaf[Math.floor(rng() * 4)], 0.35, rng);
          trees.addGeo(new THREE.IcosahedronGeometry(cr2 * 0.7, 0), mat(x + 0.7 * tall, y + 2.2 * tall + cr2 * 0.3, z + 0.3, rng() * 6), PAL.leaf[Math.floor(rng() * 4)], 0.25, rng);
        }
        addCollCyl(x, z, 0.32, y - 1, y + 4 * tall);
      }
      var MF = REGIONS[6], placed = 0, guard = 0;
      while (placed < 90 && guard++ < 3000) { var a = rng() * 6.28, r = Math.sqrt(rng()) * MF.r, x = MF.x + Math.cos(a) * r, z = MF.z + Math.sin(a) * r; if (!freeSpot(x, z)) continue; tree(x, z); placed++; }
      placed = 0; guard = 0;
      var nb = function (x, z) { return (Math.sin(x * 0.07 + 1.3) * Math.cos(z * 0.06 - 0.7) + Math.sin(x * 0.023 - z * 0.031) + 2) / 4; };
      while (placed < 330 && guard++ < 9000) { var x3 = 8 + rng() * (SIZE - 16), z3 = 8 + rng() * (SIZE - 16); if (nb(x3, z3) < 0.5 && rng() < 0.8) continue; if (!freeSpot(x3, z3)) continue; if (Math.hypot(x3 - VX, z3 - VZ) < 28) continue; tree(x3, z3); placed++; }
      for (var rk = 0; rk < 70; rk++) { var rx = 10 + rng() * (SIZE - 20), rz = 10 + rng() * (SIZE - 20); if (!freeSpot(rx, rz)) continue; var rs = 0.8 + rng() * 2.4, ryy = World.ground(rx, rz); props.addGeo(new THREE.DodecahedronGeometry(rs, 0), mat(rx, ryy + rs * 0.35, rz, rng() * 6, 1, 0.75, 1), PAL.rock[Math.floor(rng() * 3)], 0.12, rng); addCollCyl(rx, rz, rs * 0.8, ryy - 1, ryy + rs * 1.1); }
    }
    // pontos de nascimento do time
    World.spawns = [[40, 40], [216, 40], [40, 216], [216, 216]];
    buildNewWorld(rng);
    // mais pontos de itens pelo campo
    for (var ls = 0; ls < 70; ls++) { var lx = 20 + rng() * 216, lz = 20 + rng() * 216; if (World.ground(lx, lz) > WATER + 0.4) World.lootSpots.push([lx, lz]); }
    decorate(rng);
  }
  // ======================================================================
  // Mapa de cidade (Aquiraz): ruas e prédios do OpenStreetMap (© OpenStreetMap contributors, ODbL)
  // ======================================================================
  var VALE_REGIONS = REGIONS.slice(), VALE_ROADS = ROADS.slice();
  World.mapId = 'vale';
  function pip(px, pz, P) { // ponto dentro do polígono [x0,z0,x1,z1,...]
    var ins = false;
    for (var i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
      var xi = P[i], zi = P[i + 1], xj = P[j], zj = P[j + 1];
      if ((zi > pz) !== (zj > pz) && px < (xj - xi) * (pz - zi) / (zj - zi) + xi) ins = !ins;
    }
    return ins;
  }
  function polyDist(px, pz, P) { var best = 1e9; for (var i = 0; i < P.length - 2; i += 2) best = Math.min(best, segDist(px, pz, [P[i], P[i + 1], P[i + 2], P[i + 3]])); return best; }
  var Q2 = new THREE.Quaternion(), E2 = new THREE.Euler(0, 0, 0, 'YXZ');
  function matYXZ(x, y, z, ry, rx, sx, sy, sz) { E2.set(rx || 0, ry || 0, 0, 'YXZ'); Q2.setFromEuler(E2); T3.set(x, y, z); S3.set(sx || 1, sy || 1, sz || 1); return M4.compose(T3, Q2, S3); }
  var flatB = null; // chão da cidade (asfalto, calçada): sem sombra assada
  function NoAoChunks() { this.parts = {}; }
  NoAoChunks.prototype.addGeo = function (geo, m, color) {
    m = tileM(m); var GS = TILE ? TILE.gs : SIZE;
    var e = m.elements, k = Math.floor(clamp(e[12], 0, GS - 1) / CH) + '_' + Math.floor(clamp(e[14], 0, GS - 1) / CH);
    if (!this.parts[k]) this.parts[k] = new Builder();
    this.parts[k].addGeo(geo, m, color);
  };
  NoAoChunks.prototype.geometries = ChunkBuilder.prototype.geometries;
  World.cityKind = null; // 0 terra, 1 rua, 2 praça/gramado, 3 estacionamento, 4 calçada, 5 água

  function generateCity(seed, D) {
    openings = [];
    var rng = mulberry(seed);
    World.boxes.length = 0; World.cyls.length = 0; World.houses.length = 0; World.smokes.length = 0; World.lootSpots.length = 0; World.tunnels.length = 0; World.stairs.length = 0; World.cables.length = 0;
    World.bridges = []; World.craters = []; World.lake = { x: -999, z: -999, r: 0 }; World.signs = [];
    REGIONS.length = 0; D.regions.forEach(function (r) { REGIONS.push({ n: r.n, x: r.x, z: r.z, r: r.r, flat: 2.4 }); });
    ROADS.length = 0;
    D.roads.forEach(function (r) { for (var i = 0; i < r.p.length - 2; i += 2) ROADS.push([r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3], r.w, r.k]); });
    World.cityRoads = D.roads; World.cityData = D;
    World.parkSpots = D.parked; World.heliSpots = D.heli;
    var kind = World.cityKind = new Uint8Array(N * N);
    var n1 = noiseFactory(rng, 9), n2 = noiseFactory(rng, 31);
    for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
      var x = i * STEP, z = j * STEP, h = 2.4 + (n1(x / SIZE, z / SIZE) - 0.5) * 0.5 + (n2(x / SIZE, z / SIZE) - 0.5) * 0.15, k = 0;
      var e = edgeE(x, z);
      if (e < 12) h += Math.pow((12 - e) / 12, 1.5) * 8 + (rng() - 0.5) * 0.7; // dunas em volta da cidade
      for (var wq = 0; wq < D.water.length; wq++) { var W0 = D.water[wq]; if (pip(x, z, W0)) { var dd = polyDist(x, z, W0); h = lerp(h, -0.7, clamp(dd / 4, 0, 1)); k = 5; } }
      if (!k) for (var si = 0; si < ROADS.length; si++) { var R = ROADS[si], dr = segDist(x, z, R); if (dr < R[4] / 2 + 0.6) { k = 1; break; } if (dr < R[4] / 2 + 1.8 && (R[5] === 'A' || R[5] === 'R')) k = 4; }
      if (!k || k === 4) { var kp = 0; D.parks.concat(D.pitches).forEach(function (P0) { if (!kp && pip(x, z, P0)) kp = 2; }); D.parking.forEach(function (P0) { if (!kp && pip(x, z, P0)) kp = 3; }); if (kp && !k) k = kp; }
      H[i + j * N] = h; kind[i + j * N] = k; World.road[i + j * N] = k === 1 || k === 3 ? 1 : 0;
    }
    buildCity(rng, D);
    buildIndex();
  }

  function buildCity(rng, D) {
    if (!KEEPB) { props = new ChunkBuilder(); trees = new ChunkBuilder(); detail = new ChunkBuilder(); flatB = new NoAoChunks(); }
    var G = World.ground;
    function gy(x, z) { return G(x, z); }
    var ASF = '#4b4b4a', ASF2 = '#555553', CALC = '#9d998d', FAIXA = '#f2efe2', GUIA = '#d9d3c3';
    // ---------------- ruas: calçada, asfalto, faixa do meio ----------------
    function strip(B, ax, az, bx, bz, w, top, th, col) {
      var len = Math.hypot(bx - ax, bz - az); if (len < 0.05) return;
      var ang = Math.atan2(-(bz - az), bx - ax), y0 = Math.min(gy(ax, az), gy(bx, bz));
      B.addGeo(BOX, mat((ax + bx) / 2, y0 + top - th / 2, (az + bz) / 2, ang, len + 0.04, th, w), col);
    }
    function disc(B, x, z, r, top, th, col, seg) { var c = new THREE.CylinderGeometry(r, r, th, seg || 12); B.addGeo(c, mat(x, gy(x, z) + top - th / 2, z), col); }
    D.roads.forEach(function (r) {
      var p = r.p, side = r.k === 'A' || r.k === 'R';
      for (var i = 0; i < p.length - 2; i += 2) if (side) strip(flatB, p[i], p[i + 1], p[i + 2], p[i + 3], r.w + 3.4, 0.1, 0.3, CALC);
      for (var i2 = 0; i2 < p.length; i2 += 2) if (side) disc(flatB, p[i2], p[i2 + 1], r.w / 2 + 1.7, 0.1, 0.3, CALC);
    });
    D.parking.forEach(function (P0) { // estacionamento: asfalto em polígono
      var sh = new THREE.Shape(); sh.moveTo(P0[0], -P0[1]); for (var i = 2; i < P0.length; i += 2) sh.lineTo(P0[i], -P0[i + 1]);
      var sg = new THREE.ShapeGeometry(sh); sg.rotateX(-Math.PI / 2);
      var cx = 0, cz = 0, n = P0.length / 2; for (var k = 0; k < P0.length; k += 2) { cx += P0[k]; cz += P0[k + 1]; } cx /= n; cz /= n;
      flatB.addGeo(sg, mat(0, gy(cx, cz) + 0.13, 0), ASF2);
      // vagas pintadas: fileiras ao longo dos dois lados mais compridos
      var eg = []; for (var s = 0; s < P0.length - 2; s += 2) eg.push([P0[s], P0[s + 1], P0[s + 2], P0[s + 3]]); if (P0.length > 4) eg.push([P0[P0.length - 2], P0[P0.length - 1], P0[0], P0[1]]);
      eg.sort(function (a, b2) { return Math.hypot(b2[2] - b2[0], b2[3] - b2[1]) - Math.hypot(a[2] - a[0], a[3] - a[1]); });
      eg.slice(0, 2).forEach(function (e) {
        var L = Math.hypot(e[2] - e[0], e[3] - e[1]); if (L < 6) return; var ux = (e[2] - e[0]) / L, uz = (e[3] - e[1]) / L, nx = -uz, nz = ux;
        if (!pip((e[0] + e[2]) / 2 + nx * 2.5, (e[1] + e[3]) / 2 + nz * 2.5, P0)) { nx = -nx; nz = -nz; }
        for (var t = 1.4; t < L - 1.2; t += 2.6) {
          var ax = e[0] + ux * t + nx * 0.6, az = e[1] + uz * t + nz * 0.6, bx2 = ax + nx * 4.4, bz2 = az + nz * 4.4;
          if (!pip(ax, az, P0) || !pip(bx2, bz2, P0) || World.cityKind[clamp(Math.round(bx2 / STEP), 0, N - 1) + clamp(Math.round(bz2 / STEP), 0, N - 1) * N] === 1) continue;
          strip(flatB, ax, az, bx2, bz2, 0.13, 0.145, 0.02, FAIXA);
        }
      });
    });
    D.roads.forEach(function (r) {
      var p = r.p, col = r.k === 'T' ? '#b39a6a' : r.k === 'P' ? '#bdb6a3' : ASF;
      for (var i = 0; i < p.length - 2; i += 2) strip(flatB, p[i], p[i + 1], p[i + 2], p[i + 3], r.w, 0.14, 0.3, col);
      for (var i2 = 0; i2 < p.length; i2 += 2) disc(flatB, p[i2], p[i2 + 1], r.w / 2, 0.14, 0.3, col);
      if (r.k === 'A' || r.k === 'R') for (var i3 = 0; i3 < p.length - 2; i3 += 2) { // faixa tracejada e meio-fio
        var ax = p[i3], az = p[i3 + 1], bx = p[i3 + 2], bz = p[i3 + 3], L = Math.hypot(bx - ax, bz - az); if (L < 1) continue;
        var ux = (bx - ax) / L, uz = (bz - az) / L;
        if (r.k === 'A') for (var t = 1; t < L - 1.5; t += 4) strip(flatB, ax + ux * t, az + uz * t, ax + ux * (t + 1.8), az + uz * (t + 1.8), 0.16, 0.155, 0.02, FAIXA);
        [-1, 1].forEach(function (sg) { var ox = -uz * sg * (r.w / 2 + 0.08), oz = ux * sg * (r.w / 2 + 0.08); strip(flatB, ax + ox, az + oz, bx + ox, bz + oz, 0.16, 0.2, 0.12, GUIA); });
      }
    });
    // ---------------- rotatória: canteiro com coqueiros e o letreiro AQUIRAZ ----------------
    D.rounds.forEach(function (rc) {
      var ri = Math.max(3, rc[2] - 5.2);
      disc(props, rc[0], rc[1], ri + 0.25, 0.42, 0.3, '#e3dccb', 20); disc(props, rc[0], rc[1], ri, 0.48, 0.3, '#6fa83f', 20);
      for (var a = 0; a < 5; a++) { var an = a * 1.256 + 0.3; palm(rc[0] + Math.cos(an) * ri * 0.7, rc[1] + Math.sin(an) * ri * 0.7, 0.48); }
      World.signs.push({ x: rc[0], y: gy(rc[0], rc[1]) + 0.5, z: rc[1], ry: 0.6, w: Math.min(ri * 1.8, 12), h: 2.1, t: 'AQUIRAZ', st: 'letreiro', both: true });
      addCollCyl(rc[0], rc[1], 0.8, gy(rc[0], rc[1]), gy(rc[0], rc[1]) + 2.2);
    });
    // ---------------- árvores ----------------
    function palm(x, z, base) { // coqueiro
      var y = gy(x, z) + (base || 0), hh = 4.5 + rng() * 2.5, lean = (rng() - 0.5) * 0.25, a0 = rng() * 6.28;
      for (var s = 0; s < 4; s++) { var t0 = s / 4, t1 = (s + 1) / 4; trees.addGeo(new THREE.CylinderGeometry(0.16 - s * 0.015, 0.2 - s * 0.015, hh / 4 + 0.05, 6), matYXZ(x + Math.sin(a0) * lean * hh * (t0 + t1) / 2, y + hh * (t0 + t1) / 2, z + Math.cos(a0) * lean * hh * (t0 + t1) / 2, a0, lean), '#8a6a44'); }
      var tx = x + Math.sin(a0) * lean * hh, tz = z + Math.cos(a0) * lean * hh, ty = y + hh;
      for (var f = 0; f < 7; f++) { var fa = f * 0.9 + rng() * 0.4, fl = 2.2 + rng() * 0.6; trees.addGeo(BOX, matYXZ(tx + Math.sin(fa) * fl * 0.42, ty - 0.25, tz + Math.cos(fa) * fl * 0.42, fa, 0.45, 0.5, 0.06, fl), f % 2 ? '#5f9a35' : '#4f8a2e'); }
      for (var c = 0; c < 3; c++) trees.addGeo(new THREE.IcosahedronGeometry(0.16, 0), mat(tx + Math.cos(c * 2.1) * 0.22, ty - 0.2, tz + Math.sin(c * 2.1) * 0.22), '#7a5a2a');
      addCollCyl(x, z, 0.24, y - 1, y + hh);
    }
    function cajueiro(x, z) { // árvore larga de copa baixa
      var y = gy(x, z), s = 0.8 + rng() * 0.5;
      trees.addGeo(new THREE.CylinderGeometry(0.22 * s, 0.32 * s, 1.8 * s, 6), mat(x, y + 0.9 * s, z), '#6b4a2e');
      trees.addGeo(new THREE.IcosahedronGeometry(2.1 * s, 0), mat(x, y + 2.6 * s, z, rng() * 6, 1.25, 0.7, 1.15), PAL.leaf[Math.floor(rng() * 4)], 0.35, rng);
      trees.addGeo(new THREE.IcosahedronGeometry(1.4 * s, 0), mat(x + 0.9 * s, y + 2.9 * s, z - 0.5 * s, rng() * 6, 1.1, 0.8, 1), PAL.leaf[Math.floor(rng() * 4)], 0.25, rng);
      addCollCyl(x, z, 0.32 * s, y - 1, y + 3.5 * s);
    }
    // ---------------- prédios ----------------
    var GRADE = ['#2b2b2b', '#f4f1e8', '#3a4a5a'], PORTA = ['#7a3a1e', '#2f5a7a', '#3f6b4a', '#8a3a2e', '#e2dcc8', '#4a3a2a', '#b8902c'], TELHA = ['#b5553a', '#a3462f', '#bf6a45', '#9c4a34'];
    function house(b) {
      var c = Math.cos(b.yaw), s = Math.sin(b.yaw), ry = -b.yaw, w = b.w, d = b.d, f = b.f || -1;
      if (b.k === 'mall' || b.k === 'super') { // fachada virada para a avenida mais próxima
        var best = [1e9, f]; [-1, 1].forEach(function (sg) { var fx0 = b.x - s * sg * d / 2, fz0 = b.z + c * sg * d / 2; D.roads.forEach(function (r) { if (r.k !== 'A' && r.k !== 'R') return; for (var i = 0; i < r.p.length; i += 2) { var dd = Math.hypot(r.p[i] - fx0, r.p[i + 1] - fz0) + (r.k === 'A' ? 0 : 25); if (dd < best[0]) best = [dd, sg]; } }); }); f = best[1];
      }
      var fy = gy(b.x, b.z) + 0.14, H0 = b.h * (b.fl === 2 ? 1.85 : 1), col = b.col, big = b.k === 'mall' || b.k === 'super' || b.k === 'galpao' || b.k === 'gov' || b.k === 'escola' || b.k === 'igreja';
      function P(lx, lz) { return [b.x + c * lx - s * lz, b.z + s * lx + c * lz]; }
      function bx(lx, y, lz, sx, sy, sz, cl, B) { var q = P(lx, lz); (B || props).addGeo(BOX, mat(q[0], y + sy / 2, q[1], ry, sx, sy, sz), cl); }
      function coll(lx0, lz0, lx1, lz1, y0, y1, kd) { // retângulo local -> caixas pequenas alinhadas (paredes tortas)
        var lw = lx1 - lx0, ld = lz1 - lz0, n = Math.max(1, Math.ceil(Math.max(lw, ld) / 0.7)), along = lw >= ld;
        for (var i = 0; i < n; i++) {
          var a0 = along ? lx0 + lw * i / n : lx0, a1 = along ? lx0 + lw * (i + 1) / n : lx1, b0 = along ? lz0 : lz0 + ld * i / n, b1 = along ? lz1 : lz0 + ld * (i + 1) / n;
          var p1 = P(a0, b0), p2 = P(a1, b0), p3 = P(a1, b1), p4 = P(a0, b1);
          addCollBox(Math.min(p1[0], p2[0], p3[0], p4[0]), y0, Math.min(p1[1], p2[1], p3[1], p4[1]), Math.max(p1[0], p2[0], p3[0], p4[0]), y1, Math.max(p1[1], p2[1], p3[1], p4[1]), kd || 2);
        }
      }
      // base
      bx(0, fy - 0.5, 0, w + 0.3, 0.5, d + 0.3, PAL.base);
      var TH2 = 0.28, fz = f * d / 2;
      var open = true, fwide = big ? Math.min(w * 0.45, 6) : b.k === 'loja' ? Math.min(w - 1.6, 3.6) : 1.1;
      var winC = big ? '#6f8fa0' : GRADE[Math.floor(rng() * GRADE.length)], doorC = PORTA[Math.floor(rng() * PORTA.length)];
      // paredes: frente (com porta/vitrine), fundos, lados
      function wallX(lz, lx0, lx1, openings, hh) { // parede ao longo de x local, na linha lz
        var cuts = [lx0]; openings.forEach(function (o) { cuts.push(o[0], o[1]); }); cuts.push(lx1);
        for (var i = 0; i < cuts.length - 1; i += 2) { var a = cuts[i], e = cuts[i + 1]; if (e - a > 0.02) { bx((a + e) / 2, fy, lz, e - a, hh, TH2, col); coll(a, lz - TH2 / 2, e, lz + TH2 / 2, fy, fy + hh); } }
        openings.forEach(function (o) { var mw = o[1] - o[0], mx = (o[0] + o[1]) / 2; if (o[2] > 0.05) { bx(mx, fy, lz, mw, o[2], TH2, col); coll(o[0], lz - TH2 / 2, o[1], lz + TH2 / 2, fy, fy + o[2]); } if (o[3] < hh - 0.05) { bx(mx, fy + o[3], lz, mw, hh - o[3], TH2, col); coll(o[0], lz - TH2 / 2, o[1], lz + TH2 / 2, fy + o[3], fy + hh); } });
      }
      function wallZ(lx, lz0, lz1, openings, hh) {
        var cuts = [lz0]; openings.forEach(function (o) { cuts.push(o[0], o[1]); }); cuts.push(lz1);
        for (var i = 0; i < cuts.length - 1; i += 2) { var a = cuts[i], e = cuts[i + 1]; if (e - a > 0.02) { bx(lx, fy, (a + e) / 2, TH2, hh, e - a, col); coll(lx - TH2 / 2, a, lx + TH2 / 2, e, fy, fy + hh); } }
        openings.forEach(function (o) { var mw = o[1] - o[0], mz = (o[0] + o[1]) / 2; if (o[2] > 0.05) { bx(lx, fy, mz, TH2, o[2], mw, col); coll(lx - TH2 / 2, o[0], lx + TH2 / 2, o[1], fy, fy + o[2]); } if (o[3] < hh - 0.05) { bx(lx, fy + o[3], mz, TH2, hh - o[3], mw, col); coll(lx - TH2 / 2, o[0], lx + TH2 / 2, o[1], fy + o[3], fy + hh); } });
      }
      var hw = w / 2 - TH2 / 2, hd = d / 2 - TH2 / 2;
      if (open) {
        var fo = [[-fwide / 2, fwide / 2, 0, big ? 3.2 : 2.3]];
        if (!big && b.k !== 'loja' && w > 5.5) fo.push([w / 2 - 2.0, w / 2 - 0.8, 1.0, 2.1]); // janela da frente
        if (big) for (var wx2 = -w / 2 + 2; wx2 < w / 2 - 2; wx2 += 4) if (Math.abs(wx2) > fwide / 2 + 1.2) fo.push([wx2 - 1, wx2 + 1, 1.0, 2.6]);
        wallX(f * hd, -w / 2, w / 2, fo.sort(function (a, b2) { return a[0] - b2[0]; }), H0);
        wallX(-f * hd, -w / 2, w / 2, [[-0.6, 0.6, 1.1, 2.0]], H0);
        var so = big ? [[-1.5, 1.5, 0, 3.0]] : [];
        wallZ(-hw, -d / 2 + TH2, d / 2 - TH2, so, H0); wallZ(hw, -d / 2 + TH2, d / 2 - TH2, big ? so : [], H0);
        // piso e teto
        bx(0, fy - 0.02, 0, w - 0.3, 0.04, d - 0.3, big ? '#d9d4c7' : ['#b98a5a', '#cfc6b0', '#a8735a', '#d6cfbd'][Math.floor(rng() * 4)]);
        bx(0, fy + H0, 0, w + 0.1, 0.18, d + 0.1, b.roof === 'telha' ? '#e9e2d2' : '#b9b3a6');
        // móveis e itens
        var lc = big ? 3 + Math.floor(w * d / 120) : 1 + (rng() < 0.5 ? 1 : 0);
        for (var li = 0; li < lc; li++) { var q = P((rng() - 0.5) * (w - 2.4), (rng() - 0.5) * (d - 2.4)); World.lootSpots.push([q[0], q[1]]); }
        if (b.k === 'super' || b.k === 'mall' || b.k === 'galpao') { // gôndolas (abrigo)
          for (var gx = -w / 2 + 3; gx < w / 2 - 2.5; gx += 3.4) { if (Math.abs(gx) < fwide / 2 + 0.6 && b.k === 'mall') continue; var glen = d - 6; if (glen < 2) continue; bx(gx, fy, -f * 0.6, 0.9, 1.6, glen, b.k === 'mall' ? '#d0c8b8' : '#e4e0d6'); coll(gx - 0.45, -f * 0.6 - glen / 2, gx + 0.45, -f * 0.6 + glen / 2, fy, fy + 1.6, 6); for (var sh = 1; sh < 4; sh++) bx(gx, fy + sh * 0.42, -f * 0.6, 0.95, 0.05, glen + 0.02, ['#d94a3a', '#e8c23a', '#3a8ad9', '#4aa84a'][(sh + Math.floor(gx)) & 3], detail); }
          if (b.k === 'mall') for (var sx = -w / 2 + 4; sx < w / 2 - 3; sx += 7) { bx(sx, fy, -f * (d / 2 - 1.2), 5.5, 3.2, 0.2, ['#e8735a', '#5aa9e6', '#f2c14e', '#7bc47f', '#c98bdb'][Math.floor(rng() * 5)]); }
        } else if (b.k === 'loja') { var bc = P(0, -f * (d / 2 - 1.6)); bx(0, fy, -f * (d / 2 - 1.6), Math.min(w - 1.5, 3.2), 1.05, 0.7, '#8a6a44'); coll(-Math.min(w - 1.5, 3.2) / 2, -f * (d / 2 - 1.6) - 0.35, Math.min(w - 1.5, 3.2) / 2, -f * (d / 2 - 1.6) + 0.35, fy, fy + 1.05, 6); }
        else { // casa: mesa, sofá e cama
          bx(-w / 4, fy, 0, 1.2, 0.75, 0.8, '#7a5634'); coll(-w / 4 - 0.6, -0.4, -w / 4 + 0.6, 0.4, fy, fy + 0.78, 6);
          if (w > 5.5) { bx(w / 2 - 1.0, fy, -f * (d / 2 - 1.4), 1.0, 0.5, 1.9, '#dcd6c6'); coll(w / 2 - 1.5, -f * (d / 2 - 1.4) - 0.95, w / 2 - 0.5, -f * (d / 2 - 1.4) + 0.95, fy, fy + 0.5, 6); }
          bx(-w / 2 + 0.7, fy, -f * (d / 2 - 0.6), 0.7, 1.8, 0.7, '#e6e3da'); coll(-w / 2 + 0.35, -f * (d / 2 - 0.6) - 0.35, -w / 2 + 1.05, -f * (d / 2 - 0.6) + 0.35, fy, fy + 1.8, 6);
        }
        var hq = P(0, 0); World.houses.push({ x0: hq[0] - w / 2, z0: hq[1] - d / 2, w: w, d: d, yaw: b.yaw, cx: b.x, cz: b.z, col: col, fy: fy, city: 1 });
      } else {
        // fechada: bloco com fachada desenhada (portão, janelas com grade)
        bx(0, fy, 0, w, H0, d, col);
        coll(-w / 2, -d / 2, w / 2, -d / 2 + 0.5, fy, fy + H0); coll(-w / 2, d / 2 - 0.5, w / 2, d / 2, fy, fy + H0); coll(-w / 2, -d / 2 + 0.5, -w / 2 + 0.5, d / 2 - 0.5, fy, fy + H0); coll(w / 2 - 0.5, -d / 2 + 0.5, w / 2, d / 2 - 0.5, fy, fy + H0);
        var ff = f * (d / 2 + 0.03);
        bx(-w / 2 + 1.2, fy, ff, 1.0, 2.1, 0.08, doorC);
        bx(-w / 2 + 1.2, fy + 2.1, ff, 1.25, 0.12, 0.1, tint(col, 0.75));
        if (w > 4.8) { bx(w / 2 - 1.8, fy + 1.0, ff, 1.5, 1.1, 0.06, '#33414a'); for (var gr = 0; gr < 4; gr++) bx(w / 2 - 2.4 + gr * 0.4, fy + 1.0, f * (d / 2 + 0.07), 0.05, 1.1, 0.04, winC, detail); bx(w / 2 - 1.8, fy + 0.95, f * (d / 2 + 0.08), 1.7, 0.08, 0.16, '#efe6d2'); }
        if (b.fl === 2) { bx(0, fy + b.h + 0.9, f * (d / 2 + 0.05), w * 0.6, 1.1, 0.06, '#33414a'); bx(0, fy + b.h, f * (d / 2 + 0.55), w * 0.7, 0.12, 1.1, '#cfc6b0'); bx(0, fy + b.h + 0.12, f * (d / 2 + 1.05), w * 0.7, 0.9, 0.05, '#2b2b2b', detail); }
        var hq2 = P(0, 0); World.houses.push({ x0: hq2[0] - w / 2, z0: hq2[1] - d / 2, w: w, d: d, yaw: b.yaw, cx: b.x, cz: b.z, col: col, fy: fy, city: 1, closed: 1 });
      }
      // rodapé e friso
      bx(0, fy, f * (d / 2 + 0.02), w + 0.04, 0.45, 0.06, tint(col, 0.72));
      // telhado
      if (b.roof === 'telha' && !big) {
        var rh = 1.3, sl = Math.atan2(rh, d / 2), rl = Math.hypot(rh, d / 2) + 0.35, tc = TELHA[Math.floor(rng() * TELHA.length)];
        [-1, 1].forEach(function (sg) { var q = P(0, sg * d / 4); props.addGeo(BOX, matYXZ(q[0], fy + H0 + rh / 2 + 0.05, q[1], ry, sg * sl, w + 0.5, 0.12, rl), tc); });
        // telhado firme: faixas em degrau seguindo a inclinação (quem cai de paraquedas pousa em cima e não atravessa)
        [-1, 1].forEach(function (sg) { for (var rk = 0; rk < 6; rk++) { var za = sg * d / 2 * rk / 6, zb = sg * d / 2 * (rk + 1) / 6, top = fy + H0 + 0.12 + rh * (1 - (rk + 0.5) / 6); coll(-w / 2, Math.min(za, zb), w / 2, Math.max(za, zb), top - 0.35, top, 3); } });
        // empenas
        [-1, 1].forEach(function (sg) { var tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -d / 2, 0, 0, d / 2, 0, rh, 0, 0, 0, d / 2, 0, 0, -d / 2, 0, rh, 0], 3)); var q = P(sg * (w / 2 - 0.05), 0); props.addGeo(tri, mat(q[0], fy + H0, q[1], ry), col); });
      } else {
        // laje com platibanda (comum no Ceará)
        var ph = big ? 1.0 : 0.7;
        bx(0, fy + H0, f * (d / 2 - 0.1), w + 0.1, ph, 0.22, tint(col, 1.04)); bx(0, fy + H0, -f * (d / 2 - 0.1), w + 0.1, ph * 0.6, 0.2, col);
        bx(-w / 2 + 0.1, fy + H0, 0, 0.2, ph * 0.6, d, col); bx(w / 2 - 0.1, fy + H0, 0, 0.2, ph * 0.6, d, col);
        bx(0, fy + H0 + ph, f * (d / 2 - 0.1), w + 0.2, 0.1, 0.3, tint(col, 0.8));
        if (!open) bx(0, fy + H0 - 0.02, 0, w - 0.4, 0.1, d - 0.4, '#9c968a');
        coll(-w / 2 + 0.25, -d / 2 + 0.25, w / 2 - 0.25, d / 2 - 0.25, fy + H0 - 0.1, fy + H0 + 0.1, 3); // laje firme: dá para pousar e andar em cima
        if (big || b.k === 'loja') { // cabo de subida nos grandes
          if (big) { var cq = P(-f * 0 + (w / 2 - 1.2), f * (d / 2 + 0.6)), iq = P(w / 2 - 1.2, f * (d / 2 - 1.2)); World.cables.push({ x: cq[0], z: cq[1], y0: gy(cq[0], cq[1]), y1: fy + H0 + 0.9, tx: iq[0], tz: iq[1], ty: fy + H0 + 0.1 }); props.addGeo(new THREE.CylinderGeometry(0.04, 0.04, H0 + 1.2, 4), mat(cq[0], fy + (H0 + 1.2) / 2, cq[1]), '#3a3a36'); bx(w / 2 - 1.2, gy(cq[0], cq[1]), f * (d / 2 + 0.6), 0.8, 0.05, 0.8, '#d8b03a'); var rq = P(w / 2 - 1.2, -f * 0); World.lootSpots.push([iq[0], iq[1], fy + H0 + 0.1, 1]); }
        }
      }
      // comércio: toldo e letreiro
      if (b.k !== 'casa' || b.n) {
        var sgb = SIGN[b.k] || SIGN.loja; if (/Padaria|Panificadora/.test(b.n || '')) sgb = SIGN.padaria;
        if (!big) { // toldo listrado inclinado
          var aw = Math.min(w - 0.4, fwide + 1.6), ns = Math.max(2, Math.round(aw / 0.9)), sw0 = aw / ns, c2 = b.k === 'loja' ? [['#c8272d', '#2f7d3a', '#1d6fb8', '#e07a1f', '#7a3fa0', '#d4a017'][Math.floor(rng() * 6)], '#f4efe2'] : [sgb[0], '#f4efe2'];
          for (var si = 0; si < ns; si++) { var q0 = P(-aw / 2 + sw0 * (si + 0.5), f * (d / 2 + 0.55)); props.addGeo(BOX, matYXZ(q0[0], fy + 2.62, q0[1], ry + (f > 0 ? 0 : Math.PI), -0.32, sw0 + 0.01, 0.08, 1.2), c2[si % 2]); }
          bx(0, fy + 2.22, f * (d / 2 + 1.12), aw, 0.24, 0.04, c2[1], detail);
        }
        if (b.n && b.k !== 'mall') World.signs.push({ x: P(0, f * (d / 2 + 0.16))[0], z: P(0, f * (d / 2 + 0.16))[1], y: fy + H0 - (big ? 0.2 : 0.05), ry: ry + (f > 0 ? 0 : Math.PI), w: Math.min(w - 0.6, big ? 14 : 5.6), h: big ? 1.6 : 0.8, t: b.n, bg: sgb[0], fg: sgb[1] });
      }
      cityDetails(b, { P: P, bx: bx, coll: coll, fy: fy, H0: H0, f: f, w: w, d: d, col: col, open: open, fwide: fwide, big: big, ry: ry, sgb: sgb || SIGN.loja });
    }
    function cityDetails(b, o) {
      var P = o.P, bx = o.bx, coll = o.coll, fy = o.fy, H0 = o.H0, f = o.f, w = o.w, d = o.d, col = o.col, ff = f * (d / 2 + 0.06), GL = '#5f8fae', GLD = '#3d6582', MET = '#3a3f44';
      if (b.k === 'mall') {
        // fachada: faixa de vidro no térreo, revestimento azul em cima com friso laranja, entrada com marquise, letreiro grande
        var gw = w - 1.2, fw2 = o.fwide;
        [[-gw / 2, -fw2 / 2 - 0.3], [fw2 / 2 + 0.3, gw / 2]].forEach(function (seg) { var a = seg[0], e = seg[1]; if (e - a < 1) return;
          bx((a + e) / 2, fy + 0.5, ff, e - a, 2.6, 0.08, GL);
          for (var mx = a; mx <= e + 0.01; mx += 2) bx(mx, fy + 0.5, f * (d / 2 + 0.11), 0.1, 2.6, 0.06, MET, detail);
          bx((a + e) / 2, fy + 1.75, f * (d / 2 + 0.11), e - a, 0.08, 0.06, MET, detail); });
        bx(0, fy + 0.4, ff, gw, 0.12, 0.1, '#d6d0c2');
        bx(0, fy + H0 - 2.4, f * (d / 2 + 0.09), w + 0.1, 2.4, 0.1, '#1d6fb8');
        bx(0, fy + H0 - 2.7, f * (d / 2 + 0.12), w + 0.1, 0.3, 0.1, '#f28c28');
        bx(0, fy + H0 + 0.95, f * (d / 2 - 0.1), w * 0.55, 1.7, 0.25, '#1d6fb8'); // frontão acima da platibanda (letreiro)
        // marquise da entrada com colunas e portas de vidro
        var mw = fw2 + 4, md = 4;
        bx(0, fy - 0.1, f * (d / 2 + 4.5), w * 0.9, 0.14, 9, '#bdb6a6', flatB); // calçadão em frente
        for (var pl = -1; pl <= 1; pl += 2) { var pq = mw / 2 + 3.5; bx(pl * pq, fy, f * (d / 2 + 6.5), 2.2, 0.55, 1.1, '#9a8f7a'); coll(pl * pq - 1.1, f * (d / 2 + 6.5) - 0.55, pl * pq + 1.1, f * (d / 2 + 6.5) + 0.55, fy, fy + 0.55, 6); var tq2 = P(pl * pq, f * (d / 2 + 6.5)); trees.addGeo(new THREE.IcosahedronGeometry(0.75, 0), mat(tq2[0], fy + 1.0, tq2[1], 0, 1.4, 0.7, 0.7), '#5f9a35'); }
        bx(0, fy + 3.5, f * (d / 2 + md / 2), mw, 0.35, md, '#e9e3d4'); bx(0, fy + 3.85, f * (d / 2 + md - 0.1), mw, 0.45, 0.2, '#f28c28');
        coll(-mw / 2, f > 0 ? d / 2 : -d / 2 - md, mw / 2, f > 0 ? d / 2 + md : -d / 2, fy + 3.45, fy + 3.9, 3);
        [-1, 1].forEach(function (sg) { var q = P(sg * (mw / 2 - 0.4), f * (d / 2 + md - 0.5)); props.addGeo(new THREE.CylinderGeometry(0.28, 0.28, 3.5, 8), mat(q[0], fy + 1.75, q[1]), '#d9d3c4'); addCollCyl(q[0], q[1], 0.3, fy, fy + 3.5); });
        for (var dx = -fw2 / 2; dx <= fw2 / 2 + 0.01; dx += fw2 / 4) bx(dx, fy, f * (d / 2 + 0.1), 0.08, 3.1, 0.06, MET, detail);
        bx(0, fy + 3.05, f * (d / 2 + 0.1), fw2, 0.12, 0.06, MET, detail);
        World.signs.push({ x: P(0, f * (d / 2 + 0.22))[0], z: P(0, f * (d / 2 + 0.22))[1], y: fy + H0 - 2.25, ry: o.ry + (f > 0 ? 0 : Math.PI), w: Math.min(w * 0.55, 20), h: 2.0, t: b.n || 'Xópin', bg: '#1d6fb8', fg: '#ffffff' });
        World.signs.push({ x: P(0, f * (d / 2 + 0.16))[0], z: P(0, f * (d / 2 + 0.16))[1], y: fy + H0 + 1.0, ry: o.ry + (f > 0 ? 0 : Math.PI), w: w * 0.5, h: 1.5, t: (b.n || 'Xópin').toUpperCase(), bg: '#1d6fb8', fg: '#ffd34a' });
        // vidros nas laterais e máquinas de ar no telhado
        [-1, 1].forEach(function (sg) { for (var lz = -d / 2 + 3; lz < d / 2 - 3; lz += 4.5) { var q = P(sg * (w / 2 + 0.06), lz); props.addGeo(BOX, mat(q[0], fy + 2.6, q[1], o.ry, 0.06, 1.3, 2.8), GLD); } });
        for (var ac = 0; ac < 6; ac++) { var ax = (rng() - 0.5) * (w - 8), az = (rng() - 0.5) * (d - 8); bx(ax, fy + H0 + 0.1, az, 1.8, 1.1, 1.3, '#c9c6bd'); bx(ax, fy + H0 + 1.2, az, 1.0, 0.06, 1.0, '#6f6f6a', detail); }
        return;
      }
      if (b.k === 'super' || b.k === 'galpao') {
        bx(0, fy + H0 - 1.2, f * (d / 2 + 0.09), w + 0.1, 1.2, 0.1, o.sgb[0]);
        for (var vx = -w / 2 + 2; vx < w / 2 - 2; vx += 3) if (Math.abs(vx) > o.fwide / 2 + 0.8) bx(vx, fy + 0.6, ff, 2.2, 1.9, 0.06, GL);
        bx(0, fy + 3.4, f * (d / 2 + 1.2), o.fwide + 2, 0.22, 2.4, '#e9e3d4');
        return;
      }
      if (b.k !== 'casa') { // lojas: porta de enrolar recolhida, vitrine, placa de rua
        if (o.open) { bx(0, fy + 2.3, f * (d / 2 + 0.12), Math.min(o.fwide + 0.3, w - 0.4), 0.42, 0.22, '#9aa0a2'); for (var rl = 0; rl < 3; rl++) bx(0, fy + 2.36 + rl * 0.12, f * (d / 2 + 0.24), Math.min(o.fwide + 0.3, w - 0.4), 0.03, 0.02, '#6f7476', detail); }
        if (w > o.fwide + 2.2) [-1, 1].forEach(function (sg) { var vw = (w - o.fwide) / 2 - 0.8; if (vw > 0.6) bx(sg * (o.fwide / 2 + 0.4 + vw / 2), fy + 0.7, ff, vw, 1.4, 0.06, GL); });
        if (b.fl === 2) for (var wx = -w / 2 + 1.2; wx < w / 2 - 0.8; wx += 2.2) bx(wx, fy + b.h + 0.7, ff, 1.1, 1.1, 0.06, '#33414a');
        return;
      }
      // muro baixo com portão quando há recuo até a calçada (comum nas casas de Aquiraz)
      var mq = P(0, f * (d / 2 + 1.5));
      if (!onRoad(mq[0], mq[1], 1.9) && !onRoad(P(-w / 2, f * (d / 2 + 1.5))[0], P(-w / 2, f * (d / 2 + 1.5))[1], 1.9) && !onRoad(P(w / 2, f * (d / 2 + 1.5))[0], P(w / 2, f * (d / 2 + 1.5))[1], 1.9)) {
        var mz = f * (d / 2 + 1.3), mh = 1.25, mc = tint(col, 0.92), gx0 = o.open ? -0.8 : -w / 2 + 0.55, gx1 = o.open ? 0.8 : -w / 2 + 1.95;
        [[-w / 2, gx0], [gx1, w / 2]].forEach(function (sg2) { if (sg2[1] - sg2[0] < 0.2) return; bx((sg2[0] + sg2[1]) / 2, fy, mz, sg2[1] - sg2[0], mh, 0.16, mc); bx((sg2[0] + sg2[1]) / 2, fy + mh, mz, sg2[1] - sg2[0] + 0.04, 0.08, 0.24, '#e8e2d0', detail); coll(sg2[0], mz - 0.08, sg2[1], mz + 0.08, fy, fy + mh); });
        [-1, 1].forEach(function (sg3) { var lzm = f * (d / 2 + 0.65); bx(sg3 * (w / 2 - 0.08), fy, lzm, 0.16, mh, 1.3, mc); coll(sg3 * (w / 2 - 0.08) - 0.08, lzm - 0.65, sg3 * (w / 2 - 0.08) + 0.08, lzm + 0.65, fy, fy + mh); });
        [gx0, gx1].forEach(function (px2) { bx(px2, fy, mz, 0.3, mh + 0.25, 0.3, tint(col, 0.8)); }); // pilares do portão
        bx(gx0 + 0.45, fy + 0.05, mz + f * 0.35, 0.05, 1.15, 0.7, '#2b2b2b', detail); // folha do portão aberta
        bx(0, fy - 0.02, f * (d / 2 + 0.65), w - 0.2, 0.06, 1.25, '#b9b2a2'); // piso do recuo
      }
      // casas: barrado pintado, moldura nas janelas, número, ar-condicionado, caixa d'água e antena
      var bar2 = ['#7a5634', '#4f6a7a', '#8a3a2e', '#3f6b4a', '#b0a58a', '#5a4a6a'][Math.floor(rng() * 6)];
      bx(0, fy + 0.45, f * (d / 2 + 0.035), w + 0.02, 0.6, 0.05, bar2);
      if (!o.open && w > 4.8) bx(w / 2 - 1.8, fy + 2.15, f * (d / 2 + 0.09), 1.8, 0.14, 0.12, tint(col, 0.8));
      bx(-w / 2 + 1.95, fy + 1.9, f * (d / 2 + 0.07), 0.28, 0.2, 0.03, '#2a3a5a', detail);
      if (rng() < 0.55) { var acx = (rng() < 0.5 ? -1 : 1) * (w / 2 - 0.9); bx(acx, fy + 2.3, f * (d / 2 + 0.25), 0.8, 0.5, 0.4, '#ecebe6', detail); }
      if (b.roof !== 'telha') {
        var tq = P((rng() - 0.5) * (w - 2), -f * (d / 2 - 1.4));
        props.addGeo(new THREE.CylinderGeometry(0.55, 0.5, 0.9, 8), mat(tq[0], fy + H0 + 0.55, tq[1]), rng() < 0.6 ? '#2f6db0' : '#e8e4da');
        if (rng() < 0.5) { var aq = P(w / 2 - 0.8, 0); detail.addGeo(new THREE.CylinderGeometry(0.02, 0.02, 1.8, 3), mat(aq[0], fy + H0 + 0.9, aq[1]), '#888'); detail.addGeo(BOX, mat(aq[0], fy + H0 + 1.6, aq[1], o.ry, 0.9, 0.03, 0.03), '#888'); }
      }
    }
    var SIGN = { super: ['#c8272d', '#ffffff'], mall: ['#1d6fb8', '#ffffff'], farmacia: ['#d81e2a', '#ffffff'], banco: ['#1c3f94', '#ffe14a'], loja: ['#2b2b2b', '#ffd34a'], gov: ['#2f6b3a', '#ffffff'], padaria: ['#7a4a22', '#ffe7b0'], galpao: ['#5a4a3a', '#ffffff'], escola: ['#2f5a9a', '#ffffff'], igreja: ['#6b4a2c', '#fff2cf'] };
    D.blds.forEach(house);
    // ---------------- praças, árvores nos quintais, postes ----------------
    function free(x, z, r) { var bx0 = boxesAtSlow(x, z, r); return !bx0; }
    function boxesAtSlow(x, z, r) { for (var i = 0; i < World.boxes.length; i++) { var b = World.boxes[i]; if (b.x1 > x - r && b.x0 < x + r && b.z1 > z - r && b.z0 < z + r) return true; } for (var j = 0; j < World.cyls.length; j++) { var c2 = World.cyls[j]; if (Math.hypot(c2.x - x, c2.z - z) < c2.r + r) return true; } return false; }
    function kindAt(x, z) { var i = clamp(Math.round(x / STEP), 0, N - 1), j = clamp(Math.round(z / STEP), 0, N - 1); return World.cityKind[i + j * N]; }
    D.parks.forEach(function (P0) {
      var x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (var i = 0; i < P0.length; i += 2) { x0 = Math.min(x0, P0[i]); x1 = Math.max(x1, P0[i]); z0 = Math.min(z0, P0[i + 1]); z1 = Math.max(z1, P0[i + 1]); }
      var n = Math.round((x1 - x0) * (z1 - z0) / 70);
      for (var k = 0; k < n * 3 && n > 0; k++) { var x = x0 + rng() * (x1 - x0), z = z0 + rng() * (z1 - z0); if (!pip(x, z, P0) || kindAt(x, z) === 1 || boxesAtSlow(x, z, 1.2)) continue; if (rng() < 0.55) palm(x, z); else cajueiro(x, z); n--; if (n <= 0) break; }
      for (var bq = 0; bq < 3; bq++) { var bxp = x0 + rng() * (x1 - x0), bzp = z0 + rng() * (z1 - z0); if (!pip(bxp, bzp, P0) || boxesAtSlow(bxp, bzp, 1.2)) continue; var yb = gy(bxp, bzp), ra = rng() * 3; props.addGeo(BOX, mat(bxp, yb + 0.45, bzp, ra, 1.6, 0.08, 0.5), '#8a6640'); props.addGeo(BOX, mat(bxp, yb + 0.2, bzp, ra, 1.4, 0.4, 0.12), '#5a5a55'); addCollBox(bxp - 0.8, yb, bzp - 0.8, bxp + 0.8, yb + 0.5, bzp + 0.8, 6); }
    });
    var nt = 0, guard = 0;
    while (nt < 140 && guard++ < 4000) { // quintais e terrenos: coqueiros e cajueiros
      var x = 14 + rng() * (SIZE - 28), z = 14 + rng() * (SIZE - 28), kk = kindAt(x, z);
      if (kk !== 0 || boxesAtSlow(x, z, 1.6)) continue;
      if (rng() < 0.6) palm(x, z); else cajueiro(x, z); nt++;
    }
    // postes nas avenidas
    D.roads.forEach(function (r) {
      if (r.k !== 'A') return; var p = r.p, acc = 0;
      for (var i = 0; i < p.length - 2; i += 2) {
        var ax = p[i], az = p[i + 1], bxx = p[i + 2], bzz = p[i + 3], L = Math.hypot(bxx - ax, bzz - az); if (L < 0.5) continue; var ux = (bxx - ax) / L, uz = (bzz - az) / L;
        for (var t = (22 - acc) % 22; t < L; t += 22) { var sg = (Math.floor((acc + t) / 22) % 2) ? 1 : -1, px = ax + ux * t - uz * sg * (r.w / 2 + 0.9), pz = az + uz * t + ux * sg * (r.w / 2 + 0.9); if (boxesAtSlow(px, pz, 0.5) || onRoad(px, pz, 0.3)) continue; var yp = gy(px, pz); props.addGeo(new THREE.CylinderGeometry(0.08, 0.11, 6, 5), mat(px, yp + 3, pz), '#6f706a'); props.addGeo(BOX, mat(px + uz * sg * 0.7, yp + 6, pz - ux * sg * 0.7, Math.atan2(ux, uz), 0.16, 0.1, 1.5), '#6f706a'); props.addGeo(BOX, mat(px + uz * sg * 1.35, yp + 5.92, pz - ux * sg * 1.35, Math.atan2(ux, uz), 0.3, 0.1, 0.5), '#f4f0da'); addCollCyl(px, pz, 0.13, yp, yp + 6); }
        acc += L;
      }
    });
    function onRoad(x, z, m) { // dentro do asfalto de alguma rua (com margem)
      for (var ri = 0; ri < D.roads.length; ri++) { var r = D.roads[ri], p = r.p; for (var i = 0; i < p.length - 2; i += 2) { var ax = p[i], az = p[i + 1], vx = p[i + 2] - ax, vz = p[i + 3] - az, L2 = vx * vx + vz * vz || 1, t = clamp(((x - ax) * vx + (z - az) * vz) / L2, 0, 1); if (Math.hypot(x - ax - vx * t, z - az - vz * t) < r.w / 2 + m) return true; } }
      return false;
    }
    // árvores de calçada (oitizeiros), postes de luz nas ruas e pontos de ônibus na avenida
    var stops = 0, stopPts = [];
    function stopNear(x, z) { for (var i = 0; i < stopPts.length; i++) if (Math.hypot(stopPts[i][0] - x, stopPts[i][1] - z) < 55) return true; return false; }
    D.roads.forEach(function (r, ri) {
      if (r.k !== 'A' && r.k !== 'R') return; var p = r.p, acc = 0, step2 = r.k === 'A' ? 15 : 19;
      for (var i = 0; i < p.length - 2; i += 2) {
        var ax = p[i], az = p[i + 1], bxx = p[i + 2], bzz = p[i + 3], L = Math.hypot(bxx - ax, bzz - az); if (L < 0.5) continue; var ux = (bxx - ax) / L, uz = (bzz - az) / L;
        for (var t = (step2 - acc % step2) % step2 + 4; t < L - 2; t += step2) {
          var sg = ((Math.floor((acc + t) / step2) + ri) % 2) ? 1 : -1, off = r.w / 2 + 1.25, px = ax + ux * t - uz * sg * off, pz = az + uz * t + ux * sg * off;
          if (px < 6 || pz < 6 || px > SIZE - 6 || pz > SIZE - 6 || boxesAtSlow(px, pz, 0.35) || onRoad(px, pz, 0.5)) continue;
          var yp = gy(px, pz), sc = 0.8 + rng() * 0.35;
          if (r.k === 'A' && stops < 4 && (acc + t) > 20 && !stopNear(px, pz) && !boxesAtSlow(px - uz * sg * 0.7, pz + ux * sg * 0.7, 0.9)) { // ponto de ônibus
            stopPts.push([px, pz]);
            var ang2 = Math.atan2(ux, uz), bq = function (lx, ly, lz, sx, sy, sz, cl, B) { (B || props).addGeo(BOX, mat(px + uz * lx * -sg + ux * lz, yp + ly, pz + ux * lx * sg + uz * lz, ang2, sx, sy, sz), cl); };
            bq(0.55, 2.45, 0, 1.6, 0.1, 3.2, '#2f6b3a'); bq(0.95, 1.3, 0, 0.06, 1.9, 3.0, '#8fb7c9'); bq(0.5, 0.45, 0, 0.45, 0.08, 2.6, '#8a6640');
            [-1.45, 1.45].forEach(function (lz) { bq(0.95, 1.2, lz, 0.1, 2.5, 0.1, '#3a3f44', detail); });
            World.signs.push({ x: px + ux * 1.7, y: yp + 2.35, z: pz + uz * 1.7, ry: ang2 + Math.PI / 2, w: 1.4, h: 0.5, t: 'ÔNIBUS', bg: '#2f6b3a', fg: '#ffffff', both: true });
            addCollBox(Math.min(px - 0.6, px + 0.6), yp, Math.min(pz - 0.6, pz + 0.6), Math.max(px - 0.6, px + 0.6), yp + 2.5, Math.max(pz - 0.6, pz + 0.6), 2); stops++; continue;
          }
          trees.addGeo(new THREE.CylinderGeometry(0.14 * sc, 0.2 * sc, 2.2 * sc, 6), mat(px, yp + 1.1 * sc, pz), '#6b4a2e');
          trees.addGeo(new THREE.IcosahedronGeometry(1.55 * sc, 1), mat(px, yp + 3.0 * sc, pz, rng() * 6, 1.1, 0.85, 1.1), PAL.leaf[Math.floor(rng() * 4)], 0.25, rng);
          detail.addGeo(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 8), mat(px, yp + 0.18, pz), '#d8d2c2');
          addCollCyl(px, pz, 0.22 * sc, yp - 1, yp + 3.5 * sc);
        }
        acc += L;
      }
    });
    // postes de concreto com fiação nas ruas (lado alternado por rua)
    D.roads.forEach(function (r, ri) {
      if (r.k !== 'R') return; var p = r.p, sg = ri % 2 ? 1 : -1, off = r.w / 2 + 0.55, prev = null, acc = 0;
      for (var i = 0; i < p.length - 2; i += 2) {
        var ax = p[i], az = p[i + 1], L = Math.hypot(p[i + 2] - ax, p[i + 3] - az); if (L < 0.5) continue; var ux = (p[i + 2] - ax) / L, uz = (p[i + 3] - az) / L;
        for (var t = (24 - acc % 24) % 24; t < L; t += 24) {
          var px = ax + ux * t - uz * sg * off, pz = az + uz * t + ux * sg * off; if (px < 4 || pz < 4 || px > SIZE - 4 || pz > SIZE - 4 || boxesAtSlow(px, pz, 0.2) || onRoad(px, pz, 0.15)) { prev = null; continue; }
          var yp = gy(px, pz); props.addGeo(BOX, mat(px, yp + 3.6, pz, Math.atan2(ux, uz), 0.22, 7.2, 0.22), '#a7a49b'); props.addGeo(BOX, mat(px, yp + 6.8, pz, Math.atan2(ux, uz), 1.4, 0.12, 0.12), '#8f8c84'); addCollCyl(px, pz, 0.16, yp, yp + 7.2);
          if (prev) [-0.6, 0, 0.6].forEach(function (k) { var x0 = prev[0] + -uz * sg * k, z0 = prev[1] + ux * sg * k, x1 = px + -uz * sg * k, z1 = pz + ux * sg * k, ll = Math.hypot(x1 - x0, z1 - z0); if (ll > 1 && ll < 30) detail.addGeo(BOX, mat((x0 + x1) / 2, (prev[2] + yp) / 2 + 6.75 - 0.25, (z0 + z1) / 2, Math.atan2(x1 - x0, z1 - z0), 0.03, 0.03, ll), '#2a2a2a'); });
          prev = [px, pz, yp];
        }
        acc += L;
      }
    });
    // itens nas calçadas e nas praças, e pontos de nascimento
    for (var ls = 0; ls < 60; ls++) { var lx = 16 + rng() * (SIZE - 32), lz = 16 + rng() * (SIZE - 32), k2 = kindAt(lx, lz); if ((k2 === 4 || k2 === 2 || k2 === 0) && !boxesAtSlow(lx, lz, 0.6)) World.lootSpots.push([lx, lz]); }
    World.spawns = [[40, 40], [216, 40], [40, 216], [216, 216]].map(function (s0) { for (var t = 0; t < 200; t++) { var x = s0[0] + (rng() - 0.5) * 50, z = s0[1] + (rng() - 0.5) * 50; if (!boxesAtSlow(x, z, 1.5)) return [x, z]; } return s0; });
  }
  World.isRoad = function (x, z) { var i = clamp(Math.round(x / STEP), 0, N - 1), j = clamp(Math.round(z / STEP), 0, N - 1); return !!World.road[i + j * N]; };
  World.Builder = Builder; World.mat = mat; World.BOX = BOX; World.hexRgb = hexRgb;
  // ---------------- cenário extra: móveis, carros destruídos, barricadas, arbustos ----------------
  // O que vira obstáculo (e abrigo) vai para "props" e tem colisão em todos os níveis de gráfico.
  // Os detalhes (pernas da mesa, livros, faróis, vidros, tufos de capim) vão para "detail": só do Médio para cima e só de perto.
  var detail = null;
  var openings = [];
  function decorate(rng) {
    if (!KEEPB) detail = new ChunkBuilder();
    var G = World.ground;
    function hit(x0, z0, x1, z1, y0, y1) {
      for (var i = 0; i < World.boxes.length; i++) { var b = World.boxes[i]; if (b.x1 > x0 && b.x0 < x1 && b.z1 > z0 && b.z0 < z1 && b.y1 > y0 && b.y0 < y1) return true; }
      for (var j = 0; j < World.cyls.length; j++) { var c = World.cyls[j]; if (c.x + c.r > x0 && c.x - c.r < x1 && c.z + c.r > z0 && c.z - c.r < z1 && c.y1 > y0 && c.y0 < y1) return true; }
      return false;
    }
    function solid(x, y, z, w, h, d, col, kind) { props.addGeo(BOX, mat(x, y + h / 2, z, 0, w, h, d), col); addCollBox(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, kind || 6); }
    function dbox(x, y, z, w, h, d, col, ry) { detail.addGeo(BOX, mat(x, y + h / 2, z, ry || 0, w, h, d), col); }
    // ---- móveis no térreo de cada casa ----
    var WOOD = ['#8a6640', '#7a5634', '#9b7447'], FAB = ['#6e4b3a', '#3f5a6e', '#5a6e3f', '#7a3f3f'];
    World.houses.forEach(function (h) {
      if (h.tunnel || h.w < 5.5 || h.d < 5) return;
      var cx = h.x0 + h.w / 2, cz = h.z0 + h.d / 2, gy = G(cx, cz), fy = h.fy !== undefined ? h.fy : World.floorAt(cx, cz, gy + 1.2);
      if (fy - gy > 1.5) fy = World.floorAt(cx, cz, gy + 0.8);
      var ix0 = h.x0 + 0.75, iz0 = h.z0 + 0.75, ix1 = h.x0 + h.w - 0.75, iz1 = h.z0 + h.d - 0.75;
      function tryPut(x, z, w, d, hh) { for (var oi = 0; oi < openings.length; oi++) { var o = openings[oi]; if (Math.max(Math.abs(o[0] - x) - w / 2, 0) < 1.4 && Math.max(Math.abs(o[1] - z) - d / 2, 0) < 1.4) return false; } var free = !hit(x - w / 2 - 0.05, z - d / 2 - 0.05, x + w / 2 + 0.05, z + d / 2 + 0.05, fy + 0.08, fy + Math.max(hh, 1.8)); return free; }
      var wood = WOOD[Math.floor(rng() * 3)], fab = FAB[Math.floor(rng() * 4)];
      // estante num canto
      var sx = ix0 + 0.5, sz = iz0 + 0.2;
      if (tryPut(sx, sz, 1.0, 0.4, 1.8)) { solid(sx, fy, sz, 1.0, 1.8, 0.4, wood); for (var sh = 1; sh < 4; sh++) { dbox(sx, fy + sh * 0.45, sz + 0.12, 0.92, 0.04, 0.18, '#5a4128'); for (var bk = 0; bk < 4; bk++) if (rng() < 0.7) dbox(sx - 0.35 + bk * 0.2 + rng() * 0.05, fy + sh * 0.45 + 0.04, sz + 0.12, 0.12, 0.26 + rng() * 0.1, 0.16, ['#a24a36', '#3f5a6e', '#d8c58f', '#5a6e3f'][bk]); } }
      // geladeira
      var gx = ix1 - 0.35, gz = iz0 + 0.35;
      if (tryPut(gx, gz, 0.7, 0.7, 1.8)) { solid(gx, fy, gz, 0.7, 1.8, 0.7, '#e6e3da'); dbox(gx - 0.2, fy + 0.9, gz + 0.36, 0.05, 0.5, 0.05, '#9a9a95'); dbox(gx, fy + 1.25, gz + 0.355, 0.66, 0.02, 0.02, '#b8b5ad'); }
      // sofá
      var fx = ix0 + 0.9, fz = iz1 - 0.4;
      if (tryPut(fx, fz, 1.8, 0.8, 0.8)) { solid(fx, fy, fz, 1.8, 0.45, 0.8, fab); props.addGeo(BOX, mat(fx, fy + 0.65, fz + 0.3, 0, 1.8, 0.45, 0.2), fab); dbox(fx - 0.82, fy + 0.45, fz, 0.18, 0.25, 0.8, fab); dbox(fx + 0.82, fy + 0.45, fz, 0.18, 0.25, 0.8, fab); dbox(fx - 0.42, fy + 0.45, fz - 0.05, 0.78, 0.1, 0.6, '#e2d7bd'); dbox(fx + 0.42, fy + 0.45, fz - 0.05, 0.78, 0.1, 0.6, '#d2c4a4'); }
      // cama
      var bx = ix1 - 0.55, bz = iz1 - 1.0;
      if (h.w > 6.5 && tryPut(bx, bz, 1.0, 2.0, 0.55)) { solid(bx, fy, bz, 1.0, 0.5, 2.0, wood); props.addGeo(BOX, mat(bx, fy + 0.55, bz + 0.1, 0, 0.96, 0.12, 1.75), '#dcd6c6'); dbox(bx, fy + 0.62, bz + 0.78, 0.7, 0.12, 0.32, '#f2eee4'); dbox(bx, fy + 0.62, bz - 0.25, 0.98, 0.08, 1.1, fab); dbox(bx, fy, bz + 1.0, 1.0, 0.9, 0.08, wood); }
      // mesa no meio com cadeiras (a mesa é baixa: dá para passar por cima)
      var tx = cx + (rng() - 0.5) * 0.6, tz = cz + (rng() - 0.5) * 0.6;
      if (tryPut(tx, tz, 1.3, 0.85, 0.8)) {
        props.addGeo(BOX, mat(tx, fy + 0.74, tz, 0, 1.3, 0.07, 0.85), wood); addCollBox(tx - 0.65, fy, tz - 0.42, tx + 0.65, fy + 0.78, tz + 0.42, 6);
        [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (c) { dbox(tx + c[0] * 0.56, fy, tz + c[1] * 0.34, 0.07, 0.72, 0.07, '#5a4128'); });
        [[-0.4, -0.7, 0], [0.4, 0.7, Math.PI]].forEach(function (c) { var chx = tx + c[0], chz = tz + c[1]; dbox(chx, fy + 0.42, chz, 0.42, 0.05, 0.42, wood); dbox(chx, fy, chz, 0.38, 0.42, 0.38, '#5a4128'); dbox(chx, fy + 0.45, chz + (c[2] ? -0.19 : 0.19), 0.42, 0.45, 0.05, wood); });
      }
      // tapete
      dbox(cx, fy + 0.005, cz, Math.min(2.4, h.w - 2), 0.01, Math.min(1.6, h.d - 2), ['#8f3f2f', '#3f5a6e', '#7a6a3a'][Math.floor(rng() * 3)]);
    });
    // ---- carros destruídos (abrigo de verdade) ----
    var CAR = ['#7a2a22', '#2f4a6a', '#6a6a60', '#3a3a33', '#8a7a3a', '#2e5a3a'];
    function wreck(x, z, alongX) {
      var y = G(x, z) - 0.05, w = alongX ? 3.9 : 1.75, d = alongX ? 1.75 : 3.9, col = CAR[Math.floor(rng() * CAR.length)], burnt = rng() < 0.4;
      if (hit(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y + 0.1, y + 1.6) || G(x, z) < WATER + 0.4) return false;
      var ry = alongX ? 0 : Math.PI / 2, ca = Math.cos(ry), sa = Math.sin(ry);
      var bodyC = burnt ? '#3a3732' : col;
      props.addGeo(BOX, mat(x, y + 0.62, z, ry, 3.9, 0.62, 1.75), bodyC);
      props.addGeo(BOX, mat(x - ca * 0.25, y + 1.2, z + sa * 0.25, ry + (rng() - 0.5) * 0.05, 2.0, 0.55, 1.55), bodyC);
      addCollBox(x - w / 2, y + 0.15, z - d / 2, x + w / 2, y + 1.25, z + d / 2, 5);
      [[1.25, 0.88], [-1.25, 0.88], [1.25, -0.88], [-1.25, -0.88]].forEach(function (wq, k) {
        if (burnt && k === 3) return; var wg = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 8); wg.rotateX(Math.PI / 2);
        props.addGeo(wg, mat(x + ca * wq[0] + sa * wq[1], y + 0.34, z - sa * wq[0] + ca * wq[1], ry), '#1f201b');
      });
      // detalhes: vidros, faróis, lanternas, para-choques, rodas com aro
      var pbox = function (x2, y2, z2, w2, h2, d2, c2, r2) { props.addGeo(BOX, mat(x2, y2 + h2 / 2, z2, r2 || 0, w2, h2, d2), c2); };
      pbox(x - ca * 0.25, y + 1.22, z + sa * 0.25, 1.9, 0.42, 1.58, burnt ? '#1a1a18' : '#2e3a44', ry);
      pbox(x + ca * 0.55, y + 1.26, z - sa * 0.55, 0.05, 0.36, 1.5, burnt ? '#1a1a18' : '#5f7d8f', ry); // para-brisa claro
      pbox(x + ca * 1.97, y + 0.6, z - sa * 1.97, 0.05, 0.22, 0.9, '#2b2b28', ry); // grade
      pbox(x + ca * 0.1, y + 0.6, z - sa * 0.1, 0.04, 0.5, 1.78, burnt ? '#2a2723' : tint(col, 0.7), ry); // risco da porta
      [-1, 1].forEach(function (sg) { pbox(x + ca * 0.75 + sa * sg * 0.95, y + 1.0, z - sa * 0.75 + ca * sg * 0.95, 0.16, 0.1, 0.12, '#222', ry); }); // retrovisores
      [[1.25, 0.88], [-1.25, 0.88], [1.25, -0.88], [-1.25, -0.88]].forEach(function (wq, k) { if (burnt && k === 3) return; var hg = new THREE.CylinderGeometry(0.17, 0.17, 0.27, 8); hg.rotateX(Math.PI / 2); props.addGeo(hg, mat(x + ca * wq[0] + sa * wq[1], y + 0.34, z - sa * wq[0] + ca * wq[1], ry), burnt ? '#3a3732' : '#b9bcb8'); });
      pbox(x + ca * 1.96, y + 0.72, z - sa * 1.96, 0.04, 0.14, 0.3, '#f2eebe', ry); pbox(x + ca * 1.96 + sa * 0.55, y + 0.72, z - sa * 1.96 + ca * 0.55, 0.04, 0.14, 0.3, '#f2eebe', ry);
      pbox(x - ca * 1.96, y + 0.72, z + sa * 1.96, 0.04, 0.12, 0.28, '#b0261c', ry); pbox(x - ca * 1.96 + sa * 0.55, y + 0.72, z + sa * 1.96 + ca * 0.55, 0.04, 0.12, 0.28, '#b0261c', ry);
      pbox(x + ca * 2.0, y + 0.42, z - sa * 2.0, 0.12, 0.16, 1.7, '#4a4a45', ry); pbox(x - ca * 2.0, y + 0.42, z + sa * 2.0, 0.12, 0.16, 1.7, '#4a4a45', ry);
      if (burnt) World.smokes.push([x, y + 1.5, z]);
      return true;
    }
    var nW = 0, guard = 0;
    while (nW < 26 && guard++ < 600) {
      var rd = World.roads[Math.floor(rng() * World.roads.length)], t = rng(), px = rd[0] + (rd[2] - rd[0]) * t, pz = rd[1] + (rd[3] - rd[1]) * t;
      var ax = Math.abs(rd[2] - rd[0]) > Math.abs(rd[3] - rd[1]), off = (rng() < 0.5 ? -1 : 1) * (2.2 + rng() * 1.5);
      if (wreck(ax ? px : px + off, ax ? pz + off : pz, ax)) nW++;
    }
    // ---- barreiras de concreto e barricadas de madeira nas ruas das cidades ----
    REGIONS.slice(0, 5).forEach(function (R) {
      for (var k = 0; k < 10; k++) {
        var a = rng() * 6.28, r = R.r * (0.3 + rng() * 0.8), x = R.x + Math.cos(a) * r, z = R.z + Math.sin(a) * r, y = G(x, z) - 0.02, along = rng() < 0.5;
        var w = along ? 1.9 : 0.6, d = along ? 0.6 : 1.9;
        if (hit(x - w / 2 - 0.3, z - d / 2 - 0.3, x + w / 2 + 0.3, z + d / 2 + 0.3, y + 0.1, y + 1.4) || G(x, z) < WATER + 0.4) continue;
        if (k % 3 === 2) { // barricada de madeira em X
          for (var bb = -1; bb <= 1; bb += 2) props.addGeo(BOX, mat(x, y + 0.55, z, along ? 0 : Math.PI / 2, 2.0, 0.14, 0.14, 0, bb * 0.5), PAL.wood);
          props.addGeo(BOX, mat(x, y + 0.95, z, along ? 0 : Math.PI / 2, 2.1, 0.14, 0.16), PAL.woodDark);
          addCollBox(x - w / 2, y, z - d / 2, x + w / 2, y + 1.05, z + d / 2, 4);
        } else { // barreira de concreto (bloco com base larga)
          props.addGeo(BOX, mat(x, y + 0.22, z, along ? 0 : Math.PI / 2, 1.9, 0.44, 0.62), PAL.concrete);
          props.addGeo(BOX, mat(x, y + 0.66, z, along ? 0 : Math.PI / 2, 1.9, 0.46, 0.34), PAL.concrete);
          dbox(x, y + 0.9, z, along ? 1.92 : 0.36, 0.04, along ? 0.36 : 1.92, '#c9a23a');
          addCollBox(x - w / 2, y, z - d / 2, x + w / 2, y + 0.9, z + d / 2, 4);
        }
      }
    });
    // ---- arbustos, flores e tufos de capim (vegetação variada) ----
    var BUSH = ['#5f9a3a', '#6aa53f', '#4f8a33', '#7ab04a'];
    for (var i = 0; i < 420; i++) {
      var x = 6 + rng() * (SIZE - 12), z = 6 + rng() * (SIZE - 12), y = G(x, z);
      if (y < WATER + 0.5 || hit(x - 0.8, z - 0.8, x + 0.8, z + 0.8, y, y + 1)) continue;
      if (i % 3 === 0) { var s = 0.45 + rng() * 0.5; trees.addGeo(new THREE.IcosahedronGeometry(s, 0), mat(x, y + s * 0.6, z, rng() * 6, 1.2, 0.8, 1.1), BUSH[i % 4], 0.12, rng); }
      else { for (var g = 0; g < 4; g++) detail.addGeo(new THREE.ConeGeometry(0.06, 0.35 + rng() * 0.2, 3), mat(x + (rng() - 0.5) * 0.5, y + 0.15, z + (rng() - 0.5) * 0.5, rng() * 6), PAL.grassHi[g % 2]); if (rng() < 0.3) detail.addGeo(new THREE.IcosahedronGeometry(0.07, 0), mat(x, y + 0.42, z), ['#f2d44a', '#e8e4f2', '#d8533a'][i % 3]); }
    }
  }
  World.detailGeometry = function () { return detail ? detail.geometries() : []; };
  World.detailCenters = function () { return detail ? Object.keys(detail.parts) : []; };
  World.propsGeometry = function () { return props.geometries().concat(flatB && World.cityKind ? flatB.geometries().map(function (g) { g.userData.flat = true; return g; }) : []); };
  World.treesGeometry = function () { return trees.geometries(); };

  // ---------------- grade espacial (só testa as caixas perto) ----------------
  var CELL = 8, GN = SIZE / CELL, gridB = [], gridC = [], stamp = 1;
  function buildIndex() {
    GN = Math.ceil(SIZE / CELL);
    gridB = []; gridC = []; for (var i = 0; i < GN * GN; i++) { gridB.push([]); gridC.push([]); }
    World.boxes.forEach(function (b) { b.st = 0; cellsOf(b.x0 - 0.5, b.z0 - 0.5, b.x1 + 0.5, b.z1 + 0.5, function (k) { gridB[k].push(b); }); });
    World.cyls.forEach(function (c) { c.st = 0; cellsOf(c.x - c.r - 0.5, c.z - c.r - 0.5, c.x + c.r + 0.5, c.z + c.r + 0.5, function (k) { gridC[k].push(c); }); });
  }
  function cellsOf(x0, z0, x1, z1, fn) {
    var i0 = clamp(Math.floor(x0 / CELL), 0, GN - 1), i1 = clamp(Math.floor(x1 / CELL), 0, GN - 1), j0 = clamp(Math.floor(z0 / CELL), 0, GN - 1), j1 = clamp(Math.floor(z1 / CELL), 0, GN - 1);
    for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) fn(i + j * GN);
  }
  // caixa de colisão extra, criada depois do mapa (Arena da Revanche, Postos de Resgate): entra na grade na hora
  World.addBox = function (x0, y0, z0, x1, y1, z1, kind) {
    var b = addCollBox(x0, y0, z0, x1, y1, z1, kind); b.st = 0;
    if (gridB.length) cellsOf(b.x0 - 0.5, b.z0 - 0.5, b.x1 + 0.5, b.z1 + 0.5, function (k) { gridB[k].push(b); });
    return b;
  };
  function boxesAt(x, z) { var i = clamp(Math.floor(x / CELL), 0, GN - 1), j = clamp(Math.floor(z / CELL), 0, GN - 1); return gridB.length ? gridB[i + j * GN] : World.boxes; }
  function cylsAt(x, z) { var i = clamp(Math.floor(x / CELL), 0, GN - 1), j = clamp(Math.floor(z / CELL), 0, GN - 1); return gridC.length ? gridC[i + j * GN] : World.cyls; }
  function alongRay(ox, oz, dx, dz, max, fnB, fnC) {
    if (!gridB.length) { World.boxes.forEach(fnB); World.cyls.forEach(fnC); return; }
    stamp++; var step = CELL * 0.5, hl = Math.hypot(dx, dz), n = Math.ceil(max * Math.max(hl, 0.0001) / step) + 1;
    for (var s = 0; s <= n; s++) {
      var t = Math.min(max, s * step / Math.max(hl, 0.0001)), x = ox + dx * t, z = oz + dz * t;
      if (x < -CELL || z < -CELL || x > SIZE + CELL || z > SIZE + CELL) break;
      var ci = clamp(Math.floor(x / CELL), 0, GN - 1), cj = clamp(Math.floor(z / CELL), 0, GN - 1);
      for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) {
        var ii = ci + a, jj = cj + b; if (ii < 0 || jj < 0 || ii >= GN || jj >= GN) continue;
        var k = ii + jj * GN;
        var L = gridB[k]; for (var q = 0; q < L.length; q++) if (L[q].st !== stamp) { L[q].st = stamp; fnB(L[q]); }
        var C = gridC[k]; for (var w = 0; w < C.length; w++) if (C[w].st !== stamp) { C[w].st = stamp; fnC(C[w]); }
      }
      if (t >= max) break;
    }
  }
  // ---------------- colisão ----------------
  var PR = 0.32;
  // chão "pisável" sob o ator: terreno ou topo de caixa baixa
  World.floorAt = function (x, z, y) {
    var g = World.ground(x, z), bx = boxesAt(x, z);
    for (var i = 0; i < bx.length; i++) {
      var b = bx[i];
      if (x + PR * 0.6 < b.x0 || x - PR * 0.6 > b.x1 || z + PR * 0.6 < b.z0 || z - PR * 0.6 > b.z1) continue;
      if (b.y1 <= y + 0.6 && b.y1 > g) g = b.y1;
    }
    return g;
  };
  World.collide = function (a, h) {
    var bx = boxesAt(a.x, a.z), cy = cylsAt(a.x, a.z), feet = a.y + 0.55, head = a.y + h;
    for (var it = 0; it < 2; it++) {
      for (var i = 0; i < bx.length; i++) {
        var b = bx[i];
        if (b.y1 <= feet || b.y0 >= head) continue;
        if (a.x + PR < b.x0 || a.x - PR > b.x1 || a.z + PR < b.z0 || a.z - PR > b.z1) continue;
        var cx = clamp(a.x, b.x0, b.x1), cz = clamp(a.z, b.z0, b.z1);
        var dx = a.x - cx, dz = a.z - cz, d2 = dx * dx + dz * dz;
        if (d2 > PR * PR) continue;
        if (d2 < 1e-8) { // centro dentro: empurra pelo lado mais perto
          var l = a.x - b.x0, r = b.x1 - a.x, f = a.z - b.z0, k = b.z1 - a.z, m = Math.min(l, r, f, k);
          if (m === l) a.x = b.x0 - PR; else if (m === r) a.x = b.x1 + PR; else if (m === f) a.z = b.z0 - PR; else a.z = b.z1 + PR;
        } else { var d = Math.sqrt(d2), push = PR - d; a.x += dx / d * push; a.z += dz / d * push; }
        a.blocked = true;
      }
      for (var j = 0; j < cy.length; j++) {
        var c = cy[j];
        if (c.y1 <= feet || c.y0 >= head) continue;
        var ex = a.x - c.x, ez = a.z - c.z, rr = c.r + PR, e2 = ex * ex + ez * ez;
        if (e2 >= rr * rr) continue;
        var e = Math.sqrt(e2) || 0.001; a.x = c.x + ex / e * rr; a.z = c.z + ez / e * rr; a.blocked = true;
      }
    }
    a.x = clamp(a.x, 3, SIZE - 3); a.z = clamp(a.z, 3, SIZE - 3);
  };
  World.move = function (a, dx, dz, dt, h) {
    h = h || 1.75; a.blocked = false;
    var steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.25));
    for (var s = 0; s < steps; s++) { a.x += dx / steps; a.z += dz / steps; World.collide(a, h); }
    var fl = World.floorAt(a.x, a.z, a.y);
    a.vy -= 24 * dt; if (a.vy < -30) a.vy = -30;
    a.y += a.vy * dt;
    if (a.y <= fl) {
      if (fl - a.y > 0.05 && a.ground) a.step = Math.min(0.6, (a.step || 0) + (fl - a.y));
      a.y = fl; a.vy = 0; a.ground = true;
    } else a.ground = a.y - fl < 0.05;
    // água rasa: deixa mais lento
    a.wet = World.ground(a.x, a.z) < WATER - 0.2;
    return a.blocked;
  };

  // ---------------- raios ----------------
  World.ray = function (ox, oy, oz, dx, dy, dz, max) {
    var best = max;
    // terreno: passos de 0.7m e refinamento
    var st = 0.7, t = 0.2, prev = 0.2;
    while (t < best) {
      var x = ox + dx * t, y = oy + dy * t, z = oz + dz * t;
      if (x < 0 || z < 0 || x > SIZE || z > SIZE) break;
      if (y < World.ground(x, z)) {
        var lo = prev, hi = t;
        for (var k = 0; k < 6; k++) { var m = (lo + hi) / 2; if (oy + dy * m < World.ground(ox + dx * m, oz + dz * m)) hi = m; else lo = m; }
        best = hi; break;
      }
      prev = t; t += st;
    }
    alongRay(ox, oz, dx, dz, best, function (b) {
      var vx = b.cx - ox, vy = b.cy - oy, vz = b.cz - oz, tc = vx * dx + vy * dy + vz * dz;
      if (tc < -b.r || tc > best + b.r) return;
      if (vx * vx + vy * vy + vz * vz - tc * tc > b.r * b.r) return;
      var tb = World.rayBox(ox, oy, oz, dx, dy, dz, b.x0, b.y0, b.z0, b.x1, b.y1, b.z1);
      if (tb >= 0 && tb < best) best = tb;
    }, function (c) {
      var wx = c.x - ox, wz = c.z - oz, a = dx * dx + dz * dz;
      if (a < 1e-6) return;
      var tcl = (wx * dx + wz * dz) / a;
      if (tcl < -c.r || tcl > best + c.r) return;
      var px = ox + dx * tcl - c.x, pz = oz + dz * tcl - c.z, d2 = px * px + pz * pz;
      if (d2 > c.r * c.r) return;
      var tin = tcl - Math.sqrt((c.r * c.r - d2) / a);
      if (tin < 0 || tin > best) return;
      var hy = oy + dy * tin;
      if (hy >= c.y0 && hy <= c.y1) best = tin;
    });
    return { t: best, hit: best < max };
  };
  World.rayBox = function (ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
    var tmin = -1e9, tmax = 1e9, o = [ox, oy, oz], d = [dx, dy, dz], a = [x0, y0, z0], b = [x1, y1, z1];
    for (var i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (o[i] < a[i] || o[i] > b[i]) return -1; continue; }
      var t1 = (a[i] - o[i]) / d[i], t2 = (b[i] - o[i]) / d[i];
      if (t1 > t2) { var tt = t1; t1 = t2; t2 = tt; }
      if (t1 > tmin) tmin = t1; if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
    return tmax < 0 ? -1 : Math.max(0, tmin);
  };
  World.los = function (ax, ay, az, bx, by, bz) {
    var dx = bx - ax, dy = by - ay, dz = bz - az, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 0.01) return true;
    return !World.ray(ax, ay, az, dx / d, dy / d, dz / d, d - 0.1).hit;
  };
  World.openSpot = function (rng, avoid, minD) {
    for (var i = 0; i < 400; i++) {
      var x = 22 + rng() * (SIZE - 44), z = 22 + rng() * (SIZE - 44);
      var y = World.ground(x, z);
      if (y < WATER + 0.4 || y > 12) continue;
      if (avoid && avoid(x, z) < minD) continue;
      var a = { x: x, y: y, z: z };
      World.collide(a, 1.8);
      if (Math.hypot(a.x - x, a.z - z) > 0.01) continue;
      return { x: x, y: World.floorAt(x, z, y + 0.2), z: z };
    }
    return { x: CX, y: World.ground(CX, CZ), z: CZ };
  };
})();
