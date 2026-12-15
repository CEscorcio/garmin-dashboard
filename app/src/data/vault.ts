// Opens data/vault.json, the owner's data encrypted by scripts/vault.py (PBKDF2-SHA256 + AES-256-GCM, gzip).
// The password is never stored: the device keeps only the derived AES key, tied to the vault's salt.

export interface Vault { v: number; iter: number; salt: string; iv: string; data: string; updated?: string }
export interface OwnerKey { salt: string; key: string }

const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));

export class WrongPassword extends Error {}

/** The vault, or null when the repository has no vault yet (data files still plain). */
export async function fetchVault(): Promise<Vault | null> {
  const r = await fetch('data/vault.json', { cache: 'no-cache' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`data/vault.json: ${r.status}`);
  return r.json();
}

/** Derives the vault key from the password, for this vault's salt. */
export async function deriveKey(password: string, vault: Vault): Promise<OwnerKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(vault.salt), iterations: vault.iter }, base, 256);
  return { salt: vault.salt, key: b64(bits) };
}

/** Decrypts the vault: file name → file text. Throws WrongPassword when the key does not fit. */
export async function openVault(vault: Vault, k: OwnerKey): Promise<Record<string, string>> {
  if (k.salt !== vault.salt) throw new WrongPassword('The data was re-encrypted; type the password again.');
  const key = await crypto.subtle.importKey('raw', unb64(k.key), 'AES-GCM', false, ['decrypt']);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(vault.iv) }, key, unb64(vault.data));
  } catch {
    throw new WrongPassword('That password does not open your data.');
  }
  const text = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(text);
}
