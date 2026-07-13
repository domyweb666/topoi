// Tauri 主入口。註冊 single-instance / shell / fs / dialog / http plugin + 自訂 commands:
// - single-instance:防止開兩個視窗互相覆寫 index.json(audit M10)
// - shell:openExternal 開外部連結、匯出後開檔案總管
// - fs:fsAdapter 寫卡片到 $APPDATA/cardbox(scope 收窄成 **/cardbox)
// - dialog:JS 端只剩「選資料夾」(dataLocation);存/開檔對話框已移進 dialogs.rs
// - http:問 AI 的 OpenAI 相容供應商(webview fetch 被 CORS 擋,走 Rust reqwest)
// - ask_claude:一次性回完整字串(留著當 fallback / 簡單呼叫)
// - ask_claude_stream:用 Tauri Channel 邊讀 stdout 邊推 chunk,UI 可逐字顯示
// - dialogs 模組:備份/匯出的存開檔對話框 + 讀寫,路徑不經 webview(audit H11/M13)

mod dialogs;

use std::collections::HashMap;
use std::io::{Read, Write};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex, OnceLock};
use tauri::ipc::Channel;

// 問 AI 可取消(audit M21):spawn 出去的 claude 子行程以 req_id 註冊在這,
// cancel_ask_claude 靠 req_id 找到 child 直接 kill。
// 為什麼要全域 map:ask_claude_stream 的讀迴圈阻塞在 spawn_blocking worker 裡,
// 期間沒有任何入口能碰到堆疊上的 child;放進全域 map 才殺得到。
// 鎖順序固定「map 鎖 → child 鎖」,且讀迴圈期間不持 child 鎖,kill 不會被擋。
fn ask_children() -> &'static Mutex<HashMap<String, Arc<Mutex<Child>>>> {
    static CHILDREN: OnceLock<Mutex<HashMap<String, Arc<Mutex<Child>>>>> = OnceLock::new();
    CHILDREN.get_or_init(|| Mutex::new(HashMap::new()))
}

// 為什麼自己 spawn 而非用 plugin-shell:Windows 上 claude 是 .cmd 批次包,
// Rust/Node 修補 CVE-2024-27980 後會拒絕含換行的 args → "batch file arguments are invalid"。
// prompt 走 stdin 完全不放進命令列,跨平台通用。
//
// claude.cmd(-p)+ 三個 pipe 的共用建構點,ask_claude / ask_claude_stream 都走這裡。
// Windows 上加 CREATE_NO_WINDOW:claude.cmd 靠 cmd.exe 包裝層跑,不加旗標每次問 AI
// 都會在使用者面前彈一個黑色終端機視窗(2026-07-13 桌面回報)。跟 kill_process_tree 同一招。
fn build_claude_command() -> Command {
    let bin = if cfg!(windows) { "claude.cmd" } else { "claude" };
    let mut cmd = Command::new(bin);
    cmd.arg("-p")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}
//
// 為什麼用 sync fn(不是 async):std::process::Command::wait_with_output 是阻塞 I/O,
// 直接放在 async fn 裡會把 Tauri 的 async executor 佔住,整個 UI 凍結(連 F5 都進不去)。
// Tauri 對 sync command 會丟到 worker thread,UI 不受影響 —— 但注意 sync command 們
// 共用同一條佇列,阻塞期間其他 sync command 會排隊(2026-07-11 驗收在 stream+cancel
// 上踩到,所以那兩個改了 async + spawn_blocking;這個 fallback 沒有取消需求,維持 sync)。
#[tauri::command]
fn ask_claude(prompt: String) -> Result<String, String> {
    let mut child = build_claude_command()
        .spawn()
        .map_err(|e| format!("spawn claude failed: {e}"))?;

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

// 為什麼是 async fn + spawn_blocking(2026-07-11 桌面驗收根因):sync command 們共用
// 同一條佇列,ask_claude_stream 阻塞讀 stdout 期間,sync 的 cancel_ask_claude 會被排在
// 後面,直到生成結束才 resolve —— 取消永遠只殺到已結束的行程。改成 async 後兩者跑在
// async runtime 上互不卡;阻塞 I/O 本體放進 spawn_blocking worker,不佔 executor。
#[tauri::command]
async fn ask_claude_stream(
    prompt: String,
    req_id: String,
    on_event: Channel<AskEvent>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || ask_claude_stream_blocking(prompt, req_id, on_event))
        .await
        .map_err(|e| format!("stream task join failed: {e}"))?
}

