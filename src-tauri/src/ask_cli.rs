// 問 AI 的 CLI 橋接(claude / codex 共用)。從 lib.rs 抽出(2026-07-16),
// 原因:加入 codex 後端後 lib.rs 會破 400 行,且兩個 CLI 的 spawn/串流/取消
// 邏輯完全共用,只差命令建構。
//
// 為什麼自己 spawn 而非用 plugin-shell:Windows 上 claude/codex 都是 .cmd 批次包,
// Rust/Node 修補 CVE-2024-27980 後會拒絕含換行的 args → "batch file arguments are invalid"。
// prompt 走 stdin 完全不放進命令列,跨平台通用。
//
// 提供兩個 command:
// - ask_cli_stream:用 Tauri Channel 邊讀 stdout 邊推 chunk,UI 可逐字顯示
// - cancel_ask_cli:用 req_id 殺掉進行中的 CLI 子行程樹

use crate::cli_resolve;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex, OnceLock};
use tauri::ipc::Channel;

// 問 AI 可取消(audit M21):spawn 出去的子行程以 req_id 註冊在這,
// cancel_ask_cli 靠 req_id 找到 child 直接 kill。
// 為什麼要全域 map:ask_cli_stream 的讀迴圈阻塞在 spawn_blocking worker 裡,
// 期間沒有任何入口能碰到堆疊上的 child;放進全域 map 才殺得到。
// 鎖順序固定「map 鎖 → child 鎖」,且讀迴圈期間不持 child 鎖,kill 不會被擋。
fn ask_children() -> &'static Mutex<HashMap<String, Arc<Mutex<Child>>>> {
    static CHILDREN: OnceLock<Mutex<HashMap<String, Arc<Mutex<Child>>>>> = OnceLock::new();
    CHILDREN.get_or_init(|| Mutex::new(HashMap::new()))
}

// Windows 上 .cmd / console 子行程不加這旗標,每次問 AI 都會在使用者面前
// 彈一個黑色終端機視窗(2026-07-13 桌面回報)。
fn no_window(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(windows))]
    let _ = cmd;
}

// mac/Linux:把子行程放進自己的 process group(pgid = 子行程 pid)。
// claude 是 node CLI,自己可能再 fork;取消時 killpg 整組收,
// 角色對應 Windows 端的 taskkill /T(那邊的坑見 kill_process_tree 註解)。
fn own_process_group(cmd: &mut Command) {
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        cmd.process_group(0);
    }
    #[cfg(not(unix))]
    let _ = cmd;
}

// 所有 CLI spawn 的統一入口。non-windows 一定要補 PATH:npm 裝的 claude / codex
// 是 #!/usr/bin/env node 的 shim,mac 從 Finder 啟動的 app 只繼承四條系統 PATH,
// shebang 找不到 node → exit 127「env: node: No such file or directory」
// (2026-08-16 回報)。Windows 端解析到的是原生 exe / .cmd,不吃這條。
fn cli_command(program: std::path::PathBuf) -> Command {
    let mut cmd = Command::new(&program);
    #[cfg(not(windows))]
    {
        if let Some(path) = cli_resolve::child_path(&program) {
            cmd.env("PATH", path);
        }
    }
    cmd
}

// --tools "":整組關掉內建工具(shell / 檔案 / 網路),把 agent 壓成純文字生成器。
// 問 AI 不該讓 claude 跑去讀 app 工作目錄的檔案或進 agentic 迴圈,又慢又燒額度
// (借鑑 llm-gateway 模組的 allowed_tools=[],2026-07-16)。
fn build_claude_command() -> Command {
    let mut cmd = cli_command(cli_resolve::resolve_claude());
    cmd.args(["-p", "--tools", ""])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    no_window(&mut cmd);
    cmd
}

