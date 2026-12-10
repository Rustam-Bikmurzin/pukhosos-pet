// Мелкий медленный снег поверх экрана. Включается плавно, сугроб растёт над панелью задач, выключается плавно.
import { getCurrentWindow } from '@tauri-apps/api/window';
import { listen } from '@tauri-apps/api/event';

const win = getCurrentWindow();
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const STEP = 4; // ширина столбика сугроба
const MAX = 16; // выше сугроб не растёт
const FADE_IN = 14; // секунд до полной метели
const FADE_OUT = 7; // секунд, пока снег затихает
let W = 0;
let H = 0;
let ground = [];
let flakes = [];
let on = false;
let power = 0; // 0..1 — сила снегопада: растёт при включении, падает при выключении
let wind = 0;
let last = 0;
let running = false;

// мягкие снежинки готовим заранее: так лёгкие для рисования и без резких краёв
function sprite(draw) {
  const c = Object.assign(document.createElement('canvas'), { width: 32, height: 32 });
  draw(c.getContext('2d'));
  return c;
}
const SOFT = sprite((x) => {
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
});
const STAR = sprite((x) => {
  x.translate(16, 16);
  x.strokeStyle = 'rgba(255,255,255,0.95)';
  x.lineWidth = 1.6;
  x.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    x.rotate(Math.PI / 3);
    x.beginPath();
    x.moveTo(-11, 0);
    x.lineTo(11, 0);
    x.stroke();
  }
  const g = x.createRadialGradient(0, 0, 0, 0, 0, 6);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(-8, -8, 16, 16);
});

function resize() {
  W = innerWidth;
  H = innerHeight;
  canvas.width = W * devicePixelRatio;
  canvas.height = H * devicePixelRatio;
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ground = Array.from({ length: Math.ceil(W / STEP) + 1 }, (_, i) => ground[i] || 0);
}
addEventListener('resize', resize);

function flake() {
  const z = Math.random() ** 1.6; // глубина: больше мелких и далёких, мало крупных
  return {
    x: Math.random() * W,
    y: -10 - Math.random() * 40,
    z,
    size: 3 + z * 9,
    v: 9 + z * 24 + Math.random() * 6,
    p: Math.random() * 7,
    rot: Math.random() * 6,
    spin: (Math.random() - 0.5) * 0.8,
    star: z > 0.8 && Math.random() < 0.5,
  };
}
function land(x, amount) {
  const i = Math.round(x / STEP);
  for (let d = -3; d <= 3; d++) {
    const j = i + d;
    if (j >= 0 && j < ground.length) ground[j] = Math.min(MAX, ground[j] + amount * (1 - Math.abs(d) / 4));
  }
}

function frame(now) {
  // если система рисует окно реже (фоновое окно), снег догоняет пропущенное время, а не замирает
  const dt = Math.min((now - last) / 1000, 0.5);
  last = now;
  power = on ? Math.min(1, power + dt / FADE_IN) : Math.max(0, power - dt / FADE_OUT);
  wind = Math.sin(now / 5000) * 14 + Math.sin(now / 1700) * 5;
  ctx.clearRect(0, 0, W, H);

  // сколько снежинок хотим сейчас; при выключении новые не появляются, а упавшие тают вместе с силой
  const want = on ? Math.round(((W * H) / 8500) * power) : 0;
  if (flakes.length < want) for (let n = 0; n < Math.max(2, Math.round(dt * 120)) && flakes.length < want; n++) flakes.push(flake());

  // сугроб: тянется вверх при снегопаде, ровняется и тает после
  ground.forEach((h, i) => {
    ground[i] = on ? Math.min(MAX, h + dt * 0.45 * power) : Math.max(0, h - dt * (MAX / FADE_OUT));
  });
  for (let pass = 0; pass < 1; pass++) {
    const copy = ground.slice();
    for (let i = 1; i < ground.length - 1; i++) ground[i] = (copy[i - 1] + copy[i] * 2 + copy[i + 1]) / 4;
  }

  const alive = [];
  for (const f of flakes) {
    f.y += f.v * dt;
    f.x += (Math.sin(now / 1300 + f.p) * 7 + wind * (0.3 + f.z)) * dt;
    f.rot += f.spin * dt;
    const top = H - (ground[Math.round(f.x / STEP)] || 0);
    if (f.y >= top) {
      land(f.x, 0.5 + f.z);
      if (on) Object.assign(f, flake(), { y: -10 });
      else continue; // при выключении упавшие просто растворяются
    }
    // выключили — тающая прозрачность вместо мгновенного исчезновения
    ctx.globalAlpha = (0.35 + f.z * 0.6) * (on ? 1 : Math.max(power, 0.001));
    if (f.star) {
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);
      ctx.drawImage(STAR, -f.size / 2, -f.size / 2, f.size, f.size);
      ctx.restore();
    } else ctx.drawImage(SOFT, f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
    alive.push(f);
  }
  flakes = alive;
  ctx.globalAlpha = 1;

  // сугроб: мягкий, с голубоватой тенью снизу
  let any = false;
  const g = ctx.createLinearGradient(0, H - MAX, 0, H);
  g.addColorStop(0, 'rgba(255,255,255,0.97)');
  g.addColorStop(1, 'rgba(205,222,250,0.97)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, H);
  ground.forEach((h, i) => {
    any ||= h > 0.05;
    ctx.lineTo(i * STEP, H - h);
  });
  ctx.lineTo(W, H);
  ctx.fill();

  if (on || flakes.length || any) requestAnimationFrame(frame);
  else {
    running = false;
    win.hide();
  }
}

listen('snow', ({ payload }) => {
  on = payload;
  if (on && !running) {
    running = true;
    resize();
    power = 0; // стартует с тишины, снег набирает силу сам
    flakes = [];
    last = performance.now();
    requestAnimationFrame(frame);
  }
});
// пухосос проехал: x и ширина щётки в долях экрана
listen('sweep', ({ payload: [x, w] }) => {
  ground.forEach((_, i) => Math.abs(i * STEP - x * W) < (w * W) / 2 && (ground[i] = 0));
});
