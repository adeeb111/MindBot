/* What MindBot knows about computers and networks, for any part of an app to use, not only the chat: the network
   calculators (net/ip.ts, net/rate.ts), Windows and Linux (os/windows.ts, os/linux.ts, os/codes.ts), reading what
   either prints (os/paste.ts), and the machine it runs on (os/env.ts). Learned once, used wherever it applies: a
   navigation feature can ask what a process is, read a pasted table, or check the machine's memory before it starts
   something heavy.
   Load it when needed (knowHow() from src/index.ts): it is not part of what every turn loads. */
export * as ip from './net/ip';
export * as rate from './net/rate';
export { askNet } from './net/ask';
export { askOs } from './os/ask';
export * as windows from './os/windows';
export * as linux from './os/linux';
export * as codes from './os/codes';
export { readPaste, describe, procInfo, VERDICT, logHint, type Read, type Proc, type Conn, type Iface, type Disk } from './os/paste';
export { machine, pressure, askMachine, type Machine } from './os/env';
