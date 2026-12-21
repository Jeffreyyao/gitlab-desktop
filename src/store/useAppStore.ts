import { create } from 'zustand';
import type {
  AppConfig,
  AppSettings,
  CommitDetail,
  FileDiffResult,
  GitBranch,
  GitCommit,
  GitLabMergeRequest,
  GitLabPipeline,
  GitLabPipelineJob,
  RepoStatus,
  SessionExpiredEvent,
  StashEntry,
} from '../types';

const SESSION_EXPIRED_TOAST_PATTERNS: RegExp[] = [
  /^Your GitLab (?:login session|OAuth session|access token|Personal Access Token) /i,
  /^Stored login credentials are missing/i,
  /^Stored credential could not be decrypted/i,
  /^Account credentials (?:not found|missing)/i,
  /^OAuth (?:session expired|Client ID is missing)/i,
];

function isNormalizedSessionExpiredMessage(message: string): boolean {
  return SESSION_EXPIRED_TOAST_PATTERNS.some((re) => re.test(message.trim()));
}

export type ActiveWorkspace = 'git' | 'groups' | 'pipelines' | 'mergeRequests' | 'registry';

export interface SelectedCiTarget {
  instanceId: string;
  accountId: string;
  projectIdOrPath: string | number;
  projectName: string;
  defaultBranch?: string;
}

export interface SelectedMrTarget {
  instanceId: string;
  accountId: string;
  projectIdOrPath: string | number;
  projectName?: string;
  mrIid?: number;
}

export interface SelectedRegistryTarget {
  instanceId: string;
  accountId: string;
  projectIdOrPath: string | number;
  projectName?: string;
}

export type ActiveModal =
  | null
  | 'accounts'
  | 'clone'
  | 'createRepo'
  | 'createBranch'
  | 'createMR'
  | 'settings'
  | 'repoAccount';

export interface ToastItem {
  id: string;
  kind: 'info' | 'success' | 'error';
  message: string;
}

interface AppState {
  config: AppConfig | null;
  loadingConfig: boolean;

  // Active repo git state
  status: RepoStatus | null;
  loadingStatus: boolean;
  branches: GitBranch[];
  commits: GitCommit[];
  stashes: StashEntry[];
  mergeRequests: GitLabMergeRequest[];
  latestPipeline: GitLabPipeline | null;
  pipelineJobs: GitLabPipelineJob[];

  // Sidebar & diff selection
  sidebarTab: 'changes' | 'history';
  selectedFilePath: string | null;
  checkedFiles: Record<string, boolean>;
  currentDiff: FileDiffResult | null;
  loadingDiff: boolean;

  // History selection
  selectedCommitSha: string | null;
  commitDetail: CommitDetail | null;
  selectedCommitFile: string | null;
  commitFileDiff: FileDiffResult | null;
  loadingCommitDetail: boolean;

  // Sync / network state
  syncingAction: null | 'fetch' | 'pull' | 'push' | 'publish';
  lastFetchedAt: string | null;
  justCommitted: { sha: string; summary: string } | null;

  // UI chrome
  activeWorkspace: ActiveWorkspace;
  selectedCiTarget: SelectedCiTarget | null;
  selectedMrTarget: SelectedMrTarget | null;
  selectedRegistryTarget: SelectedRegistryTarget | null;
  activeModal: ActiveModal;
  accountManagerFocusInstanceId: string | null;
  openDropdown: null | 'repo' | 'branch' | 'account';
  toasts: ToastItem[];

  // Session expiration & re-login state
  expiredAccounts: Record<string, SessionExpiredEvent>;
  dismissedExpiredAccounts: Record<string, boolean>;
  sessionExpiredPrompt: SessionExpiredEvent | null;
  lastSessionExpiredAt: number;
  authRevision: number;

  // Actions
  init: () => Promise<void>;
  setConfig: (config: AppConfig) => void;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  refreshRepo: (options?: { silent?: boolean }) => Promise<void>;
  refreshGitLabData: () => Promise<void>;
  selectRepository: (repoId: string) => Promise<void>;
  switchActiveAccount: (instanceId: string, accountId: string | null) => Promise<void>;

  setSidebarTab: (tab: 'changes' | 'history') => void;
  selectFile: (filePath: string | null) => Promise<void>;
  toggleFileChecked: (filePath: string) => void;
  toggleAllFilesChecked: (checked: boolean) => void;
  selectCommit: (sha: string | null) => Promise<void>;
  selectCommitFile: (filePath: string) => Promise<void>;

