// Meridyen Evleri — sanal gezinti (Three.js). Pişmiş ışık haritalı Blender sahnesi.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const V = 'varlik/';
const S = '?v=19';
const DOKUN = matchMedia('(pointer: coarse)').matches;   // telefon/tablet: joystick + sürükleyerek bak
if (DOKUN) document.body.classList.add('dokunmatik');                 // önbellek sürümü: varlıklar yeniden pişirilince artır
const CEPHE_GRUP = ['kat_zemin', 'kat_kat1', 'kat_kat2', 'kat_kat3', 'kat_cati', 'kat_bodrum', 'dograma', 'dis', 'pergola'];
const KAT_Z = [-3.1, 0, 3.1, 6.2, 9.3];          // kesit düğmeleri: Bodrum..3. kat (Blender z)
const b2t = (x, y, z) => new THREE.Vector3(x, z, -y);   // Blender (z yukarı) -> three (y yukarı)

// ------------------------------------------------------------------ temel
const tuval = document.getElementById('sahne');
const renderer = new THREE.WebGLRenderer({ canvas: tuval, antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: !DOKUN });   // log derinlik mobilde pahalı
renderer.localClippingEnabled = true;
renderer.setPixelRatio(Math.min(devicePixelRatio, DOKUN ? 1.25 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.toneMappingExposure = 1.0;

const sahne = new THREE.Scene();
sahne.background = new THREE.Color(0xbfd3e2);
const dikeyFov = () => innerWidth < innerHeight ? 72 : 50;   // dik telefonda yatay görüş daralmasın
const kamera = new THREE.PerspectiveCamera(dikeyFov(), innerWidth / innerHeight, 0.1, 800);
kamera.position.copy(b2t(36, -30, 14));

const orbit = new OrbitControls(kamera, tuval);
orbit.target.copy(b2t(10, 7, 5));
orbit.enableDamping = true; orbit.dampingFactor = 0.08;
orbit.maxPolarAngle = Math.PI * 0.495; orbit.minDistance = 2; orbit.maxDistance = 160;
orbit.update();

const yurume = new PointerLockControls(kamera, document.body);

// PBR (kütüphane eşyaları, ağaçlar) için ışık
sahne.add(new THREE.HemisphereLight(0xdfeaf5, 0x6f6455, 1.4));
const gunes = new THREE.DirectionalLight(0xfff1df, 2.2);
gunes.position.copy(b2t(30, -40, 45)); sahne.add(gunes);

// gökyüzü
new THREE.TextureLoader().load(V + 'gok.jpg', t => {
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  sahne.background = t;
  sahne.backgroundRotation = new THREE.Euler(0, THREE.MathUtils.degToRad(200 - 90), 0);
  const pm = new THREE.PMREMGenerator(renderer);
  sahne.environment = pm.fromEquirectangular(t).texture;
  sahne.environmentIntensity = 0.6;
}, undefined, () => {});

// ------------------------------------------------------------------ yükleme
const draco = new DRACOLoader().setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
const yukleyici = new GLTFLoader().setDRACOLoader(draco);

const carpisma = [];            // yürüme için zemin/duvar mesh'leri
const lmMesh = {};              // grup -> [mesh]
const kapilar = [];             // {nesne, q0, yon, max, aci, hedef}
const lameller = [];            // {nesne, q0}
const cepheDoku = { modern: {}, tas: {} };
let veri = null;
const kesitDuz = [];           // kat kesiti düzlemleri: yalnız bina + iç mekân malzemelerine bağlı

function malzemeKur(kok, paket) {
  kok.traverse(o => {
    const ud = o.userData || {};
    if (o.isMesh) {
      if (ud.lm) {
        const harita = o.material.map;
        if (harita) { harita.colorSpace = THREE.SRGBColorSpace; harita.anisotropy = 8; }
        // iç mekânda perde/tül gibi tek yüzlü ince yüzeyler arkadan da görünsün
        o.material = new THREE.MeshBasicMaterial({ map: harita, toneMapped: false,
          side: ud.lm.startsWith('ic_') ? THREE.DoubleSide : THREE.FrontSide });
        (lmMesh[ud.lm] ||= []).push(o);
        if (CEPHE_GRUP.includes(ud.lm) && harita) cepheDoku.modern[ud.lm] = harita;
        if (!ud.lm.startsWith('pergola') && ud.lm !== 'dograma') carpisma.push(o);
      } else if (ud.cam || /_cam$/.test(o.name)) {
        o.material = new THREE.MeshPhysicalMaterial({ color: 0xcfe0e6, metalness: 0, roughness: 0.04, transparent: true,
          opacity: 0.18, envMapIntensity: 1.2, depthWrite: false, side: THREE.DoubleSide });
        o.renderOrder = 2;
      } else if (o.material) {
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach(m => { if (m.map) m.map.anisotropy = 4; m.envMapIntensity = 0.8; if (m.transparent || m.alphaTest) m.alphaTest = 0.4; });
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
}

function yukle(ad, pay, toplam) {
  return new Promise(res => {
    yukleyici.load(V + ad + '.glb' + S, async g => {
        malzemeKur(g.scene, ad);
        if (DOKUN) await hafiflet(g.scene);
        sahne.add(g.scene); res(g.scene);
      },
      e => { if (e.total) ilerleme((pay + Math.min(1, e.loaded / e.total)) / toplam, ad); },   // sıkıştırılmış aktarımda loaded > total olabilir
      () => { console.warn('yüklenemedi', ad); res(null); });
  });
}

// mobil/tablet: Safari bellek sınırını aşınca sayfayı yeniden yükler → dokuları küçült, normal haritaları at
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
      if (yeni.width !== w) { yeni.close(); yeni = null; }   // seçenek yok sayıldıysa (eski WebKit)
    } catch (e) { yeni = null; }
    if (!yeni) {   // yedek yol: tuvale çizerek küçült (iPad'deki her tarayıcı WebKit kullanır)
      yeni = document.createElement('canvas'); yeni.width = w; yeni.height = h;
      yeni.getContext('2d').drawImage(im, 0, 0, w, h);
    }
    im.close?.(); t.image = yeni; t.needsUpdate = true;
  }));
}
function bosalt(kok) {   // daireyi bellekten tamamen çıkar
  const ms = new Set();
  kok.traverse(o => { if (!o.isMesh) return; ms.add(o); o.geometry.disposeBoundsTree?.(); o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) { m.map?.dispose(); m.dispose(); } });
  sahne.remove(kok);
  for (const a of [carpisma]) for (let i = a.length - 1; i >= 0; i--) if (ms.has(a[i])) a.splice(i, 1);
  for (const a of [kapilar, lameller]) for (let i = a.length - 1; i >= 0; i--) { let k = false; a[i].nesne.traverse(o => k ||= ms.has(o)); if (k) a.splice(i, 1); }
  for (const g in lmMesh) lmMesh[g] = lmMesh[g].filter(o => !ms.has(o));
}

