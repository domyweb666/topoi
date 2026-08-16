// CLI 執行檔解析(claude / codex)。從 ask_cli.rs 抽出(2026-07-17):
// 加入 macOS 解析邏輯後 ask_cli.rs 會破 400 行。
//
// 為什麼 mac 需要特別處理:從 Finder / Dock 啟動的 .app,PATH 只有
// /usr/bin:/bin:/usr/sbin:/sbin,不含 homebrew / npm / 版本管理器的 bin,
// spawn 裸名 "claude" / "codex" 必定 NotFound。Windows 開發機從終端機啟動
// PATH 完整,這條永遠測不出來(2026-07-17 mac 使用者回報後全面掃出)。
//
// 解析順序:常見安裝目錄探測(快,涵蓋 npm / homebrew / 官方 installer)
// → nvm 版本資料夾掃描 → login shell `command -v` 兜底(有快取,只跑一次)
// → 裸名(讓 spawn 的錯誤訊息去提示安裝)。

use std::path::{Path, PathBuf};

// Windows 也要探測:開發機 npm 齊全 + PATH 完整所以裸名找得到,但
// claude 官方 native installer 裝到 %USERPROFILE%\.local\bin\claude.exe
// (不在 npm、副檔名也不是 .cmd),pnpm / volta / bun / scoop 的 bin
// 也常不在 GUI 的 PATH 上(2026-07-17 Windows 環境差異掃描)。
#[cfg(windows)]
fn find_windows_program(name: &str) -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(profile) = std::env::var_os("USERPROFILE").map(PathBuf::from) {
        dirs.push(profile.join(".local").join("bin")); // claude 官方 native installer
        dirs.push(profile.join(".volta").join("bin"));
        dirs.push(profile.join(".bun").join("bin"));
        dirs.push(profile.join("scoop").join("shims"));
    }
    if let Some(appdata) = std::env::var_os("APPDATA").map(PathBuf::from) {
        dirs.push(appdata.join("npm")); // npm 預設 global prefix
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
        dirs.push(local.join("pnpm"));
    }
    for d in dirs {
        // .exe 優先:native installer / volta 是真執行檔,少一層 cmd 包裝
        for ext in ["exe", "cmd"] {
            let p = d.join(format!("{name}.{ext}"));
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

#[cfg(windows)]
pub fn resolve_claude() -> PathBuf {
    find_windows_program("claude").unwrap_or_else(|| PathBuf::from("claude.cmd"))
}

#[cfg(not(windows))]
pub fn resolve_claude() -> PathBuf {
    resolve_unix("claude")
}

// npm 的 codex.cmd 背後是原生 codex.exe;直接找出來 spawn,
// 避開 cmd.exe 包裝層(少一層要殺的行程,也避開批次檔 args 限制)。
// 已知兩種套件佈局都掃:vendor/*/codex/codex.exe(舊)與
// node_modules/@openai/codex-win32-*/vendor/*/bin/codex.exe(新),用有界 DFS 通吃。
#[cfg(windows)]
fn find_codex_exe(dir: &Path, depth: u8) -> Option<PathBuf> {
    if depth > 8 {
        return None;
    }
    let entries = std::fs::read_dir(dir).ok()?;
    let mut subdirs = Vec::new();
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_dir() {
            subdirs.push(p);
        } else if p
            .file_name()
            .is_some_and(|n| n.eq_ignore_ascii_case("codex.exe"))
        {
            return Some(p);
        }
    }
    for d in subdirs {
        if let Some(found) = find_codex_exe(&d, depth + 1) {
            return Some(found);
        }
    }
    None
}

#[cfg(windows)]
pub fn resolve_codex() -> PathBuf {
    if let Some(appdata) = std::env::var_os("APPDATA") {
        let npm = Path::new(&appdata).join("npm");
        let pkg = npm.join("node_modules").join("@openai").join("codex");
        if let Some(exe) = find_codex_exe(&pkg, 0) {
            return exe;
        }
        let shim = npm.join("codex.cmd");
        if shim.exists() {
            return shim;
        }
    }
    if let Some(p) = find_windows_program("codex") {
        return p;
    }
    // PATH 上碰運氣;spawn 失敗時錯誤訊息會提示安裝
    PathBuf::from("codex.cmd")
}

#[cfg(not(windows))]
pub fn resolve_codex() -> PathBuf {
    resolve_unix("codex")
}

#[cfg(not(windows))]
fn resolve_unix(name: &str) -> PathBuf {
    use std::collections::HashMap;
    use std::sync::{Mutex, OnceLock};
    // 快取:login shell 兜底一次可能上百 ms,每次問 AI 都跑不划算
    static CACHE: OnceLock<Mutex<HashMap<String, PathBuf>>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(map) = cache.lock() {
        if let Some(p) = map.get(name) {
            return p.clone();
        }
    }
    let found = find_unix_program(name);
    if let Ok(mut map) = cache.lock() {
        map.insert(name.to_string(), found.clone());
    }
    found
}

#[cfg(not(windows))]
fn find_unix_program(name: &str) -> PathBuf {
    let home = std::env::var_os("HOME").map(PathBuf::from);
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(h) = &home {
        candidates.push(h.join(".claude/local").join(name)); // claude 官方 local 安裝
        candidates.push(h.join(".local/bin").join(name)); // claude native installer 預設
        candidates.push(h.join(".npm-global/bin").join(name));
        candidates.push(h.join(".volta/bin").join(name));
        candidates.push(h.join(".bun/bin").join(name));
    }
    candidates.push(PathBuf::from("/opt/homebrew/bin").join(name)); // Apple Silicon brew / npm
    candidates.push(PathBuf::from("/usr/local/bin").join(name)); // Intel brew / npm 預設 prefix
    for c in &candidates {
        if is_executable(c) {
            return c.clone();
        }
    }
    if let Some(h) = &home {
        if let Some(p) = find_in_nvm(&h.join(".nvm/versions/node"), name) {
            return p;
        }
    }
    if let Some(p) = which_via_login_shell(name) {
        return p;
    }
    PathBuf::from(name)
}

// nvm 的 bin 藏在 ~/.nvm/versions/node/<版本>/bin;版本名字串倒序取最新
// (v9 vs v20 的字串排序不精確,但同一顆 CLI 通常只裝在一個版本下,找到就算)
#[cfg(not(windows))]
fn find_in_nvm(versions_dir: &PathBuf, name: &str) -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::fs::read_dir(versions_dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    dirs.sort();
    dirs.reverse();
    dirs.iter()
        .map(|d| d.join("bin").join(name))
        .find(is_executable)
}

// login shell 兜底:-l 會載 .zprofile / .profile(brew shellenv 的標準位置),
// 拿到使用者真實 PATH 再 command -v。蓋不到只寫在 .zshrc 的互動設定,
// 但那類多半是 nvm,上面已直接掃過。name 只來自寫死的 "claude"/"codex",
// 不經使用者輸入,插進 shell 字串安全。
#[cfg(not(windows))]
fn which_via_login_shell(name: &str) -> Option<PathBuf> {
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let out = std::process::Command::new(shell)
        .args(["-lc", &format!("command -v {name}")])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if path.is_empty() {
        return None;
    }
    let p = PathBuf::from(path);
    // command -v 可能吐 alias / function 定義而非路徑,拿可執行檔驗證擋掉
    is_executable(&p).then_some(p)
}

#[cfg(not(windows))]
fn is_executable(p: &PathBuf) -> bool {
    use std::os::unix::fs::PermissionsExt;
    std::fs::metadata(p)
        .map(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
        .unwrap_or(false)
}

// 子行程的 PATH(2026-08-16 mac 使用者回報「測試連線 → codex exit 127;
// env: node: No such file or directory」)。上面的 resolve_* 解決的是
// 「找不找得到 codex」,這裡解決「codex 跑不跑得起來」:npm 裝的 codex /
// claude 是 #!/usr/bin/env node 的 shim,子行程繼承 GUI app 那條只有四個
// 目錄的 PATH,shebang 的 env 找不到 node 就 127 —— 路徑解析修好了也沒用。
//
// 順序:CLI 自己的 bin(npm / nvm / volta / brew 的 node 就在隔壁,命中率最高)
// → login shell 的真實 PATH → 常見 node 安裝目錄 → 原本繼承到的 PATH
// → 都沒有的話,直接反過來找 node 本身(見函式尾端的兜底)。
#[cfg(not(windows))]
pub fn child_path(program: &Path) -> Option<std::ffi::OsString> {
    use std::collections::HashSet;
    let mut dirs: Vec<PathBuf> = Vec::new();
    if let Some(parent) = program.parent().filter(|p| !p.as_os_str().is_empty()) {
        dirs.push(parent.to_path_buf());
    }
    if let Some(p) = login_shell_path() {
        dirs.extend(std::env::split_paths(&p));
    }
    if let Some(h) = std::env::var_os("HOME").map(PathBuf::from) {
        dirs.push(h.join(".volta/bin"));
        dirs.push(h.join(".bun/bin"));
        dirs.push(h.join(".npm-global/bin"));
        // 版本管理器的 shim 目錄:這些人的 node 只在 .zshrc 裡初始化,
        // login shell(-l 只讀 .zprofile)問不到,只能直接掃固定路徑
        dirs.push(h.join(".asdf/shims"));
        dirs.push(h.join(".local/share/mise/shims"));
        dirs.push(h.join(".local/share/fnm/aliases/default/bin"));
        dirs.push(h.join("Library/Application Support/fnm/aliases/default/bin"));
        if let Some(bin) = newest_nvm_node_bin(&h.join(".nvm/versions/node")) {
            dirs.push(bin);
        }
    }
    dirs.push(PathBuf::from("/opt/homebrew/bin"));
    dirs.push(PathBuf::from("/usr/local/bin"));
    if let Some(p) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&p));
    }

    // 最後保險:上面全組完仍然沒有一個目錄裝著 node,就用「找 CLI 的同一套探測」
    // 去找 node 本身(它自帶 login shell `command -v` 兜底),把它的目錄插到最前面。
    // 沒有 node,shim 就是 127 —— 這一步是這個修補的兜底,不是錦上添花。
    if !dirs.iter().any(|d| is_executable(&d.join("node"))) {
        let node = resolve_unix("node");
        if is_executable(&node) {
            if let Some(parent) = node.parent().filter(|p| !p.as_os_str().is_empty()) {
                dirs.insert(0, parent.to_path_buf());
            }
        }
    }

    // 保序去重:命中率高的排前面,重複的目錄不必再掃一次
    let mut seen = HashSet::new();
    dirs.retain(|d| !d.as_os_str().is_empty() && seen.insert(d.clone()));
    std::env::join_paths(dirs).ok()
}

