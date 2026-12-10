// Meridyen Evleri — daire vitrini (Three.js). Çekirdek: insaat-portfoy-gezinti/web/app.js (yükleme, kesit, yürüme).
// Bu sürüm: açılış ekranı, kat kesitinde daire seçimi, çatı ve sokak noktaları, gündüz/gece geçişi.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

// satış ofisi bilgisi (örnek proje: gerçek numara konunca değiştir)
const ILETISIM = { tel: '+905000000000', telYazi: '+90 500 000 00 00', wa: '905000000000' };

const V = document.documentElement.dataset.varlik || 'varlik/';   // yayında ortak 3B varlıklar üst klasörde
const M = 'varlik/';                                                 // vitrine özel: vitrin.json, medya/
const S = '?v=23';
const DOKUN = matchMedia('(pointer: coarse)').matches;
if (DOKUN) document.body.classList.add('dokunmatik');
const CEPHE_GRUP = ['kat_zemin', 'kat_kat1', 'kat_kat2', 'kat_kat3', 'kat_cati', 'kat_bodrum', 'dograma', 'dis', 'pergola'];
const KAT_Z = [-3.1, 0, 3.1, 6.2, 9.3];
const KAT_KISA = ['B', 'Z', '1', '2', '3'];
const b2t = (x, y, z) => new THREE.Vector3(x, z, -y);   // Blender (z yukarı) -> three (y yukarı)
const $ = s => document.querySelector(s);

