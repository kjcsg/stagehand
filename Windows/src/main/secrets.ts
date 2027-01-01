// Passwords and keys for other services. They stay on this computer, locked to its Windows or Mac account, and never go in
// the library, a backup, or anything sent to a window.
import { SYSTEM } from '../core/platform.ts';
import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { writeWhole } from './store.ts';

export type SecretName = 'esv' | 'apibible' | 'pcoID' | 'pcoSecret' | 'remote' | 'anthropic' | 'othermodel';
export const SECRETS: SecretName[] = ['esv', 'apibible', 'pcoID', 'pcoSecret', 'remote', 'anthropic', 'othermodel'];
let all: Partial<Record<SecretName, string>> | undefined;
const file = () => path.join(app.getPath('userData'), 'keys.json');

// The test machines have no key store.
const ready = () => { if (process.env.SCREENS_TEST === '1' && process.platform === 'linux') safeStorage.setUsePlainTextEncryption(true); };
/** Words locked to this account, for plugins to keep. Undefined when they can't be locked, or opened. */
export function seal(t: string): string | undefined { ready(); return safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(t).toString('base64') : undefined; }
export function unseal(t: unknown): string | undefined { ready(); try { return typeof t === 'string' ? safeStorage.decryptString(Buffer.from(t, 'base64')) : undefined; } catch { return undefined; } }

function load() {
  if (all) return all;
  all = {};
  ready();
  try {
    const kept = JSON.parse(fs.readFileSync(file(), 'utf8'));
    for (const k of SECRETS) if (typeof kept[k] === 'string') try { all[k] = safeStorage.decryptString(Buffer.from(kept[k], 'base64')); } catch { /* from another account: asked for again */ }
  } catch { /* none yet */ }
  return all;
}
export const secret = (k: SecretName) => load()[k] || undefined;
export const secretsSet = () => SECRETS.filter(k => secret(k));
/** An empty value forgets it. */
export function setSecret(k: SecretName, v: string) {
  if (!SECRETS.includes(k)) throw new Error('Not allowed');
  const now = load();
  if (v.trim()) now[k] = v.trim(); else delete now[k];
  if (!safeStorage.isEncryptionAvailable()) throw new Error(SYSTEM + " can't lock keys away on this account, so it will be forgotten when the app closes.");
  writeWhole(file(), JSON.stringify(Object.fromEntries(Object.entries(now).map(([n, x]) => [n, safeStorage.encryptString(x!).toString('base64')]))));
}
