// What the app asks before it starts, kept on this device only.
import type { OwnerKey } from './vault';

export interface Setup {
  name: string;
  /** intervals.icu API key. */
  key: string;
  /** Present on the owner's devices: the key that opens data/vault.json ('plain' while the data is not encrypted yet). */
  owner?: OwnerKey | 'plain';
}

const STORE = 'gr-setup';
const OLD_KEYS = ['icu-api-key', 'icu-cache', 'icu-asked'];

export function readSetup(): Setup | null {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || 'null');
    return s && s.key ? s : null;
  } catch { return null; }
}
export function saveSetup(s: Setup): void {
  try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* storage unavailable */ }
}
/** Forgets everything this device kept: settings, key and synced data. */
export function clearSetup(): void {
  try { [STORE, ...OLD_KEYS].forEach((k) => localStorage.removeItem(k)); } catch { /* storage unavailable */ }
}
/** The key typed in the previous version of the app, to prefill the setup form. */
export const legacyKey = (): string => { try { return localStorage.getItem('icu-api-key') || ''; } catch { return ''; } };