// ------------------------------------------------------------------ temel
const tuval = $('#sahne');
const renderer = new THREE.WebGLRenderer({ canvas: tuval, antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: !DOKUN });
renderer.localClippingEnabled = true;
renderer.setPixelRatio(Math.min(devicePixelRatio, DOKUN ? 1.25 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;

const sahne = new THREE.Scene();
const dikeyFov = () => innerWidth < innerHeight ? 68 : 42;
const kamera = new THREE.PerspectiveCamera(dikeyFov(), innerWidth / innerHeight, 0.1, 900);
kamera.position.copy(b2t(-14, -34, 7));

const orbit = new OrbitControls(kamera, tuval);
orbit.target.copy(b2t(11, 6, 6));
orbit.enableDamping = true; orbit.dampingFactor = 0.07;
orbit.maxPolarAngle = Math.PI * 0.495; orbit.minDistance = 2; orbit.maxDistance = 160;
orbit.autoRotateSpeed = -0.35;
orbit.update();
const yurume = new PointerLockControls(kamera, document.body);

const yarim = new THREE.HemisphereLight(0xdfeaf5, 0x6f6455, 1.4);
const gunes = new THREE.DirectionalLight(0xfff1df, 2.2);
gunes.position.copy(b2t(30, -40, 45));
sahne.add(yarim, gunes);

// ------------------------------------------------------------------ gündüz / gece
// Işık haritaları gündüz pişti. Gece: bina içi (plan izi, çatı altı) sıcak, dışarısı lacivert tonlanır;
// cam hafif ışır, sokak lambalarına parıltı + zemin ışık havuzu eklenir.
const GECE = { value: 1 };
let geceHedef = 1;
const ICSICAK = new THREE.Color(1.0, 0.8, 0.56), DISSOGUK = new THREE.Color(0.075, 0.095, 0.165);
function geceYama(m, hepIc) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uGece = GECE;
    sh.uniforms.uSicak = { value: ICSICAK }; sh.uniforms.uSoguk = { value: DISSOGUK };
    sh.vertexShader = 'varying vec3 vDunya;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n vDunya = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vDunya;\nuniform float uGece; uniform vec3 uSicak; uniform vec3 uSoguk;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      `#include <map_fragment>
      {
        // three: x doğu, y yukarı, -z kuzey. Bina izi 0..20 x 0..14; çatı 12.4; çatı terasları (z>=9.3, kuzey<5) dışarıdır
        float bx = vDunya.x, by = -vDunya.z, bz = vDunya.y;
        float ic = ${hepIc ? '1.0' : `step(0.04, bx) * step(bx, 19.96) * step(0.04, by) * step(by, 13.96) * step(bz, 12.38)
          * (1.0 - step(9.28, bz) * step(by, 4.56) * (1.0 - step(7.45, bx) * step(bx, 10.75) * step(4.5, by)))`};
        vec3 ton = mix(uSoguk, uSicak, ic);
        diffuseColor.rgb *= mix(vec3(1.0), ton, uGece);
      }`);
  };
  m.customProgramCacheKey = () => 'gece' + (hepIc ? 1 : 0);
}
const camlar = [];
function camGuncelle() {
  const g = GECE.value;
  for (const m of camlar) {
    m.color.setRGB(0.81 + 0.19 * g, 0.88 - 0.1 * g, 0.9 - 0.35 * g);
    m.emissive.setRGB(0.32 * g, 0.2 * g, 0.08 * g);
    m.opacity = 0.18 + 0.1 * g;
  }
  sahne.environmentIntensity = 0.6 - 0.45 * g;
  yarim.intensity = 1.4 - 0.5 * g; gunes.intensity = 2.2 - 1.9 * g;
  if (sahne.fog) sahne.fog.density = 0.006 * g;
  parilti.forEach(p => p.material.opacity = p.userData.op * g);
}
// gökyüzü: gündüz HDR görüntü, gece yumuşak geçişli lacivert + birkaç yıldız
let gunduzGok = null;
const geceGok = (() => {
  const c = document.createElement('canvas'); c.width = 16; c.height = 512;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#03060d'); g.addColorStop(0.5, '#0b1527'); g.addColorStop(0.78, '#1d2c46'); g.addColorStop(1, '#3a3a4a');
  x.fillStyle = g; x.fillRect(0, 0, 16, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
sahne.background = geceGok;
sahne.fog = new THREE.FogExp2(0x101a2b, 0.006);
new THREE.TextureLoader().load(V + 'gok.jpg', t => {
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  gunduzGok = t;
  sahne.backgroundRotation = new THREE.Euler(0, THREE.MathUtils.degToRad(110), 0);
  sahne.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(t).texture;
  camGuncelle(); if (geceHedef < 0.5) sahne.background = t;
}, undefined, () => {});

// sokak lambaları (arsa.py ile aynı konumlar), giriş aydınlatmaları
const parilti = [];
function parlakDoku(ic, dis) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, ic); g.addColorStop(0.25, dis); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const dokuParilti = parlakDoku('rgba(255,236,200,1)', 'rgba(255,190,110,0.45)');
const dokuHavuz = parlakDoku('rgba(255,200,140,0.55)', 'rgba(255,170,90,0.22)');
function lambaKoy(x, y, z, boy, havuzR, zemin) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dokuParilti, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  sp.position.copy(b2t(x, y, z)); sp.scale.setScalar(boy); sp.userData.op = 0.95; sahne.add(sp); parilti.push(sp);
  if (havuzR) {
    const h = new THREE.Mesh(new THREE.PlaneGeometry(havuzR * 2, havuzR * 2), new THREE.MeshBasicMaterial({ map: dokuHavuz, blending: THREE.AdditiveBlending,
      depthWrite: false, transparent: true, fog: false, polygonOffset: true, polygonOffsetFactor: -4 }));
    h.rotation.x = -Math.PI / 2; h.position.copy(b2t(x, y, zemin)); h.userData.op = 0.85; sahne.add(h); parilti.push(h);
  }
}
for (const [x, y, yx, yy] of [[-6, -9.6, 0, -1], [10, -9.6, 0, -1], [26, -9.6, 0, -1], [28.6, 6, 1, 0], [28.6, 22, 1, 0]])
  lambaKoy(x + yx * 0.8, y + yy * 0.8, 5.42, 2.2, 6.5, -0.6);
for (const x of [7.3, 10.9]) lambaKoy(x, -7.15, 0.55, 0.7, 1.6, -0.43);

function temaSec(t) {
  geceHedef = t === 'gece' ? 1 : 0;
  document.body.classList.toggle('gece', t === 'gece'); document.body.classList.toggle('gunduz', t !== 'gece');
  secili($('#tema'), $(`#tema [data-t=${t}]`));
}
function temaAdim(dt) {
  if (Math.abs(GECE.value - geceHedef) < 1e-3) return;
  GECE.value += Math.sign(geceHedef - GECE.value) * Math.min(Math.abs(geceHedef - GECE.value), dt / 1.1);
  sahne.background = GECE.value > 0.5 || !gunduzGok ? geceGok : gunduzGok;
  camGuncelle();
}

// ------------------------------------------------------------------ yükleme
const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
const yukleyici = new GLTFLoader().setDRACOLoader(draco);

const carpisma = [];
const lmMesh = {};
const kapilar = [];
const lameller = [];
const cepheDoku = { modern: {}, tas: {} };
let veri = null, vitrin = null;
const kesitDuz = [];

function malzemeKur(kok, paket) {
  const hepIc = paket.startsWith('ic_');
  kok.traverse(o => {
    const ud = o.userData || {};
    if (o.isMesh) {
      if (ud.lm) {
        const harita = o.material.map;
        if (harita) { harita.colorSpace = THREE.SRGBColorSpace; harita.anisotropy = 8; }
        o.material = new THREE.MeshBasicMaterial({ map: harita, toneMapped: false,
          side: ud.lm.startsWith('ic_') ? THREE.DoubleSide : THREE.FrontSide });
        geceYama(o.material, ud.lm.startsWith('ic_') || ud.lm === 'merdiven');
        (lmMesh[ud.lm] ||= []).push(o);
        if (CEPHE_GRUP.includes(ud.lm) && harita) cepheDoku.modern[ud.lm] = harita;
        if (!ud.lm.startsWith('pergola') && ud.lm !== 'dograma') carpisma.push(o);
      } else if (ud.cam || /_cam$/.test(o.name)) {
        o.material = new THREE.MeshPhysicalMaterial({ color: 0xcfe0e6, metalness: 0, roughness: 0.04, transparent: true,
          opacity: 0.18, envMapIntensity: 1.2, depthWrite: false, side: THREE.DoubleSide });
        o.renderOrder = 2; camlar.push(o.material);
      } else if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach(m => { if (m.map) m.map.anisotropy = 4; m.envMapIntensity = 0.8; if (m.transparent || m.alphaTest) m.alphaTest = 0.4; geceYama(m, hepIc); });
      }
      if (paket !== 'arsa') (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.clippingPlanes = kesitDuz; });
      if (carpisma.includes(o) || ud.kapi || o.parent?.userData?.mentese_yon !== undefined || !DOKUN) o.geometry.computeBoundsTree?.();
    }
    if (ud.mentese_yon !== undefined) {
      kapilar.push({ nesne: o, q0: o.quaternion.clone(), yon: ud.mentese_yon, max: ud.aci_max || 90, aci: 0, hedef: 0 });
      o.traverse(c => { if (c.isMesh) c.userData.kapi = kapilar[kapilar.length - 1]; });
    }
    if (ud.lamel) lameller.push({ nesne: o, q0: o.quaternion.clone() });
  });
  camGuncelle();
}

function yukle(ad, pay, toplam) {
  return new Promise(res => {
    yukleyici.load(V + ad + '.glb' + S, async g => {
        malzemeKur(g.scene, ad);
        if (DOKUN) await hafiflet(g.scene);
        sahne.add(g.scene); res(g.scene);
      },
      e => { if (e.total) ilerleme((pay + Math.min(1, e.loaded / e.total)) / toplam, ad); },
      () => { console.warn('yüklenemedi', ad); res(null); });
  });
}
async function hafiflet(kok) {
  const isler = new Map();
  kok.traverse(o => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (m.normalMap) { m.normalMap = null; m.needsUpdate = true; }
      if (m.roughnessMap) { m.roughnessMap = null; m.needsUpdate = true; }
      if (m.map && !isler.has(m.map)) isler.set(m.map, m.isMeshBasicMaterial ? 2048 : 512);
    }
  });
  await Promise.all([...isler].map(async ([t, azami]) => {
    const im = t.image; if (!im || !im.width || im.width <= azami) return;
    const w = azami, h = Math.round(im.height * azami / im.width);
    let yeni = null;
    try {
      yeni = await createImageBitmap(im, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
      if (yeni.width !== w) { yeni.close(); yeni = null; }
    } catch (e) { yeni = null; }
    if (!yeni) { yeni = document.createElement('canvas'); yeni.width = w; yeni.height = h; yeni.getContext('2d').drawImage(im, 0, 0, w, h); }
    im.close?.(); t.image = yeni; t.needsUpdate = true;
  }));
}
function bosalt(kok) {
  const ms = new Set();
  kok.traverse(o => { if (!o.isMesh) return; ms.add(o); o.geometry.disposeBoundsTree?.(); o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) { m.map?.dispose(); m.dispose(); } });
  sahne.remove(kok);
  for (let i = carpisma.length - 1; i >= 0; i--) if (ms.has(carpisma[i])) carpisma.splice(i, 1);
  for (const a of [kapilar, lameller]) for (let i = a.length - 1; i >= 0; i--) { let k = false; a[i].nesne.traverse(o => k ||= ms.has(o)); if (k) a.splice(i, 1); }
  for (const g in lmMesh) lmMesh[g] = lmMesh[g].filter(o => !ms.has(o));
}
function ilerleme(o, ad) {
  $('#ilerleme').style.width = (o * 100).toFixed(0) + '%';
  $('#yukleme-metin').textContent = (ad ? ad.replace('ic_', 'Daire ') + ' · ' : '') + (o * 100).toFixed(0) + '%';
}

