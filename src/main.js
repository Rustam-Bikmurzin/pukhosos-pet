// Пухосос на рабочем столе. Глаза, эмоции и реакции — те же, что на сайте (pukh-life.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getCurrentWindow, cursorPosition, currentMonitor, PhysicalPosition, PhysicalSize, Window } from '@tauri-apps/api/window';
import { emit, listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
import { enable, disable, isEnabled } from '@tauri-apps/plugin-autostart';
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { isPermissionGranted, requestPermission, sendNotification } from '@tauri-apps/plugin-notification';
import { buildFromModel } from './pukh-model.js';
import { createLife } from './pukh-life.js';

const win = getCurrentWindow();
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const envMap = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture;
scene.environment = envMap;

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const [gltf, outfits] = await Promise.all([loader.loadAsync('/pukhosos.glb'), loader.loadAsync('/pukh-outfits.glb')]);
const m = buildFromModel(gltf.scene, envMap);
const pet = m.root;
scene.add(pet);
pet.updateMatrixWorld(true);

// шапка и место под глазами — как на сайте
const bodyBox = new THREE.Box3().setFromObject(m.body);
const hatSeat = new THREE.Vector3(0, bodyBox.max.y - m.bodyY - 0.012, (bodyBox.min.z + bodyBox.max.z) / 2 - 0.04);
const eyeSpots = m.lens.boxes.map((b) => {
  const p = m.body.worldToLocal(m.lens.mesh.localToWorld(new THREE.Vector3(b.c.x, b.c.y, m.lens.front - 0.004)));
  return { x: p.x, y: p.y, z: p.z, r: b.r };
});
const hat = new THREE.Group();
hat.position.copy(hatSeat);
const head = outfits.scene.getObjectByName('newyear-head');
head.position.set(0, 0.021, 0);
head.traverse((o) => o.userData.od_name && (o.name = o.userData.od_name));
hat.add(head);
m.body.add(hat);

// ортографический вид, без перспективы; сверху запас на прыжки и сердечки
const whole = new THREE.Box3().setFromObject(pet);
const size = whole.getSize(new THREE.Vector3());
const view = Math.max(size.x, size.y, size.z) * 1.4;
const camera = new THREE.OrthographicCamera(-view / 2, view / 2, view + whole.min.y, whole.min.y, 0.1, 50); // низ колёс = низ окна
camera.position.set(0, 0, 10);

const st = { pos: new THREE.Vector3(), yaw: 0, speed: 0, driving: false, time: 0, pitch: 0 };
const life = createLife({ m, st, scale: 1, parent: scene, hat, hatSeat, bodyBottom: bodyBox.min.y - m.bodyY, eyeSpots });

const screen = await currentMonitor();
const area = screen.workArea ?? { position: screen.position, size: screen.size };
const start = await win.outerSize();
// у окна без рамки бывает невидимый край снизу — вычитаем его, чтобы стоять прямо на панели задач
const [outer, inner, innerSize] = await Promise.all([win.outerPosition(), win.innerPosition(), win.innerSize()]);
const rim = Math.max(0, outer.y + start.height - (inner.y + innerSize.height));
const floor = area.position.y + area.size.height - start.height + rim;
const minX = area.position.x;
const maxX = area.position.x + area.size.width - start.width;
const s = { x: maxX - 100, y: floor, vy: 0, dir: -1, driving: false, until: 2, grab: null, ignore: false, lastMove: 0, cursor: { x: 0, y: 0 } };

const ray = new THREE.Raycaster();
let cursor = { x: 0, y: 0 };
let busy = false;
// курсор опрашивается всегда: когда клики идут сквозь окно, событий мыши нет
async function poll() {
  if (busy) return;
  busy = true;
  cursor = await cursorPosition();
  const local = new THREE.Vector2(((cursor.x - s.x) / start.width) * 2 - 1, -((cursor.y - s.y) / start.height) * 2 + 1);
  ray.setFromCamera(local, camera);
  const ignore = !s.grab && ray.intersectObject(pet, true).length === 0;
  if (ignore !== s.ignore) await win.setIgnoreCursorEvents((s.ignore = ignore));
  if (Math.hypot(cursor.x - s.cursor.x, cursor.y - s.cursor.y) > 3) {
    s.cursor = cursor;
    s.lastMove = st.time;
    // взгляд за курсором
    life.setPointer(new THREE.Vector3(((cursor.x - s.x) / start.width - 0.5) * view, whole.min.y + (1 - (cursor.y - s.y) / start.height) * view, 0.8));
  }
  busy = false;
}

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  renderer.domElement.setPointerCapture(e.pointerId);
  s.grab = { x: cursor.x - s.x, y: cursor.y - s.y, sx: cursor.x, sy: cursor.y, moved: false };
  s.lastMove = st.time;
});
const drop = () => {
  // не тащили, а просто нажали: по шапке — сбил её, по корпусу — тык
  if (s.grab && !s.grab.moved) {
    if (ray.intersectObject(hat, true).length) life.knockHat(camera);
    else life.poke();
  }
  s.grab = null;
};
renderer.domElement.addEventListener('pointerup', drop);
renderer.domElement.addEventListener('lostpointercapture', drop);

