mod webdav;

#[tauri::command]
fn set_window_theme(window: tauri::WebviewWindow, theme: String) -> Result<(), String> {
    let theme = match theme.as_str() {
        "light" => Some(tauri::Theme::Light), "dark" => Some(tauri::Theme::Dark), "system" => None,
        _ => return Err("不支持的主题".into()),
    };
    window.set_theme(theme).map_err(|_| "窗口主题暂时无法切换".into())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![webdav::webdav_request, webdav::webdav_password, set_window_theme])
        .run(tauri::generate_context!())
        .expect("Unable to start MoreBit");
}
