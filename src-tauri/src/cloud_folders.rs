// 找出這台電腦已經裝好的雲端資料夾(2026-12-30,同步資料夾用;做法跟 AI NOTE 的 cloud_folders.py 一樣)。
//
// 只回傳「存在的資料夾路徑」給設定頁當選項,不讀使用者的檔案(Dropbox 的 info.json 除外,
// 那是官方文件寫明給別的程式找位置用的)。認不出來的由使用者自己選。

use std::path::{Path, PathBuf};

#[derive(serde::Serialize)]
pub struct CloudFolder {
    name: &'static str,
    path: String,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudInfo {
    device_name: String,
    folders: Vec<CloudFolder>,
}

// Google 雲端硬碟的根目錄名稱跟著帳號語言走
const GOOGLE_ROOTS: [&str; 4] = ["My Drive", "我的雲端硬碟", "我的云端硬盘", "マイドライブ"];

// async:碰到沒回應的磁碟會等,不能卡在主執行緒
#[tauri::command(async)]
pub fn cloud_folders(app: tauri::AppHandle) -> Result<CloudInfo, String> {
    use tauri::Manager;
    let home = app.path().home_dir().map_err(|e| e.to_string())?;
    Ok(CloudInfo {
        device_name: device_name(),
        folders: existing(candidates(&home)),
    })
}

fn env_path(key: &str) -> Option<PathBuf> {
    std::env::var_os(key).filter(|v| !v.is_empty()).map(PathBuf::from)
}

fn candidates(home: &Path) -> Vec<(&'static str, PathBuf)> {
    let mut out: Vec<(&'static str, PathBuf)> = Vec::new();

    let mut infos = vec![home.join(".dropbox/info.json")];
    for key in ["APPDATA", "LOCALAPPDATA"] {
        infos.extend(env_path(key).map(|p| p.join("Dropbox/info.json")));
    }
    for info in infos {
        if let Ok(text) = std::fs::read_to_string(info) {
            out.extend(dropbox_paths(&text).into_iter().map(|p| ("Dropbox", p)));
        }
    }
    out.push(("Dropbox", home.join("Dropbox")));

    for base in fixed_drives().into_iter().chain([home.to_path_buf()]) {
        for root in GOOGLE_ROOTS {
            out.push(("Google 雲端硬碟", base.join(root)));
        }
    }
    for key in ["OneDriveConsumer", "OneDriveCommercial", "OneDrive"] {
        out.extend(env_path(key).map(|p| ("OneDrive", p)));
    }
    out.push(("OneDrive", home.join("OneDrive")));
    out.push(("iCloud 雲碟", home.join("iCloudDrive")));
    out.push(("iCloud 雲碟", home.join("Library/Mobile Documents/com~apple~CloudDocs")));

    // macOS 12 起各家都搬進 ~/Library/CloudStorage/<服務>-<帳號>
    if let Ok(entries) = std::fs::read_dir(home.join("Library/CloudStorage")) {
        for path in entries.flatten().map(|e| e.path()) {
            let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
            if name.starts_with("GoogleDrive") {
                out.extend(GOOGLE_ROOTS.iter().map(|r| ("Google 雲端硬碟", path.join(r))));
            } else if name.starts_with("OneDrive") {
                out.push(("OneDrive", path));
            } else if name.starts_with("Dropbox") {
                out.push(("Dropbox", path));
            } else if name.starts_with("Box") {
                out.push(("Box", path));
            }
        }
    }
    out.push(("Box", home.join("Box")));
    out.push(("MEGA", home.join("MEGA")));
    out.push(("Nextcloud", home.join("Nextcloud")));
    out.push(("Synology Drive", home.join("SynologyDrive")));
    out
}

fn dropbox_paths(info: &str) -> Vec<PathBuf> {
    let Ok(serde_json::Value::Object(accounts)) = serde_json::from_str(info) else {
        return Vec::new();
    };
    accounts
        .values()
        .filter_map(|a| a.get("path")?.as_str().map(PathBuf::from))
        .collect()
}

fn existing(candidates: Vec<(&'static str, PathBuf)>) -> Vec<CloudFolder> {
    let mut seen = std::collections::HashSet::new();
    candidates
        .into_iter()
        .filter(|(_, p)| p.is_dir())
        // 同一個資料夾可能由環境變數和預設位置各找到一次
        .filter(|(_, p)| seen.insert(p.canonicalize().unwrap_or_else(|_| p.clone())))
        .map(|(name, p)| CloudFolder {
            name,
            path: p.to_string_lossy().into_owned(),
        })
        .collect()
}

// 只看本機磁碟:斷線的網路磁碟機一碰就會卡好幾十秒。Google 雲端硬碟掛出來的也算本機磁碟
#[cfg(windows)]
fn fixed_drives() -> Vec<PathBuf> {
    use windows::core::HSTRING;
    use windows::Win32::Storage::FileSystem::GetDriveTypeW;
    const DRIVE_FIXED: u32 = 3;
    ('A'..='Z')
        .map(|c| format!("{c}:\\"))
        .filter(|root| unsafe { GetDriveTypeW(&HSTRING::from(root.as_str())) } == DRIVE_FIXED)
        .map(PathBuf::from)
        .collect()
}

#[cfg(not(windows))]
fn fixed_drives() -> Vec<PathBuf> {
    Vec::new()
}

fn device_name() -> String {
    #[cfg(windows)]
    let name = std::env::var("COMPUTERNAME").ok();
    #[cfg(target_os = "macos")]
    let name = std::process::Command::new("/usr/sbin/scutil")
        .args(["--get", "ComputerName"])
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok());
    #[cfg(not(any(windows, target_os = "macos")))]
    let name = std::fs::read_to_string("/etc/hostname").ok();
    name.map(|n| n.trim().to_string())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "另一台電腦".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dropbox_info_lists_every_account() {
        let text = r#"{"personal":{"path":"D:\\Dropbox"},"business":{"path":"E:\\Work"},"x":1}"#;
        assert_eq!(dropbox_paths(text).len(), 2);
        assert!(dropbox_paths("壞掉").is_empty());
    }

    #[test]
    fn existing_drops_missing_and_duplicates() {
        let dir = std::env::temp_dir();
        let found = existing(vec![("A", dir.clone()), ("B", dir.clone()), ("C", dir.join("沒有這個-ouji"))]);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].name, "A");
    }
}
