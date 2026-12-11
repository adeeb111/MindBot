//! Lists and reads the folders a person picked, for MindBot's indexer, without ever making a cloud sync client
//! download a file. Plain Rust, no Tauri, so it can be tested on its own.
//!
//! - Listing reads only directory entries. On Windows a directory entry's metadata comes from the directory listing
//!   itself (FindNextFile), so no file is opened at all. Elsewhere it is lstat, which reads metadata and never data.
//! - A file whose data lives in the cloud is passed over:
//!   Windows: the RECALL_ON_DATA_ACCESS, RECALL_ON_OPEN or OFFLINE attribute (OneDrive "online-only", Dropbox,
//!   iCloud for Windows, Google Drive; all use these Cloud Files attributes).
//!   macOS: the SF_DATALESS flag (iCloud Drive, File Provider).
//!   Linux: size above 0 with no blocks on disk.
//!   Any OS: names like ".report.pdf.icloud".
//! - A folder whose listing lives in the cloud (RECALL_ON_OPEN on a folder) is not opened: listing it would fetch it.
//! - Links and junctions are never followed, so nothing outside a picked folder is reached.
//! - A read opens the file first and then checks the open handle: where it really is (inside a picked folder, not
//!   reached through a link), that it is a plain local file and small enough. Only that handle is read, so a file
//!   or folder swapped for a link between a check and the open is never read.
//! - Only text-like files are listed, and only up to the given limits. A listing says whether it is complete, and
//!   which folders it could not list in full, so nothing kept from those folders is forgotten by mistake.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, UNIX_EPOCH};

/// How far one listing may go.
#[derive(Clone, Copy, Debug)]
pub struct Limits {
    pub max_entries: usize,
    pub max_depth: usize,
    pub max_file_bytes: u64,
    /// How long one listing may take, in milliseconds; past it the listing stops and says it is incomplete.
    pub max_millis: u64,
}

impl Default for Limits {
    fn default() -> Self {
        Limits { max_entries: 20_000, max_depth: 16, max_file_bytes: 2 * 1024 * 1024, max_millis: 120_000 }
    }
}

/// One listing: the files, whether every picked folder was listed in full, and the folders that were not (a folder
/// that could not be opened, a listing error, a cap or the time limit reached, a folder offline or unplugged).
/// Everything under a folder in `incomplete` may still exist; only what is missing from a complete folder is gone.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Listing {
    pub files: Vec<Entry>,
    pub complete: bool,
    pub incomplete: Vec<String>,
}

/// One file offered to the indexer. `why` says why it must not be read, when `local` is false.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Entry {
    pub path: String,
    pub root: String,
    pub size: u64,
    /// Milliseconds since 1970.
    pub modified: u64,
    pub local: bool,
    pub why: Option<&'static str>,
}

/// File kinds MindBot reads as text today. PDF and Office files need a reader and come later.
const TEXT_KINDS: &[&str] = &[
    "txt", "text", "md", "markdown", "csv", "tsv", "json", "log", "html", "htm", "xml", "yaml", "yml", "ini", "cfg",
    "conf", "toml", "rst", "tex", "srt", "vtt", "py", "js", "ts", "tsx", "jsx", "rs", "c", "h", "cpp", "hpp", "cs",
    "java", "kt", "go", "rb", "php", "sh", "ps1", "bat", "sql", "css", "scss", "lua", "swift", "r", "m", "pl",
];

/// Folders that are never anyone's documents: tools, caches, the recycle bin.
const SKIP_DIRS: &[&str] = &[
    "node_modules", "__pycache__", "$recycle.bin", "system volume information", "appdata", "target", "dist",
    "build", "venv", ".venv", "library",
];

pub fn is_text_name(name: &str) -> bool {
    match name.rsplit_once('.') {
        Some((stem, ext)) if !stem.is_empty() => TEXT_KINDS.contains(&ext.to_ascii_lowercase().as_str()),
        _ => false,
    }
}

/// iCloud keeps a file that is not downloaded as ".name.icloud".
pub fn is_placeholder_name(name: &str) -> bool {
    name.to_ascii_lowercase().ends_with(".icloud")
}

fn skip_dir(name: &str) -> bool {
    name.starts_with('.') || SKIP_DIRS.contains(&name.to_ascii_lowercase().as_str())
}

