// The bath: a three.js scene that the page scrolls through. The words live in index.html.
import * as T from "./three.js";

const V = (x, y, z) => new T.Vector3(x, y, z);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const FLOOR = -19; // how deep the bath is

// ---------------------------------------------------------------- Shared look: air, water and depth
const G = { uT: { value: 0 }, uMode: { value: 0 }, uK: { value: 1 }, uCam: { value: V(0, 2, 10) } };
const LOOK = /* glsl */`
uniform float uT, uMode, uK; uniform vec3 uCam;
const vec3 WATER = vec3(.184,.373,.816), INK = vec3(.118,.118,.141), FOAM = vec3(1.,.973,.902);
float haze(float L){ L = max(L-24.,0.); return 1.-exp(-L*L*.0009); }
vec3 skyc(float y){ return mix(FOAM, vec3(1.,.902,.62), smoothstep(.0,.75,y)); }
vec3 deepc(float y){ float t = clamp(-y/18.,0.,1.); return mix(mix(WATER, vec3(.141,.231,.52), smoothstep(0.,.42,t)), INK, smoothstep(.3,.95,t)); }
float caustic(vec2 uv){ vec2 p = mod(uv*2.2,6.2832)-250., i = p; float c = 1.; for(int n=0;n<4;n++){ float t = uT*.55*(1.-3.5/float(n+1)); i = p+vec2(cos(t-i.x)+sin(t+i.y), sin(t-i.y)+cos(t+i.x)); c += 1./length(vec2(p.x/(sin(i.x+t)/.005), p.y/(cos(i.y+t)/.005))); } c = 1.17-pow(c/4.,1.4); return min(pow(abs(c),8.),1.2); }
// What the air and water between the camera and a point do to its color (in screen colors).
vec3 through(vec3 c, vec3 P){
  vec3 d = P-uCam; float L = length(d), ya = uCam.y, yb = P.y; vec3 dir = d/L;
  if (uMode > .5) return mix(c, skyc(.0), haze(L));
  float fu = ya<0. ? (yb<0. ? 1. : ya/(ya-yb)) : (yb<0. ? yb/(yb-ya) : 0.);
  float U = fu*L, A = L-U, entry = min(ya,0.), k = L>300. ? max(uK,.1) : uK;
  vec3 w = deepc(entry + dir.y*min(U, .8/max(uK,.06)));
  float fw = 1.-exp(-U*k), fa = haze(A);
  return ya<0. ? mix(mix(c,skyc(max(dir.y,0.)),fa), w, fw) : mix(mix(c,w,fw), skyc(max(dir.y,0.)), fa);
}`;
function look(m, extra) {
  if (extra) m.customProgramCacheKey = () => extra;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, G);
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvec4 w_=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nw_=instanceMatrix*w_;\n#endif\nvW=(modelMatrix*w_).xyz;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vW;" + LOOK)
      .replace("#include <dithering_fragment>", `
        if (uMode > .5) { if (vW.y > .03) discard; gl_FragColor.rgb = pow(clamp(gl_FragColor.rgb,0.,1.), vec3(.4545)); }
        else if (vW.y < 0. && uCam.y < .3) { float dp = -vW.y; gl_FragColor.rgb *= mix(vec3(1.), vec3(.98,1.06,1.16), min(dp*.5,1.)); gl_FragColor.rgb += (gl_FragColor.rgb*.75+.05)*caustic(vW.xz*.22+vW.y*.09)*smoothstep(0.,.4,dp); }
        gl_FragColor.rgb = through(gl_FragColor.rgb, vW);${extra || ""}`);
  };
  return m;
}
const rubber = (color, o) => look(new T.MeshPhysicalMaterial({ color, roughness: .5, specularIntensity: .45, clearcoat: .38, clearcoatRoughness: .12, envMapIntensity: .58, ...o }));

