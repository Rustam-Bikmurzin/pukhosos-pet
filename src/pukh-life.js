// «Жизнь» пухососа: глаза и эмоции, реакции на клики, поглаживание, наведение, сон, шапка, частицы, румянец.
// Анимация по правилам мультипликации: подготовка перед движением, сжатие и растяжение,
// пружинистый «перелёт» за цель и обратно, болтающаяся шапка. Езду, подвеску и колёса считает pukhosos.js,
// а отсюда приходят добавки к позе корпуса.
import * as THREE from 'three';
import { sound } from './sound.js';

const V = THREE.Vector3;
const TAU = Math.PI * 2;
const clamp = THREE.MathUtils.clamp;
const smooth = (u) => u * u * (3 - 2 * u);
const rnd = (a, b) => a + Math.random() * (b - a);

// значение по ключам [[время, значение], ...] с плавными переходами
function kf(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (t <= t1) {
      const [t0, v0] = keys[i - 1];
      return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0 || 1));
    }
  }
  return keys[keys.length - 1][1];
}
// плавно появиться и плавно уйти за время dur
const env = (t, dur, edge = 0.2) => clamp(Math.min(t / edge, (dur - t) / edge), 0, 1);

// пружина: догоняет цель с небольшим перелётом — даёт живую инерцию
class Spring {
  constructor(k, c, x = 0) {
    this.k = k;
    this.c = c;
    this.x = x;
    this.v = 0;
    this.target = x;
  }
  step(dt) {
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = -this.k * (this.x - this.target) - this.c * this.v;
      this.v += a * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

// ================================================================ глаза
// Холст 512×256: левая половина — левый (для зрителя) глаз, правая — правый.
// Формы: cap (база — светодиоды верхним сегментом), round, happy (^), smile (‿), squint (> <),
// heart, star, spiral, x, line, off. tilt: > 0 — сердито (внутренний верх срезан), < 0 — грустно.
let led = null;
let ledMask = null;
const COLORS = { heart: '#ff7eb8', star: '#fff2a6' };

function drawLens(ctx, ox, S) {
  const c0 = S / 2;
  const rIn = S * 0.37;
  ctx.fillStyle = '#000';
  ctx.fillRect(ox, 0, S, S);
  ctx.save();
  ctx.beginPath();
  ctx.arc(ox + c0, c0, rIn, 0, TAU);
  ctx.clip();
  const g = ctx.createLinearGradient(0, c0 - rIn, 0, c0 + rIn);
  g.addColorStop(0, '#0a2a86');
  g.addColorStop(0.36, '#2f6fe8');
  g.addColorStop(0.46, '#2a66df');
  g.addColorStop(0.75, '#123d9e');
  g.addColorStop(1, '#061a5c');
  ctx.fillStyle = g;
  ctx.fillRect(ox, 0, S, S);
  const v = ctx.createRadialGradient(ox + c0, c0, rIn * 0.55, ox + c0, c0, rIn);
  v.addColorStop(0, 'rgba(0,8,40,0)');
  v.addColorStop(1, 'rgba(0,8,40,0.75)');
  ctx.fillStyle = v;
  ctx.fillRect(ox, 0, S, S);
  ctx.restore();
}

function heartPath(l, R) {
  const s = R * 0.95;
  l.beginPath();
  l.moveTo(0, s * 0.75);
  l.bezierCurveTo(-s * 1.15, -s * 0.05, -s * 0.6, -s * 0.95, 0, -s * 0.38);
  l.bezierCurveTo(s * 0.6, -s * 0.95, s * 1.15, -s * 0.05, 0, s * 0.75);
  l.closePath();
}

function drawShape(l, e, R, side, t) {
  const w = (k) => (l.lineWidth = R * k);
  l.lineCap = 'round';
  l.lineJoin = 'round';
  switch (e.shape) {
    case 'round':
      l.beginPath();
      l.arc(0, 0, R, 0, TAU);
      l.fill();
      break;
    case 'happy': // ^ — довольная дуга
      w(0.3);
      l.beginPath();
      l.arc(0, R * 0.42, R * 0.62, Math.PI * 1.12, Math.PI * 1.88);
      l.stroke();
      break;
    case 'smile': // ‿ — закрытые довольные глаза (сон, «мур»)
      w(0.22);
      l.beginPath();
      l.arc(0, -R * 0.35, R * 0.62, Math.PI * 0.18, Math.PI * 0.82);
      l.stroke();
      break;
    case 'squint': {
      // > < — зажмурился от смеха
      const d = side === 0 ? 1 : -1;
      w(0.26);
      l.beginPath();
      l.moveTo(-R * 0.32 * d, -R * 0.42);
      l.lineTo(R * 0.34 * d, 0);
      l.lineTo(-R * 0.32 * d, R * 0.42);
      l.stroke();
      break;
    }
    case 'heart':
      l.fillStyle = COLORS.heart;
      heartPath(l, R);
      l.fill();
      break;
    case 'star': {
      l.fillStyle = COLORS.star;
      l.rotate(t * 0.9 * (side ? -1 : 1));
      const s = R * 0.98;
      const k = s * 0.16;
      l.beginPath();
      l.moveTo(0, -s);
      l.quadraticCurveTo(k, -k, s, 0);
      l.quadraticCurveTo(k, k, 0, s);
      l.quadraticCurveTo(-k, k, -s, 0);
      l.quadraticCurveTo(-k, -k, 0, -s);
      l.fill();
      break;
    }
    case 'spiral':
      w(0.15);
      l.rotate(t * 7 * (side ? -1 : 1));
      l.beginPath();
      for (let a = 0; a <= TAU * 2.2; a += 0.15) {
        const r = R * (0.06 + (a / (TAU * 2.2)) * 0.82);
        if (a === 0) l.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else l.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      l.stroke();
      break;
    case 'x':
      w(0.26);
      l.beginPath();
      l.moveTo(-R * 0.55, -R * 0.55);
      l.lineTo(R * 0.55, R * 0.55);
      l.moveTo(R * 0.55, -R * 0.55);
      l.lineTo(-R * 0.55, R * 0.55);
      l.stroke();
      break;
    case 'line':
      w(0.2);
      l.beginPath();
      l.moveTo(-R * 0.62, 0);
      l.lineTo(R * 0.62, 0);
      l.stroke();
      break;
  }
}

function drawEyes(ctx, eyes, t) {
  const W = ctx.canvas.width;
  const S = W / 2;
  if (!led) {
    led = document.createElement('canvas');
    led.width = W;
    led.height = S;
    const m = document.createElement('canvas');
    m.width = m.height = 6;
    const x = m.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, 5, 5);
    ledMask = led.getContext('2d').createPattern(m, 'repeat');
  }
  const l = led.getContext('2d');
  l.globalCompositeOperation = 'source-over';
  l.clearRect(0, 0, W, S);
  for (let side = 0; side < 2; side++) {
    const e = eyes[side];
    const ox = side * S;
    drawLens(ctx, ox, S);
    if (e.shape === 'off' || e.open <= 0.01) continue;
    const c = ox + S / 2;
    const rIn = S * 0.37;
    const R = rIn * 0.97;
    l.save();
    l.beginPath();
    l.arc(c, S / 2, rIn, 0, TAU);
    l.clip();
    l.fillStyle = '#ffffff';
    l.strokeStyle = '#ffffff';
    if (e.shape === 'cap') {
      // база: верхний сегмент линзы; моргание и «щелчок» — сжатие к середине сегмента
      const top = S / 2 - R;
      const edge = top + R * 0.74 * e.s - e.ly * R * 0.08;
      const mid = (top + edge) / 2;
      l.translate(e.lx * R * 0.06, 0);
      l.translate(0, mid);
      l.scale(1, Math.max(e.open, 0.04));
      l.translate(0, -mid);
      l.beginPath();
      l.rect(ox, top, S, edge - top);
      l.clip();
      l.beginPath();
      l.arc(c, S / 2, R, 0, TAU);
      l.fill();
    } else {
      l.translate(c + e.lx * R * 0.16, S / 2 - e.ly * R * 0.14);
      l.scale(e.s, e.s * Math.max(e.open, 0.04));
      drawShape(l, e, e.shape === 'round' ? R * 0.92 : R * 0.86, side, t);
    }
    l.restore();
    // сердито / грустно: срезать верх наискосок
    if (Math.abs(e.tilt) > 0.02 && e.shape !== 'off') {
      const top = S / 2 - R - 2;
      const inner = side === 0 ? 1 : -1;
      const xi = c + inner * R * 1.1;
      const xo = c - inner * R * 1.1;
      const d = R * 0.62 * Math.abs(e.tilt);
      l.save();
      l.globalCompositeOperation = 'destination-out';
      l.beginPath();
      if (e.tilt > 0) {
        l.moveTo(xo, top - 4);
        l.lineTo(xi, top - 4);
        l.lineTo(xi, top + d);
        l.lineTo(xo, top + d * 0.15);
      } else {
        l.moveTo(xi, top - 4);
        l.lineTo(xo, top - 4);
        l.lineTo(xo, top + d);
        l.lineTo(xi, top + d * 0.15);
      }
      l.fill();
      l.restore();
    }
  }
  l.globalCompositeOperation = 'destination-in';
  l.fillStyle = ledMask;
  l.fillRect(0, 0, W, S);
  ctx.save();
  ctx.shadowColor = 'rgba(160,200,255,0.85)';
  ctx.shadowBlur = S * 0.035;
  ctx.drawImage(led, 0, 0);
  ctx.restore();
  ctx.drawImage(led, 0, 0);
}

// ================================================================ частицы над головой
const P_DRAW = {
  heart(x, s) {
    x.fillStyle = '#ff5fa2';
    x.translate(s / 2, s / 2 + s * 0.04);
    heartPath(x, s * 0.42);
    x.fill();
    x.fillStyle = 'rgba(255,255,255,0.85)';
    x.beginPath();
    x.ellipse(-s * 0.16, -s * 0.12, s * 0.07, s * 0.05, -0.6, 0, TAU);
    x.fill();
  },
  star(x, s) {
    x.fillStyle = '#ffe066';
    x.translate(s / 2, s / 2);
    const r = s * 0.44;
    x.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.45 : r;
      x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    x.closePath();
    x.fill();
  },
  spark(x, s) {
    x.fillStyle = '#ffffff';
    x.translate(s / 2, s / 2);
    const r = s * 0.45;
    const k = r * 0.14;
    x.beginPath();
    x.moveTo(0, -r);
    x.quadraticCurveTo(k, -k, r, 0);
    x.quadraticCurveTo(k, k, 0, r);
    x.quadraticCurveTo(-k, k, -r, 0);
    x.quadraticCurveTo(-k, -k, 0, -r);
    x.fill();
  },
  text(ch, color, outline) {
    return (x, s) => {
      x.font = `900 ${s * 0.82}px Unbounded, Roboto, Arial, sans-serif`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.lineWidth = s * 0.1;
      x.strokeStyle = outline;
      x.strokeText(ch, s / 2, s / 2 + s * 0.04);
      x.fillStyle = color;
      x.fillText(ch, s / 2, s / 2 + s * 0.04);
    };
  },
  drop(x, s) {
    x.fillStyle = '#86d0ff';
    x.translate(s / 2, s / 2);
    x.beginPath();
    x.moveTo(0, -s * 0.42);
    x.bezierCurveTo(s * 0.32, -s * 0.05, s * 0.3, s * 0.38, 0, s * 0.38);
    x.bezierCurveTo(-s * 0.3, s * 0.38, -s * 0.32, -s * 0.05, 0, -s * 0.42);
    x.fill();
    x.fillStyle = 'rgba(255,255,255,0.8)';
    x.beginPath();
    x.ellipse(-s * 0.08, s * 0.12, s * 0.05, s * 0.09, 0.3, 0, TAU);
    x.fill();
  },
  puff(x, s) {
    const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(235,238,245,0.95)');
    g.addColorStop(0.6, 'rgba(210,215,228,0.6)');
    g.addColorStop(1, 'rgba(210,215,228,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, s, s);
  },
};
P_DRAW.note = P_DRAW.text('♪', '#d6ff69', '#1d2a08');
P_DRAW.bang = P_DRAW.text('!', '#ffd84a', '#3a2a00');
P_DRAW.q = P_DRAW.text('?', '#ffffff', '#1b2440');
P_DRAW.z = P_DRAW.text('z', '#bcd6ff', '#15224a');

const P_TEX = {};
function ptex(type) {
  if (P_TEX[type]) return P_TEX[type];
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  P_DRAW[type](x, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  P_TEX[type] = t;
  return t;
}

// румянец: мягкое розовое пятно
function blushTex() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,120,170,1)');
  g.addColorStop(0.5, 'rgba(255,90,150,0.55)');
  g.addColorStop(1, 'rgba(255,90,150,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ================================================================ жизнь
/**
 * @param {object} o
 * @param {object} o.m       модель: root, body, brush, screen {ctx, tex, eyes}, bodyY
 * @param {object} o.st      состояние езды из pukhosos.js (pos, yaw, speed, driving, time, arrivedAt)
 * @param {number} o.scale   размер пухососа
 * @param {THREE.Object3D} o.parent  сцена (шапка на полу и частицы живут в ней)
 * @param {THREE.Object3D} o.hat     шапка (сидит на body)
 * @param {THREE.Vector3} o.hatSeat  место шапки на корпусе
 * @param {number} o.bodyBottom      низ корпуса в его координатах (для сжатия «от пола»)
 * @param {Array} o.eyeSpots         центры глаз на корпусе [{x, y, z, r}] — под ними румянец
 */
export function createLife({ m, st, scale, parent, hat, hatSeat, bodyBottom, eyeSpots = [], reduce = false, onScreen }) {
  // ---- пружины позы (добавки к корпусу)
  const sp = {
    lift: new Spring(260, 15),
    sy: new Spring(340, 13, 1),
    pitch: new Spring(230, 15),
    roll: new Spring(230, 15),
    yaw: new Spring(170, 15),
    brush: new Spring(300, 12),
  };
  // шапка болтается: свои мягкие пружины
  const hsp = { x: new Spring(70, 4.5), z: new Spring(70, 4.5), sy: new Spring(160, 6, 1) };

  // ---- глаза
  const eyes = [0, 1].map(() => ({ shape: 'cap', open: 1, s: 1, lx: 0, ly: 0, tilt: 0 }));
  const eye = {
    cur: 'cap',
    want: 'cap',
    swapT: 1, // 0..1 — «щелчок» смены формы (закрыться → поменять → открыться)
    pop: new Spring(320, 13, 1),
    tilt: 0,
    tiltWant: 0,
    look: new THREE.Vector2(),
    blinkT: -1,
    nextBlink: 2,
    blinkQueue: [],
    winkUntil: 0,
    override: null, // { shape, until, tilt, open }
    lastKey: '',
    lastDraw: -1,
  };
  function eyesFor(shape, sec, o = {}) {
    eye.override = { shape, until: st.time + sec, tilt: o.tilt || 0, open: o.open ?? 1 };
    if (o.pop !== undefined) eye.pop.x = o.pop;
  }
  function blink(delay = 0) {
    eye.blinkQueue.push(st.time + delay);
  }
  function wink(sec) {
    eye.winkUntil = st.time + sec;
  }

  // ---- румянец
  const blushMat = new THREE.MeshBasicMaterial({
    map: blushTex(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const blush = new V(0, 0, 0); // x — текущая сила, y — цель
  for (const e of eyeSpots) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(e.r * 1.25, e.r * 0.62), blushMat);
    p.position.set(e.x + (e.x > 0 ? 1 : -1) * e.r * 0.12, e.y - e.r * 1.22, e.z);
    p.renderOrder = 4;
    p.userData.noPick = true;
    p.raycast = () => {};
    m.body.add(p);
  }

  // ---- частицы
  const parts = [];
  const head = new V();
  function headPos(out) {
    return m.body.localToWorld(out.set(hatSeat.x, hatSeat.y + 0.1, hatSeat.z));
  }
  function emit(type, n = 1, o = {}) {
    if (reduce) return;
    headPos(head);
    for (let i = 0; i < n; i++) {
      const mat = new THREE.SpriteMaterial({ map: ptex(type), transparent: true, depthWrite: false, toneMapped: false });
      const sp2 = new THREE.Sprite(mat);
      sp2.raycast = () => {};
      sp2.userData.noPick = true;
      sp2.renderOrder = 6;
      const k = scale / 0.667;
      const p = {
        sp: sp2,
        type,
        t: -i * (o.stagger ?? 0.08),
        life: o.life ?? rnd(1.1, 1.5),
        size: (o.size ?? 0.065) * k * rnd(0.85, 1.15),
        pos: head.clone().add(new V(rnd(-0.07, 0.07) * k, rnd(-0.01, 0.03) * k, rnd(-0.07, 0.07) * k)),
        vel: new V(rnd(-0.05, 0.05) * k, (o.up ?? rnd(0.2, 0.3)) * k, rnd(-0.05, 0.05) * k),
        phase: Math.random() * TAU,
        spin: rnd(-1.5, 1.5),
        orbit: o.orbit ? { a: (i / n) * TAU, r: 0.13 * k, until: o.orbit } : null,
      };
      if (type === 'drop') (p.pos.y -= 0.02 * k), p.pos.add(new V(0.09 * k, 0, 0)), (p.vel.y = -0.05 * k);
      if (type === 'puff') p.vel.multiplyScalar(0.6);
      sp2.visible = false;
      parent.add(sp2);
      parts.push(p);
    }
  }
  function partsUpdate(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.t += dt;
      if (p.t < 0) continue;
      const u = p.t / p.life;
      if (u >= 1) {
        parent.remove(p.sp);
        p.sp.material.dispose();
        parts.splice(i, 1);
        continue;
      }
      p.sp.visible = true;
      if (p.orbit) {
        // звёздочки кружат вокруг головы
        headPos(head);
        p.orbit.a += dt * 5;
        p.pos.set(head.x + Math.cos(p.orbit.a) * p.orbit.r, head.y + Math.sin(p.orbit.a * 2) * 0.01, head.z + Math.sin(p.orbit.a) * p.orbit.r);
      } else {
        p.vel.y *= Math.pow(0.35, dt);
        p.pos.addScaledVector(p.vel, dt);
        p.pos.x += Math.sin(p.t * 6 + p.phase) * 0.03 * dt;
      }
      const pop = u < 0.12 ? 1 + 1.7 * Math.pow(u / 0.12 - 1, 3) + 0.7 * Math.pow(u / 0.12 - 1, 2) : 1; // выпрыгивает
      const grow = p.type === 'puff' ? 1 + u * 1.4 : p.type === 'z' ? 0.7 + u * 0.6 : 1;
      p.sp.scale.setScalar(p.size * Math.max(pop, 0) * grow);
      p.sp.position.copy(p.pos);
      p.sp.material.rotation = p.type === 'star' || p.type === 'spark' ? p.t * p.spin : Math.sin(p.t * 4 + p.phase) * 0.15;
      p.sp.material.opacity = u > 0.65 ? 1 - (u - 0.65) / 0.35 : 1;
    }
  }

  // ---- действия: ключи позы + события по времени
  const A = {
    // тык: подпрыгнуть от щекотки (присел → вытянулся в прыжке → плюхнулся → спружинил)
    hop: {
      dur: 1.05,
      pose: (t) => ({
        sy: kf(t, [[0, 1], [0.12, 0.78], [0.24, 1.17], [0.44, 1], [0.54, 0.8], [0.68, 1.07], [0.82, 1]]),
        lift: kf(t, [[0, 0], [0.12, -0.012], [0.33, 0.1], [0.52, 0], [1, 0]]),
        pitch: kf(t, [[0, 0], [0.12, 0.1], [0.3, -0.08], [0.54, 0.07], [0.78, 0]]),
      }),
      ev: [[0, () => eyesFor('round', 0.5, { pop: 0.7 })], [0.52, () => (eyesFor('happy', 0.9, { pop: 0.6 }), emit('spark', 2))]],
    },
    // хихикает: трясётся от смеха, глаза > <
    giggle: {
      dur: 1.4,
      pose: (t) => {
        const e = env(t, 1.4);
        return { roll: Math.sin(t * 32) * 0.08 * e, lift: Math.abs(Math.sin(t * 16)) * 0.022 * e, sy: 1 + Math.sin(t * 32 + 1) * 0.05 * e, pitch: 0.05 * e };
      },
      ev: [[0, () => (eyesFor('squint', 1.4, { pop: 0.6 }), emit('note', 1))], [0.55, () => emit('note', 1)]],
    },
    // разворот на 360: замах назад → крутится, вытянувшись → приземлился
    spin: {
      dur: 1.5,
      pose: (t) => ({
        spin: kf(t, [[0, 0], [0.22, -0.45], [0.88, TAU + 0.18], [1.15, TAU]]),
        sy: kf(t, [[0, 1], [0.22, 0.85], [0.42, 1.12], [0.85, 1.05], [0.96, 0.86], [1.18, 1]]),
        pitch: kf(t, [[0, 0], [0.22, -0.08], [0.5, 0.05], [0.95, 0]]),
        lift: kf(t, [[0.3, 0], [0.58, 0.035], [0.92, 0]]),
      }),
      ev: [[0, () => eyesFor('round', 0.25)], [0.22, () => eyesFor('star', 1.3, { pop: 0.6 })], [0.92, () => emit('star', 3, { stagger: 0.05 })]],
    },
    // удивился: подскок назад, глаза во всю линзу, «!»
    surprise: {
      dur: 1.0,
      pose: (t) => ({
        lift: kf(t, [[0, 0], [0.08, 0.055], [0.26, 0]]),
        sy: kf(t, [[0, 1], [0.08, 1.18], [0.24, 0.88], [0.42, 1]]),
        pitch: kf(t, [[0, 0], [0.08, -0.2], [0.5, -0.05], [1, 0]]),
      }),
      ev: [[0, () => (eyesFor('round', 1.0, { pop: 0.5 }), emit('bang', 1, { up: 0.32 }))]],
    },
    // «чего?» — наклон набок, «?», двойное моргание
    curious: {
      dur: 1.8,
      pose: (t) => ({ roll: kf(t, [[0, 0], [0.3, 0.24], [1.35, 0.24], [1.75, 0]]), pitch: kf(t, [[0, 0], [0.3, -0.05], [1.35, -0.05], [1.75, 0]]) }),
      look: (t) => ({ x: 0, y: kf(t, [[0, 0], [0.3, 0.5], [1.35, 0.5], [1.7, 0]]) }),
      ev: [[0, () => (eyesFor('round', 1.7), emit('q', 1))], [0.55, () => blink()], [0.8, () => blink()]],
    },
    // надулся: фыркнул (раздулся-сжался), отвернулся, сердитые глаза, пар
    grumpy: {
      dur: 2.4,
      pose: (t) => ({
        sy: kf(t, [[0, 1], [0.1, 1.12], [0.22, 0.86], [0.38, 1]]),
        yaw: kf(t, [[0.2, 0], [0.55, 0.9], [1.9, 0.9], [2.35, 0]]),
        pitch: kf(t, [[0, 0], [0.3, 0.06], [2, 0.06], [2.4, 0]]),
      }),
      ev: [[0, () => (eyesFor('cap', 2.3, { tilt: 1 }), emit('puff', 2, { stagger: 0.1, up: 0.18 }))], [1.1, () => emit('puff', 1, { up: 0.18 })]],
    },
    // ещё фыркнул (5–6-й тык подряд)
    huff: {
      dur: 0.8,
      pose: (t) => ({ sy: kf(t, [[0, 1], [0.1, 1.1], [0.22, 0.88], [0.4, 1]]), yaw: kf(t, [[0, 0.6], [0.4, 0.9], [0.8, 0.5]]) }),
      ev: [[0, () => (eyesFor('cap', 1.4, { tilt: 1 }), emit('puff', 2, { stagger: 0.08, up: 0.18 }))]],
    },
    // перегрелся: шатается, глаза-спирали, звёздочки вокруг головы
    dizzy: {
      dur: 2.6,
      pose: (t) => {
        const e = env(t, 2.6, 0.25);
        return { yaw: Math.sin(t * 7) * 0.3 * e, roll: Math.sin(t * 7 + 1.2) * 0.17 * e, lift: Math.abs(Math.sin(t * 7)) * 0.015 * e, brush: Math.sin(t * 40) * 0.12 * e };
      },
      ev: [[0, () => (eyesFor('spiral', 2.6, { pop: 0.6 }), emit('star', 3, { orbit: 1, life: 2.5, stagger: 0 }))]],
      then: 'reboot',
    },
    // «перезагрузка»: глаза гаснут, корпус клюёт, глаза загораются с полоски
    reboot: {
      dur: 1.3,
      pose: (t) => ({
        sy: kf(t, [[0, 1], [0.15, 0.9], [0.45, 0.9], [0.62, 1.08], [0.82, 1]]),
        pitch: kf(t, [[0, 0], [0.15, 0.13], [0.45, 0.13], [0.66, -0.04], [0.85, 0]]),
      }),
      ev: [[0, () => eyesFor('off', 0.45)], [0.45, () => eyesFor('line', 0.15)], [0.6, () => (eyesFor('round', 0.5, { pop: 0.5 }), emit('spark', 2))]],
    },
    // подарок открыт: два прыжка, разворот, звёзды и сердечки
    cheer: {
      dur: 2.0,
      pose: (t) => ({
        lift: kf(t, [[0, 0], [0.1, -0.01], [0.3, 0.08], [0.5, 0], [0.62, 0.06], [0.8, 0]]),
        sy: kf(t, [[0, 1], [0.1, 0.82], [0.3, 1.14], [0.5, 0.84], [0.62, 1.1], [0.8, 0.9], [0.95, 1]]),
        spin: kf(t, [[0.8, 0], [1.5, TAU]]),
      }),
      ev: [[0, () => (eyesFor('star', 2.0, { pop: 0.5 }), emit('star', 3), blushTo(0.8, 2))], [0.5, () => emit('heart', 2)], [1.5, () => emit('star', 3)]],
    },
    // неверный код: качает корпусом «нет», грустные глаза, капля
    no: {
      dur: 1.3,
      pose: (t) => ({ yaw: Math.sin(t * 14) * 0.28 * Math.max(0, 1 - t / 1.3), pitch: 0.05 * env(t, 1.3) }),
      ev: [[0, () => (eyesFor('cap', 1.4, { tilt: -1 }), emit('drop', 1, { life: 1.2 }))]],
    },
    // проснулся: потягивается
    wake: {
      dur: 1.3,
      pose: (t) => ({ sy: kf(t, [[0, 1], [0.45, 1.16], [0.8, 0.94], [1.05, 1]]), pitch: kf(t, [[0, 0], [0.45, -0.1], [0.9, 0]]) }),
      ev: [[0, () => eyesFor('round', 0.6, { open: 0.35 })], [0.65, () => blink()]],
    },
    // заметил курсор: встрепенулся
    perk: {
      dur: 0.55,
      pose: (t) => ({ sy: kf(t, [[0, 1], [0.1, 0.92], [0.26, 1.08], [0.45, 1]]), lift: kf(t, [[0.1, 0], [0.26, 0.012], [0.45, 0]]) }),
      ev: [[0, () => (eye.pop.x = 0.75)]],
    },
    // гладили и отпустили: довольно потряс корпусом
    shimmy: {
      dur: 0.9,
      pose: (t) => {
        const e = env(t, 0.9);
        return { roll: Math.sin(t * 22) * 0.06 * e, sy: 1 + Math.sin(t * 22) * 0.03 * e };
      },
      ev: [[0, () => eyesFor('happy', 1.0)]],
    },
    // ---- сам по себе (покой)
    look: {
      dur: 2.1,
      pose: (t) => ({ yaw: kf(t, [[0, 0], [0.4, 0.22], [0.95, 0.22], [1.25, -0.22], [1.7, -0.22], [2.05, 0]]) }),
      look: (t) => ({ x: kf(t, [[0, 0], [0.25, 1], [0.95, 1], [1.1, -1], [1.7, -1], [1.95, 0]]), y: 0.15 }),
    },
    wink: {
      dur: 0.75,
      pose: (t) => ({ roll: kf(t, [[0, 0], [0.15, -0.09], [0.5, -0.09], [0.72, 0]]) }),
      ev: [[0.05, () => wink(0.45)]],
    },
    bounce: {
      dur: 0.7,
      pose: (t) => ({ sy: kf(t, [[0, 1], [0.1, 0.88], [0.24, 1.08], [0.38, 0.95], [0.5, 1]]), lift: kf(t, [[0.1, 0], [0.24, 0.03], [0.38, 0]]) }),
      ev: [[0.24, () => eyesFor('happy', 0.6)]],
    },
    // шапка: засасывает (тянется к шапке, щётка дрожит, глаза зажмурены от усилия)
    suck: {
      dur: 1.0,
      pose: (t) => ({ pitch: kf(t, [[0, 0], [0.2, 0.13], [0.8, 0.13], [1, 0.02]]), sy: kf(t, [[0, 1], [0.2, 0.93], [0.8, 0.93], [0.88, 1.08], [1, 1]]), brush: Math.sin(t * 45) * 0.1 * env(t, 1) }),
      ev: [[0, () => eyesFor('squint', 0.9)]],
    },
    // шапка прилетела на голову: «плюх»
    catch: {
      dur: 0.6,
      pose: (t) => ({ sy: kf(t, [[0, 0.84], [0.14, 1.07], [0.3, 0.97], [0.45, 1]]), lift: kf(t, [[0, -0.01], [0.14, 0.01], [0.3, 0]]) }),
    },
  };
  const act = { name: null, t0: 0, fired: 0, yawAim: 0 };
  let lastPoke = null;
  function play(name, quiet = false) {
    if (reduce && !['no', 'cheer', 'wake'].includes(name)) return;
    act.name = name;
    act.t0 = st.time;
    act.fired = 0;
    if (!quiet) sound.play(name); // голос пухососа под каждое действие
  }

  // ---- внимание гостя, сон, наведение, поглаживание
  let lastTouch = 0;
  let sleeping = false;
  let nextZ = 0;
  let hovering = false;
  let petting = false;
  let petT = 0;
  let nextHeart = 0;
  let nextIdle = 5;
  let pokes = [];
  const pointer = { pos: new V(), at: -99 };
  let blushHold = 0;
  function blushTo(v, sec) {
    blush.y = Math.max(blush.y, v);
    blushHold = Math.max(blushHold, st.time + sec);
  }
  function touch() {
    lastTouch = st.time;
    if (sleeping) {
      sleeping = false;
      play('wake');
      return true;
    }
    return false;
  }

  function poke() {
    if (touch()) return;
    const now = st.time;
    pokes = pokes.filter((p) => now - p < 4);
    pokes.push(now);
    const n = pokes.length;
    if (n >= 7) {
      pokes = [];
      play('dizzy');
    } else if (n === 4) play('grumpy');
    else if (n > 4) play('huff');
    else {
      const pool = st.driving ? ['hop', 'surprise', 'giggle'] : ['hop', 'giggle', 'spin', 'surprise', 'curious'];
      const choices = pool.filter((p) => p !== lastPoke);
      lastPoke = choices[Math.floor(Math.random() * choices.length)];
      sound.play('poke'); // клик по персонажу — удивлённое «бип-буп?»
      play(lastPoke, true);
    }
  }
  function pet(on) {
    touch();
    if (on === petting) return;
    petting = on;
    petT = 0;
    sound.purr(on); // мурчит, пока гладят
    if (!on) {
      play('shimmy');
      blink(0.5);
    }
  }
  function hover(on) {
    if (on === hovering) return;
    hovering = on;
    if (on) {
      touch();
      if (!act.name) play('perk');
    }
  }
  function setPointer(p) {
    if (!p) return;
    pointer.pos.copy(p);
    pointer.at = st.time;
    if (p.distanceTo(st.pos) < 0.9) touch();
  }
  function react(type) {
    touch();
    play(type);
  }

  // ---- шапка: сбить → летит на пол → пухосос замечает, засасывает и выстреливает себе на голову
  const hs = { state: 'on', t0: 0, from: new V(), to: new V(), knocks: [], tilt: 0, axis: new V(1, 0, 0), q0: new THREE.Quaternion(), aim: 0 };
  const tmp = new V();
  const tmpQ = new THREE.Quaternion();
  let tip = null; // мягкий кончик головного убора — ищется каждый кадр: наряд меняется
  function knockHat(camera) {
    if (!hat.children.length) return; // наряд без шляпы (швейцар) — сбивать нечего
    if (hs.state !== 'on' || st.driving) return; // в езде шапку не сбить: иначе она остаётся на полу у прошлой зоны
    touch();
    const now = st.time;
    hs.knocks = hs.knocks.filter((k) => now - k < 8);
    hs.knocks.push(now);
    parent.attach(hat);
    hs.from.copy(hat.position);
    const away = new V().subVectors(st.pos, camera ? camera.position : st.pos.clone().add(new V(0, 0, 1)));
    away.y = 0;
    if (away.lengthSq() < 1e-4) away.set(0, 0, -1);
    away.normalize().applyAxisAngle(new V(0, 1, 0), (Math.random() < 0.5 ? -1 : 1) * rnd(0.7, 1.2));
    hs.to.copy(st.pos).addScaledVector(away, 0.36 * scale + 0.12);
    hs.to.y = 0.02 * scale;
    hs.axis.set(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
    hs.q0.copy(hat.quaternion);
    hs.state = 'fly';
    hs.t0 = now;
    sound.play('knock'); // «бонк» и ворчание
    play('surprise', true);
  }
  function hatAngle() {
    // куда смотреть на шапку относительно носа
    const a = Math.atan2(hat.position.x - st.pos.x, hat.position.z - st.pos.z);
    return Math.atan2(Math.sin(a - st.yaw), Math.cos(a - st.yaw));
  }
  function hatUpdate(dt) {
    const k = st.time - hs.t0;
    if (hs.state === 'fly') {
      const u = Math.min(k / 0.7, 1);
      hat.position.lerpVectors(hs.from, hs.to, u);
      hat.position.y += Math.sin(u * Math.PI) * 0.24 * scale;
      tmpQ.setFromAxisAngle(hs.axis, u * Math.PI * 1.6);
      hat.quaternion.copy(hs.q0).premultiply(tmpQ);
      if (u >= 1) (hs.state = 'floor'), (hs.t0 = st.time);
    } else if (hs.state === 'floor') {
      hat.position.y = hs.to.y + Math.abs(Math.sin(Math.min(k / 0.32, 1) * Math.PI)) * 0.035 * scale * Math.max(0, 1 - k / 0.32);
      if (k > 0.35 && k - dt <= 0.35) play('curious');
      if (k > 1.35) {
        hs.state = 'suck';
        hs.t0 = st.time;
        hs.from.copy(hat.position);
        hs.aim = clamp(hatAngle(), -0.9, 0.9);
        play('suck');
      }
    } else if (hs.state === 'suck') {
      const u = Math.min(Math.max(k - 0.2, 0) / 0.6, 1);
      const e = u * u;
      m.brush.getWorldPosition(tmp);
      tmp.y = Math.max(tmp.y, 0.03 * scale);
      hat.position.lerpVectors(hs.from, tmp, e);
      hat.position.y += Math.sin(u * Math.PI) * 0.05 * scale;
      hat.scale.setScalar(scale * (1 - 0.88 * e));
      hat.rotation.y += dt * 16 * u;
      if (u >= 1) (hat.visible = false), (hs.state = 'inside'), (hs.t0 = st.time);
    } else if (hs.state === 'inside') {
      if (k > 0.3) {
        m.body.attach(hat);
        hat.visible = true;
        const angry = hs.knocks.length >= 3;
        hs.tilt = angry ? 0.42 : 0;
        if (angry) hs.knocks = [];
        hs.state = 'pop';
        hs.t0 = st.time;
        hs.aim = 0;
        sp.sy.v -= 2.5; // «выстрел» снизу вверх — корпус дёрнулся
      }
    } else if (hs.state === 'pop') {
      const u = Math.min(k / 0.5, 1);
      const arc = Math.sin(u * Math.PI) * 0.34;
      hat.position.set(hatSeat.x, hatSeat.y + arc * (1 - u * 0.3), hatSeat.z);
      const s = 0.3 + 0.7 * smooth(u);
      hat.scale.set(s, s, s);
      hat.rotation.set(0, (1 - u) * TAU * 1.5, hs.tilt * u);
      if (u >= 1) {
        hat.scale.setScalar(1);
        hat.rotation.set(0, 0, hs.tilt);
        hat.position.copy(hatSeat);
        hs.state = 'on';
        hsp.sy.x = 0.7; // шапка плюхнулась и спружинила
        play('catch');
        if (hs.tilt) (eyesFor('cap', 2, { tilt: 1 }), emit('puff', 2, { up: 0.18 }));
        else (eyesFor('happy', 1.1, { pop: 0.6 }), emit('spark', 2));
      }
    }
  }

  // Перед поездкой (28.11, автор: «если анимация идёт и камера летит, он ломается»): долгие действия
  // (дуется, перегрелся, перезагрузка, засасывает шапку, оглядывается…) обрываются — их позы рассчитаны
  // на стоянку; короткие (подскок, удивление, смешок, разворот) доигрываются. Шапка, если слетела, —
  // сразу снова на голове: раньше она оставалась на полу у прошлой зоны и потом летела через всю комнату.
  const DRIVE_OK = new Set(['hop', 'surprise', 'giggle', 'spin', 'bounce', 'perk', 'cheer']);
  function settle() {
    if (act.name && !DRIVE_OK.has(act.name)) act.name = null;
    if (hs.state !== 'on') {
      m.body.attach(hat);
      hat.visible = true;
      hat.position.copy(hatSeat);
      hat.quaternion.identity();
      hat.rotation.set(0, 0, hs.tilt || 0);
      hat.scale.setScalar(1);
      hs.state = 'on';
      hs.aim = 0;
    }
  }

  // ---- кадр: возвращает добавки к позе корпуса
  const out = { spin: 0, yaw: 0, lift: 0, sy: 1, sxz: 1, pitch: 0, roll: 0, jitter: 0, brush: 0 };
  let wasDriving = false;
  let prevPitch = 0;
  function update(dt, camera) {
    const T = st.time;
    hatUpdate(dt);
    partsUpdate(dt);

    // приехал к зоне — радостно подпрыгнул
    if (wasDriving && !st.driving && !st.waitBack && !act.name) play('bounce');
    if (st.driving) touch();
    wasDriving = st.driving;

    // ---- действие
    const tgt = { spin: 0, yaw: 0, lift: 0, sy: 1, pitch: 0, roll: 0, brush: 0 };
    let lookOverride = null;
    if (act.name) {
      const a = A[act.name];
      const t = T - act.t0;
      if (a.ev) while (act.fired < a.ev.length && t >= a.ev[act.fired][0]) a.ev[act.fired++][1]();
      Object.assign(tgt, a.pose(Math.min(t, a.dur)));
      if (a.look) lookOverride = a.look(t);
      if (t >= a.dur) {
        const next = a.then;
        act.name = null;
        if (next) play(next);
      }
    }
    // шапка: развернуться к ней, пока замечает и засасывает
    if (hs.state === 'floor' || hs.state === 'suck') {
      if (!hs.aim) hs.aim = clamp(hatAngle(), -0.9, 0.9);
      tgt.yaw += hs.aim * 0.8;
      lookOverride = { x: clamp(hs.aim / 0.5, -1, 1) * 0.6, y: -0.6 };
    }

    // ---- постоянные состояния
    const breathe = Math.sin(T * 2.2) * 0.008;
    tgt.sy += breathe;
    if (hovering && !petting && !sleeping) {
      // ждёт клика: пританцовывает, тянется к зрителю
      tgt.lift += Math.abs(Math.sin(T * 6.5)) * 0.01;
      tgt.sy += Math.sin(T * 13) * 0.012;
      tgt.pitch += 0.05;
    }
    if (petting) {
      petT += dt;
      tgt.roll += Math.sin(T * 3.2) * 0.07;
      tgt.pitch += 0.06;
      tgt.sy += -0.04 + Math.sin(T * 6.4) * 0.015;
      out.jitter = Math.sin(T * 55) * 0.0022; // «мурчит»
      if (petT > 1.5) blushTo(0.6, 0.3); // румянец — только если гладят долго
      if (T > nextHeart) (emit('heart', 1, { life: 1.4 }), (nextHeart = T + 0.5));
    } else out.jitter = 0;
    if (!sleeping && !st.driving && !petting && !hovering && !act.name && hs.state === 'on' && T - lastTouch > 35) sleeping = true;
    if (sleeping) {
      tgt.sy += Math.sin(T * 1.4) * 0.025;
      tgt.pitch += 0.05;
      if (T > nextZ) (emit('z', 1, { life: 2, up: 0.12, size: 0.055 }), sound.play('snore'), (nextZ = T + 1.5));
    }
    // ---- покой: сам оглядывается, подмигивает, пританцовывает
    if (!act.name && !st.driving && !petting && !sleeping && hs.state === 'on' && T > nextIdle) {
      const pool = hovering ? ['bounce', 'wink', 'bounce'] : ['look', 'wink', 'bounce', 'look', 'blink2'];
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (pick === 'blink2') (blink(0), blink(0.25));
      else play(pick);
      nextIdle = T + (hovering ? rnd(2, 3.5) : rnd(4.5, 8.5));
    }

    // ---- пружины
    sp.lift.target = tgt.lift;
    sp.sy.target = tgt.sy;
    sp.pitch.target = tgt.pitch;
    sp.roll.target = tgt.roll;
    sp.yaw.target = tgt.yaw;
    sp.brush.target = tgt.brush;
    for (const s of Object.values(sp)) s.step(dt);
    out.spin = tgt.spin; // разворот на 360 — без пружины, по ключам
    out.yaw = sp.yaw.x;
    out.sy = clamp(sp.sy.x, 0.75, 1.25);
    // сплющился — чуть шире, но крылья не должны уйти в колёса: расширение слабое
    out.sxz = 1 + (1 / Math.sqrt(out.sy) - 1) * 0.3;
    out.pitch = clamp(sp.pitch.x, -0.14, 0.14);
    out.roll = clamp(sp.roll.x, -0.17, 0.17);
    // корпус не опускается ниже обычного, а при наклоне и сжатии приподнимается — край не заходит в колёса
    out.lift = Math.max(sp.lift.x, 0) + Math.abs(Math.sin(out.pitch)) * 0.3 + Math.abs(Math.sin(out.roll)) * 0.2 + Math.max(0, 1 - out.sy) * 0.08;
    out.brush = sp.brush.x;
    out.bottomFix = bodyBottom * (1 - out.sy); // сжатие «от пола», а не от центра

    // ---- шапка болтается вслед за корпусом
    tip = hat.getObjectByName('hat-tip');
    if (hs.state === 'on' && tip) {
      const pitchVel = (st.pitch - prevPitch) / Math.max(dt, 1e-3);
      hsp.x.target = clamp(-sp.pitch.v * 0.12 - sp.lift.v * 1.8 + pitchVel * 0.05, -0.6, 0.6);
      hsp.z.target = clamp(-sp.roll.v * 0.12 - sp.yaw.v * 0.05 - (out.spin ? 0.3 : 0), -0.6, 0.6);
      hsp.sy.target = 1;
      hsp.x.step(dt);
      hsp.z.step(dt);
      hsp.sy.step(dt);
      tip.rotation.set(-0.15 + hsp.x.x * 1.6, 0, hsp.z.x * 1.6);
      hat.rotation.x = hsp.x.x * 0.35;
      hat.rotation.z = hs.tilt + hsp.z.x * 0.35;
      const s = clamp(hsp.sy.x, 0.6, 1.4);
      hat.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
    }
    prevPitch = st.pitch;

    // ---- румянец
    if (T > blushHold) blush.y = 0;
    blush.x += (blush.y - blush.x) * (1 - Math.exp(-dt * 6));
    blushMat.opacity = blush.x * 0.85;

    // ---- глаза
    eyesUpdate(dt, camera, lookOverride);
    return out;
  }

  const camDir = new V();
  function eyesUpdate(dt, camera, lookOverride) {
    const T = st.time;
    // какую форму хотим
    let want = 'cap';
    let tilt = 0;
    let open = 1;
    const ov = eye.override && T < eye.override.until ? eye.override : null;
    if (ov) (want = ov.shape), (tilt = ov.tilt), (open = ov.open);
    else if (petting) want = petT > 0.7 ? 'heart' : 'happy';
    else if (sleeping) want = 'smile';
    else if (hovering) want = 'round';
    if (want !== eye.want) {
      eye.want = want;
      eye.swapT = 0;
    }
    eye.tiltWant = tilt;
    // «щелчок» смены: закрыться за 0,06 с, сменить, открыться за 0,1 с с «выпрыгиванием»
    let swapOpen = 1;
    if (eye.swapT < 1) {
      eye.swapT = Math.min(eye.swapT + dt / 0.16, 1);
      const u = eye.swapT;
      if (u < 0.38) swapOpen = 1 - u / 0.38;
      else {
        if (eye.cur !== eye.want) {
          eye.cur = eye.want;
          if (eye.pop.x > 0.85) eye.pop.x = 0.82;
        }
        swapOpen = (u - 0.38) / 0.62;
      }
    }
    eye.pop.target = hovering && eye.cur !== 'cap' ? 1.05 : 1;
    eye.pop.step(dt);
    eye.tilt += (eye.tiltWant - eye.tilt) * (1 - Math.exp(-dt * 14));
    // моргание: само раз в 2–5 с, плюс очередь (двойное моргание)
    if (!sleeping && eye.cur !== 'off') {
      eye.nextBlink -= dt;
      if (eye.nextBlink <= 0 && eye.blinkT < 0) (eye.blinkT = 0), (eye.nextBlink = rnd(2.2, 5));
      if (eye.blinkQueue.length && T >= eye.blinkQueue[0] && eye.blinkT < 0) (eye.blinkQueue.shift(), (eye.blinkT = 0));
    }
    let blinkOpen = 1;
    if (eye.blinkT >= 0) {
      eye.blinkT += dt;
      const b = eye.blinkT / 0.17;
      blinkOpen = b < 1 ? 1 - Math.sin(b * Math.PI) : 1;
      if (b >= 1) eye.blinkT = -1;
    }
    // взгляд: на курсор, если он рядом; в езде — вперёд; иначе на зрителя
    let lx = 0;
    let ly = 0;
    if (lookOverride) (lx = lookOverride.x), (ly = lookOverride.y);
    else if (!st.driving && camera) {
      const near = T - pointer.at < 1.5;
      camDir.copy(near ? pointer.pos : camera.position).sub(st.pos);
      if (near) camDir.y += 0.5 - 0.25 * scale;
      const a = Math.atan2(camDir.x, camDir.z);
      const yaw = st.yaw + out.yaw + out.spin;
      const rel = Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw));
      lx = clamp(-rel / 0.8, -1, 1);
      ly = clamp(-(camDir.y - 0.5) / Math.hypot(camDir.x, camDir.z), -1, 1) * 0.6;
    }
    eye.look.x += (lx - eye.look.x) * (1 - Math.exp(-dt * 10));
    eye.look.y += (ly - eye.look.y) * (1 - Math.exp(-dt * 10));
    const pulse = eye.cur === 'heart' ? 1 + Math.sin(T * 9) * 0.07 : 1;
    const baseOpen = Math.min(blinkOpen, swapOpen) * open;
    for (let side = 0; side < 2; side++) {
      const e = eyes[side];
      e.shape = eye.cur;
      e.open = baseOpen;
      e.s = eye.pop.x * pulse;
      e.lx = eye.look.x;
      e.ly = eye.look.y;
      e.tilt = eye.tilt;
      // подмигнул правым (для зрителя) глазом
      if (side === 1 && T < eye.winkUntil) (e.shape = 'happy'), (e.open = 1), (e.tilt = 0);
    }
    // перерисовать не чаще 30 раз в секунду и только если что-то поменялось
    if (!m.screen.eyes || (onScreen && !onScreen())) return;
    const animated = ['star', 'spiral', 'heart'].includes(eye.cur);
    const key = eyes.map((e) => `${e.shape}${e.open.toFixed(2)}${e.s.toFixed(3)}${e.lx.toFixed(2)}${e.ly.toFixed(2)}${e.tilt.toFixed(2)}`).join('|');
    if ((key !== eye.lastKey || animated) && T - eye.lastDraw > 1 / 30) {
      drawEyes(m.screen.ctx, eyes, T);
      m.screen.tex.needsUpdate = true;
      eye.lastKey = key;
      eye.lastDraw = T;
    }
  }

  return { update, poke, pet, hover, setPointer, react, knockHat, emit, settle, wake: touch, isSleeping: () => sleeping, eyes, hatState: () => hs.state };
}
