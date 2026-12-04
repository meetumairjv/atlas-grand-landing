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

// Margalla Hills: rise north of a foothill line that runs WSW to ENE.
function hillHeight(xk, yk) {
  const foot = 1.5 + 0.22 * xk;
  const t = yk - foot;
  if (t <= 0) return 0;
  const rise = 1 - Math.exp(-t / 1.1);
  const ridges = 0.62 + 0.2 * Math.sin(xk * 1.25 + 0.4) + 0.12 * Math.sin(xk * 3.3 + 1.7)
               + 0.08 * Math.sin(t * 2.6 + xk * 0.9) + 0.05 * Math.sin(xk * 7.1 + t * 4.3);
  return rise * Math.max(ridges, 0.2) * EXAG;
}

const C = {
  bg: 0xC1704F, ground: 0xD9946F, groundDk: 0xCB8160, hillLo: 0xB7684A, hillHi: 0x8C4630,
  road: 0xFBE3D2, build: 0xF4E2D3, buildDk: 0xE7CDB8, marble: 0xFBF4EC, granite: 0xE2B9A0,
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
  if (stage.clientWidth < 560) camera.position.copy(home.target).add(home.pos.clone().sub(home.target).multiplyScalar(0.72));

  // Lights
  scene.add(new THREE.HemisphereLight(0xFFF1E6, 0x8C4630, 1.15));
  const sun = new THREE.DirectionalLight(0xFFE2C4, 2.2);
  sun.position.set(-6, 9, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 30 });
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  // Terrain
  const W = 18, D = 14, SEG_W = 180, SEG_D = 140;
  const geo = new THREE.PlaneGeometry(W, D, SEG_W, SEG_D);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const cLo = new THREE.Color(C.ground), cDk = new THREE.Color(C.groundDk);
  const hLo = new THREE.Color(C.hillLo), hHi = new THREE.Color(C.hillHi), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i), wz = pos.getZ(i);
    const xk = wx + CENTER.x, yk = -wz + CENTER.y;
    const h = hillHeight(xk, yk);
    pos.setY(i, h);
    if (h > 0.001) tmp.copy(hLo).lerp(hHi, Math.min(h / (0.8 * EXAG), 1));
    else tmp.copy(cLo).lerp(cDk, 0.5 + 0.5 * Math.sin(xk * 2.1) * Math.sin(yk * 1.7));
    col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
  terrain.receiveShadow = true;
  scene.add(terrain);

  // Roads: sector grid (about 2 km squares, rotated like the city), Jinnah Avenue, Margalla Road
  const ang = THREE.MathUtils.degToRad(33);
  const ux = new THREE.Vector2(Math.cos(ang), Math.sin(ang)), uy = new THREE.Vector2(-Math.sin(ang), Math.cos(ang));
  const roadPts = [];
  const origin = toKm(PLACES.cent);
  for (let k = -5; k <= 5; k++) {
    for (const [a, b] of [[ux, uy], [uy, ux]]) {
      for (let s = -9; s < 9; s += 0.25) {
        const p1 = { x: origin.x + a.x * s + b.x * k * 2, y: origin.y + a.y * s + b.y * k * 2 };
        const p2 = { x: origin.x + a.x * (s + 0.25) + b.x * k * 2, y: origin.y + a.y * (s + 0.25) + b.y * k * 2 };
        if (hillHeight(p1.x, p1.y) > 0 || hillHeight(p2.x, p2.y) > 0) continue;
        roadPts.push(toWorld(p1, 0.004), toWorld(p2, 0.004));
      }
    }
  }
  const roads = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(roadPts),
    new THREE.LineBasicMaterial({ color: C.road, transparent: true, opacity: 0.32 }));
  scene.add(roads);

  function ribbon(points, width, color, opacity) {
    const curve = new THREE.CatmullRomCurve3(points);
    const g = new THREE.TubeGeometry(curve, 120, width, 4, false);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity }));
    scene.add(m);
    return m;
  }
  // Jinnah Avenue through the Centaurus towards Parliament
  const jinnah = [];
  for (let s = -5; s <= 4.9; s += 0.5) jinnah.push(toWorld({ x: origin.x + ux.x * s, y: origin.y + ux.y * s }, 0.01));
  ribbon(jinnah, 0.025, C.road, 0.75);
  // Margalla Road along the foot of the hills
  const marg = [];
  for (let x = -7; x <= 9; x += 0.5) marg.push(toWorld({ x, y: 1.42 + 0.22 * x }, 0.01));
  ribbon(marg, 0.02, C.road, 0.6);

  // City blocks (instanced), denser and taller along Jinnah Avenue (Blue Area)
  const blockGeo = new THREE.BoxGeometry(1, 1, 1); blockGeo.translate(0, 0.5, 0);
  const N = 1100;
  const blocks = new THREE.InstancedMesh(blockGeo, new THREE.MeshStandardMaterial({ color: C.build, roughness: 0.8 }), N);
  blocks.castShadow = true; blocks.receiveShadow = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ang);
  const sc = new THREE.Vector3(), pv = new THREE.Vector3();
  let rnd = 7; const rand = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647;
  const avoid = Object.values(PLACES).map(toKm);
  let n = 0;
  for (let tries = 0; n < N && tries < 20000; tries++) {
    const xk = -7 + rand() * 16, yk = -5.5 + rand() * 9;
    if (hillHeight(xk, yk) > 0 || hillHeight(xk, yk + 0.25) > 0) continue;
    if (avoid.some(a => Math.hypot(a.x - xk, a.y - yk) < 0.32)) continue;
    // distance to Jinnah Avenue
    const rx = xk - origin.x, ry = yk - origin.y;
    const along = rx * ux.x + ry * ux.y, across = Math.abs(rx * uy.x + ry * uy.y);
    const blue = across < 0.35 && along > 1.2 && along < 4.6;
    if (!blue && rand() < 0.35) continue;
    const h = blue ? 0.06 + rand() * 0.16 : 0.012 + rand() * 0.03;
    const s = blue ? 0.06 + rand() * 0.06 : 0.04 + rand() * 0.05;
    pv.copy(toWorld({ x: xk, y: yk }));
    sc.set(s, h, s * (0.7 + rand() * 0.6));
    m4.compose(pv, q, sc);
    blocks.setMatrixAt(n++, m4);
  }
  blocks.count = n;
  scene.add(blocks);

  // Landmark models
  const marble = new THREE.MeshStandardMaterial({ color: C.marble, roughness: 0.55 });
  const granite = new THREE.MeshStandardMaterial({ color: C.granite, roughness: 0.6, side: THREE.DoubleSide });
  const shadowed = o => { o.traverse(c => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } }); return o; };

  function faisalMosque() {
    const g = new THREE.Group();
    const tent = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.2, 4, 1), marble);
    tent.rotation.y = Math.PI / 4; tent.position.y = 0.1; g.add(tent);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.015, 0.5), marble); base.position.y = 0.0075; g.add(base);
    for (const [x, z] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 0.3, 8), marble);
      shaft.position.set(x, 0.15, z); g.add(shaft);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.05, 8), marble);
      tip.position.set(x, 0.325, z); g.add(tip);
    }
    return shadowed(g);
  }
  function pakistanMonument() {
    const g = new THREE.Group();
    const petal = (r, h, yaw) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 10, 0, Math.PI * 0.9, 0, Math.PI / 2), granite);
      m.scale.set(1, h / r, 0.55);
      const holder = new THREE.Group(); holder.rotation.y = yaw; m.position.z = r * 0.35; m.rotation.x = -0.18;
      holder.add(m); g.add(holder);
    };
    for (let i = 0; i < 4; i++) petal(0.11, 0.17, i * Math.PI / 2);
    for (let i = 0; i < 3; i++) petal(0.06, 0.09, Math.PI / 4 + i * (2 * Math.PI / 3));
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.02, 24), granite); plinth.position.y = 0.01; g.add(plinth);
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

  const groundAt = km => hillHeight(km.x, km.y);
  const objects = {};
  function place(key, obj, rotY = 0) {
    const km = toKm(PLACES[key]);
    obj.position.copy(toWorld(km, groundAt(km)));
    obj.rotation.y = rotY;
    scene.add(obj);
    objects[key] = obj;
  }
  place('fais', faisalMosque(), 0.2);
  place('mon', pakistanMonument());
  place('parl', parliament(), ang);
  place('cent', centaurus(), ang);
  place('safa', mall(0.1, 0.08, 0.05), ang);
  place('dam', damanEKoh());

  // The hotel: an ink tower with a gold crown that rises out of F-7
  const hotel = new THREE.Group();
  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.44, 0.085), new THREE.MeshStandardMaterial({ color: C.ink, roughness: 0.4, metalness: 0.2 }));
  tower.position.y = 0.22;
  const crown = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 0.09), new THREE.MeshStandardMaterial({ color: C.gold, emissive: C.gold, emissiveIntensity: 0.6 }));
  crown.position.y = 0.44;
  hotel.add(tower, crown); shadowed(hotel);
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
  const heights = { hotel: 0.62, fais: 0.42, mon: 0.26, parl: 0.2, cent: 0.34, safa: 0.07, dam: 0.12 };
  for (const [key, p] of Object.entries(PLACES)) {
    const el = document.createElement('div');
    el.className = 'gl-tag' + (key === 'hotel' ? ' home' : '');
    el.innerHTML = key === 'hotel' ? '<img src="img/logo-peach.png" alt="">Atlas Grand' : `${p.name} <i>${p.t}</i>`;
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
    for (const l of Object.values(labels)) {
      v.copy(l.anchor).project(camera);
      const hide = v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1;
      l.el.style.opacity = hide ? 0 : '';
      const half = (l.w || (l.w = l.el.offsetWidth)) / 2 + 8;
      const px = Math.min(Math.max((v.x * 0.5 + 0.5) * w, half), w - half);
      l.el.style.transform = `translate(${px}px, ${(-v.y * 0.5 + 0.5) * h}px) translate(-50%, -100%)`;
    }
  }
  requestAnimationFrame(frame);

  return { select };
}
