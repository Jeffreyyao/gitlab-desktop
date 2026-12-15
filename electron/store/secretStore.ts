import { app, safeStorage } from 'electron';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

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
 * Stores GitLab PATs and OAuth2 tokens (including refresh tokens) encrypted at rest.
 * Uses Electron's safeStorage (macOS Keychain, Windows DPAPI, Linux Secret Service)
 * whenever available, with an AES-256-GCM local-key fallback for headless Linux environments.
 */
export class SecretStore {
  private secretsPath: string;
  private keyPath: string;
  private cache: SecretMap | null = null;

  constructor(baseDir?: string) {
    const dir = baseDir ?? app.getPath('userData');
    this.secretsPath = path.join(dir, 'gitlab-desktop-secrets.json');
    this.keyPath = path.join(dir, '.gitlab-desktop-local.key');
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

  private encryptRaw(plaintext: string): StoredSecret {
    if (safeStorage && safeStorage.isEncryptionAvailable()) {
      const encrypted = safeStorage.encryptString(plaintext).toString('base64');
      return { mode: 'safeStorage', payload: encrypted };
    }
    const key = this.getFallbackKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const combined = Buffer.concat([iv, tag, enc]).toString('base64');
    return { mode: 'aes', payload: combined };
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
