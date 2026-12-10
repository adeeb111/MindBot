/* Built-in packs: documents shipped with the app, kept under paths "pack:…" and never counted as the person's own. */
import { host } from './host';
export const isPack = (path: string) => path.startsWith('pack:');
export const aboutCode = (q: string) => host().aboutCode?.(q) ?? false;
export const devSystem = () => host().devSystem ?? '';