// codex exec:唯讀 sandbox、不問審批、--json 吐 JSONL 事件(前端解析)。
// --ephemeral / --ignore-user-config / --ignore-rules:不留 session、不吃使用者
// 的 ~/.codex 設定與規則檔,行為不隨使用者本機設定漂移。
// 工作目錄指到 temp 子資料夾:唯讀 sandbox 下 codex 能看的就只有那個空資料夾。
fn build_codex_command(model: Option<&str>) -> Result<Command, String> {
    let workdir = std::env::temp_dir().join("topoi-codex");
    std::fs::create_dir_all(&workdir).map_err(|e| format!("create codex workdir failed: {e}"))?;

    let mut cmd = cli_command(cli_resolve::resolve_codex());
    cmd.args(["-a", "never", "-s", "read-only", "-C"]).arg(&workdir);
    if let Some(m) = model.map(str::trim).filter(|m| !m.is_empty()) {
        cmd.args(["-m", m]);
    }
    cmd.args([
        "exec",
        "--json",
        "--ephemeral",
        "--skip-git-repo-check",
        "--ignore-user-config",
        "--ignore-rules",
        "-",
    ])
    .current_dir(&workdir)
    .stdin(Stdio::piped())
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());

    // 訂閱模式絕不能繼承會讓 codex exec 切到 API 計費的憑證;
    // ChatGPT 登入的快取憑證存在使用者目錄,不靠環境變數(llm-gateway 踩坑筆記)
    for key in ["CODEX_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"] {
        cmd.env_remove(key);
    }
    no_window(&mut cmd);
    Ok(cmd)
}

// provider 白名單:字串來自 webview,絕不能拿來當任意執行檔名
fn build_command(provider: &str, model: Option<&str>) -> Result<Command, String> {
    let mut cmd = match provider {
        "claude" => build_claude_command(),
        "codex" => build_codex_command(model)?,
        other => return Err(format!("unknown cli provider: {other}")),
    };
    own_process_group(&mut cmd);
    Ok(cmd)
}

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum AskEvent {
    Chunk { data: String },
    Done { exit_code: Option<i32> },
    Error { message: String },
}

// 為什麼是 async fn + spawn_blocking(2026-07-11 桌面驗收根因):sync command 們共用
// 同一條佇列,ask_cli_stream 阻塞讀 stdout 期間,sync 的 cancel 會被排在後面,
// 直到生成結束才 resolve —— 取消永遠只殺到已結束的行程。改成 async 後兩者跑在
// async runtime 上互不卡;阻塞 I/O 本體放進 spawn_blocking worker,不佔 executor。
#[tauri::command]
pub async fn ask_cli_stream(
    provider: String,
    model: Option<String>,
    prompt: String,
    req_id: String,
    on_event: Channel<AskEvent>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        ask_cli_stream_blocking(&provider, model.as_deref(), prompt, req_id, on_event)
    })
    .await
    .map_err(|e| format!("stream task join failed: {e}"))?
}

// exit 127 且訊息提到 node:CLI 的 node shim 起不來。PATH 已由 cli_command 補過,
// 還走到這裡多半是真的沒裝 Node.js —— 直接講白,免得使用者對著
// 「env: node: No such file or directory」猜半天。
fn missing_node_hint(code: Option<i32>, stderr: &str) -> &'static str {
    if code == Some(127) && stderr.contains("node") {
        "\n提示:這支 CLI 是 Node 程式,但系統找不到 node。請安裝 Node.js(nodejs.org)後重開 Topoi 再試。"
    } else {
        ""
    }
}