async function basla() {
  veri = await fetch(V + 'veri.json' + S).then(r => r.json()).catch(() => null);
  vitrin = await fetch(M + 'vitrin.json?v=2').then(r => r.json()).catch(() => null);
  merdivenler = await fetch(V + 'merdiven.json' + S).then(r => r.json()).catch(() => []);
  await fetch(V + 'carpisma.json' + S).then(r => r.json()).then(yurumeHazirla).catch(e => console.warn('çarpışma verisi yok', e));
  arayuzKur();
  for (const [i, ad] of ['bina', 'arsa'].entries()) await yukle(ad, i, 2);
  $('#yukleme').classList.add('bitti');
  modSec('giris', true);
  if (!DOKUN) tumDaireler();
}
const daireYuk = {}, sonKullanim = [];
const AZAMI_DAIRE = DOKUN ? 2 : 6;
function daireYukle(d) {
  sonKullanim.splice(sonKullanim.indexOf(d) >>> 0, sonKullanim.includes(d) ? 1 : 0); sonKullanim.push(d);
  while (sonKullanim.length > AZAMI_DAIRE) {
    const eski = sonKullanim.shift(), p = daireYuk[eski]; delete daireYuk[eski];
    p?.then(k => k && bosalt(k));
  }
  return daireYuk[d] ||= yukle('ic_' + d, 0, 1);
}
async function tumDaireler() { for (const d of ['D1', 'D2', 'D3', 'D4', 'D5', 'D6']) await daireYukle(d); }
function katDaireleri(z) { return vitrin ? vitrin.daireler.filter(d => d.katlar.some(k => Math.abs(k.z - z) < 0.05)).map(d => d.id) : []; }

// ------------------------------------------------------------------ yardımcılar
function bilgi(m, sure = 2200) {
  const e = $('#bilgi'); e.textContent = m; e.classList.add('goster');
  clearTimeout(bilgi.t); bilgi.t = setTimeout(() => e.classList.remove('goster'), sure);
}
function secili(kap, btn) { kap.querySelectorAll('button').forEach(b => b.classList.toggle('secili', b === btn)); }
const katAdi = d => d.katlar.length > 1 ? `${d.katlar[0].ad} + ${d.katlar[1].ad}` : d.katlar[0].ad;

async function cepheSec(c) {
  const yl = new THREE.TextureLoader();
  for (const g of CEPHE_GRUP) {
    if (!lmMesh[g]) continue;
    let t = cepheDoku[c][g];
    if (!t && c === 'tas') {
      t = await yl.loadAsync(`${V}lm/${g}_tas.jpg${S}`).catch(() => null);
      if (!t) continue;
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; cepheDoku.tas[g] = t;
    }
    if (t) lmMesh[g].forEach(m => { m.material.map = t; m.material.needsUpdate = true; });
  }
}

// kat kesiti: seçilen katın 1.4 m üstünden keser
let kesitKat = -1;
function kesit(i) {
  kesitKat = i; kesitDuz.length = 0;
  if (i < 0) return;
  katDaireleri(KAT_Z[i]).forEach(daireYukle);
  kesitDuz.push(new THREE.Plane(new THREE.Vector3(0, -1, 0), KAT_Z[i] + 1.4));
}

// pergola
let pergolaHedef = 55, pergolaAci = 55;
$('#pergola').addEventListener('input', e => { pergolaHedef = +e.target.value; $('#pergola-deger').textContent = pergolaHedef + '°'; });
const EKSEN_LAMEL = new THREE.Vector3(0, 0, -1);
function lamelGuncelle() {
  pergolaAci += (pergolaHedef - pergolaAci) * 0.08;
  const q = new THREE.Quaternion().setFromAxisAngle(EKSEN_LAMEL, THREE.MathUtils.degToRad(pergolaAci - 55));
  lameller.forEach(l => l.nesne.quaternion.copy(l.q0).multiply(q));
}

// kapılar
const Y = new THREE.Vector3(0, 1, 0);
function kapiGuncelle(dt) {
  for (const k of kapilar) {
    if (Math.abs(k.hedef - k.aci) < 0.1) continue;
    k.aci += Math.sign(k.hedef - k.aci) * Math.min(Math.abs(k.hedef - k.aci), 160 * dt);
    k.nesne.quaternion.copy(k.q0).multiply(new THREE.Quaternion().setFromAxisAngle(Y, THREE.MathUtils.degToRad(k.aci * k.yon)));
  }
}
const isin = new THREE.Raycaster(); isin.firstHitOnly = true;
function kapiDene(ndc) {
  isin.setFromCamera(ndc, kamera); isin.far = 3;
  const h = isin.intersectObjects(kapilar.map(k => k.nesne), true)[0];
  if (!h) return false;
  let o = h.object; while (o && !o.userData.kapi && o.parent) o = o.parent;
  const k = h.object.userData.kapi || o.userData.kapi; if (!k) return false;
  k.hedef = k.hedef ? 0 : k.max;
  return true;
}