// ---------------------------------------------------------------- The duck, modeled from the logo's outline
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const egg = (x, y, z, a, b, c) => { const k = Math.hypot(x / a, y / b, z / c), g = Math.hypot(x / a / a, y / b / b, z / c / c); return g < 1e-6 ? -b : k * (k - 1) / g; };
function cone(x, y, z, ax, ay, bx, by, ra, rb) { const dx = bx - ax, dy = by - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1); return Math.hypot(x - ax - dx * t, y - ay - dy * t, z) - mix(ra, rb, t); }
function bodyAt(x, y, z) {
  z = Math.abs(z);
  let d = egg(x - .06, y - .06, z, 1.42, .64, .98);
  d = smin(d, egg(x - .75, y - .2, z, .74, .6, .72), .3);                   // chest
  d = smin(d, cone(x, y, z * .72, -.95, .18, -1.5, .74, .42, .07), .42);    // tail
  d = smin(d, egg(x + .24, y - .2 + (x + .24) * .22, z - .86, .74, .33, .25), .07);            // wing
  d = smin(d, Math.hypot(x - .34, y - 1.3, z) - .77, .26);                  // head
  return Math.max(d, -y - .5 + .04 * x * x);                                // flat base, so it can stand
}
function billAt(x, y, z) {
  const u = egg(x - 1.08, y - 1.17 - Math.max(0, x - 1) ** 2 * .22, z, .6, .17, .41), l = egg(x - 1.02, y - 1.0, z, .47, .13, .32);
  return smin(u, l, .05);
}
// Surface nets: turns a distance function into a smooth mesh.
function mesh(f, lo, hi, s) {
  const [X, Y, Z] = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / s) + 1), F = new Float32Array(X * Y * Z), id = new Int32Array(X * Y * Z).fill(-1), at = (i, j, k) => i + X * (j + Y * k);
  for (let k = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) F[at(i, j, k)] = f(lo[0] + i * s, lo[1] + j * s, lo[2] + k * s);
  const pos = [], nor = [], idx = [], E = [], g = new Float32Array(8), e = .004;
  for (let a = 0; a < 8; a++) for (let b = 0; b < 3; b++) if (!(a & (1 << b))) E.push([a, a | (1 << b)]);
  for (let k = 0; k < Z - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) {
    let m = 0;
    for (let c = 0; c < 8; c++) { g[c] = F[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; if (g[c] < 0) m++; }
    if (!m || m === 8) continue;
    let x = 0, y = 0, z = 0, q = 0, nx, ny, nz;
    for (const [a, b] of E) if ((g[a] < 0) !== (g[b] < 0)) { const t = g[a] / (g[a] - g[b]); x += mix(a & 1, b & 1, t); y += mix((a >> 1) & 1, (b >> 1) & 1, t); z += mix(a >> 2, b >> 2, t); q++; }
    x = lo[0] + (i + x / q) * s; y = lo[1] + (j + y / q) * s; z = lo[2] + (k + z / q) * s;
    for (let r = 0; r < 2; r++) {
      const d = f(x, y, z); nx = f(x + e, y, z) - f(x - e, y, z); ny = f(x, y + e, z) - f(x, y - e, z); nz = f(x, y, z + e) - f(x, y, z - e);
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; x -= nx * d; y -= ny * d; z -= nz * d;
    }
    id[at(i, j, k)] = pos.length / 3; pos.push(x, y, z); nor.push(nx, ny, nz);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) {
    const a = F[at(i, j, k)] < 0;
    if (a !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !a);
    if (a !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !a);
    if (a !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !a);
  }
  const o = new T.BufferGeometry();
  o.setAttribute("position", new T.BufferAttribute(new Float32Array(pos), 3)); o.setAttribute("normal", new T.BufferAttribute(new Float32Array(nor), 3)); o.setIndex(idx);
  return o;
}
function duckMaker() {
  const body = mesh(bodyAt, [-1.75, -.7, -1.2], [1.65, 2.2, 1.2], .045), bill = mesh(billAt, [.45, .85, -.5], [1.8, 1.5, .5], .03);
  const eye = new T.SphereGeometry(.135, 24, 16);
  const yellow = rubber(0xFFB21E), orange = rubber(0xF2762E), ink = rubber(0x1E1E24, { roughness: .2 });
  return () => {
    const g = new T.Group(), add = (geo, m) => { const o = new T.Mesh(geo, m); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    add(body, yellow); add(bill, orange);
    for (const s of [1, -1]) { const e = add(eye, ink), n = V(.46, .22, .56 * s).normalize(); e.position.set(.34, 1.3, 0).addScaledVector(n, .72); e.quaternion.setFromUnitVectors(V(0, 0, 1), n); e.scale.set(1, 1.12, .62); }
    return g;
  };
}

// ---------------------------------------------------------------- Rafts: a pool float carrying an app's window
function roundRect(w, h, r) {
  const s = new T.Shape(), x = w / 2 - r, y = h / 2 - r, q = Math.PI / 2;
  s.moveTo(-x, -h / 2); s.lineTo(x, -h / 2); s.absarc(x, -y, r, -q, 0); s.lineTo(w / 2, y); s.absarc(x, y, r, 0, q); s.lineTo(-x, h / 2); s.absarc(-x, y, r, q, 2 * q); s.lineTo(-w / 2, -y); s.absarc(-x, -y, r, 2 * q, 3 * q);
  return s;
}
function raft({ color, deck, image, edge, side }, aniso, loaded) {
  const g = new T.Group(), add = (geo, m, p) => { const o = new T.Mesh(geo, m); o.castShadow = o.receiveShadow = true; (p || g).add(o); return o; };
  const W = 5, D = 2.3, pts = roundRect(W, D, 1).getSpacedPoints(72).slice(0, -1).map((p) => V(p.x, 0, p.y));
  add(new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), 160, .33, 24, true), rubber(color)).position.y = .1;
  const d = add(new T.ExtrudeGeometry(roundRect(W, D, 1), { depth: .16, bevelEnabled: false, curveSegments: 20 }), rubber(deck)); d.rotation.x = -Math.PI / 2; d.position.y = -.02;
  const w = 3.9, h = w / 1.5545, s = new T.Group(); g.add(s); s.position.set(-side * .42, .14, -.42); s.rotation.x = -.07;
  const back = add(new T.ExtrudeGeometry(roundRect(w + .1, h + .1, .13), { depth: .1, bevelSize: .03, bevelThickness: .03, bevelSegments: 4, curveSegments: 10 }), rubber(edge, { roughness: .35 }), s); back.position.set(0, h / 2, -.14);
  const face = new T.ShapeGeometry(roundRect(w, h, .09), 10), p = face.attributes.position, uv = face.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5);
  const t = new T.TextureLoader().load(image, loaded, undefined, loaded); t.colorSpace = T.SRGBColorSpace; t.anisotropy = aniso;
  const f = new T.Mesh(face, look(new T.MeshBasicMaterial({ map: t }))); f.position.set(0, h / 2, .002); s.add(f);
  return g;
}

