#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Manager,
};

#[cfg(any(windows, target_os = "macos"))]
mod audio;

// Занят ли пользователь: полноэкранное видео или игра, показ экрана. Тогда пухосос прячется.
#[tauri::command]
fn is_busy() -> bool {
    #[cfg(windows)]
    unsafe {
        if let Ok(state) = windows::Win32::UI::Shell::SHQueryUserNotificationState() {
            // 2 — полный экран, 3 — полноэкранная игра, 4 — презентация
            return matches!(state.0, 2 | 3 | 4);
        }
    }
    false
}

// музыка включается отдельно: звук компьютера начинаем слушать только после этого (на Маке система спросит разрешение)
#[tauri::command]
fn listen_audio(app: tauri::AppHandle) {
    #[cfg(any(windows, target_os = "macos"))]
    audio::start(app);
    #[cfg(not(any(windows, target_os = "macos")))]
    let _ = app;
}

#[tauri::command]
fn quit(app: tauri::AppHandle) {
    app.exit(0);
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .invoke_handler(tauri::generate_handler![is_busy, listen_audio, quit])
        .setup(|app| {
            let toggle = MenuItem::with_id(app, "toggle", "Спрятать или показать", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Выйти", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle, &quit])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => app.exit(0),
                    "toggle" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = if w.is_visible().unwrap_or(true) { w.hide() } else { w.show() };
                        }
                    }
                    _ => {}
                })
                .build(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("не удалось запустить пухососа");
}