// ------------------------------------------------------------------ görünüm modları
// giris: açılış (yavaş dönen dış görünüş) · daireler: kat kesiti · cati · sokak · gez: içeride yürüme
let mod = 'giris', oncekiMod = 'daireler';
let ucusDurum = null;
function ucus(p, h, sure = 1.6) { ucusDurum = { p0: kamera.position.clone(), h0: orbit.target.clone(), p, h, t: 0, sure }; }

const KADRAJ = {
  giris: () => [b2t(-15, -33, 6.5), b2t(11, 6, 6.5)],
  daireler: z => innerWidth < innerHeight ? [b2t(16, -15, z + 32), b2t(10, 7, z)] : [b2t(21, -10.5, z + 19), b2t(10, 6, z)],
  cati: () => [b2t(30, -20, 30), b2t(10, 4, 10.5)],
  sokak: () => [b2t(23, -25, 1.7), b2t(9, 0, 5.2)],
};
function modSec(m, ilk) {
  if (mod === 'gez' && m !== 'gez') gezCik();
  if (m !== 'gez') { oncekiMod = m; mod = m; }
  for (const x of ['giris', 'daireler', 'cati', 'sokak']) document.body.classList.toggle('mod-' + x, m === x);
  secili($('#sekmeler'), $(`#sekmeler [data-m=${m}]`));
  orbit.autoRotate = m === 'giris';
  detayKapat(); minikartGizle(); $('#liste').classList.remove('acik');
  orbit.minPolarAngle = 0; orbit.maxPolarAngle = Math.PI * 0.495; orbit.minDistance = 2; orbit.maxDistance = 160;
  if (m === 'giris') { kesit(-1); const [p, h] = KADRAJ.giris(); ilk ? (kamera.position.copy(p), orbit.target.copy(h)) : ucus(p, h, 2); }
  if (m === 'daireler') { katSec(kesitKat >= 0 ? kesitKat : 1); }
  if (m === 'cati') { kesit(-1); const [p, h] = KADRAJ.cati(); ucus(p, h); }
  if (m === 'sokak') { kesit(-1); const [p, h] = KADRAJ.sokak(); ucus(p, h, 2.2); orbit.maxPolarAngle = Math.PI * 0.53; }
  isaretKur();
}
function katSec(i) {
  kesit(i);
  secili($('#katlar'), $(`#katlar [data-k="${i}"]`));
  const [p, h] = KADRAJ.daireler(KAT_Z[i]); ucus(p, h, 1.3);
  vurguKaldir(); isaretKur();
}

// ------------------------------------------------------------------ işaretler (3B noktaya bağlı HTML)
const isaretler = [];   // {el, p (three), tur, veri}
function isaretKur() {
  const kap = $('#isaretler'); kap.innerHTML = ''; isaretler.length = 0;
  if (!vitrin) return;
  if (mod === 'daireler' && kesitKat >= 0) {
    const z = KAT_Z[kesitKat];
    for (const d of vitrin.daireler) {
      const k = d.katlar.find(k => Math.abs(k.z - z) < 0.05); if (!k) continue;
      const el = document.createElement('div'); el.className = 'isaret'; el.textContent = d.id;
      el.onmouseenter = () => daireUst(d, k); el.onmouseleave = () => daireUst(null);
      el.onclick = () => detayAc(d);
      kap.appendChild(el); isaretler.push({ el, p: b2t(k.merkez[0], k.merkez[1], z + 1.0) });
    }
  }
  if (mod === 'sokak' || mod === 'cati') {
    const liste = vitrin.noktalar[mod === 'sokak' ? 'sokak' : 'cati'];
    const serit = $('#noktaserit');
    serit.innerHTML = `<div class="baslik"><small>${mod === 'sokak' ? 'BİNA' : 'ÜST KAT'}</small><b>${mod === 'sokak' ? 'Sokak seviyesi' : 'Çatı ve teraslar'}</b></div>`;
    liste.forEach((n, i) => {
      const el = document.createElement('div'); el.className = 'isaret nokta'; el.textContent = i + 1;
      const kart = document.createElement('button'); kart.className = 'nk';
      kart.innerHTML = `<div class="no">${i + 1}</div><div><b>${n.ad}</b><span>${n.alt}</span></div>`;
      const ac = () => noktaAc(n);
      el.onclick = kart.onclick = ac;
      el.onmouseenter = kart.onmouseenter = () => { el.classList.add('ust'); kart.classList.add('ust'); };
      el.onmouseleave = kart.onmouseleave = () => { el.classList.remove('ust'); kart.classList.remove('ust'); };
      kap.appendChild(el); serit.appendChild(kart);
      isaretler.push({ el, p: b2t(...n.p) });
    });
  }
}
const _v = new THREE.Vector3();
let ortuSay = 0;
function isaretGuncelle() {
  const ortuBak = (mod === 'sokak' || mod === 'cati') && !ucusDurum && (ortuSay++ % 12 === 0);
  for (const i of isaretler) {
    if (ortuBak) {   // binanın arkasında kalan nokta soluk görünür
      const yon = i.p.clone().sub(kamera.position), L = yon.length();
      isin.set(kamera.position, yon.normalize()); isin.far = L - 0.6;
      i.el.style.opacity = isin.intersectObjects(carpisma, false).length ? 0.35 : 1;
    }
    _v.copy(i.p).project(kamera);
    const gizli = _v.z > 1 || Math.abs(_v.x) > 1.1 || Math.abs(_v.y) > 1.1 || ucusDurum;
    i.el.style.display = gizli ? 'none' : '';
    if (!gizli) { i.el.style.left = ((_v.x + 1) / 2 * innerWidth) + 'px'; i.el.style.top = ((1 - _v.y) / 2 * innerHeight) + 'px'; }
  }
}
function noktaAc(n) {
  if (n.daire) { const d = vitrin.daireler.find(x => x.id === n.daire); if (d) return detayAc(d); }
  if (n.kat !== undefined) { modSec('daireler'); return katSec(n.kat); }
  // yakına uç: noktaya bakan, biraz geride ve yukarıda
  const h = b2t(...n.p), p = h.clone().add(kamera.position.clone().sub(h).setY(0).normalize().multiplyScalar(9)).add(new THREE.Vector3(0, 2.5, 0));
  ucus(p, h, 1.4);
  bilgi(n.ad + ' · ' + n.alt, 3500);
}

