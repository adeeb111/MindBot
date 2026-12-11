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
//! - Before a read, the file is checked again (inside a picked folder, still local, still small), and once more
//!   on the open handle; a file that changed into a placeholder is not read.
//! - Only text-like files are listed, and only up to the given limits.

use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::time::{Duration, UNIX_EPOCH};

/// How far one listing may go.
#[derive(Clone, Copy, Debug)]
pub struct Limits {
    pub max_entries: usize,
    pub max_depth: usize,
    pub max_file_bytes: u64,
}

impl Default for Limits {
    fn default() -> Self {
        Limits { max_entries: 20_000, max_depth: 16, max_file_bytes: 2 * 1024 * 1024 }
    }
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

fn folder_ok(meta: &fs::Metadata) -> bool {
    if meta.file_type().is_symlink() || !meta.is_dir() {
        return false;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        /* links and junctions were caught above (is_symlink). A OneDrive folder is a reparse point too, a cloud one,
           and is listed unless its listing is still in the cloud. */
        return folder_listable(meta.file_attributes());
    }
    #[allow(unreachable_code)]
    true
}

fn millis(meta: &fs::Metadata) -> u64 {
    meta.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Every text-like file under the picked folders, as index entries. Opens folders to list them; never opens a file.
/// Rests a little every few hundred entries, so a big folder never takes over the CPU.
pub fn walk(roots: &[PathBuf], limits: Limits) -> Vec<Entry> {
    let mut out = Vec::new();
    let mut seen_roots: Vec<PathBuf> = Vec::new();
    let mut looked = 0usize;
    for root in roots {
        let Ok(top) = fs::canonicalize(root) else { continue };
        /* a folder picked twice, or inside another picked folder, is listed once */
        if seen_roots.iter().any(|r| top.starts_with(r)) {
            continue;
        }
        seen_roots.push(top.clone());
        let Ok(top_meta) = fs::symlink_metadata(&top) else { continue };
        if !folder_ok(&top_meta) {
            continue;
        }
        let root_text = root.to_string_lossy().to_string();
        /* walked under the name the person picked, so paths read the way they know them */
        let mut stack: Vec<(PathBuf, usize)> = vec![(root.clone(), 0)];
        while let Some((dir, depth)) = stack.pop() {
            let Ok(read) = fs::read_dir(&dir) else { continue };
            let mut items: Vec<fs::DirEntry> = read.filter_map(Result::ok).take(limits.max_entries + 1).collect();
            items.sort_by_key(|e| e.file_name());
            let mut subdirs = Vec::new();
            for item in items {
                if out.len() >= limits.max_entries {
                    return out;
                }
                looked += 1;
                if looked % 256 == 0 {
                    std::thread::sleep(Duration::from_millis(1));
                }
                let name = item.file_name().to_string_lossy().to_string();
                /* DirEntry::metadata does not follow links; on Windows it comes from the listing, with no open */
                let Ok(meta) = item.metadata() else { continue };
                let path = item.path();
                if meta.file_type().is_symlink() {
                    continue;
                }
                if meta.is_dir() {
                    if depth < limits.max_depth && !skip_dir(&name) && folder_ok(&meta) {
                        subdirs.push(path);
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
                    path: path.to_string_lossy().to_string(),
                    root: root_text.clone(),
                    size: meta.len(),
                    modified: millis(&meta),
                    local: why.is_none(),
                    why,
                });
            }
            for d in subdirs.into_iter().rev() {
                stack.push((d, depth + 1));
            }
        }
    }
    out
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

/// Reads one listed file as text, after checking again that it is a plain local file inside a picked folder.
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
           local. A link is caught by symlink_metadata below. */
        match attributes_now(path) {
            Some(a) if cloud_verdict(a).is_none() => {}
            Some(_) => return Err("not on this device".into()),
            None => return Err("gone".into()),
        }
    }
    let meta = fs::symlink_metadata(path).map_err(|e| e.to_string())?;
    if let Some(why) = not_local(&meta) {
        return Err(format!("not readable ({why})"));
    }
    if meta.len() > max_bytes {
        return Err("too big".into());
    }
    let file = fs::File::open(path).map_err(|e| e.to_string())?;
    /* once more on the open handle: opening does not fetch a cloud file, reading would */
    let held = file.metadata().map_err(|e| e.to_string())?;
    if let Some(why) = not_local(&held) {
        return Err(format!("not readable ({why})"));
    }
    let mut buf = Vec::with_capacity(held.len().min(max_bytes) as usize + 1);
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
}
