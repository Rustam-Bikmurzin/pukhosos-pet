// Круговое меню: кнопки расходятся дугой над пухососом. Если сбоку нет места — дуга сужается и уходит во второй ряд.
import { getCurrentWindow } from '@tauri-apps/api/window';
import { emit, listen } from '@tauri-apps/api/event';

const win = getCurrentWindow();
const nav = document.querySelector('nav');
const ICON = {
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.6 1.6M9.5 2.5h5"/>',
  care: '<path d="M12 20s-7-4.6-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.4-7 10-7 10z"/>',
  days: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  quiet: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  power: '<path d="M12 3v9M6.3 6.8a8 8 0 1 0 11.4 0"/>',
  exit: '<path d="M6 6l12 12M18 6L6 18"/>',
  pet: '<rect x="5" y="7" width="14" height="11" rx="3"/><circle cx="9.5" cy="12" r="1.2"/><circle cx="14.5" cy="12" r="1.2"/><path d="M12 7V4"/>',
  tech: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.3-2.5 3.8M12 17.3v.2"/>',
};
const svg = (name) => `<svg viewBox="0 0 24 24">${ICON[name]}</svg>`;
let state = { w: 440, h: 340, r: [165, 240], cx: 220, cy: 300 };

function draw(items) {
  const { cx, cy, w: W, h: H } = state; // размер окна берём из пухососа: окно могло ещё не успеть поменяться
  const blockedLeft = cx < 200;
  const blockedRight = W - cx < 200;
  const from = blockedLeft ? 95 : 180;
  const to = blockedRight ? 85 : 0;
  const span = (Math.abs(from - to) * Math.PI) / 180;
  // сколько кнопок помещается на дуге радиусом r: шаг не меньше 70 px
  const rings = state.r.map((r) => ({ r, cap: Math.floor((span * r) / 70) + 1 }));
  nav.innerHTML = '';
  nav.className = state.again ? 'still' : '';
  state.again = false;
  let k = 0;
  for (const ring of rings) {
    const part = items.slice(k, k + ring.cap);
    k += part.length;
    part.forEach(([icon, label, cls, act], i) => {
      const a = ((from + ((to - from) * (part.length === 1 ? 0.5 : i / (part.length - 1))) ) * Math.PI) / 180;
      const b = Object.assign(document.createElement('button'), { innerHTML: `${icon.startsWith('<') ? icon : svg(icon)}${label}`, className: `${cls} ${label.length > 9 ? 'long' : ''}`, // длинная подпись — мельче, чтобы не вылезала из кружка
       onclick: act });
      const x = Math.min(W - 40, Math.max(40, cx + Math.cos(a) * ring.r));
      const y = Math.min(H - 40, Math.max(40, cy - Math.sin(a) * ring.r));
      b.style.cssText = `left:${x}px;top:${y}px;--cx:${cx}px;--cy:${cy}px;animation-delay:${(k + i) * 0.025}s`;
      nav.appendChild(b);
    });
  }
  if (state.hint) {
    const h = Object.assign(document.createElement('div'), { className: 'hint plate lime', textContent: 'Правая кнопка мыши — меню. Меня можно гладить!' });
    nav.appendChild(h);
  }
}
const send = (id, min = 0) => () => {
  emit('cmd', { id, min });
  win.hide();
};
// размер: меню не закрывается, чтобы можно было нажать несколько раз подряд
const resize = (step) => () => emit('cmd', { id: 'size', min: step });
const on = (v) => (v ? 'on' : '');
function main() {
  draw([
    ['pet', 'Пухосос', '', pet],
    ['timer', state.focus ? `${state.focus} мин` : 'Таймер', on(state.focus), focus],
    ['tech', 'Техническое', '', tech],
  ]);
}
const back = ['back', 'Назад', '', main];
function pet() {
  draw([
    ['snow', 'Снег', on(state.snow), send('snow')],
    ['music', 'Музыка', on(state.dance), send('dance')],
    ['care', 'Забота', on(state.remind), send('remind')],
    ['days', 'До НГ', '', send('days')],
    back,
  ]);
}
function tech() {
  draw([
    ['quiet', 'Тихо', on(state.quiet), send('quiet')],
    ['power', 'Автозапуск', on(state.autostart), send('autostart')],
    ['<b>−</b>', 'Меньше', state.size <= state.sizes?.[0] ? 'off' : '', resize(-1)],
    ['<b>+</b>', 'Больше', state.size >= state.sizes?.[1] ? 'off' : '', resize(1)],
    ['help', 'Обучение', '', send('intro')],
    ['exit', 'Выйти', '', send('quit')],
    back,
  ]);
}
function focus() {
  draw(
    state.focus
      ? [['<b>+5</b>', 'минут', '', send('plus', 5)], ['<b>■</b>', 'Стоп', 'stop', send('stop')], back]
      : [...[15, 25, 45].map((m) => [`<b>${m}</b>`, 'минут', '', send('focus', m)]), back],
  );
}

listen('state', ({ payload }) => {
  state = payload;
  ({ tech, pet, focus }[state.page] || main)();
});
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('pointerdown', (e) => !e.target.closest('button') && win.hide());
addEventListener('keydown', (e) => e.key === 'Escape' && win.hide());
win.onFocusChanged(({ payload: focused }) => !focused && win.hide());