function ilerleme(o, ad) {
  document.getElementById('ilerleme').style.width = (o * 100).toFixed(0) + '%';
  document.getElementById('yukleme-metin').textContent = (ad ? ad.replace('ic_', 'Daire ') + ' · ' : '') + (o * 100).toFixed(0) + '%';
}

async function basla() {
  veri = await fetch(V + 'veri.json' + S).then(r => r.json()).catch(() => null);
  merdivenler = await fetch(V + 'merdiven.json' + S).then(r => r.json()).catch(() => []);
  await fetch(V + 'carpisma.json' + S).then(r => r.json()).then(yurumeHazirla).catch(e => console.warn('çarpışma verisi yok', e));
  daireListesi();
  const sira = ['bina', 'arsa', 'ic_D1', 'ic_D2', 'ic_D3', 'ic_D4', 'ic_D5', 'ic_D6'];
  // dış kabuk önce; ilk ikisi yüklenince sahne açılır, daireler arkadan gelir
  for (let i = 0; i < 2; i++) await yukle(sira[i], i, 2);
  document.getElementById('yukleme').classList.add('bitti');
  // masaüstü: daireler arkadan sırayla; dokunmatik: yalnız istenince (veri + bellek tasarrufu)
  if (!DOKUN) tumDaireler();
}
const daireYuk = {}, sonKullanim = [];
const AZAMI_DAIRE = DOKUN ? 2 : 6;          // tablette/telefonda aynı anda bellekte en çok 2 daire
function daireYukle(d) {
  sonKullanim.splice(sonKullanim.indexOf(d) >>> 0, sonKullanim.includes(d) ? 1 : 0); sonKullanim.push(d);
  while (sonKullanim.length > AZAMI_DAIRE) {
    const eski = sonKullanim.shift(), p = daireYuk[eski]; delete daireYuk[eski];
    p?.then(k => k && bosalt(k));
  }
  return daireYuk[d] ||= yukle('ic_' + d, 0, 1).then(s => { bilgi(`Daire ${d} yüklendi`); return s; });
}
async function tumDaireler() { for (const d of ['D1', 'D2', 'D3', 'D4', 'D5', 'D6']) await daireYukle(d); }
function katDaireleri(z) { return veri ? veri.daireler.filter(d => d.kat.includes(z)).map(d => d.id) : []; }

