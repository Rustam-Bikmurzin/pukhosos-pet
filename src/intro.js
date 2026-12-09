// Обучение при первом запуске: четыре коротких шага. Музыка выключена — её включают на последнем шаге или потом в меню.
import { getCurrentWindow } from '@tauri-apps/api/window';
import { emit, listen } from '@tauri-apps/api/event';

const win = getCurrentWindow();
const $ = (s) => document.querySelector(s);
const WEIGHTS = [200, 300, 400, 500, 600, 700, 800, 900];
// «волна» начертаний, как на сайте: эпицентр самый жирный, соседи тоньше. \n — новая строка со своим эпицентром
const wave = (text) =>
  text
    .split('\n')
    .map((line) => {
      const chars = Array.from(line);
      const epi = Math.floor((chars.length - 1) / 2);
      return `<span class="l">${chars.map((ch, i) => `<span style="font-weight:${WEIGHTS[Math.max(0, 7 - Math.abs(i - epi) * 2)]}">${ch}</span>`).join('')}</span>`;
    })
    .join('');

// картинки-подсказки: мышь, у которой подсвечена нужная кнопка
const mouse = (left, right, extra = '') => `<svg viewBox="0 0 58 74">
  <path d="M29 4C15 4 6 13 6 28v20c0 13 9 22 23 22s23-9 23-22V28C52 13 43 4 29 4z" fill="#fff"/>
  <path d="M6 30h46M29 4v26"/>
  ${left ? '<path d="M27.5 5.5C16 6 8 14 7.5 28.5h20z" fill="#d6ff69" stroke="none"/>' : ''}
  ${right ? '<path d="M30.5 5.5C42 6 50 14 50.5 28.5h-20z" fill="#d6ff69" stroke="none"/>' : ''}
  <path d="M29 4C15 4 6 13 6 28v20c0 13 9 22 23 22s23-9 23-22V28C52 13 43 4 29 4zM6 30h46M29 4v26"/>${extra}</svg>`;
const heart = '<svg viewBox="0 0 58 74"><path d="M29 60S8 47 8 30a11 11 0 0 1 21-5 11 11 0 0 1 21 5c0 17-21 30-21 30z" fill="#fe592f"/></svg>';
const note = '<svg viewBox="0 0 58 74"><path d="M22 54V16l28-6v36" /><circle cx="15" cy="54" r="8" fill="#d6ff69"/><circle cx="43" cy="46" r="8" fill="#d6ff69"/></svg>';

let opts = { dance: false, mac: false };
let at = 0;
const steps = () => [
  { title: 'Привет!', pet: [0, 0], hint: heart, text: 'Я Пухосос. Живу на рабочем столе: катаюсь, чищу снег и напоминаю о перерывах.' },
  { title: 'Гладь\nи таскай', pet: [-6, -8], hint: mouse(false, false), text: 'Поводи мышкой по мне — порадуюсь. Зажми и перетащи куда угодно, хоть на другой экран.', small: 'Клик по шапке — сброшу её.' },
  { title: 'Меню', pet: [0, 6], hint: mouse(false, true), text: 'Нажми на меня правой кнопкой: снег, таймер, забота, размер и настройки.' },
  {
    title: 'Музыка',
    pet: [4, -4],
    hint: note,
    text: opts.dance ? 'Музыка включена: танцую под то, что играет на компьютере.' : 'Умею танцевать под то, что играет на компьютере. Пока это выключено.',
    small: opts.dance ? 'Выключить можно в меню: Пухосос → Музыка.' : opts.mac ? 'Мак спросит разрешение на звук — это только для танцев, ничего не записывается.' : 'Звук никуда не записывается. Включить можно и потом, в меню.',
    last: true,
  },
];

const button = (cls, text, onclick) => Object.assign(document.createElement('button'), { className: `btn ${cls}`, textContent: text, onclick });
function show(i) {
  const all = steps();
  at = Math.max(0, Math.min(all.length - 1, i));
  const s = all[at];
  $('.title').innerHTML = wave(s.title);
  $('.pet').style.translate = `0 ${s.pet[1]}px`;
  $('.pet').style.rotate = `${s.pet[0]}deg`;
  const body = $('.body');
  body.innerHTML = `<div class="hint">${s.hint}</div><div><p>${s.text}</p>${s.small ? `<p class="small">${s.small}</p>` : ''}</div>`;
  body.classList.remove('step');
  void body.offsetWidth; // перезапуск анимации появления
  body.classList.add('step');
  $('.dots').innerHTML = all.map((_, k) => `<i class="${k === at ? 'on' : ''}"></i>`).join('');
  const btns = $('.btns');
  btns.replaceChildren();
  if (s.last && !opts.dance) {
    btns.append(button('btn--pale', 'Потом', done), button('btn--lime', 'Включить музыку', () => (emit('cmd', { id: 'dance', min: 1 }), done())));
  } else if (s.last) {
    btns.append(button('btn--lime', 'Готово', done));
  } else {
    if (at) btns.append(button('btn--pale', 'Назад', () => show(at - 1)));
    btns.append(button('btn--lime', 'Далее', () => show(at + 1)));
  }
}
function done() {
  win.hide();
}

$('.close').onclick = done;
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') done();
  if (e.key === 'ArrowRight') show(at + 1);
  if (e.key === 'ArrowLeft') show(at - 1);
});
listen('intro', ({ payload }) => {
  opts = payload;
  show(0);
});
show(0);