  commit: (summary: string, description: string, amend: boolean) => Promise<boolean>;
  undoLastCommit: () => Promise<void>;
  fetchOrigin: () => Promise<void>;
  pullOrigin: () => Promise<void>;
  pushOrigin: (forceWithLease?: boolean) => Promise<void>;
  publishBranch: () => Promise<void>;

  setActiveWorkspace: (ws: ActiveWorkspace) => void;
  openProjectPipelines: (target: SelectedCiTarget) => void;
  openProjectMergeRequests: (target: SelectedMrTarget) => void;
  openProjectRegistry: (target: SelectedRegistryTarget) => void;
  setActiveModal: (modal: ActiveModal) => void;
  openAccountManagerForInstance: (instanceId: string | null) => void;
  setOpenDropdown: (dropdown: null | 'repo' | 'branch' | 'account') => void;
  pushToast: (kind: ToastItem['kind'], message: string) => void;
  dismissToast: (id: string) => void;

  reportSessionExpired: (event: SessionExpiredEvent) => void;
  openSessionExpiredPrompt: (accountId: string) => void;
  dismissSessionExpiredPrompt: () => void;
  clearAccountExpired: (accountId: string) => void;
}

const api = () => window.gitlabDesktop;

export const useAppStore = create<AppState>((set, get) => ({
  config: null,
  loadingConfig: true,

  status: null,
  loadingStatus: false,
  branches: [],
  commits: [],
  stashes: [],
  mergeRequests: [],
  latestPipeline: null,
  pipelineJobs: [],

  sidebarTab: 'changes',
  selectedFilePath: null,
  checkedFiles: {},
  currentDiff: null,
  loadingDiff: false,

  selectedCommitSha: null,
  commitDetail: null,
  selectedCommitFile: null,
  commitFileDiff: null,
  loadingCommitDetail: false,

  syncingAction: null,
  lastFetchedAt: null,
  justCommitted: null,

  activeWorkspace: 'git',
  selectedCiTarget: null,
  selectedMrTarget: null,
  selectedRegistryTarget: null,
  activeModal: null,
  accountManagerFocusInstanceId: null,
  openDropdown: null,
  toasts: [],

  expiredAccounts: {},
  dismissedExpiredAccounts: {},
  sessionExpiredPrompt: null,
  lastSessionExpiredAt: 0,
  authRevision: 0,

  pushToast: (kind, message) => {
    const state = get();
    if (
      kind === 'error' &&
      isNormalizedSessionExpiredMessage(message) &&
      (state.sessionExpiredPrompt !== null ||
        Object.keys(state.expiredAccounts).length > 0 ||
        Date.now() - state.lastSessionExpiredAt < 2000)
    ) {
      return;
    }
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  setConfig: (config) => {
    const validIds = new Set(config.accounts.map((a) => a.id));
    set((s) => {
      const nextExpired: Record<string, SessionExpiredEvent> = {};
      for (const [id, ev] of Object.entries(s.expiredAccounts)) {
        if (validIds.has(id)) nextExpired[id] = ev;
      }
      const nextDismissed: Record<string, boolean> = {};
      for (const [id, val] of Object.entries(s.dismissedExpiredAccounts)) {
        if (validIds.has(id)) nextDismissed[id] = val;
      }
      const nextPrompt =
        s.sessionExpiredPrompt && validIds.has(s.sessionExpiredPrompt.accountId)
          ? s.sessionExpiredPrompt
          : null;
      return {
        config,
        expiredAccounts: nextExpired,
        dismissedExpiredAccounts: nextDismissed,
        sessionExpiredPrompt: nextPrompt,
      };
    });
  },

  reportSessionExpired: (event) => {
    set((s) => {
      const nextExpired = {
        ...s.expiredAccounts,
        [event.accountId]: event,
      };
      const alreadyDismissed = Boolean(s.dismissedExpiredAccounts[event.accountId]);
      const shouldSuppressModal = Boolean(event.silent && alreadyDismissed);
      const nextPrompt = shouldSuppressModal
        ? s.sessionExpiredPrompt
        : s.sessionExpiredPrompt?.accountId === event.accountId
          ? { ...s.sessionExpiredPrompt, ...event }
          : event;

      return {
        expiredAccounts: nextExpired,
        sessionExpiredPrompt: nextPrompt,
        openDropdown: shouldSuppressModal ? s.openDropdown : null,
        lastSessionExpiredAt: Date.now(),
      };
    });
  },

  openSessionExpiredPrompt: (accountId) => {
    const { expiredAccounts, config } = get();
    const existing = expiredAccounts[accountId];
    if (existing) {
      set((s) => {
        const nextDismissed = { ...s.dismissedExpiredAccounts };
        delete nextDismissed[accountId];
        return {
          dismissedExpiredAccounts: nextDismissed,
          sessionExpiredPrompt: { ...existing, silent: false },
          openDropdown: null,
        };
      });
      return;
    }
    const account = config?.accounts.find((a) => a.id === accountId);
    if (!account) return;
    const instance = config?.instances.find((i) => i.id === account.instanceId);
    const synthetic: SessionExpiredEvent = {
      accountId: account.id,
      instanceId: account.instanceId,
      username: account.username,
      accountName: account.name,
      instanceName: instance?.name,
      host: instance?.host,
      authType: account.authType,
      reason: 'Your GitLab login session has expired. Please sign in again.',
      detectedAt: new Date().toISOString(),
      silent: false,
    };
    set((s) => {
      const nextDismissed = { ...s.dismissedExpiredAccounts };
      delete nextDismissed[accountId];
      return {
        expiredAccounts: { ...s.expiredAccounts, [accountId]: synthetic },
        dismissedExpiredAccounts: nextDismissed,
        sessionExpiredPrompt: synthetic,
        openDropdown: null,
      };
    });
  },

  dismissSessionExpiredPrompt: () => {
    set((s) => {
      const current = s.sessionExpiredPrompt;
      if (!current) return s;
      return {
        sessionExpiredPrompt: null,
        dismissedExpiredAccounts: {
          ...s.dismissedExpiredAccounts,
          [current.accountId]: true,
        },
      };
    });
  },

  clearAccountExpired: (accountId) => {
    set((s) => {
      const nextExpired = { ...s.expiredAccounts };
      delete nextExpired[accountId];
      const nextDismissed = { ...s.dismissedExpiredAccounts };
      delete nextDismissed[accountId];
      const nextPrompt =
        s.sessionExpiredPrompt?.accountId === accountId ? null : s.sessionExpiredPrompt;
      return {
        expiredAccounts: nextExpired,
        dismissedExpiredAccounts: nextDismissed,
        sessionExpiredPrompt: nextPrompt,
        authRevision: s.authRevision + 1,
      };
    });
  },

  init: async () => {
    set({ loadingConfig: true });
    try {
      const config = await api().getConfig();
      set({ config, loadingConfig: false });
      if (config.activeRepositoryId) {
        await get().refreshRepo();
      }
      // Proactively check the active account session on launch (silent on offline/network errors)
      if (config.activeAccountId) {
        const activeId = config.activeAccountId;
        void api()
          .revalidateAccount(activeId, { silent: true })
          .then((res) => {
            if (res.ok && res.data) {
              get().setConfig(res.data.config);
            } else if (!res.ok && res.authExpired) {
              get().reportSessionExpired(res.authExpired);
            }
          });
      }
      // Background-heal any non-cached account avatars from earlier logins
      if (config.accounts.some((a) => !a.avatarUrl || !a.avatarUrl.startsWith('data:image/'))) {
        void api()
          .refreshAvatars()
          .then((res) => {
            if (res.ok && res.data?.changed) {
              set({ config: res.data.config });
            }
          });
      }
    } catch (err) {
      set({ loadingConfig: false });
      get().pushToast('error', `Failed to load config: ${String(err)}`);
    }
  },

  updateSettings: async (patch) => {
    const updated = await api().updateSettings(patch);
    set({ config: updated });
  },

  selectRepository: async (repoId) => {
    const res = await api().selectRepository(repoId);
    if (!res.ok || !res.data) {
      get().pushToast('error', res.error || 'Failed to switch repository');
      return;
    }
    set({
      config: res.data,
      openDropdown: null,
      selectedFilePath: null,
      checkedFiles: {},
      currentDiff: null,
      selectedCommitSha: null,
      commitDetail: null,
      selectedCommitFile: null,
      commitFileDiff: null,
      justCommitted: null,
      lastFetchedAt: null,
      mergeRequests: [],
      latestPipeline: null,
      pipelineJobs: [],
    });
    await get().refreshRepo();
  },

  switchActiveAccount: async (instanceId, accountId) => {
    const res = await api().switchActiveAccount({ instanceId, accountId });
    if (!res.ok || !res.data) {
      get().pushToast('error', res.error || 'Failed to switch account');
      return;
    }
    const inst = res.data.instances.find((i) => i.id === instanceId);
    const acc = accountId ? res.data.accounts.find((a) => a.id === accountId) : null;
    set({ config: res.data, openDropdown: null });
    get().pushToast(
      'success',
      acc
        ? `Switched to @${acc.username} on ${inst?.name ?? inst?.host}`
        : `Switched domain to ${inst?.name ?? inst?.host}`
    );
    if (acc) {
      if (get().expiredAccounts[acc.id]) {
        get().openSessionExpiredPrompt(acc.id);
      } else {
        void api()
          .revalidateAccount(acc.id, { silent: true })
          .then((checkRes) => {
            if (checkRes.ok && checkRes.data) {
              get().setConfig(checkRes.data.config);
            } else if (!checkRes.ok && checkRes.authExpired) {
              get().reportSessionExpired(checkRes.authExpired);
            }
          });
      }
    }
    await get().refreshGitLabData();
  },

  refreshRepo: async (options) => {
    const repoId = get().config?.activeRepositoryId;
    if (!repoId) {
      set({ status: null, branches: [], commits: [], stashes: [], currentDiff: null });
      return;
    }

    if (!options?.silent) set({ loadingStatus: true });

    const [statusRes, branchesRes, logRes, stashRes] = await Promise.all([
      api().getRepoStatus(repoId),
      api().getBranches(repoId),
      api().getCommitLog(repoId, 120),
      api().getStashes(repoId),
    ]);

    if (!statusRes.ok || !statusRes.data) {
      set({ loadingStatus: false });
      if (!options?.silent) {
        get().pushToast('error', statusRes.error || 'Failed to inspect repository');
      }
      return;
    }

    const status = statusRes.data;
    const prevChecked = get().checkedFiles;
    const nextChecked: Record<string, boolean> = {};
    for (const f of status.files) {
      // Preserve explicit user checkbox choice; default new files to checked (GitHub Desktop style)
      nextChecked[f.path] = f.path in prevChecked ? prevChecked[f.path] : true;
    }

    const prevSelected = get().selectedFilePath;
    const stillExists = prevSelected && status.files.some((f) => f.path === prevSelected);
    const nextSelected = stillExists ? prevSelected : (status.files[0]?.path ?? null);

    const commits = logRes.ok && logRes.data ? logRes.data : [];
    const prevCommitSha = get().selectedCommitSha;
    const commitStillExists = prevCommitSha && commits.some((c) => c.sha === prevCommitSha);
    const nextCommitSha = commitStillExists ? prevCommitSha : (commits[0]?.sha ?? null);

    set({
      status,
      loadingStatus: false,
      branches: branchesRes.ok && branchesRes.data ? branchesRes.data : [],
      commits,
      stashes: stashRes.ok && stashRes.data ? stashRes.data : [],
      checkedFiles: nextChecked,
      selectedFilePath: nextSelected,
      selectedCommitSha: nextCommitSha,
    });

    if (nextSelected) {
      await get().selectFile(nextSelected);
    } else {
      set({ currentDiff: null });
    }

    if (get().sidebarTab === 'history' && nextCommitSha) {
      await get().selectCommit(nextCommitSha);
    }

    // Fetch GitLab MRs & latest CI pipeline asynchronously
    void get().refreshGitLabData();
  },

  refreshGitLabData: async () => {
    const { config, status } = get();
    const repoId = config?.activeRepositoryId;
    if (!repoId) return;

    const [mrRes, pipeRes] = await Promise.all([
      api().listMergeRequests(repoId, 'opened'),
      api().getLatestPipeline(repoId, status?.detached ? undefined : status?.branch),
    ]);

    set({
      mergeRequests: mrRes.ok && mrRes.data ? mrRes.data : [],
      latestPipeline: pipeRes.ok && pipeRes.data ? pipeRes.data.pipeline : null,
      pipelineJobs: pipeRes.ok && pipeRes.data ? pipeRes.data.jobs : [],
    });
  },

  setSidebarTab: (tab) => {
    set({ sidebarTab: tab });
    if (tab === 'history') {
      const sha = get().selectedCommitSha ?? get().commits[0]?.sha ?? null;
      if (sha && get().commitDetail?.commit.sha !== sha) {
        void get().selectCommit(sha);
      }
    }
  },

  selectFile: async (filePath) => {
    set({ selectedFilePath: filePath });
    const repoId = get().config?.activeRepositoryId;
    if (!repoId || !filePath) {
      set({ currentDiff: null, loadingDiff: false });
      return;
    }
    set({ loadingDiff: true });
    const res = await api().getFileDiff(repoId, filePath, false);
    if (get().selectedFilePath !== filePath) return;
    set({
      currentDiff: res.ok && res.data ? res.data : null,
      loadingDiff: false,
    });
  },

  toggleFileChecked: (filePath) => {
    set((s) => ({
      checkedFiles: {
        ...s.checkedFiles,
        [filePath]: !s.checkedFiles[filePath],
      },
    }));
  },

  toggleAllFilesChecked: (checked) => {
    const files = get().status?.files ?? [];
    const next: Record<string, boolean> = {};
    for (const f of files) {
      next[f.path] = checked;
    }
    set({ checkedFiles: next });
  },

  selectCommit: async (sha) => {
    set({ selectedCommitSha: sha });
    const repoId = get().config?.activeRepositoryId;
    if (!repoId || !sha) {
      set({ commitDetail: null, selectedCommitFile: null, commitFileDiff: null });
      return;
    }
    set({ loadingCommitDetail: true });
    const res = await api().getCommitDetail(repoId, sha);
    if (get().selectedCommitSha !== sha) return;

    if (!res.ok || !res.data) {
      set({ loadingCommitDetail: false, commitDetail: null });
      return;
    }

    const firstFile = res.data.files[0]?.path ?? null;
    set({
      commitDetail: res.data,
      selectedCommitFile: firstFile,
      loadingCommitDetail: false,
    });

    if (firstFile) {
      await get().selectCommitFile(firstFile);
    } else {
      set({ commitFileDiff: null });
    }
  },

  selectCommitFile: async (filePath) => {
    set({ selectedCommitFile: filePath });
    const repoId = get().config?.activeRepositoryId;
    const sha = get().selectedCommitSha;
    if (!repoId || !sha) return;
    const res = await api().getCommitFileDiff(repoId, sha, filePath);
    if (get().selectedCommitFile !== filePath) return;
    set({ commitFileDiff: res.ok && res.data ? res.data : null });
  },

  commit: async (summary, description, amend) => {
    const { config, status, checkedFiles } = get();
    const repoId = config?.activeRepositoryId;
    if (!repoId || !status) return false;

    const selectedPaths = status.files
      .filter((f) => checkedFiles[f.path])
      .map((f) => f.path);

    if (!amend && selectedPaths.length === 0) {
      get().pushToast('error', 'Select at least one changed file to commit.');
      return false;
    }

    const res = await api().commit({
      repoId,
      summary,
      description,
      amend,
      selectedPaths: selectedPaths.length > 0 ? selectedPaths : undefined,
    });

    if (!res.ok || !res.data) {
      get().pushToast('error', res.error || 'Commit failed');
      return false;
    }

    set({ justCommitted: { sha: res.data.sha, summary: summary.trim() } });
    get().pushToast('success', `Committed "${summary.trim()}"`);
    await get().refreshRepo();
    return true;
  },

  undoLastCommit: async () => {
    const repoId = get().config?.activeRepositoryId;
    if (!repoId) return;
    const res = await api().undoLastCommit(repoId);
    if (!res.ok) {
      get().pushToast('error', res.error || 'Failed to undo commit');
      return;
    }
    set({ justCommitted: null });
    get().pushToast('info', 'Undid last commit. Changes restored to working tree.');
    await get().refreshRepo();
  },

  fetchOrigin: async () => {
    const repoId = get().config?.activeRepositoryId;
    if (!repoId) return;
    set({ syncingAction: 'fetch' });
    const res = await api().fetchOrigin(repoId);
    set({ syncingAction: null });
    if (!res.ok) {
      if (res.errorCode === 'AUTH_EXPIRED' && res.authExpired) {
        get().reportSessionExpired(res.authExpired);
        return;
      }
      get().pushToast('error', res.error || 'Fetch failed');
      return;
    }
    const fetchedAt = new Date().toISOString();
    set((s) => ({
      lastFetchedAt: fetchedAt,
      config: s.config
        ? {
            ...s.config,
            repositories: s.config.repositories.map((r) =>
              r.id === repoId ? { ...r, lastFetchedAt: fetchedAt } : r
            ),
          }
        : s.config,
    }));
    get().pushToast('success', 'Fetched latest from origin');
    await get().refreshRepo({ silent: true });
  },

  pullOrigin: async () => {
    const repoId = get().config?.activeRepositoryId;
    if (!repoId) return;
    set({ syncingAction: 'pull' });
    const res = await api().pullOrigin(repoId);
    set({ syncingAction: null });
    if (!res.ok) {
      if (res.errorCode === 'AUTH_EXPIRED' && res.authExpired) {
        get().reportSessionExpired(res.authExpired);
        return;
      }
      get().pushToast('error', res.error || 'Pull failed');
      return;
    }
    const fetchedAt = new Date().toISOString();
    set((s) => ({
      lastFetchedAt: fetchedAt,
      config: s.config
        ? {
            ...s.config,
            repositories: s.config.repositories.map((r) =>
              r.id === repoId ? { ...r, lastFetchedAt: fetchedAt } : r
            ),
          }
        : s.config,
    }));
    get().pushToast('success', 'Pulled latest commits from origin');
    await get().refreshRepo({ silent: true });
  },

  pushOrigin: async (forceWithLease = false) => {
    const repoId = get().config?.activeRepositoryId;
    if (!repoId) return;
    set({ syncingAction: 'push' });
    const res = await api().pushOrigin(repoId, forceWithLease);
    set({ syncingAction: null });
    if (!res.ok) {
      if (res.errorCode === 'AUTH_EXPIRED' && res.authExpired) {
        get().reportSessionExpired(res.authExpired);
        return;
      }
      get().pushToast('error', res.error || 'Push failed');
      return;
    }
    set({ justCommitted: null });
    get().pushToast('success', 'Pushed commits to GitLab');
    await get().refreshRepo({ silent: true });
  },

  publishBranch: async () => {
    const { config, status } = get();
    const repoId = config?.activeRepositoryId;
    if (!repoId || !status) return;
    set({ syncingAction: 'publish' });
    const res = await api().publishBranch(repoId, status.branch);
    set({ syncingAction: null });
    if (!res.ok) {
      if (res.errorCode === 'AUTH_EXPIRED' && res.authExpired) {
        get().reportSessionExpired(res.authExpired);
        return;
      }
      get().pushToast('error', res.error || 'Publish branch failed');
      return;
    }
    set({ justCommitted: null });
    get().pushToast('success', `Published branch "${status.branch}" to origin`);
    await get().refreshRepo({ silent: true });
  },

  setActiveWorkspace: (ws) => set({ activeWorkspace: ws, openDropdown: null }),
  openProjectPipelines: (target) =>
    set({ selectedCiTarget: target, activeWorkspace: 'pipelines', openDropdown: null }),
  openProjectMergeRequests: (target) =>
    set({ selectedMrTarget: target, activeWorkspace: 'mergeRequests', openDropdown: null }),
  openProjectRegistry: (target) =>
    set({ selectedRegistryTarget: target, activeWorkspace: 'registry', openDropdown: null }),
  setActiveModal: (modal) =>
    set({
      activeModal: modal,
      accountManagerFocusInstanceId: modal === 'accounts' ? get().accountManagerFocusInstanceId : null,
      openDropdown: null,
    }),
  openAccountManagerForInstance: (instanceId) =>
    set((s) => ({
      accountManagerFocusInstanceId: instanceId,
      sessionExpiredPrompt: null,
      dismissedExpiredAccounts: s.sessionExpiredPrompt
        ? { ...s.dismissedExpiredAccounts, [s.sessionExpiredPrompt.accountId]: true }
        : s.dismissedExpiredAccounts,
      activeModal: 'accounts',
      openDropdown: null,
    })),
  setOpenDropdown: (dropdown) =>
    set((s) => ({ openDropdown: s.openDropdown === dropdown ? null : dropdown })),
}));
