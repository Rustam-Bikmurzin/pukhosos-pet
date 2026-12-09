// Взято с сайта (newyear-box/src/pukhosos.js): материалы, линзы глаз, свечение фар.
import * as THREE from 'three';

const V = THREE.Vector3;

// Модель из Blender (models/pukhosos.glb, собирается tools/pukhosos-to-glb.py).
// В ней: body (внутри brush и screen), wheel-1…6 с центром на оси. Перед смотрит в +Z, пол — y = 0.
export function buildFromModel(model, envMap = null) {
  const root = new THREE.Group();
  root.name = 'pukhosos';
  const src = model.clone(true);
  root.add(src);
  const get = (n) => src.getObjectByName(n);
  const body = get('body');
  const brush = get('brush');
  const screenObj = get('screen');
  // колёса: сначала левые (x < 0), потом правые — так ждёт разворот на месте
  const wheels = [1, 2, 3, 4, 5, 6].map((i) => get(`wheel-${i}`)).filter(Boolean);
  wheels.sort((a, b) => Math.sign(a.position.x) - Math.sign(b.position.x) || a.position.z - b.position.z);
  // холст 512×256: левая половина — левый (для зрителя) глаз, правая — правый (глаза могут быть разными)
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // развёртка из GLB
  const eyeMat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1, 1, 1), toneMapped: false });
  eyeMat.transparent = true; // рисуются после стекла лица и поверх него, на полной яркости
  // у глаз два материала: чёрный ободок (остаётся) и линза «screen» (на неё — холст)
  let hasLens = false;
  screenObj.traverse((o) => o.isMesh && o.material?.name === 'screen' && (hasLens = true));
  let lens = null;
  screenObj.traverse((o) => {
    if (!o.isMesh || (hasLens && o.material?.name !== 'screen')) return;
    o.material = eyeMat;
    o.renderOrder = 3;
    // развёртка в модели кольцами — заменяем прямой проекцией спереди: каждый глаз берёт свою половину холста
    const g = o.geometry;
    const pos = g.attributes.position;
    g.computeBoundingBox();
    const mid = (g.boundingBox.min.x + g.boundingBox.max.x) / 2; // между глазами
    const side = (i) => (pos.getX(i) < mid ? 0 : 1);
    const boxes = [new THREE.Box3(), new THREE.Box3()];
    for (let i = 0; i < pos.count; i++) boxes[side(i)].expandByPoint(new V(pos.getX(i), pos.getY(i), 0));
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const b = boxes[side(i)];
      const c = b.getCenter(new V());
      const s = Math.max(b.max.x - b.min.x, b.max.y - b.min.y);
      uv[i * 2] = (side(i) + 0.5 + (pos.getX(i) - c.x) / s) / 2;
      uv[i * 2 + 1] = 0.5 - (pos.getY(i) - c.y) / s;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    // центры глаз (в координатах линзы) — под ними будет румянец
    g.computeBoundingBox();
    lens = { mesh: o, boxes: boxes.map((b) => ({ c: b.getCenter(new V()), r: Math.max(b.max.x - b.min.x, b.max.y - b.min.y) / 2 })), front: g.boundingBox.max.z };
  });
  // Материалы под рендер-референс: лаковый синий корпус, глянцевое чёрное лицо, серебро, белые фары.
  // Блики даёт своя «студия» (envMap), комнату она не трогает.
  const P = (o) => new THREE.MeshPhysicalMaterial({ envMap, envMapIntensity: 1, ...o });
  // светящиеся детали видны с обеих сторон: часть граней в модели смотрит внутрь (фары в прорезях не было видно)
  const lit = (hex, k = 1.6) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: false, side: THREE.DoubleSide });
  const LOOK = {
    blue: P({ color: 0x1466e6, metalness: 0.35, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 }),
    'blue-light': P({ color: 0x2a78ff, metalness: 0.35, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 }),
    black: P({ color: 0x05070d, metalness: 0.2, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 }),
    'glass-dark': P({ color: 0x02040a, metalness: 0, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02 }),
    grey: P({ color: 0x3a3d44, metalness: 1, roughness: 0.35 }),
    silver: P({ color: 0xb8bcc4, metalness: 1, roughness: 0.18 }),
    mesh: P({ color: 0x6a6e76, metalness: 1, roughness: 0.4 }),
    rubber: P({ color: 0x0b0b0d, metalness: 0, roughness: 0.75, envMapIntensity: 0.4 }),
    glass: P({ color: 0xcfe0ff, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false }),
    'glass-tube': P({ color: 0xb8bcc4, metalness: 1, roughness: 0.2 }), // штанги щётки — серебро
    hub: P({ color: 0x9a9ea6, metalness: 1, roughness: 0.3 }), // колпаки колёс
    light: lit(0xffffff, 2),
    'light-dim': lit(0xdfe8ff, 1.3),
    'light-red': lit(0xff2a1a, 1.8),
  };
  for (const [name, mt] of Object.entries(LOOK)) mt.name = name; // по именам наряды перекрашивают корпус (pukh-outfits.js)
  // стекло лица рисуется до глаз и не закрывает их
  LOOK['glass-dark'].transparent = true;
  LOOK['glass-dark'].depthWrite = false;
  src.traverse((o) => {
    if (!o.isMesh || o.material === eyeMat) return;
    o.castShadow = true;
    const m = o.material;
    if (!m) return;
    if (LOOK[m.name]) o.material = LOOK[m.name];
    else if (m.name === 'label' && m.map) {
      // надпись «Это пухосос.» — чисто белая, свет комнаты её не красит
      o.material = new THREE.MeshBasicMaterial({ map: m.map, transparent: true, toneMapped: false, depthWrite: false });
      o.renderOrder = 4;
    }
    if (m.name === 'glass-dark') o.renderOrder = 2;
  });
  // фары: в прорезях под лицом — мягкое свечение поверх, чтобы горели как на рендере
  src.updateMatrixWorld(true);
  const toBody = body.matrixWorld.clone().invert();
  const lamps = [new THREE.Box3(), new THREE.Box3()];
  const vv = new V();
  body.traverse((o) => {
    if (!o.isMesh || o.material !== LOOK.light) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      vv.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(toBody);
      if (vv.y < -0.05 && vv.z > 0.1) lamps[vv.x < 0 ? 0 : 1].expandByPoint(vv);
    }
  });
  const glowTex = (() => {
    const s = 128;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(235,243,255,0.9)');
    g.addColorStop(1, 'rgba(200,220,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, s, s);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const glowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: new THREE.Color(2.2, 2.2, 2.2),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  for (const b of lamps) {
    if (b.isEmpty()) continue;
    const c = b.getCenter(new V());
    const w = Math.max(b.max.x - b.min.x, 0.04);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, w * 1.0), glowMat);
    p.position.set(c.x, c.y, b.max.z + 0.008);
    p.renderOrder = 5;
    p.raycast = () => {};
    p.userData.noPick = true;
    body.add(p);
  }
  const box = new THREE.Box3().setFromObject(src);
  const size = box.getSize(new V());
  const wheelR = wheels.length ? wheels[0].position.y : 0.07;
  return {
    root,
    body,
    brush,
    wheels,
    screen: { ctx, tex, eyes: true },
    lens,
    radius: Math.max(size.x, size.z) / 2 + 0.06,
    bodyY: body.position.y,
    wheelR,
  };
}

