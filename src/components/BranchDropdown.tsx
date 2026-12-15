import React, { useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  GitBranch,
  GitMerge,
  GitPullRequest,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { formatRelativeTime } from '../utils/format';

export const BranchDropdown: React.FC = () => {
  const {
    config,
    status,
    branches,
    mergeRequests,
    setOpenDropdown,
    setActiveModal,
    openProjectMergeRequests,
    refreshRepo,
    pushToast,
  } = useAppStore();

  const [tab, setTab] = useState<'branches' | 'mrs'>('branches');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const repoId = config?.activeRepositoryId;
  const activeRepo = config?.repositories.find((r) => r.id === repoId) ?? null;

  const { localBranches, remoteBranches } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = branches.filter((b) => !q || b.name.toLowerCase().includes(q));
    return {
      localBranches: filtered.filter((b) => !b.isRemote),
      remoteBranches: filtered.filter((b) => b.isRemote),
    };
  }, [branches, query]);

  const filteredMRs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return mergeRequests.filter(
      (mr) =>
        !q ||
        mr.title.toLowerCase().includes(q) ||
        mr.sourceBranch.toLowerCase().includes(q) ||
        `!${mr.iid}`.includes(q)
    );
  }, [mergeRequests, query]);

  const handleCheckout = async (name: string, isRemote = false) => {
    if (!repoId || busy) return;
    setBusy(true);
    const res = await window.gitlabDesktop.checkoutBranch(repoId, name, isRemote);
    setBusy(false);
    if (!res.ok) {
      pushToast('error', res.error || `Failed to switch to ${name}`);
      return;
    }
    setOpenDropdown(null);
    pushToast('success', `Switched to branch "${name}"`);
    await refreshRepo();
  };

  const handleDelete = async (e: React.MouseEvent, name: string) => {
    e.stopPropagation();
    if (!repoId || busy) return;
    setBusy(true);
    const res = await window.gitlabDesktop.deleteBranch(repoId, name, false);
    setBusy(false);
    if (!res.ok) {
      pushToast('error', res.error || `Could not delete branch "${name}"`);
      return;
    }
    pushToast('info', `Deleted branch "${name}"`);
    await refreshRepo({ silent: true });
  };

  const handleMergeIntoCurrent = async (e: React.MouseEvent, name: string) => {
    e.stopPropagation();
    if (!repoId || busy) return;
    setBusy(true);
    const res = await window.gitlabDesktop.mergeBranch(repoId, name);
    setBusy(false);
    if (!res.ok) {
      pushToast('error', res.error || `Merge failed for "${name}"`);
      return;
    }
    setOpenDropdown(null);
    pushToast('success', `Merged "${name}" into "${status?.branch}"`);
    await refreshRepo();
  };

  const handleCheckoutMR = async (sourceBranch: string) => {
    if (!repoId || busy) return;
    setBusy(true);
    // Try local branch first, then remote origin/<sourceBranch>
    const hasLocal = branches.some((b) => !b.isRemote && b.name === sourceBranch);
    const res = await window.gitlabDesktop.checkoutBranch(
      repoId,
      hasLocal ? sourceBranch : `origin/${sourceBranch}`,
      !hasLocal
    );
    setBusy(false);
    if (!res.ok) {
      pushToast('error', res.error || `Could not checkout MR branch "${sourceBranch}" (try Fetching first)`);
      return;
    }
    setOpenDropdown(null);
    pushToast('success', `Checked out MR branch "${sourceBranch}"`);
    await refreshRepo();
  };

  return (
    <div
      className="absolute left-0 top-[54px] z-50 flex w-[380px] flex-col overflow-hidden rounded-b-lg border shadow-2xl"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-default)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Tabs: Branches | Merge Requests */}
      <div
        className="grid grid-cols-2 border-b text-[12px] font-semibold"
        style={{ borderColor: 'var(--border-muted)' }}
      >
        <button
          type="button"
          onClick={() => setTab('branches')}
          className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${
            tab === 'branches' ? 'border-[#fc6d26]' : 'border-transparent opacity-65 hover:opacity-100'
          }`}
        >
          <GitBranch className="h-3.5 w-3.5" />
          <span>Branches</span>
          <span className="rounded-full bg-black/10 px-1.5 text-[10px] dark:bg-white/10">
            {branches.filter((b) => !b.isRemote).length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setTab('mrs')}
          className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${
            tab === 'mrs' ? 'border-[#fc6d26]' : 'border-transparent opacity-65 hover:opacity-100'
          }`}
        >
          <GitPullRequest className="h-3.5 w-3.5" />
          <span>Merge Requests</span>
          <span className="rounded-full bg-black/10 px-1.5 text-[10px] dark:bg-white/10">
            {mergeRequests.length}
          </span>
        </button>
      </div>

      {/* Filter + New Button */}
      <div
        className="flex items-center gap-2 border-b p-2.5"
        style={{ borderColor: 'var(--border-muted)' }}
      >
        <div
          className="flex h-8 flex-1 items-center gap-1.5 rounded-md border px-2.5"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-default)',
          }}
        >
          <Search className="h-3.5 w-3.5 opacity-60" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tab === 'branches' ? 'Filter branches...' : 'Filter merge requests...'}
            className="w-full bg-transparent text-[12px] outline-none"
          />
        </div>
        {tab === 'branches' ? (
          <button
            type="button"
            onClick={() => setActiveModal('createBranch')}
            className="inline-flex h-8 items-center gap-1 rounded-md bg-[#fc6d26] px-2.5 text-[12px] font-medium text-white transition-colors hover:bg-[#e24329]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setActiveModal('createMR')}
            className="inline-flex h-8 items-center gap-1 rounded-md bg-[#fc6d26] px-2.5 text-[12px] font-medium text-white transition-colors hover:bg-[#e24329]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New MR</span>
          </button>
        )}
      </div>

      {/* Body */}
      <div className="max-h-[350px] overflow-y-auto py-1">
        {tab === 'branches' ? (
          <>
            <div
              className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wide"
              style={{ color: 'var(--text-muted)' }}
            >
              Local Branches
            </div>
            {localBranches.map((b) => (
              <div
                key={b.name}
                onClick={() => !b.current && void handleCheckout(b.name, false)}
                className="group flex cursor-pointer items-center justify-between gap-2 px-3 py-2 transition-colors hover:bg-[var(--bg-hover)]"
                style={{ backgroundColor: b.current ? 'var(--bg-active)' : undefined }}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[13px] font-medium">
                    <GitBranch className="h-3.5 w-3.5 shrink-0 opacity-60" />
                    <span className="truncate">{b.name}</span>
                  </div>
                  <div className="truncate pl-5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {b.lastCommitSubject} · {formatRelativeTime(b.lastCommitDate)}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {b.current ? (
                    <Check className="h-4 w-4 text-[#fc6d26]" />
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={(e) => void handleMergeIntoCurrent(e, b.name)}
                        className="rounded p-1 opacity-0 transition-opacity hover:bg-sky-500/15 hover:text-sky-500 group-hover:opacity-100"
                        title={`Merge "${b.name}" into "${status?.branch}"`}
                      >
                        <GitMerge className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => void handleDelete(e, b.name)}
                        className="rounded p-1 opacity-0 transition-opacity hover:bg-rose-500/15 hover:text-rose-500 group-hover:opacity-100"
                        title={`Delete branch "${b.name}"`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}

            {remoteBranches.length > 0 && (
              <>
                <div
                  className="mt-2 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Remote Branches
                </div>
                {remoteBranches.map((b) => (
                  <div
                    key={b.name}
                    onClick={() => void handleCheckout(b.name, true)}
                    className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[12px] font-medium">
                        <GitBranch className="h-3.5 w-3.5 shrink-0 opacity-50" />
                        <span className="truncate">{b.name}</span>
                      </div>
                      <div className="truncate pl-5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {formatRelativeTime(b.lastCommitDate)}
                      </div>
                    </div>
                  </div>
                ))}
              </>
            )}
          </>
        ) : filteredMRs.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            No open Merge Requests found for this repository.
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setActiveModal('createMR')}
                className="text-[#fc6d26] hover:underline"
              >
                Create a Merge Request from {status?.branch}
              </button>
            </div>
          </div>
        ) : (
          filteredMRs.map((mr) => (
            <div
              key={mr.id}
              onClick={() => void handleCheckoutMR(mr.sourceBranch)}
              className="group flex cursor-pointer items-start justify-between gap-2 border-b px-3 py-2.5 transition-colors last:border-b-0 hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-muted)' }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[13px] font-medium">
                  <span className="font-mono-code text-[11px] text-[#fc6d26]">!{mr.iid}</span>
                  {mr.draft && (
                    <span className="rounded bg-amber-500/15 px-1 text-[10px] text-amber-600 dark:text-amber-400">
                      Draft
                    </span>
                  )}
                  <span className="truncate">{mr.title}</span>
                </div>
                <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {mr.sourceBranch} → {mr.targetBranch} · @{mr.author.username} ·{' '}
                  {formatRelativeTime(mr.updatedAt)}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {activeRepo?.instanceId && activeRepo?.accountId && activeRepo?.projectPath && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openProjectMergeRequests({
                        instanceId: activeRepo.instanceId!,
                        accountId: activeRepo.accountId!,
                        projectIdOrPath: activeRepo.projectPath!,
                        projectName: activeRepo.name,
                        mrIid: mr.iid,
                      });
                    }}
                    className="rounded border px-1.5 py-0.5 text-[10px] font-medium text-[#fc6d26] hover:bg-[#fc6d26]/10"
                    style={{ borderColor: 'var(--border-default)' }}
                    title="Review & manage this MR in GitLab Desktop"
                  >
                    Review
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    void window.gitlabDesktop.openExternalUrl(mr.webUrl);
                  }}
                  className="rounded p-1 opacity-60 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10"
                  title="Open Merge Request in GitLab"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
