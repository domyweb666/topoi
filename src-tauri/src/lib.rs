// Tauri 主入口。註冊 shell / fs / dialog 三個 plugin:
// - shell:給 D2/D3 跑 `claude -p`
// - fs:fsAdapter 寫卡片到 $APPDATA/cardbox
// - dialog:之後可能用「選擇匯出資料夾」之類

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
