import { app, safeStorage } from 'electron';
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

let cachedMacAdhoc: boolean | null = null;

/**
 * On macOS, unsigned or ad-hoc signed .app bundles (dev builds or local unsigned
 * `electron-builder` packages without an Apple Developer ID certificate) cannot be
 * permanently trusted by macOS Keychain ACLs, causing macOS to prompt for the login
 * keychain password on EVERY launch.
 *
 * Returns true when running on macOS without a real Apple Team ID code signature.
 */
export function isMacAdhocOrUnsigned(): boolean {
  if (process.platform !== 'darwin') return false;
  if (cachedMacAdhoc !== null) return cachedMacAdhoc;

  try {
    // Resolve enclosing .app bundle path from process.execPath
    // e.g. .../GitLab Desktop.app/Contents/MacOS/GitLab Desktop -> .../GitLab Desktop.app
    const marker = '.app/';
    const idx = process.execPath.indexOf(marker);
    const target = idx !== -1 ? process.execPath.slice(0, idx + 4) : process.execPath;

    const res = spawnSync('/usr/bin/codesign', ['-dv', target], {
      encoding: 'utf8',
    });
    const output = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
    if (res.status !== 0 && !output.includes('TeamIdentifier=')) {
      cachedMacAdhoc = true;
      return true;
    }

    const isAdhoc = /Signature=adhoc/i.test(output) || /TeamIdentifier=not set/i.test(output);
    cachedMacAdhoc = isAdhoc;
    return isAdhoc;
  } catch {
    // Conservative default on macOS if codesign check fails: assume ad-hoc to prevent endless prompts
    cachedMacAdhoc = true;
    return true;
  }
}

export interface AccountCredential {
  authType: 'pat' | 'oauth';
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  clientId?: string;
}

interface StoredSecret {
  mode: 'safeStorage' | 'aes';
  payload: string;
}

type SecretMap = Record<string, StoredSecret>;

/**
 * Stores GitLab PATs, OAuth2 tokens, and external registry credentials encrypted at rest.
 * Uses Electron's safeStorage (OS Keychain / DPAPI / Secret Service) when the app has a
 * stable trusted signature, and falls back to AES-256-GCM with an owner-only (0600) local
 * key on headless Linux or unsigned/ad-hoc macOS builds so macOS Keychain never prompts on
 * every app launch.
 */
export class SecretStore {
  private secretsPath: string;
  private keyPath: string;
  private avoidSafeStorage: boolean;
  private cache: SecretMap | null = null;

  constructor(baseDir?: string, options?: { avoidSafeStorage?: boolean }) {
    const dir = baseDir ?? app.getPath('userData');
    this.secretsPath = path.join(dir, 'gitlab-desktop-secrets.json');
    this.keyPath = path.join(dir, '.gitlab-desktop-local.key');
    this.avoidSafeStorage = options?.avoidSafeStorage ?? isMacAdhocOrUnsigned();
  }

  static hasSafeStorageEntries(baseDir: string): boolean {
    try {
      const secretsPath = path.join(baseDir, 'gitlab-desktop-secrets.json');
      if (!fs.existsSync(secretsPath)) return false;
      const parsed = JSON.parse(fs.readFileSync(secretsPath, 'utf8')) as SecretMap;
      return Object.values(parsed).some((entry) => entry && entry.mode === 'safeStorage');
    } catch {
      return false;
    }
  }

  private ensureDir(): void {
    const dir = path.dirname(this.secretsPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
  }

  private getFallbackKey(): Buffer {
    this.ensureDir();
    if (fs.existsSync(this.keyPath)) {
      return Buffer.from(fs.readFileSync(this.keyPath, 'utf8').trim(), 'hex');
    }
    const key = crypto.randomBytes(32);
    fs.writeFileSync(this.keyPath, key.toString('hex'), { mode: 0o600 });
    return key;
  }

  private load(): SecretMap {
    if (this.cache) return this.cache;
    try {
      if (fs.existsSync(this.secretsPath)) {
        const raw = fs.readFileSync(this.secretsPath, 'utf8');
        this.cache = JSON.parse(raw) as SecretMap;
        return this.cache;
      }
    } catch {
      // Corrupt or unreadable store; start fresh
    }
    this.cache = {};
    return this.cache;
  }

  private persist(): void {
    this.ensureDir();
    fs.writeFileSync(this.secretsPath, JSON.stringify(this.cache ?? {}, null, 2), {
      mode: 0o600,
    });
  }

  private encryptAes(plaintext: string): StoredSecret {
    const key = this.getFallbackKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const combined = Buffer.concat([iv, tag, enc]).toString('base64');
    return { mode: 'aes', payload: combined };
  }

  private encryptRaw(plaintext: string): StoredSecret {
    if (!this.avoidSafeStorage && safeStorage && safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(plaintext).toString('base64');
      return { mode: 'safeStorage', payload: encrypted };
    }
    return this.encryptAes(plaintext);
  }

  /**
   * One-time migration for ad-hoc/unsigned macOS builds: decrypts any existing
   * `safeStorage` entries and re-encrypts them with `aes` so future launches can
   * run with `--use-mock-keychain` and never trigger the macOS Keychain prompt again.
   */
  migrateSafeStorageToAes(): number {
    if (!this.avoidSafeStorage) return 0;
    const map = this.load();
    let migrated = 0;
    for (const [id, entry] of Object.entries(map)) {
      if (entry && entry.mode === 'safeStorage') {
        const plain = this.decryptRaw(entry);
        if (plain !== null) {
          map[id] = this.encryptAes(plain);
          migrated++;
        }
      }
    }
    if (migrated > 0) {
      this.persist();
    }
    return migrated;
  }

  private decryptRaw(entry: StoredSecret): string | null {
    try {
      if (entry.mode === 'safeStorage') {
        if (!safeStorage || !safeStorage.isEncryptionAvailable()) return null;
        return safeStorage.decryptString(Buffer.from(entry.payload, 'base64'));
      }
      const key = this.getFallbackKey();
      const buf = Buffer.from(entry.payload, 'base64');
      const iv = buf.subarray(0, 12);
      const tag = buf.subarray(12, 28);
      const enc = buf.subarray(28);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
    } catch {
      return null;
    }
  }

  setCredential(accountId: string, credential: AccountCredential): void {
    const map = this.load();
    map[accountId] = this.encryptRaw(JSON.stringify(credential));
    this.persist();
  }

  getCredential(accountId: string): AccountCredential | null {
    const map = this.load();
    const entry = map[accountId];
    if (!entry) return null;
    const raw = this.decryptRaw(entry);
    if (!raw) return null;

    if (raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw) as Partial<AccountCredential>;
        if (parsed.accessToken) {
          return {
            authType: parsed.authType === 'oauth' ? 'oauth' : 'pat',
            accessToken: parsed.accessToken,
            refreshToken: parsed.refreshToken,
            expiresAt: parsed.expiresAt,
            clientId: parsed.clientId,
          };
        }
      } catch {
        // Fall through to legacy plain PAT
      }
    }
    return {
      authType: 'pat',
      accessToken: raw,
    };
  }

  setToken(accountId: string, token: string): void {
    this.setCredential(accountId, { authType: 'pat', accessToken: token });
  }

  getToken(accountId: string): string | null {
    return this.getCredential(accountId)?.accessToken ?? null;
  }

  deleteToken(accountId: string): void {
    const map = this.load();
    if (accountId in map) {
      delete map[accountId];
      this.persist();
    }
  }
}