// ------------------------------------------------------------------ daire üstüne gelme, vurgu, mini kart
const vurgu = new THREE.Group(); sahne.add(vurgu);
const vurguMat = new THREE.MeshBasicMaterial({ color: 0xff9440, transparent: true, opacity: 0.34, toneMapped: false, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false });
const cizgiMat = new THREE.LineBasicMaterial({ color: 0xffb066, transparent: true, opacity: 1, toneMapped: false, depthTest: false, fog: false });
let ustteki = null;
function vurguKaldir() { vurgu.clear(); ustteki = null; }
function daireUst(d, k) {
  if (!d) {
    vurguKaldir(); minikartGizle(); serit(secDaire); isaretler.forEach(i => i.el.classList.remove('ust'));
    if (secDaire && document.body.classList.contains('detay-acik')) seciliVurgu();   // açık dairenin vurgusu kalsın
    return;
  }
  if (ustteki === d) return;
  vurguKaldir(); ustteki = d;
  for (const poly of k.poly) {
    const sekil = new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y)));
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sekil), vurguMat);
    m.rotation.x = -Math.PI / 2; m.position.y = k.z + 0.08; m.renderOrder = 5; vurgu.add(m);
    const pts = poly.concat([poly[0]]).map(([x, y]) => b2t(x, y, k.z + 0.1));
    const c = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cizgiMat); c.renderOrder = 6; vurgu.add(c);
  }
  isaretler.forEach(i => i.el.classList.toggle('ust', i.el.textContent === d.id));
  minikartGoster(d, k); serit(d);
}
function minikartGoster(d, k) {
  const mk = $('#minikart');
  mk.querySelector('img').src = M + d.foto[0] + '_k.jpg';
  mk.querySelector('b').textContent = `Daire ${d.id} · ${d.baslik}`;
  mk.querySelector('span').textContent = `${d.tip} · ${d.net} m² net · ${katAdi(d)}`;
  _v.copy(b2t(k.merkez[0], k.merkez[1], k.z + 1)).project(kamera);
  let x = (_v.x + 1) / 2 * innerWidth + 30, y = (1 - _v.y) / 2 * innerHeight - 90;
  if (x + 230 > innerWidth) x -= 280;
  mk.style.left = x + 'px'; mk.style.top = Math.max(80, Math.min(innerHeight - 230, y)) + 'px';
  mk.classList.add('goster');
}
function minikartGizle() { $('#minikart').classList.remove('goster'); }

// kat kesitinde fareyi zemin düzlemine indir, hangi dairenin üstünde olduğunu bul
function icinde(poly, x, y) {
  let ic = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ic = !ic;
  }
  return ic;
}
function zemindekiDaire(ex, ey) {
  if (mod !== 'daireler' || kesitKat < 0 || !vitrin) return null;
  const z = KAT_Z[kesitKat];
  isin.setFromCamera(new THREE.Vector2(ex / innerWidth * 2 - 1, -(ey / innerHeight) * 2 + 1), kamera);
  const p = new THREE.Vector3();
  if (!isin.ray.intersectPlane(new THREE.Plane(Y, -z), p)) return null;
  const x = p.x, y = -p.z;
  for (const d of vitrin.daireler) {
    const k = d.katlar.find(k => Math.abs(k.z - z) < 0.05);
    if (k && k.poly.some(poly => icinde(poly, x, y))) return [d, k];
  }
  return null;
}
let fareBas = null, fareSurukle = false;
tuval.addEventListener('pointerdown', e => { fareBas = [e.clientX, e.clientY]; fareSurukle = false; orbit.autoRotate = false; });
tuval.addEventListener('pointermove', e => {
  if (fareBas && Math.hypot(e.clientX - fareBas[0], e.clientY - fareBas[1]) > 4) fareSurukle = true;
  if (DOKUN || mod !== 'daireler' || e.buttons) return;
  const s = zemindekiDaire(e.clientX, e.clientY);
  tuval.style.cursor = s ? 'pointer' : '';
  s ? daireUst(...s) : (ustteki && daireUst(null));
});
tuval.addEventListener('pointerup', e => {
  if (mod === 'gez' || !fareBas || fareSurukle) return;
  const s = zemindekiDaire(e.clientX, e.clientY);
  if (s) { daireUst(...s); detayAc(s[0]); }
});

// ------------------------------------------------------------------ alt şerit, liste, detay
let secDaire = null;
function serit(d) {
  const s = $('#serit');
  s.classList.toggle('dolu', !!d);
  if (!d) return;
  s.querySelector('.s-no').textContent = d.id;
  s.querySelector('.s-ad').innerHTML = `${d.baslik}<span>${d.tip} · ${d.net} m² · ${katAdi(d)}</span>`;
  s.dataset.d = d.id;
}
function detayAc(d) {
  secDaire = d; serit(d);
  const i = KAT_Z.findIndex(z => Math.abs(z - d.katlar[0].z) < 0.05);
  if (mod !== 'daireler') modSec('daireler');
  if (kesitKat !== i) katSec(i);
  $('#d-ust').textContent = `DAİRE ${d.id} · ${katAdi(d).toUpperCase()}`;
  $('#d-baslik').textContent = d.baslik;
  const satir = [['Net alan', d.net + ' m²'], [d.katlar.length > 1 ? 'Teras + balkon' : (d.katlar[0].z === 0 ? 'Bahçe' : 'Balkon'), d.dis + ' m²'],
    ['Oda', d.tip], ['İç mimari', d.stil], ['Cephe', d.yon], ['Kat', d.katlar.length > 1 ? 'Dubleks' : d.katlar[0].ad]];
  $('#d-izgara').innerHTML = satir.map(([a, b]) => `<div><small>${a.toUpperCase()}</small><b>${b}</b></div>`).join('');
  const buyuk = $('#d-buyuk'); buyuk.src = M + d.foto[0] + '.jpg';
  $('#d-kucuk').innerHTML = d.foto.map((f, j) => `<img src="${M + f}_k.jpg" data-j="${j}" class="${j ? '' : 'secili'}" alt="">`).join('');
  $('#d-kucuk').querySelectorAll('img').forEach(im => im.onclick = () => { buyuk.src = M + d.foto[+im.dataset.j] + '.jpg'; secili2(im); });
  $('#d-odalar').innerHTML = d.odalar.map(o => `<div>${o.ad}<span>${o.alan.toFixed(1)} m²</span></div>`).join('');
  $('#detay').classList.add('acik'); document.body.classList.add('detay-acik');
  seciliVurgu();
}
function seciliVurgu() {
  const k = secDaire.katlar.find(k => Math.abs(k.z - KAT_Z[kesitKat]) < 0.05) || secDaire.katlar[0];
  ustteki = null; daireUst(secDaire, k); minikartGizle();
}
const secili2 = im => im.parentElement.querySelectorAll('img').forEach(x => x.classList.toggle('secili', x === im));
function detayKapat() { $('#detay').classList.remove('acik'); document.body.classList.remove('detay-acik'); }