/* Windows file attributes (winnt.h). Kept here so the check is the same, and testable, on every OS. */
pub const ATTR_HIDDEN: u32 = 0x2;
pub const ATTR_SYSTEM: u32 = 0x4;
pub const ATTR_REPARSE_POINT: u32 = 0x400;
pub const ATTR_OFFLINE: u32 = 0x1000;
pub const ATTR_RECALL_ON_OPEN: u32 = 0x40000;
pub const ATTR_RECALL_ON_DATA_ACCESS: u32 = 0x400000;

/// Why a file with these Windows attributes must not be read, or None when its data is on this device.
pub fn cloud_verdict(attrs: u32) -> Option<&'static str> {
    if attrs & (ATTR_RECALL_ON_DATA_ACCESS | ATTR_RECALL_ON_OPEN | ATTR_OFFLINE) != 0 {
        Some("placeholder")
    } else {
        None
    }
}

/// Whether a folder with these Windows attributes may be opened and listed.
pub fn folder_listable(attrs: u32) -> bool {
    attrs & (ATTR_RECALL_ON_OPEN | ATTR_RECALL_ON_DATA_ACCESS | ATTR_OFFLINE) == 0 && attrs & (ATTR_HIDDEN | ATTR_SYSTEM) != (ATTR_HIDDEN | ATTR_SYSTEM)
}

/// Is the data of a file with this metadata on this device? Some(reason) when it is not, or when unsure.
pub fn not_local(meta: &fs::Metadata) -> Option<&'static str> {
    if meta.file_type().is_symlink() {
        return Some("symlink");
    }
    if !meta.is_file() {
        return Some("not-a-file");
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        return cloud_verdict(meta.file_attributes());
    }
    #[cfg(target_os = "macos")]
    {
        use std::os::macos::fs::MetadataExt;
        const SF_DATALESS: u32 = 0x4000_0000;
        if meta.st_flags() & SF_DATALESS != 0 {
            return Some("placeholder");
        }
        return None;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        use std::os::unix::fs::MetadataExt;
        if meta.len() > 0 && meta.blocks() == 0 {
            return Some("not-local");
        }
        return None;
    }
    #[allow(unreachable_code)]
    Some("unsure")
}

