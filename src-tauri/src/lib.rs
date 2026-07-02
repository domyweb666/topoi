// Tauri 主入口。註冊 shell / fs / dialog / http 四個 plugin + ask_claude commands:
// - shell:留著給未來其他用途
// - fs:fsAdapter 寫卡片到 $APPDATA/cardbox
// - dialog:之後可能用「選擇匯出資料夾」之類
// - http:問 AI 的 OpenAI 相容供應商(webview fetch 被 CORS 擋,走 Rust reqwest)
// - ask_claude:一次性回完整字串(留著當 fallback / 簡單呼叫)
// - ask_claude_stream:用 Tauri Channel 邊讀 stdout 邊推 chunk,UI 可逐字顯示

use std::io::{Read, Write};
use std::process::{Command, Stdio};
use tauri::ipc::Channel;

// 為什麼自己 spawn 而非用 plugin-shell:Windows 上 claude 是 .cmd 批次包,
// Rust/Node 修補 CVE-2024-27980 後會拒絕含換行的 args → "batch file arguments are invalid"。
// prompt 走 stdin 完全不放進命令列,跨平台通用。
//
// 為什麼用 sync fn(不是 async):std::process::Command::wait_with_output 是阻塞 I/O,
// 放在 async fn 裡會把 Tauri 的 async executor 佔住,整個 UI 凍結(連 F5 都進不去)。
// Tauri 對 sync command 會自動丟到 worker thread,UI 不受影響。
#[tauri::command]
fn ask_claude(prompt: String) -> Result<String, String> {
    // Windows 直接呼叫 claude.cmd(走 PATH 解析),Linux/macOS 直接呼叫 claude
    // 不再透過 cmd.exe 包一層,避免 stdin pipe 在 cmd.exe 子層被截斷
    let bin = if cfg!(windows) { "claude.cmd" } else { "claude" };
    let mut child = Command::new(bin)
        .arg("-p")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("spawn {bin} failed: {e}"))?;

    eprintln!("[ask_claude] spawned pid={}, writing {} bytes to stdin", child.id(), prompt.len());
    {
        // 必須用 take() 取走所有權,as_mut() 只借出 &mut → block 結束不會 drop 底層 ChildStdin
        // → claude 收不到 EOF,永遠卡在讀 stdin。take() 後變數離開 scope 真正關閉 pipe。
        let mut stdin = child.stdin.take().ok_or("no stdin handle")?;
        stdin
            .write_all(prompt.as_bytes())
            .map_err(|e| format!("write stdin failed: {e}"))?;
        stdin
            .flush()
            .map_err(|e| format!("flush stdin failed: {e}"))?;
    } // stdin drop → claude 收到 EOF
    eprintln!("[ask_claude] stdin closed, waiting for output...");

    let out = child
        .wait_with_output()
        .map_err(|e| format!("wait claude failed: {e}"))?;
    eprintln!("[ask_claude] claude exited: status={:?}, stdout_len={}, stderr_len={}",
        out.status.code(), out.stdout.len(), out.stderr.len());

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        // 把 stderr / stdout 一起回傳,方便診斷沒輸出 stderr 的失敗(例如 auth 問題)
        return Err(format!(
            "claude exit {:?}; stderr={}; stdout={}",
            out.status.code(),
            if stderr.is_empty() { "<empty>" } else { &stderr },
            if stdout.is_empty() { "<empty>" } else { &stdout },
        ));
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

// 串流版:走 Tauri Channel,Rust 邊讀 claude stdout 邊推 chunk 給前端
#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase", tag = "kind")]
enum AskEvent {
    Chunk { data: String },
    Done { exit_code: Option<i32> },
    Error { message: String },
}

