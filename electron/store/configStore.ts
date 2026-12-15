import { app } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import type {
  AppConfig,
  AppSettings,
  ExternalRegistry,
  GitLabAccount,
  GitLabInstance,
  LocalRepository,
  WindowBounds,
} from '../types';

export const DEFAULT_INSTANCE_COLORS = [
  '#FC6D26', // GitLab Orange
  '#6E49CB', // GitLab Indigo
  '#1F75CB', // Blue
  '#108548', // Emerald
  '#D93870', // Rose
  '#E09B13', // Amber
  '#0E7C7B', // Teal
];

export function normalizeGitLabUrl(rawUrl: string): { baseUrl: string; host: string } {
  let trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('GitLab URL is required');
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  const parsed = new URL(trimmed);
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  const baseUrl = `${parsed.protocol}//${parsed.host}${cleanPath}`;
  return {
    baseUrl,
    host: parsed.host.toLowerCase(),
  };
}

export function parseGitRemoteUrl(
  remoteUrl: string
): { host: string; projectPath: string } | null {
  const cleaned = remoteUrl.trim();
  if (!cleaned) return null;

  // SSH scp-like format: git@gitlab.com:group/subgroup/repo.git
  const scpMatch = cleaned.match(/^(?:[^@]+@)?([^:/]+):(.+?)(?:\.git)?\/?$/);
  if (scpMatch && !cleaned.includes('://')) {
    return {
      host: scpMatch[1].toLowerCase(),
      projectPath: scpMatch[2].replace(/^\/+/, ''),
    };
  }

  // Standard URL: https://gitlab.company.com:8443/group/repo.git or ssh://git@host:2222/group/repo.git
  try {
    const parsed = new URL(cleaned);
    const projectPath = parsed.pathname.replace(/^\/+/, '').replace(/\.git$/, '').replace(/\/+$/, '');
    if (!projectPath) return null;
    return {
      host: parsed.host.toLowerCase(),
      projectPath,
    };
  } catch {
    return null;
  }
}

function getDefaultCloneDir(): string {
  const home = os.homedir();
  return path.join(home, 'GitLab');
}

function createDefaultConfig(): AppConfig {
  const now = new Date().toISOString();
  const defaultInstance: GitLabInstance = {
    id: 'gitlab-com',
    name: 'GitLab.com',
    baseUrl: 'https://gitlab.com',
    host: 'gitlab.com',
    color: '#FC6D26',
    allowInsecureTls: false,
    createdAt: now,
  };

  return {
    instances: [defaultInstance],
    accounts: [],
    repositories: [],
    externalRegistries: [],
    activeInstanceId: defaultInstance.id,
    activeAccountId: null,
    activeRepositoryId: null,
    settings: {
      theme: 'system',
      externalEditor: 'vscode',
      customEditorCommand: '',
      externalTerminal: process.platform === 'win32' ? 'wt' : process.platform === 'linux' ? 'gnome-terminal' : 'terminal',
      defaultCloneDir: getDefaultCloneDir(),
      defaultBranchName: 'main',
      diffMode: 'unified',
      autoSyncGitAuthor: true,
      confirmDiscardChanges: true,
      preferredCloneProtocol: 'https',
      defaultVisibility: 'private',
      includeSubgroupProjects: true,
      showArchivedProjects: false,
      projectsPerPage: 50,
      pipelineAutoRefresh: true,
      pipelinePollIntervalSec: 10,
      pipelinesPerPage: 30,
      renderAnsiColors: true,
      autoScrollJobLogs: true,
      confirmDestructiveCiActions: true,
    },
  };
}

export class ConfigStore {
  private configPath: string;
  private state: AppConfig;

  constructor(baseDir?: string) {
    const dir = baseDir ?? app.getPath('userData');
    this.configPath = path.join(dir, 'gitlab-desktop-config.json');
    this.state = this.load();
  }

