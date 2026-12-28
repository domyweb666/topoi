// 支援對話(2026-12-28)要靠 Rust 做的兩件事:存裝置代碼、讀系統版本。
//
// 代碼存在 <本機 app 資料根目錄>/tw.domi.cardbox.support/:
//   Windows  %LOCALAPPDATA%\tw.domi.cardbox.support\identity.txt
//   macOS    ~/Library/Application Support/tw.domi.cardbox.support/identity.txt
// 為什麼不放 app 自己的資料夾(tw.domi.cardbox):Windows 解除安裝會整包刪掉它,
// 2026-09-02 覆蓋安裝就這樣掉過資料。放隔壁,升級、覆蓋安裝都碰不到。
// 為什麼不放 cardbox 筆記資料夾:那裡會被雲端同步,代碼等於這個人的身分。
// 用 Local 不用 Roaming,也是同一個理由:不跟著網域帳號漫遊到別台。
// 路徑整段在這裡決定,webview 只給得出「正式 / 開發」,不能指定要讀寫哪個檔。

use std::path::PathBuf;
use tauri::Manager;

fn identity_file(app: &tauri::AppHandle, dev: bool) -> Result<PathBuf, String> {
    let own = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    let root = own.parent().ok_or("找不到本機資料夾")?;
    let dir = root.join(format!("{}.support", app.config().identifier));
    Ok(dir.join(if dev { "identity-dev.txt" } else { "identity.txt" }))
}

fn valid(token: &str) -> bool {
    (32..=128).contains(&token.len())
        && token.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
}

// 檔案不存在回 None;存在但讀不到要回錯誤,不能當成「沒有」,不然會產生新的把舊的蓋掉
#[tauri::command]
pub fn support_token_load(app: tauri::AppHandle, dev: bool) -> Result<Option<String>, String> {
    match std::fs::read_to_string(identity_file(&app, dev)?) {
        Ok(text) => Ok(Some(text.trim().to_string())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn support_token_save(app: tauri::AppHandle, dev: bool, token: String) -> Result<(), String> {
    if !valid(&token) {
        return Err("代碼格式不對".into());
    }
    let file = identity_file(&app, dev)?;
    let dir = file.parent().ok_or("找不到本機資料夾")?;
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    // 先寫暫存檔再換名字:寫到一半斷電不會留下半串代碼
    let tmp = file.with_extension("tmp");
    std::fs::write(&tmp, token).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &file).map_err(|e| e.to_string())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    os_version: Option<String>,
    arch: &'static str,
}

#[tauri::command]
pub fn support_device() -> DeviceInfo {
    DeviceInfo {
        os_version: os_version(),
        arch: std::env::consts::ARCH,
    }
}

// Windows 11 的主版號還是 10,只能看 build(22000 起是 11)
#[cfg(any(windows, test))]
fn windows_label(packed: u64) -> String {
    let build = (packed >> 16) & 0xffff;
    let name = if build >= 22000 { "11" } else { "10" };
    format!("Windows {name} ({build})")
}

#[cfg(windows)]
fn os_version() -> Option<String> {
    use windows::System::Profile::AnalyticsInfo;
    // 四個 16 位元的版本號包成一個十進位數字字串
    let packed = AnalyticsInfo::VersionInfo().ok()?.DeviceFamilyVersion().ok()?;
    packed.to_string().parse().ok().map(windows_label)
}

#[cfg(target_os = "macos")]
fn os_version() -> Option<String> {
    let out = std::process::Command::new("/usr/bin/sw_vers")
        .arg("-productVersion")
        .output()
        .ok()?;
    let v = String::from_utf8(out.stdout).ok()?.trim().to_string();
    (!v.is_empty()).then(|| format!("macOS {v}"))
}

#[cfg(not(any(windows, target_os = "macos")))]
fn os_version() -> Option<String> {
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_10_and_11() {
        let pack = |build: u64| (10 << 48) | (build << 16) | 1234;
        assert_eq!(windows_label(pack(26200)), "Windows 11 (26200)");
        assert_eq!(windows_label(pack(19045)), "Windows 10 (19045)");
    }

    #[test]
    fn token_shape() {
        assert!(valid(&"a".repeat(43)));
        assert!(!valid("short"));
        assert!(!valid(&"../".repeat(20)));
    }
}
