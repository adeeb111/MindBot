// @vitest-environment happy-dom
// Windows and PC knowledge (win-know.ts): Windows' words, error and stop codes read from the code itself, the "why"
// rules worked out, where things are, whether a PC measurement is healthy, Event IDs and processes. Asked through the
// real chat, so whatever answers before it (taught answers, the app's own) still comes first.
import { it, expect, beforeEach } from 'vitest';
import { winAnswer, winTermOf, WIN_TERMS, WIN32, STOP_CODES, decodeCode, driveShows, nameProblem, batteryWear, processAnswer, EVENT_IDS } from '../src/win-know';
import { respond } from '../src/chat';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const ask = async (q: string) => ((await respond(q, { docs: async () => [], attached: [], model: false } as never)) as { text?: string }).text ?? '';

it('the words, by the names people use', async () => {
  expect(winTermOf('UAC')).toBe('user account control');
  expect(winTermOf('BSOD')).toBe('blue screen');
  expect(winTermOf('%appdata%')).toBe('appdata');
  expect(winTermOf('pagefile.sys')).toBe('page file');
  expect(winTermOf('the registry')).toBe('registry');
  /* one or two sentences each, and no alias names two terms */
  const seen = new Map<string, string>();
  for (const [t, [m, also]] of Object.entries(WIN_TERMS)) {
    expect(m.length, t).toBeLessThan(330);
    for (const a of [t, ...also]) { expect(seen.get(a), `${a} is named by ${seen.get(a)} and ${t}`).toBeUndefined(); seen.set(a, t); }
  }
  expect(await ask('what is smartscreen?')).toMatch(/Windows protected your PC/);
  expect(await ask('what does uac mean')).toMatch(/allow this app to make changes/);
  expect(await ask('what is the page file')).toMatch(/extra memory/);
  expect(winAnswer('what is my appdata')).toBeNull();
});

