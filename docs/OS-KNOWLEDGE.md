# What MindBot knows about networks, Windows and Linux

MindBot answers these from facts it carries, with no model and nothing sent anywhere. The same knowledge is open to
any part of an app (navigation, a status bar, a settings page), not only the chat:

```ts
import { knowHow } from 'mindbot';        // src/index.ts
const k = await knowHow();
k.ip.subnetRows(k.ip.parseNet('10.0.0.0/22')!);
k.procInfo('svchost.exe', 'windows');      // what it is, and whether it is safe to end
k.readPaste(text);                         // which command printed this, and what it says
await bot.machine();                       // this machine's memory, CPUs, OS, and how short it is
```

Nothing of it is loaded until a message needs it or `knowHow()` is called, so MindBot's idle memory doesn't grow.

## Networks (`src/net/`)

Ported from Topogram's calculators (`calc.py`, `calc_more.py`) to TypeScript, facts only.

- **Subnets, IPv4 and IPv6**: network, mask, wildcard, broadcast, host range, usable hosts (/31 and /32 included),
  class, kind of address (private, CGNAT, link-local, documentation, ULA, 6to4, NAT64…), binary, hex, reverse zone,
  next subnet.
- **Split** a network into N subnets, into a longer prefix, or by hosts per subnet; **VLSM** packing, largest first.
- **Summarise**: the one covering route and the exact join of adjacent networks.
- **Contains / same subnet / overlap**; **gateway check** (outside the subnet, network or broadcast address).
- **Routing**: longest-prefix match (then metric) over a table pasted from `ip route`, `route -n`, `route print` or
  a router's `show ip route`.
- **Rates**: transfer times (line rate and real TCP payload), unit conversion, volume over time, frames a second at
  line rate, bandwidth-delay product.
- **Packets**: MSS and payload after headers (PPPoE, VLAN, MPLS, GRE, VXLAN, WireGuard, IPsec…), IPv4 fragments
  and offsets.
- **Radio and optics**: dBm and watts, free-space path loss, thermal noise, dish gain, fibre loss.
- **Numbers**: bases, bitwise AND/OR/XOR/shifts; **MAC** formats, OUI, local and multicast bits, EUI-64.

## Windows and Linux (`src/os/`)

- `windows.ts`: about 130 processes (what each is; critical, part of Windows, safe to restart, or an app; where the
  genuine one lives), look-alike names malware uses, services, commands, well-known folders, how-to answers.
- `linux.ts`: kernel threads and daemons, commands, files, how-to answers.
- `codes.ts`: Win32 and Winsock errors, HRESULT and NTSTATUS codes, stop codes, event IDs, signals, errno, shell exit
  codes, well-known ports.
- `paste.ts`: recognises and reads `tasklist`, `Get-Process`, `ps`, `top`, `netstat`, `ss`, `ipconfig`, `ip addr`,
  `ifconfig`, routing tables, `free`, `df`, `systemctl status`, `systeminfo`, `/etc/os-release`, `uname`, `ping`,
  `tracert`/`traceroute`, journal, syslog and `dmesg` lines, Windows events, blue screens, `sc query` and
  `Get-Service`, PowerShell and Command Prompt errors, and Python, Java, .NET and Node tracebacks. It says what stands
  out (look-alike process names, remote-control software, zombies, a gateway outside its subnet, a self-assigned
  address, ports open to every network, connections stuck in SYN_SENT or CLOSE_WAIT, a nearly full disk, an OOM
  kill, password guessing, the likely cause of a failed service), and keeps what it read for the conversation so a
  question afterwards is answered from it ("which uses the most memory?", "what is PID 4120?", "which route does
  8.8.8.8 take?"). A paste is read whole, up to 500,000 characters or 8,000 lines, one line at a time.

## Questions about a paste (`src/os/query.ts`)

While a paste is kept (three hours), every message is offered to its reader first. The reader does not match
phrasings one by one. It takes a question apart:

- **what it is about:** a program in the list (by its name, the start of it, or a common alias: "edge" is msedge), a
  PID, or the whole list;
- **what is measured:** memory, CPU, or how many;
- **what is wanted:** the most, the least, the top few, those over or under a size, whether one is running, a
  comparison, whether it is safe to end, what it is.

Misspelt words are put right against the words it knows and the names in the list ("wht is usng the most memroy",
"hwo many"). A word that is neither a question word nor a name means the question is about something else, and the
reader stays silent ("what is the capital of France" is answered as if nothing were pasted). One unknown name asked
about with "running" or a measure is answered plainly: "No chrome in the list you pasted."

Facts a paste gave (free, uname, os-release, systeminfo, ping, an error, a service) are matched the same way: the
question's words to the fact's label ("how much memory is free" is "Available"; "what os is this" is "Distribution"
or "OS Name").

Names are known by rules as well as by table: tasklist's 25-character cut ("HPPrintScanDoctorService."), per-install
suffixes ("AnyDesk-fe9e14db"), vendor prefixes (Asus, Intel, Realtek, HP, NVIDIA, AMD and others), top's "+" cut,
and Linux kernel threads (in [brackets] from ps, by name from top). Text saved as UTF-16 (PowerShell's ">") is read
in the site's file picker and when pasted with its NULs.

## The machine it runs on (`src/os/env.ts`, `src/os/pressure.ts`)

`Host.environment()` gives what the app can see (the desktop app asks the OS through `system_snapshot` in
`desktop/src-tauri/src/lib.rs`, using the `sysinfo` crate: memory, CPUs, OS and the 40 processes using the most
memory, names and sizes only). Without it MindBot uses what Node or the browser lets it see.

After every turn MindBot checks how short the machine is (at most every 30 seconds). Below 12% or 1 GB free, or on a
battery under 15% that isn't charging, it lets go of what it can build again and background study waits; below 5% or
300 MB it also drops its caches and refuses study. `createMindBot({ frugal: false })` turns this off.
