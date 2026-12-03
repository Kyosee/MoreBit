mod webdav;
mod market;

#[tauri::command]
fn set_window_theme(window: tauri::WebviewWindow, theme: String) -> Result<(), String> {
    let theme = match theme.as_str() {
        "light" => Some(tauri::Theme::Light), "dark" => Some(tauri::Theme::Dark), "system" => None,
        _ => return Err("不支持的主题".into()),
    };
    #[cfg(desktop)]
    { window.set_theme(theme).map_err(|_| "窗口主题暂时无法切换".into()) }
    #[cfg(mobile)]
    { let _ = (window, theme); Ok(()) }
}

#[tauri::command]
fn focus_quick_entry(window: tauri::WebviewWindow) -> Result<(), String> {
    #[cfg(desktop)]
    {
        let _ = window.show();
        let _ = window.unminimize();
        window.set_focus().map_err(|_| "无法聚焦窗口".into())
    }
    #[cfg(mobile)]
    { let _ = window; Ok(()) }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri::plugin::Builder::<tauri::Wry>::new("morebit-platform")
            .js_init_script(format!("window.__MOREBIT_MOBILE__ = {};", cfg!(mobile)))
            .build())
        .invoke_handler(tauri::generate_handler![webdav::webdav_request, webdav::webdav_password, webdav::webdav_get_passphrase, market::market_request, set_window_theme, focus_quick_entry])
        .run(tauri::generate_context!())
        .expect("Unable to start MoreBit");
}