it('error codes: an HRESULT carries a Windows error in its last four digits', async () => {
  expect(decodeCode('0x80070005')).toMatch(/^0x80070005 is Windows error 5 .*Access is denied/);
  expect(decodeCode('-2147024891')).toMatch(/Windows error 5 /);   /* the same code, as a signed number */
  expect(decodeCode('80070002')).toMatch(/error 2 .*file wasn't found/);
  expect(decodeCode('0x800704CF')).toMatch(/error 1231 .*network location can't be reached/);
  expect(decodeCode('0x80072EE7')).toMatch(/error 12007 .*couldn't be resolved/);
  expect(decodeCode('0x80070AAA')).toMatch(/I don't know error 2730; "net helpmsg 2730"/);
  expect(decodeCode('0x800F081F')).toMatch(/can't find the files it needs/);
  expect(decodeCode('0x80240999')).toMatch(/Windows Update error/);
  expect(decodeCode('32')).toMatch(/in use by another process/);
  expect(decodeCode('0x7b')).toMatch(/error 123 .*name/);   /* not a blue screen: Windows error 123 */
  expect(decodeCode('0x7b', true)).toMatch(/^INACCESSIBLE_BOOT_DEVICE/);
  expect(await ask('what does error 0x80070005 mean')).toMatch(/Access is denied/);
  expect(await ask('windows update fails with 0x8024402C')).toMatch(/name couldn't be resolved/);
  expect(await ask('error code 1603 when installing')).toMatch(/fatal error during installation/);
  expect(await ask('got socket error 10061')).toMatch(/refused/);
  /* every code in the tables is said in plain words */
  for (const [c, w] of Object.entries(WIN32)) { expect(w.length, c).toBeGreaterThan(10); expect(w.length, c).toBeLessThan(260); }
});

it('blue screens by name or number', async () => {
  expect(await ask('my pc blue screened with IRQL_NOT_LESS_OR_EQUAL')).toMatch(/^IRQL_NOT_LESS_OR_EQUAL \(stop code 0x0000000A\): A driver/);
  expect(await ask('bsod critical process died')).toMatch(/^CRITICAL_PROCESS_DIED/);
  expect(await ask('blue screen stop code 0x00000124')).toMatch(/^WHEA_UNCORRECTABLE_ERROR/);
  expect(await ask('what is video tdr failure')).toMatch(/graphics driver/);
  const codes = Object.values(STOP_CODES).map(v => v[0]);
  expect(new Set(codes).size).toBe(codes.length);
});

it('the "why" rules are worked out', async () => {
  expect(driveShows(1, 'TB')).toMatch(/about 931 GB/);
  expect(driveShows(512, 'GB')).toMatch(/about 477 GB/);
  expect(driveShows(2, 'TB')).toMatch(/about 1\.82 TB/);
  expect(await ask('why does my 1tb drive only show 931gb')).toMatch(/about 931 GB in Windows/);
  expect(nameProblem('con.txt')).toMatch(/CON is a device name/);
  expect(nameProblem('LPT9')).toMatch(/LPT9/);
  expect(nameProblem('report: final')).toMatch(/":"/);
  expect(nameProblem('notes.')).toMatch(/end with/);
  expect(nameProblem('Budget 2026.xlsx')).toBeNull();
  expect(await ask('why can\'t I name a folder CON')).toMatch(/device name/);
  expect(await ask('the file is too large for the destination file system')).toMatch(/FAT32 can't hold a single file of 4 GB/);
  expect(await ask('path too long error when copying')).toMatch(/260 characters/);
});

it('is a PC measurement healthy', async () => {
  expect(await ask('cpu at 98% is that bad')).toMatch(/^CPU use of 98% is flat out/);
  expect(await ask('my memory is at 92%')).toMatch(/^Memory use of 92% is full/);
  expect(await ask('only 4% free on my c drive, is that ok')).toMatch(/^Free disk space of 4% is almost full/);
  expect(await ask('is 96 c cpu temperature too hot')).toMatch(/^CPU temperature of 96°C is too hot/);
  expect(await ask('disk 100% all the time')).toMatch(/at 100%: everything waits on the disk/);
  expect(batteryWear(50000, 38000)).toMatch(/^The battery holds 76% .* 24% worn\. That is worn/);
  expect(await ask('design capacity 52,000 mWh full charge capacity 47,000 mWh')).toBeTruthy();
  expect(await ask('is it my pc or the network?')).toMatch(/^Tell them apart by what is slow/);
});

it('where things are: settings, shortcuts, commands', async () => {
  expect(await ask('where do I change startup apps')).toMatch(/Settings > Apps > Startup.*ms-settings:startupapps/);
  expect(await ask('how do I open storage settings')).toMatch(/ms-settings:storagesense/);
  expect(await ask('what is the shortcut for a screenshot')).toMatch(/^Win\+Shift\+S/);
  expect(await ask('keyboard shortcut for task manager')).toMatch(/^Ctrl\+Shift\+Esc/);
  expect(await ask('what does ipconfig /flushdns do')).toMatch(/clears the PC's DNS cache/);
  expect(await ask('what does sfc /scannow do')).toMatch(/administrator/);
  /* a document question is the app's, even with a Windows word in it */
  expect(winAnswer('where is my storage report')).toBeNull();
});

it('Event IDs', async () => {
  expect(await ask('what is event id 41')).toMatch(/^Event 41 \(System, Kernel-Power\): the PC restarted without shutting down cleanly/);
  expect(await ask('event 1074 in event viewer')).toMatch(/asked for a restart/);
  expect(await ask('event id 9999')).toMatch(/isn't one I know/);
  for (const [id, [src, what]] of Object.entries(EVENT_IDS)) { expect(src.length, id).toBeGreaterThan(5); expect(what.length, id).toBeGreaterThan(15); }
});

it('processes, and whether to end them', async () => {
  expect(processAnswer('svchost.exe')).toMatch(/^svchost/);
  expect(processAnswer('lsass')).toMatch(/Can I end it\? Don't/);
  expect(await ask('what is svchost')).toMatch(/^svchost/);
  expect(await ask('is explorer.exe safe to end')).toMatch(/^explorer/);
  expect(processAnswer('definitely-not-a-process')).toBeNull();
});

it('the PC itself misbehaving, and connection problems left to net-know', async () => {
  expect(await ask('my laptop is so slow')).toMatch(/^A slow PC is almost always one of four things/);
  expect(await ask('fan is always loud')).toMatch(/^Loud fans and heat/);
  expect(await ask('my c drive is full')).toMatch(/^Freeing space, safest first/);
  expect(await ask('windows update keeps failing')).toMatch(/^When Windows Update fails/);
  /* the internet being slow is networking's question, not the PC's */
  expect(winAnswer('my internet is slow')).toBeNull();
  expect(winAnswer('the website is slow on my laptop')).toBeNull();
  /* document questions stay with the app */
  expect(winAnswer('find the report about my slow laptop')).toBeNull();
});