// спицы на колёсах: гладкое колесо крутится незаметно
const spokeMat = new THREE.MeshBasicMaterial({ color: 0x8f97a8 });
pet.updateMatrixWorld(true);
for (const w of m.wheels) {
  const wb = new THREE.Box3().setFromObject(w);
  const r = (wb.max.y - wb.min.y) / 2;
  const side = Math.sign(w.position.x);
  const face = (side > 0 ? wb.max.x - w.position.x : w.position.x - wb.min.x) + 0.004;
  for (const a of [0, Math.PI / 2]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.004, r * 1.1, r * 0.16), spokeMat);
    spoke.position.x = side * face;
    spoke.rotation.x = a;
    w.add(spoke);
  }
}

// ---------- настройки, меню, снег, таймер, напоминания ----------
const menu = await Window.getByLabel('menu');
const snowWin = await Window.getByLabel('snow');
const SAVE = 'pukhosos-settings';
const saved = JSON.parse(localStorage.getItem(SAVE) || '{}');
const app = {
  snow: false,
  focusEnd: 0,
  focusLen: 0,
  remind: saved.remind ?? false,
  dance: saved.dance ?? true,
  quiet: saved.quiet ?? false,
  autostart: await isEnabled().catch(() => false),
  nextRemind: Date.now() + 45 * 60000,
  remindCount: 0,
  text: '',
  textUntil: 0,
  hidden: false,
};
const save = () => localStorage.setItem(SAVE, JSON.stringify({ remind: app.remind, dance: app.dance, quiet: app.quiet, hint: true }));

// без пузырей: короткие слова показывает бортовой экран, важное — уведомление Windows
function say(text, sec = 4) {
  app.text = text;
  app.textUntil = Date.now() + sec * 1000;
}
async function notify(body) {
  try {
    if (!(await isPermissionGranted())) await requestPermission();
    sendNotification({ title: 'Пухосос', body });
  } catch {
    /* уведомления выключены в системе */
  }
}

// раз в секунду: таймер и напоминания
setInterval(() => {
  const now = Date.now();
  if (app.focusEnd && now >= app.focusEnd) {
    app.focusEnd = 0;
    life.react('cheer');
    say('Перерыв!', 20);
    if (!app.quiet) notify('Время вышло. Разомнись!');
  }
  if (app.remind && !app.quiet && now >= app.nextRemind) {
    app.nextRemind = now + 45 * 60000;
    life.react('hop');
    notify(app.remindCount++ % 2 ? 'Пора размяться' : 'Попей водички');
  }
}, 1000);

// обновления: через полминуты после запуска и дальше раз в 6 часов; нашёл новую версию — ставит и перезапускается
async function updates() {
  try {
    const update = await check();
    if (!update) return;
    notify(`Обновляюсь до версии ${update.version}`);
    await update.downloadAndInstall();
    await relaunch();
  } catch {
    /* нет сети или адрес обновлений ещё не настроен */
  }
}
setTimeout(updates, 30000);
setInterval(updates, 6 * 3600000);

// тихий режим: полноэкранное видео, игра или показ экрана — пухосос прячется и возвращается сам
setInterval(async () => {
  const busy = await invoke('is_busy').catch(() => false);
  if (busy === app.hidden) return;
  app.hidden = busy;
  if (busy) {
    win.hide();
    snowWin.hide();
  } else {
    win.show();
    if (app.snow) snowWin.show().then(() => (win.setAlwaysOnTop(false), win.setAlwaysOnTop(true)));
  }
}, 2000);