fn millis(meta: &fs::Metadata) -> u64 {
    meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Every text-like file under the picked folders, as index entries. Opens folders to list them; never opens a file.
pub fn walk(roots: &[PathBuf], limits: Limits) -> Vec<Entry> {
    list(roots, limits).files
}

/// Why a folder found while listing is not listed: None when it is listed. Folders that are never anyone's
/// documents are passed over on purpose (`Skip`); a folder that could not be listed makes the listing incomplete.
#[cfg_attr(not(windows), allow(dead_code))]
enum Folder {
    List,
    Skip,
    Incomplete,
}

fn folder_kind(meta: &fs::Metadata) -> Folder {
    if meta.file_type().is_symlink() || !meta.is_dir() {
        return Folder::Skip;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        let a = meta.file_attributes();
        if a & (ATTR_HIDDEN | ATTR_SYSTEM) == (ATTR_HIDDEN | ATTR_SYSTEM) {
            return Folder::Skip;
        }
        /* a folder whose listing is still in the cloud: what was read there before may still be there */
        if !folder_listable(a) {
            return Folder::Incomplete;
        }
    }
    Folder::List
}

/// Like `walk`, and also says whether the listing is complete and which folders were not listed in full.
/// Rests a little every few hundred entries, so a big folder never takes over the CPU.
pub fn list(roots: &[PathBuf], limits: Limits) -> Listing {
    let started = Instant::now();
    let mut out = Vec::new();
    let mut incomplete: Vec<String> = Vec::new();
    let mut seen_roots: Vec<PathBuf> = Vec::new();
    let mut looked = 0usize;
    let text = |p: &Path| p.to_string_lossy().to_string();
    for (k, root) in roots.iter().enumerate() {
        let root_text = text(root);
        /* a folder offline or unplugged: nothing under it is known, so nothing under it is gone */
        let Ok(top) = fs::canonicalize(root) else {
            incomplete.push(root_text);
            continue;
        };
        /* a folder picked twice, or inside another picked folder, is listed once */
        if seen_roots.iter().any(|r| top.starts_with(r)) {
            continue;
        }
        seen_roots.push(top.clone());
        let Ok(top_meta) = fs::symlink_metadata(&top) else {
            incomplete.push(root_text);
            continue;
        };
        if !matches!(folder_kind(&top_meta), Folder::List) {
            incomplete.push(root_text);
            continue;
        }
        /* walked under the name the person picked, so paths read the way they know them */
        let mut stack: Vec<(PathBuf, usize)> = vec![(root.clone(), 0)];
        while let Some((dir, depth)) = stack.pop() {
            let stop = |stack: &[(PathBuf, usize)], dir: &Path, incomplete: &mut Vec<String>| {
                incomplete.push(text(dir));
                incomplete.extend(stack.iter().map(|(d, _)| text(d)));
                incomplete.extend(roots[k + 1..].iter().map(|r| text(r)));
            };
            if started.elapsed() > Duration::from_millis(limits.max_millis) {
                stop(&stack, &dir, &mut incomplete);
                return Listing { files: out, complete: false, incomplete };
            }
            let Ok(read) = fs::read_dir(&dir) else {
                incomplete.push(text(&dir));
                continue;
            };
            let mut whole = true;
            let mut items: Vec<fs::DirEntry> = Vec::new();
            for item in read {
                match item {
                    Ok(i) => items.push(i),
                    Err(_) => whole = false,
                }
                if items.len() > limits.max_entries {
                    whole = false;
                    break;
                }
            }
            items.sort_by_key(|e| e.file_name());
            let mut subdirs = Vec::new();
            for item in items {
                if out.len() >= limits.max_entries {
                    stop(&stack, &dir, &mut incomplete);
                    return Listing { files: out, complete: false, incomplete };
                }
                looked += 1;
                if looked % 256 == 0 {
                    std::thread::sleep(Duration::from_millis(1));
                }
                let name = item.file_name().to_string_lossy().to_string();
                /* DirEntry::metadata does not follow links; on Windows it comes from the listing, with no open */
                let Ok(meta) = item.metadata() else {
                    whole = false;
                    continue;
                };
                let path = item.path();
                if meta.file_type().is_symlink() {
                    continue;
                }
                if meta.is_dir() {
                    if skip_dir(&name) {
                        continue;
                    }
                    match folder_kind(&meta) {
                        Folder::List if depth < limits.max_depth => subdirs.push(path),
                        Folder::List | Folder::Incomplete => incomplete.push(text(&path)),
                        Folder::Skip => {}
                    }
                    continue;
                }
                if !meta.is_file() || name.starts_with('.') && !is_placeholder_name(&name) {
                    continue;
                }
                let placeholder = is_placeholder_name(&name);
                let real_name = if placeholder { name.trim_start_matches('.').trim_end_matches(".icloud").to_string() } else { name.clone() };
                if !is_text_name(&real_name) {
                    continue;
                }
                let why = if placeholder { Some("placeholder") } else { not_local(&meta) };
                out.push(Entry {
                    path: text(&path),
                    root: root_text.clone(),
                    size: meta.len(),
                    modified: millis(&meta),
                    local: why.is_none(),
                    why,
                });
            }
            if !whole {
                incomplete.push(text(&dir));
            }
            for d in subdirs.into_iter().rev() {
                stack.push((d, depth + 1));
            }
        }
    }
    let complete = incomplete.is_empty();
    Listing { files: out, complete, incomplete }
}

/// The picked folder this path is inside, judged by where its folder really is (a folder swapped for a link since
/// the listing is caught here).
pub fn inside(path: &Path, roots: &[PathBuf]) -> bool {
    let (Some(parent), Some(name)) = (path.parent(), path.file_name()) else { return false };
    let Ok(real_parent) = fs::canonicalize(parent) else { return false };
    let real = real_parent.join(name);
    roots.iter().any(|r| fs::canonicalize(r).map(|top| real.starts_with(&top) && real != top).unwrap_or(false))
}

#[cfg(windows)]
fn attributes_now(path: &Path) -> Option<u32> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::{GetFileAttributesW, INVALID_FILE_ATTRIBUTES};
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(std::iter::once(0)).collect();
    /* reads the attributes from the folder's index; the file is not opened */
    let a = unsafe { GetFileAttributesW(wide.as_ptr()) };
    if a == INVALID_FILE_ATTRIBUTES { None } else { Some(a) }
}

