// 檔案存/開對話框 + 讀寫,整段在 Rust 端完成(2026-07-11,audit H11/M13)。
//
// 為什麼取代 read_external_file / write_external_file:那兩個小門接受 webview 自由帶入
// 的任意路徑,等於把已收窄的 fs scope(**/cardbox)重新打開整顆硬碟 —— webview 一旦被
// 注入,可直接寫 Windows 啟動資料夾做開機持久化。改成「對話框在 Rust 開、路徑永不經過
// webview」,webview 只拿得到 bytes 與成功/取消,徹底關門(audit H11 建議方案 a)。
//
// 為什麼 bytes 走 base64 字串而非 number array:Array.from(bytes) 走 JSON IPC 會把每個
// byte 序列化成 JSON 數字(~4x 膨脹 + 主執行緒 stringify 卡頓);base64 只有 1.33x,
// 編解碼都是原生速度(audit M13 驗證員建議的簡潔版;raw IPC body 版因檔名含中文無法
// 走 ASCII header,暫不做,量測不夠快再升級)。
//
// 為什麼用 sync fn:blocking_* 對話框是阻塞呼叫,Tauri 對 sync command 自動丟 worker
// thread,不佔 async executor(同 lib.rs ask_claude 的理由)。

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder};

#[derive(serde::Deserialize)]
pub struct DialogFilter {
    pub name: String,
    pub extensions: Vec<String>,
}

#[derive(serde::Deserialize)]
pub struct NamedText {
    pub name: String,
    pub content: String,
}

fn file_dialog(app: &tauri::AppHandle, filters: &[DialogFilter]) -> FileDialogBuilder<tauri::Wry> {
    let mut b = app.dialog().file();
    for f in filters {
        let exts: Vec<&str> = f.extensions.iter().map(String::as_str).collect();
        b = b.add_filter(&f.name, &exts);
    }
    b
}

// 存單一檔:存檔對話框 → 使用者選位置 → 直接寫入。回傳 false = 使用者取消。
#[tauri::command]
pub fn save_file_dialog(
    app: tauri::AppHandle,
    default_name: String,
    filters: Vec<DialogFilter>,
    contents_b64: String,
) -> Result<bool, String> {
    let bytes = B64
        .decode(contents_b64.as_bytes())
        .map_err(|e| format!("base64 decode failed: {e}"))?;
    let picked = file_dialog(&app, &filters)
        .set_file_name(&default_name)
        .blocking_save_file();
    let Some(fp) = picked else { return Ok(false) };
    let path = fp.into_path().map_err(|e| format!("path: {e}"))?;
    std::fs::write(&path, &bytes).map_err(|e| format!("write {} failed: {e}", path.display()))?;
    Ok(true)
}

// 開單一檔:開檔對話框 → 讀 bytes 回傳 base64。回傳 None = 使用者取消。
#[tauri::command]
pub fn open_file_dialog_read(
    app: tauri::AppHandle,
    title: String,
    filters: Vec<DialogFilter>,
) -> Result<Option<String>, String> {
    let picked = file_dialog(&app, &filters)
        .set_title(&title)
        .blocking_pick_file();
    let Some(fp) = picked else { return Ok(None) };
    let path = fp.into_path().map_err(|e| format!("path: {e}"))?;
    let bytes = std::fs::read(&path).map_err(|e| format!("read {} failed: {e}", path.display()))?;
    Ok(Some(B64.encode(&bytes)))
}

// 檔名只准「單純檔名」:擋 ../、絕對路徑、磁碟代號等花招,
// 寫入範圍鎖死在使用者剛選的那個資料夾內。
// Windows 保留裝置名(con.md 這種)一律擋:std::fs::write 會失敗並讓整批匯出
// 中止,前端 sanitizeFilename 已改名,這裡是第二道防禦(2026-07-17)
fn is_plain_file_name(name: &str) -> bool {
    if name.is_empty() || name == "." || name == ".." || name.contains(['/', '\\', ':']) {
        return false;
    }
    let stem = name.split('.').next().unwrap_or(name).to_ascii_lowercase();
    !matches!(
        stem.as_str(),
        "con" | "prn" | "aux" | "nul"
            | "com1" | "com2" | "com3" | "com4" | "com5" | "com6" | "com7" | "com8" | "com9"
            | "lpt1" | "lpt2" | "lpt3" | "lpt4" | "lpt5" | "lpt6" | "lpt7" | "lpt8" | "lpt9"
    )
}

// 選資料夾 → 把一批文字檔寫進去(「分別匯出」:每卡一檔)。回傳 None = 使用者取消。
// 回傳的資料夾路徑只拿去給 plugin-shell 開檔案總管,webview 拿它也寫不了檔。
#[tauri::command]
pub fn pick_folder_write_texts(
    app: tauri::AppHandle,
    title: String,
    files: Vec<NamedText>,
) -> Result<Option<String>, String> {
    for f in &files {
        if !is_plain_file_name(&f.name) {
            return Err(format!("非法檔名: {}", f.name));
        }
    }
    let picked = app.dialog().file().set_title(&title).blocking_pick_folder();
    let Some(fp) = picked else { return Ok(None) };
    let dir = fp.into_path().map_err(|e| format!("path: {e}"))?;
    for f in &files {
        let path = dir.join(&f.name);
        std::fs::write(&path, f.content.as_bytes())
            .map_err(|e| format!("write {} failed: {e}", path.display()))?;
    }
    Ok(Some(dir.to_string_lossy().into_owned()))
}