async function openMenu(hint = false) {
  const k = screen.scaleFactor;
  const w = Math.round(440 * k);
  const h = Math.round(340 * k);
  const px = s.x + start.width / 2;
  const py = s.y + start.height * 0.7; // середина пухососа — центр круга
  const x = Math.round(THREE.MathUtils.clamp(px - w / 2, area.position.x, area.position.x + area.size.width - w));
  const y = Math.round(Math.max(area.position.y, py - 300 * k));
  await menu.setPosition(new PhysicalPosition(x, y));
  const left = app.focusEnd ? Math.max(0, Math.ceil((app.focusEnd - Date.now()) / 60000)) : 0;
  await emit('state', { cx: (px - x) / k, cy: (py - y) / k, hint, snow: app.snow, focus: left, remind: app.remind, dance: app.dance, quiet: app.quiet, autostart: app.autostart });
  await menu.show();
  await menu.setFocus();
}
renderer.domElement.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  openMenu();
});
// первый запуск: меню раскрывается само и подсказывает, что делать
if (!saved.hint) setTimeout(() => (openMenu(true), save()), 3500);

listen('cmd', async ({ payload: { id, min } }) => {
  if (id === 'snow') {
    app.snow = !app.snow;
    if (app.snow) {
      await snowWin.setPosition(new PhysicalPosition(area.position.x, area.position.y));
      await snowWin.setSize(new PhysicalSize(area.size.width, area.size.height));
      await snowWin.setIgnoreCursorEvents(true);
      await snowWin.show();
      // пухосос должен остаться поверх снега
      await win.setAlwaysOnTop(false);
      await win.setAlwaysOnTop(true);
    }
    await emit('snow', app.snow);
  } else if (id === 'dance') {
    app.dance = !app.dance;
  } else if (id === 'focus') {
    app.focusEnd = Date.now() + min * 60000;
    app.focusLen = min * 60000;
    say('Фокус!', 2);
  } else if (id === 'plus') {
    app.focusEnd += min * 60000;
    app.focusLen += min * 60000;
  } else if (id === 'stop') {
    app.focusEnd = 0;
  } else if (id === 'remind') {
    app.remind = !app.remind;
    app.nextRemind = Date.now() + 45 * 60000;
    say(app.remind ? 'Слежу' : 'Не слежу', 2);
  } else if (id === 'quiet') {
    app.quiet = !app.quiet;
    say(app.quiet ? 'Тихо' : 'Привет!', 2);
  } else if (id === 'autostart') {
    app.autostart = !app.autostart;
    await (app.autostart ? enable() : disable()).catch(() => (app.autostart = !app.autostart));
    say(app.autostart ? 'Автозапуск' : 'Без автозапуска', 3);
  } else if (id === 'days') {
    const now = new Date();
    const days = Math.ceil((new Date(now.getFullYear() + 1, 0, 1) - now) / 86400000);
    const word = { one: 'день', few: 'дня' }[new Intl.PluralRules('ru').select(days)] || 'дней';
    say(`${days} ${word}`, 6);
    life.react('cheer');
  } else if (id === 'quit') {
    invoke('quit');
  }
  save();
});

