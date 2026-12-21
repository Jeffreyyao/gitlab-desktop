import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  CloudUpload,
  FolderGit2,
  GitBranch,
  Globe,
  RefreshCw,
  UserCheck,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { formatRelativeTime } from '../utils/format';
import { RepoDropdown } from './RepoDropdown';
import { BranchDropdown } from './BranchDropdown';
import { AccountSwitcher } from './AccountSwitcher';
import { PipelineBar } from './PipelineBar';
import { UserAvatar } from './UserAvatar';

export const TitleBar: React.FC = () => {
  const {
    config,
    status,
    mergeRequests,
    syncingAction,
    lastFetchedAt,
    openDropdown,
    expiredAccounts,
    setOpenDropdown,
    setActiveModal,
    fetchOrigin,
    pullOrigin,
    pushOrigin,
    publishBranch,
  } = useAppStore();

  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (openDropdown && barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openDropdown) {
        setOpenDropdown(null);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [openDropdown, setOpenDropdown]);

  const isMac = window.gitlabDesktop?.platform === 'darwin';
  const activeRepo = config?.repositories.find((r) => r.id === config.activeRepositoryId) ?? null;
  const repoInstance = activeRepo?.instanceId
    ? config?.instances.find((i) => i.id === activeRepo.instanceId)
    : null;
  const repoAccount = activeRepo?.accountId
    ? config?.accounts.find((a) => a.id === activeRepo.accountId)
    : null;

  const activeInstance = config?.instances.find((i) => i.id === config.activeInstanceId) ?? null;
  const activeAccount = config?.accounts.find((a) => a.id === config.activeAccountId) ?? null;
  const isActiveAccountExpired = Boolean(activeAccount && expiredAccounts[activeAccount.id]);

  const handlePrimarySync = () => {
    if (!status || !activeRepo) return;
    if (!status.hasRemote) {
      setActiveModal('repoAccount');
      return;
    }
    if (!status.upstream && !status.detached) {
      void publishBranch();
    } else if (status.behind > 0 && status.ahead === 0) {
      void pullOrigin();
    } else if (status.ahead > 0) {
      void pushOrigin();
    } else {
      void fetchOrigin();
    }
  };

  const effectiveLastFetchedAt = [
    activeRepo?.lastFetchedAt,
    status?.lastFetchedAt,
    lastFetchedAt,
  ]
    .filter((ts): ts is string => Boolean(ts))
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] ?? null;

  let syncTitle = 'Fetch origin';
  let syncSubtitle = effectiveLastFetchedAt
    ? `Last fetched ${formatRelativeTime(effectiveLastFetchedAt)}`
    : 'Never fetched';
  let SyncIcon = RefreshCw;

  if (syncingAction) {
    syncTitle =
      syncingAction === 'fetch'
        ? 'Fetching origin...'
        : syncingAction === 'pull'
          ? 'Pulling origin...'
          : syncingAction === 'push'
            ? 'Pushing origin...'
            : 'Publishing branch...';
    syncSubtitle = repoInstance?.host || 'origin';
  } else if (status) {
    if (!status.hasRemote) {
      syncTitle = 'No remote configured';
      syncSubtitle = 'Local repository';
      SyncIcon = CloudUpload;
    } else if (!status.upstream && !status.detached) {
      syncTitle = 'Publish branch';
      syncSubtitle = `Push ${status.branch} to origin`;
      SyncIcon = CloudUpload;
    } else if (status.behind > 0 && status.ahead === 0) {
      syncTitle = 'Pull origin';
      syncSubtitle = `${status.behind} commit${status.behind === 1 ? '' : 's'} behind`;
      SyncIcon = ArrowDown;
    } else if (status.ahead > 0) {
      syncTitle = 'Push origin';
      syncSubtitle =
        status.behind > 0
          ? `${status.ahead} ahead, ${status.behind} behind`
          : `${status.ahead} commit${status.ahead === 1 ? '' : 's'} to push`;
      SyncIcon = ArrowUp;
    }
  }

  return (
    <header
      ref={barRef}
      className={`app-drag relative z-30 flex h-[54px] shrink-0 items-center border-b ${
        isMac ? 'pl-[76px]' : 'pl-2'
      } pr-3`}
      style={{
        backgroundColor: 'var(--toolbar-bg)',
        borderColor: 'var(--toolbar-border)',
        color: 'var(--toolbar-text)',
      }}
    >
      {/* Left group: GitHub Desktop signature 3-segment toolbar */}
      <div className="app-no-drag flex h-full items-stretch">
        {/* 1. Current Repository Picker */}
        <div className="relative flex items-stretch">
          <button
            type="button"
            onClick={() => setOpenDropdown('repo')}
            className="flex min-w-[165px] max-w-[230px] items-center justify-between gap-2 border-r px-3 text-left transition-colors"
            style={{
              borderColor: 'var(--toolbar-border)',
              backgroundColor: openDropdown === 'repo' ? 'var(--toolbar-hover)' : 'transparent',
            }}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <FolderGit2 className="h-4 w-4 shrink-0 text-[#fc6d26]" />
              <div className="min-w-0">
                <div className="text-[11px] leading-tight" style={{ color: 'var(--toolbar-muted)' }}>
                  Current repository
                </div>
                <div className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold leading-tight">
                  <span className="truncate">{activeRepo ? activeRepo.name : 'Select repository'}</span>
                  {repoInstance && (
                    <span
                      className="inline-block h-2 w-2 shrink-0 translate-y-[1px] rounded-full"
                      style={{ backgroundColor: repoInstance.color }}
                      title={repoInstance.host}
                    />
                  )}
                </div>
              </div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
          </button>
          {openDropdown === 'repo' && <RepoDropdown />}
        </div>

        {/* 2. Current Branch / Merge Requests Picker */}
        <div className="relative flex items-stretch">
          <button
            type="button"
            disabled={!activeRepo}
            onClick={() => setOpenDropdown('branch')}
            className="flex min-w-[155px] max-w-[220px] items-center justify-between gap-2 border-r px-3 text-left transition-colors disabled:opacity-45"
            style={{
              borderColor: 'var(--toolbar-border)',
              backgroundColor: openDropdown === 'branch' ? 'var(--toolbar-hover)' : 'transparent',
            }}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <GitBranch className="h-4 w-4 shrink-0 opacity-80" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] leading-tight" style={{ color: 'var(--toolbar-muted)' }}>
                  <span>Current branch</span>
                  {mergeRequests.length > 0 && (
                    <span className="rounded bg-[#fc6d26]/20 px-1 py-[1px] text-[10px] font-semibold text-[#ff9d6c]">
                      {mergeRequests.length} MR{mergeRequests.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                <div className="truncate text-[13px] font-semibold leading-tight">
                  {status ? status.branch : '—'}
                </div>
              </div>
            </div>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
          </button>
          {openDropdown === 'branch' && <BranchDropdown />}
        </div>

        {/* 3. Fetch / Pull / Push Origin Button */}
        <div className="flex items-stretch">
          <button
            type="button"
            disabled={!activeRepo || Boolean(syncingAction)}
            onClick={handlePrimarySync}
            className="flex min-w-[140px] items-center gap-2.5 border-r px-3 text-left transition-colors hover:bg-white/5 disabled:opacity-45"
            style={{ borderColor: 'var(--toolbar-border)' }}
            title="Fetch, pull, or push using the repository's bound GitLab account"
          >
            <SyncIcon
              className={`h-4 w-4 shrink-0 ${
                syncingAction
                  ? 'animate-spin text-[#fc6d26]'
                  : status && (status.ahead > 0 || status.behind > 0 || !status.upstream)
                    ? 'text-[#fc6d26]'
                    : 'opacity-80'
              }`}
            />
            <div className="min-w-0 flex-1">
              <div
                className="flex items-center gap-1.5 text-[11px] leading-tight"
                style={{ color: 'var(--toolbar-muted)' }}
              >
                <span className="truncate">{syncSubtitle}</span>
                {status && (status.ahead > 0 || status.behind > 0) && (
                  <span className="flex shrink-0 items-center gap-1 text-[10px] font-semibold text-[#ff9d6c]">
                    {status.behind > 0 && <span>↓{status.behind}</span>}
                    {status.ahead > 0 && <span>↑{status.ahead}</span>}
                  </span>
                )}
              </div>
              <div className="truncate text-[13px] font-semibold leading-tight">
                {syncTitle}
              </div>
            </div>
          </button>

          {/* Secondary quick Fetch button when Push/Pull is primary */}
          {status && status.hasRemote && status.upstream && (status.ahead > 0 || status.behind > 0) && (
            <button
              type="button"
              disabled={Boolean(syncingAction)}
              onClick={() => void fetchOrigin()}
              className="flex items-center justify-center border-r px-2.5 transition-colors hover:bg-white/5 disabled:opacity-45"
              style={{ borderColor: 'var(--toolbar-border)' }}
              title="Fetch origin"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingAction === 'fetch' ? 'animate-spin' : 'opacity-75'}`} />
            </button>
          )}
        </div>
      </div>

      {/* Spacer (draggable window area) */}
      <div className="flex-1" />

      {/* Right group: CI Pipeline Pill, Repo Auth Binding, Account & Domain Switcher */}
      <div className="app-no-drag flex items-center gap-2">
        {activeRepo && <PipelineBar />}

        {/* Per-repo bound account indicator (clickable to rebind) */}
        {activeRepo && (
          <button
            type="button"
            onClick={() => setActiveModal('repoAccount')}
            className="hidden h-[42px] items-center gap-1.5 rounded-md border px-2.5 text-[11px] transition-colors hover:bg-white/10 lg:inline-flex"
            style={{
              borderColor: 'var(--toolbar-border)',
              color: 'var(--toolbar-muted)',
            }}
            title="Configure which GitLab domain & account this repository authenticates with"
          >
            <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span className="max-w-[140px] truncate">
              {repoAccount
                ? `Repo: @${repoAccount.username}`
                : repoInstance
                  ? `Repo: ${repoInstance.host}`
                  : 'Bind account'}
            </span>
          </button>
        )}

        {/* Multi-Domain & Multi-Account Switcher Pill */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenDropdown('account')}
            className="inline-flex h-[42px] items-center gap-2.5 rounded-md border px-3 text-left transition-colors"
            style={{
              borderColor:
                openDropdown === 'account'
                  ? '#fc6d26'
                  : isActiveAccountExpired
                    ? 'rgba(245, 158, 11, 0.7)'
                    : 'var(--toolbar-border)',
              backgroundColor:
                openDropdown === 'account'
                  ? 'var(--toolbar-hover)'
                  : isActiveAccountExpired
                    ? 'rgba(245, 158, 11, 0.1)'
                    : 'rgba(255,255,255,0.04)',
            }}
            title={
              isActiveAccountExpired
                ? 'Session expired — click to sign in again or switch account'
                : 'Switch GitLab deployment domain or user account'
            }
          >
            {activeAccount ? (
              <>
                <UserAvatar
                  src={activeAccount.avatarUrl}
                  name={activeAccount.name}
                  color={activeInstance?.color ?? '#fc6d26'}
                  sizeClass="h-7 w-7"
                  textClass="text-[10.5px]"
                  ringClass={isActiveAccountExpired ? 'ring-2 ring-amber-400' : 'ring-1 ring-white/20'}
                />
                <div className="hidden min-w-0 flex-col justify-center gap-0.5 sm:flex">
                  <div className="flex items-center gap-1.5 text-[12px] font-semibold leading-tight">
                    <span className="max-w-[120px] truncate">@{activeAccount.username}</span>
                    {isActiveAccountExpired ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/20 px-1 py-[0.5px] text-[9.5px] font-semibold text-amber-300">
                        <AlertTriangle className="h-2.5 w-2.5" />
                        Expired
                      </span>
                    ) : (
                      activeAccount.label && (
                        <span className="rounded bg-white/10 px-1 py-[0.5px] text-[9.5px] font-normal">
                          {activeAccount.label}
                        </span>
                      )
                    )}
                  </div>
                  <div
                    className="flex items-center gap-1.5 text-[10.5px] leading-tight"
                    style={{ color: 'var(--toolbar-muted)' }}
                  >
                    <span
                      className="inline-block h-1.5 w-1.5 shrink-0 translate-y-[0.5px] rounded-full"
                      style={{ backgroundColor: activeInstance?.color ?? '#fc6d26' }}
                    />
                    <span className="max-w-[140px] truncate">{activeInstance?.host ?? 'gitlab.com'}</span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <Globe className="h-4 w-4 text-[#fc6d26]" />
                <div className="flex min-w-0 flex-col justify-center gap-0.5">
                  <div className="text-[12px] font-semibold leading-tight">Sign in to GitLab</div>
                  <div className="text-[10.5px] leading-tight" style={{ color: 'var(--toolbar-muted)' }}>
                    {activeInstance?.host ?? 'Add domain'}
                  </div>
                </div>
              </>
            )}
            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
          </button>
          {openDropdown === 'account' && <AccountSwitcher />}
        </div>
      </div>
    </header>
  );
};
