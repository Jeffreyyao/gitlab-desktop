import React, { useEffect } from 'react';
import {
  AlertTriangle,
  Download,
  FolderOpen,
  FolderPlus,
  Globe,
  LogIn,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useAppStore } from './store/useAppStore';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { TitleBar } from './components/TitleBar';
import { ActivityRail } from './components/ActivityRail';
import { Sidebar } from './components/Sidebar';
import { DiffViewer } from './components/DiffViewer';
import { HistoryDetail } from './components/HistoryDetail';
import { GroupsProjectsView } from './components/GroupsProjectsView';
import { PipelinesView } from './components/PipelinesView';
import { MergeRequestsView } from './components/MergeRequestsView';
import { RegistryView } from './components/RegistryView';
import { AccountManagerModal } from './components/modals/AccountManagerModal';
import { CloneRepoModal } from './components/modals/CloneRepoModal';
import { CreateRepoModal } from './components/modals/CreateRepoModal';
import { CreateBranchModal } from './components/modals/CreateBranchModal';
import { CreateMRModal } from './components/modals/CreateMRModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { RepoAccountModal } from './components/modals/RepoAccountModal';
import { SessionExpiredModal } from './components/modals/SessionExpiredModal';

const WelcomeView: React.FC = () => {
  const { config, setConfig, setActiveModal, pushToast, refreshRepo } = useAppStore();

  const handleAddLocal = async () => {
    const res = await window.gitlabDesktop.addLocalRepository();
    if (!res.ok) {
      if (res.error !== 'Canceled') pushToast('error', res.error || 'Could not add repository');
      return;
    }
    if (res.data) {
      setConfig(res.data.config);
      pushToast('success', `Added "${res.data.repo.name}"`);
      await refreshRepo();
    }
  };

  return (
    <main
      className="flex flex-1 flex-col items-center justify-center overflow-y-auto p-8"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      <div className="w-full max-w-[640px] space-y-6">
        <div className="text-center">
          <img
            src="/icon.png"
            alt="GitLab Desktop"
            className="mx-auto mb-3 h-16 w-16 select-none drop-shadow-md"
            draggable={false}
          />
          <h1 className="text-[24px] font-bold tracking-tight">Welcome to GitLab Desktop</h1>
          <p className="mt-1.5 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
            Manage repositories across{' '}
            <strong className="text-[var(--text-primary)]">multiple GitLab domains</strong> and{' '}
            <strong className="text-[var(--text-primary)]">multiple user accounts</strong> with a
            clean, fast GitHub Desktop-style workflow.
          </p>
        </div>

        {/* Highlights strip */}
        <div className="grid gap-2.5 sm:grid-cols-3">
          <div
            className="rounded-lg border p-3"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
          >
            <Globe className="mb-1.5 h-4 w-4 text-[#fc6d26]" />
            <div className="text-[12px] font-semibold">Multi-Domain</div>
            <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              Switch between gitlab.com and self-hosted enterprise deployments
            </div>
          </div>
          <div
            className="rounded-lg border p-3"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
          >
            <Users className="mb-1.5 h-4 w-4 text-[#6e49cb]" />
            <div className="text-[12px] font-semibold">Multi-Account</div>
            <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              Sign in with Work &amp; Personal accounts even on the same host
            </div>
          </div>
          <div
            className="rounded-lg border p-3"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-default)' }}
          >
            <ShieldCheck className="mb-1.5 h-4 w-4 text-emerald-500" />
            <div className="text-[12px] font-semibold">Isolated Auth</div>
            <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              OS Keychain encrypted tokens injected per-repo without collisions
            </div>
          </div>
        </div>

        {/* Primary Get Started Actions */}
        <div className="grid gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setActiveModal('accounts')}
            className="flex items-center gap-3 rounded-lg border p-4 text-left transition-colors hover:border-[#fc6d26] hover:bg-[var(--bg-subtle)]"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#fc6d26]/15 text-[#fc6d26]">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[13px] font-semibold">
                {config && config.accounts.length > 0
                  ? `Manage Accounts (${config.accounts.length} signed in)`
                  : 'Connect GitLab Domain & Sign In'}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Add gitlab.com or self-hosted GitLab URLs &amp; user accounts
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('clone')}
            className="flex items-center gap-3 rounded-lg border p-4 text-left transition-colors hover:border-[#fc6d26] hover:bg-[var(--bg-subtle)]"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-500/15 text-sky-500">
              <Download className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[13px] font-semibold">Clone a Repository</div>
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Browse your GitLab projects or paste a clone URL
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => void handleAddLocal()}
            className="flex items-center gap-3 rounded-lg border p-4 text-left transition-colors hover:border-[#fc6d26] hover:bg-[var(--bg-subtle)]"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500">
              <FolderOpen className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[13px] font-semibold">Add Local Repository</div>
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Open an existing Git folder from your machine
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('createRepo')}
            className="flex items-center gap-3 rounded-lg border p-4 text-left transition-colors hover:border-[#fc6d26] hover:bg-[var(--bg-subtle)]"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
              <FolderPlus className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[13px] font-semibold">Create New Repository</div>
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Start fresh and optionally publish to GitLab
              </div>
            </div>
          </button>
        </div>
      </div>
    </main>
  );
};