// login shell 的真實 PATH,整個 app 生命週期只取一次(-l 要載 .zprofile /
// .profile,可能上百 ms)。profile 自己印 banner 的情況不少,PATH 用 printf
// 印在最後且不帶換行 → 取最後一段非空內容,再用「含 /」擋掉雜訊行。
#[cfg(not(windows))]
fn login_shell_path() -> Option<String> {
    use std::sync::OnceLock;
    static CACHE: OnceLock<Option<String>> = OnceLock::new();
    CACHE
        .get_or_init(|| -> Option<String> {
            let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
            let out = std::process::Command::new(shell)
                .args(["-lc", "printf %s \"$PATH\""])
                .output()
                .ok()?;
            if !out.status.success() {
                return None;
            }
            let text = String::from_utf8_lossy(&out.stdout);
            let path = text.rsplit('\n').find(|s| !s.trim().is_empty())?.trim().to_string();
            path.contains('/').then_some(path)
        })
        .clone()
}

// node 本身裝在 nvm、CLI 卻裝在別處(brew / volta)時,program 隔壁沒有 node,
// 靠這裡把 nvm 最新版本的 bin 補進 PATH。挑的是「真的有 node 的」那個版本目錄。
#[cfg(not(windows))]
fn newest_nvm_node_bin(versions_dir: &Path) -> Option<PathBuf> {
    let mut dirs: Vec<PathBuf> = std::fs::read_dir(versions_dir)
        .ok()?
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_dir())
        .collect();
    dirs.sort();
    dirs.reverse();
    dirs.into_iter()
        .map(|d| d.join("bin"))
        .find(|b| is_executable(&b.join("node")))
}