  private load(): AppConfig {
    const defaults = createDefaultConfig();
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<AppConfig>;
        return {
          ...defaults,
          ...parsed,
          instances:
            parsed.instances && parsed.instances.length > 0
              ? parsed.instances
              : defaults.instances,
          accounts: parsed.accounts ?? [],
          repositories: parsed.repositories ?? [],
          externalRegistries: parsed.externalRegistries ?? [],
          settings: {
            ...defaults.settings,
            ...(parsed.settings ?? {}),
          },
        };
      }
    } catch {
      // Fallback to default config if corrupt
    }
    this.saveState(defaults);
    return defaults;
  }

  private saveState(next: AppConfig): void {
    const dir = path.dirname(this.configPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.configPath, JSON.stringify(next, null, 2), 'utf8');
  }

  private persist(): void {
    this.saveState(this.state);
  }

  getConfig(): AppConfig {
    return structuredClone(this.state);
  }

  updateSettings(patch: Partial<AppSettings>): AppConfig {
    this.state.settings = { ...this.state.settings, ...patch };
    this.persist();
    return this.getConfig();
  }

  getWindowBounds(): WindowBounds | undefined {
    return this.state.windowBounds ? { ...this.state.windowBounds } : undefined;
  }

  setWindowBounds(bounds: WindowBounds): void {
    this.state.windowBounds = { ...bounds };
    this.persist();
  }

  // --- Instances ---
  getInstance(id: string): GitLabInstance | undefined {
    return this.state.instances.find((i) => i.id === id);
  }

  findInstanceByHost(host: string): GitLabInstance | undefined {
    const lower = host.toLowerCase();
    return this.state.instances.find(
      (i) => i.host === lower || i.host.split(':')[0] === lower.split(':')[0]
    );
  }

  addInstance(input: {
    name: string;
    baseUrl: string;
    color?: string;
    allowInsecureTls?: boolean;
    version?: string;
  }): GitLabInstance {
    const { baseUrl, host } = normalizeGitLabUrl(input.baseUrl);
    const existing = this.state.instances.find(
      (i) => i.baseUrl.toLowerCase() === baseUrl.toLowerCase()
    );
    if (existing) {
      throw new Error(`An instance for ${baseUrl} already exists (${existing.name}).`);
    }
    const color =
      input.color ||
      DEFAULT_INSTANCE_COLORS[this.state.instances.length % DEFAULT_INSTANCE_COLORS.length];

    const instance: GitLabInstance = {
      id: `inst-${crypto.randomUUID().slice(0, 8)}`,
      name: input.name.trim() || host,
      baseUrl,
      host,
      color,
      allowInsecureTls: Boolean(input.allowInsecureTls),
      version: input.version,
      createdAt: new Date().toISOString(),
    };

    this.state.instances.push(instance);
    if (!this.state.activeInstanceId) {
      this.state.activeInstanceId = instance.id;
    }
    this.persist();
    return instance;
  }

  updateInstance(
    id: string,
    patch: Partial<
      Pick<
        GitLabInstance,
        'name' | 'baseUrl' | 'color' | 'allowInsecureTls' | 'version' | 'oauthClientId'
      >
    >
  ): GitLabInstance {
    const idx = this.state.instances.findIndex((i) => i.id === id);
    if (idx === -1) throw new Error('GitLab instance not found');

    const current = this.state.instances[idx];
    let nextBaseUrl = current.baseUrl;
    let nextHost = current.host;
    if (patch.baseUrl !== undefined) {
      const normalized = normalizeGitLabUrl(patch.baseUrl);
      nextBaseUrl = normalized.baseUrl;
      nextHost = normalized.host;
    }

    const updated: GitLabInstance = {
      ...current,
      ...patch,
      name: patch.name !== undefined ? patch.name.trim() || nextHost : current.name,
      baseUrl: nextBaseUrl,
      host: nextHost,
    };

    this.state.instances[idx] = updated;
    this.persist();
    return updated;
  }

  removeInstance(id: string): { removedAccountIds: string[]; config: AppConfig } {
    const removedAccounts = this.state.accounts.filter((a) => a.instanceId === id);
    const removedAccountIds = removedAccounts.map((a) => a.id);

    this.state.instances = this.state.instances.filter((i) => i.id !== id);
    this.state.accounts = this.state.accounts.filter((a) => a.instanceId !== id);

    // Clear bindings on repos pointing to removed instance
    this.state.repositories = this.state.repositories.map((repo) =>
      repo.instanceId === id ? { ...repo, instanceId: undefined, accountId: undefined } : repo
    );

    if (this.state.activeInstanceId === id) {
      const nextInst = this.state.instances[0] ?? null;
      this.state.activeInstanceId = nextInst?.id ?? null;
      const nextAcc = nextInst
        ? this.state.accounts.find((a) => a.instanceId === nextInst.id) ?? null
        : null;
      this.state.activeAccountId = nextAcc?.id ?? null;
    } else if (
      this.state.activeAccountId &&
      removedAccountIds.includes(this.state.activeAccountId)
    ) {
      const nextAcc =
        this.state.accounts.find((a) => a.instanceId === this.state.activeInstanceId) ?? null;
      this.state.activeAccountId = nextAcc?.id ?? null;
    }

    this.persist();
    return { removedAccountIds, config: this.getConfig() };
  }

  // --- Accounts ---
  getAccount(id: string): GitLabAccount | undefined {
    return this.state.accounts.find((a) => a.id === id);
  }

  upsertAccount(account: GitLabAccount): GitLabAccount {
    const existingIdx = this.state.accounts.findIndex(
      (a) => a.instanceId === account.instanceId && a.userId === account.userId
    );
    let saved: GitLabAccount;
    if (existingIdx >= 0) {
      saved = {
        ...this.state.accounts[existingIdx],
        ...account,
        id: this.state.accounts[existingIdx].id,
      };
      this.state.accounts[existingIdx] = saved;
    } else {
      saved = account;
      this.state.accounts.push(saved);
    }

    this.state.activeInstanceId = saved.instanceId;
    this.state.activeAccountId = saved.id;

    // Auto-bind unbound repos on the same host if they don't have an account yet
    const instance = this.getInstance(saved.instanceId);
    if (instance) {
      this.state.repositories = this.state.repositories.map((repo) => {
        if (!repo.accountId && repo.instanceId === instance.id) {
          return { ...repo, accountId: saved.id };
        }
        return repo;
      });
    }

    this.persist();
    return saved;
  }

  updateAccountMeta(
    accountId: string,
    patch: Partial<GitLabAccount>
  ): GitLabAccount {
    const idx = this.state.accounts.findIndex((a) => a.id === accountId);
    if (idx === -1) throw new Error('Account not found');
    const updated = { ...this.state.accounts[idx], ...patch };
    this.state.accounts[idx] = updated;
    this.persist();
    return updated;
  }

  removeAccount(accountId: string): AppConfig {
    this.state.accounts = this.state.accounts.filter((a) => a.id !== accountId);
    this.state.repositories = this.state.repositories.map((repo) =>
      repo.accountId === accountId ? { ...repo, accountId: undefined } : repo
    );

    if (this.state.activeAccountId === accountId) {
      const sameInstAcc = this.state.accounts.find(
        (a) => a.instanceId === this.state.activeInstanceId
      );
      const anyAcc = this.state.accounts[0];
      const next = sameInstAcc ?? anyAcc ?? null;
      this.state.activeAccountId = next?.id ?? null;
      if (next) {
        this.state.activeInstanceId = next.instanceId;
      }
    }

    this.persist();
    return this.getConfig();
  }

  switchActiveAccount(instanceId: string, accountId: string | null): AppConfig {
    const instance = this.getInstance(instanceId);
    if (!instance) throw new Error('GitLab instance not found');
    if (accountId) {
      const account = this.getAccount(accountId);
      if (!account || account.instanceId !== instanceId) {
        throw new Error('Account does not belong to the selected GitLab instance');
      }
    }
    this.state.activeInstanceId = instanceId;
    this.state.activeAccountId = accountId;
    this.persist();
    return this.getConfig();
  }

  // --- Repositories ---
  getRepository(id: string): LocalRepository | undefined {
    return this.state.repositories.find((r) => r.id === id);
  }

  addOrUpdateRepository(input: {
    name: string;
    path: string;
    remoteUrl?: string;
    instanceId?: string;
    accountId?: string;
    projectPath?: string;
  }): LocalRepository {
    const resolvedPath = path.resolve(input.path);
    const existingIdx = this.state.repositories.findIndex(
      (r) => path.resolve(r.path) === resolvedPath
    );

    let instanceId = input.instanceId;
    let accountId = input.accountId;
    let projectPath = input.projectPath;

    if (input.remoteUrl) {
      const parsed = parseGitRemoteUrl(input.remoteUrl);
      if (parsed) {
        if (!projectPath) projectPath = parsed.projectPath;
        if (!instanceId) {
          const matchedInst = this.findInstanceByHost(parsed.host);
          if (matchedInst) {
            instanceId = matchedInst.id;
            // If active account belongs to this instance, bind it; else first account on instance
            if (!accountId) {
              const activeAcc = this.state.accounts.find(
                (a) => a.id === this.state.activeAccountId && a.instanceId === matchedInst.id
              );
              const firstAcc = this.state.accounts.find((a) => a.instanceId === matchedInst.id);
              accountId = activeAcc?.id ?? firstAcc?.id;
            }
          }
        }
      }
    }

    const now = new Date().toISOString();
    let repo: LocalRepository;

    if (existingIdx >= 0) {
      const prev = this.state.repositories[existingIdx];
      repo = {
        ...prev,
        name: input.name || prev.name,
        remoteUrl: input.remoteUrl ?? prev.remoteUrl,
        instanceId: instanceId ?? prev.instanceId,
        accountId: accountId ?? prev.accountId,
        projectPath: projectPath ?? prev.projectPath,
        lastOpenedAt: now,
      };
      this.state.repositories[existingIdx] = repo;
    } else {
      repo = {
        id: `repo-${crypto.randomUUID().slice(0, 8)}`,
        name: input.name || path.basename(resolvedPath),
        path: resolvedPath,
        remoteUrl: input.remoteUrl,
        instanceId,
        accountId,
        projectPath,
        lastOpenedAt: now,
      };
      this.state.repositories.unshift(repo);
    }

    this.state.activeRepositoryId = repo.id;
    this.persist();
    return repo;
  }

  selectRepository(repoId: string): AppConfig {
    const repo = this.getRepository(repoId);
    if (!repo) throw new Error('Repository not found');
    repo.lastOpenedAt = new Date().toISOString();
    this.state.activeRepositoryId = repo.id;
    this.persist();
    return this.getConfig();
  }

  removeRepository(repoId: string): AppConfig {
    this.state.repositories = this.state.repositories.filter((r) => r.id !== repoId);
    if (this.state.activeRepositoryId === repoId) {
      this.state.activeRepositoryId = this.state.repositories[0]?.id ?? null;
    }
    this.persist();
    return this.getConfig();
  }

  bindRepositoryAccount(
    repoId: string,
    instanceId: string | null | undefined,
    accountId: string | null | undefined
  ): AppConfig {
    const idx = this.state.repositories.findIndex((r) => r.id === repoId);
    if (idx === -1) throw new Error('Repository not found');
    this.state.repositories[idx] = {
      ...this.state.repositories[idx],
      instanceId: instanceId ?? undefined,
      accountId: accountId ?? undefined,
    };
    this.persist();
    return this.getConfig();
  }

  setRepositoryLastFetched(repoId: string, isoTimestamp: string): AppConfig {
    const idx = this.state.repositories.findIndex((r) => r.id === repoId);
    if (idx !== -1) {
      this.state.repositories[idx] = {
        ...this.state.repositories[idx],
        lastFetchedAt: isoTimestamp,
      };
      this.persist();
    }
    return this.getConfig();
  }

  // --- External Container Registries ---
  getExternalRegistry(id: string): ExternalRegistry | undefined {
    return this.state.externalRegistries.find((r) => r.id === id);
  }

  addExternalRegistry(input: {
    name: string;
    baseUrl: string;
    kind?: 'auto' | 'docker-v2' | 'harbor';
    username?: string;
    hasSecret?: boolean;
    allowInsecureTls?: boolean;
    color?: string;
  }): ExternalRegistry {
    const { baseUrl, host } = normalizeGitLabUrl(input.baseUrl);
    const existing = this.state.externalRegistries.find(
      (r) => r.baseUrl.toLowerCase() === baseUrl.toLowerCase()
    );
    if (existing) {
      throw new Error(`An external registry for ${baseUrl} already exists (${existing.name}).`);
    }
    const color =
      input.color ||
      DEFAULT_INSTANCE_COLORS[
        (this.state.externalRegistries.length + 2) % DEFAULT_INSTANCE_COLORS.length
      ];
    const registry: ExternalRegistry = {
      id: `extreg-${crypto.randomUUID().slice(0, 8)}`,
      name: input.name.trim() || host,
      baseUrl,
      host,
      kind: input.kind ?? 'auto',
      username: input.username?.trim() || undefined,
      hasSecret: Boolean(input.hasSecret),
      allowInsecureTls: Boolean(input.allowInsecureTls),
      color,
      createdAt: new Date().toISOString(),
    };
    this.state.externalRegistries.push(registry);
    this.persist();
    return registry;
  }

  updateExternalRegistry(
    id: string,
    patch: Partial<
      Pick<
        ExternalRegistry,
        'name' | 'baseUrl' | 'kind' | 'username' | 'hasSecret' | 'allowInsecureTls' | 'color'
      >
    >
  ): ExternalRegistry {
    const idx = this.state.externalRegistries.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error('External registry not found');
    const current = this.state.externalRegistries[idx];
    let baseUrl = current.baseUrl;
    let host = current.host;
    if (patch.baseUrl) {
      const normalized = normalizeGitLabUrl(patch.baseUrl);
      baseUrl = normalized.baseUrl;
      host = normalized.host;
    }
    const updated: ExternalRegistry = {
      ...current,
      name: patch.name !== undefined ? patch.name.trim() || host : current.name,
      baseUrl,
      host,
      kind: patch.kind ?? current.kind,
      username:
        patch.username !== undefined ? patch.username.trim() || undefined : current.username,
      hasSecret: patch.hasSecret !== undefined ? patch.hasSecret : current.hasSecret,
      allowInsecureTls:
        patch.allowInsecureTls !== undefined ? patch.allowInsecureTls : current.allowInsecureTls,
      color: patch.color ?? current.color,
    };
    this.state.externalRegistries[idx] = updated;
    this.persist();
    return updated;
  }

  removeExternalRegistry(id: string): AppConfig {
    this.state.externalRegistries = this.state.externalRegistries.filter((r) => r.id !== id);
    this.persist();
    return this.getConfig();
  }
}
