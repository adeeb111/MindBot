//! MindBot's desktop shell. MindBot itself (the TypeScript engine in src/) runs in the window; this side does only
//! what a web page can't: lets the person pick folders, lists them and reads text files from them, through
//! mindbot-files, which never makes a cloud sync client download anything.
//!
//! The window can read only inside the folders the person picked with the folder dialog here. It has no file
//! system, shell or network plugin. It can also see the machine's memory and the names and sizes of its busiest
//! processes (system_snapshot), so MindBot holds back when memory is short.

use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use mindbot_files::{list, read_text, Limits};
use serde::Serialize;
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

struct Folders {
    list: Mutex<Vec<PathBuf>>,
    file: PathBuf,
}

impl Folders {
    fn load(file: PathBuf) -> Self {
        let list = fs::read_to_string(&file)
            .ok()
            .and_then(|s| serde_json::from_str::<Vec<String>>(&s).ok())
            .unwrap_or_default()
            .into_iter()
            .map(PathBuf::from)
            .collect();
        Folders { list: Mutex::new(list), file }
    }
    fn save(&self, list: &[PathBuf]) {
        let text: Vec<String> = list.iter().map(|p| p.to_string_lossy().to_string()).collect();
        if let Some(dir) = self.file.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(&self.file, serde_json::to_string_pretty(&text).unwrap_or_default());
    }
    fn now(&self) -> Vec<PathBuf> {
        self.list.lock().map(|l| l.clone()).unwrap_or_default()
    }
    fn texts(&self) -> Vec<String> {
        self.now().iter().map(|p| p.to_string_lossy().to_string()).collect()
    }
}

#[derive(Serialize)]
struct Listed {
    path: String,
    root: String,
    size: u64,
    modified: u64,
    local: bool,
    why: Option<&'static str>,
}

/// One listing: the files, and whether every folder was listed in full. The window forgets kept files only from
/// folders listed in full, so a folder that is offline, unplugged or cut short by a cap loses nothing.
#[derive(Serialize)]
struct Listing {
    files: Vec<Listed>,
    complete: bool,
    incomplete: Vec<String>,
}

const LIMITS: Limits = Limits { max_entries: 20_000, max_depth: 16, max_file_bytes: 2 * 1024 * 1024, max_millis: 120_000 };

#[tauri::command]
fn folders(state: State<'_, Folders>) -> Vec<String> {
    state.texts()
}

/// Opens the folder dialog. The folder picked is the only kind of permission the window gets.
#[tauri::command]
async fn add_folder(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let picked = tauri::async_runtime::spawn_blocking(move || {
        let chosen = app.dialog().file().set_title("Pick a folder for MindBot to learn from").blocking_pick_folder();
        (app, chosen)
    })
    .await
    .map_err(|e| e.to_string())?;
    let (app, chosen) = picked;
    let state = app.state::<Folders>();
    if let Some(path) = chosen.and_then(|p| p.into_path().ok()) {
        let mut list = state.now();
        if !list.contains(&path) {
            list.push(path);
            state.save(&list);
            if let Ok(mut held) = state.list.lock() {
                *held = list;
            }
        }
    }
    Ok(state.texts())
}

#[tauri::command]
fn remove_folder(state: State<'_, Folders>, path: String) -> Vec<String> {
    let list: Vec<PathBuf> = state.now().into_iter().filter(|p| p.to_string_lossy() != path).collect();
    state.save(&list);
    if let Ok(mut held) = state.list.lock() {
        *held = list;
    }
    state.texts()
}

/// Every text file in the picked folders, with whether it may be read, and whether the listing is complete.
/// Nothing is opened.
#[tauri::command]
async fn list_files(state: State<'_, Folders>) -> Result<Listing, String> {
    let roots = state.now();
    let got = tauri::async_runtime::spawn_blocking(move || list(&roots, LIMITS)).await.map_err(|e| e.to_string())?;
    let files = got
        .files
        .into_iter()
        .map(|e| Listed { path: e.path, root: e.root, size: e.size, modified: e.modified, local: e.local, why: e.why })
        .collect();
    Ok(Listing { files, complete: got.complete, incomplete: got.incomplete })
}

/// One file's text, checked again first: inside a picked folder, on this device, small enough.
#[tauri::command]
async fn read_file(state: State<'_, Folders>, path: String) -> Result<String, String> {
    let roots = state.now();
    tauri::async_runtime::spawn_blocking(move || read_text(&PathBuf::from(path), &roots, LIMITS.max_file_bytes))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
struct Proc { name: String, pid: u32, mem: u64, cpu: f32 }

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    os: Option<String>,
    version: Option<String>,
    arch: String,
    cpus: usize,
    cpu_model: Option<String>,
    mem_total: u64,
    mem_free: u64,
    self_mem: Option<u64>,
    uptime: u64,
    processes: Vec<Proc>,
}

/// The machine as the OS reports it, for MindBot to hold back when memory is short and to answer "what is using my
/// memory?": memory, CPUs, the OS, and the 40 processes using the most memory (names and sizes only, never their
/// command lines or files).
#[tauri::command]
async fn system_snapshot() -> Result<Snapshot, String> {
    use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, RefreshKind, MemoryRefreshKind, CpuRefreshKind};
    let mut sys = System::new_with_specifics(RefreshKind::nothing().with_memory(MemoryRefreshKind::everything()).with_cpu(CpuRefreshKind::nothing())).map_err(|e| e.to_string())?;
    sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_memory());
    let me = sysinfo::get_current_pid().ok();
    let mut processes: Vec<Proc> = sys.processes().iter().filter(|(_, p)| p.thread_kind().is_none()).map(|(pid, p)| Proc { name: p.name().to_string_lossy().into_owned(), pid: pid.as_u32(), mem: p.memory(), cpu: p.cpu_usage() }).collect();
    processes.sort_by(|a, b| b.mem.cmp(&a.mem));
    processes.truncate(40);
    Ok(Snapshot {
        os: System::name().ok(),
        version: System::os_version().ok(),
        arch: std::env::consts::ARCH.to_string(),
        cpus: sys.cpus().len(),
        cpu_model: sys.cpus().first().map(|c| c.brand().trim().to_string()),
        mem_total: sys.total_memory(),
        mem_free: sys.available_memory(),
        self_mem: me.and_then(|pid| sys.process(pid)).map(|p| p.memory()),
        uptime: System::uptime().unwrap_or(0),
        processes,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let file = app.path().app_config_dir()?.join("folders.json");
            app.manage(Folders::load(file));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![folders, add_folder, remove_folder, list_files, read_file, system_snapshot])
        .run(tauri::generate_context!())
        .expect("MindBot could not start");
}
