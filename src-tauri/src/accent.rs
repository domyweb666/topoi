// Windows 系統強調色(2026-11-01 多米:勾選、選取框、焦點框、主要按鈕跟系統走,藕荷留給品牌)。
//
// WebView2 的 CSS `AccentColor` 關鍵字還不穩定,改從 WinRT 的 UISettings 讀:
// 一次拿強調色和淺 1–3、深 1–3 六個變化色,跟 Windows 設定 → 個人化 → 色彩看到的同一組。
// 前端照 WinUI 的配法挑(淺色主題用深 1 / 深 2,深色主題用淺 2 / 淺 3),再自己算對比把關。
// 同步 command 跑在主執行緒,tao 已經初始化好 COM,不用自己 CoInitialize。
// mac / Linux 回 None,前端退回藕荷。

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemAccent {
    accent: String,
    light1: String,
    light2: String,
    light3: String,
    dark1: String,
    dark2: String,
    dark3: String,
}

#[tauri::command]
pub fn system_accent() -> Option<SystemAccent> {
    read()
}

#[cfg(windows)]
fn read() -> Option<SystemAccent> {
    use windows::UI::ViewManagement::{UIColorType, UISettings};
    let settings = UISettings::new().ok()?;
    let hex = |t: UIColorType| -> Option<String> {
        let c = settings.GetColorValue(t).ok()?;
        Some(format!("#{:02x}{:02x}{:02x}", c.R, c.G, c.B))
    };
    Some(SystemAccent {
        accent: hex(UIColorType::Accent)?,
        light1: hex(UIColorType::AccentLight1)?,
        light2: hex(UIColorType::AccentLight2)?,
        light3: hex(UIColorType::AccentLight3)?,
        dark1: hex(UIColorType::AccentDark1)?,
        dark2: hex(UIColorType::AccentDark2)?,
        dark3: hex(UIColorType::AccentDark3)?,
    })
}

#[cfg(not(windows))]
fn read() -> Option<SystemAccent> {
    None
}
