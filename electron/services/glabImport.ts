import fs from 'fs';
import os from 'os';
import path from 'path';
import type { GlabDetectedHost } from '../types';

export interface ParsedGlabEntry extends GlabDetectedHost {
  token?: string;
  refreshToken?: string;
  oauthClientId?: string;
}

function unquoteYaml(val: string): string {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Lightweight, dependency-free parser for the `hosts:` section of `glab-cli/config.yml`.
 */
export function parseGlabConfigYaml(yamlContent: string, configPath: string): ParsedGlabEntry[] {
  const lines = yamlContent.split(/\r?\n/);
  const entries: ParsedGlabEntry[] = [];

  let inHosts = false;
  let hostsIndent = 0;
  let currentHost: string | null = null;
  let hostIndent = -1;
  let currentFields: Record<string, string> = {};

  const flush = () => {
    if (!currentHost) return;
    const protocol = currentFields.api_protocol || 'https';
    const apiHost = currentFields.api_host || currentHost;
    const subfolder = currentFields.subfolder
      ? `/${currentFields.subfolder.replace(/^\/+|\/+$/g, '')}`
      : '';
    const baseUrl = /^https?:\/\//i.test(apiHost)
      ? `${apiHost.replace(/\/+$/, '')}${subfolder}`
      : `${protocol}://${apiHost.replace(/\/+$/, '')}${subfolder}`;

    const token = currentFields.token || undefined;
    const refreshToken = currentFields.oauth2_refresh_token || undefined;
    const isOAuth =
      Boolean(refreshToken) ||
      currentFields.is_oauth2 === 'true' ||
      currentFields.auth_type === 'oauth';

    entries.push({
      host: currentHost.toLowerCase(),
      baseUrl,
      user: currentFields.user || undefined,
      hasToken: Boolean(token),
      isOAuth,
      configPath,
      token,
      refreshToken,
      oauthClientId: currentFields.client_id || undefined,
    });
  };

  for (const rawLine of lines) {
    // Strip comments (when not inside quotes)
    const stripped = rawLine.replace(/\s+#.*$/, '');
    if (!stripped.trim() || stripped.trim().startsWith('#')) continue;

    const indent = rawLine.search(/\S/);
    const trimmed = stripped.trim();

    if (!inHosts) {
      if (trimmed === 'hosts:') {
        inHosts = true;
        hostsIndent = indent;
      }
      continue;
    }

    // Left the hosts: block
    if (indent <= hostsIndent) {
      flush();
      currentHost = null;
      inHosts = false;
      continue;
    }

    // Host entry line e.g. "    gitlab.com:"
    if (hostIndent === -1 || indent === hostIndent) {
      const hostMatch = trimmed.match(/^([^:]+):\s*$/);
      if (hostMatch) {
        flush();
        hostIndent = indent;
        currentHost = unquoteYaml(hostMatch[1]);
        currentFields = {};
        continue;
      }
    }

    // Key-value under current host
    if (currentHost && indent > hostIndent) {
      const kvMatch = trimmed.match(/^([a-zA-Z0-9_.-]+):\s*(.*)$/);
      if (kvMatch) {
        const key = kvMatch[1];
        const val = unquoteYaml(kvMatch[2]);
        if (val !== '' && val !== 'null' && val !== '~') {
          currentFields[key] = val;
        }
      }
    }
  }

  flush();
  return entries;
}

export function getCandidateGlabConfigPaths(): string[] {
  const home = os.homedir();
  const candidates: string[] = [];

  if (process.env.GLAB_CONFIG_DIR) {
    candidates.push(path.join(process.env.GLAB_CONFIG_DIR, 'config.yml'));
  }
  if (process.env.XDG_CONFIG_HOME) {
    candidates.push(path.join(process.env.XDG_CONFIG_HOME, 'glab-cli', 'config.yml'));
  }
  candidates.push(path.join(home, '.config', 'glab-cli', 'config.yml'));
  if (process.platform === 'darwin') {
    candidates.push(path.join(home, 'Library', 'Application Support', 'glab-cli', 'config.yml'));
  }
  if (process.platform === 'win32' && process.env.APPDATA) {
    candidates.push(path.join(process.env.APPDATA, 'glab-cli', 'config.yml'));
  }

  return Array.from(new Set(candidates));
}

export function detectGlabEntries(): ParsedGlabEntry[] {
  const results: ParsedGlabEntry[] = [];
  const seenHosts = new Set<string>();

  for (const cfgPath of getCandidateGlabConfigPaths()) {
    if (!fs.existsSync(cfgPath)) continue;
    try {
      const raw = fs.readFileSync(cfgPath, 'utf8');
      const parsed = parseGlabConfigYaml(raw, cfgPath);
      for (const entry of parsed) {
        if (!seenHosts.has(entry.host)) {
          seenHosts.add(entry.host);
          results.push(entry);
        }
      }
    } catch {
      // Skip unreadable config file
    }
  }

  return results;
}