#[tauri::command]
fn ask_claude_stream(prompt: String, on_event: Channel<AskEvent>) -> Result<(), String> {
    let bin = if cfg!(windows) { "claude.cmd" } else { "claude" };
    let mut child = Command::new(bin)
        .arg("-p")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("spawn {bin} failed: {e}"))?;

    {
        let mut stdin = child.stdin.take().ok_or("no stdin handle")?;
        stdin
            .write_all(prompt.as_bytes())
            .map_err(|e| format!("write stdin failed: {e}"))?;
        stdin
            .flush()
            .map_err(|e| format!("flush stdin failed: {e}"))?;
    } // EOF for claude

    let mut stdout = child.stdout.take().ok_or("no stdout handle")?;
    let stderr = child.stderr.take();

    // 背景 thread 把 stderr 全收起來,免得 claude 寫滿 pipe buffer 卡死
    let stderr_handle = std::thread::spawn(move || {
        let mut s = String::new();
        if let Some(mut err) = stderr {
            let _ = err.read_to_string(&mut s);
        }
        s
    });

    // 主 thread 邊讀 stdout 邊推 chunk
    // 中文 UTF-8 是 3 bytes,256-byte chunk 切到一半會產生 �(replacement char)
    // → 用 pending 緩衝累積不完整 byte sequence,只 emit 已完整解碼的部分
    let mut buf = [0u8; 1024];
    let mut pending: Vec<u8> = Vec::new();
    loop {
        match stdout.read(&mut buf) {
            Ok(0) => {
                // EOF:把剩餘 pending 用 lossy 收尾(此時若還有殘餘必是真的壞資料)
                if !pending.is_empty() {
                    let tail = String::from_utf8_lossy(&pending).into_owned();
                    let _ = on_event.send(AskEvent::Chunk { data: tail });
                    pending.clear();
                }
                break;
            }
            Ok(n) => {
                pending.extend_from_slice(&buf[..n]);
                // valid_up_to() 給出完整 UTF-8 prefix 結束點;後面是不完整序列
                let valid_end = match std::str::from_utf8(&pending) {
                    Ok(_) => pending.len(),
                    Err(e) => e.valid_up_to(),
                };
                if valid_end > 0 {
                    // 安全:valid_end 之前已驗證為合法 UTF-8
                    let s = unsafe { std::str::from_utf8_unchecked(&pending[..valid_end]) }
                        .to_string();
                    let _ = on_event.send(AskEvent::Chunk { data: s });
                    pending.drain(..valid_end);
                }
            }
            Err(e) => {
                let _ = on_event.send(AskEvent::Error {
                    message: format!("read stdout failed: {e}"),
                });
                break;
            }
        }
    }

    let stderr_text = stderr_handle.join().unwrap_or_default();
    let status = match child.wait() {
        Ok(s) => s,
        Err(e) => {
            let _ = on_event.send(AskEvent::Error {
                message: format!("wait failed: {e}"),
            });
            return Err(format!("wait failed: {e}"))
        }
    };

    if !status.success() {
        let trimmed = stderr_text.trim();
        let _ = on_event.send(AskEvent::Error {
            message: format!(
                "claude exit {:?}; stderr={}",
                status.code(),
                if trimmed.is_empty() { "<empty>" } else { trimmed },
            ),
        });
    } else {
        let _ = on_event.send(AskEvent::Done { exit_code: status.code() });
    }
    Ok(())
}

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
            let mx = m.x() as f64;
            let my = m.y() as f64;
            let mw = m.width() as f64;
            let mh = m.height() as f64;
            phys_x >= mx && phys_x < mx + mw && phys_y >= my && phys_y < my + mh
        })
        .unwrap_or(&monitors[0]);

    let img = target.capture_image().map_err(|e| format!("capture: {e}"))?;
    let mx = target.x();
    let my = target.y();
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

// 備份匯出 / 匯入專用的「任意路徑」讀寫(2026-06-28)。
// 為什麼不走 plugin-fs:fs scope 已收窄成只放行 cardbox/ 底下,保護 webview 不能亂讀寫
// 整顆硬碟。但「備份 zip」是使用者在原生 save/open 對話框親手選的路徑(桌面 / 下載 /
// Google Drive),不在 cardbox/ 內,會被 scope 擋掉。
//
// 這兩個指令是刻意開的「小門」:只搬使用者透過 dialog 選定的那一個檔。比起把 scope 放成
// `**`(整個 fs plugin 表面 — readDir/remove/mkdir 全可對任意路徑),這裡只暴露單純的
// 讀 bytes / 寫 bytes 兩個動作,攻擊面小得多。路徑由前端從 dialog 結果直接帶入。
#[tauri::command]
fn read_external_file(path: String) -> Result<Vec<u8>, String> {
    std::fs::read(&path).map_err(|e| format!("read {path} failed: {e}"))
}

#[tauri::command]
fn write_external_file(path: String, contents: Vec<u8>) -> Result<(), String> {
    std::fs::write(&path, &contents).map_err(|e| format!("write {path} failed: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .invoke_handler(tauri::generate_handler![
            ask_claude,
            ask_claude_stream,
            capture_card_region,
            read_external_file,
            write_external_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