// ------------------------------------------------------------------ arayüz
function bilgi(m, sure = 2200) {
  const e = document.getElementById('bilgi'); e.textContent = m; e.classList.add('goster');
  clearTimeout(bilgi.t); bilgi.t = setTimeout(() => e.classList.remove('goster'), sure);
}

function secili(kap, btn) { kap.querySelectorAll('button').forEach(b => b.classList.toggle('secili', b === btn)); }

document.getElementById('cephe').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  secili(e.currentTarget, b); await cepheSec(b.dataset.c);
});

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
  bilgi(c === 'tas' ? 'Cephe: doğal taş + bronz' : 'Cephe: modern beyaz + ahşap');
}

// kat kesiti: seçilen katın 1.4 m üstünden keser
let kesitH = null;
function kesit(i) {
  kesitDuz.length = 0;
  if (i < 0) { kesitH = null; return; }
  kesitH = KAT_Z[i] + 1.4;
  katDaireleri(KAT_Z[i]).forEach(daireYukle);
  kesitDuz.push(new THREE.Plane(new THREE.Vector3(0, -1, 0), kesitH));
}
document.getElementById('kesit').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  secili(e.currentTarget, b); kesit(+b.dataset.k);
  if (+b.dataset.k >= 0 && mod !== 'gez') ucus(b2t(32, -26, KAT_Z[+b.dataset.k] + 22), b2t(10, 7, KAT_Z[+b.dataset.k]));
});

// pergola
const pergolaGirdi = document.getElementById('pergola');
let pergolaHedef = 55, pergolaAci = 55;
pergolaGirdi.addEventListener('input', () => {
  pergolaHedef = +pergolaGirdi.value;
  document.getElementById('pergola-deger').textContent = pergolaHedef + '°';
});
const EKSEN_LAMEL = new THREE.Vector3(0, 0, -1);     // Blender yerel Y -> glTF yerel -Z
function lamelGuncelle() {
  pergolaAci += (pergolaHedef - pergolaAci) * 0.08;
  const d = THREE.MathUtils.degToRad(pergolaAci - 55);
  const q = new THREE.Quaternion().setFromAxisAngle(EKSEN_LAMEL, d);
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
  isin.setFromCamera(ndc, kamera); isin.far = mod === 'gez' ? 3 : 200;
  const hedefler = kapilar.map(k => k.nesne);
  const h = isin.intersectObjects(hedefler, true)[0];
  if (!h) return false;
  let o = h.object; while (o && !o.userData.kapi && o.parent) o = o.parent;
  const k = h.object.userData.kapi || o.userData.kapi; if (!k) return false;
  k.hedef = k.hedef ? 0 : k.max;
  return true;
}
let fareBas = null;
tuval.addEventListener('pointerdown', e => fareBas = [e.clientX, e.clientY]);
tuval.addEventListener('pointerup', e => {
  if (mod === 'gez' || !fareBas) return;
  if (Math.hypot(e.clientX - fareBas[0], e.clientY - fareBas[1]) > 4) return;
  kapiDene(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1));
});

// ------------------------------------------------------------------ görünüm modları
let mod = 'dis';
let ucusDurum = null;
function ucus(p, h, sure = 1.4) { ucusDurum = { p0: kamera.position.clone(), h0: orbit.target.clone(), p, h, t: 0, sure }; }

const yardim = document.getElementById('yardim');
function yardimYaz() {
  yardim.innerHTML = mod === 'gez'
    ? '<kbd>W A S D</kbd> yürü · <kbd>Shift</kbd> koş · <kbd>Fare</kbd> bak · <kbd>E</kbd> / tık kapı · <kbd>Esc</kbd> çık'
    : '<kbd>Sol tık</kbd> döndür · <kbd>Sağ tık</kbd> kaydır · <kbd>Tekerlek</kbd> yakınlaş · kapıya tıkla: aç/kapa';
}