/* Flags for opening a file without following a link in its last part, and without waiting on a pipe. std has no
   names for them and no new crate is wanted, so they are spelled out where they are known. */
#[cfg(all(target_os = "linux", any(target_arch = "x86", target_arch = "x86_64", target_arch = "riscv64", target_arch = "s390x")))]
const OPEN_FLAGS: i32 = 0o400000 | 0o4000;
#[cfg(all(target_os = "linux", any(target_arch = "arm", target_arch = "aarch64", target_arch = "powerpc", target_arch = "powerpc64")))]
const OPEN_FLAGS: i32 = 0o100000 | 0o4000;
#[cfg(any(target_os = "macos", target_os = "ios", target_os = "freebsd"))]
const OPEN_FLAGS: i32 = 0x100 | 0x4;
#[cfg(all(unix, not(any(
    all(target_os = "linux", any(target_arch = "x86", target_arch = "x86_64", target_arch = "riscv64", target_arch = "s390x", target_arch = "arm", target_arch = "aarch64", target_arch = "powerpc", target_arch = "powerpc64")),
    target_os = "macos", target_os = "ios", target_os = "freebsd"
))))]
const OPEN_FLAGS: i32 = 0;

/// Opens a file for reading. On Unix a link in the last part of the path is refused by the open itself, and a pipe
/// does not make it wait. Nothing is trusted yet: `check_handle` judges what was opened.
pub fn open_for_reading(path: &Path) -> std::io::Result<fs::File> {
    let mut o = fs::OpenOptions::new();
    o.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        o.custom_flags(OPEN_FLAGS);
    }
    o.open(path)
}

/// Where an open file really is, asked of the handle itself: Windows GetFinalPathNameByHandleW, Linux /proc.
/// None where the system can't say; `check_handle` then compares the file's identity instead.
fn handle_path(file: &fs::File) -> Option<PathBuf> {
    #[cfg(windows)]
    {
        use std::ffi::OsString;
        use std::os::windows::ffi::OsStringExt;
        use std::os::windows::io::AsRawHandle;
        use windows_sys::Win32::Storage::FileSystem::GetFinalPathNameByHandleW;
        let mut buf = vec![0u16; 1024];
        loop {
            /* 0: the normalized path with a drive letter, the same form fs::canonicalize gives */
            let n = unsafe { GetFinalPathNameByHandleW(file.as_raw_handle() as _, buf.as_mut_ptr(), buf.len() as u32, 0) } as usize;
            if n == 0 {
                return None;
            }
            if n < buf.len() {
                return Some(PathBuf::from(OsString::from_wide(&buf[..n])));
            }
            if buf.len() >= 1 << 16 {
                return None;
            }
            buf.resize(n + 1, 0);
        }
    }
    #[cfg(target_os = "linux")]
    {
        use std::os::unix::io::AsRawFd;
        let real = fs::read_link(format!("/proc/self/fd/{}", file.as_raw_fd())).ok()?;
        /* a file deleted since it was opened reads as "path (deleted)": not a path inside anything */
        return if real.is_absolute() { Some(real) } else { None };
    }
    #[allow(unreachable_code)]
    {
        let _ = file;
        None
    }
}

/// Judges an open file by its handle, not its name: a plain file with its data on this device, no bigger than the
/// cap, really inside a picked folder, and not reached through a link. Returns the file's size.
pub fn check_handle(file: &fs::File, path: &Path, roots: &[PathBuf], max_bytes: u64) -> Result<u64, String> {
    let held = file.metadata().map_err(|e| e.to_string())?;
    if let Some(why) = not_local(&held) {
        return Err(format!("not readable ({why})"));
    }
    if held.len() > max_bytes {
        return Err("too big".into());
    }
    let (Some(parent), Some(name)) = (path.parent(), path.file_name()) else { return Err("not a file path".into()) };
    /* where the name leads now, with every folder resolved and the file's own name kept as it is */
    let expected = fs::canonicalize(parent).map_err(|_| "gone".to_string())?.join(name);
    match handle_path(file) {
        /* the handle's own path must be that path: a link in its last part would lead somewhere else */
        Some(real) => {
            if real != expected {
                return Err("not the listed file (a link or moved)".into());
            }
        }
        None => {
            /* no path from the handle: the file at the expected path must be the very file that is open */
            #[cfg(unix)]
            {
                use std::os::unix::fs::MetadataExt;
                let there = fs::symlink_metadata(&expected).map_err(|_| "gone".to_string())?;
                if there.file_type().is_symlink() || there.dev() != held.dev() || there.ino() != held.ino() {
                    return Err("not the listed file (a link or moved)".into());
                }
            }
            #[cfg(not(unix))]
            return Err("can't tell where the file is".into());
        }
    }
    let inside = roots.iter().any(|r| fs::canonicalize(r).map(|top| expected.starts_with(&top) && expected != top).unwrap_or(false));
    if !inside {
        return Err("outside the picked folders".into());
    }
    Ok(held.len())
}

