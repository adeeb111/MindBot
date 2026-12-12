// @vitest-environment happy-dom
/* Sixth round of the December 2026 takeover: what a real Windows 11 laptop's tasklist taught. The sample below is
   made up in the same shape: names cut at tasklist's 25 characters, per-install suffixes, vendor services, names
   with spaces, and text saved as UTF-16 by PowerShell's ">". */
import { it, expect, beforeEach } from 'vitest';
import { respond } from '../src/chat';
import { letGo } from '../src/space';
import { textOf } from './convo/convo';
import { procInfo } from '../src/os/paste';

async function talk(turns: string[]): Promise<string[]> {
  const out: string[] = [];
  let prev: string | undefined;
  for (const say of turns) { const r = await respond(say, { docs: async () => [], attached: [], model: false, prev, why: [] }); out.push(textOf(r)); prev = say; }
  return out;
}
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); letGo(); });

const LIST = `
Image Name                     PID Session Name        Session#    Mem Usage
========================= ======== ================ =========== ============
System Idle Process              0 Services                   0          8 K
System                           4 Services                   0     13,020 K
Memory Compression            4128 Services                   0    243,128 K
svchost.exe                   1532 Services                   0     42,464 K
svchost.exe                   1644 Services                   0     20,412 K
AnyDesk-0a1b2c3d.exe          3024 Services                   0     47,044 K
HPPrintScanDoctorService.     6432 Services                   0     17,660 K
OneApp.IGCC.WinService.ex     6628 Services                   0     67,508 K
AsusAppService.exe            6084 Services                   0     29,824 K
RtkAudUService64.exe          6848 Services                   0     14,752 K
MsMpEng.exe                   7132 Services                   0    409,672 K
claude.exe                   11836 Console                    1    328,596 K
claude.exe                   12316 Console                    1     38,180 K
AnyDesk-0a1b2c3d.exe         22056 Console                    1     46,364 K
NoSuchThing.exe              30000 Console                    1      1,000 K
`;

it('knows names tasklist cut short, per-install suffixes and vendor families', () => {
  expect(procInfo('HPPrintScanDoctorService.', 'windows')?.what).toMatch(/HP/);
  expect(procInfo('OneApp.IGCC.WinService.ex', 'windows')?.what).toMatch(/Intel/);
  expect(procInfo('AnyDesk-0a1b2c3d.exe', 'windows')?.what).toMatch(/AnyDesk/);
  expect(procInfo('AsusAppService.exe', 'windows')?.what).toMatch(/ASUS/);
  expect(procInfo('nvim.exe', 'windows')).toBeNull();
  /* a name of 24 characters or fewer is whole: no prefix guessing */
  expect(procInfo('HPPrint.', 'windows')?.what).toMatch(/HP printer/);
  expect(procInfo('Svchos', 'windows')).toBeNull();
});