fn ask_cli_stream_blocking(
    provider: &str,
    model: Option<&str>,
    prompt: String,
    req_id: String,
    on_event: Channel<AskEvent>,
) -> Result<(), String> {
    let mut child = build_command(provider, model)?
        .spawn()
        .map_err(|e| format!("spawn {provider} failed: {e}"))?;

    {
        // 必須用 take() 取走所有權,as_mut() 只借出 &mut → block 結束不會 drop 底層
        // ChildStdin → CLI 收不到 EOF,永遠卡在讀 stdin。take() 後變數離開 scope 真正關閉 pipe。
        let mut stdin = child.stdin.take().ok_or("no stdin handle")?;
        stdin
            .write_all(prompt.as_bytes())
            .map_err(|e| format!("write stdin failed: {e}"))?;
        stdin
            .flush()
            .map_err(|e| format!("flush stdin failed: {e}"))?;
    } // EOF for the CLI

    let mut stdout = child.stdout.take().ok_or("no stdout handle")?;
    let stderr = child.stderr.take();

    // 註冊給 cancel_ask_cli。stdout/stderr 已 take 走,child 只剩 wait/kill 用
    let child_arc = Arc::new(Mutex::new(child));
    if let Ok(mut map) = ask_children().lock() {
        map.insert(req_id.clone(), child_arc.clone());
    }

    // 背景 thread 把 stderr 全收起來,免得 CLI 寫滿 pipe buffer 卡死
    let stderr_handle = std::thread::spawn(move || {
        let mut s = String::new();
        if let Some(mut err) = stderr {
            let _ = err.read_to_string(&mut s);
        }
        s
    });

    // 主 thread 邊讀 stdout 邊推 chunk
    // 中文 UTF-8 是 3 bytes,chunk 切到一半會產生 �(replacement char)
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
            return Err(format!("wait failed: {e}"));
        }
    };

    if !status.success() {
        let trimmed = stderr_text.trim();
        let _ = on_event.send(AskEvent::Error {
            message: format!(
                "{provider} exit {:?}; stderr={}{}",
                status.code(),
                if trimmed.is_empty() { "<empty>" } else { trimmed },
                missing_node_hint(status.code(), trimmed),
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
// codex 多半直接 spawn 原生 exe(單層),但 .cmd fallback 時同樣需要 /T。
#[cfg(windows)]
fn kill_process_tree(pid: u32) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    use std::path::{Path, PathBuf};
    // CREATE_NO_WINDOW:taskkill 是 console 程式,不加會在使用者面前閃一個黑視窗
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    // System32 絕對路徑:公司政策 / 壞掉的 PATH 上找不到裸名 taskkill 時取消會整個失效
    let taskkill = std::env::var_os("SystemRoot")
        .map(|r| Path::new(&r).join("System32").join("taskkill.exe"))
        .filter(|p| p.is_file())
        .unwrap_or_else(|| PathBuf::from("taskkill"));
    let out = Command::new(taskkill)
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

// 取消進行中的問 AI(audit M21):kill 掉 req_id 對應的 CLI 子行程樹。
// kill 後 stdout 讀到 EOF,ask_cli_stream 的迴圈自然收尾(exit code 非 0 會推
// error 事件,但前端已先行 reject,遲到事件無人理會)。
// 必須是 async fn:sync command 會跟其他 sync command 排同一條佇列,生成中呼叫
// 會被卡到生成結束才跑,取消形同虛設(2026-07-11 桌面驗收根因)。
#[tauri::command]
pub async fn cancel_ask_cli(req_id: String) -> Result<(), String> {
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
            if let Err(err) = kill_process_tree(pid) {
                // taskkill 被 AppLocker / 壞 PATH 擋掉的保底:至少收掉直接子行程
                // (cmd.exe 包裝層);node 孫行程可能殘留,錯誤照樣回報給前端
                if let Ok(mut guard) = child.lock() {
                    let _ = guard.kill();
                }
                return Err(err);
            }
        }
        #[cfg(unix)]
        {
            let mut guard = child
                .lock()
                .map_err(|e| format!("child lock poisoned: {e}"))?;
            // spawn 時已 process_group(0),pgid == 子行程 pid;整組 SIGKILL,
            // 免得 claude(node)fork 出的孫行程孤兒化繼續燒 token
            let pid = guard.id() as i32;
            unsafe { libc::kill(-pid, libc::SIGKILL) };
            // 保底:萬一 process group 沒建立成功,至少殺得到直接子行程
            let _ = guard.kill();
        }
    }
    Ok(())
}