// daireye girişte bakış: içeriyi en derin gören yön (pencereden dışarı kaçan ışınlar kısa sayılır)
function icYonu(p) {
  const r = new THREE.Raycaster(); r.firstHitOnly = true; r.far = 14;
  const mesafe = a => {
    r.set(p, new THREE.Vector3(-Math.sin(a), 0, -Math.cos(a)));
    const h = r.intersectObjects(carpisma, false)[0];
    return h ? h.distance : 1.5;
  };
  let en = Math.PI, puan = -1;
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    let t = 0; for (let k = -2; k <= 2; k++) t += mesafe(a + k * 0.22);
    if (t > puan) { puan = t; en = a; }
  }
  return en;
}
function modSec(m, giris, yaw) {
  mod = m;
  secili(document.getElementById('gorunum'), document.querySelector(`#gorunum [data-g=${m}]`));
  document.body.classList.toggle('gez', m === 'gez');
  orbit.enabled = m !== 'gez';
  if (m === 'dis') { ucus(b2t(36, -30, 14), b2t(10, 7, 5)); }
  if (m === 'kus') { ucus(b2t(48, -42, 44), b2t(10, 7, 2)); }
  if (m === 'gez') {
    // içeride gezerken kat kesiti açık kalmasın (üst katlar kesilip görünmez olur)
    kesit(-1); secili(document.getElementById('kesit'), document.querySelector('#kesit [data-k="-1"]'));
    const g = giris || b2t(9.1, -6.5, -0.45);
    ayak.copy(g); kamera.position.set(g.x, g.y + GOZ, g.z);
    kamera.rotation.set(0, yaw ?? (giris ? icYonu(kamera.position) : 0), 0, 'YXZ');
    if (!giris) kamera.lookAt(b2t(9.1, 6, 1.2));
    if (DOKUN) { if (!giris) katDaireleri(0).forEach(daireYukle); } else yurume.lock();
    document.body.classList.remove('panel-acik');
  } else if (yurume.isLocked) yurume.unlock();
  yardimYaz();
}
// yalnız ?dbg ile: kontrol çekimleri için (tasarim/web_goruntu.py)
if (location.search.includes('dbg')) window.__dbg = { kamera, orbit, modSec, kesit, b2t, THREE, get ayak() { return ayak; }, get tus() { return tus; }, get yv() { return yv; }, get kapilar() { return kapilar; }, sahne, engel: (...a) => engel(...a), zeminKotu: (...a) => zeminKotu(...a), duvarIt: (...a) => duvarIt(...a),
  // video kaydı (tasarim/video_kayit.py): kamerayı doğrudan kur, kesit yüksekliği ver, hemen çiz
  // o = {p, h, s (0: tam tepeden kuzey yukarıda, 1: h'ye bak), fov, kesit (Blender z | null), pergola (°)}
  kare(o) {
    window.__video = true; ucusDurum = null;
    kamera.fov = o.fov ?? 50; kamera.updateProjectionMatrix();
    kamera.position.copy(b2t(...o.p));
    const m = new THREE.Matrix4();
    const ust = new THREE.Quaternion().setFromRotationMatrix(m.lookAt(kamera.position,
      kamera.position.clone().add(new THREE.Vector3(0, -1, 0)), new THREE.Vector3(0, 0, -1)));
    const bak = new THREE.Quaternion().setFromRotationMatrix(m.lookAt(kamera.position, b2t(...o.h), Y));
    kamera.quaternion.copy(ust).slerp(bak, o.s ?? 1);
    kesitDuz.length = 0;
    if (o.kesit != null) kesitDuz.push(new THREE.Plane(new THREE.Vector3(0, -1, 0), o.kesit));
    if (o.pergola != null) { pergolaHedef = pergolaAci = o.pergola; }
    lamelGuncelle(); renderer.render(sahne, kamera);
  },
  izdus(noktalar) {   // Blender noktalarını ekran piksellerine çevir (plan çizimi hizası)
    return noktalar.map(q => { const v = b2t(...q).project(kamera);
      return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight, v.z]; });
  } };
document.getElementById('gorunum').addEventListener('click', e => {
  const b = e.target.closest('button'); if (b) modSec(b.dataset.g);
});
yurume.addEventListener('unlock', () => { if (mod === 'gez') { mod = 'dis'; orbit.target.copy(kamera.position).add(kamera.getWorldDirection(new THREE.Vector3()).multiplyScalar(4)); orbit.enabled = true; document.body.classList.remove('gez'); secili(document.getElementById('gorunum'), document.querySelector('#gorunum [data-g=dis]')); yardimYaz(); } });

