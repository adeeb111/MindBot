// Windows and PC knowledge said in plain words, for every app's Ask on Windows: what Windows' words mean, what an error
// code says (worked out from the code itself, never guessed), why Windows does some puzzling things, where settings
// and tools are, whether a PC measurement is healthy, what an Event ID means, and what a running process is.
// The companion of net-know.ts (networking). Sources: Microsoft's public documentation of Windows error codes, stop
// codes, Event IDs, file naming rules and Settings pages; rules of thumb are said to be rules of thumb. The process
// notes come from AdeeboMeter (same author). Nothing here changes month to month: patch levels, build numbers and
// lists of exploited apps go stale, so they come through the host, never from a frozen file.

import PROCS from './win-processes.json' with { type: 'json' };

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, '\'').replace(/\s+/g, ' ').trim();

/* ---------- 1. the words ---------- */

/** term → [plain meaning, other names people use]. One or two sentences each. */
export const WIN_TERMS: Record<string, [string, string[]]> = {
  'task manager': ['Windows\' window for what is running: apps, background processes, CPU, memory, disk and network use. Open it with Ctrl+Shift+Esc.', ['taskmgr']],
  process: ['A running program. One app can be several processes (a browser runs one per tab); each has its own memory.', ['running program']],
  service: ['A program Windows runs in the background without a window, often from startup, like Windows Update or the print spooler. Services.msc lists them.', ['windows service', 'background service']],
  'startup apps': ['Programs that start by themselves when you sign in. Many of them slow down start-up; turn off the ones you don\'t need in Settings > Apps > Startup or Task Manager.', ['startup programs', 'startup items', 'start up apps']],
  driver: ['The small program that lets Windows talk to a piece of hardware (Wi-Fi, graphics, printer). Bad or old drivers cause crashes, blue screens and devices that stop working.', ['device driver', 'drivers']],
  'device manager': ['Windows\' list of all hardware and its drivers. A yellow warning sign means a device or driver has a problem. Open it with Win+X, then Device Manager.', ['devmgmt']],
  registry: ['Windows\' central settings database, where Windows and apps keep their settings. Editing it by hand can break things; most changes have a safer place in Settings.', ['windows registry', 'regedit']],
  'user account control': ['The "Do you want to allow this app to make changes?" prompt. It stops programs from getting administrator rights without you saying yes.', ['uac', 'admin prompt']],
  administrator: ['An account (or rights) allowed to change the whole PC: install for everyone, change system settings, read other users\' files. Work PCs often don\'t give it, so some tools can\'t run there.', ['admin', 'admin rights', 'administrator rights', 'elevated', 'run as administrator']],
  'user profile': ['Your own folder, C:\\Users\\<your name>, holding your Desktop, Documents, Downloads and your apps\' settings (AppData).', ['profile folder', 'home folder', 'user folder']],
  appdata: ['A hidden folder in your profile where apps keep their settings, caches and data: Local (this PC only), Roaming (follows you on a work network) and LocalLow. Type %appdata% in the address bar to open it.', ['app data', '%appdata%', 'localappdata']],
  programdata: ['C:\\ProgramData: settings and data that apps share between all users of the PC. Hidden by default.', ['program data']],
  'program files': ['Where apps are installed: C:\\Program Files for 64-bit apps, C:\\Program Files (x86) for 32-bit ones. Changing it needs administrator rights.', ['program files x86']],
  'temp files': ['Files apps make while working and should delete afterwards, in %temp% and C:\\Windows\\Temp. They pile up; files older than a few days are safe to delete.', ['temporary files', '%temp%', 'temp folder']],
  'recycle bin': ['Where deleted files wait before they are really gone. They still take space until you empty it.', ['trash', 'recycle']],
  'page file': ['pagefile.sys: disk space Windows uses as extra memory when RAM is full. Much slower than RAM, which is why a PC short of memory feels slow. Leave it managed by Windows.', ['pagefile', 'pagefile.sys', 'virtual memory', 'swap file', 'swapfile']],
  hibernation: ['Saving everything in memory to disk (hiberfil.sys) and powering off, so the PC resumes where you left it. hiberfil.sys can be several GB.', ['hiberfil', 'hiberfil.sys', 'hibernate']],
  'fast startup': ['A Windows setting that half-hibernates at shut-down so the next start is quicker. Because of it, "Shut down" doesn\'t fully reset Windows; "Restart" does.', ['fast boot']],
  'onedrive files on-demand': ['OneDrive can keep files online only: they show in File Explorer (a cloud icon) but take no space until opened. "Always keep on this device" downloads them.', ['online-only files', 'files on demand', 'onedrive online only']],
  'storage sense': ['Windows\' own clean-up: it empties the Recycle Bin and deletes old temp files and online-only copies on a schedule. Settings > System > Storage.', ['storage settings', 'disk cleanup']],
  'windows update': ['Windows\' updates for security fixes, drivers and new features. Settings > Windows Update. Many updates need a restart to finish.', ['updates', 'wu']],
  'microsoft defender': ['Windows\' built-in antivirus and firewall (Windows Security). "Antimalware Service Executable" in Task Manager is its scanner.', ['windows defender', 'windows security', 'defender', 'msmpeng']],
  smartscreen: ['Windows\' check on downloaded apps and sites. "Windows protected your PC" means the app is unknown to it (often new or unsigned), not necessarily harmful: More info > Run anyway, if you trust it.', ['windows protected your pc', 'microsoft defender smartscreen']],
  'code signing': ['A digital signature on an app that shows who published it and that it hasn\'t been changed. Unsigned apps show "Unknown publisher".', ['signed app', 'unknown publisher', 'digital signature']],
  'safe mode': ['Windows started with only basic drivers and services, to fix problems a normal start can\'t get past. Hold Shift while clicking Restart, then Troubleshoot > Advanced > Startup Settings.', ['safemode']],
  'system restore': ['Takes Windows\' system files, drivers and settings back to an earlier point, without touching your documents. Search "Create a restore point" to see if it is on.', ['restore point']],
  bitlocker: ['Windows\' full-disk encryption. If the PC asks for the BitLocker recovery key, it is usually in your Microsoft account (aka.ms/myrecoverykey) or with your IT department.', ['device encryption', 'bitlocker recovery key']],
  'windows hello': ['Signing in with your face, fingerprint or a PIN instead of your password. The PIN works only on this PC.', ['hello pin']],
  powershell: ['Windows\' modern command line and scripting language. Some commands need it opened as administrator.', ['pwsh', 'windows powershell']],
  'command prompt': ['Windows\' classic command line (cmd.exe), where commands like ipconfig and ping run.', ['cmd', 'cmd.exe', 'command line', 'terminal']],
  winget: ['Windows\' package manager: install and update apps from the command line, like winget upgrade --all.', ['windows package manager']],
  path: ['An environment variable listing the folders Windows searches for programs when you type a command. "Is not recognized as a command" usually means the program\'s folder isn\'t in PATH.', ['path variable', 'environment variables']],
  'file extension': ['The letters after the last dot in a file name (.pdf, .docx, .exe) that tell Windows which app opens it. Show them in File Explorer: View > Show > File name extensions.', ['extension', 'file type']],
  shortcut: ['A small .lnk file that points to a program or file elsewhere. Deleting a shortcut doesn\'t delete what it points to.', ['lnk', 'desktop shortcut']],
  'symbolic link': ['A file-system entry that points to another file or folder, so it appears in two places while existing once. Junctions are the folder-only kind.', ['symlink', 'junction', 'mklink', 'reparse point']],
  ntfs: ['Windows\' main file system: big files, permissions, encryption and compression. Mac can read it but not write without extra software.', []],
  fat32: ['An old file system every device can read, but no single file can be 4 GB or bigger.', ['fat 32', 'fat']],
  exfat: ['A file system for USB sticks and SD cards that Windows, Mac, cameras and phones can all read and write, with no 4 GB file limit.', ['ex fat']],
  'blue screen': ['When Windows hits an error it can\'t recover from, it stops with a blue (or black) screen and a stop code, then restarts. One-offs happen; repeated ones point to a driver or hardware.', ['bsod', 'blue screen of death', 'stop code', 'stop error', 'bugcheck', 'black screen of death']],
  'event viewer': ['Windows\' logs of what happened: errors, crashes, shut-downs, sign-ins. Each entry has an Event ID. Open it with Win+X, then Event Viewer.', ['eventvwr', 'event log', 'windows logs']],
  'reliability monitor': ['A day-by-day chart of crashes, failed updates and installs. Search "reliability history". The easiest way to see what started going wrong and when.', ['reliability history']],
  'resource monitor': ['A deeper Task Manager: which process uses the disk, which files, which network connections. Run resmon.', ['resmon']],
  'bios': ['The firmware that starts the PC before Windows (on modern PCs, UEFI). Settings like boot order and virtualisation live there.', ['uefi', 'firmware', 'bios settings']],
  'secure boot': ['A UEFI feature that only starts signed boot software, to stop malware from loading before Windows. Windows 11 needs it supported.', []],
  tpm: ['Trusted Platform Module: a security chip (or part of the CPU) that holds encryption keys. Windows 11 needs TPM 2.0.', ['tpm 2.0', 'trusted platform module']],
  ssd: ['Solid-state drive: storage with no moving parts, many times faster than a hard disk. A PC on an old hard disk is the most common reason it feels slow.', ['solid state drive', 'nvme', 'm.2']],
  hdd: ['Hard disk drive: spinning platters. Cheap and large but slow; "Disk 100%" in Task Manager is common on PCs that still boot from one.', ['hard disk', 'hard drive', 'spinning disk']],
  'clean boot': ['Starting Windows with only Microsoft\'s services and no startup apps, to find which program causes a problem. Done in msconfig.', ['msconfig']],
  'microsoft store': ['Windows\' app store. Apps from it update by themselves and install without administrator rights.', ['windows store', 'ms store']],
  'windows sandbox': ['A throw-away copy of Windows in a window, for trying unknown apps safely; everything is wiped when you close it. Pro and Enterprise only.', ['sandbox']],
  'remote desktop': ['Using another PC as if you sat at it (mstsc). Receiving connections needs Windows Pro; port TCP 3389.', ['rdp', 'mstsc']],
  'hosts file': ['C:\\Windows\\System32\\drivers\\etc\\hosts: a list that sends names to addresses before DNS is asked. A wrong line there sends a site to the wrong place.', ['hosts']],
  'proxy settings': ['Settings > Network & internet > Proxy. A wrong proxy left on (often by a work network or an old VPN) makes browsers fail while ping still works.', ['windows proxy']],
};
const WIN_TERM_OF = new Map<string, string>();
for (const [t, [, also]] of Object.entries(WIN_TERMS)) { WIN_TERM_OF.set(t, t); for (const a of also) if (!WIN_TERM_OF.has(a)) WIN_TERM_OF.set(a, t); }
/** The Windows term a word or phrase names, or null. */
export const winTermOf = (w: string): string | null => {
  const x = norm(w).replace(/^(?:a|an|the|windows'? ?|my )\s*/, '');
  return WIN_TERM_OF.get(x) ?? WIN_TERM_OF.get(x.replace(/s$/, '')) ?? null;
};

/* ---------- 2. error codes, read from the code itself ---------- */

/** Win32 error codes Windows shows most (winerror.h), in plain words, with the first thing to try. */
export const WIN32: Record<number, string> = {
  0: 'The operation completed successfully: not an error.',
  1: 'Incorrect function: the program asked for something this device or driver doesn\'t do.',
  2: 'The file wasn\'t found: it was moved, renamed or deleted, or the path has a typo.',
  3: 'The path wasn\'t found: a folder in the path doesn\'t exist (or a drive letter changed).',
  4: 'Too many files are open: close some programs, or restart the one that failed.',
  5: 'Access is denied: this account isn\'t allowed. The file may be in use or protected, need administrator rights, or be blocked by antivirus.',
  6: 'The handle is invalid: a program bug or a device that went away mid-use. Restart the program.',
  8: 'Not enough memory to finish: close programs, or restart.',
  13: 'The data is invalid: the file or setting is damaged or in the wrong format.',
  14: 'Not enough memory (storage) to finish: close programs, or restart.',
  15: 'The drive can\'t be found: a USB drive or network drive was removed, or its letter changed.',
  19: 'The media is write-protected: a switch on the SD card, a read-only USB stick, or a disk set to read-only.',
  21: 'The device isn\'t ready: a drive that is asleep, ejected or still connecting.',
  23: 'Data error (cyclic redundancy check): the disk couldn\'t read the data back correctly. A failing disk, USB stick or scratched disc; copy what you can and check the disk (chkdsk).',
  32: 'The file is in use by another process: a program has it open. Close it (or find it in Resource Monitor, Associated Handles) and try again.',
  33: 'Part of the file is locked by another process.',
  38: 'Reached the end of the file: the file is shorter than expected, often cut off or damaged.',
  39: 'The disk is full.',
  50: 'The request isn\'t supported by this device, drive or version of Windows.',
  53: 'The network path wasn\'t found: the PC or share name is wrong, the other PC is off, or file sharing/network discovery is off.',
  59: 'An unexpected network error: the connection to the share dropped mid-way.',
  64: 'The network name is no longer available: the connection to the share dropped.',
  67: 'The network name can\'t be found: the share name is wrong or the share was removed.',
  80: 'The file already exists.',
  87: 'The parameter is incorrect: a wrong option, a damaged setting, or a drive that needs formatting.',
  112: 'There isn\'t enough space on the disk.',
  122: 'The buffer is too small: a program bug; restarting the program usually gets past it.',
  123: 'The file name, folder name or volume label isn\'t valid: it has a character Windows doesn\'t allow (<>:"/\\|?*).',
  126: 'The module (a DLL) wasn\'t found: the program\'s install is incomplete or a runtime it needs is missing. Reinstall the program.',
  127: 'The procedure wasn\'t found in a DLL: mismatched versions of a program\'s files. Reinstall or update the program.',
  145: 'The folder isn\'t empty.',
  183: 'Can\'t create a file that already exists.',
  193: 'Not a valid Win32 application: the file is damaged, or built for another kind of PC (32/64-bit, ARM).',
  206: 'The file name or path is too long (over 260 characters). Move it to a shorter folder, or turn on long paths.',
  225: 'Windows Security found a virus or unwanted software in the file, so the operation was stopped.',
  267: 'The folder name isn\'t valid.',
  740: 'The operation needs administrator rights (elevation): run the program as administrator.',
  995: 'The operation was cancelled, because the program or a thread stopped.',
  1053: 'The service didn\'t start in time: it is stuck or waiting on something. Restart the PC; if it repeats, reinstall the program.',
  1060: 'That service isn\'t installed.',
  1062: 'The service hasn\'t been started.',
  1067: 'The process ended unexpectedly.',
  1155: 'No app is set to open this kind of file: choose one in Settings > Apps > Default apps.',
  1223: 'You (or a prompt) cancelled the operation.',
  1231: 'The network location can\'t be reached: no route to it (wrong network, VPN off, cable or Wi-Fi down).',
  1314: 'A required privilege isn\'t held: the account lacks a right this needs (often administrator).',
  1326: 'The user name or password is incorrect.',
  1392: 'The file or folder is corrupted and unreadable: run chkdsk on the drive.',
  1450: 'Not enough system resources to finish: close programs, or restart.',
  1460: 'The operation timed out.',
  1603: 'A fatal error during installation: often something the installer needs is busy or missing. Restart, then install again.',
  1618: 'Another installation is already running: wait for it (or Windows Update) to finish.',
  1638: 'Another version of this app is already installed: uninstall it first, or update it instead.',
  1722: 'The RPC server is unavailable: the other PC or service didn\'t answer (off, blocked by a firewall, or a service stopped).',
  10013: 'Socket access was denied: a firewall or another program blocks this port.',
  10048: 'The address and port are already in use: another program is already listening on that port.',
  10051: 'The network is unreachable: no route to that network (no internet, or a wrong gateway).',
  10054: 'The connection was reset by the other side.',
  10060: 'The connection timed out: nothing answered (a firewall dropping it, the server off, or no route back).',
  10061: 'The connection was refused: the PC was reached, but nothing listens on that port.',
  10065: 'No route to the host.',
  11001: 'The host wasn\'t found: the name doesn\'t resolve (DNS, or a typo).',
  11004: 'The name exists but has no address of the kind asked for (DNS has no record).',
  12002: 'The request timed out (WinHTTP/WinINet): the server or a proxy didn\'t answer in time.',
  12007: 'The server name couldn\'t be resolved: DNS failed, or a proxy is set that doesn\'t work.',
  12029: 'Couldn\'t connect to the server: blocked by a firewall or proxy, or the server is down.',
  12030: 'The connection to the server was ended early.',
  12152: 'The server sent an answer that couldn\'t be read.',
  12175: 'A secure (TLS) connection failed: often the PC\'s date and time are wrong, or something on the network inspects HTTPS.',
};

/** Error codes that are HRESULTs of their own (not Win32 errors wrapped in one). */
export const HRESULTS: Record<string, string> = {
  '80004001': 'Not implemented (E_NOTIMPL): the program doesn\'t support this.',
  '80004002': 'No such interface (E_NOINTERFACE): usually a damaged or mismatched program registration. Repair or reinstall the program.',
  '80004005': 'Unspecified error (E_FAIL): Windows doesn\'t say more. Look for a more specific code in Event Viewer or the program\'s log.',
  '8000ffff': 'Unexpected failure (E_UNEXPECTED): often a damaged update or setting. Restart, then try again.',
  '800f081f': 'Windows can\'t find the files it needs to install a feature or repair itself (CBS_E_SOURCE_MISSING). Run DISM /Online /Cleanup-Image /RestoreHealth with internet access, then try again.',
  '800f0922': 'An update couldn\'t install: commonly no connection to the update servers (a VPN or proxy in the way) or too little space on the System Reserved partition.',
  '80240034': 'An update failed to download (WU_E_DOWNLOAD_FAILED): restart and try again; check the connection and free space.',
  '80244022': 'The update server is busy (HTTP 503). Try again later.',
  '8024402c': 'The update server\'s name couldn\'t be resolved: DNS or a proxy setting is wrong.',
  '8024a105': 'Windows Update hit a problem downloading; it usually clears after a restart.',
  '80073cf3': 'An app package failed its checks: a dependency is missing or a newer version is in the way. Update the Store and try again.',
};

/** Blue-screen stop codes: name → [code, what it means, first thing to try]. */
export const STOP_CODES: Record<string, [number, string, string]> = {
  IRQL_NOT_LESS_OR_EQUAL: [0x0a, 'A driver reached for memory it wasn\'t allowed to touch.', 'update drivers (network, graphics, chipset) and undo any recent driver install'],
  DRIVER_IRQL_NOT_LESS_OR_EQUAL: [0xd1, 'A driver used a wrong memory address; the file named on the screen (like netio.sys or a .sys file) is usually the culprit.', 'update or roll back that driver'],
  PAGE_FAULT_IN_NONPAGED_AREA: [0x50, 'Windows looked for data in memory that wasn\'t there: a driver, antivirus, or faulty RAM.', 'update drivers, then run Windows Memory Diagnostic'],
  KMODE_EXCEPTION_NOT_HANDLED: [0x1e, 'A driver hit an error it didn\'t handle.', 'update or roll back the driver named on the screen'],
  SYSTEM_SERVICE_EXCEPTION: [0x3b, 'A system process or driver hit an error moving from an app\'s request into Windows.', 'update graphics and other drivers; run sfc /scannow'],
  SYSTEM_THREAD_EXCEPTION_NOT_HANDLED: [0x7e, 'A Windows thread hit an error it didn\'t handle, usually a driver.', 'update or roll back the driver named on the screen'],
  MEMORY_MANAGEMENT: [0x1a, 'Something went wrong managing memory: faulty RAM or a driver.', 'run Windows Memory Diagnostic (mdsched)'],
  CRITICAL_PROCESS_DIED: [0xef, 'A process Windows can\'t live without stopped: damaged system files, a bad update, or a failing disk.', 'run sfc /scannow and DISM, and check the disk'],
  DPC_WATCHDOG_VIOLATION: [0x133, 'A driver took too long to answer, often a storage (SSD) driver or firmware.', 'update the SSD firmware and storage/chipset drivers'],
  WHEA_UNCORRECTABLE_ERROR: [0x124, 'The hardware itself reported an error: CPU, RAM, overheating, or an overclock.', 'remove any overclock, check temperatures, test the RAM'],
  VIDEO_TDR_FAILURE: [0x116, 'The graphics driver stopped answering and couldn\'t be restarted.', 'update (or cleanly reinstall) the graphics driver; check the GPU isn\'t overheating'],
  THREAD_STUCK_IN_DEVICE_DRIVER: [0xea, 'A device driver, usually graphics, got stuck waiting on the hardware.', 'update the graphics driver'],
  INACCESSIBLE_BOOT_DEVICE: [0x7b, 'Windows lost access to the disk it starts from: a storage driver, a BIOS change (AHCI/RAID), or a failing disk.', 'undo recent BIOS storage changes; use Startup Repair'],
  KERNEL_SECURITY_CHECK_FAILURE: [0x139, 'Windows found its own data damaged: a driver, faulty RAM, or damaged system files.', 'update drivers, run sfc /scannow, test the RAM'],
  KERNEL_DATA_INPAGE_ERROR: [0x7a, 'Windows couldn\'t read data back from the disk into memory: a failing disk or loose cable.', 'check the disk (chkdsk and its health), reseat cables'],
  NTFS_FILE_SYSTEM: [0x24, 'A problem in the disk\'s file system.', 'run chkdsk /f on the drive'],
  UNEXPECTED_KERNEL_MODE_TRAP: [0x7f, 'The processor hit an error Windows didn\'t expect: often hardware (RAM, overheating) or a driver.', 'check temperatures and RAM, update drivers'],
  CLOCK_WATCHDOG_TIMEOUT: [0x101, 'A processor core stopped answering: the CPU, its power, or overclocking.', 'remove any overclock, update the BIOS'],
  DRIVER_POWER_STATE_FAILURE: [0x9f, 'A driver didn\'t handle sleep or wake properly.', 'update drivers, especially Wi-Fi, USB and graphics'],
  BAD_POOL_HEADER: [0x19, 'Memory Windows hands out to drivers was damaged, usually by a driver or antivirus.', 'update drivers and the antivirus'],
  CRITICAL_STRUCTURE_CORRUPTION: [0x109, 'Windows\' own core code or data was changed: a driver, faulty RAM, or other software.', 'update drivers, test the RAM'],
  MACHINE_CHECK_EXCEPTION: [0x9c, 'The CPU reported a hardware error.', 'check temperatures and power, remove any overclock'],
  BUGCODE_USB_DRIVER: [0xfe, 'A USB driver hit an error.', 'unplug USB devices, update chipset and USB drivers'],
};
const STOP_BY_NUM = new Map<number, string>(Object.entries(STOP_CODES).map(([k, v]) => [v[0], k]));

/** Facility 7 (FACILITY_WIN32) in an HRESULT: 0x8007XXXX carries Win32 error XXXX. */
export function decodeCode(raw: string, blueScreen = false): string | null {
  let s = raw.trim().toLowerCase();
  let n: number | null = null, hex = false;
  if (/^-\d+$/.test(s)) { n = (Number(s) >>> 0); hex = true; }
  else if (/^0x[0-9a-f]{1,8}$/.test(s)) { n = parseInt(s.slice(2), 16) >>> 0; hex = true; }
  else if (/^[0-9a-f]{8}$/.test(s) && /[a-f]/.test(s) || /^8[0-9a-f]{7}$/.test(s)) { n = parseInt(s, 16) >>> 0; hex = true; }
  else if (/^\d{1,5}$/.test(s)) n = Number(s);
  if (n === null) return null;
  const h8 = n.toString(16).padStart(8, '0');
  if (hex && n >= 0x80000000) {
    if (HRESULTS[h8]) return `0x${h8.toUpperCase()}: ${HRESULTS[h8]}`;
    const facility = (n >>> 16) & 0x1fff, code = n & 0xffff;
    if (facility === 7) {
      const w = WIN32[code];
      return w ? `0x${h8.toUpperCase()} is Windows error ${code} wrapped in an HRESULT (0x8007 + the error in hex): ${w}`
        : `0x${h8.toUpperCase()} is Windows error ${code} wrapped in an HRESULT (0x8007 + the error in hex). I don't know error ${code}; "net helpmsg ${code}" in a command prompt prints Windows' own words for it.`;
    }
    if (facility === 0x24) return `0x${h8.toUpperCase()} is a Windows Update error (facility 0x24). The update log or Settings > Windows Update > Update history shows which update; restarting and trying again clears many of them.`;
    if (facility === 0xf) return `0x${h8.toUpperCase()} is a Windows servicing (setup and repair) error. Running DISM /Online /Cleanup-Image /RestoreHealth, then the update again, fixes many of them.`;
    return null;
  }
  if (!hex && WIN32[n] !== undefined) return `Windows error ${n}: ${WIN32[n]}`;
  /* a small hex number is a stop code only on a blue screen (0x7B is a stop code there, Windows error 123 elsewhere) */
  if (hex && blueScreen && STOP_BY_NUM.has(n)) { const k = STOP_BY_NUM.get(n)!; return stopText(k); }
  if (hex && WIN32[n] !== undefined) return `Windows error ${n} (0x${n.toString(16).toUpperCase()}): ${WIN32[n]}`;
  return null;
}
function stopText(k: string): string {
  const [code, what, first] = STOP_CODES[k];
  return `${k} (stop code 0x${code.toString(16).toUpperCase().padStart(8, '0')}): ${what} First, ${first}. One blue screen can be chance; the same one again means it is real.`;
}

/* ---------- 3. why Windows does what it does: worked out, not looked up ---------- */

const UNIT: Record<string, number> = { kb: 1e3, mb: 1e6, gb: 1e9, tb: 1e12, pb: 1e15 };
/** A drive sold as `n` units shows less in Windows: makers count 1 GB as 1,000,000,000 bytes, Windows counts GB as
 *  1,073,741,824 (2^30) but still writes "GB". Nothing is missing. */
export function driveShows(n: number, unit: string): string {
  const bytes = n * (UNIT[unit.toLowerCase()] ?? 1e9);
  const gib = bytes / 2 ** 30, tib = bytes / 2 ** 40;
  const shown = tib >= 1 ? `${tib.toFixed(2)} TB` : `${gib >= 100 ? Math.round(gib) : gib.toFixed(1)} GB`;
  return `A ${n} ${unit.toUpperCase()} drive shows about ${shown} in Windows. Drive makers count 1 ${unit.toUpperCase()} as ${(UNIT[unit.toLowerCase()] ?? 1e9).toLocaleString('en-US')} bytes; Windows counts in powers of 1024 (1 GB = 1,073,741,824 bytes) but still writes "GB". Nothing is missing - the same bytes, counted two ways. (A little more goes to the recovery partition.)`;
}

const RESERVED = ['con', 'prn', 'aux', 'nul', ...Array.from({ length: 9 }, (_, i) => `com${i + 1}`), ...Array.from({ length: 9 }, (_, i) => `lpt${i + 1}`)];
/** Whether Windows allows a file or folder name, and why not. */
export function nameProblem(name: string): string | null {
  const bad = [...new Set(name.match(/[<>:"/\\|?*]/g) ?? [])];
  if (bad.length) return `Windows doesn't allow ${bad.map(c => `"${c}"`).join(', ')} in a name: < > : " / \\ | ? * are reserved for paths and wildcards.`;
  if (/[\x00-\x1f]/.test(name)) return 'The name has an invisible control character, which Windows doesn\'t allow.';
  const stem = name.split('.')[0].trim().toLowerCase();
  if (RESERVED.includes(stem)) return `"${name}" can't be used: ${stem.toUpperCase()} is a device name kept from DOS (with CON, PRN, AUX, NUL, COM1-9 and LPT1-9), even with an extension added.`;
  if (/[. ]$/.test(name)) return 'Windows drops a dot or space at the end of a name, so a name can\'t end with one.';
  if (name.length > 255) return `The name is ${name.length} characters; one name can be at most 255.`;
  return null;
}

const LIMITS: [RegExp, string][] = [
  [/\bfat ?32\b.*\b(?:4 ?gb|4gb|large|big|too (?:large|big)|limit|max)|\b(?:file|it)\b.*\btoo (?:large|big) for the destination file system\b|\btoo (?:large|big) for the destination\b/i,
    'FAT32 can\'t hold a single file of 4 GB or more (the limit is 4 GiB minus one byte, because sizes are kept in 32 bits). Format the drive as exFAT (works on Windows, Mac, TVs and cameras) or NTFS (Windows), after copying off what is on it.'],
  [/\b(?:path|file ?name)s?\b.*\b(?:too long|260|max(?:imum)? (?:length|path))|\bmax_path\b|\b260 characters?\b/i,
    'Windows paths are limited to 260 characters by default (MAX_PATH): the drive, every folder and the file name together. Move or rename into a shorter folder, or turn on long paths (the LongPathsEnabled policy; each app must support it too).'],
  [/\bfat ?32\b.*\b(?:32 ?gb|format|bigger than)|\bcan'?t format\b.*\bfat ?32\b/i,
    'Windows\' own format tool won\'t make a FAT32 drive bigger than 32 GB, though FAT32 itself goes to 2 TB. For bigger drives use exFAT, which almost everything reads now.'],
  [/\b(?:size on disk|size and size on disk)\b/i,
    '"Size" is what the file holds; "size on disk" is the space it takes, rounded up to whole clusters (usually 4 KB each), less if compressed, and 0 for OneDrive online-only files.'],
];

/* ---------- 4. where things are ---------- */

/** what → [where in Settings, its ms-settings: page]. */
export const SETTINGS: [RegExp, string, string][] = [
  [/\b(?:storage|disk space|free (?:up )?space|clean ?up|storage sense)\b/i, 'Settings > System > Storage', 'ms-settings:storagesense'],
  [/\b(?:uninstall|installed apps|remove (?:an )?apps?|apps and features|programs and features)\b/i, 'Settings > Apps > Installed apps', 'ms-settings:appsfeatures'],
  [/\b(?:default apps?|open (?:\w+ )?with|default (?:browser|program))\b/i, 'Settings > Apps > Default apps', 'ms-settings:defaultapps'],
  [/\b(?:startup apps?|startup programs?|start ?up)\b/i, 'Settings > Apps > Startup', 'ms-settings:startupapps'],
  [/\b(?:windows update|updates?|update history)\b/i, 'Settings > Windows Update', 'ms-settings:windowsupdate'],
  [/\b(?:wi-?fi|wifi|wireless) (?:settings|networks?|options)\b|\bknown networks\b|\bforget (?:a )?(?:wi-?fi|network)\b/i, 'Settings > Network & internet > Wi-Fi', 'ms-settings:network-wifi'],
  [/\bnetwork (?:settings|status)\b|\bnetwork reset\b/i, 'Settings > Network & internet (Network reset is under Advanced network settings)', 'ms-settings:network-status'],
  [/\bproxy\b/i, 'Settings > Network & internet > Proxy', 'ms-settings:network-proxy'],
  [/\bvpn\b/i, 'Settings > Network & internet > VPN', 'ms-settings:network-vpn'],
  [/\b(?:display|screen) (?:settings|resolution|scale|scaling)|\b(?:resolution|scaling|text size)\b/i, 'Settings > System > Display', 'ms-settings:display'],
  [/\b(?:sound|audio|speakers?|microphone|mic) (?:settings|output|input)\b|\boutput device\b/i, 'Settings > System > Sound', 'ms-settings:sound'],
  [/\b(?:power|battery|sleep) (?:settings|mode|saver|options)|\bbattery saver\b|\bpower plan\b/i, 'Settings > System > Power & battery', 'ms-settings:powersleep'],
  [/\b(?:bluetooth|pair)\b/i, 'Settings > Bluetooth & devices', 'ms-settings:bluetooth'],
  [/\bprinters?\b/i, 'Settings > Bluetooth & devices > Printers & scanners', 'ms-settings:printers'],
  [/\b(?:privacy|camera access|microphone access|location (?:access|services))\b/i, 'Settings > Privacy & security', 'ms-settings:privacy'],
  [/\b(?:windows security|antivirus|virus (?:scan|protection)|defender)\b/i, 'Windows Security (Settings > Privacy & security > Windows Security)', 'windowsdefender:'],
  [/\b(?:sign-?in options|windows hello|pin|password)\b/i, 'Settings > Accounts > Sign-in options', 'ms-settings:signinoptions'],
  [/\b(?:date|time|time ?zone|clock)\b/i, 'Settings > Time & language > Date & time', 'ms-settings:dateandtime'],
  [/\b(?:language|keyboard layout)\b/i, 'Settings > Time & language > Language & region', 'ms-settings:regionlanguage'],
  [/\b(?:notifications?|do not disturb|focus)\b/i, 'Settings > System > Notifications', 'ms-settings:notifications'],
  [/\b(?:recovery|reset (?:this|my) pc|reinstall windows|advanced startup)\b/i, 'Settings > System > Recovery', 'ms-settings:recovery'],
  [/\b(?:about (?:this|my) pc|pc name|device specifications|windows version|system info)\b/i, 'Settings > System > About', 'ms-settings:about'],
];

/** Keyboard shortcuts: what → keys. */
export const SHORTCUTS: [RegExp, string, string][] = [
  [/\bscreenshot|screen ?shot|snip|capture (?:the )?screen|print ?screen\b/i, 'Win+Shift+S', 'takes a screenshot of a part of the screen (PrtScn takes the whole screen; Win+PrtScn saves it to Pictures\\Screenshots)'],
  [/\btask manager\b/i, 'Ctrl+Shift+Esc', 'opens Task Manager'],
  [/\b(?:file explorer|explorer|my files)\b/i, 'Win+E', 'opens File Explorer'],
  [/\bsettings\b/i, 'Win+I', 'opens Settings'],
  [/\block (?:the |my )?(?:pc|screen|computer)\b/i, 'Win+L', 'locks the PC'],
  [/\bclipboard(?: history)?\b|\bpaste history\b/i, 'Win+V', 'opens clipboard history (turn it on the first time)'],
  [/\bemoji\b/i, 'Win+.', 'opens the emoji panel'],
  [/\b(?:switch (?:between )?(?:apps|windows)|alt ?tab)\b/i, 'Alt+Tab', 'switches between open windows'],
  [/\b(?:show (?:the )?desktop|minimi[sz]e (?:all|everything))\b/i, 'Win+D', 'shows the desktop (again to bring windows back)'],
  [/\bsnap\b|\bside by side\b|\bsplit (?:the )?screen\b/i, 'Win+Left / Win+Right (Win+Z for layouts)', 'snaps a window to half the screen'],
  [/\bvirtual desktops?\b|\bnew desktop\b/i, 'Win+Ctrl+D', 'adds a virtual desktop (Win+Ctrl+Left/Right to switch)'],
  [/\b(?:run (?:box|dialog)|win\+r)\b/i, 'Win+R', 'opens Run, for commands like %temp% or msconfig'],
  [/\b(?:power user menu|win\+x|quick link menu)\b/i, 'Win+X', 'opens the menu with Device Manager, Event Viewer, Terminal and more'],
  [/\bproject(?:ion)?\b|\bsecond (?:screen|monitor)\b|\bextend (?:the )?display\b/i, 'Win+P', 'chooses how a second screen is used (duplicate, extend)'],
  [/\b(?:graphics|display) driver (?:restart|reset)\b|\bblack screen\b/i, 'Win+Ctrl+Shift+B', 'restarts the graphics driver (the screen blinks)'],
  [/\b(?:undo close(?:d)? tab|reopen (?:a )?closed tab)\b/i, 'Ctrl+Shift+T', 'reopens the last closed browser tab'],
];

/** Built-in commands: name → [what it does, needs administrator]. */
export const COMMANDS: Record<string, [string, boolean]> = {
  'ipconfig /all': ['shows every network adapter with its address, gateway, DNS servers and MAC address', false],
  'ipconfig /flushdns': ['clears the PC\'s DNS cache, so names are looked up fresh (fixes sites that moved)', false],
  'ipconfig /release': ['gives back the address DHCP lent this PC (follow with /renew)', false],
  'ipconfig /renew': ['asks DHCP for an address again', false],
  ping: ['checks whether an address answers and how long the round trip takes (-n 50 for 50 tries)', false],
  tracert: ['lists every router on the way to an address', false],
  pathping: ['traceroute plus loss at each hop, over about five minutes', false],
  nslookup: ['asks DNS for a name\'s address (nslookup example.com 1.1.1.1 asks a chosen server)', false],
  'netstat -ano': ['lists connections and listening ports with the process ID of each', false],
  'route print': ['shows the routing table', false],
  'arp -a': ['shows the MAC addresses this PC has learned on the local network', false],
  getmac: ['shows the MAC addresses of this PC\'s adapters', false],
  'netsh wlan show interfaces': ['shows the Wi-Fi connection: network, signal (%), channel, speed', false],
  'netsh wlan show wlanreport': ['writes an HTML report of Wi-Fi connections and drops over three days', true],
  'netsh winsock reset': ['resets Windows\' network stack settings (restart afterwards)', true],
  'sfc /scannow': ['checks Windows\' own system files and repairs damaged ones', true],
  'dism /online /cleanup-image /restorehealth': ['repairs the store sfc repairs from, using Windows Update; run before sfc when sfc can\'t fix things', true],
  'chkdsk': ['checks a disk\'s file system for errors (chkdsk C: /f fixes them, at the next restart for the system drive)', true],
  'powercfg /batteryreport': ['writes battery-report.html: design capacity, full charge capacity (wear) and usage history', false],
  'powercfg /energy': ['watches for 60 seconds and reports what stops sleep or wastes power', true],
  'powercfg /requests': ['shows what is keeping the PC awake right now', true],
  tasklist: ['lists running processes (tasklist /svc shows the services inside each)', false],
  systeminfo: ['shows Windows version, install date, last boot, memory and installed updates', false],
  msinfo32: ['opens System Information: hardware, drivers, BIOS version', false],
  resmon: ['opens Resource Monitor', false],
  perfmon: ['opens Performance Monitor (perfmon /report for a 60-second health report, as administrator)', false],
  mdsched: ['schedules Windows Memory Diagnostic at the next restart, to test the RAM', true],
  msconfig: ['opens System Configuration, for a clean boot or safe mode', true],
  'winget upgrade --all': ['updates every app winget knows', false],
  'shutdown /r /t 0': ['restarts now (a full restart, unlike Shut down with Fast Startup)', false],
  'net helpmsg': ['prints Windows\' own words for an error number (net helpmsg 5)', false],
};

/* ---------- 5. is the PC healthy (rules of thumb, said to be) ---------- */

type Band = [number, string][];
const PC_SCALES: Record<string, { name: string; unit: string; better: 'low' | 'high'; bands: Band; basis: string }> = {
  cpu: { name: 'CPU use', unit: '%', better: 'low', bands: [[50, 'fine'], [80, 'busy: something is working hard'], [95, 'very busy: the PC will feel slow'], [Infinity, 'flat out: see which process in Task Manager']], basis: 'for use over minutes; short spikes to 100% are normal' },
  memory: { name: 'Memory use', unit: '%', better: 'low', bands: [[70, 'fine'], [85, 'getting full'], [95, 'full: Windows is using the page file, so switching apps is slow'], [Infinity, 'out of memory: close apps or add RAM']], basis: 'Windows uses spare memory for cache, so 60-70% is normal' },
  diskfree: { name: 'Free disk space', unit: '%', better: 'high', bands: [[20, 'fine'], [10, 'getting low: updates need room'], [5, 'low: updates may fail and the PC slows down'], [-Infinity, 'almost full: free space now']], basis: 'Windows feature updates need about 20-30 GB free' },
  diskbusy: { name: 'Disk activity', unit: '%', better: 'low', bands: [[50, 'fine'], [90, 'busy'], [Infinity, 'at 100%: everything waits on the disk (common on hard disks; an SSD fixes it)']], basis: 'for activity over minutes, not a moment' },
  cputemp: { name: 'CPU temperature', unit: '°C', better: 'low', bands: [[70, 'fine'], [85, 'warm: normal under load'], [95, 'hot: it may slow itself down (throttling)'], [Infinity, 'too hot: clean the fans and vents, check the cooling']], basis: 'most CPUs slow down near 95-100 °C to protect themselves' },
  gputemp: { name: 'GPU temperature', unit: '°C', better: 'low', bands: [[75, 'fine'], [85, 'warm: normal in games'], [Infinity, 'hot: clean the fans, check airflow']], basis: 'graphics cards commonly throttle in the high 80s' },
  wear: { name: 'Battery wear', unit: '%', better: 'low', bands: [[10, 'like new'], [20, 'normal for its age'], [40, 'worn: noticeably shorter battery life'], [Infinity, 'very worn: consider replacing the battery']], basis: 'many makers rate a battery as worn below 80% of its design capacity' },
  uptime: { name: 'Time since restart', unit: 'days', better: 'low', bands: [[7, 'fine'], [14, 'long: a restart often clears slowness and finishes updates'], [Infinity, 'very long: restart (Fast Startup means Shut down doesn\'t count)']], basis: 'updates and leaks pile up between restarts' },
  startup: { name: 'Startup apps', unit: '', better: 'low', bands: [[8, 'fine'], [15, 'many: start-up will be slower'], [Infinity, 'a lot: turn off the ones you don\'t need']], basis: 'each one costs start-up time and memory' },
};
function pcJudge(k: string, v: number): string {
  const s = PC_SCALES[k];
  const band = s.bands.find(([lim]) => (s.better === 'low' ? v <= lim : v >= lim))!;
  return `${s.name} of ${v}${s.unit === '%' || s.unit === '°C' ? s.unit : s.unit ? ` ${s.unit}` : ''} is ${band[1]}. A rule of thumb, not a standard: ${s.basis}.`;
}
/** Battery wear from the two numbers powercfg /batteryreport shows. */
export function batteryWear(design: number, full: number): string | null {
  if (!(design > 0) || !(full > 0)) return null;
  const left = Math.round((full / design) * 100), wear = Math.max(0, 100 - left);
  return `The battery holds ${left}% of what it held new (${full.toLocaleString('en-US')} of ${design.toLocaleString('en-US')} mWh), so ${wear}% worn. ` + pcJudge('wear', wear).replace(/^Battery wear of \d+% is /, 'That is ');
}
function pcHealth(t: string): string | null {
  if (!/\d/.test(t)) return null;
  const n = String.raw`(\d+(?:\.\d+)?)`;
  let r: RegExpExecArray | null;
  if ((r = new RegExp(String.raw`design(?:ed)? capacity\D{0,20}${n}.{0,60}?full (?:charge )?capacity\D{0,20}${n}|full (?:charge )?capacity\D{0,20}${n}.{0,60}?design(?:ed)? capacity\D{0,20}${n}`, 'i').exec(t)))
    return r[1] ? batteryWear(Number(r[1]), Number(r[2])) : batteryWear(Number(r[4]), Number(r[3]));
  const pairs: [string, RegExp][] = [
    ['cputemp', new RegExp(String.raw`\b(?:cpu|processor)\b[^\d]{0,20}${n}\s*°?\s*c\b|${n}\s*°?\s*c\b.{0,15}\b(?:cpu|processor)\b`, 'i')],
    ['gputemp', new RegExp(String.raw`\b(?:gpu|graphics(?: card)?)\b[^\d]{0,20}${n}\s*°?\s*c\b|${n}\s*°?\s*c\b.{0,15}\b(?:gpu|graphics)\b`, 'i')],
    ['diskfree', new RegExp(String.raw`${n}\s*%\s*(?:of (?:the )?(?:disk|drive) )?(?:free|left|remaining)|(?:free|left)\s*(?:space)?\D{0,10}${n}\s*%`, 'i')],
    ['diskbusy', new RegExp(String.raw`\bdisk\b[^\d]{0,20}${n}\s*%|${n}\s*%\s*disk\b`, 'i')],
    ['memory', new RegExp(String.raw`\b(?:memory|ram)\b[^\d]{0,20}${n}\s*%|${n}\s*%\s*(?:memory|ram)\b`, 'i')],
    ['cpu', new RegExp(String.raw`\b(?:cpu|processor)\b[^\d]{0,20}${n}\s*%|${n}\s*%\s*(?:cpu|processor)\b`, 'i')],
    ['wear', new RegExp(String.raw`\bbattery\b[^\d]{0,20}${n}\s*%\s*(?:wear|worn)|${n}\s*%\s*(?:battery )?(?:wear|worn)`, 'i')],
    ['uptime', new RegExp(String.raw`\b(?:up ?time|not restarted|without (?:a )?restart|since (?:the last )?restart)\b\D{0,20}${n}\s*days?|${n}\s*days?\b.{0,25}\b(?:up ?time|without (?:a )?restart|since (?:the last )?restart)`, 'i')],
    ['startup', new RegExp(String.raw`${n}\s*(?:startup|start-?up) (?:apps|programs|items)|(?:startup|start-?up) (?:apps|programs|items)\D{0,10}${n}`, 'i')],
  ];
  for (const [k, re] of pairs) if ((r = re.exec(t))) return pcJudge(k, Number(r[1] ?? r[2]));
  return null;
}

/** "Is it my PC or the network?" - the one rule that tells them apart. */
export const PC_OR_NET = 'Tell them apart by what is slow. If everything is slow - opening apps, the Start menu, typing - it is the PC: check CPU, memory and disk in Task Manager (Ctrl+Shift+Esc). If only online things are slow - sites, downloads, calls - and the PC is quick otherwise, it is the network: ping your router, then 8.8.8.8, to see where. If games stutter but ping is steady, it is usually the PC (CPU or GPU at 100%, or heat).';

/* ---------- 6. Event IDs (Event Viewer) ---------- */

/** id → [log and source, what it means]. Only IDs whose meaning doesn't depend on the program that wrote them. */
export const EVENT_IDS: Record<number, [string, string]> = {
  41: ['System, Kernel-Power', 'the PC restarted without shutting down cleanly: power lost, it froze and was forced off, or it crashed (a blue screen leaves a BugCheck code in the details).'],
  42: ['System, Kernel-Power', 'the PC went to sleep.'],
  107: ['System, Kernel-Power', 'the PC woke from sleep.'],
  1: ['System, Power-Troubleshooter', 'the PC woke from sleep; "Wake Source" in the details says what woke it.'],
  6005: ['System, EventLog', 'the event log started: the PC booted.'],
  6006: ['System, EventLog', 'the event log stopped cleanly: a normal shut-down.'],
  6008: ['System, EventLog', 'the previous shut-down was unexpected (power loss, freeze or crash).'],
  6009: ['System, EventLog', 'Windows started (it records the version at boot).'],
  6013: ['System, EventLog', 'uptime: how long the PC had been running when it was written (daily).'],
  1074: ['System, User32', 'a program or person asked for a restart or shut-down; the details name the program (often Windows Update or an installer) and the reason.'],
  1076: ['System, User32', 'the reason someone gave for an unexpected shut-down.'],
  1000: ['Application, Application Error', 'a program crashed; the details name the program and the faulting module (the DLL it died in).'],
  1001: ['System, BugCheck / Application, Windows Error Reporting', 'after a blue screen (BugCheck), the stop code and dump file; otherwise Windows Error Reporting filing a crash report.'],
  1002: ['Application, Application Hang', 'a program stopped responding and was closed.'],
  1026: ['Application, .NET Runtime', 'a .NET program crashed with an unhandled exception; the details hold the exception.'],
  7000: ['System, Service Control Manager', 'a service failed to start.'],
  7001: ['System, Service Control Manager', 'a service didn\'t start because another service it depends on didn\'t.'],
  7009: ['System, Service Control Manager', 'a service didn\'t answer in time when starting.'],
  7031: ['System, Service Control Manager', 'a service stopped unexpectedly; Windows will restart it as set.'],
  7034: ['System, Service Control Manager', 'a service stopped unexpectedly (and is not set to restart).'],
  7040: ['System, Service Control Manager', 'a service\'s start type was changed (often by an update or installer).'],
  7: ['System, disk', 'the disk has a bad block: back up now and check the disk\'s health.'],
  51: ['System, disk', 'an error while paging to disk: the disk or its cable.'],
  153: ['System, disk', 'a disk read or write was retried: often a cable, a failing disk, or a USB drive.'],
  129: ['System, storahci / stornvme', 'the storage controller had to reset the disk after it stopped answering: drivers, firmware, or a failing SSD.'],
  55: ['System, Ntfs', 'the file system on a drive is damaged: run chkdsk /f.'],
  10016: ['System, DistributedCOM', 'a permission warning Windows writes constantly; harmless, ignore it.'],
  1014: ['System, DNS Client Events', 'name resolution for a name timed out: no DNS server answered.'],
  4201: ['System, Tcpip', 'a network adapter connected.'],
  4202: ['System, Tcpip', 'a network adapter disconnected.'],
  19: ['System, WindowsUpdateClient', 'an update installed successfully.'],
  20: ['System, WindowsUpdateClient', 'an update failed to install; the details hold the error code.'],
  4624: ['Security', 'a successful sign-in (reading the Security log needs administrator rights).'],
  4625: ['Security', 'a failed sign-in: wrong password, or a locked or disabled account.'],
  4740: ['Security', 'an account was locked out after too many wrong passwords.'],
};

/* ---------- 7. processes ---------- */

type Proc = { names: string[]; friendly: string; kind: string; close: number; what: string; without: string };
const PROC_LIST = (PROCS as { processes: Proc[]; close: string[] });
const PROC_OF = new Map<string, Proc>();
for (const p of PROC_LIST.processes) for (const n of p.names) PROC_OF.set(n.toLowerCase().replace(/\.exe$/, ''), p);
/** What a running process is, and whether it is safe to end. */
export function processAnswer(name: string): string | null {
  const key = norm(name).replace(/\.exe$/, '').replace(/^(?:the |a )/, '');
  const p = PROC_OF.get(key) ?? PROC_OF.get(key.replace(/\s+/g, ''));
  if (!p) return null;
  const close = p.close >= 0 && p.close < PROC_LIST.close.length ? ` Can I end it? ${PROC_LIST.close[p.close]}` : '';
  return `${p.names[0]} (${p.friendly}): ${p.what}${p.without ? ' ' + p.without : ''}${close}`;
}

/* ---------- 8. what people say when the PC itself is the problem ---------- */

const PC_SYMPTOMS: [RegExp, string[]][] = [
  [/\b(?:pc|computer|laptop|windows|machine|everything)\b.{0,25}\b(?:slow|sluggish|lag(?:ging|gy)?|takes forever|freez(?:es|ing)|hangs?|stuck|not responding)\b|\b(?:slow|laggy)\s+(?:pc|computer|laptop)\b/i, [
    'A slow PC is almost always one of four things. Find which in Task Manager (Ctrl+Shift+Esc), sorted by each column:',
    '1. CPU near 100% for minutes: the top process is the cause (often an update, the antivirus scanning, or a browser tab).',
    '2. Memory over about 90%: Windows is using the disk as memory. Close apps and browser tabs; 8 GB is tight today.',
    '3. Disk at 100%: everything waits on it. Common on hard disks; an SSD is the single biggest speed-up for an old PC.',
    '4. None of these: restart (Restart, not Shut down - Fast Startup keeps the old state), and check free space and heat.',
  ]],
  [/\b(?:fan|fans)\b.{0,20}\b(?:loud|noisy|always on|running|spinning|max)\b|\b(?:laptop|pc|computer|cpu)\b.{0,20}\b(?:hot|overheat\w*|too warm)\b/i, [
    'Loud fans and heat mean something is working hard, or the cooling is blocked:',
    '1. Task Manager (Ctrl+Shift+Esc): is one process using a lot of CPU or GPU? End or update it.',
    '2. Air: vents blocked by a bed or lap, or dust in the fans. Use it on a hard surface; clean the vents.',
    '3. Power mode: "Best performance" runs hotter; "Balanced" is quieter.',
  ]],
  [/\b(?:disk|drive|c:|storage|ssd|hard drive)\b.{0,20}\b(?:full|almost full|no space|out of space|red)\b|\b(?:low|not enough) (?:disk )?space\b/i, [
    'Freeing space, safest first:',
    '1. Empty the Recycle Bin; clear Downloads of installers you have already used.',
    '2. Settings > System > Storage > Temporary files (and turn on Storage Sense).',
    '3. Uninstall big apps and games you don\'t use (Settings > Apps > Installed apps, sort by size).',
    '4. Move videos and photos to an external drive or the cloud (OneDrive online-only files take no space).',
    'Leave pagefile.sys, hiberfil.sys and the Windows folder alone.',
  ]],
  [/\b(?:blue screen|bsod|stop code|keeps? (?:crashing|restarting|rebooting)|restarts? (?:by itself|on its own|randomly))\b/i, [
    'Crashes and restarts: first find what the PC recorded.',
    '1. Search "reliability history": a red X on each day it crashed, with the program or stop code.',
    '2. Event Viewer > Windows Logs > System: Event 41 (unclean restart) and 1001 BugCheck (the stop code).',
    '3. Tell me the stop code (like IRQL_NOT_LESS_OR_EQUAL or 0x0000000A) and I\'ll say what it usually means.',
    'The same stop code again and again points to one driver or part; different ones each time point to RAM, heat or power.',
  ]],
  [/\b(?:windows )?updates?\b.{0,25}\b(?:fail\w*|stuck|won'?t (?:install|download)|error|keeps? failing)\b/i, [
    'When Windows Update fails:',
    '1. Restart, then Check for updates again - many failures clear by themselves.',
    '2. Free space: feature updates need about 20-30 GB.',
    '3. Turn off any VPN or proxy while updating.',
    '4. Settings > System > Troubleshoot > Other troubleshooters > Windows Update.',
    '5. Still failing: run DISM /Online /Cleanup-Image /RestoreHealth, then sfc /scannow, as administrator. Tell me the error code (0x8...) and I\'ll read it.',
  ]],
];

/* ---------- the answer ---------- */

/** An answer from this knowledge, or null when the text isn't asking for it. */
export function winAnswer(text: string, note: (s: string) => void = () => undefined): string | null {
  const t = text.trim().replace(/[?!.]+$/, '').trim();
  if (!t || t.length > 300) return null;
  let r: RegExpExecArray | null;

  /* 2. an error or stop code */
  for (const k of Object.keys(STOP_CODES)) if (new RegExp(String.raw`\b${k}\b`, 'i').test(t.replace(/\s+/g, '_')) || new RegExp(String.raw`\b${k.replace(/_/g, '[ _]')}\b`, 'i').test(t)) { note('From Windows\' list of stop codes.'); return stopText(k); }
  if ((r = /\b(0x[0-9a-f]{1,8}|8[0-9a-f]{7}|-2\d{9})\b/i.exec(t)) && /\b(?:error|code|fail\w*|stop|bsod|blue screen|mean|means|update|install\w*|got|getting|says?|shows?|what|why|hresult)\b|^\s*(?:0x)?[0-9a-f]+\s*$/i.test(t)) {
    const d = decodeCode(r[1], /\b(?:bsod|blue screen|stop code|stop error|bugcheck|crash\w*)\b/i.test(t));
    if (d) { note('Read from the code itself: an HRESULT carries a Windows error in its last four digits.'); return d; }
  }
  if ((r = /\b(?:windows |win32 |system |winsock |socket )?error(?: code)?\s*(?:#|no\.?|number)?\s*(\d{1,5})\b|\bnet helpmsg (\d{1,5})\b/i.exec(t))) {
    const d = decodeCode(r[1] ?? r[2]);
    if (d) { note('From Windows\' list of error codes.'); return d; }
  }

  /* 6. an Event ID */
  if ((r = /\bevent(?: ?id)?\s*(?:#|no\.?)?\s*(\d{1,5})\b|\b(?:id|eventid)\s*(\d{1,5})\b.{0,30}\bevent viewer\b/i.exec(t))) {
    const id = Number(r[1] ?? r[2]), e = EVENT_IDS[id];
    if (e) { note('From Windows\' Event IDs (only ones that mean the same whatever program wrote them).'); return `Event ${id} (${e[0]}): ${e[1]}`; }
    return `Event ${id} isn't one I know - an Event ID means different things from different sources, so the "Source" in Event Viewer matters. The details pane usually explains it in words.`;
  }

  /* 3. drives that show less than sold */
  if ((r = /\b(\d+(?:\.\d+)?)\s*(tb|gb)\b.{0,60}\b(?:shows?|only|says?|has|displays?|reports?|missing|why|less)\b.{0,40}?(?:(\d+(?:\.\d+)?)\s*(?:tb|gb))?/i.exec(t)) && /\b(?:drive|disk|ssd|hdd|usb|stick|card|hard ?drive|storage)\b/i.test(t)) {
    note('Worked out: the same bytes counted in thousands and in 1024s.'); return driveShows(Number(r[1]), r[2]);
  }
  /* file names */
  if ((r = /\b(?:name|call|rename|save)\b.{0,30}?\b(?:file|folder)\b.{0,15}?["“]?([^"”\s][^"”]{0,80}?)["”]?\s*$/i.exec(t)) && /\b(?:can'?t|cannot|won'?t|why|allowed|can i|invalid|not allowed)\b/i.test(t)) {
    const name = r[1].replace(/^(?:called|named|as|to)\s+/i, '').trim();
    const p = nameProblem(name);
    if (p) { note('Checked against Windows\' naming rules.'); return p; }
    if (/^[\w .-]{1,80}$/.test(name)) return `"${name}" is a valid name in Windows. If it still fails, the folder may need permission, or the full path may be over 260 characters.`;
  }
  for (const [re, said] of LIMITS) if (re.test(t)) { note('A limit of the file system, said as it is.'); return said; }

  /* 5. is a PC measurement healthy */
  const h = pcHealth(t);
  if (h && (/\b(?:good|bad|ok|okay|normal|high|low|enough|fine|healthy|too|is|my|what|how|hot|worn)\b/i.test(t) || t.length <= 40)) { note('Compared with a rule of thumb, which is said to be one.'); return h; }
  if (/\b(?:is it|whether it'?s?|how do i know if it'?s?) (?:my )?(?:pc|computer|laptop) or (?:the |my )?(?:network|internet|wi-?fi|connection)\b|\b(?:pc|computer) (?:or|vs\.?) (?:the )?(?:network|internet)\b/i.test(t)) return PC_OR_NET;

  /* 8. the PC itself misbehaving (net-know answers the connection symptoms) */
  if (t.length < 160 && !/\b(?:file|files|document|report|pdf|invoice|log|logs|find|search|show me)\b/i.test(t) && !/\b(?:internet|wi-?fi|wifi|network|online|ping|download speed|website|site)\b/i.test(t))
    for (const [re, lines] of PC_SYMPTOMS) if (re.test(t)) { note('A PC problem: the usual causes, most likely first.'); return lines.join('\n'); }

  /* 4. commands, shortcuts, settings */
  if ((r = /^(?:what (?:does|is)|explain|what'?s)\s+(.+?)(?:\s+do|\s+for)?$/i.exec(t))) {
    const c = norm(r[1]).replace(/^(?:the )?(?:command )?/, '');
    const hit = COMMANDS[c] ?? COMMANDS[Object.keys(COMMANDS).find(k => c === k.split(' ')[0] && !COMMANDS[c]) ?? ''];
    if (hit) { note('A Windows built-in command.'); return `${c}: ${hit[0]}.${hit[1] ? ' Run it in a command prompt opened as administrator.' : ''}`; }
  }
  if (/\b(?:shortcut|keys?|hotkey|keyboard)\b/i.test(t)) for (const [re, keys, what] of SHORTCUTS) if (re.test(t)) { note('A Windows keyboard shortcut.'); return `${keys} ${what}.`; }
  if (/\b(?:where (?:is|are|do i|can i)|how (?:do|can) i (?:open|find|get to|change|turn (?:on|off)|see)|open (?:the )?settings? for|which setting)\b/i.test(t) && !/\b(?:my |the |a )?(?:files?|documents?|reports?|pdfs?|invoices?|notes?|spreadsheets?|sheets?|slides?|photos?)\b/i.test(t)) {
    for (const [re, where, uri] of SETTINGS) if (re.test(t)) { note('Where Windows keeps it.'); return `${where}. (Or press Win+R and type ${uri} to go straight there.)`; }
    if (/\btask manager\b/i.test(t)) return 'Press Ctrl+Shift+Esc, or right-click the Start button > Task Manager.';
  }

  /* 7. a process */
  if ((r = /^(?:what(?:'s| is)|whats|why is|is)\s+(?:the\s+)?([\w .-]{2,40}?)(?:\.exe)?(?:\s+(?:process|running|using (?:so much )?(?:cpu|memory|ram|disk)|safe(?: to (?:end|close|kill))?|in task manager|doing))*$/i.exec(t))) {
    /* a name that is both a Windows word and a process (SmartScreen) is the word, unless the question is about the process */
    const procCue = /\.exe\b|\b(?:process|running|using|task manager|safe to|end it|kill)\b/i.test(t);
    const p = !procCue && winTermOf(r[1]) ? null : processAnswer(r[1]);
    if (p) { note('From AdeeboMeter\'s notes on Windows processes.'); return p; }
  }

  /* 1. what a Windows word means */
  if ((r = /^(?:what(?:'s| is| are| does)|whats|define|explain|meaning of|tell me about)\s+(?:an?\s+|the\s+)?(.{1,40}?)(?:\s+mean|\s+do|\s+for)?$/i.exec(t)) || (r = /^(.{1,30}?)\s+(?:meaning|means what|definition)$/i.exec(t))) {
    const w = r[1].replace(/^(?:a|an|the)\s+/i, '');
    if (/^(?:my|your|our|this|that|it)\b/i.test(w)) return null;
    const term = winTermOf(w);
    if (term) { note('From the Windows glossary.'); return WIN_TERMS[term][0]; }
  }
  return null;
}
