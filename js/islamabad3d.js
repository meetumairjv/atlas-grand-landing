// Interactive 3D model of central Islamabad for the Atlas Grand location section.
// Units are kilometres. x = east, z = south, y = up. Origin is the hotel.
import * as THREE from 'three';
import { OrbitControls } from './OrbitControls.js';

const KX = 92.6, KY = 110.9;                 // km per degree at 33.7 N
const HOTEL = { lat: 33.7185904, lon: 73.0541326 };
const CENTER = { x: 1.0, y: 0.3 };            // framing offset (km east, km north of hotel)
const EXAG = 0.75;                            // vertical exaggeration for the hills

const PLACES = {
  hotel: { lat: 33.7185904, lon: 73.0541326, name: 'Atlas Grand' },
  safa:  { lat: 33.7207086, lon: 73.0555015, name: 'Safa Gold Mall', t: '6 min walk' },
  cent:  { lat: 33.7077281, lon: 73.0497919, name: 'The Centaurus', t: '6 min' },
  mon:   { lat: 33.6933346, lon: 73.0682284, name: 'Pakistan Monument', t: '6 min' },
  fais:  { lat: 33.730288,  lon: 73.0369511, name: 'Faisal Mosque', t: '8 min' },
  parl:  { lat: 33.7298731, lon: 73.0972807, name: 'Parliament House', t: '11 min' },
  dam:   { lat: 33.7383641, lon: 73.0564696, name: 'Daman-e-Koh', t: '14 min' },
};

function toKm(p) { return { x: (p.lon - HOTEL.lon) * KX, y: (p.lat - HOTEL.lat) * KY }; }
function toWorld(km, h = 0) { return new THREE.Vector3(km.x - CENTER.x, h, -(km.y - CENTER.y)); }

// Sector grid: Islamabad's 2 km sectors, rotated 24 degrees. (u, v) in km, F-7 Markaz near (0, 0).
const ANG = THREE.MathUtils.degToRad(24);
const GC = Math.cos(ANG), GS = Math.sin(ANG);
const G0 = { x: 0.1 * GC - 0.08 * GS, y: 0.1 * GS + 0.08 * GC };   // grid origin (km from hotel)
function gridToKm(u, v) { return { x: G0.x + u * GC - v * GS, y: G0.y + u * GS + v * GC }; }
function kmToGrid(p) { const dx = p.x - G0.x, dy = p.y - G0.y; return { u: dx * GC + dy * GS, v: -dx * GS + dy * GC }; }

// Margalla Hills: rise north of a foothill line that runs WSW to ENE (pushed back around Faisal Mosque).
function foot(xk) { return 1.5 + 0.22 * xk + 0.38 * Math.exp(-Math.pow((xk + 1.6) / 0.7, 2)); }
function hillHeight(xk, yk) {
  const t = yk - foot(xk);
  if (t <= 0) return 0;
  const rise = 1 - Math.exp(-t / 1.1);
  const ridges = 0.62 + 0.2 * Math.sin(xk * 1.25 + 0.4) + 0.12 * Math.sin(xk * 3.3 + 1.7)
               + 0.08 * Math.sin(t * 2.6 + xk * 0.9) + 0.05 * Math.sin(xk * 7.1 + t * 4.3);
  return rise * Math.max(ridges, 0.2) * EXAG;
}
// Shakarparian: the low wooded hill the Pakistan Monument stands on.
const MONK = { x: (73.0682284 - HOTEL.lon) * KX, y: (33.6933346 - HOTEL.lat) * KY };
function bumpHeight(xk, yk) { const d2 = (xk - MONK.x) ** 2 + (yk - MONK.y) ** 2; return 0.05 * Math.exp(-d2 / 0.35); }
function groundHeight(xk, yk) { return hillHeight(xk, yk) + bumpHeight(xk, yk); }

const C = {
  bg: 0xC1704F, ground: 0xD9946F, groundDk: 0xCB8160, hillLo: 0xB7684A, hillHi: 0x8C4630,
  road: 0xFBE3D2, build: 0xF4E2D3, buildDk: 0xE7CDB8, marble: 0xFBF4EC, granite: 0xEFD5C6,
  ink: 0x3B2721, gold: 0xD9A86A, route: 0xFFF1E6,
};