function daireListesi() {
  const kap = document.getElementById('daireler');
  if (!veri) { kap.textContent = 'veri.json yok'; return; }
  for (const d of veri.daireler) {
    const e = document.createElement('div'); e.className = 'daire';
    const kat = d.kat.length > 1 ? '2.–3. kat' : (d.kat[0] === 0 ? 'Zemin kat' : '1. kat');
    e.innerHTML = `<div class="ust"><b>${d.id}</b><span class="tip">${d.tip}</span></div>
      <div class="ayr">${d.stil} · ${kat} · ${d.net} m² net${d.dis ? ` + ${d.dis} m² ${d.kat.length > 1 ? 'teras' : 'balkon/bahçe'}` : ''}</div>
      <div class="dd"><button data-i="gez">İçeride gez</button><button data-i="kesit">Plandan bak</button></div>`;
    e.querySelector('[data-i=gez]').onclick = async () => {
      if (!daireYuk[d.id]) bilgi(`Daire ${d.id} yükleniyor…`, 6000);
      await daireYukle(d.id);
      if (!d.bakis) return modSec('gez', b2t(d.giris[0], d.giris[1], d.giris[2]));
      const [px, py, hx, hy] = d.bakis, p = b2t(px, py, d.giris[2]), h = b2t(hx, hy, d.giris[2]);
      modSec('gez', p, Math.atan2(-(h.x - p.x), -(h.z - p.z)));
    };
    e.querySelector('[data-i=kesit]').onclick = () => {
      const i = KAT_Z.indexOf(d.kat[0]) ;
      const btn = document.querySelector(`#kesit [data-k="${i}"]`); secili(document.getElementById('kesit'), btn); kesit(i);
      if (mod === 'gez') { if (yurume.isLocked) yurume.unlock(); else modSec('dis'); }
      document.body.classList.remove('panel-acik');
      daireYukle(d.id);
      ucus(b2t(d.giris[0] + 2, d.giris[1] - 9, d.kat[0] + 13), b2t(d.giris[0], d.giris[1] + 3, d.kat[0]));
    };
    kap.appendChild(e);
  }
}

// ------------------------------------------------------------------ dokunmatik: joystick (yürü), sürükle (bak), dokun (kapı)
const analog = { x: 0, y: 0 };
const joy = document.getElementById('joy'), joyTop = joy.firstElementChild;
let joyId = null, joyMerk = null;
function joyHareket(e) {
  let dx = e.clientX - joyMerk[0], dy = e.clientY - joyMerk[1]; const R = 50, l = Math.hypot(dx, dy);
  if (l > R) { dx *= R / l; dy *= R / l; }
  analog.x = dx / R; analog.y = dy / R; joyTop.style.transform = `translate(${dx}px, ${dy}px)`;
}
joy.addEventListener('pointerdown', e => {
  joyId = e.pointerId; const r = joy.getBoundingClientRect(); joyMerk = [r.left + r.width / 2, r.top + r.height / 2];
  joy.setPointerCapture(e.pointerId); joyHareket(e);
});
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
document.getElementById('cik').addEventListener('click', () => modSec('dis'));
document.getElementById('menu').addEventListener('click', () => document.body.classList.toggle('panel-acik'));

// ------------------------------------------------------------------ yürüme fiziği
const GOZ = 1.62, YARICAP = 0.28, ADIM = 0.24;   // ADIM: çıkılabilir en yüksek basamak (merdiven rıhtı ~0.17)
const ayak = new THREE.Vector3();
let dusus = 0;
const tus = {};
addEventListener('keydown', e => {
  tus[e.code] = true;
  if (e.code === 'KeyE' && mod === 'gez') kapiDene(new THREE.Vector2(0, 0));
});
addEventListener('keyup', e => tus[e.code] = false);
document.addEventListener('click', () => { if (mod === 'gez' && yurume.isLocked) kapiDene(new THREE.Vector2(0, 0)); });