function videoAc(d) {
  const v = $('#video'); v.src = M + d.video; $('#video-kutu').classList.add('acik'); v.play().catch(() => {});
}
function iletisimAc(d) {
  const sec = $('#f-daire');
  sec.innerHTML = '<option value="">Henüz karar vermedim</option>' + (vitrin?.daireler || []).map(x => `<option value="${x.id}">Daire ${x.id} · ${x.tip} · ${x.net} m²</option>`).join('');
  sec.value = d?.id || '';
  iletisimGuncelle(); $('#iletisim').classList.add('acik');
}
function iletisimGuncelle() {
  const d = $('#f-daire').value, ad = $('#f-ad').value.trim(), z = $('#f-zaman').value;
  const metin = `Merhaba, Meridyen Evleri${d ? ' Daire ' + d : ''} için görüşme ayarlamak istiyorum.${ad ? ' Adım: ' + ad + '.' : ''} Uygun zaman: ${z}.`;
  $('#f-wa').href = `https://wa.me/${ILETISIM.wa}?text=${encodeURIComponent(metin)}`;
  $('#f-tel').href = 'tel:' + ILETISIM.tel; $('#f-tel').textContent = 'Ara · ' + ILETISIM.telYazi;
  $('#f-not').textContent = 'Satış ofisi hafta içi 09.00–19.00, cumartesi 10.00–17.00.';
}
async function iceriGez(d) {
  if (!daireYuk[d.id]) bilgi(`Daire ${d.id} yükleniyor…`, 6000);
  await daireYukle(d.id);
  const ham = veri?.daireler.find(x => x.id === d.id);
  if (!ham) return;
  if (!ham.bakis) return gezGir(b2t(...ham.giris));
  const [px, py, hx, hy] = ham.bakis, p = b2t(px, py, ham.giris[2]), h = b2t(hx, hy, ham.giris[2]);
  gezGir(p, Math.atan2(-(h.x - p.x), -(h.z - p.z)));
}

function arayuzKur() {
  if (!vitrin) return;
  const b = vitrin.bilgi;
  $('#g-slogan').textContent = b.slogan; $('#g-adres').textContent = b.adres;
  $('#g-sayilar').innerHTML = b.sayilar.map(s => `<div><b>${s.d}</b><span>${s.a}</span></div>`).join('');
  $('#katlar').innerHTML = [4, 3, 2, 1, 0].map(i => `<button data-k="${i}" title="${['Bodrum', 'Zemin kat', '1. kat', '2. kat', '3. kat'][i]}">${KAT_KISA[i]}</button>`).join('');
  $('#katlar').onclick = e => { const bt = e.target.closest('button'); if (bt) { detayKapat(); katSec(+bt.dataset.k); } };
  $('#liste').innerHTML = vitrin.daireler.map(d => `<div data-d="${d.id}"><b>${d.id}</b><div>${d.baslik}<br><span>${d.tip} · ${katAdi(d)}</span></div><span>${d.net} m²</span></div>`).join('');
  $('#liste').onclick = e => { const r = e.target.closest('[data-d]'); if (r) { $('#liste').classList.remove('acik'); detayAc(vitrin.daireler.find(d => d.id === r.dataset.d)); } };
}
const dSec = () => secDaire || vitrin.daireler.find(d => d.id === $('#serit').dataset.d);
$('#sekmeler').onclick = e => { const b = e.target.closest('button'); if (b) modSec(b.dataset.m); };
$('#g-sec').onclick = () => modSec('daireler');
$('#logo').onclick = () => modSec('giris');
$('#geri').onclick = () => $('#detay').classList.contains('acik') ? detayKapat() : modSec(mod === 'daireler' ? 'giris' : 'daireler');
$('#cephe').onclick = e => { const b = e.target.closest('button'); if (b) { secili(e.currentTarget, b); cepheSec(b.dataset.c); } };
$('#tema').onclick = e => { const b = e.target.closest('button'); if (b) temaSec(b.dataset.t); };
$('#iletisim-ac').onclick = () => iletisimAc(secDaire);
$('#serit small').onclick = () => $('#liste').classList.toggle('acik');
$('#serit').onclick = e => { const b = e.target.closest('button'); if (!b) return; const d = dSec(); if (b.dataset.a === 'gez') iceriGez(d); else iletisimAc(d); };
$('#detay').onclick = e => {
  const b = e.target.closest('button'); if (!b || !secDaire) return;
  if (b.classList.contains('kapat')) return detayKapat();
  if (b.classList.contains('d-oynat') || b.dataset.a === 'video') videoAc(secDaire);
  if (b.dataset.a === 'gez') iceriGez(secDaire);
  if (b.dataset.a === 'gorus') iletisimAc(secDaire);
};
for (const id of ['#video-kutu', '#iletisim']) $(id).addEventListener('click', e => {
  if (e.target === e.currentTarget || e.target.classList.contains('kapat')) { $(id).classList.remove('acik'); if (id === '#video-kutu') $('#video').pause(); }
});
for (const id of ['#f-daire', '#f-ad', '#f-zaman']) $(id).addEventListener('input', iletisimGuncelle);
addEventListener('keydown', e => { if (e.code === 'Escape') { $('#video-kutu').classList.remove('acik'); $('#video').pause(); $('#iletisim').classList.remove('acik'); } });