export const App: React.FC = () => {
  const {
    config,
    loadingConfig,
    activeWorkspace,
    sidebarTab,
    activeModal,
    expiredAccounts,
    sessionExpiredPrompt,
    authRevision,
    toasts,
    dismissToast,
    reportSessionExpired,
    openSessionExpiredPrompt,
    init,
    refreshRepo,
  } = useAppStore();

  useKeyboardShortcuts();

  useEffect(() => {
    void init();
  }, [init]);

  // Subscribe to main-process session expiration events
  useEffect(() => {
    const unsubscribe = window.gitlabDesktop?.onSessionExpired?.((event) => {
      if (event && event.accountId) {
        reportSessionExpired(event);
      }
    });
    return () => {
      unsubscribe?.();
    };
  }, [reportSessionExpired]);

  // Apply light/dark/system theme class to <html>
  useEffect(() => {
    const theme = config?.settings.theme ?? 'system';
    const root = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      root.classList.toggle('dark', dark);
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [config?.settings.theme]);

  // Refresh working tree when window regains focus (just like GitHub Desktop!)
  useEffect(() => {
    const onFocus = () => {
      void refreshRepo({ silent: true });
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshRepo]);

  const activeRepo = config?.repositories.find((r) => r.id === config.activeRepositoryId) ?? null;

  // Determine if the active account or active repo's bound account currently has an expired session
  const bannerExpiredEvent = (() => {
    if (sessionExpiredPrompt) return null;
    if (config?.activeAccountId && expiredAccounts[config.activeAccountId]) {
      return expiredAccounts[config.activeAccountId];
    }
    if (activeRepo?.accountId && expiredAccounts[activeRepo.accountId]) {
      return expiredAccounts[activeRepo.accountId];
    }
    const anyExpired = Object.values(expiredAccounts)[0];
    return anyExpired ?? null;
  })();

  const bannerAccount = bannerExpiredEvent
    ? config?.accounts.find((a) => a.id === bannerExpiredEvent.accountId) ?? null
    : null;
  const bannerInstance = bannerExpiredEvent
    ? config?.instances.find(
        (i) => i.id === (bannerAccount?.instanceId ?? bannerExpiredEvent.instanceId)
      ) ?? null
    : null;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden">
      <TitleBar />

      {/* Persistent Session Expired Banner when prompt was dismissed */}
      {bannerExpiredEvent && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-amber-500/35 bg-amber-500/12 px-4 py-2 text-[12px] text-amber-900 dark:text-amber-200">
          <div className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" />
            <span className="truncate">
              <strong>Session expired</strong>
              {bannerAccount || bannerExpiredEvent.username
                ? ` for @${bannerAccount?.username ?? bannerExpiredEvent.username}`
                : ''}
              {bannerInstance || bannerExpiredEvent.host
                ? ` on ${bannerInstance?.host ?? bannerExpiredEvent.host}`
                : ''}
              . Sign in again to restore GitLab access.
            </span>
          </div>
          <button
            type="button"
            onClick={() => openSessionExpiredPrompt(bannerExpiredEvent.accountId)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#fc6d26] px-3 py-1 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#e24329]"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>Sign In Again</span>
          </button>
        </div>
      )}

      {loadingConfig ? (
        <div
          className="flex flex-1 items-center justify-center text-[13px]"
          style={{ color: 'var(--text-muted)' }}
        >
          Loading GitLab Desktop...
        </div>
      ) : (
        <div className="flex flex-1 overflow-hidden">
          <ActivityRail />
          {activeWorkspace === 'groups' ? (
            <GroupsProjectsView key={`groups-${authRevision}`} />
          ) : activeWorkspace === 'pipelines' ? (
            <PipelinesView key={`pipelines-${authRevision}`} />
          ) : activeWorkspace === 'mergeRequests' ? (
            <MergeRequestsView key={`mrs-${authRevision}`} />
          ) : activeWorkspace === 'registry' ? (
            <RegistryView key={`registry-${authRevision}`} />
          ) : !activeRepo ? (
            <WelcomeView />
          ) : (
            <div className="flex flex-1 overflow-hidden">
              <Sidebar />
              {sidebarTab === 'changes' ? <DiffViewer /> : <HistoryDetail />}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {activeModal === 'accounts' && <AccountManagerModal />}
      {activeModal === 'clone' && <CloneRepoModal />}
      {activeModal === 'createRepo' && <CreateRepoModal />}
      {activeModal === 'createBranch' && <CreateBranchModal />}
      {activeModal === 'createMR' && <CreateMRModal />}
      {activeModal === 'settings' && <SettingsModal />}
      {activeModal === 'repoAccount' && <RepoAccountModal />}
      {sessionExpiredPrompt && <SessionExpiredModal />}

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex max-w-[380px] flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-center justify-between gap-2.5 rounded-lg border py-2 pl-3.5 pr-2.5 text-[12px] shadow-xl ${
                t.kind === 'error'
                  ? 'border-rose-500/40 bg-rose-950/95 text-rose-100'
                  : t.kind === 'success'
                    ? 'border-emerald-500/40 bg-emerald-950/95 text-emerald-100'
                    : 'border-zinc-600/50 bg-zinc-900/95 text-zinc-100'
              }`}
            >
              <span className="leading-snug">{t.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded opacity-70 transition-opacity hover:bg-white/10 hover:opacity-100"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default App;