// эквалайзер на бортах вместо надписи, пока играет музыка
const eq = { target: Array(14).fill(0), bar: Array(14).fill(0), peak: Array(14).fill(0) };
const eqCanvas = Object.assign(document.createElement('canvas'), { width: 256, height: 96 });
const eqCtx = eqCanvas.getContext('2d');
const eqTex = new THREE.CanvasTexture(eqCanvas);
eqTex.colorSpace = THREE.SRGBColorSpace;
const eqGrad = eqCtx.createLinearGradient(0, 96, 0, 0);
[[0, '#1fe04a'], [0.45, '#d6ff30'], [0.7, '#ff9a1f'], [1, '#ff2a2a']].forEach(([a, c]) => eqGrad.addColorStop(a, c));
const labels = [];
const sides = [new THREE.Box3(), new THREE.Box3()];
pet.updateMatrixWorld(true);
const toBody = m.body.matrixWorld.clone().invert();
m.body.traverse((o) => {
  // надпись после сборки модели — единственный материал с картинкой без имени
  if (!o.isMesh || !o.material.map || o.material.name || o.renderOrder !== 4 || !o.material.isMeshBasicMaterial || o.geometry.type === 'PlaneGeometry') return;
  labels.push(o);
  const pos = o.geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(toBody);
    sides[v.x < 0 ? 0 : 1].expandByPoint(v);
  }
});
const screens = sides.flatMap((b, i) => {
  if (b.isEmpty()) return [];
  const dir = i ? 1 : -1;
  const w = (b.max.z - b.min.z) * 1.15;
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.375), new THREE.MeshBasicMaterial({ map: eqTex, toneMapped: false }));
  p.position.set((i ? b.max.x : b.min.x) + dir * 0.004, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
  p.rotation.y = (dir * Math.PI) / 2;
  p.visible = false;
  m.body.add(p);
  return [p];
});
function drawScreen(dt, mode) {
  eqCtx.fillStyle = '#05070c';
  eqCtx.fillRect(0, 0, 256, 96);
  if (mode === 'text' || mode === 'timer') {
    let text = app.text;
    if (mode === 'timer') {
      const left = Math.max(0, Math.ceil((app.focusEnd - Date.now()) / 1000));
      text = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
      eqCtx.fillStyle = '#1b2a1e'; // трек полоски времени
      eqCtx.fillRect(16, 82, 224, 5);
      eqCtx.fillStyle = '#d6ff69';
      eqCtx.fillRect(16, 82, 224 * Math.max(0, (app.focusEnd - Date.now()) / app.focusLen), 5);
    }
    eqCtx.fillStyle = mode === 'timer' ? '#d6ff69' : '#ffffff';
    eqCtx.textAlign = 'center';
    eqCtx.textBaseline = 'middle';
    let size = mode === 'timer' ? 58 : 44;
    eqCtx.font = `700 ${size}px Unbounded, Roboto, sans-serif`;
    while (eqCtx.measureText(text).width > 232 && size > 14) eqCtx.font = `700 ${--size}px Unbounded, Roboto, sans-serif`;
    eqCtx.fillText(text, 128, mode === 'timer' ? 40 : 48);
  } else {
    eq.bar.forEach((v, i) => {
      v = eq.bar[i] = Math.max(eq.target[i], v - dt * 2.2);
      eq.peak[i] = Math.max(v, eq.peak[i] - dt * 0.5);
      eqCtx.fillStyle = eqGrad;
      for (let y = 0; y < v * 88; y += 8) eqCtx.fillRect(6 + i * 17.5, 90 - y - 6, 14, 6);
      eqCtx.fillStyle = '#fff';
      eqCtx.fillRect(6 + i * 17.5, 88 - eq.peak[i] * 86, 14, 3);
    });
  }
  eqTex.needsUpdate = true;
}

// танцы: из Rust приходят громкость и басы того, что играет на компьютере
const music = { heard: -9, avg: 0, beat: -9, side: 1, count: 0, beats: [], until: -9 };
listen('audio', ({ payload: [level, bass, bands = []] }) => {
  bands.forEach((v, i) => (eq.target[i] = Math.min(1, Math.sqrt(v * (1 + i * 0.5)) * 1.9)));
  if (level > 0.01) music.heard = st.time;
  if (bass > music.avg * 1.3 && bass > 0.02 && st.time - music.beat > 0.3) {
    music.beat = st.time;
    music.beats.push(st.time);
    music.side *= -1;
    if (app.dance && ++music.count % 8 === 0) life.emit('note', 1);
  }
  music.avg += (bass - music.avg) * 0.08;
});
// музыка — это когда ровные удары идут несколько секунд подряд; уведомления, голос и клики не в счёт
function musicPlaying(time) {
  music.beats = music.beats.filter((b) => time - b < 5);
  const n = music.beats.length;
  if (n >= 6) {
    const gaps = music.beats.slice(1).map((b, i) => b - music.beats[i]);
    const avg = (music.beats[n - 1] - music.beats[0]) / (n - 1);
    const even = gaps.filter((g) => Math.abs(g - avg) < avg * 0.6 || Math.abs(g - avg * 2) < avg * 0.4).length / gaps.length;
    if (even > 0.6) music.until = time + 3;
  }
  return time < music.until;
}
const move = { lift: 0, sy: 1, roll: 0, yaw: 0 };