export function init(stage, opts = {}) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia('(pointer: fine)').matches;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(C.bg, 1);
  renderer.domElement.className = 'gl';
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(C.bg, 11, 22);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 60);
  const home = { pos: new THREE.Vector3(-6.4, 7.0, 9.6), target: new THREE.Vector3(-0.8, 0, -0.3) };
  camera.position.copy(home.pos);
  if (stage.clientWidth < 560) camera.position.copy(home.target).add(home.pos.clone().sub(home.target).multiplyScalar(0.9));

  // Lights
  scene.add(new THREE.HemisphereLight(0xFFF1E6, 0x8C4630, 1.15));
  const sun = new THREE.DirectionalLight(0xFFE2C4, 2.2);
  sun.position.set(-6, 9, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 });
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  // ---------- Ground plan, painted to a canvas and draped over the terrain ----------
  const W = 18, D = 14, SEG_W = 180, SEG_D = 140;
  const P = {
    ground: '#D9946F', belt: '#B58C60', park: '#AE8A5D', avenue: '#FBE3D2', road: '#F3CBB1',
    street: '#E6AA86', plaza: '#EFC6AA', markaz: '#F4D3BC', label: 'rgba(253,240,231,0.62)',
  };
  const CW = stage.clientWidth < 700 ? 2048 : 3072, K = CW / W, CH = Math.round(D * K);
  const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH;
  const ctx = cv.getContext('2d');
  // km -> canvas px
  const kpx = km => [(km.x - CENTER.x + W / 2) * K, (-(km.y - CENTER.y) + D / 2) * K];
  const ox = kpx(G0);
  const gridTf = () => ctx.setTransform(K * GC, -K * GS, -K * GS, -K * GC, ox[0], ox[1]);   // draw in (u, v)
  ctx.fillStyle = P.ground; ctx.fillRect(0, 0, CW, CH);
  // keep everything south of the foothills
  ctx.save(); ctx.beginPath();
  for (let wx = -W / 2 - 0.5; wx <= W / 2 + 0.5; wx += 0.1) {
    const xk = wx + CENTER.x; const [px, py] = kpx({ x: xk, y: foot(xk) - 0.02 });
    wx === -W / 2 - 0.5 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.lineTo(CW + 50, CH + 50); ctx.lineTo(-50, CH + 50); ctx.closePath(); ctx.clip();
  gridTf();
  const rect = (u0, v0, u1, v1, c) => { ctx.fillStyle = c; ctx.fillRect(Math.min(u0, u1), Math.min(v0, v1), Math.abs(u1 - u0), Math.abs(v1 - v0)); };
  const disc = (u, v, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(u, v, r, 0, Math.PI * 2); ctx.fill(); };
  const at = key => kmToGrid(toKm(PLACES[key]));

  // Sector list: i -> column (u = 2i), j -> row (v = 2j). Names follow the real grid (F-7 at 0,0).
  const rows = { 1: 'E', 0: 'F', '-1': 'G', '-2': 'H', '-3': 'I' };
  const sectors = [];
  for (let j = -3; j <= 1; j++) for (let i = -4; i <= 2; i++) {
    let kind = 'res';
    if (i === 2) kind = j >= -1 ? 'gov' : null;           // F-5 / G-5: offices, parliament side
    if (j === -2) kind = i <= 0 ? 'campus' : null;          // H row: universities, institutions
    if (j === -3 && i > -1) kind = null;
    if (kind) sectors.push({ i, j, kind, name: `${rows[j]}-${7 - i}` });
  }
  const MK = { u: 0.3, v: 0.17 };      // markaz half-size
  const sub = s => [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b]) => ({ su: a, sv: b, cu: 2 * s.i + a * 0.46, cv: 2 * s.j + b * 0.46 }));

  for (const s of sectors) {
    const cu = 2 * s.i, cvv = 2 * s.j;
    rect(cu - 1, cvv - 1, cu + 1, cvv + 1, P.belt);                       // green belts round the sector
    if (s.kind === 'res') {
      rect(cu - 0.88, cvv - 0.88, cu + 0.88, cvv + 0.88, P.ground);
      rect(cu - 0.06, cvv - 0.88, cu + 0.06, cvv + 0.88, P.belt);          // green strips on the two main roads
      rect(cu - 0.88, cvv - 0.06, cu + 0.88, cvv + 0.06, P.belt);
      rect(cu - 0.016, cvv - 0.9, cu + 0.016, cvv + 0.9, P.road);
      rect(cu - 0.9, cvv - 0.016, cu + 0.9, cvv + 0.016, P.road);
      for (const q of sub(s)) {                                          // sub-sector streets, market and park
        for (let n = 0; n < 7; n++) {
          const sv = cvv + q.sv * (0.115 + 0.11 * n);
          rect(cu + q.su * 0.06, sv - 0.006, cu + q.su * 0.86, sv + 0.006, P.street);
        }
        for (const f of [0.36, 0.62]) rect(cu + q.su * f - 0.006, cvv + q.sv * 0.06, cu + q.su * f + 0.006, cvv + q.sv * 0.86, P.street);
        rect(q.cu - 0.07, q.cv - 0.05, q.cu + 0.07, q.cv + 0.05, P.plaza);
        rect(q.cu - 0.07, q.cv + q.sv * 0.05, q.cu + 0.07, q.cv + q.sv * 0.16, P.park);
      }
      rect(cu - MK.u - 0.03, cvv - MK.v - 0.03, cu + MK.u + 0.03, cvv + MK.v + 0.03, P.road);
      rect(cu - MK.u, cvv - MK.v, cu + MK.u, cvv + MK.v, P.markaz);          // the Markaz in the middle
    } else if (s.kind === 'campus') {
      rect(cu - 0.88, cvv - 0.88, cu + 0.88, cvv + 0.88, P.park);
      rect(cu - 0.016, cvv - 0.9, cu + 0.016, cvv + 0.9, P.road);
      rect(cu - 0.9, cvv - 0.016, cu + 0.9, cvv + 0.016, P.road);
    } else {
      rect(cu - 0.88, cvv - 0.88, cu + 0.88, cvv + 0.88, P.ground);
      rect(cu - 0.016, cvv - 0.9, cu + 0.016, cvv + 0.9, P.road);
    }
  }
  // Avenues between sectors, then the named roads
  for (let n = -9; n <= 7; n += 2) { rect(n - 0.022, -7.2, n + 0.022, 3.2, P.avenue); rect(-9.2, n - 0.022, 6.2, n + 0.022, P.avenue); }
  rect(-0.95, -1.2, 3.75, -0.8, P.plaza);                                // Blue Area
  rect(-9.2, -1.04, 7, -0.96, P.avenue);                                 // Jinnah Avenue
  rect(-9.2, -3.035, 7, -2.965, P.avenue);                               // Kashmir Highway
  rect(-1.03, -7.2, -0.97, 3.2, P.avenue);                               // Faisal Avenue
  // Landmark grounds
  const fa = at('fais'), mo = at('mon'), pa = at('parl');
  disc(fa.u, fa.v, 0.42, P.park); rect(fa.u - 0.2, fa.v - 0.16, fa.u + 0.34, fa.v + 0.16, P.plaza);
  disc(mo.u, mo.v, 0.95, P.park); disc(mo.u, mo.v, 0.16, P.plaza);
  rect(pa.u - 0.42, pa.v - 0.34, pa.u + 0.42, pa.v + 0.34, P.park); rect(pa.u - 0.04, pa.v - 1.0, pa.u + 0.04, pa.v, P.avenue);
  // Margalla Road along the foot of the hills
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.restore();
  ctx.strokeStyle = P.avenue; ctx.lineWidth = 0.05 * K; ctx.beginPath();
  for (let xk = -9; xk <= 11; xk += 0.1) { const [px, py] = kpx({ x: xk, y: foot(xk) - 0.07 }); xk === -9 ? ctx.moveTo(px, py) : ctx.lineTo(px, py); }
  ctx.stroke();
  // Sector names, set flat on the ground in a corner of each sector
  ctx.save();
  ctx.setTransform(K * GC, -K * GS, K * GS, K * GC, ox[0], ox[1]);        // (u, -v) so the text reads the right way
  ctx.fillStyle = P.label; ctx.font = '500 0.2px Jost, sans-serif'; ctx.textBaseline = 'middle';
  for (const s of sectors) {
    const lu = 2 * s.i - 0.82, lv = 2 * s.j - 0.8, km = gridToKm(lu, lv);
    if (hillHeight(km.x, km.y + 0.1) > 0) continue;
    if (Math.hypot(lu - mo.u, lv - mo.v) < 1 || Math.hypot(lu - fa.u, lv - fa.v) < 0.5) continue;
    ctx.fillText(s.name, lu, -lv);
  }
  ctx.restore();

  const groundTex = new THREE.CanvasTexture(cv);
  groundTex.colorSpace = THREE.SRGBColorSpace;
  groundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  // Terrain: vertex colours carry the hills (as a ratio over the painted ground colour)
  const geo = new THREE.PlaneGeometry(W, D, SEG_W, SEG_D);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const gC = new THREE.Color(P.ground);
  const hLo = new THREE.Color(C.hillLo), hHi = new THREE.Color(C.hillHi), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i), wz = pos.getZ(i);
    const xk = wx + CENTER.x, yk = -wz + CENTER.y;
    const h = hillHeight(xk, yk);
    pos.setY(i, h + bumpHeight(xk, yk));
    if (h > 0.001) {
      tmp.copy(hLo).lerp(hHi, Math.min(h / (0.8 * EXAG), 1));
      tmp.setRGB(Math.min(tmp.r / gC.r, 1), Math.min(tmp.g / gC.g, 1), Math.min(tmp.b / gC.b, 1));
    } else tmp.setRGB(1, 1, 1);
    col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: groundTex, roughness: 0.95, flatShading: true }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  // ---------- Buildings, laid out on the same plan ----------
  const ang = ANG;
  const boxGeo = new THREE.BoxGeometry(1, 1, 1); boxGeo.translate(0, 0.5, 0);
  const MAXB = 22000;
  const blocks = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), MAXB);
  blocks.receiveShadow = true;
  const tall = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), 900);
  tall.castShadow = true; tall.receiveShadow = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang);
  const sc = new THREE.Vector3(), pv = new THREE.Vector3(), bc = new THREE.Color();
  const cA = new THREE.Color(C.build), cB = new THREE.Color(C.buildDk);
  let rnd = 7; const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  const keep = [['hotel', 0.08], ['safa', 0.07], ['cent', 0.14], ['fais', 0.45], ['mon', 1.0], ['parl', 0.5], ['dam', 0.2]].map(([k, r]) => ({ ...at(k), r }));
  function put(mesh, u, v, w, d, h) {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    const km = gridToKm(u, v);
    if (Math.abs(km.x - CENTER.x) > W / 2 - 0.1 || Math.abs(km.y - CENTER.y) > D / 2 - 0.1) return;
    if (hillHeight(km.x, km.y) > 0 || hillHeight(km.x, km.y + 0.04) > 0) return;
    if (keep.some(k => Math.hypot(k.u - u, k.v - v) < k.r)) return;
    pv.copy(toWorld(km)); sc.set(w, h, d); m4.compose(pv, q, sc);
    mesh.setMatrixAt(mesh.count, m4);
    mesh.setColorAt(mesh.count, bc.copy(cA).lerp(cB, rand()));
    mesh.count++;
  }
  blocks.count = 0; tall.count = 0;
  for (const s of sectors) {
    const cu = 2 * s.i, cvv = 2 * s.j;
    if (s.kind === 'res') {
      for (const qd of sub(s)) {
        // houses on both sides of each street
        for (let n = 0; n < 7; n++) {
          const sv = cvv + qd.sv * (0.115 + 0.11 * n);
          for (const side of [-1, 1]) for (let p = 0.09; p < 0.85; p += 0.042) {
            const u = cu + qd.su * p, v = sv + side * 0.03;
            if (Math.abs(u - qd.cu) < 0.085 && (v - qd.cv) * qd.sv > -0.07 && (v - qd.cv) * qd.sv < 0.18) continue;   // market + park
            if (Math.abs(u - cu) < MK.u + 0.06 && Math.abs(v - cvv) < MK.v + 0.06) continue;                         // markaz
            if ([0.36, 0.62].some(f => Math.abs(p - f) < 0.02)) continue;                                             // cross streets
            if (rand() < 0.08) continue;                                                                               // empty plots
            put(blocks, u, v, 0.03, 0.034, 0.008 + rand() * 0.008);
          }
        }
        // sub-sector market: a short row of shops
        for (let m = -0.05; m <= 0.051; m += 0.025) put(blocks, qd.cu + m, qd.cv - qd.sv * 0.02, 0.022, 0.04, 0.016);
      }
      // the Markaz: a ring of bigger commercial blocks round the central parking
      for (let u = -MK.u + 0.03; u <= MK.u - 0.03; u += 0.06) for (const v of [-MK.v + 0.035, MK.v - 0.035]) put(tall, cu + u, cvv + v, 0.05, 0.05, 0.022 + rand() * 0.03);
      for (const u of [-MK.u + 0.03, MK.u - 0.03]) for (let v = -MK.v + 0.1; v <= MK.v - 0.1; v += 0.06) put(tall, cu + u, cvv + v, 0.05, 0.05, 0.022 + rand() * 0.03);
    } else if (s.kind === 'campus') {
      for (let n = 0; n < 16; n++) put(blocks, cu + (rand() * 1.6 - 0.8), cvv + (rand() * 1.6 - 0.8), 0.06 + rand() * 0.05, 0.04 + rand() * 0.04, 0.012 + rand() * 0.012);
    } else {
      for (let n = 0; n < 14; n++) put(tall, cu + (rand() * 1.6 - 0.8), cvv + (rand() * 1.6 - 0.8), 0.07 + rand() * 0.05, 0.05 + rand() * 0.04, 0.02 + rand() * 0.03);
    }
  }
  // Blue Area: office towers either side of Jinnah Avenue
  for (let u = -0.85; u < 3.7; u += 0.1) for (const side of [-1, 1]) {
    if (rand() < 0.15) continue;
    put(tall, u + rand() * 0.02, -1 + side * (0.1 + rand() * 0.03), 0.06 + rand() * 0.03, 0.05, 0.05 + rand() * (u < 1.5 ? 0.12 : 0.08));
  }
  blocks.instanceColor.needsUpdate = true; tall.instanceColor.needsUpdate = true;
  scene.add(blocks, tall);

  // Landmark models
  const marble = new THREE.MeshStandardMaterial({ color: C.marble, roughness: 0.55 });
  const granite = new THREE.MeshStandardMaterial({ color: C.granite, roughness: 0.6, side: THREE.DoubleSide });
  const shadowed = o => { o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); return o; };

  // Faisal Mosque: the eight-faceted tent of the prayer hall, four pencil minarets at its corners,
  // and the colonnaded courtyard on its east side.
  function faisalMosque() {
    const g = new THREE.Group();
    const a = 0.07, hm = 0.088, H = 0.125;
    const C4 = [[-a, -a], [a, -a], [a, a], [-a, a]], v = [];
    for (let k = 0; k < 4; k++) {
      const [x1, z1] = C4[k], [x2, z2] = C4[(k + 1) % 4], mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
      v.push(x1, 0, z1, x2, 0, z2, mx, hm, mz);          // gable wall
      v.push(x1, 0, z1, mx, hm, mz, 0, H, 0);            // roof facets
      v.push(mx, hm, mz, x2, 0, z2, 0, H, 0);
    }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); tg.computeVertexNormals();
    const hall = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ color: C.marble, roughness: 0.45, side: THREE.DoubleSide, flatShading: true }));
    g.add(hall);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.004, 0.022, 8), new THREE.MeshStandardMaterial({ color: C.gold, emissive: C.gold, emissiveIntensity: 0.4 }));
    fin.position.y = H + 0.011; g.add(fin);
    const plat = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.006, 0.2), marble); plat.position.y = 0.003; g.add(plat);
    const mH = 0.25;
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const mg = new THREE.Group(); mg.position.set(x * 0.095, 0, z * 0.095);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.014), marble); base.position.y = 0.006;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0052, mH, 10), marble); shaft.position.y = mH / 2;
      mg.add(base, shaft);
      for (const f of [0.55, 0.8]) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0065, 0.006, 12), marble); ring.position.y = mH * f; mg.add(ring); }
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.0046, 0.045, 10), marble); cap.position.y = mH + 0.0225; mg.add(cap);
      g.add(mg);
    }
    // courtyard and porticoes to the east
    const yard = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.004, 0.24), new THREE.MeshStandardMaterial({ color: 0xF6E6D8, roughness: 0.6 }));
    yard.position.set(0.22, 0.002, 0); g.add(yard);
    for (const [x, z, w, d] of [[0.22, -0.12, 0.24, 0.014], [0.22, 0.12, 0.24, 0.014], [0.34, 0, 0.014, 0.24]]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, d), marble); p.position.set(x, 0.006, z); g.add(p);
    }
    return shadowed(g);
  }

  // Pakistan Monument: a blooming flower of curved granite petals, four large and three small, on a round platform.
  function petalGeo(R0, R1, H, half, lean) {
    const TS = 16, SS = 10, v = [], idx = [];
    for (let i = 0; i <= TS; i++) {
      const t = i / TS, w = half * Math.pow(Math.max(1 - Math.pow(t, 2.2), 0), 0.55);
      const R = R0 + (R1 - R0) * t * t;
      for (let j = 0; j <= SS; j++) {
        const s = j / SS * 2 - 1, th = s * w;
        const cup = 0.008 * (1 - s * s);           // slight cupping across the petal
        v.push((R - cup) * Math.sin(th), H * t - lean * t * t, (R - cup) * Math.cos(th));
      }
    }
    for (let i = 0; i < TS; i++) for (let j = 0; j < SS; j++) {
      const a = i * (SS + 1) + j, b = a + SS + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function pakistanMonument() {
    const g = new THREE.Group();
    const big = petalGeo(0.04, 0.075, 0.105, 0.7, 0.008), small = petalGeo(0.022, 0.04, 0.065, 0.62, 0.004);
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(big, granite); m.rotation.y = i * Math.PI / 2; m.position.y = 0.014; g.add(m); }
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(small, granite); m.rotation.y = Math.PI / 4 + i * Math.PI / 2; m.position.y = 0.014; g.add(m); }
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.008, 40), granite); p1.position.y = 0.004;
    const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.105, 0.008, 40), granite); p2.position.y = 0.011;
    g.add(p1, p2);
    return shadowed(g);
  }
  function parliament() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 0.2), marble); body.position.y = 0.035; g.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.012, 0.25), marble); roof.position.y = 0.076; g.add(roof);
    for (let i = 0; i < 14; i++) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.07, 0.008), marble);
      col.position.set(-0.24 + i * (0.48 / 13), 0.035, 0.115); g.add(col);
    }
    const crown = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.1), marble); crown.position.y = 0.097; g.add(crown);
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.004, 0.5), new THREE.MeshStandardMaterial({ color: 0xC98A63 })); lawn.position.set(0, 0.002, 0.12); g.add(lawn);
    return shadowed(g);
  }
  function mall(w, d, h) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: C.buildDk, roughness: 0.7 }));
    m.position.y = h / 2; return shadowed(m);
  }
  function centaurus() {
    const g = new THREE.Group();
    g.add(mall(0.22, 0.14, 0.05));
    for (const x of [-0.06, 0.02, 0.09]) { const t = mall(0.05, 0.05, 0.26); t.position.x = x; t.position.y = 0.13; g.add(t); }
    return g;
  }
  function damanEKoh() {
    const g = new THREE.Group();
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 16), marble); deck.position.y = 0.01; g.add(deck);
    return shadowed(g);
  }

  const groundAt = km => groundHeight(km.x, km.y);
  const objects = {};
  function place(key, obj, rotY = 0) {
    const km = toKm(PLACES[key]);
    obj.position.copy(toWorld(km, groundAt(km)));
    obj.rotation.y = rotY;
    scene.add(obj);
    objects[key] = obj;
  }
  place('fais', faisalMosque(), 0.21); objects.fais.scale.setScalar(1.15);
  place('mon', pakistanMonument());
  place('parl', parliament(), ang);
  place('cent', centaurus(), ang);
  place('safa', mall(0.1, 0.08, 0.05), ang);
  place('dam', damanEKoh());

  // The hotel: a 3D map pin, ink faces with a gold rim, that rises out of F-7 and always faces the viewer
  const hotel = new THREE.Group();
  const pinShape = (() => {
    const R = 0.13, c = 0.27, L = Math.sqrt(c * c - R * R);
    const tx = L * R / c, ty = L * L / c, a0 = Math.atan2(ty - c, tx);
    const sh = new THREE.Shape();
    sh.moveTo(0, 0); sh.lineTo(tx, ty); sh.absarc(0, c, R, a0, Math.PI - a0, false); sh.lineTo(0, 0);
    const hole = new THREE.Path(); hole.absarc(0, c, R * 0.52, 0, Math.PI * 2, true); sh.holes.push(hole);
    return sh;
  })();
  const pinGeo = new THREE.ExtrudeGeometry(pinShape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.016, bevelSize: 0.016, bevelSegments: 5, curveSegments: 40 });
  pinGeo.translate(0, 0, -0.015);
  const pinFace = new THREE.MeshStandardMaterial({ color: C.hillLo, emissive: C.hillLo, emissiveIntensity: 0.15, roughness: 0.45, metalness: 0.05 });
  const pinRim = new THREE.MeshStandardMaterial({ color: C.hillHi, emissive: C.hillHi, emissiveIntensity: 0.1, roughness: 0.4, metalness: 0.2 });
  const pin = new THREE.Mesh(pinGeo, [pinFace, pinRim]);
  const pinRing = new THREE.Mesh(new THREE.TorusGeometry(0.13 * 0.52, 0.016, 16, 48), pinRim);
  pinRing.position.y = 0.27; pin.add(pinRing);
  const pinGem = new THREE.Mesh(new THREE.SphereGeometry(0.03, 24, 16), new THREE.MeshStandardMaterial({ color: 0xFFFFFF, emissive: 0xFFF4EA, emissiveIntensity: 0.7, roughness: 0.4 }));
  pinGem.position.y = 0.27; pin.add(pinGem);
  const pinTurn = new THREE.Group(); pin.position.y = 0.03; pin.scale.setScalar(1.8); pinTurn.add(pin);
  hotel.add(pinTurn); shadowed(hotel);
  hotel.scale.y = 0.001;
  place('hotel', hotel, ang);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.075, 48), new THREE.MeshBasicMaterial({ color: 0xFFF1E6, transparent: true, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.copy(hotel.position).setY(0.006); scene.add(ring);

  // Routes from the hotel to each place, as arcs. The active one carries a moving light.
  const routes = {};
  const hotelTop = hotel.position.clone().setY(0.05);
  for (const key of ['safa', 'cent', 'mon', 'fais', 'parl', 'dam']) {
    const end = objects[key].position.clone().setY(objects[key].position.y + 0.04);
    const mid = hotelTop.clone().lerp(end, 0.5); mid.y += 0.18 + hotelTop.distanceTo(end) * 0.12;
    const curve = new THREE.QuadraticBezierCurve3(hotelTop, mid, end);
    const line = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, 0.006, 6, false),
      new THREE.MeshBasicMaterial({ color: C.route, transparent: true, opacity: 0.28 }));
    scene.add(line);
    routes[key] = { curve, line };
  }
  const comet = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), new THREE.MeshBasicMaterial({ color: 0xFFF6EE }));
  scene.add(comet);

  // HTML labels that follow the 3D positions
  const layer = document.createElement('div'); layer.className = 'gl-labels'; stage.appendChild(layer);
  const labels = {};
  const heights = { hotel: 1.06, fais: 0.34, mon: 0.2, parl: 0.2, cent: 0.34, safa: 0.07, dam: 0.26 };
  for (const [key, p] of Object.entries(PLACES)) {
    const el = document.createElement('div');
    el.className = 'gl-tag' + (key === 'hotel' ? ' home' : '');
    el.innerHTML = key === 'hotel' ? '<span class="star" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z"/></svg></span><img src="img/logo-peach.png" alt="">Atlas Grand Hotel' : `${p.name} <i>${p.t}</i>`;
    if (key !== 'hotel') el.addEventListener('click', () => select(key, true));
    layer.appendChild(el);
    labels[key] = { el, anchor: objects[key].position.clone().setY(objects[key].position.y + heights[key]) };
  }

  // Controls
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(home.target);
  controls.enableZoom = false; controls.enablePan = false; controls.enableDamping = true;
  controls.minPolarAngle = 0.55; controls.maxPolarAngle = 1.15;
  controls.autoRotate = !reduce; controls.autoRotateSpeed = 0.35;
  controls.enabled = fine;
  if (!fine) {
    // Touch screens: the map is display-only so the page always scrolls; the list below drives it
    renderer.domElement.style.pointerEvents = 'none';
    renderer.domElement.style.touchAction = 'auto';
    layer.style.pointerEvents = 'none';
    layer.querySelectorAll('.gl-tag').forEach(t => { t.style.pointerEvents = 'none'; });
  }
  controls.update();

  // State
  let active = null, focus = null, t0 = performance.now(), risen = false, riseStart = 0, visible = false;
  function select(key, fly) {
    active = key;
    for (const [k, r] of Object.entries(routes)) r.line.material.opacity = k === key ? 0.95 : 0.22;
    for (const [k, l] of Object.entries(labels)) l.el.classList.toggle('on', k === key);
    if (fly) {
      const a = hotel.position, b = objects[key].position;
      focus = { target: a.clone().lerp(b, 0.5), start: controls.target.clone(), t: 0 };
      controls.autoRotate = false;
    }
    opts.onSelect && opts.onSelect(key);
  }

  function resize() {
    const r = stage.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    camera.fov = r.width < 560 ? 42 : 32;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  const io = new IntersectionObserver(es => es.forEach(e => {
    visible = e.isIntersecting;
    if (visible && !risen) { risen = true; riseStart = performance.now(); }
  }), { threshold: 0.25 });
  io.observe(stage);

  const v = new THREE.Vector3();
  const easeOutBack = x => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);
  function frame(now) {
    requestAnimationFrame(frame);
    if (!visible) return;
    // building rises
    if (risen) {
      const k = reduce ? 1 : Math.min((now - riseStart) / 1600, 1);
      hotel.scale.y = Math.max(0.001, easeOutBack(k));
    }
    const pulse = ((now - t0) % 2000) / 2000;
    ring.scale.setScalar(1 + pulse * 3); ring.material.opacity = 1 - pulse;
    // pin faces the camera and floats gently
    pinTurn.rotation.y = Math.atan2(camera.position.x - hotel.position.x, camera.position.z - hotel.position.z) - hotel.rotation.y;
    if (!reduce) pin.position.y = 0.03 + Math.sin(now / 700) * 0.012;
    // moving light along the active route
    if (active && routes[active]) {
      const p = ((now - t0) % 1800) / 1800;
      comet.visible = true; comet.position.copy(routes[active].curve.getPoint(p));
    } else comet.visible = false;
    // camera focus tween
    if (focus) {
      focus.t = Math.min(focus.t + 0.025, 1);
      const e = focus.t * focus.t * (3 - 2 * focus.t);
      controls.target.lerpVectors(focus.start, focus.target, e);
      if (focus.t >= 1) focus = null;
    }
    controls.update();
    renderer.render(scene, camera);
    // labels
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
    // labels: project, then declutter so none covers the pin, the hotel label or another label
    v.copy(hotel.position).setY(hotel.position.y + 0.78 * hotel.scale.y).project(camera);
    const pinTop = (-v.y * 0.5 + 0.5) * h, pinX = (v.x * 0.5 + 0.5) * w;
    v.copy(hotel.position).project(camera);
    const pinBot = (-v.y * 0.5 + 0.5) * h, pinHalf = Math.max(14, (pinBot - pinTop) * 0.4);
    const boxes = [{ l: pinX - pinHalf, r: pinX + pinHalf, t: pinTop, b: pinBot }];
    const hit = (x) => boxes.some(o => x.l < o.r + 4 && x.r > o.l - 4 && x.t < o.b + 3 && x.b > o.t - 3);
    const order = ['hotel', active, ...Object.keys(labels)].filter((k, i, a) => k && labels[k] && a.indexOf(k) === i);
    for (const key of order) {
      const l = labels[key];
      v.copy(l.anchor).project(camera);
      const hide = v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1;
      l.el.style.opacity = hide ? 0 : '';
      if (hide) continue;
      const lw = l.el.offsetWidth, lh = l.el.offsetHeight, half = lw / 2 + 8;
      const ax = (v.x * 0.5 + 0.5) * w, ay = (-v.y * 0.5 + 0.5) * h;
      const cands = [[0, 0], [0, -(lh + 6)], [0, lh + 6], [-(lw / 2 + 12), 0], [lw / 2 + 12, 0], [0, -2 * (lh + 6)], [0, 2 * (lh + 6)]];
      const tryAt = c => { const px = Math.min(Math.max(ax + c[0], half), w - half), py = ay + c[1]; return { px, py, box: { l: px - lw / 2, r: px + lw / 2, t: py - lh, b: py } }; };
      let pick = null;
      if (key !== 'hotel') {
        const idx = [l.last || 0, ...cands.keys()];
        for (const i of idx) { const c = tryAt(cands[i]); if (!hit(c.box)) { pick = c; l.last = i; break; } }
      }
      if (!pick) pick = tryAt([0, 0]);
      boxes.push(pick.box);
      l.el.style.transform = `translate(${pick.px}px, ${pick.py}px) translate(-50%, -100%)`;
    }
  }
  requestAnimationFrame(frame);

  return { select };
}