// ---------------------------------------------------------------- Scene
// sections: one page section per camera stop. words: the text inside each. end: the parts of the last one. buttons: one per duck.
// signs: the app names over the rafts. braces: the logo's two paths. onStop: told which stop is showing, and whether it's under water.
export function start({ canvas, sections, words, end, buttons, signs, braces, onPoke, onStop }) {
  const R = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap; R.setClearColor(0xFFF8E6, 0);
  const scene = new T.Scene(), world = new T.Group(), cam = new T.PerspectiveCamera(32, 1, .05, 900); scene.add(world);
  const ptr = { x: 0, y: 0, sx: 0, sy: 0 }, aniso = R.capabilities.getMaxAnisotropy();
  let time = 4, quality = 1, drop = null, ready = false, waiting = 3, raf = 0, heaps;
  const loaded = () => { if (!--waiting) { [5, 4, 3].forEach((q) => { place(q); render(); }); place(p); ready = true; canvas.classList.add("on"); // draws the deep once now, so the first dive doesn't stutter
      last = performance.now(); kick(); } };

  // ---- Light: a bright bathroom with one big window
  {
    const e = new T.Scene();
    e.add(new T.Mesh(new T.SphereGeometry(50, 32, 16), new T.ShaderMaterial({
      side: T.BackSide, vertexShader: "varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: "varying vec3 p;void main(){gl_FragColor=vec4(mix(mix(vec3(.42,.5,.82),vec3(.95,.88,.74),smoothstep(-.25,.08,p.y)),vec3(1.05,1.,.92),smoothstep(0.,.8,p.y)),1.);}"
    })));
    const pane = (x, y, z, w, h, i) => { const m = new T.Mesh(new T.BoxGeometry(w, h, .2), new T.MeshBasicMaterial({ color: new T.Color(i, i, i * .95) })); m.position.set(x, y, z); m.lookAt(0, 0, 0); e.add(m); };
    pane(-13, 17, 13, 7, 10, 9); pane(-5, 18, 15, 7, 10, 9); pane(20, 9, 4, 4, 12, 3);
    const pm = new T.PMREMGenerator(R); scene.environment = pm.fromScene(e, .015).texture; pm.dispose();
  }
  const SUN = V(-7, 12, 9), sun = new T.DirectionalLight(0xfff3df, 1.3); sun.position.copy(SUN); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4; sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 8, bottom: -8, near: 1, far: 40 }); scene.add(sun, sun.target);

  // ---- Everything that floats. draft: how deep it sits. yaw: which way it faces. reach: its size on the water. shy: how far it drifts aside at a stop with `apart`.
  const floats = [], ducks = {}, newDuck = duckMaker();
  function float(o, x, z, yaw, draft, reach, bob, shy = 0) { const f = { o, x, z, yaw, draft, reach, bob, shy, push: 0, v: 0 }; o.position.set(x, 0, z); world.add(o); floats.push(f); return f; }
  function rider(name, g, s) { const d = newDuck(), hold = new T.Group(); d.scale.setScalar(s); hold.add(d); g.add(hold); ducks[name] = { hold, size: s, sq: 0, sv: 0 }; return { d, hold }; }

  const hero = new T.Group(); rider("hero", hero, 1.24);
  const fHero = float(hero, -2.3, 1.5, -.62, .02, 1.1, 1, -8);

  const sat = raft({ color: 0x9BE000, deck: 0xFFFFFF, edge: 0xB9C8F2, image: "apps/satellite.png", side: 1 }, aniso, loaded);
  { // the Satellite duck: an orbit ring and a solar panel
    const { d, hold } = rider("satellite", sat, .5); hold.position.set(2.02, .4, .52); hold.rotation.y = -.85;
    const ring = new T.Mesh(new T.TorusGeometry(1.8, .06, 12, 90), rubber(0x0231CC)); ring.quaternion.setFromUnitVectors(V(0, 0, 1), V(.02, 1, .52).normalize()); ring.position.set(0, .72, 0); ring.castShadow = true; d.add(ring);
    const panel = new T.Group(); panel.add(new T.Mesh(new T.RoundedBoxGeometry(1.04, .05, .7, 2, .02), rubber(0xffffff)));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const c = new T.Mesh(new T.RoundedBoxGeometry(.3, .04, .3, 2, .02), rubber(0x0231CC, { roughness: .2 })); c.position.set(i * .33 - .33, .03, j * .33 - .165); c.castShadow = true; panel.add(c); }
    panel.scale.setScalar(1.25); panel.position.set(-1.05, 1.5, .1); panel.rotation.set(.95, 0, .42); d.add(panel);
  }
  const fSat = float(sat, -7, -1.6, .3, .02, 1.7, .7, -8);

  const fet = raft({ color: 0x2C8069, deck: 0xF4EFE2, edge: 0x17382F, image: "apps/fettle.png", side: 1 }, aniso, loaded);
  { // the Fettle duck: a repairer's magnifier over one eye, and a screwdriver under its wing
    const { d, hold } = rider("fettle", fet, .5); hold.position.set(2.02, .4, .52); hold.rotation.y = -.85;
    const add = (geo, m, g) => { const o = new T.Mesh(geo, m); o.castShadow = true; g.add(o); return o; }, dark = rubber(0x17382F), copper = rubber(0xE8672F), steel = rubber(0xC9D2D6, { roughness: .25 });
    const n = V(.46, .22, .56).normalize(), lens = new T.Group(); lens.position.set(.34, 1.3, 0).addScaledVector(n, .86); lens.quaternion.setFromUnitVectors(V(0, 0, 1), n); d.add(lens);
    add(new T.TorusGeometry(.33, .065, 14, 48), copper, lens);
    const glass = add(new T.CircleGeometry(.32, 40), look(new T.MeshPhysicalMaterial({ color: 0xDDF3FF, transparent: true, opacity: .28, roughness: .05, clearcoat: 1 })), lens); glass.castShadow = false;
    d.children[2].scale.multiplyScalar(1.45); // the eye looks bigger behind it
    const strap = add(new T.TorusGeometry(.755, .05, 12, 80), dark, d); strap.position.set(.34, 1.47, 0); strap.quaternion.setFromUnitVectors(V(0, 0, 1), V(-.14, 1, 0).normalize());
    const tool = new T.Group(); tool.position.set(-.98, 1.02, .42); tool.rotation.z = .34; d.add(tool);
    add(new T.RoundedBoxGeometry(.36, .95, .36, 4, .14), copper, tool).position.y = -.1;
    add(new T.RoundedBoxGeometry(.13, 1.2, .13, 3, .06), steel, tool).position.y = .85;
    add(new T.RoundedBoxGeometry(.27, .3, .07, 2, .03), steel, tool).position.y = 1.5;
  }
  const fFet = float(fet, 2.45, -1.6, 0, .02, 1.7, .7);

  const load = raft({ color: 0xF4581C, deck: 0x2A2B31, edge: 0x2A2B31, image: "apps/loadout.png", side: -1 }, aniso, loaded);
  { // the Loadout duck: carries the logo's stack
    const { d, hold } = rider("loadout", load, .5); hold.position.set(-2.02, .4, .52); hold.rotation.y = -.5;
    [[1, 0xB8441A, 0], [.84, 0xE0561F, .16], [.62, 0xFF6A2B, -.12]].forEach(([w, c, a], i) => { const b = new T.Mesh(new T.RoundedBoxGeometry(w, .3, w * .86, 4, .07), rubber(c)); b.position.set(-.78, .82 + i * .31, 0); b.rotation.y = a; b.castShadow = b.receiveShadow = true; d.add(b); });
  }
  const fLoad = float(load, 8.3, -1.6, -.3, .02, 1.7, .7, 3);

  // ---- Soap foam: heaps on the horizon and a few scraps adrift
  {
    const at = [], heap = (x, z, w, h, n, r) => {
      for (let i = 0; i < n; i++) { const a = rnd() * 6.283, q = Math.sqrt(rnd()), s = r * mix(.45, 1, rnd()) * mix(1, .7, q); at.push([x + Math.cos(a) * q * w, Math.max(0, h * (1 - q * q) * mix(.35, 1, rnd())) - s * .15, z + Math.sin(a) * q * w * .5, s]); }
    };
    heap(-19, -24, 9, 4.6, 210, 1.15); heap(-8, -30, 7, 2.3, 110, 1); heap(6, -31, 8, 3, 130, 1.05); heap(20, -25, 10, 5.4, 240, 1.2); heap(-33, -20, 9, 6, 150, 1.4); heap(35, -20, 9, 4.6, 150, 1.4); const far = at.length;
    [[-3.6, -4.4], [5.4, -5], [-10, 1.1], [10.6, .8], [1.6, 2.7], [-11.5, -5], [12, -5.5]].forEach(([x, z], i) => heap(x, z, .5 + (i % 3) * .16, .2, 34, .15));
    const suds = look(new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: .35, clearcoat: .35, clearcoatRoughness: .08, envMapIntensity: .62 })), M = new T.Matrix4();
    const put = (list, geo) => { const m = new T.InstancedMesh(geo, suds, list.length); list.forEach(([x, y, z, s], i) => m.setMatrixAt(i, M.makeScale(s, s, s).setPosition(x, y, z))); m.frustumCulled = false; world.add(m); return m; };
    heaps = put(at.slice(0, far), new T.SphereGeometry(1, 16, 10)); put(at.slice(far), new T.SphereGeometry(1, 18, 12));
  }

  // ---- The bottom: the studio logo, for real
  const deep = new T.Group(); deep.position.y = FLOOR; scene.add(deep);
  {
    const floor = new T.Mesh(new T.CircleGeometry(90, 48), look(new T.MeshStandardMaterial({ color: 0x23408c, roughness: .95, envMapIntensity: .3 }), "float far_=max(smoothstep(6.,34.,length(vW.xz)),1.-smoothstep(8.,15.,-uCam.y)); gl_FragColor.rgb=mix(gl_FragColor.rgb, through(vec3(0.),uCam+normalize(vW-uCam)*500.), far_);")); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; deep.add(floor);
    const foam = rubber(0xFFF8E6);
    braces.forEach((el, i) => {
      const L = el.getTotalLength(), s = new T.Shape(), pts = Array.from({ length: 260 }, (_, k) => { const p = el.getPointAtLength(L * k / 260); return [p.x, p.y]; });
      const xs = pts.map((p) => p[0]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, by = Math.max(...pts.map((p) => p[1]));
      pts.forEach(([x, y], k) => s[k ? "lineTo" : "moveTo"]((x - cx) / 100, (by - y) / 100));
      const b = new T.Mesh(new T.ExtrudeGeometry(s, { depth: .42, bevelSize: .035, bevelThickness: .06, bevelSegments: 5 }), foam); b.position.set(i ? 2.75 : -2.75, .07, -.21); b.rotation.y = i ? -.16 : .16; b.castShadow = b.receiveShadow = true; deep.add(b);
    });
    const g = new T.Group(); rider("listener", g, 1.2); g.position.set(-.06, .62, .1); deep.add(g); ducks.listener.home = g;
  }

  // ---- Water surface: a grid of springs on top of a slow swell. Everything afloat reads its height.
  const N = 176, SPAN = 30, cell = SPAN / N, h = new Float32Array(N * N), v = new Float32Array(N * N), half = new Uint16Array(N * N);
  const ripple = new T.DataTexture(half, N, N, T.RedFormat, T.HalfFloatType); ripple.minFilter = ripple.magFilter = T.LinearFilter; ripple.needsUpdate = true;
  const mirror = new T.WebGLRenderTarget(4, 4, { samples: 2 });
  const swell = (x, z, t) => .05 * Math.sin(x * .55 + t * .9) + .04 * Math.sin(x * .3 + z * .8 - t * .75) + .025 * Math.sin(z * 1.3 - x * .7 + t * 1.3);
  const grid = (x) => (x / SPAN + .5) * N - .5;
  function height(x, z) { return h[clamp(Math.round(grid(x)), 0, N - 1) + clamp(Math.round(grid(z)), 0, N - 1) * N] + swell(x, z, time); }
  function splash(x, z, power, r) {
    const ci = grid(x), cj = grid(z), q = r / cell, w = Math.ceil(q * 2.5);
    for (let j = Math.max(1, Math.floor(cj - w)); j <= Math.min(N - 2, cj + w); j++) for (let i = Math.max(1, Math.floor(ci - w)); i <= Math.min(N - 2, ci + w); i++) v[i + j * N] += power * Math.exp(-((i - ci) ** 2 + (j - cj) ** 2) / (q * q));
  }
  const surface = (() => {
    const n = 230, p = new Float32Array((n + 1) ** 2 * 3), ix = [], warp = (u) => u * 13 + Math.sign(u) * Math.abs(u) ** 7 * 420; // fine near the ducks, coarse at the horizon
    for (let j = 0, k = 0; j <= n; j++) for (let i = 0; i <= n; i++, k += 3) { p[k] = warp(i / n * 2 - 1); p[k + 2] = warp(j / n * 2 - 1); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = i + j * (n + 1), b = a + 1, c = a + n + 1, d = c + 1; ix.push(a, c, b, b, c, d); }
    const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(p, 3)); g.setIndex(ix);
    const HEIGHT = `uniform sampler2D uH; const float SPAN=${SPAN.toFixed(1)};
      float swell(vec2 p){ return .05*sin(p.x*.55+uT*.9)+.04*sin(p.x*.3+p.y*.8-uT*.75)+.025*sin(p.y*1.3-p.x*.7+uT*1.3); }
      float hgt(vec2 p){ vec2 q=p/SPAN+.5, e=smoothstep(0.,.06,q)*(1.-smoothstep(.94,1.,q)); return swell(p)+texture2D(uH,q).r*e.x*e.y; }`;
    const m = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: { ...G, uH: { value: ripple }, uM: { value: mirror.texture }, uRes: { value: new T.Vector2() }, uSun: { value: SUN.clone().normalize() } },
      transparent: true, side: T.DoubleSide, forceSinglePass: true,
      vertexShader: "varying vec3 vW;uniform float uT;" + HEIGHT + "void main(){vec3 p=position;p.y=hgt(p.xz);vW=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}",
      fragmentShader: "varying vec3 vW;" + LOOK + HEIGHT + `uniform sampler2D uM; uniform vec2 uRes; uniform vec3 uSun;
      void main(){
        vec2 p = vW.xz; float L = length(uCam-vW), e = .09;
        vec2 g = vec2(hgt(p+vec2(e,0.))-hgt(p-vec2(e,0.)), hgt(p+vec2(0.,e))-hgt(p-vec2(0.,e)))/(2.*e);
        float near = exp(-L*.035);
        g += near*.045*vec2(sin(p.x*3.1+p.y*1.7+uT*1.6)+sin(p.x*5.3-p.y*3.9-uT*2.1)*.6, sin(p.y*3.7-p.x*1.3+uT*1.4)+sin(p.y*6.1+p.x*4.3+uT*1.9)*.6);
        vec3 n = normalize(vec3(-g.x,1.,-g.y)), V = normalize(uCam-vW), c; float a;
        if (uCam.y > vW.y) {
          float nv = max(dot(n,V),0.), F = .03+.8*pow(1.-nv,4.);
          vec2 uv = gl_FragCoord.xy/uRes + vec2(n.x, -abs(n.z)*.6)*.16*min(1.,9./L);
          vec4 r = texture2D(uM, uv); vec3 ref = mix(skyc(abs(reflect(-V,n).y)), r.rgb/max(r.a,.001), r.a);
          vec3 b = mix(WATER*.92, vec3(.42,.6,.95), clamp(.22+vW.y*1.5+(g.x*.6-g.y)*1.1,0.,1.));
          float s = pow(max(dot(n,normalize(V+uSun)),0.),260.);
          c = mix(b, ref, F) + s*.9*FOAM; a = clamp(mix(.62,1.,F*1.4)+s,0.,1.);
          float f = haze(L); c = mix(c, skyc(0.), f); a = mix(a,1.,f);
        } else {
          float nv = abs(dot(n,V)), w = smoothstep(.3,.8,nv+(g.x+g.y)*.9);
          c = mix(vec3(.24,.44,.88), vec3(.78,.88,1.), w); a = mix(.97,.62,w);
          c = mix(c, deepc(uCam.y-V.y*min(L,.8/max(uK,.06))), 1.-exp(-L*uK));
        }
        gl_FragColor = vec4(c,a);
      }`
    }));
    m.frustumCulled = false; m.renderOrder = 1; scene.add(m); return m;
  })();

  // ---- Sky and open water, behind everything
  const sky = new T.Mesh(new T.SphereGeometry(500, 48, 32), new T.ShaderMaterial({
    uniforms: G, side: T.BackSide, depthWrite: false,
    vertexShader: "varying vec3 vW;void main(){vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}",
    fragmentShader: "varying vec3 vW;" + LOOK + `void main(){
      vec3 d=normalize(vW-uCam), c=through(skyc(max(d.y,0.)),vW);
      if(uCam.y<0.){ float a=atan(d.x,-d.z+.0001)*9.+d.y*1.2, r=sin(a+uT*.11)*.5+sin(a*2.3-uT*.17)*.3+sin(a*4.1+uT*.07)*.2;
        c+=vec3(.16,.22,.3)*max(r,0.)*smoothstep(-.02,.6,d.y)*exp(uCam.y*.13)*(1.-smoothstep(-.8,0.,uCam.y)); }
      gl_FragColor=vec4(c,1.); }`
  }));
  sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);

  // ---- Bubbles
  const bub = Array.from({ length: 90 }, () => ({ x: mix(-9, 9, rnd()), z: mix(-9, 5, rnd()), y: mix(FLOOR, -.3, rnd()), s: mix(.02, .085, rnd() ** 2), w: rnd() * 6 })), BM = new T.Matrix4();
  const bubbles = new T.InstancedMesh(new T.SphereGeometry(1, 16, 12), new T.ShaderMaterial({
    uniforms: G, transparent: true, depthWrite: false,
    vertexShader: "varying vec3 vW,vN;void main(){vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vW=w.xyz;vN=normal;gl_Position=projectionMatrix*viewMatrix*w;}",
    fragmentShader: "varying vec3 vW,vN;" + LOOK + "void main(){vec3 V=normalize(uCam-vW),n=normalize(vN);float r=pow(1.-abs(dot(n,V)),2.),s=smoothstep(.93,.97,dot(n,normalize(vec3(-.4,.8,.5))));gl_FragColor=vec4(vec3(.8,.9,1.),(r*.7+s*.9+.05)*exp(-length(uCam-vW)*.05)*step(uCam.y,0.));}"
  }), bub.length);
  bubbles.frustumCulled = false; bubbles.renderOrder = 2; scene.add(bubbles);

  // ---- Camera stops, one per section.
  // at: what it looks at. from: from which direction. w, h: how much has to fit. x, y: where on the screen that lands (0 is the middle).
  // apart: the others drift aside, for a raft with neighbors on both sides.
  const wide = [
    { at: [.65, .95, 0], from: [0, .1, 1], w: 20.5, h: 7.2, x: 0, y: .19 },
    { at: [-6.9, 1.2, -1.4], from: [.16, .1, 1], w: 10.1, h: 5.2, x: .2, y: .12 },
    { at: [2.55, 1.2, -1.4], from: [.04, .1, 1], w: 10.1, h: 5.2, x: .2, y: .12, apart: 1 },
    { at: [8.2, 1.2, -1.4], from: [-.16, .1, 1], w: 10.1, h: 5.2, x: -.2, y: .12 },
    { at: [-2.3, -1.1, 0], from: [.12, -.34, 1], w: 13.5, h: 7, x: .12, y: -.22 },
    { at: [0, FLOOR + 1.75, 0], from: [.1, .1, 1], w: 17.6, h: 7.4, x: -.245, y: .04 }
  ], tall = [
    { at: [-2.3, .9, 0], from: [0, .16, 1], w: 7.4, h: 6, x: 0, y: .2 },
    { at: [-6.95, 1.2, -1.4], from: [.1, .16, 1], w: 5.9, h: 5, x: 0, y: .2 },
    { at: [2.5, 1.2, -1.4], from: [.04, .16, 1], w: 5.9, h: 5, x: 0, y: .2, apart: 1 },
    { at: [8.25, 1.2, -1.4], from: [-.1, .16, 1], w: 5.9, h: 5, x: 0, y: .2 },
    { at: [-2.3, -1, 0], from: [.12, -.34, 1], w: 7.6, h: 6, x: 0, y: -.26 },
    { at: [0, FLOOR + 1.75, 0], from: [.06, .1, 1], w: 7.6, h: 6, x: 0, y: -.26 }
  ];
  let told = -1, VW = 1, VH = 1, stops = [], marks = [], p = 0;
  const A = V(0, 0, 0), B = V(0, 0, 0), C = V(0, 0, 0), E = V(0, 0, 0);
  function size() {
    VW = canvas.clientWidth; VH = canvas.clientHeight; const r = Math.min(devicePixelRatio || 1, 2, Math.sqrt(3.2e6 / (VW * VH))) * quality;
    R.setPixelRatio(r); R.setSize(VW, VH, false); mirror.setSize(Math.ceil(VW * r / 2), Math.ceil(VH * r / 2)); surface.material.uniforms.uRes.value.set(VW * r, VH * r);
    cam.aspect = VW / VH; const t = Math.tan(cam.fov * Math.PI / 360);
    stops = (VW < 820 || cam.aspect < .95 ? tall : wide).map((s, i) => { const at = V(...s.at), d = Math.max(s.h / 2 / t * (i ? 1 : Math.max(1, 620 / VH)), s.w / 2 / t / cam.aspect); return { at, pos: at.clone().addScaledVector(V(...s.from).normalize(), d), x: s.x, y: s.y, apart: s.apart || 0 }; });
    measure();
  }
  function measure() { marks = sections.map((s) => { const a = s.getBoundingClientRect().top + scrollY; return [a, Math.max(a, a + s.offsetHeight - VH)]; }); }
  function where() { // 0 = first stop, 1.5 = halfway between the second and the third
    const y = scrollY;
    for (let i = 0; i < marks.length; i++) if (y <= marks[i][1]) return !i || y >= marks[i][0] ? i : i - 1 + (y - marks[i - 1][1]) / (marks[i][0] - marks[i - 1][1]);
    return marks.length - 1;
  }
  const now = { pos: V(0, 2, 20), at: V(0, 0, 0), x: 0, y: 0, apart: 0 }; // where the camera is
  function between(a, b, t) { now.pos.lerpVectors(a.pos, b.pos, t); now.at.lerpVectors(a.at, b.at, t); now.x = mix(a.x, b.x, t); now.y = mix(a.y, b.y, t); now.apart = mix(a.apart, b.apart, t); }
  function place(q) {
    const i = clamp(Math.floor(q), 0, stops.length - 2); between(stops[i], stops[i + 1], ease(q - i));
    now.y -= Math.max(0, scrollY - marks[marks.length - 1][0]) / VH; aim();
  }
  function aim() {
    A.copy(now.pos); A.x += ptr.sx * .35;
    cam.position.copy(A); cam.lookAt(now.at); cam.setViewOffset(VW, VH, -now.x * VW, -now.y * VH, VW, VH); cam.updateMatrixWorld();
    G.uCam.value.copy(A); G.uK.value = mix(.011, 1, ease(A.y + .7));
  }

  // ---- Slides: fly straight to a stop. The words fade out, the page moves while they're gone, and the new ones fade in.
  let trip = null, rested = 0;
  const glide = (t) => { t = clamp(t, 0, 1); return t < .5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2; };
  const jump = (i) => scrollTo({ top: i ? Math.ceil(marks[i][0]) : 0, behavior: "instant" });
  const heading = () => trip ? trip.to : Math.round(where());
  function go(i) {
    i = clamp(i, 0, stops.length - 1); if (!ready || (trip && trip.to === i)) return;
    const from = { pos: now.pos.clone(), at: now.at.clone(), x: now.x, y: now.y, apart: now.apart }, far = from.pos.distanceTo(stops[i].pos);
    trip = { from, to: i, t: 0, time: clamp(900 + far * 45, 1100, 1900), start0: trip ? trip.start0 && !trip.moved : p < .3, back: from.pos.y > 0 && stops[i].pos.y > 0 && far > 3 ? 1.6 : 0, shown: trip ? trip.o : 1, o: 1, moved: false }; kick();
  }
  function fly(dt) {
    trip.t += dt / trip.time; const k = trip, t = glide(k.t);
    between(k.from, stops[k.to], t); now.pos.z += Math.sin(Math.PI * t) * k.back;
    k.o = k.moved ? ease((k.t - .62) / .38) : k.shown * (1 - ease(k.t / .28));
    if (!k.moved && k.t >= .3) { k.moved = true; k.o = 0; jump(k.to); }
    if (k.t >= 1) { p = k.to; trip = null; rested = performance.now(); }
    aim();
  }

  // ---- Motion, in steps of 1/60 s
  function physics() {
    time += 1 / 60;
    if (cam.position.y > -6) {
      for (let j = 1; j < N - 1; j++) for (let i = 1, k = j * N + 1; i < N - 1; i++, k++) v[k] = (v[k] + (h[k - 1] + h[k + 1] + h[k - N] + h[k + N] - 4 * h[k]) * .16 - h[k] * .0015) * .988;
      for (let k = 0; k < h.length; k++) h[k] = clamp(h[k] + v[k], -.7, .7);
    }
    for (const f of floats) { f.v = (f.v - f.push * .03) * .93; f.push += f.v; }
    for (const n in ducks) { const d = ducks[n]; d.sv = (d.sv - d.sq * .16) * .86; d.sq += d.sv; }
    ptr.sx += (ptr.x - ptr.sx) * .04; ptr.sy += (ptr.y - ptr.sy) * .04;
    for (const b of bub) { b.y += .008 + b.s * .16; if (b.y > -.1) b.y = FLOOR + .2; }
    if (drop) { // the duck falls in once, when the page opens
      drop.t += 1 / 60; drop.y = 9 - 13 * Math.max(0, drop.t) ** 2;
      if (drop.y <= 0) { drop = null; fHero.v = -.085; splash(fHero.x, fHero.z, -.15, .95); ducks.hero.sv = .05; }
    }
  }
  const tip = new T.Quaternion(), UP = V(0, 1, 0), NR = V(0, 1, 0);
  function pose() {
    for (const f of floats) {
      const r = f.reach, x = f.o.position.x = f.x + f.shy * now.apart, l = height(x - r, f.z), q = height(x + r, f.z), a = height(x, f.z - r * .6), b = height(x, f.z + r * .6);
      f.o.position.y = (l + q + a + b) / 4 + f.push - f.draft + (drop && f === fHero ? drop.y : 0);
      NR.set((l - q) / (2 * r) * f.bob, 1, (a - b) / (1.2 * r) * f.bob).normalize(); tip.setFromUnitVectors(UP, NR);
      f.o.quaternion.setFromAxisAngle(UP, f.yaw + (f === fHero ? ptr.sx * .75 : 0)).premultiply(tip);
    }
    for (const n in ducks) { const d = ducks[n], s = d.sq; d.hold.scale.set(1 + s * .5, 1 - s, 1 + s * .5); }
    ducks.listener.home.rotation.y = -.42 + ptr.sx * .3;
    bub.forEach((b, i) => bubbles.setMatrixAt(i, BM.makeScale(b.s, b.s, b.s).setPosition(b.x + Math.sin(time * 1.3 + b.w) * .12, b.y, b.z))); bubbles.instanceMatrix.needsUpdate = true;
    for (let k = 0; k < h.length; k++) half[k] = T.DataUtils.toHalfFloat(h[k]); ripple.needsUpdate = true;
  }
  function render() {
    G.uT.value = time; pose(); sky.position.copy(cam.position);
    const y = cam.position.y; world.visible = surface.visible = y > -13; heaps.visible = y > -.4; const low = y < -10 ? FLOOR : 0; sun.position.y = SUN.y + low; sun.target.position.y = low; deep.visible = y < -.5;
    if (y > -.6) { // the reflection: the same world, upside down
      const on = deep.visible;
      G.uMode.value = 1; surface.visible = sky.visible = bubbles.visible = deep.visible = false; world.scale.y = -1; sun.position.y = -SUN.y; sun.shadow.intensity = 0; R.shadowMap.autoUpdate = false;
      R.setRenderTarget(mirror); R.clear(); R.render(scene, cam); R.setRenderTarget(null);
      G.uMode.value = 0; surface.visible = sky.visible = bubbles.visible = true; deep.visible = on; world.scale.y = 1; sun.position.y = SUN.y; sun.shadow.intensity = 1; R.shadowMap.autoUpdate = true;
    }
    R.render(scene, cam); overlay();
  }

  // ---- The page on top: fades the words and keeps a real button over each duck
  function overlay() {
    const tell = heading() + (cam.position.y < 0 ? 10 : 0); if (tell !== told) { told = tell; onStop(tell % 10, tell > 9); }
    words.forEach((w, i) => { const o = trip ? trip.o : 1 - ease((Math.abs(p - i) - .12) / .34); w.style.opacity = o.toFixed(3); w.classList.toggle("away", o < .3); });
    end.forEach((w) => { const o = trip ? trip.o : 1; w.style.opacity = o.toFixed(3); w.classList.toggle("away", o < .3); });
    const home = trip ? (heading() === 0 ? ease((trip.t - .62) / .38) : trip.start0 ? 1 - ease(trip.t / .28) : 0) : 1 - ease(p / .3);
    for (const n in signs) { // each app's name, over its window
      const e = signs[n], f = { satellite: fSat, fettle: fFet, loadout: fLoad }[n], side = n === "loadout" ? .42 : -.42, px = [[-1.95, 2.75], [1.95, 2.75], [0, .5]].map(([x, y]) => { E.set(side + x, y, -.5); f.o.localToWorld(E); E.project(cam); return [(E.x + 1) / 2 * VW, (1 - E.y) / 2 * VH]; });
      const l = px[0][0], w = px[1][0] - l, y = Math.min(px[0][1], px[1][1]), on = home > .02 && l > -w * .3 && l + w * .7 < VW;
      e.style.display = on ? "" : "none"; if (on) { e.style.opacity = home.toFixed(3); e.style.width = w.toFixed(1) + "px"; e.style.height = (px[2][1] - y).toFixed(1) + "px"; e.style.transform = `translate(${l.toFixed(1)}px,${y.toFixed(1)}px)`; }
    }
    for (const n in buttons) {
      const b = buttons[n], d = ducks[n]; d.hold.getWorldPosition(C); C.y += d.size * .75; const dist = C.distanceTo(cam.position); E.copy(C).project(cam);
      const r = d.size * 1.35 / dist / Math.tan(cam.fov * Math.PI / 360) * VH / 2, x = (E.x + 1) / 2 * VW, y = (1 - E.y) / 2 * VH;
      const on = E.z < 1 && x > 0 && x < VW && y > 0 && y < VH && (n === "listener" ? cam.position.y < -12 : cam.position.y > -.2);
      b.style.display = on ? "" : "none"; if (on) { b.style.width = b.style.height = (r * 2).toFixed(1) + "px"; b.style.transform = `translate(${(x - r).toFixed(1)}px,${(y - r).toFixed(1)}px)`; }
    }
  }

  // ---- Loop
  let last = 0, owed = 0, slow = 16, count = 0;
  function frame(clock) {
    raf = 0; if (!ready) return; if (!trip && clock - last < 6.5) { kick(); return; } const dt = clamp(clock - last, 0, 100); last = clock;
    owed += Math.min(60, dt); while (owed >= 16.6) { physics(); owed -= 16.6; }
    if (trip) fly(Math.min(dt, 34)); else { p += (where() - p) * (1 - Math.exp(-dt / 110)); place(p); } render();
    if (++count > 40 && dt < 99) { slow = slow * .95 + dt * .05; if (slow > 27 && quality > .5) { quality *= .8; slow = 16; count = 0; size(); } } // a slower PC gets fewer pixels
    raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf && !document.hidden) raf = requestAnimationFrame(frame); }
  addEventListener("scroll", kick, { passive: true });
  document.addEventListener("visibilitychange", () => { last = performance.now(); kick(); });
  size(); new ResizeObserver(() => { size(); kick(); }).observe(canvas); new ResizeObserver(() => { measure(); kick(); }).observe(document.body);

  // One nudge of the wheel, or a key, is one slide. Touch scrolls freely. A view taller than the window scrolls first.
  let pushed = 0, lastPush = 0;
  function nudge(dir) {
    const i = heading(), y = scrollY, room = i === stops.length - 1 ? document.documentElement.scrollHeight - VH : 0;
    if (!trip && i === stops.length - 1 && (dir > 0 ? y < room - 2 : y > marks[i][0] + 2)) { scrollBy({ top: dir * VH * .4, behavior: "smooth" }); return; }
    if (!trip) go(i + dir);
  }
  addEventListener("wheel", (e) => {
    if (e.ctrlKey || !e.deltaY || (e.target.tagName === "TEXTAREA" && e.target.scrollHeight > e.target.clientHeight + 2)) return;
    e.preventDefault(); const t = performance.now(); if (t - lastPush > 200 || Math.sign(e.deltaY) !== Math.sign(pushed)) pushed = 0; lastPush = t;
    if (trip || t - rested < 150) { pushed = 0; return; }
    pushed += e.deltaY * (e.deltaMode ? 33 : 1); if (Math.abs(pushed) >= 30) { nudge(Math.sign(pushed)); pushed = 0; rested = t; }
  }, { passive: false });
  addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || /TEXTAREA|INPUT/.test(e.target.tagName) || (e.key === " " && /BUTTON|^A$/.test(e.target.tagName))) return;
    const d = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, " ": e.shiftKey ? -1 : 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 }[e.key];
    if (d) { e.preventDefault(); nudge(d); } else if (e.key === "Home" || e.key === "End") { e.preventDefault(); go(e.key === "Home" ? 0 : stops.length - 1); }
  });

  // The pointer drags the water with it.
  const ray = new T.Raycaster(), nd = new T.Vector2(); let wet = null;
  addEventListener("pointermove", (e) => {
    ptr.x = e.clientX / VW * 2 - 1; ptr.y = 1 - e.clientY / VH * 2; if (cam.position.y < .2) return;
    ray.setFromCamera(nd.set(ptr.x, ptr.y), cam); const o = ray.ray.origin, d = ray.ray.direction, t = -o.y / d.y, x = o.x + d.x * t, z = o.z + d.z * t;
    if (d.y > -.01 || Math.abs(x) > SPAN / 2 || Math.abs(z) > SPAN / 2) { wet = null; return; }
    if (wet) splash(x, z, -Math.min(.03, Math.hypot(x - wet.x, z - wet.z) * .045), .34); wet = { x, z };
  }, { passive: true });

  function poke(n) {
    const d = ducks[n], f = { hero: fHero, satellite: fSat, fettle: fFet, loadout: fLoad }[n]; d.sv += .085; if (!f) return;
    d.hold.getWorldPosition(C); f.v -= n === "hero" ? .05 : .022; splash(C.x, C.z, n === "hero" ? -.09 : -.05, n === "hero" ? .9 : .7);
  }
  for (const n in buttons) buttons[n].addEventListener("click", () => { onPoke(n); poke(n); });

  p = where(); if (p < .5) drop = { t: -.35, y: 9 }; place(p);
  return { go, poke, stats: () => ({ quality, slow, p, y: cam.position.y, calls: R.info.render.calls, tris: R.info.render.triangles }) };
}