const asagi = new THREE.Vector3(0, -1, 0);
const yatayIsin = new THREE.Raycaster(); yatayIsin.firstHitOnly = true;
// merdiven kolları (Blender koordinatı): üstünde/ucundayken alçak engel ışını kapalı, basamaklar zemin() ile çıkılır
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
  // basamak yüksekliğinin hemen üstü: sehpa, kanepe oturağı, yatak gibi alçak mobilyalara tırmanmayı engeller
  // (merdiven hariç; basamaklar zemin() ile çıkılır)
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
// plan verisinden yürüme: kat duvar halkaları (diz hizası; kapılar ve eşiksiz sürgüler açık) + oda zeminleri.
// Duvar 2B çember-kenar itmesiyle çözülür: tek yüzlü duvarlardan geçme yok. Zemin plan kotundan gelir;
// merdiven odalarında ve bina dışında ışınla bulunur. 0,5 m'den büyük düşüş yasak (boşluğa/dünyaya düşme yok).
let yv = null;
function yurumeHazirla(c) {
  const kenarlar = r => r.map((a, i) => { const b = r[(i + 1) % r.length]; return [a[0], a[1], b[0], b[1]]; });
  const katlar = c.katlar.map(k => ({ z: k.z, kenar: k.duvar.flatMap(kenarlar) }));
  const zeminler = c.zeminler.map(o => {
    const xs = o.poly.map(q => q[0]), ys = o.poly.map(q => q[1]);
    return { ...o, bb: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] };
  });
  for (const o of zeminler) if (o.kapali) {            // asansör, şaft: içine girilmez
    const k = katlar.find(k => Math.abs(k.z - o.z) < 0.05); if (k) k.kenar.push(...kenarlar(o.poly));
  }
  yv = { katlar, zeminler };
}
function katBul(y) { let s = yv.katlar[0]; for (const k of yv.katlar) if (k.z <= y + 0.5) s = k; return s; }
function icinde(poly, x, y) {
  let ic = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ic = !ic;
  }
  return ic;
}
function duvarIt(p) {
  const k = katBul(p.y); let x = p.x, y = -p.z;
  const R = YARICAP;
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
  return zemin(p);                                      // bina dışı: bahçe, yol, rampa
}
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
    m.multiplyScalar(hiz * Math.min(1, m.length()) / m.length());   // joystick yarım itilirse yavaş
    const n = Math.max(1, Math.ceil(m.length() / 0.07));   // ince duvarı tek adımda aşmasın
    const parca = m.clone().divideScalar(n);
    for (let s = 0; s < n; s++) {
      const aday = ayak.clone();
      for (const ek of [new THREE.Vector3(parca.x, 0, 0), new THREE.Vector3(0, 0, parca.z)]) {
        const l = ek.length(); if (l < 1e-6) continue;
        if (!engel(aday, ek.clone().normalize(), l)) aday.add(ek);   // mobilya, kapı kanatları
      }
      if (yv) duvarIt(aday);
      const h = zeminKotu(aday);
      if (h === null || h < aday.y - 0.5 || h > aday.y + ADIM) break;  // boşluk, uçurum ya da yüksek basamak
      aday.y = h; ayak.copy(aday);
    }
  }
  const h = zeminKotu(ayak);
  if (h !== null && h >= ayak.y - 0.5 && h <= ayak.y + ADIM) ayak.y = h;
  kamera.position.set(ayak.x, ayak.y + GOZ, ayak.z);
  if (DOKUN) {   // merdivenle kat değişince o katın daireleri yüklensin (eskiler boşalır)
    let kz = KAT_Z[0]; for (const z of KAT_Z) if (z <= ayak.y + 0.5) kz = z;
    if (kz !== sonKat) { sonKat = kz; katDaireleri(kz).forEach(daireYukle); }
  }
}
let sonKat = null;

// ------------------------------------------------------------------ döngü
const saat = new THREE.Clock();
function dongu() {
  const dt = Math.min(saat.getDelta(), 0.05);
  if (ucusDurum) {
    const u = ucusDurum; u.t += dt / u.sure; const s = u.t >= 1 ? 1 : 1 - Math.pow(1 - u.t, 3);
    kamera.position.lerpVectors(u.p0, u.p, s); orbit.target.lerpVectors(u.h0, u.h, s);
    if (u.t >= 1) ucusDurum = null;
  }
  if (window.__video) { /* kamera video kaydında dışarıdan sürülür */ }
  else if (mod === 'gez') yurumeGuncelle(dt); else orbit.update();
  lamelGuncelle(); kapiGuncelle(dt);
  renderer.render(sahne, kamera);
  requestAnimationFrame(dongu);
}
addEventListener('resize', () => {
  kamera.aspect = innerWidth / innerHeight; if (!window.__video) kamera.fov = dikeyFov(); kamera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});
yardimYaz();
dongu();
basla();
