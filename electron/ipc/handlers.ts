import { BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import { execFile, spawn } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { ConfigStore, parseGitRemoteUrl } from '../store/configStore';
import { SecretStore } from '../store/secretStore';
import * as gitService from '../services/gitService';
import * as gitlabApi from '../services/gitlabApi';
import * as externalRegistryApi from '../services/externalRegistryApi';
import * as oauthService from '../services/oauthService';
import * as glabImport from '../services/glabImport';
import { AuthExpiredError, detectAuthExpiredError } from '../services/authError';
import type {
  ActionResult,
  AppSettings,
  GitLabAccount,
  GitLabInstance,
  SessionExpiredEvent,
} from '../types';

function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

function fail<T = never>(err: unknown): ActionResult<T> {
  const message = err instanceof Error ? err.message : String(err);
  return { ok: false, error: message };
}

function resolveRepoBinding(
  configStore: ConfigStore,
  repoId: string
): {
  repoPath: string;
  instance?: GitLabInstance;
  account?: GitLabAccount;
  projectPath?: string;
} {
  const repo = configStore.getRepository(repoId);
  if (!repo) throw new Error('Repository not found');
  if (!fs.existsSync(repo.path)) {
    throw new Error(`Repository folder no longer exists: ${repo.path}`);
  }

  let instance = repo.instanceId ? configStore.getInstance(repo.instanceId) : undefined;
  let account = repo.accountId ? configStore.getAccount(repo.accountId) : undefined;
  let projectPath = repo.projectPath;

  if (!instance && repo.remoteUrl) {
    const parsed = parseGitRemoteUrl(repo.remoteUrl);
    if (parsed) {
      instance = configStore.findInstanceByHost(parsed.host);
      if (!projectPath) projectPath = parsed.projectPath;
    }
  }

  if (instance && !account) {
    const cfg = configStore.getConfig();
    if (cfg.activeAccountId) {
      const activeAcc = configStore.getAccount(cfg.activeAccountId);
      if (activeAcc && activeAcc.instanceId === instance.id) {
        account = activeAcc;
      }
    }
    if (!account) {
      account = cfg.accounts.find((a) => a.instanceId === instance!.id);
    }
  }

  return {
    repoPath: repo.path,
    instance,
    account,
    projectPath,
  };
}

async function resolveRepoAuth(
  configStore: ConfigStore,
  secretStore: SecretStore,
  repoId: string
): Promise<{
  repoPath: string;
  instance?: GitLabInstance;
  account?: GitLabAccount;
  token?: string;
  authType: 'pat' | 'oauth';
  projectPath?: string;
  auth?: gitService.GitAuthContext;
}> {
  const { repoPath, instance, account, projectPath } = resolveRepoBinding(configStore, repoId);

  const cred = account
    ? await oauthService.resolveValidCredential(configStore, secretStore, account.id)
    : null;
  const token = cred?.accessToken;
  const authType: 'pat' | 'oauth' = cred?.authType ?? account?.authType ?? 'pat';
  const auth: gitService.GitAuthContext | undefined =
    token || instance?.allowInsecureTls
      ? {
          username: 'oauth2',
          token,
          allowInsecureTls: instance?.allowInsecureTls,
        }
      : undefined;

  return {
    repoPath,
    instance,
    account,
    token,
    authType,
    projectPath,
    auth,
  };
}

function launchExternalEditor(targetPath: string, settings: AppSettings): Promise<void> {
  return new Promise((resolve, reject) => {
    const isMac = process.platform === 'darwin';
    const isWin = process.platform === 'win32';

    const editorMap: Record<string, { cmd: string; macApp?: string }> = {
      vscode: { cmd: isWin ? 'code.cmd' : 'code', macApp: 'Visual Studio Code' },
      cursor: { cmd: isWin ? 'cursor.cmd' : 'cursor', macApp: 'Cursor' },
      zed: { cmd: 'zed', macApp: 'Zed' },
      webstorm: { cmd: 'webstorm', macApp: 'WebStorm' },
      sublime: { cmd: 'subl', macApp: 'Sublime Text' },
    };

    if (settings.externalEditor === 'custom' && settings.customEditorCommand.trim()) {
      const child = spawn(settings.customEditorCommand.trim(), [targetPath], {
        detached: true,
        stdio: 'ignore',
      });
      child.on('error', reject);
      child.unref();
      resolve();
      return;
    }

    const entry = editorMap[settings.externalEditor] ?? editorMap.vscode;
    const child = spawn(entry.cmd, [targetPath], {
      detached: true,
      stdio: 'ignore',
      shell: isWin,
    });
    child.on('error', () => {
      if (isMac && entry.macApp) {
        execFile('open', ['-a', entry.macApp, targetPath], (err) => {
          if (err) reject(new Error(`Could not open ${entry.macApp}. Make sure it is installed.`));
          else resolve();
        });
      } else {
        reject(new Error(`Could not launch editor "${entry.cmd}". Check Settings -> External Editor.`));
      }
    });
    child.unref();
    // Resolve briefly if spawn succeeds
    setTimeout(() => resolve(), 150);
  });
}

function launchExternalTerminal(targetPath: string, settings: AppSettings): Promise<void> {
  return new Promise((resolve, reject) => {
    const isMac = process.platform === 'darwin';
    const isWin = process.platform === 'win32';

    if (isMac) {
      const appMap: Record<string, string> = {
        terminal: 'Terminal',
        iterm: 'iTerm',
        warp: 'Warp',
        ghostty: 'Ghostty',
      };
      const appName = appMap[settings.externalTerminal] || 'Terminal';
      execFile('open', ['-a', appName, targetPath], (err) => {
        if (err) reject(new Error(`Could not open ${appName}`));
        else resolve();
      });
      return;
    }

    if (isWin) {
      const cmd = settings.externalTerminal === 'wt' ? 'wt.exe' : 'cmd.exe';
      const args = settings.externalTerminal === 'wt' ? ['-d', targetPath] : ['/K', `cd /d "${targetPath}"`];
      const child = spawn(cmd, args, { detached: true, stdio: 'ignore', shell: true });
      child.on('error', reject);
      child.unref();
      resolve();
      return;
    }

    // Linux
    const child = spawn(settings.externalTerminal || 'x-terminal-emulator', [], {
      cwd: targetPath,
      detached: true,
      stdio: 'ignore',
    });
    child.on('error', reject);
    child.unref();
    resolve();
  });
}

export function registerIpcHandlers(
  configStore: ConfigStore,
  secretStore: SecretStore,
  getMainWindow: () => BrowserWindow | null
): void {
  const notifySessionExpired = (params: {
    accountId: string;
    instanceId?: string;
    reason: string;
    detail?: string;
    silent?: boolean;
  }): SessionExpiredEvent => {
    const account = configStore.getAccount(params.accountId);
    const resolvedInstanceId = params.instanceId || account?.instanceId || '';
    const instance = resolvedInstanceId ? configStore.getInstance(resolvedInstanceId) : undefined;
    const payload: SessionExpiredEvent = {
      accountId: params.accountId,
      instanceId: resolvedInstanceId,
      username: account?.username,
      accountName: account?.name,
      instanceName: instance?.name,
      host: instance?.host,
      authType: account?.authType,
      reason: params.reason,
      detail: params.detail,
      detectedAt: new Date().toISOString(),
      silent: params.silent,
    };
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('auth:sessionExpired', payload);
    }
    return payload;
  };

  const failForAccount = <T = never>(
    err: unknown,
    ctx?: {
      accountId?: string;
      instanceId?: string;
      isGitRemote?: boolean;
      silent?: boolean;
    }
  ): ActionResult<T> => {
    const detected = detectAuthExpiredError(err, { isGitRemote: ctx?.isGitRemote });
    if (detected.expired && ctx?.accountId) {
      const payload = notifySessionExpired({
        accountId: ctx.accountId,
        instanceId: ctx.instanceId,
        reason: detected.reason,
        detail: detected.detail,
        silent: ctx.silent,
      });
      return {
        ok: false,
        error: detected.reason,
        errorCode: 'AUTH_EXPIRED',
        authExpired: payload,
      };
    }
    return fail<T>(err);
  };

  const failForRepo = <T = never>(
    err: unknown,
    repoId: string,
    options?: { isGitRemote?: boolean; silent?: boolean }
  ): ActionResult<T> => {
    let accountId: string | undefined;
    let instanceId: string | undefined;
    try {
      const binding = resolveRepoBinding(configStore, repoId);
      accountId = binding.account?.id;
      instanceId = binding.instance?.id;
    } catch {
      // Ignore missing repo lookup errors
    }
    return failForAccount<T>(err, {
      accountId,
      instanceId,
      isGitRemote: options?.isGitRemote,
      silent: options?.silent,
    });
  };

  // --- Config & Settings ---
  ipcMain.handle('config:get', () => configStore.getConfig());
  ipcMain.handle('config:updateSettings', (_e, patch: Partial<AppSettings>) =>
    configStore.updateSettings(patch)
  );

  // --- Instances (GitLab Deployments / Domains) ---
  ipcMain.handle('instances:add', async (_e, input) => {
    try {
      const instance = configStore.addInstance(input);
      return ok({ instance, config: configStore.getConfig() });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('instances:update', async (_e, id: string, patch) => {
    try {
      const instance = configStore.updateInstance(id, patch);
      return ok({ instance, config: configStore.getConfig() });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('instances:remove', async (_e, id: string) => {
    try {
      const { removedAccountIds, config } = configStore.removeInstance(id);
      for (const accId of removedAccountIds) {
        secretStore.deleteToken(accId);
      }
      return ok(config);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('instances:test', async (_e, input) => {
    try {
      const res = await gitlabApi.testGitLabConnection(input);
      return ok(res);
    } catch (err) {
      return fail(err);
    }
  });

  // --- Accounts ---
  ipcMain.handle('accounts:add', async (_e, input: { instanceId: string; token: string; label?: string }) => {
    try {
      const instance = configStore.getInstance(input.instanceId);
      if (!instance) throw new Error('Selected GitLab domain not found');
      const token = input.token.trim();
      if (!token) throw new Error('Personal Access Token is required');

      const { user, scopes, version } = await gitlabApi.fetchGitLabUser(instance, token);
      if (version && version !== instance.version) {
        configStore.updateInstance(instance.id, { version });
      }

      const now = new Date().toISOString();
      const candidate: GitLabAccount = {
        id: `acc-${crypto.randomUUID().slice(0, 8)}`,
        instanceId: instance.id,
        userId: user.id,
        username: user.username,
        name: user.name || user.username,
        email: user.email || user.public_email || `${user.username}@users.noreply.${instance.host}`,
        avatarUrl: user.avatar_url || '',
        webUrl: user.web_url || `${instance.baseUrl}/${user.username}`,
        authType: 'pat',
        label: input.label?.trim() || undefined,
        scopes,
        tokenLastValidatedAt: now,
        createdAt: now,
      };

      const saved = configStore.upsertAccount(candidate);
      secretStore.setCredential(saved.id, { authType: 'pat', accessToken: token });
      return ok({ account: saved, config: configStore.getConfig() });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle(
    'accounts:startOAuth',
    async (_e, input: { instanceId: string; clientId: string; label?: string }) => {
      try {
        const instance = configStore.getInstance(input.instanceId);
        if (!instance) throw new Error('Selected GitLab domain not found');
        const clientId = input.clientId.trim();
        if (!clientId) throw new Error('OAuth Application (Client) ID is required');

        // Persist the OAuth Client ID on the instance for future 1-click sign-ins
        if (instance.oauthClientId !== clientId) {
          configStore.updateInstance(instance.id, { oauthClientId: clientId });
        }

        const { credential, scopes: oauthScopes } = await oauthService.startOAuthLogin(
          instance,
          clientId
        );

        const { user, version } = await gitlabApi.fetchGitLabUser(
          instance,
          credential.accessToken,
          'oauth'
        );
        if (version && version !== instance.version) {
          configStore.updateInstance(instance.id, { version });
        }

        const now = new Date().toISOString();
        const candidate: GitLabAccount = {
          id: `acc-${crypto.randomUUID().slice(0, 8)}`,
          instanceId: instance.id,
          userId: user.id,
          username: user.username,
          name: user.name || user.username,
          email:
            user.email || user.public_email || `${user.username}@users.noreply.${instance.host}`,
          avatarUrl: user.avatar_url || '',
          webUrl: user.web_url || `${instance.baseUrl}/${user.username}`,
          authType: 'oauth',
          label: input.label?.trim() || undefined,
          scopes: oauthScopes,
          tokenLastValidatedAt: now,
          createdAt: now,
        };

        const saved = configStore.upsertAccount(candidate);
        secretStore.setCredential(saved.id, credential);
        return ok({ account: saved, config: configStore.getConfig() });
      } catch (err) {
        return fail(err);
      }
    }
  );

  ipcMain.handle('accounts:cancelOAuth', () => {
    oauthService.cancelOAuthLogin();
  });

  ipcMain.handle('accounts:oauthRedirectUri', () => oauthService.OAUTH_REDIRECT_URI);

  ipcMain.handle('accounts:detectGlab', async () => {
    try {
      const detected = glabImport.detectGlabEntries().map((e) => ({
        host: e.host,
        baseUrl: e.baseUrl,
        user: e.user,
        hasToken: e.hasToken,
        isOAuth: e.isOAuth,
        configPath: e.configPath,
      }));
      return ok(detected);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('accounts:importGlab', async (_e, selectedHosts?: string[]) => {
    try {
      const entries = glabImport.detectGlabEntries().filter((e) => {
        if (!e.token) return false;
        if (selectedHosts && selectedHosts.length > 0) {
          return selectedHosts.includes(e.host);
        }
        return true;
      });

      let imported = 0;
      const errors: string[] = [];

      for (const entry of entries) {
        if (!entry.token) continue;
        try {
          let instance = configStore.findInstanceByHost(entry.host);
          if (!instance) {
            instance = configStore.addInstance({
              name: entry.host === 'gitlab.com' ? 'GitLab.com' : entry.host,
              baseUrl: entry.baseUrl,
              allowInsecureTls: false,
            });
          }

          if (entry.oauthClientId && !instance.oauthClientId) {
            instance = configStore.updateInstance(instance.id, {
              oauthClientId: entry.oauthClientId,
            });
          }

          // Try OAuth Bearer first if glab marked it OAuth, otherwise PAT (with fallback)
          let authType: 'pat' | 'oauth' = entry.isOAuth ? 'oauth' : 'pat';
          let profile: Awaited<ReturnType<typeof gitlabApi.fetchGitLabUser>>;
          try {
            profile = await gitlabApi.fetchGitLabUser(instance, entry.token, authType);
          } catch {
            authType = authType === 'oauth' ? 'pat' : 'oauth';
            profile = await gitlabApi.fetchGitLabUser(instance, entry.token, authType);
          }

          if (profile.version && profile.version !== instance.version) {
            configStore.updateInstance(instance.id, { version: profile.version });
          }

          const now = new Date().toISOString();
          const saved = configStore.upsertAccount({
            id: `acc-${crypto.randomUUID().slice(0, 8)}`,
            instanceId: instance.id,
            userId: profile.user.id,
            username: profile.user.username,
            name: profile.user.name || profile.user.username,
            email:
              profile.user.email ||
              profile.user.public_email ||
              `${profile.user.username}@users.noreply.${instance.host}`,
            avatarUrl: profile.user.avatar_url || '',
            webUrl: profile.user.web_url || `${instance.baseUrl}/${profile.user.username}`,
            authType,
            label: 'glab',
            scopes: profile.scopes,
            tokenLastValidatedAt: now,
            createdAt: now,
          });

          secretStore.setCredential(saved.id, {
            authType,
            accessToken: entry.token,
            refreshToken: entry.refreshToken,
            clientId: entry.oauthClientId,
          });
          imported++;
        } catch (err) {
          errors.push(`${entry.host}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }

      return ok({ imported, errors, config: configStore.getConfig() });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('accounts:update', async (_e, accountId: string, patch: { label?: string; token?: string }) => {
    try {
      const existing = configStore.getAccount(accountId);
      if (!existing) throw new Error('Account not found');
      const instance = configStore.getInstance(existing.instanceId);
      if (!instance) throw new Error('GitLab instance not found');

      let updatedMeta: Partial<GitLabAccount> = {};
      if (patch.label !== undefined) {
        updatedMeta.label = patch.label.trim() || undefined;
      }

      if (patch.token && patch.token.trim()) {
        const token = patch.token.trim();
        const { user, scopes } = await gitlabApi.fetchGitLabUser(instance, token);
        secretStore.setToken(accountId, token);
        updatedMeta = {
          ...updatedMeta,
          authType: 'pat',
          username: user.username,
          name: user.name || user.username,
          email: user.email || user.public_email || existing.email,
          avatarUrl:
            user.avatar_url ||
            (existing.avatarUrl?.startsWith('data:image/') ? existing.avatarUrl : ''),
          scopes,
          tokenLastValidatedAt: new Date().toISOString(),
        };
      }

      const account = configStore.updateAccountMeta(accountId, updatedMeta);
      return ok({ account, config: configStore.getConfig() });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('accounts:remove', async (_e, accountId: string) => {
    try {
      secretStore.deleteToken(accountId);
      const config = configStore.removeAccount(accountId);
      return ok(config);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('accounts:switch', async (_e, input: { instanceId: string; accountId: string | null }) => {
    try {
      const config = configStore.switchActiveAccount(input.instanceId, input.accountId);
      return ok(config);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle(
    'accounts:revalidate',
    async (_e, accountId: string, options?: { silent?: boolean }) => {
      const existing = configStore.getAccount(accountId);
      try {
        if (!existing) throw new Error('Account not found');
        const instance = configStore.getInstance(existing.instanceId);
        if (!instance) throw new Error('GitLab instance not found');
        const cred = await oauthService.resolveValidCredential(configStore, secretStore, accountId);
        if (!cred) {
          throw new AuthExpiredError(
            'Stored credential could not be decrypted. Please sign in again.'
          );
        }

        const { user, scopes, version } = await gitlabApi.fetchGitLabUser(
          instance,
          cred.accessToken,
          cred.authType
        );
        if (version && version !== instance.version) {
          configStore.updateInstance(instance.id, { version });
        }
        const account = configStore.updateAccountMeta(accountId, {
          username: user.username,
          name: user.name || user.username,
          email: user.email || user.public_email || existing.email,
          avatarUrl:
            user.avatar_url ||
            (existing.avatarUrl?.startsWith('data:image/') ? existing.avatarUrl : ''),
          authType: cred.authType,
          scopes: scopes.length > 0 ? scopes : existing.scopes,
          tokenLastValidatedAt: new Date().toISOString(),
        });
        return ok({ account, config: configStore.getConfig() });
      } catch (err) {
        return failForAccount(err, {
          accountId,
          instanceId: existing?.instanceId,
          silent: options?.silent,
        });
      }
    }
  );

  ipcMain.handle('accounts:refreshAvatars', async () => {
    try {
      const cfg = configStore.getConfig();
      let changed = false;
      const debug: Array<{
        username: string;
        rawAvatarUrl: string;
        resolvedUrl?: string;
        status?: number;
        contentType?: string;
        finalUrl?: string;
        via?: string;
        error?: string;
      }> = [];

      for (const acc of cfg.accounts) {
        if (acc.avatarUrl && acc.avatarUrl.startsWith('data:image/')) continue;
        const instance = configStore.getInstance(acc.instanceId);
        if (!instance) continue;
        let cred: Awaited<ReturnType<typeof oauthService.resolveValidCredential>> = null;
        try {
          cred = await oauthService.resolveValidCredential(configStore, secretStore, acc.id);
        } catch (err) {
          const detected = detectAuthExpiredError(err);
          if (detected.expired && acc.id === cfg.activeAccountId) {
            notifySessionExpired({
              accountId: acc.id,
              instanceId: acc.instanceId,
              reason: detected.reason,
              detail: detected.detail,
              silent: true,
            });
          }
          debug.push({
            username: acc.username,
            rawAvatarUrl: acc.avatarUrl || '',
            error: err instanceof Error ? err.message : String(err),
          });
          continue;
        }
        if (!cred) {
          debug.push({
            username: acc.username,
            rawAvatarUrl: acc.avatarUrl || '',
            error: 'No stored credential found',
          });
          continue;
        }

        let rawUrl = acc.avatarUrl || '';
        if (!rawUrl) {
          try {
            const rawUser = await gitlabApi.fetchGitLabUserRaw(
              instance,
              cred.accessToken,
              cred.authType
            );
            rawUrl = rawUser.avatar_url || '';
          } catch (err) {
            const detected = detectAuthExpiredError(err);
            if (detected.expired && acc.id === cfg.activeAccountId) {
              notifySessionExpired({
                accountId: acc.id,
                instanceId: acc.instanceId,
                reason: detected.reason,
                detail: detected.detail,
                silent: true,
              });
            }
            debug.push({
              username: acc.username,
              rawAvatarUrl: '',
              error: `Failed to fetch /api/v4/user: ${err instanceof Error ? err.message : String(err)}`,
            });
            continue;
          }
        }

        const fetched = await gitlabApi.fetchAvatarWithDebug(
          instance,
          rawUrl,
          cred.accessToken,
          cred.authType
        );
        debug.push({
          username: acc.username,
          rawAvatarUrl: rawUrl,
          resolvedUrl: fetched.resolvedUrl,
          status: fetched.status,
          contentType: fetched.contentType,
          finalUrl: fetched.finalUrl,
          via: fetched.via,
          error: fetched.error,
        });

        const nextAvatar = fetched.dataUrl || '';
        if (nextAvatar !== acc.avatarUrl) {
          configStore.updateAccountMeta(acc.id, { avatarUrl: nextAvatar });
          changed = true;
        }
      }

      return ok({ changed, debug, config: configStore.getConfig() });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('accounts:syncAvatarWeb', async (_e, accountId: string) => {
    const account = configStore.getAccount(accountId);
    try {
      if (!account) throw new Error('Account not found');
      const instance = configStore.getInstance(account.instanceId);
      if (!instance) throw new Error('GitLab instance not found');
      const cred = await oauthService.resolveValidCredential(configStore, secretStore, account.id);
      if (!cred) {
        throw new AuthExpiredError(
          'Stored login credentials are missing or could not be decrypted. Please sign in again.'
        );
      }

      const rawUser = await gitlabApi.fetchGitLabUserRaw(instance, cred.accessToken, cred.authType);
      const avatarUrl = gitlabApi.resolveAvatarUrl(rawUser.avatar_url, instance.baseUrl);
      if (!avatarUrl) {
        throw new Error(`GitLab (${instance.host}) did not return an avatar URL for @${account.username}.`);
      }

      // 1. First try direct token/query-token fetch (no login window needed if server allows it)
      const direct = await gitlabApi.fetchAvatarWithDebug(
        instance,
        avatarUrl,
        cred.accessToken,
        cred.authType
      );
      if (direct.dataUrl) {
        const updated = configStore.updateAccountMeta(account.id, { avatarUrl: direct.dataUrl });
        return ok({ account: updated, config: configStore.getConfig() });
      }

      const partition = `persist:gitlab-web-${instance.id}`;
      const ses = session.fromPartition(partition);
      if (instance.allowInsecureTls) {
        ses.setCertificateVerifyProc((_req, cb) => cb(0));
      }

      const fetchViaSession = async (): Promise<string | null> => {
        try {
          const res = await ses.fetch(avatarUrl, {
            method: 'GET',
            redirect: 'follow',
            credentials: 'include',
          });
          const ct = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          if (res.status === 200 && ct.startsWith('image/')) {
            const arr = await res.arrayBuffer();
            if (arr.byteLength > 0 && arr.byteLength <= 1024 * 1024) {
              return `data:${ct};base64,${Buffer.from(arr).toString('base64')}`;
            }
          }
        } catch {
          // Not authenticated yet
        }
        return null;
      };

      // 2. Try silently using existing persisted web session cookies for THIS specific domain
      const existingDataUrl = await fetchViaSession();
      if (existingDataUrl) {
        const updated = configStore.updateAccountMeta(account.id, { avatarUrl: existingDataUrl });
        return ok({ account: updated, config: configStore.getConfig() });
      }

      // 3. Open a compact login window strictly targeting THIS instance's domain
      const parent = getMainWindow();
      const loginUrl = `${instance.baseUrl.replace(/\/+$/, '')}/users/sign_in`;
      const instanceOrigin = new URL(instance.baseUrl).origin;

      const dataUrl = await new Promise<string>((resolve, reject) => {
        let settled = false;
        let checking = false;

        const authWin = new BrowserWindow({
          width: 540,
          height: 680,
          parent: parent ?? undefined,
          modal: false,
          title: `Sync Avatar — ${instance.name} (${instance.host})`,
          backgroundColor: '#161b22',
          webPreferences: {
            partition,
            nodeIntegration: false,
            contextIsolation: true,
          },
        });

        const updateWindowTitle = () => {
          if (authWin.isDestroyed()) return;
          const currentUrl = authWin.webContents.getURL() || loginUrl;
          authWin.setTitle(`Sync Avatar (${instance.host}) — ${currentUrl}`);
        };

        // Keep the actual domain & URL visible in the title bar instead of generic "Sign in · GitLab"
        authWin.on('page-title-updated', (event) => {
          event.preventDefault();
          updateWindowTitle();
        });

        // Keep any SSO popups inside this window so cookies stay in the same session
        authWin.webContents.setWindowOpenHandler(({ url }) => {
          if (/^https?:\/\//i.test(url)) {
            void authWin.loadURL(url);
          }
          return { action: 'deny' };
        });

        const injectDomainBanner = async () => {
          if (authWin.isDestroyed()) return;
          const currentUrl = authWin.webContents.getURL() || loginUrl;
          const bannerText = `Syncing @${account.username} avatar from ${instance.host} (${currentUrl}) — window closes automatically after sign-in`;
          const safeText = JSON.stringify(bannerText);
          try {
            await authWin.webContents.executeJavaScript(`(() => {
              const id = '__gitlab_desktop_sync_banner';
              let el = document.getElementById(id);
              if (!el) {
                el = document.createElement('div');
                el.id = id;
                el.style.cssText = 'position:sticky;top:0;z-index:2147483647;background:#1f1b2e;color:#f0f6fc;font:600 12px/1.4 -apple-system,BlinkMacSystemFont,sans-serif;padding:8px 12px;border-bottom:2px solid #fc6d26;word-break:break-all;';
                document.body && document.body.prepend(el);
              }
              if (el) el.textContent = ${safeText};
            })();`);
          } catch {
            // Ignore banner injection errors on intermediate redirects
          }
        };

        const captureInPage = async (): Promise<string | null> => {
          if (authWin.isDestroyed()) return null;
          try {
            const currentUrl = authWin.webContents.getURL();
            if (!currentUrl.startsWith(instanceOrigin)) return null;
            const res = (await authWin.webContents.executeJavaScript(`(async () => {
              try {
                const r = await fetch(${JSON.stringify(avatarUrl)}, { credentials: 'include' });
                const ct = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
                if (r.status !== 200 || !ct.startsWith('image/')) return null;
                const blob = await r.blob();
                if (blob.size === 0 || blob.size > 1048576) return null;
                return await new Promise((done) => {
                  const reader = new FileReader();
                  reader.onloadend = () => done(typeof reader.result === 'string' ? reader.result : null);
                  reader.onerror = () => done(null);
                  reader.readAsDataURL(blob);
                });
              } catch {
                return null;
              }
            })();`)) as string | null;
            return res && res.startsWith('data:image/') ? res : null;
          } catch {
            return null;
          }
        };

        const tryCapture = async () => {
          if (settled || checking || authWin.isDestroyed()) return;
          checking = true;
          let img = await fetchViaSession();
          if (!img) {
            img = await captureInPage();
          }
          checking = false;
          if (img && !settled) {
            settled = true;
            if (!authWin.isDestroyed()) authWin.close();
            resolve(img);
          }
        };

        authWin.webContents.on('did-finish-load', () => {
          updateWindowTitle();
          void injectDomainBanner();
          void tryCapture();
        });
        authWin.webContents.on('did-navigate', () => {
          updateWindowTitle();
          void tryCapture();
        });
        authWin.webContents.on('did-redirect-navigation', () => {
          updateWindowTitle();
        });

        authWin.on('closed', () => {
          if (!settled) {
            settled = true;
            reject(new Error('Avatar sync window was closed before login completed.'));
          }
        });

        void authWin.loadURL(loginUrl);
      });

      const updated = configStore.updateAccountMeta(account.id, { avatarUrl: dataUrl });
      return ok({ account: updated, config: configStore.getConfig() });
    } catch (err) {
      return failForAccount(err, {
        accountId,
        instanceId: account?.instanceId,
      });
    }
  });

  ipcMain.handle('accounts:pickAvatarFile', async (_e, accountId: string) => {
    try {
      const account = configStore.getAccount(accountId);
      if (!account) throw new Error('Account not found');
      const win = getMainWindow();
      const picked = await dialog.showOpenDialog(win ?? (undefined as never), {
        title: 'Choose Profile Picture',
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
      });
      if (picked.canceled || !picked.filePaths[0]) {
        return fail('Canceled');
      }
      const filePath = picked.filePaths[0];
      const stat = fs.statSync(filePath);
      if (stat.size > 2 * 1024 * 1024) {
        throw new Error('Image must be smaller than 2 MB.');
      }
      const ext = path.extname(filePath).toLowerCase().replace('.', '');
      const mime =
        ext === 'jpg' || ext === 'jpeg'
          ? 'image/jpeg'
          : ext === 'webp'
            ? 'image/webp'
            : ext === 'gif'
              ? 'image/gif'
              : 'image/png';
      const dataUrl = `data:${mime};base64,${fs.readFileSync(filePath).toString('base64')}`;
      const updated = configStore.updateAccountMeta(account.id, { avatarUrl: dataUrl });
      return ok({ account: updated, config: configStore.getConfig() });
    } catch (err) {
      return fail(err);
    }
  });

  // --- Repositories ---
  ipcMain.handle('repos:addLocal', async (_e, dirPath?: string) => {
    try {
      let target = dirPath;
      if (!target) {
        const win = getMainWindow();
        const res = await dialog.showOpenDialog(win ?? undefined as never, {
          properties: ['openDirectory'],
          title: 'Add Local Git Repository',
        });
        if (res.canceled || !res.filePaths[0]) {
          return fail('Canceled');
        }
        target = res.filePaths[0];
      }

      const isRepo = await gitService.isGitRepository(target);
      if (!isRepo) {
        throw new Error('The selected folder is not a Git repository.');
      }

      const root = await gitService.getRepoRoot(target);
      const remoteUrl = (await gitService.getRemoteOriginUrl(root)) ?? undefined;
      const repo = configStore.addOrUpdateRepository({
        name: path.basename(root),
        path: root,
        remoteUrl,
      });

      return ok({ repo, config: configStore.getConfig() });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('repos:create', async (_e, input) => {
    try {
      const targetDir = path.join(input.parentDir, input.name.trim());
      if (fs.existsSync(targetDir) && fs.readdirSync(targetDir).length > 0) {
        throw new Error(`Directory already exists and is not empty: ${targetDir}`);
      }

      const account = input.accountId ? configStore.getAccount(input.accountId) : undefined;
      const instance = input.instanceId ? configStore.getInstance(input.instanceId) : undefined;

      await gitService.initRepository({
        dirPath: targetDir,
        defaultBranch: input.defaultBranch || configStore.getConfig().settings.defaultBranchName,
        initReadme: input.initReadme,
        name: input.name.trim(),
        description: input.description,
        gitUserName: account?.name,
        gitUserEmail: account?.email,
      });

      let remoteUrl: string | undefined;
      let projectPath: string | undefined;

      if (input.publishToGitLab && instance && account) {
        const cred = await oauthService.resolveValidCredential(configStore, secretStore, account.id);
        if (!cred) {
          throw new AuthExpiredError(
            'Account credentials missing; please sign in again to publish to GitLab.'
          );
        }
        const project = await gitlabApi.createGitLabProject(
          instance,
          cred.accessToken,
          {
            name: input.name.trim(),
            description: input.description,
            visibility: input.visibility ?? 'private',
          },
          cred.authType
        );
        remoteUrl = project.httpUrlToRepo;
        projectPath = project.pathWithNamespace;
        await gitService.setRemoteOrigin(targetDir, remoteUrl);
        if (input.initReadme) {
          await gitService.publishBranch(
            targetDir,
            input.defaultBranch || 'main',
            {
              username: 'oauth2',
              token: cred.accessToken,
              allowInsecureTls: instance.allowInsecureTls,
            }
          );
        }
      }

      const repo = configStore.addOrUpdateRepository({
        name: input.name.trim(),
        path: targetDir,
        remoteUrl,
        instanceId: instance?.id,
        accountId: account?.id,
        projectPath,
      });

      return ok({ repo, config: configStore.getConfig() });
    } catch (err) {
      return failForAccount(err, {
        accountId: input.publishToGitLab ? input.accountId : undefined,
        instanceId: input.publishToGitLab ? input.instanceId : undefined,
        isGitRemote: Boolean(input.publishToGitLab),
      });
    }
  });

  ipcMain.handle('repos:clone', async (_e, input) => {
    try {
      const instance = input.instanceId ? configStore.getInstance(input.instanceId) : undefined;
      const account = input.accountId ? configStore.getAccount(input.accountId) : undefined;
      const cred = account
        ? await oauthService.resolveValidCredential(configStore, secretStore, account.id)
        : null;
      const token = cred?.accessToken;

      const auth: gitService.GitAuthContext | undefined =
        token || instance?.allowInsecureTls
          ? {
              username: 'oauth2',
              token,
              allowInsecureTls: instance?.allowInsecureTls,
            }
          : undefined;

      await gitService.cloneRepository(input.url, input.targetDir, auth);

      const settings = configStore.getConfig().settings;
      if (settings.autoSyncGitAuthor && account) {
        await gitService.setRepoGitIdentity(input.targetDir, account.name, account.email);
      }

      const repo = configStore.addOrUpdateRepository({
        name: path.basename(input.targetDir),
        path: input.targetDir,
        remoteUrl: input.url,
        instanceId: instance?.id,
        accountId: account?.id,
        projectPath: input.projectPath,
      });

      return ok({ repo, config: configStore.getConfig() });
    } catch (err) {
      return failForAccount(err, {
        accountId: input.accountId,
        instanceId: input.instanceId,
        isGitRemote: true,
      });
    }
  });

  ipcMain.handle('repos:remove', async (_e, repoId: string) => {
    try {
      return ok(configStore.removeRepository(repoId));
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('repos:select', async (_e, repoId: string) => {
    try {
      return ok(configStore.selectRepository(repoId));
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle(
    'repos:bindAccount',
    async (
      _e,
      input: {
        repoId: string;
        instanceId?: string | null;
        accountId?: string | null;
        syncGitIdentity?: boolean;
      }
    ) => {
      try {
        const config = configStore.bindRepositoryAccount(
          input.repoId,
          input.instanceId,
          input.accountId
        );
        if (input.syncGitIdentity && input.accountId) {
          const repo = configStore.getRepository(input.repoId);
          const account = configStore.getAccount(input.accountId);
          if (repo && account) {
            await gitService.setRepoGitIdentity(repo.path, account.name, account.email);
          }
        }
        return ok(config);
      } catch (err) {
        return fail(err);
      }
    }
  );

  // --- Git Working Tree & Commits ---
  ipcMain.handle('git:status', async (_e, repoId: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      const status = await gitService.getRepoStatus(repoPath);
      return ok(status);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:diff', async (_e, repoId: string, filePath: string, staged?: boolean) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      return ok(await gitService.getFileDiff(repoPath, filePath, staged));
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:stage', async (_e, repoId: string, paths: string[]) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.stageFiles(repoPath, paths);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:unstage', async (_e, repoId: string, paths: string[]) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.unstageFiles(repoPath, paths);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:stagePatch', async (_e, repoId: string, patch: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.stagePatch(repoPath, patch);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:unstagePatch', async (_e, repoId: string, patch: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.unstagePatch(repoPath, patch);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:discardFiles', async (_e, repoId: string, paths: string[]) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.discardFiles(repoPath, paths);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:discardPatch', async (_e, repoId: string, patch: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.discardPatch(repoPath, patch);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:addToGitignore', async (_e, repoId: string, pattern: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.addToGitignore(repoPath, pattern);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:commit', async (_e, input) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, input.repoId);
      const res = await gitService.commitChanges({
        repoPath,
        summary: input.summary,
        description: input.description,
        amend: input.amend,
        selectedPaths: input.selectedPaths,
      });
      return ok(res);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:undoLastCommit', async (_e, repoId: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.undoLastCommit(repoPath);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:setIdentity', async (_e, input: { repoId: string; name: string; email: string }) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, input.repoId);
      await gitService.setRepoGitIdentity(repoPath, input.name, input.email);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  // --- Branches, History, Stashes ---
  ipcMain.handle('git:branches', async (_e, repoId: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      return ok(await gitService.getBranches(repoPath));
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:checkoutBranch', async (_e, repoId: string, branchName: string, isRemote?: boolean) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.checkoutBranch(repoPath, branchName, isRemote);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:createBranch', async (_e, repoId: string, branchName: string, baseBranch?: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.createBranch(repoPath, branchName, baseBranch);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:deleteBranch', async (_e, repoId: string, branchName: string, force?: boolean) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.deleteBranch(repoPath, branchName, force);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:mergeBranch', async (_e, repoId: string, sourceBranch: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.mergeBranch(repoPath, sourceBranch);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:log', async (_e, repoId: string, limit?: number) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      return ok(await gitService.getCommitLog(repoPath, limit));
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:commitDetail', async (_e, repoId: string, sha: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      return ok(await gitService.getCommitDetail(repoPath, sha));
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:commitFileDiff', async (_e, repoId: string, sha: string, filePath: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      return ok(await gitService.getCommitFileDiff(repoPath, sha, filePath));
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:revertCommit', async (_e, repoId: string, sha: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.revertCommit(repoPath, sha);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:cherryPick', async (_e, repoId: string, sha: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.cherryPickCommit(repoPath, sha);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:stashes', async (_e, repoId: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      return ok(await gitService.getStashes(repoPath));
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:stashChanges', async (_e, repoId: string, message?: string) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.stashChanges(repoPath, message);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:applyStash', async (_e, repoId: string, index: number, pop?: boolean) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.applyStash(repoPath, index, pop);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('git:dropStash', async (_e, repoId: string, index: number) => {
    try {
      const { repoPath } = resolveRepoBinding(configStore, repoId);
      await gitService.dropStash(repoPath, index);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  // --- Remote Sync (uses bound GitLab domain & account credentials) ---
  ipcMain.handle('git:fetch', async (_e, repoId: string) => {
    try {
      const { repoPath, auth } = await resolveRepoAuth(configStore, secretStore, repoId);
      await gitService.fetchOrigin(repoPath, auth);
      configStore.setRepositoryLastFetched(repoId, new Date().toISOString());
      return ok(undefined);
    } catch (err) {
      return failForRepo(err, repoId, { isGitRemote: true });
    }
  });

  ipcMain.handle('git:pull', async (_e, repoId: string) => {
    try {
      const { repoPath, auth } = await resolveRepoAuth(configStore, secretStore, repoId);
      await gitService.pullOrigin(repoPath, auth);
      configStore.setRepositoryLastFetched(repoId, new Date().toISOString());
      return ok(undefined);
    } catch (err) {
      return failForRepo(err, repoId, { isGitRemote: true });
    }
  });

  ipcMain.handle('git:push', async (_e, repoId: string, forceWithLease?: boolean) => {
    try {
      const { repoPath, auth } = await resolveRepoAuth(configStore, secretStore, repoId);
      await gitService.pushOrigin(repoPath, auth, forceWithLease);
      return ok(undefined);
    } catch (err) {
      return failForRepo(err, repoId, { isGitRemote: true });
    }
  });

  ipcMain.handle('git:publishBranch', async (_e, repoId: string, branchName: string) => {
    try {
      const { repoPath, auth } = await resolveRepoAuth(configStore, secretStore, repoId);
      await gitService.publishBranch(repoPath, branchName, auth);
      return ok(undefined);
    } catch (err) {
      return failForRepo(err, repoId, { isGitRemote: true });
    }
  });

  // --- GitLab API ---
  const resolveAccountAuth = async (instanceId: string, accountId: string) => {
    const instance = configStore.getInstance(instanceId);
    if (!instance) throw new Error('GitLab instance not found');
    const cred = await oauthService.resolveValidCredential(configStore, secretStore, accountId);
    if (!cred) {
      throw new AuthExpiredError(
        'Stored login credentials are missing or could not be decrypted. Please sign in again.'
      );
    }
    return { instance, token: cred.accessToken, authType: cred.authType };
  };

  ipcMain.handle(
    'gitlab:projects',
    async (
      _e,
      input: {
        instanceId: string;
        accountId: string;
        search?: string;
        page?: number;
        perPage?: number;
        archived?: boolean;
      }
    ) => {
      try {
        const { instance, token, authType } = await resolveAccountAuth(
          input.instanceId,
          input.accountId
        );
        const projects = await gitlabApi.listGitLabProjects(
          instance,
          token,
          input.search,
          input.page,
          authType,
          { perPage: input.perPage, archived: input.archived }
        );
        return ok(projects);
      } catch (err) {
        return failForAccount(err, {
          accountId: input.accountId,
          instanceId: input.instanceId,
        });
      }
    }
  );

  ipcMain.handle('gitlab:mergeRequests', async (_e, repoId: string, state?: 'opened' | 'merged' | 'closed' | 'all') => {
    try {
      const { instance, account, token, authType, projectPath } = await resolveRepoAuth(
        configStore,
        secretStore,
        repoId
      );
      if (instance && account && projectPath && !token) {
        throw new AuthExpiredError(
          'Stored login credentials are missing or could not be decrypted. Please sign in again.'
        );
      }
      if (!instance || !token || !projectPath) {
        return ok([]);
      }
      const mrs = await gitlabApi.listGitLabMergeRequests(
        instance,
        token,
        projectPath,
        state ?? 'opened',
        authType
      );
      return ok(mrs);
    } catch (err) {
      return failForRepo(err, repoId, { silent: true });
    }
  });

  ipcMain.handle('gitlab:createMR', async (_e, input) => {
    try {
      const { instance, account, token, authType, projectPath } = await resolveRepoAuth(
        configStore,
        secretStore,
        input.repoId
      );
      if (instance && account && projectPath && !token) {
        throw new AuthExpiredError(
          'Stored login credentials are missing or could not be decrypted. Please sign in again.'
        );
      }
      if (!instance || !token || !projectPath) {
        throw new Error('This repository is not linked to a signed-in GitLab account and project.');
      }
      const mr = await gitlabApi.createGitLabMergeRequest(
        instance,
        token,
        projectPath,
        input,
        authType
      );
      return ok(mr);
    } catch (err) {
      return failForRepo(err, input.repoId);
    }
  });

  ipcMain.handle('gitlab:latestPipeline', async (_e, repoId: string, branch?: string) => {
    try {
      const { instance, account, token, authType, projectPath } = await resolveRepoAuth(
        configStore,
        secretStore,
        repoId
      );
      if (instance && account && projectPath && !token) {
        throw new AuthExpiredError(
          'Stored login credentials are missing or could not be decrypted. Please sign in again.'
        );
      }
      if (!instance || !token || !projectPath) {
        return ok({ pipeline: null, jobs: [] });
      }
      const data = await gitlabApi.getLatestGitLabPipeline(
        instance,
        token,
        projectPath,
        branch,
        authType
      );
      return ok(data);
    } catch (err) {
      return failForRepo(err, repoId, { silent: true });
    }
  });

  // --- Group, Subgroup & Project Management ---
  ipcMain.handle('gitlab:groups', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.listGitLabGroups(
          instance,
          token,
          { search: input.search, topLevelOnly: input.topLevelOnly },
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:subgroups', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.listGroupSubgroups(instance, token, input.groupId, input.search, authType)
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:groupProjects', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.listGroupProjects(
          instance,
          token,
          input.groupId,
          {
            search: input.search,
            includeSubgroups: input.includeSubgroups,
            archived: input.archived,
            perPage: input.perPage,
          },
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:createGroup', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(await gitlabApi.createGitLabGroup(instance, token, input, authType));
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:updateGroup', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.updateGitLabGroup(instance, token, input.groupId, input, authType)
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:deleteGroup', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      await gitlabApi.deleteGitLabGroup(instance, token, input.groupId, authType);
      return ok(undefined);
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:createProject', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(await gitlabApi.createGitLabProject(instance, token, input, authType));
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:updateProject', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.updateGitLabProject(instance, token, input.projectId, input, authType)
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:archiveProject', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.archiveGitLabProject(
          instance,
          token,
          input.projectId,
          input.archive,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:transferProject', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.transferGitLabProject(
          instance,
          token,
          input.projectId,
          input.namespace,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:deleteProject', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      await gitlabApi.deleteGitLabProject(instance, token, input.projectId, authType);
      return ok(undefined);
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:groupMembers', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(await gitlabApi.listGroupMembers(instance, token, input.groupId, authType));
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  // --- Pipeline, Job & CI/CD Management ---
  ipcMain.handle('gitlab:listPipelines', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.listGitLabPipelines(
          instance,
          token,
          input.projectIdOrPath,
          { ref: input.ref, status: input.status, perPage: input.perPage },
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, { accountId: input?.accountId, instanceId: input?.instanceId, silent: true });
    }
  });

  ipcMain.handle('gitlab:pipelineDetail', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.getGitLabPipelineDetail(
          instance,
          token,
          input.projectIdOrPath,
          input.pipelineId,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, { accountId: input?.accountId, instanceId: input?.instanceId, silent: true });
    }
  });

  ipcMain.handle('gitlab:triggerPipeline', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.triggerGitLabPipeline(
          instance,
          token,
          input.projectIdOrPath,
          { ref: input.ref, variables: input.variables },
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:retryPipeline', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.retryGitLabPipeline(
          instance,
          token,
          input.projectIdOrPath,
          input.pipelineId,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:cancelPipeline', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.cancelGitLabPipeline(
          instance,
          token,
          input.projectIdOrPath,
          input.pipelineId,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:deletePipeline', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      await gitlabApi.deleteGitLabPipeline(
        instance,
        token,
        input.projectIdOrPath,
        input.pipelineId,
        authType
      );
      return ok(undefined);
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:branches', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.listGitLabBranches(
          instance,
          token,
          input.projectIdOrPath,
          input.search,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:jobTrace', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.getGitLabJobTrace(
          instance,
          token,
          input.projectIdOrPath,
          input.jobId,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:jobTraceChunk', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.getGitLabJobTraceChunk(
          instance,
          token,
          input.projectIdOrPath,
          input.jobId,
          input.offset ?? 0,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, { accountId: input?.accountId, instanceId: input?.instanceId, silent: true });
    }
  });

  ipcMain.handle('gitlab:retryJob', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.retryGitLabJob(
          instance,
          token,
          input.projectIdOrPath,
          input.jobId,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:cancelJob', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.cancelGitLabJob(
          instance,
          token,
          input.projectIdOrPath,
          input.jobId,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:playJob', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.playGitLabJob(
          instance,
          token,
          input.projectIdOrPath,
          input.jobId,
          input.variables,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:eraseJob', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.eraseGitLabJob(
          instance,
          token,
          input.projectIdOrPath,
          input.jobId,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:ciVariables', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.listGitLabCiVariables(instance, token, input.projectIdOrPath, authType)
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:saveCiVariable', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.saveGitLabCiVariable(
          instance,
          token,
          input.projectIdOrPath,
          input.variable,
          input.isUpdate,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:deleteCiVariable', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      await gitlabApi.deleteGitLabCiVariable(
        instance,
        token,
        input.projectIdOrPath,
        input.key,
        input.environmentScope,
        authType
      );
      return ok(undefined);
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:groupCiVariables', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.listGitLabGroupCiVariables(
          instance,
          token,
          input.groupIdOrPath,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:saveGroupCiVariable', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.saveGitLabGroupCiVariable(
          instance,
          token,
          input.groupIdOrPath,
          input.variable,
          input.isUpdate,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:deleteGroupCiVariable', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      await gitlabApi.deleteGitLabGroupCiVariable(
        instance,
        token,
        input.groupIdOrPath,
        input.key,
        input.environmentScope,
        authType
      );
      return ok(undefined);
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:schedules', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.listGitLabPipelineSchedules(
          instance,
          token,
          input.projectIdOrPath,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:createSchedule', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.createGitLabPipelineSchedule(
          instance,
          token,
          input.projectIdOrPath,
          input,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:playSchedule', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      await gitlabApi.playGitLabPipelineSchedule(
        instance,
        token,
        input.projectIdOrPath,
        input.scheduleId,
        authType
      );
      return ok(undefined);
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:deleteSchedule', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      await gitlabApi.deleteGitLabPipelineSchedule(
        instance,
        token,
        input.projectIdOrPath,
        input.scheduleId,
        authType
      );
      return ok(undefined);
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  // --- Merge Request Review & Management ---
  ipcMain.handle('gitlab:listProjectMRs', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      const account = configStore.getAccount(input.accountId);
      return ok(
        await gitlabApi.listProjectOrGlobalMergeRequests(
          instance,
          token,
          {
            projectIdOrPath: input.projectIdOrPath,
            scope: input.scope,
            reviewerUsername: account?.username,
            state: input.state,
            search: input.search,
            perPage: input.perPage,
          },
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:mrDetail', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      const [mr, approvals] = await Promise.all([
        gitlabApi.getGitLabMergeRequest(
          instance,
          token,
          input.projectIdOrPath,
          input.mrIid,
          authType
        ),
        gitlabApi.getGitLabMrApprovals(
          instance,
          token,
          input.projectIdOrPath,
          input.mrIid,
          authType
        ),
      ]);
      return ok({ mr, approvals });
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:mrDiffs', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.getGitLabMrDiffs(
          instance,
          token,
          input.projectIdOrPath,
          input.mrIid,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:mrDiscussions', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.getGitLabMrDiscussions(
          instance,
          token,
          input.projectIdOrPath,
          input.mrIid,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:mrCommits', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.getGitLabMrCommits(
          instance,
          token,
          input.projectIdOrPath,
          input.mrIid,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:mrPipelines', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.getGitLabMrPipelines(
          instance,
          token,
          input.projectIdOrPath,
          input.mrIid,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:mrApprove', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.approveGitLabMergeRequest(
          instance,
          token,
          input.projectIdOrPath,
          input.mrIid,
          Boolean(input.approve),
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:mrMerge', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.mergeGitLabMergeRequest(
          instance,
          token,
          input.projectIdOrPath,
          input.mrIid,
          {
            squash: input.squash,
            shouldRemoveSourceBranch: input.shouldRemoveSourceBranch,
            mergeWhenPipelineSucceeds: input.mergeWhenPipelineSucceeds,
            mergeCommitMessage: input.mergeCommitMessage,
            squashCommitMessage: input.squashCommitMessage,
          },
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:mrUpdate', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.updateGitLabMergeRequest(
          instance,
          token,
          input.projectIdOrPath,
          input.mrIid,
          {
            title: input.title,
            description: input.description,
            stateEvent: input.stateEvent,
            labels: input.labels,
          },
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:mrCreateDiscussion', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.createGitLabMrDiscussion(
          instance,
          token,
          input.projectIdOrPath,
          input.mrIid,
          { body: input.body, position: input.position },
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:mrReplyDiscussion', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.replyGitLabMrDiscussion(
          instance,
          token,
          input.projectIdOrPath,
          input.mrIid,
          input.discussionId,
          input.body,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:mrResolveDiscussion', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.resolveGitLabMrDiscussion(
          instance,
          token,
          input.projectIdOrPath,
          input.mrIid,
          input.discussionId,
          Boolean(input.resolved),
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  // --- Container Registry & Package Registry ---
  ipcMain.handle('gitlab:containerRepos', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.listContainerRepositories(
          instance,
          token,
          { projectIdOrPath: input.projectIdOrPath, groupId: input.groupId },
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:containerTags', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.listContainerTags(
          instance,
          token,
          input.projectIdOrPath,
          input.repositoryId,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:containerTagDetail', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.getContainerTagDetail(
          instance,
          token,
          input.projectIdOrPath,
          input.repositoryId,
          input.tagName,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:deleteContainerTag', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      await gitlabApi.deleteContainerTag(
        instance,
        token,
        input.projectIdOrPath,
        input.repositoryId,
        input.tagName,
        authType
      );
      return ok(undefined);
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:deleteContainerRepo', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      await gitlabApi.deleteContainerRepository(
        instance,
        token,
        input.projectIdOrPath,
        input.repositoryId,
        authType
      );
      return ok(undefined);
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:packages', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.listPackages(
          instance,
          token,
          {
            projectIdOrPath: input.projectIdOrPath,
            groupId: input.groupId,
            packageType: input.packageType,
            packageName: input.packageName,
          },
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:packageFiles', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      return ok(
        await gitlabApi.listPackageFiles(
          instance,
          token,
          input.projectIdOrPath,
          input.packageId,
          authType
        )
      );
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:deletePackage', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      await gitlabApi.deletePackage(
        instance,
        token,
        input.projectIdOrPath,
        input.packageId,
        authType
      );
      return ok(undefined);
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  ipcMain.handle('gitlab:deletePackageFile', async (_e, input) => {
    try {
      const { instance, token, authType } = await resolveAccountAuth(
        input.instanceId,
        input.accountId
      );
      await gitlabApi.deletePackageFile(
        instance,
        token,
        input.projectIdOrPath,
        input.packageId,
        input.packageFileId,
        authType
      );
      return ok(undefined);
    } catch (err) {
      return failForAccount(err, input);
    }
  });

  // --- External Container Registries (Docker/OCI v2 & Harbor v2) ---
  const resolveExtRegistry = (registryId: string) => {
    const registry = configStore.getExternalRegistry(registryId);
    if (!registry) throw new Error('External registry not found');
    const password = secretStore.getToken(`extreg:${registry.id}`) ?? undefined;
    const creds =
      registry.username || password ? { username: registry.username, password } : undefined;
    return { registry, creds };
  };

  ipcMain.handle('registries:add', async (_e, input) => {
    try {
      const hasSecret = Boolean(input.password && String(input.password).length > 0);
      const registry = configStore.addExternalRegistry({
        name: input.name,
        baseUrl: input.baseUrl,
        kind: input.kind,
        username: input.username,
        hasSecret,
        allowInsecureTls: input.allowInsecureTls,
        color: input.color,
      });
      if (hasSecret) {
        secretStore.setToken(`extreg:${registry.id}`, String(input.password));
      }
      return ok({ registry, config: configStore.getConfig() });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('registries:update', async (_e, id: string, patch) => {
    try {
      const existing = configStore.getExternalRegistry(id);
      if (!existing) throw new Error('External registry not found');
      let hasSecret = existing.hasSecret;
      if (patch.clearPassword) {
        secretStore.deleteToken(`extreg:${id}`);
        hasSecret = false;
      } else if (patch.password && String(patch.password).length > 0) {
        secretStore.setToken(`extreg:${id}`, String(patch.password));
        hasSecret = true;
      }
      const registry = configStore.updateExternalRegistry(id, {
        name: patch.name,
        baseUrl: patch.baseUrl,
        kind: patch.kind,
        username: patch.username,
        hasSecret,
        allowInsecureTls: patch.allowInsecureTls,
        color: patch.color,
      });
      return ok({ registry, config: configStore.getConfig() });
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('registries:remove', async (_e, id: string) => {
    try {
      secretStore.deleteToken(`extreg:${id}`);
      return ok(configStore.removeExternalRegistry(id));
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('registries:test', async (_e, input) => {
    try {
      let baseUrl = String(input.baseUrl || '').trim();
      if (!baseUrl) throw new Error('Registry URL is required');
      if (!/^https?:\/\//i.test(baseUrl)) baseUrl = `https://${baseUrl}`;
      return ok(
        await externalRegistryApi.testExternalRegistryConnection({
          baseUrl,
          kind: input.kind,
          username: input.username,
          password: input.password,
          allowInsecureTls: input.allowInsecureTls,
        })
      );
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('registries:listRepos', async (_e, input: { registryId: string }) => {
    try {
      const { registry, creds } = resolveExtRegistry(input.registryId);
      return ok(await externalRegistryApi.listExternalRegistryRepositories(registry, creds));
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle(
    'registries:listTags',
    async (
      _e,
      input: {
        registryId: string;
        repoFullPath: string;
        detectedKind?: 'harbor' | 'docker-v2';
      }
    ) => {
      try {
        const { registry, creds } = resolveExtRegistry(input.registryId);
        return ok(
          await externalRegistryApi.listExternalRegistryTags(
            registry,
            input.repoFullPath,
            input.detectedKind,
            creds
          )
        );
      } catch (err) {
        return fail(err);
      }
    }
  );

  ipcMain.handle(
    'registries:tagDetail',
    async (_e, input: { registryId: string; repoFullPath: string; tagName: string }) => {
      try {
        const { registry, creds } = resolveExtRegistry(input.registryId);
        return ok(
          await externalRegistryApi.getExternalRegistryTagDetail(
            registry,
            input.repoFullPath,
            input.tagName,
            creds
          )
        );
      } catch (err) {
        return fail(err);
      }
    }
  );

  ipcMain.handle(
    'registries:deleteTag',
    async (
      _e,
      input: {
        registryId: string;
        repoFullPath: string;
        tagName: string;
        digest?: string;
        detectedKind?: 'harbor' | 'docker-v2';
      }
    ) => {
      try {
        const { registry, creds } = resolveExtRegistry(input.registryId);
        await externalRegistryApi.deleteExternalRegistryTag(
          registry,
          input.repoFullPath,
          input.tagName,
          input.digest,
          input.detectedKind,
          creds
        );
        return ok(undefined);
      } catch (err) {
        return fail(err);
      }
    }
  );

  // --- Shell / OS Utilities ---
  ipcMain.handle('os:pickDirectory', async (_e, defaultPath?: string) => {
    const win = getMainWindow();
    const res = await dialog.showOpenDialog(win ?? (undefined as never), {
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: defaultPath && fs.existsSync(defaultPath) ? defaultPath : undefined,
    });
    return res.canceled ? null : (res.filePaths[0] ?? null);
  });

  ipcMain.handle('os:openExternal', async (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('os:openInFinder', async (_e, targetPath: string) => {
    if (fs.existsSync(targetPath)) {
      const stat = fs.statSync(targetPath);
      if (stat.isDirectory()) {
        await shell.openPath(targetPath);
      } else {
        shell.showItemInFolder(targetPath);
      }
    }
  });

  ipcMain.handle('os:openInEditor', async (_e, targetPath: string) => {
    try {
      await launchExternalEditor(targetPath, configStore.getConfig().settings);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('os:openInTerminal', async (_e, targetPath: string) => {
    try {
      await launchExternalTerminal(targetPath, configStore.getConfig().settings);
      return ok(undefined);
    } catch (err) {
      return fail(err);
    }
  });
}