// ------------------------------------------------------------------ içeride gezme
function icYonu(p) {
  const r = new THREE.Raycaster(); r.firstHitOnly = true; r.far = 14;
  const mesafe = a => { r.set(p, new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a))); const h = r.intersectObjects(carpisma, false)[0]; return h ? h.distance : 1.5; };
  let en = Math.PI, puan = -1;
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2; let t = 0; for (let k = -2; k <= 2; k++) t += mesafe(a + k * 0.22);
    if (t > puan) { puan = t; en = a; }
  }
  return en;
}
function gezGir(giris, yaw) {
  mod = 'gez'; detayKapat(); vurguKaldir(); minikartGizle();
  document.body.classList.add('gez'); orbit.enabled = false; orbit.autoRotate = false;
  kesit(-1);
  ayak.copy(giris); kamera.position.set(giris.x, giris.y + GOZ, giris.z);
  kamera.rotation.set(0, yaw ?? icYonu(kamera.position), 0, 'YXZ');
  kamera.fov = innerWidth < innerHeight ? 72 : 55; kamera.updateProjectionMatrix();
  if (!DOKUN) yurume.lock();
  $('#yardim').innerHTML = '<kbd>W A S D</kbd> yürü · <kbd>Shift</kbd> koş · <kbd>Fare</kbd> bak · <kbd>E</kbd> / tık kapı · <kbd>Esc</kbd> çık';
}
function gezCik() {
  document.body.classList.remove('gez'); orbit.enabled = true;
  if (yurume.isLocked) yurume.unlock();
  kamera.fov = dikeyFov(); kamera.updateProjectionMatrix();
}
yurume.addEventListener('unlock', () => { if (mod === 'gez') { const d = secDaire; modSec('daireler'); if (d) setTimeout(() => detayAc(d), 50); } });
$('#cik').onclick = () => { if (mod === 'gez') { gezCik(); modSec('daireler'); } };

// dokunmatik: joystick (yürü), sürükle (bak), dokun (kapı)
const analog = { x: 0, y: 0 };
const joy = $('#joy'), joyTop = joy.firstElementChild;
let joyId = null, joyMerk = null;
function joyHareket(e) {
  let dx = e.clientX - joyMerk[0], dy = e.clientY - joyMerk[1]; const R = 50, l = Math.hypot(dx, dy);
  if (l > R) { dx *= R / l; dy *= R / l; }
  analog.x = dx / R; analog.y = dy / R; joyTop.style.transform = `translate(${dx}px, ${dy}px)`;
}
joy.addEventListener('pointerdown', e => { joyId = e.pointerId; const r = joy.getBoundingClientRect(); joyMerk = [r.left + r.width / 2, r.top + r.height / 2]; joy.setPointerCapture(e.pointerId); joyHareket(e); });
joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) joyHareket(e); });
const joyBirak = e => { if (e.pointerId !== joyId) return; joyId = null; analog.x = analog.y = 0; joyTop.style.transform = ''; };
joy.addEventListener('pointerup', joyBirak); joy.addEventListener('pointercancel', joyBirak);
let bakId = null, bakSon = null, bakIlk = null;
tuval.addEventListener('pointerdown', e => { if (mod !== 'gez' || !DOKUN) return; bakId = e.pointerId; bakSon = bakIlk = [e.clientX, e.clientY]; });
tuval.addEventListener('pointermove', e => {
  if (e.pointerId !== bakId) return;
  const dx = e.clientX - bakSon[0], dy = e.clientY - bakSon[1]; bakSon = [e.clientX, e.clientY];
  const eu = new THREE.Euler().setFromQuaternion(kamera.quaternion, 'YXZ');
  eu.y -= dx * 0.005; eu.x = THREE.MathUtils.clamp(eu.x - dy * 0.005, -1.4, 1.4); eu.z = 0;
  kamera.quaternion.setFromEuler(eu);
});
const bakBirak = e => {
  if (e.pointerId !== bakId) return; bakId = null;
  if (e.type === 'pointerup' && Math.hypot(e.clientX - bakIlk[0], e.clientY - bakIlk[1]) < 8)
    kapiDene(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1));
};
tuval.addEventListener('pointerup', bakBirak); tuval.addEventListener('pointercancel', bakBirak);