const clock = new THREE.Clock();
let sent = '';
let wheel = 0;
const mood = { last: null, moving: -9, petting: false, rubbed: 0 };
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  st.time += dt;
  const time = st.time;
  poll();

  // гладят: мышь водит по нему без нажатия
  const over = !s.ignore && !s.grab;
  const step = over && mood.last ? Math.hypot(cursor.x - mood.last.x, cursor.y - mood.last.y) : 0;
  mood.last = over ? { x: cursor.x, y: cursor.y } : null;
  if (step > 1) mood.moving = time;
  mood.rubbed = time - mood.moving < 0.6 ? mood.rubbed + Math.min(step, 40) : 0;
  const petting = over && mood.rubbed > 120;
  if (petting !== mood.petting) life.pet((mood.petting = petting));
  life.hover(over);

  if (s.grab && !s.grab.moved && Math.hypot(cursor.x - s.grab.sx, cursor.y - s.grab.sy) > 6) {
    s.grab.moved = true;
    life.react('surprise');
  }

  let yaw = 0;
  let dangle = 0;
  const calm = app.quiet || app.hidden;
  const dancing = app.dance && !calm && !app.focusEnd && !app.snow && !s.grab && musicPlaying(time);
  if (dancing) life.wake();
  st.driving = false;
  if (s.grab?.moved) {
    s.x = cursor.x - s.grab.x;
    s.y = cursor.y - s.grab.y;
    s.vy = 0;
    dangle = Math.sin(time * 9) * 0.12;
  } else if (s.y < floor) {
    s.vy += 3000 * dt;
    s.y = Math.min(floor, s.y + s.vy * dt);
    if (s.y === floor) life.react('catch'); // плюхнулся и спружинил
  } else {
    s.y = floor;
    s.vy = 0;
    // катается, пока рядом кто-то есть; не мешает гладить и не уезжает от своей шапки
    const free = !calm && !over && !s.grab && life.hatState() === 'on' && !app.focusEnd && (dancing || app.snow || (!life.isSleeping() && time - s.lastMove < 30));
    if (!calm && (app.snow || dancing)) s.driving = true; // чистит снег и катается под музыку без перерывов
    if (!calm && !app.snow && !dancing && time > s.until) {
      s.driving = !s.driving;
      s.until = time + (s.driving ? 2 + Math.random() * 3 : 4 + Math.random() * 6);
      if (s.driving && Math.random() < 0.5) s.dir *= -1;
    }
    if (free && s.driving) {
      st.driving = true;
      s.x += s.dir * 90 * dt;
      if (s.x <= minX || s.x >= maxX) s.dir *= -1;
      s.x = THREE.MathUtils.clamp(s.x, minX, maxX);
      yaw = s.dir * (dancing ? 1.3 : 1.05); // под музыку — боком, чтобы был виден эквалайзер
       // чуть повёрнут к зрителю, чтобы были видны глаза
      wheel += dt * 8;
    }
  }

  // в такт: присел на ударе, вытянулся и качнулся в другую сторону — всё плавно
  const since = time - music.beat;
  const hit = dancing && since < 0.45 ? Math.sin((since / 0.45) * Math.PI) : 0;
  const ease = 1 - Math.exp(-dt * 14);
  move.lift += (hit * 0.07 - move.lift) * ease;
  move.sy += (1 - hit * 0.09 - move.sy) * ease;
  move.roll += ((dancing ? music.side * 0.12 : 0) - move.roll) * (1 - Math.exp(-dt * 7));
  move.yaw += ((dancing ? music.side * 0.35 : 0) - move.yaw) * (1 - Math.exp(-dt * 5));
  const mode = Date.now() < app.textUntil ? 'text' : app.focusEnd ? 'timer' : app.dance ? 'eq' : null;
  if (mode && !st.driving && !over && !s.grab) yaw = s.dir * 0.8; // стоит вполоборота: видно и глаза, и экран
  st.yaw += (yaw - st.yaw) * (1 - Math.exp(-dt * 6));
  const o = life.update(dt, camera);
  pet.rotation.y = st.yaw + o.yaw + o.spin + move.yaw;
  const bob = st.driving ? Math.abs(Math.sin(wheel * 1.5)) * 0.012 : 0; // подпрыгивает на ходу
  m.body.position.y = m.bodyY + o.lift + o.bottomFix + bob + move.lift;
  m.body.position.x = o.jitter;
  m.body.scale.set(o.sxz, o.sy * move.sy, o.sxz);
  m.body.rotation.set(o.pitch, 0, o.roll + dangle + move.roll);
  m.brush.rotation.x = o.brush;
  m.wheels.forEach((w) => (w.rotation.x = wheel));
  labels.forEach((l) => (l.visible = !mode));
  screens.forEach((p) => (p.visible = Boolean(mode)));
  if (!dancing) eq.target.fill(0); // тишина — столбики опускаются
  if (mode) drawScreen(dt, mode);
  renderer.render(scene, camera);
  if (app.snow && st.driving) emit('sweep', [(s.x + start.width / 2 - area.position.x) / area.size.width, (start.width * 0.65) / area.size.width]);

  const key = `${Math.round(s.x)},${Math.round(s.y)}`;
  if (key !== sent) {
    sent = key;
    win.setPosition(new PhysicalPosition(Math.round(s.x), Math.round(s.y)));
  }
});