/// Reads one listed file as text. Cheap checks on the name come first (and, on Windows, the cloud attributes from the
/// folder's index, since opening a file that is recalled on open would download it). Then the file is opened, the
/// open handle is checked (`check_handle`), and only that handle is read: a file or folder swapped for a link
/// between a check and the open is caught.
pub fn read_text(path: &Path, roots: &[PathBuf], max_bytes: u64) -> Result<String, String> {
    let name = path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    if is_placeholder_name(&name) {
        return Err("cloud placeholder".into());
    }
    if !is_text_name(&name) {
        return Err("not a text file".into());
    }
    if !inside(path, roots) {
        return Err("outside the picked folders".into());
    }
    #[cfg(windows)]
    {
        /* a cloud file kept on this device is a reparse point too, but a cloud one with no recall attribute: it is
           local. A link is caught on the handle. */
        match attributes_now(path) {
            Some(a) if cloud_verdict(a).is_none() => {}
            Some(_) => return Err("not on this device".into()),
            None => return Err("gone".into()),
        }
    }
    /* not a plain file now (a link, a pipe, a folder): not opened at all */
    let meta = fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if let Some(why) = not_local(&meta) {
        return Err(format!("not readable ({why})"));
    }
    let file = open_for_reading(path).map_err(|e| e.to_string())?;
    let size = check_handle(&file, path, roots, max_bytes)?;
    let mut buf = Vec::with_capacity(size.min(max_bytes) as usize + 1);
    file.take(max_bytes + 1).read_to_end(&mut buf).map_err(|e| e.to_string())?;
    if buf.len() as u64 > max_bytes {
        return Err("too big".into());
    }
    decode(&buf)
}