// yürüme fiziği (gezinti projesiyle aynı)
const GOZ = 1.62, YARICAP = 0.28, ADIM = 0.24;
const ayak = new THREE.Vector3();
const tus = {};
addEventListener('keydown', e => { tus[e.code] = true; if (e.code === 'KeyE' && mod === 'gez') kapiDene(new THREE.Vector2(0, 0)); });
addEventListener('keyup', e => tus[e.code] = false);
document.addEventListener('click', () => { if (mod === 'gez' && yurume.isLocked) kapiDene(new THREE.Vector2(0, 0)); });
const asagi = new THREE.Vector3(0, -1, 0);
const yatayIsin = new THREE.Raycaster(); yatayIsin.firstHitOnly = true;
let merdivenler = [];
function merdivende(p) {
  const x = p.x, y = -p.z, P = 0.6;
  return merdivenler.some(m => {
    const [a, b] = [Math.min(m.v0, m.v1) - P, Math.max(m.v0, m.v1) + P];
    const ic = m.eksen === 'y' ? x >= m.u0 && x <= m.u1 && y >= a && y <= b : y >= m.u0 && y <= m.u1 && x >= a && x <= b;
    return ic && p.y >= m.z0 - 0.3 && p.y <= m.z1 + 0.3;
  });
}
function engel(p, yon, mesafe) {
  const hedefler = carpisma.concat(kapilar.map(k => k.nesne));
  const alcak = merdivende(p) ? [] : hedefler.filter(o => o.userData.lm !== 'merdiven');
  for (const [h, liste] of [[ADIM + 0.02, alcak], [0.75, hedefler], [1.4, hedefler]]) {
    yatayIsin.set(new THREE.Vector3(p.x, p.y + h, p.z), yon); yatayIsin.far = mesafe + YARICAP;
    if (yatayIsin.intersectObjects(liste, true).length) return true;
  }
  return false;
}
function zemin(p) {
  isin.set(new THREE.Vector3(p.x, p.y + ADIM + 0.05, p.z), asagi); isin.far = 40;
  const h = isin.intersectObjects(carpisma, false)[0];
  return h ? h.point.y : null;
}
let yv = null;
function yurumeHazirla(c) {
  const kenarlar = r => r.map((a, i) => { const b = r[(i + 1) % r.length]; return [a[0], a[1], b[0], b[1]]; });
  const katlar = c.katlar.map(k => ({ z: k.z, kenar: k.duvar.flatMap(kenarlar) }));
  const zeminler = c.zeminler.map(o => {
    const xs = o.poly.map(q => q[0]), ys = o.poly.map(q => q[1]);
    return { ...o, bb: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] };
  });
  for (const o of zeminler) if (o.kapali) { const k = katlar.find(k => Math.abs(k.z - o.z) < 0.05); if (k) k.kenar.push(...kenarlar(o.poly)); }
  yv = { katlar, zeminler };
}
function katBul(y) { let s = yv.katlar[0]; for (const k of yv.katlar) if (k.z <= y + 0.5) s = k; return s; }
function duvarIt(p) {
  const k = katBul(p.y); let x = p.x, y = -p.z; const R = YARICAP;
  for (let it = 0; it < 4; it++) {
    let oynadi = false;
    for (const [x1, y1, x2, y2] of k.kenar) {
      if (x < Math.min(x1, x2) - R || x > Math.max(x1, x2) + R || y < Math.min(y1, y2) - R || y > Math.max(y1, y2) + R) continue;
      const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
      const t = L ? Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / L)) : 0;
      const qx = x1 + t * dx, qy = y1 + t * dy, ex = x - qx, ey = y - qy, d = Math.hypot(ex, ey);
      if (d < R && d > 1e-6) { x = qx + ex / d * R; y = qy + ey / d * R; oynadi = true; }
    }
    if (!oynadi) break;
  }
  p.x = x; p.z = -y;
}
function zeminKotu(p) {
  if (!yv) return zemin(p);
  const k = katBul(p.y), x = p.x, y = -p.z;
  for (const o of yv.zeminler) {
    if (Math.abs(o.z - k.z) > 0.1 || x < o.bb[0] || x > o.bb[1] || y < o.bb[2] || y > o.bb[3]) continue;
    if (!icinde(o.poly, x, y)) continue;
    if (o.kapali) return null;
    return o.isin ? zemin(p) : o.z;
  }
  return zemin(p);
}
let sonKat = null;
function yurumeGuncelle(dt) {
  const hiz = (tus.ShiftLeft || tus.ShiftRight ? 3.6 : 1.8) * dt;
  const ileri = new THREE.Vector3(); kamera.getWorldDirection(ileri); ileri.y = 0; ileri.normalize();
  const sag = new THREE.Vector3().crossVectors(ileri, Y).normalize();
  const m = new THREE.Vector3();
  if (tus.KeyW || tus.ArrowUp) m.add(ileri);
  if (tus.KeyS || tus.ArrowDown) m.sub(ileri);
  if (tus.KeyD || tus.ArrowRight) m.add(sag);
  if (tus.KeyA || tus.ArrowLeft) m.sub(sag);
  if (analog.x || analog.y) { m.addScaledVector(ileri, -analog.y); m.addScaledVector(sag, analog.x); }
  if (m.lengthSq() > 1e-4) {
    m.multiplyScalar(hiz * Math.min(1, m.length()) / m.length());
    const n = Math.max(1, Math.ceil(m.length() / 0.07));
    const parca = m.clone().divideScalar(n);
    for (let s = 0; s < n; s++) {
      const aday = ayak.clone();
      for (const ek of [new THREE.Vector3(parca.x, 0, 0), new THREE.Vector3(0, 0, parca.z)]) {
        const l = ek.length(); if (l < 1e-6) continue;
        if (!engel(aday, ek.clone().normalize(), l)) aday.add(ek);
      }
      if (yv) duvarIt(aday);
      const h = zeminKotu(aday);
      if (h === null || h < aday.y - 0.5 || h > aday.y + ADIM) break;
      aday.y = h; ayak.copy(aday);
    }
  }
  const h = zeminKotu(ayak);
  if (h !== null && h >= ayak.y - 0.5 && h <= ayak.y + ADIM) ayak.y = h;
  kamera.position.set(ayak.x, ayak.y + GOZ, ayak.z);
  if (DOKUN) {
    let kz = KAT_Z[0]; for (const z of KAT_Z) if (z <= ayak.y + 0.5) kz = z;
    if (kz !== sonKat) { sonKat = kz; katDaireleri(kz).forEach(daireYukle); }
  }
}

// yalnız ?dbg ile: kontrol çekimleri
if (location.search.includes('dbg')) window.__dbg = { kamera, orbit, modSec, katSec, detayAc, temaSec, b2t, THREE, sahne, get vitrin() { return vitrin; },
  zemindekiDaire, daireUst, GECE, get ucus() { return ucusDurum; },
  adim(n = 60) { for (let i = 0; i < n; i++) kare(0.05); } };

// ------------------------------------------------------------------ döngü
const saat = new THREE.Clock();
let kayma = 0;
function dongu() { kare(Math.min(saat.getDelta(), 0.05)); requestAnimationFrame(dongu); }
function kare(dt) {
  if (ucusDurum) {
    const u = ucusDurum; u.t += dt / u.sure; const s = u.t >= 1 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, u.t));
    kamera.position.lerpVectors(u.p0, u.p, s); orbit.target.lerpVectors(u.h0, u.h, s);
    if (u.t >= 1) ucusDurum = null;
  }
  if (mod === 'gez') yurumeGuncelle(dt); else orbit.update();
  const kaymaHedef = document.body.classList.contains('detay-acik') && innerWidth > 760 && mod !== 'gez' ? -200 : 0;
  if (Math.abs(kayma - kaymaHedef) > 0.5) { kayma += (kaymaHedef - kayma) * Math.min(1, dt * 6); }
  else kayma = kaymaHedef;
  if (kayma) kamera.setViewOffset(innerWidth, innerHeight, kayma, 0, innerWidth, innerHeight); else kamera.clearViewOffset();
  temaAdim(dt); lamelGuncelle(); kapiGuncelle(dt); isaretGuncelle();
  renderer.render(sahne, kamera);
}
addEventListener('resize', () => {
  kamera.aspect = innerWidth / innerHeight; if (mod !== 'gez') kamera.fov = dikeyFov(); kamera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});
temaSec('gece'); camGuncelle();
dongu();
basla();