fn ask_claude_stream_blocking(
    prompt: String,
    req_id: String,
    on_event: Channel<AskEvent>,
) -> Result<(), String> {
    let mut child = build_claude_command()
        .spawn()
        .map_err(|e| format!("spawn claude failed: {e}"))?;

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

    // 註冊給 cancel_ask_claude。stdout/stderr 已 take 走,child 只剩 wait/kill 用
    let child_arc = Arc::new(Mutex::new(child));
    if let Ok(mut map) = ask_children().lock() {
        map.insert(req_id.clone(), child_arc.clone());
    }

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
    // 先解除註冊再 wait:此刻 stdout 已 EOF(行程自然結束,或已被 cancel 的 taskkill 收掉),
    // wait 不會久等。cancel 是 async command,生成中隨時殺得進來(2026-07-11 驗收證實
    // sync 版會被佇列卡到生成結束);若 cancel 剛好在 remove 之後才進來,找不到 req_id
    // 就 no-op,不會殺錯人
    if let Ok(mut map) = ask_children().lock() {
        map.remove(&req_id);
    }
    let wait_result = child_arc
        .lock()
        .map_err(|e| format!("child lock poisoned: {e}"))?
        .wait();
    let status = match wait_result {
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

// Windows 上殺整棵行程樹。claude.cmd 實際跑起來是 cmd.exe → node.exe 兩層,
// child.kill() 只殺得到 cmd.exe 包裝層,node(真正在燒 token 的 claude)會孤兒化
// 繼續跑到生成自然結束(2026-07-11 桌面驗收實測)。taskkill /T 沿父子關係整棵收。
#[cfg(windows)]
fn kill_process_tree(pid: u32) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    // CREATE_NO_WINDOW:taskkill 是 console 程式,不加會在使用者面前閃一個黑視窗
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let out = Command::new("taskkill")
        .args(["/F", "/T", "/PID", &pid.to_string()])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("taskkill spawn failed: {e}"))?;
    if out.status.success() {
        Ok(())
    } else {
        Err(format!(
            "taskkill exit {:?}: {}",
            out.status.code(),
            String::from_utf8_lossy(&out.stderr).trim()
        ))
    }
}

// 取消進行中的問 AI(audit M21):kill 掉 req_id 對應的 claude 子行程樹。
// kill 後 stdout 讀到 EOF,ask_claude_stream 的迴圈自然收尾(exit code 非 0 會推
// error 事件,但前端已先行 reject,遲到事件無人理會)。
// 必須是 async fn:sync command 會跟其他 sync command 排同一條佇列,生成中呼叫
// 會被卡到生成結束才跑,取消形同虛設(2026-07-11 桌面驗收根因)。
#[tauri::command]
async fn cancel_ask_claude(req_id: String) -> Result<(), String> {
    let child = ask_children()
        .lock()
        .map_err(|e| format!("children lock poisoned: {e}"))?
        .remove(&req_id);
    if let Some(child) = child {
        #[cfg(windows)]
        {
            let pid = child
                .lock()
                .map_err(|e| format!("child lock poisoned: {e}"))?
                .id();
            kill_process_tree(pid)?;
        }
        #[cfg(not(windows))]
        child
            .lock()
            .map_err(|e| format!("child lock poisoned: {e}"))?
            .kill()
            .map_err(|e| format!("kill failed: {e}"))?;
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
            let (Ok(mx), Ok(my), Ok(mw), Ok(mh)) = (m.x(), m.y(), m.width(), m.height())
            else {
                return false;
            };
            let (mx, my, mw, mh) = (mx as f64, my as f64, mw as f64, mh as f64);
            phys_x >= mx && phys_x < mx + mw && phys_y >= my && phys_y < my + mh
        })
        .unwrap_or(&monitors[0]);

    let img = target.capture_image().map_err(|e| format!("capture: {e}"))?;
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
            ask_claude,
            ask_claude_stream,
            cancel_ask_claude,
            capture_card_region,
            dialogs::save_file_dialog,
            dialogs::open_file_dialog_read,
            dialogs::pick_folder_write_texts
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