/// Text from bytes: UTF-8 (with or without a BOM) or UTF-16 with a BOM. Binary data is refused.
pub fn decode(bytes: &[u8]) -> Result<String, String> {
    if let Some(rest) = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]) {
        return Ok(String::from_utf8_lossy(rest).into_owned());
    }
    let utf16 = |rest: &[u8], le: bool| {
        let units: Vec<u16> = rest.chunks_exact(2).map(|c| if le { u16::from_le_bytes([c[0], c[1]]) } else { u16::from_be_bytes([c[0], c[1]]) }).collect();
        String::from_utf16_lossy(&units)
    };
    if let Some(rest) = bytes.strip_prefix(&[0xFF, 0xFE]) {
        return Ok(utf16(rest, true));
    }
    if let Some(rest) = bytes.strip_prefix(&[0xFE, 0xFF]) {
        return Ok(utf16(rest, false));
    }
    let sample = &bytes[..bytes.len().min(8192)];
    if sample.iter().filter(|&&b| b == 0).count() > sample.len() / 100 {
        return Err("not text".into());
    }
    Ok(String::from_utf8_lossy(bytes).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn temp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("mindbot-files-{}-{}", name, std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn text_names() {
        assert!(is_text_name("notes.md"));
        assert!(is_text_name("A.TXT"));
        assert!(!is_text_name("photo.jpg"));
        assert!(!is_text_name(".bashrc"));
        assert!(!is_text_name("Makefile"));
        assert!(is_placeholder_name(".plan.txt.icloud"));
    }

    #[test]
    fn cloud_attributes() {
        assert_eq!(cloud_verdict(0x20), None);
        /* OneDrive online-only, and a pinned-off file being recalled */
        assert_eq!(cloud_verdict(ATTR_RECALL_ON_DATA_ACCESS | ATTR_REPARSE_POINT), Some("placeholder"));
        assert_eq!(cloud_verdict(ATTR_RECALL_ON_OPEN), Some("placeholder"));
        assert_eq!(cloud_verdict(ATTR_OFFLINE), Some("placeholder"));
        /* a OneDrive file kept on this device: a reparse point with no recall attribute */
        assert_eq!(cloud_verdict(ATTR_REPARSE_POINT | 0x80000), None);
        assert!(!folder_listable(ATTR_RECALL_ON_OPEN | 0x10));
        assert!(folder_listable(0x10));
    }

    #[test]
    fn walk_lists_text_and_skips_the_rest() {
        let d = temp("walk");
        fs::write(d.join("a.txt"), "hello").unwrap();
        fs::write(d.join("b.jpg"), [1, 2, 3]).unwrap();
        fs::write(d.join(".hidden.md"), "x").unwrap();
        fs::write(d.join(".far.md.icloud"), "x").unwrap();
        fs::create_dir_all(d.join("sub/node_modules")).unwrap();
        fs::write(d.join("sub/c.md"), "# c").unwrap();
        fs::write(d.join("sub/node_modules/d.md"), "no").unwrap();
        let got = walk(&[d.clone()], Limits::default());
        let names: Vec<String> = got.iter().map(|e| Path::new(&e.path).file_name().unwrap().to_string_lossy().to_string()).collect();
        assert_eq!(names, vec![".far.md.icloud", "a.txt", "c.md"]);
        assert_eq!(got[0].why, Some("placeholder"));
        assert!(!got[0].local);
        assert!(got[1].local && got[2].local);
        assert_eq!(got[1].size, 5);
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn walk_keeps_to_its_limits() {
        let d = temp("limits");
        for i in 0..30 {
            fs::write(d.join(format!("f{i:02}.txt")), "x").unwrap();
        }
        assert_eq!(walk(&[d.clone()], Limits { max_entries: 10, ..Limits::default() }).len(), 10);
        /* a folder picked twice is listed once */
        assert_eq!(walk(&[d.clone(), d.clone()], Limits::default()).len(), 30);
        let _ = fs::remove_dir_all(&d);
    }

    #[cfg(unix)]
    #[test]
    fn links_are_not_followed_and_reads_stay_inside() {
        let d = temp("links");
        let outside = temp("outside");
        fs::write(outside.join("secret.txt"), "secret").unwrap();
        std::os::unix::fs::symlink(outside.join("secret.txt"), d.join("link.txt")).unwrap();
        std::os::unix::fs::symlink(&outside, d.join("linkdir")).unwrap();
        fs::write(d.join("ok.txt"), "fine").unwrap();
        let got = walk(&[d.clone()], Limits::default());
        assert_eq!(got.len(), 1);
        assert_eq!(read_text(&d.join("ok.txt"), &[d.clone()], 1024).unwrap(), "fine");
        assert!(read_text(&d.join("link.txt"), &[d.clone()], 1024).is_err());
        assert!(read_text(&d.join("linkdir/secret.txt"), &[d.clone()], 1024).is_err());
        assert!(read_text(&outside.join("secret.txt"), &[d.clone()], 1024).is_err());
        let _ = fs::remove_dir_all(&d);
        let _ = fs::remove_dir_all(&outside);
    }

    #[test]
    fn reads_are_bounded_and_text_only() {
        let d = temp("read");
        fs::write(d.join("big.txt"), vec![b'a'; 2000]).unwrap();
        assert_eq!(read_text(&d.join("big.txt"), &[d.clone()], 1000).unwrap_err(), "too big");
        let mut f = fs::File::create(d.join("bin.txt")).unwrap();
        f.write_all(&[0u8; 400]).unwrap();
        assert!(read_text(&d.join("bin.txt"), &[d.clone()], 1000).is_err());
        fs::write(d.join("u16.txt"), [0xFF, 0xFE, b'h', 0, b'i', 0]).unwrap();
        assert_eq!(read_text(&d.join("u16.txt"), &[d.clone()], 1000).unwrap(), "hi");
        fs::write(d.join("pic.png"), "x").unwrap();
        assert!(read_text(&d.join("pic.png"), &[d.clone()], 1000).is_err());
        let _ = fs::remove_dir_all(&d);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn sparse_files_count_as_elsewhere() {
        let d = temp("sparse");
        let f = fs::File::create(d.join("sparse.txt")).unwrap();
        f.set_len(1 << 20).unwrap();
        let got = walk(&[d.clone()], Limits::default());
        assert_eq!(got[0].why, Some("not-local"));
        assert!(read_text(&d.join("sparse.txt"), &[d.clone()], 4 << 20).is_err());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn listing_says_when_it_is_complete() {
        let d = temp("complete");
        fs::create_dir_all(d.join("sub")).unwrap();
        fs::write(d.join("a.txt"), "a").unwrap();
        fs::write(d.join("sub/b.txt"), "b").unwrap();
        let whole = list(&[d.clone()], Limits::default());
        assert!(whole.complete);
        assert!(whole.incomplete.is_empty());
        assert_eq!(whole.files.len(), 2);
        /* a cap reached: incomplete, and the folder it stopped in is named */
        let capped = list(&[d.clone()], Limits { max_entries: 1, ..Limits::default() });
        assert!(!capped.complete);
        assert!(capped.incomplete.iter().any(|f| f == &d.to_string_lossy()));
        /* too deep to follow: that folder is named, the rest is whole */
        let shallow = list(&[d.clone()], Limits { max_depth: 0, ..Limits::default() });
        assert!(!shallow.complete);
        assert_eq!(shallow.incomplete, vec![d.join("sub").to_string_lossy().to_string()]);
        /* out of time: incomplete */
        let late = list(&[d.clone()], Limits { max_millis: 0, ..Limits::default() });
        assert!(!late.complete);
        assert!(!late.incomplete.is_empty());
        let _ = fs::remove_dir_all(&d);
    }

    #[test]
    fn a_missing_folder_makes_the_listing_incomplete() {
        let d = temp("present");
        fs::write(d.join("a.txt"), "a").unwrap();
        let gone = std::env::temp_dir().join(format!("mindbot-files-unplugged-{}", std::process::id()));
        let got = list(&[gone.clone(), d.clone()], Limits::default());
        assert!(!got.complete);
        assert_eq!(got.incomplete, vec![gone.to_string_lossy().to_string()]);
        /* the folder that is there is still listed */
        assert_eq!(got.files.len(), 1);
        let _ = fs::remove_dir_all(&d);
    }

    #[cfg(unix)]
    #[test]
    fn the_open_handle_is_judged_not_the_name() {
        let d = temp("handle");
        let outside = temp("handle-outside");
        fs::create_dir_all(d.join("sub")).unwrap();
        fs::write(d.join("sub/ok.txt"), "fine").unwrap();
        fs::write(outside.join("ok.txt"), "secret").unwrap();
        let roots = [d.clone()];
        /* the file that is open is the one at the name, inside: fine */
        let f = open_for_reading(&d.join("sub/ok.txt")).unwrap();
        assert_eq!(check_handle(&f, &d.join("sub/ok.txt"), &roots, 1024).unwrap(), 4);
        /* a handle to another file than the name says: refused */
        let other = fs::File::open(outside.join("ok.txt")).unwrap();
        assert!(check_handle(&other, &d.join("sub/ok.txt"), &roots, 1024).is_err());
        /* a folder swapped for a link after the checks on the name: what opens is outside, and is refused */
        fs::remove_dir_all(d.join("sub")).unwrap();
        std::os::unix::fs::symlink(&outside, d.join("sub")).unwrap();
        let swapped = open_for_reading(&d.join("sub/ok.txt")).unwrap();
        assert!(check_handle(&swapped, &d.join("sub/ok.txt"), &roots, 1024).is_err());
        assert!(read_text(&d.join("sub/ok.txt"), &roots, 1024).is_err());
        /* too big, judged on the handle */
        fs::write(d.join("big.txt"), vec![b'a'; 100]).unwrap();
        let big = open_for_reading(&d.join("big.txt")).unwrap();
        assert_eq!(check_handle(&big, &d.join("big.txt"), &roots, 10).unwrap_err(), "too big");
        let _ = fs::remove_dir_all(&d);
        let _ = fs::remove_dir_all(&outside);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn a_link_in_the_last_part_is_not_opened() {
        let d = temp("nofollow");
        fs::write(d.join("real.txt"), "x").unwrap();
        std::os::unix::fs::symlink(d.join("real.txt"), d.join("link.txt")).unwrap();
        assert!(open_for_reading(&d.join("link.txt")).is_err());
        assert!(open_for_reading(&d.join("real.txt")).is_ok());
        let _ = fs::remove_dir_all(&d);
    }
}