it('reads the list, says why a remote-control tool is flagged once, and keeps it out of the unknown names', async () => {
  const r = await talk([LIST, 'is anything suspicious?', 'what is pid 6432?', 'what is Memory Compression?', 'what is the registry?']);
  expect(r[0]).toMatch(/15 processes; their memory adds up to .*counted in each/);
  expect(r[0]).toMatch(/claude\.exe \(2 processes\).*the Claude desktop app/);
  expect(r[1]).toMatch(/AnyDesk-0a1b2c3d\.exe \(PID 3024, 22056\): remote-control software: fine if you installed it/);
  expect(r[1]).toMatch(/Names I don't know[^:]*: NoSuchThing\.exe\./);
  expect(r[1].match(/AnyDesk/g)).toHaveLength(1);
  expect(r[2]).toMatch(/PID 6432 is HPPrintScanDoctorService\.[\s\S]*HP printer/);
  expect(r[3]).toMatch(/^Memory Compression is running: PID 4128[\s\S]*memory Windows has compressed/);
  expect(r[4]).not.toMatch(/^registry: holds the registry hives/i);
});

it('reads a list saved as UTF-16 and read back as bytes', async () => {
  const bytes = '��' + [...LIST].map(c => c + '\u0000').join('');
  const r = await talk([bytes]);
  expect(r[0]).toMatch(/^This looks like a Windows process list \(tasklist\)\. 15 processes/);
});

/* Questions about a paste are read for what they ask, not matched phrase by phrase. */
it('answers a process list asked about in many wordings, misspellings included', async () => {
  const r = await talk([LIST, 'whats eating my ram', 'top 3 processes by memory', 'how much memory does claude use', 'is anydesk running',
    'wht is usng the most memroy', 'which process uses the least memory', 'list processes over 200 MB', 'hwo many svchost are there',
    'tell me about 3024', 'is chrome running', 'how much memory does chrome use', 'which uses more memory, claude or edge', 'should i kill MsMpEng']);
  expect(r[1]).toMatch(/^MsMpEng\.exe uses the most memory: 400 MB/);
  expect(r[2]).toMatch(/^Using the most memory:\n- MsMpEng\.exe: 400 MB\n- claude\.exe \(2 processes\): 358 MB\n- Memory Compression: 237 MB$/);
  expect(r[3]).toMatch(/^claude\.exe is running: 2 processes \(PID 11836, 12316\), using 358 MB of memory in all/);
  expect(r[4]).toMatch(/^AnyDesk-0a1b2c3d\.exe is running: 2 processes/);
  expect(r[5]).toMatch(/^MsMpEng\.exe uses the most memory/);
  expect(r[6]).toMatch(/^System Idle Process uses the least memory: 8 KB/);
  expect(r[7]).toMatch(/^3 processes use over 200 MB:\n- MsMpEng\.exe \(PID 7132\)/);
  expect(r[8]).toBe('2 svchost.exe processes in the list you pasted.');
  expect(r[9]).toMatch(/^PID 3024 is AnyDesk-0a1b2c3d\.exe/);
  expect(r[10]).toBe('No chrome in the list you pasted: it wasn\'t running when the list was made.');
  expect(r[11]).toBe(r[10]);
  expect(r[12]).toMatch(/^Only claude\.exe is running\.\n- claude\.exe: 2 processes, 358 MB\n- edge: not in the list you pasted$/);
  expect(r[13]).toMatch(/^MsMpEng\.exe is running[\s\S]*Defender[\s\S]*leave it running/);
});

it('lets every other message through while a paste is kept', async () => {
  const r = await talk([LIST, 'what is the capital of france', 'thanks', 'remember my sister is called Mia', 'why is the sky blue']);
  expect(r[1]).toMatch(/Paris/);
  expect(r[2]).not.toMatch(/pasted|process/);
  expect(r[3]).toMatch(/remember/i);
  expect(r[4]).not.toMatch(/pasted|process/);
});

const PS = `USER       PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND
root         1  0.0  0.0  61376  8024 ?        SLl  12:19   0:00 /sbin/init splash
root         2  0.0  0.0      0     0 ?        S    12:19   0:00 [kthreadd]
root        12  0.0  0.0      0     0 ?        I    12:19   0:00 [rcu_exp_gp_kthread_worker]
root        30  0.0  0.0      0     0 ?        S    12:19   0:00 [cpuhp/1]
dev        400  2.5  1.1 900000 181000 ?       Sl   12:20   0:09 /usr/bin/node server.js
dev        401  0.0  0.0   4000  2600 pts/0    Ss   12:20   0:00 /bin/bash
dev        402  0.0  0.0   3000  1200 pts/0    S+   12:21   0:00 sh -c npm test`;

it('reads a Linux ps aux: kernel threads are known, zero CPU is said plainly', async () => {
  const r = await talk([PS, 'is anything suspicious', 'what is pid 2', 'top 3 by cpu', 'is nginx running']);
  expect(r[1]).not.toMatch(/Names I don't know/);
  expect(r[2]).toMatch(/^PID 2 is \[kthreadd\]/);
  expect(r[3]).toMatch(/^Using the most CPU:\n- node: 2\.5% CPU\nThe rest show 0%\.$/);
  expect(r[4]).toBe('No nginx in the list you pasted: it wasn\'t running when the list was made.');
});

it('reads top: names cut with "+" and a list where nothing uses CPU', async () => {
  const top = `top - 12:32:36 up 13 min,  0 user,  load average: 0.16, 0.14, 0.05
Tasks:  33 total,   1 running,  32 sleeping,   0 stopped,   0 zombie
%Cpu(s):  0.0 us,  0.0 sy,  0.0 ni, 97.7 id,  0.0 wa,  0.0 hi,  0.0 si,  0.0 st
MiB Mem :  16000.0 total,  15000.0 free,    371.0 used,    578.0 buff/cache
MiB Swap:      0.0 total,      0.0 free,      0.0 used.  15600.0 avail Mem

    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND
      1 root      20   0   61376   8024   5000 S   0.0   0.0   0:00.10 systemd
      3 root      20   0       0      0      0 S   0.0   0.0   0:00.00 pool_work+
      9 root      20   0       0      0      0 S   0.0   0.0   0:00.00 ksoftirqd/0`;
  const r = await talk([top, 'which process uses the most cpu', 'is anything suspicious', 'what is the load']);
  expect(r[1]).toBe('Every process in the list shows 0% CPU: it was idle when the list was made.');
  expect(r[2]).not.toMatch(/Names I don't know/);
  expect(r[3]).toMatch(/^Load \(1, 5, 15 min\): 0\.16, 0\.14, 0\.05/);
});

it('answers what free, uname and os-release said, and nothing else', async () => {
  const free = `               total        used        free      shared  buff/cache   available
Mem:            15Gi       375Mi        14Gi        15Mi       578Mi        15Gi
Swap:             0B          0B          0B`;
  const a = await talk([free, 'how much memory is free', 'why is the sky blue']);
  expect(a[1]).toBe('Available: 15.0 GB');
  expect(a[2]).not.toMatch(/^Available/);
  const b = await talk(['PRETTY_NAME="Ubuntu 24.04.5 LTS"\nNAME="Ubuntu"\nVERSION_ID="24.04"\nID=ubuntu', 'what os is this']);
  expect(b[1]).toMatch(/^Distribution: Ubuntu 24\.04\.5 LTS/);
  const c = await talk(['Linux vm 6.18.44-generic #1 SMP PREEMPT_DYNAMIC x86_64 x86_64 x86_64 GNU/Linux\nnext line', 'which kernel']);
  expect(c[1]).toMatch(/^Kernel: 6\.18\.44-generic/);
});
