// Tauri 主入口。註冊 single-instance / shell / fs / dialog / http plugin + 自訂 commands:
// - single-instance:防止開兩個視窗互相覆寫 index.json(audit M10)
// - shell:openExternal 開外部連結、匯出後開檔案總管
// - fs:fsAdapter 寫卡片到 $APPDATA/cardbox(scope 收窄成 **/cardbox)
// - dialog:JS 端只剩「選資料夾」(dataLocation);存/開檔對話框已移進 dialogs.rs
// - http:問 AI 的 OpenAI 相容供應商(webview fetch 被 CORS 擋,走 Rust reqwest)
// - ask_cli 模組:問 AI 的 CLI 橋接(claude / codex 訂閱後端,串流 + 取消)
// - dialogs 模組:備份/匯出的存開檔對話框 + 讀寫,路徑不經 webview(audit H11/M13)
// - accent 模組:讀 Windows 系統強調色給前端的互動色(2026-11-01)
// - cloud_folders 模組:找出已裝好的雲端資料夾與電腦名稱,給同步資料夾用(2026-12-30)
// - support 模組:支援對話的裝置代碼與系統版本(2026-12-28)
//
// 2026-07-16:ask_claude 系列抽到 ask_cli.rs 並泛化支援 codex;
// 一次性的 sync ask_claude 沒有任何呼叫端,一併移除。

mod accent;
mod ask_cli;
mod cli_resolve;
mod cloud_folders;
mod dialogs;
mod support;

// 2026-07-11(audit H11):原本這裡有 read_external_file / write_external_file 兩個
// 「任意路徑」小門(給備份 zip / 匯出用)。問題是路徑由 webview 自由帶入,等於把收窄的
// fs scope 重新打開整顆硬碟。已改成 dialogs.rs 的「對話框在 Rust 開」方案,路徑不再經過
// webview。

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    // 第二個實例啟動時把焦點交還第一個。fsAdapter 是「in-memory indexCache + 整檔覆寫
    // index.json」的設計,兩個實例並開會互相覆寫對方 session 的所有位置/連結(audit M10)。
    // 必須是第一個註冊的 plugin(官方文件要求,確保搶在其他初始化之前攔下第二實例)。
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        use tauri::Manager;
        if let Some(win) = app.get_webview_window("main") {
            let _ = win.unminimize();
            let _ = win.set_focus();
        }
    }));

    builder
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![
            ask_cli::ask_cli_stream,
            ask_cli::cancel_ask_cli,
            dialogs::save_file_dialog,
            dialogs::open_file_dialog_read,
            dialogs::pick_folder_write_texts,
            accent::system_accent,
            cloud_folders::cloud_folders,
            support::support_token_load,
            support::support_token_save,
            support::support_device
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // mac 的 Cmd+Q / Dock 退出走 app 終止路徑,不觸發 close-requested,
            // closeGuard 的關窗 flush 會被整段跳過(未存的編輯直接丟)。攔下來改走
            // 關窗流程:close() 觸發 closeGuard flush → destroy → 所有視窗關閉後
            // ExitRequested 會以 code=None 再來一次,放行。找不到視窗時直接放行,
            // 免得 app 卡成殺不掉的殭屍。
            if let tauri::RunEvent::ExitRequested { code: Some(_), api, .. } = &event {
                use tauri::Manager;
                if let Some(win) = app.get_webview_window("main") {
                    api.prevent_exit();
                    let _ = win.close();
                }
            }
        });
}
