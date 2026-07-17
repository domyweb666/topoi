// Tauri 主入口。註冊 single-instance / shell / fs / dialog / http plugin + 自訂 commands:
// - single-instance:防止開兩個視窗互相覆寫 index.json(audit M10)
// - shell:openExternal 開外部連結、匯出後開檔案總管
// - fs:fsAdapter 寫卡片到 $APPDATA/cardbox(scope 收窄成 **/cardbox)
// - dialog:JS 端只剩「選資料夾」(dataLocation);存/開檔對話框已移進 dialogs.rs
// - http:問 AI 的 OpenAI 相容供應商(webview fetch 被 CORS 擋,走 Rust reqwest)
// - ask_cli 模組:問 AI 的 CLI 橋接(claude / codex 訂閱後端,串流 + 取消)
// - dialogs 模組:備份/匯出的存開檔對話框 + 讀寫,路徑不經 webview(audit H11/M13)
//
// 2026-07-16:ask_claude 系列抽到 ask_cli.rs 並泛化支援 codex;
// 一次性的 sync ask_claude 沒有任何呼叫端,一併移除。

mod ask_cli;
mod cli_resolve;
mod dialogs;

// Medium tier 用的 OS-level screenshot。
// 為什麼不用 html-to-image / modern-screenshot:它們用 SVG foreignObject 重渲染,
// 跟瀏覽器原生有 layout / font / wrap 差異。OS 端拍是「實際 pixel」沒有差異。
//
// 流程:JS 給 webview 內 element 的 CSS 座標 → Rust 加 webview 在螢幕上的 offset
// → 用 xcap 抓 monitor 圖 → crop → PNG bytes 回傳給 JS
#[tauri::command]
fn capture_card_region(
    window: tauri::Window,
    css_x: f64,
    css_y: f64,
    css_w: f64,
    css_h: f64,
) -> Result<Vec<u8>, String> {
    use std::io::Cursor;
    use xcap::Monitor;

    let scale = window.scale_factor().map_err(|e| format!("scale_factor: {e}"))?;
    let inner_pos = window
        .inner_position()
        .map_err(|e| format!("inner_position: {e}"))?;

    // element 在螢幕上的 physical px 座標
    let phys_x = inner_pos.x as f64 + css_x * scale;
    let phys_y = inner_pos.y as f64 + css_y * scale;
    let phys_w = (css_w * scale).round() as u32;
    let phys_h = (css_h * scale).round() as u32;
    if phys_w == 0 || phys_h == 0 {
        return Err("zero size region".into());
    }

    // 找 element 所在的 monitor:遍歷所有 monitor 找包含該 point 的;失敗回退到第一個
    let monitors = Monitor::all().map_err(|e| format!("monitors: {e}"))?;
    if monitors.is_empty() {
        return Err("no monitor".into());
    }
    let target = monitors
        .iter()
        .find(|m| {
            let (Ok(mx), Ok(my), Ok(mw), Ok(mh)) = (m.x(), m.y(), m.width(), m.height())
            else {
                return false;
            };
            let (mx, my, mw, mh) = (mx as f64, my as f64, mw as f64, mh as f64);
            phys_x >= mx && phys_x < mx + mw && phys_y >= my && phys_y < my + mh
        })
        .unwrap_or(&monitors[0]);

    // mac 的螢幕擷取受 TCC 管制:未授權時這裡會失敗(或拍到黑圖),把出路寫進錯誤訊息
    let mac_hint = if cfg!(target_os = "macos") {
        "(macOS 需在 系統設定 → 隱私權與安全性 → 螢幕錄製 允許 Topoi,授權後要重啟 app)"
    } else {
        ""
    };
    let img = target
        .capture_image()
        .map_err(|e| format!("capture: {e}{mac_hint}"))?;
    let mx = target.x().map_err(|e| format!("monitor x: {e}"))?;
    let my = target.y().map_err(|e| format!("monitor y: {e}"))?;
    let local_x = ((phys_x - mx as f64).max(0.0)).round() as u32;
    let local_y = ((phys_y - my as f64).max(0.0)).round() as u32;

    let cropped =
        image::imageops::crop_imm(&img, local_x, local_y, phys_w, phys_h).to_image();

    let mut buf = Vec::new();
    cropped
        .write_to(&mut Cursor::new(&mut buf), image::ImageFormat::Png)
        .map_err(|e| format!("png encode: {e}"))?;
    Ok(buf)
}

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
            capture_card_region,
            dialogs::save_file_dialog,
            dialogs::open_file_dialog_read,
            dialogs::pick_folder_write_texts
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
