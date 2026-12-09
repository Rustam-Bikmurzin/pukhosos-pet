# Пухосос — помощник на рабочем столе

Tauri 2 + three.js. Анимацию, глаза и шапку берёт с сайта (`src/pukh-life.js`, `src/pukh-model.js` — копии из `newyear-box/src`).

## Сборка у себя (Windows)
```powershell
$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$env:USERPROFILE\.tauri\pukhosos.key" -Raw
npx tauri build
```
Установщик: `src-tauri/target/release/bundle/nsis/`.

## Сборка для Windows и Mac
Загрузить папку в репозиторий GitHub, в Settings → Secrets добавить `TAURI_SIGNING_PRIVATE_KEY`
(содержимое файла `%USERPROFILE%\.tauri\pukhosos.key`), потом Actions → Release → Run workflow.

## Автообновление
В `src-tauri/tauri.conf.json` в `plugins.updater.endpoints` заменить `OWNER` на имя на GitHub.
Приватный ключ `~/.tauri/pukhosos.key` не терять и никому не отдавать: без него обновления не подписать.

## Подпись приложения
- Windows: сертификат подписи кода (или Azure Trusted Signing), без него SmartScreen предупреждает.
- Mac: Apple Developer ($99 в год), секреты `APPLE_*` в workflow. Без них Mac блокирует запуск.

## Первый запуск и картинки
- Обучение (`intro.html`, `src/intro.js`) открывается само при первом запуске и после смены `VERSION` в `src/main.js`; потом — «Техническое» → «Обучение». Музыка выключена, пока её не включат: до этого звук компьютера не слушается.
- Картинки установщиков: `src-tauri/installer/`. Исходник — `tools/installer-art/art.html`, Пухосос сбоку — `tools/installer-art/pet-side.html` (снимок headless Chrome, BMP для Windows — 24 бита).
- Проверка на маке GitHub: Actions → Mac check → Run workflow (скриншоты в Artifacts).
