import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CircleDashed,
  Clock,
  ExternalLink,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Send,
  ThumbsUp,
  X,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type {
  GitLabGroup,
  GitLabMergeRequest,
  GitLabMrApprovals,
  GitLabMrCommit,
  GitLabMrDiffFile,
  GitLabMrDiscussion,
  GitLabPipeline,
  GitLabProject,
} from '../types';
import { parseUnifiedDiff } from '../utils/diffParser';
import { formatDuration, formatRelativeTime } from '../utils/format';
import { ModalShell } from './modals/ModalShell';
import { Select } from './ui/Select';

type MrScope = 'all' | 'reviews_for_me' | 'assigned_to_me' | 'created_by_me';
type MrStateFilter = 'opened' | 'merged' | 'closed' | 'all';
type MrDetailTab = 'overview' | 'changes' | 'commits' | 'pipelines';

function getMrStateStyle(mr: GitLabMergeRequest) {
  if (mr.state === 'merged') {
    return {
      Icon: GitMerge,
      color: 'text-violet-500',
      pill: 'bg-violet-500/15 text-violet-600 dark:text-violet-400',
      label: 'Merged',
    };
  }
  if (mr.state === 'closed') {
    return {
      Icon: GitPullRequestClosed,
      color: 'text-rose-500',
      pill: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
      label: 'Closed',
    };
  }
  return {
    Icon: GitPullRequest,
    color: 'text-emerald-500',
    pill: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    label: 'Open',
  };
}

function getPipelineDotColor(status?: string) {
  switch (status) {
    case 'success':
      return 'text-emerald-500';
    case 'failed':
      return 'text-rose-500';
    case 'running':
      return 'text-sky-500';
    case 'pending':
    case 'created':
    case 'preparing':
      return 'text-amber-500';
    default:
      return 'text-zinc-400';
  }
}

export const MergeRequestsView: React.FC = () => {
  const {
    config,
    selectedMrTarget,
    openProjectMergeRequests,
    openProjectPipelines,
    setActiveModal,
    pushToast,
  } = useAppStore();

  const activeRepo = config?.repositories.find((r) => r.id === config.activeRepositoryId) ?? null;

  const activeAccount = useMemo(() => {
    const accId =
      selectedMrTarget?.accountId ??
      activeRepo?.accountId ??
      config?.activeAccountId ??
      config?.accounts[0]?.id;
    return config?.accounts.find((a) => a.id === accId) ?? null;
  }, [selectedMrTarget?.accountId, activeRepo?.accountId, config?.activeAccountId, config?.accounts]);

  const activeInstance = useMemo(() => {
    if (!activeAccount) return null;
    return config?.instances.find((i) => i.id === activeAccount.instanceId) ?? null;
  }, [activeAccount, config?.instances]);

  // Project / Group selection (empty projectPath = Instance-wide MRs)
  const [availableGroups, setAvailableGroups] = useState<GitLabGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [availableProjects, setAvailableProjects] = useState<GitLabProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  const [selectedProjectPath, setSelectedProjectPath] = useState<string>(
    selectedMrTarget?.projectIdOrPath
      ? String(selectedMrTarget.projectIdOrPath)
      : activeRepo?.projectPath ?? ''
  );

  // Sync external navigation target (e.g. from BranchDropdown or GroupsProjectsView)
  useEffect(() => {
    if (selectedMrTarget?.projectIdOrPath) {
      setSelectedProjectPath(String(selectedMrTarget.projectIdOrPath));
    }
  }, [selectedMrTarget?.projectIdOrPath]);

  // MR List filters
  const [scope, setScope] = useState<MrScope>('all');
  const [stateFilter, setStateFilter] = useState<MrStateFilter>('opened');
  const [searchQuery, setSearchQuery] = useState('');
  const [mrs, setMrs] = useState<GitLabMergeRequest[]>([]);
  const [loadingMrs, setLoadingMrs] = useState(false);

  // Selected MR & detail state
  const [selectedMrKey, setSelectedMrKey] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<MrDetailTab>('overview');
  const [mrDetail, setMrDetail] = useState<GitLabMergeRequest | null>(null);
  const [approvals, setApprovals] = useState<GitLabMrApprovals | null>(null);
  const [diffs, setDiffs] = useState<GitLabMrDiffFile[]>([]);
  const [discussions, setDiscussions] = useState<GitLabMrDiscussion[]>([]);
  const [commits, setCommits] = useState<GitLabMrCommit[]>([]);
  const [pipelines, setPipelines] = useState<GitLabPipeline[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [loadingDiffs, setLoadingDiffs] = useState(false);
  const [showSystemNotes, setShowSystemNotes] = useState(false);

  // Changes tab state
  const [selectedDiffPath, setSelectedDiffPath] = useState<string | null>(null);
  const [inlineCommentTarget, setInlineCommentTarget] = useState<{
    file: GitLabMrDiffFile;
    oldLine?: number;
    newLine?: number;
  } | null>(null);
  const [inlineCommentBody, setInlineCommentBody] = useState('');

  // Discussions & reply state
  const [newCommentBody, setNewCommentBody] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [postingComment, setPostingComment] = useState(false);

  // Action modals: Merge & Edit
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergeSquash, setMergeSquash] = useState(false);
  const [mergeRemoveBranch, setMergeRemoveBranch] = useState(true);
  const [mergeWhenPipeline, setMergeWhenPipeline] = useState(false);
  const [mergeMessage, setMergeMessage] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editLabels, setEditLabels] = useState('');

  // 1. Load groups for active account
  useEffect(() => {
    if (!activeAccount) {
      setAvailableGroups([]);
      setSelectedGroupId('all');
      return;
    }
    let cancelled = false;
    void window.gitlabDesktop
      .listGitLabGroups({
        instanceId: activeAccount.instanceId,
        accountId: activeAccount.id,
      })
      .then((res) => {
        if (cancelled || !res.ok || !res.data) return;
        const sorted = [...res.data].sort((a, b) => a.fullPath.localeCompare(b.fullPath));
        setAvailableGroups(sorted);
        if (selectedProjectPath) {
          const parts = selectedProjectPath.split('/');
          if (parts.length > 1) {
            const nsPath = parts.slice(0, -1).join('/').toLowerCase();
            const match = sorted.find((g) => g.fullPath.toLowerCase() === nsPath);
            if (match) setSelectedGroupId(String(match.id));
          }
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeAccount?.id, activeAccount?.instanceId]);

  // 2. Load projects for selected group
  useEffect(() => {
    if (!activeAccount) {
      setAvailableProjects([]);
      return;
    }
    let cancelled = false;
    setLoadingProjects(true);
    const req =
      selectedGroupId !== 'all'
        ? window.gitlabDesktop.listGroupProjects({
            instanceId: activeAccount.instanceId,
            accountId: activeAccount.id,
            groupId: Number(selectedGroupId),
            includeSubgroups: config?.settings.includeSubgroupProjects ?? true,
            archived: config?.settings.showArchivedProjects ? undefined : false,
            perPage: config?.settings.projectsPerPage ?? 50,
          })
        : window.gitlabDesktop.listGitLabProjects({
            instanceId: activeAccount.instanceId,
            accountId: activeAccount.id,
            archived: config?.settings.showArchivedProjects ? undefined : false,
            perPage: config?.settings.projectsPerPage ?? 50,
          });
    void req.then((res) => {
      if (cancelled) return;
      setLoadingProjects(false);
      if (res.ok && res.data) {
        setAvailableProjects(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    activeAccount?.id,
    activeAccount?.instanceId,
    selectedGroupId,
    config?.settings.includeSubgroupProjects,
    config?.settings.showArchivedProjects,
    config?.settings.projectsPerPage,
  ]);

  const mrKeyOf = (mr: GitLabMergeRequest) => `${mr.projectId ?? mr.projectPath ?? 'p'}:${mr.iid}`;

  const selectedMrSummary = useMemo(
    () => mrs.find((m) => mrKeyOf(m) === selectedMrKey) ?? null,
    [mrs, selectedMrKey]
  );

  const activeMr = mrDetail ?? selectedMrSummary;

  const activeMrProjectRef = useMemo<string | number | null>(() => {
    if (activeMr?.projectId) return activeMr.projectId;
    if (activeMr?.projectPath) return activeMr.projectPath;
    if (selectedProjectPath) return selectedProjectPath;
    return null;
  }, [activeMr?.projectId, activeMr?.projectPath, selectedProjectPath]);

  // 3. Load MR list
  const loadMergeRequests = useCallback(
    async (silent = false) => {
      if (!activeAccount) return;
      if (!silent) setLoadingMrs(true);
      const res = await window.gitlabDesktop.listProjectMergeRequests({
        instanceId: activeAccount.instanceId,
        accountId: activeAccount.id,
        projectIdOrPath: selectedProjectPath || undefined,
        scope,
        state: stateFilter,
        search: searchQuery.trim() || undefined,
        perPage: 50,
      });
      if (!silent) setLoadingMrs(false);
      if (res.ok && res.data) {
        setMrs(res.data);
        setSelectedMrKey((prev) => {
          if (selectedMrTarget?.mrIid) {
            const matched = res.data!.find((m) => m.iid === selectedMrTarget.mrIid);
            if (matched) return mrKeyOf(matched);
          }
          if (prev && res.data!.some((m) => mrKeyOf(m) === prev)) return prev;
          return res.data![0] ? mrKeyOf(res.data![0]) : null;
        });
      } else if (!silent && res.error) {
        pushToast('error', res.error);
      }
    },
    [activeAccount, selectedProjectPath, scope, stateFilter, searchQuery, selectedMrTarget?.mrIid, pushToast]
  );

  useEffect(() => {
    const t = setTimeout(() => void loadMergeRequests(), 150);
    return () => clearTimeout(t);
  }, [loadMergeRequests]);

  // 4. Load full MR details, discussions, diffs, commits, pipelines
  const loadMrFull = useCallback(
    async (mr: GitLabMergeRequest, silent = false) => {
      if (!activeAccount) return;
      const projectRef = mr.projectId ?? mr.projectPath ?? selectedProjectPath;
      if (!projectRef) return;

      if (!silent) {
        setLoadingDetail(true);
        setLoadingDiffs(true);
      }

      const baseInput = {
        instanceId: activeAccount.instanceId,
        accountId: activeAccount.id,
        projectIdOrPath: projectRef,
        mrIid: mr.iid,
      };

      const [detailRes, discRes, diffsRes, commitsRes, pipesRes] = await Promise.all([
        window.gitlabDesktop.getMergeRequestDetail(baseInput),
        window.gitlabDesktop.getMergeRequestDiscussions(baseInput),
        window.gitlabDesktop.getMergeRequestDiffs(baseInput),
        window.gitlabDesktop.getMergeRequestCommits(baseInput),
        window.gitlabDesktop.getMergeRequestPipelines(baseInput),
      ]);

      if (!silent) {
        setLoadingDetail(false);
        setLoadingDiffs(false);
      }

      if (detailRes.ok && detailRes.data) {
        setMrDetail(detailRes.data.mr);
        setApprovals(detailRes.data.approvals);
      }
      if (discRes.ok && discRes.data) {
        setDiscussions(discRes.data);
      }
      if (diffsRes.ok && diffsRes.data) {
        setDiffs(diffsRes.data);
        setSelectedDiffPath((prev) => {
          if (prev && diffsRes.data!.some((f) => f.newPath === prev)) return prev;
          return diffsRes.data![0]?.newPath ?? null;
        });
      }
      if (commitsRes.ok && commitsRes.data) {
        setCommits(commitsRes.data);
      }
      if (pipesRes.ok && pipesRes.data) {
        setPipelines(pipesRes.data);
      }
    },
    [activeAccount, selectedProjectPath]
  );

  useEffect(() => {
    if (selectedMrSummary) {
      setMrDetail(null);
      setApprovals(null);
      setDiffs([]);
      setDiscussions([]);
      setCommits([]);
      setPipelines([]);
      setInlineCommentTarget(null);
      void loadMrFull(selectedMrSummary);
    } else {
      setMrDetail(null);
      setApprovals(null);
      setDiffs([]);
      setDiscussions([]);
      setCommits([]);
      setPipelines([]);
    }
  }, [selectedMrSummary?.id, selectedMrSummary?.iid]);

  const userApproved = useMemo(() => {
    if (!approvals || !activeAccount) return false;
    return approvals.approvedBy.some(
      (u) => u.username.toLowerCase() === activeAccount.username.toLowerCase()
    );
  }, [approvals, activeAccount]);

  const visibleDiscussions = useMemo(() => {
    return discussions.filter((d) => {
      if (showSystemNotes) return d.notes.length > 0;
      return d.notes.some((n) => !n.system);
    });
  }, [discussions, showSystemNotes]);

  const unresolvedCount = useMemo(() => {
    return discussions.filter((d) =>
      d.notes.some((n) => !n.system && n.resolvable && !n.resolved)
    ).length;
  }, [discussions]);

  // Inline diff discussions grouped by file path
  const diffDiscussionsByFile = useMemo(() => {
    const map = new Map<string, GitLabMrDiscussion[]>();
    for (const d of discussions) {
      const firstPos = d.notes.find((n) => n.position?.newPath || n.position?.oldPath)?.position;
      const path = firstPos?.newPath || firstPos?.oldPath;
      if (!path) continue;
      if (!map.has(path)) map.set(path, []);
      map.get(path)!.push(d);
    }
    return map;
  }, [discussions]);

  const selectedDiffFile = useMemo(
    () => diffs.find((d) => d.newPath === selectedDiffPath) ?? diffs[0] ?? null,
    [diffs, selectedDiffPath]
  );

  const parsedSelectedDiff = useMemo(
    () => (selectedDiffFile ? parseUnifiedDiff(selectedDiffFile.diff) : null),
    [selectedDiffFile]
  );

  // --- Actions ---
  const handleToggleApprove = async () => {
    if (!activeAccount || !activeMr || !activeMrProjectRef || actionBusy) return;
    setActionBusy(true);
    const res = await window.gitlabDesktop.approveMergeRequest({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: activeMrProjectRef,
      mrIid: activeMr.iid,
      approve: !userApproved,
    });
    setActionBusy(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to update approval');
      return;
    }
    setApprovals(res.data);
    pushToast('success', userApproved ? 'Approval removed' : `Approved !${activeMr.iid}`);
  };

  const handleMerge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount || !activeMr || !activeMrProjectRef || actionBusy) return;
    setActionBusy(true);
    const res = await window.gitlabDesktop.mergeMergeRequest({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: activeMrProjectRef,
      mrIid: activeMr.iid,
      squash: mergeSquash,
      shouldRemoveSourceBranch: mergeRemoveBranch,
      mergeWhenPipelineSucceeds: mergeWhenPipeline,
      mergeCommitMessage: mergeMessage.trim() || undefined,
    });
    setActionBusy(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Merge failed');
      return;
    }
    setMergeModalOpen(false);
    setMrDetail(res.data);
    pushToast(
      'success',
      mergeWhenPipeline
        ? `Scheduled auto-merge for !${activeMr.iid}`
        : `Merged !${activeMr.iid} into ${activeMr.targetBranch}`
    );
    await loadMergeRequests(true);
    await loadMrFull(res.data, true);
  };

  const handleCloseOrReopen = async () => {
    if (!activeAccount || !activeMr || !activeMrProjectRef || actionBusy) return;
    const isClosing = activeMr.state === 'opened';
    if (isClosing && !window.confirm(`Close Merge Request !${activeMr.iid}?`)) return;
    setActionBusy(true);
    const res = await window.gitlabDesktop.updateMergeRequest({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: activeMrProjectRef,
      mrIid: activeMr.iid,
      stateEvent: isClosing ? 'close' : 'reopen',
    });
    setActionBusy(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to update Merge Request state');
      return;
    }
    setMrDetail(res.data);
    pushToast('info', isClosing ? `Closed !${activeMr.iid}` : `Reopened !${activeMr.iid}`);
    await loadMergeRequests(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount || !activeMr || !activeMrProjectRef || !editTitle.trim() || actionBusy) return;
    setActionBusy(true);
    const res = await window.gitlabDesktop.updateMergeRequest({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: activeMrProjectRef,
      mrIid: activeMr.iid,
      title: editTitle.trim(),
      description: editDesc,
      labels: editLabels,
    });
    setActionBusy(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to save Merge Request');
      return;
    }
    setEditModalOpen(false);
    setMrDetail(res.data);
    pushToast('success', `Updated !${activeMr.iid}`);
    await loadMergeRequests(true);
  };

  const handlePostGeneralComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAccount || !activeMr || !activeMrProjectRef || !newCommentBody.trim() || postingComment) {
      return;
    }
    setPostingComment(true);
    const res = await window.gitlabDesktop.createMrDiscussion({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: activeMrProjectRef,
      mrIid: activeMr.iid,
      body: newCommentBody.trim(),
    });
    setPostingComment(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to post comment');
      return;
    }
    setNewCommentBody('');
    setDiscussions((prev) => [...prev, res.data!]);
    pushToast('success', 'Comment posted');
  };

  const handlePostInlineComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !activeAccount ||
      !activeMr ||
      !activeMrProjectRef ||
      !inlineCommentTarget ||
      !inlineCommentBody.trim() ||
      postingComment
    ) {
      return;
    }
    if (!activeMr.diffRefs) {
      pushToast('error', 'Diff SHA refs are not available for inline commenting on this MR.');
      return;
    }
    setPostingComment(true);
    const res = await window.gitlabDesktop.createMrDiscussion({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: activeMrProjectRef,
      mrIid: activeMr.iid,
      body: inlineCommentBody.trim(),
      position: {
        baseSha: activeMr.diffRefs.baseSha,
        startSha: activeMr.diffRefs.startSha,
        headSha: activeMr.diffRefs.headSha,
        oldPath: inlineCommentTarget.file.oldPath,
        newPath: inlineCommentTarget.file.newPath,
        oldLine: inlineCommentTarget.oldLine,
        newLine: inlineCommentTarget.newLine,
      },
    });
    setPostingComment(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to post inline comment');
      return;
    }
    setInlineCommentBody('');
    setInlineCommentTarget(null);
    setDiscussions((prev) => [...prev, res.data!]);
    pushToast('success', 'Inline review comment posted');
  };

  const handleReplyDiscussion = async (discussionId: string) => {
    const body = (replyDrafts[discussionId] || '').trim();
    if (!activeAccount || !activeMr || !activeMrProjectRef || !body || postingComment) return;
    setPostingComment(true);
    const res = await window.gitlabDesktop.replyMrDiscussion({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: activeMrProjectRef,
      mrIid: activeMr.iid,
      discussionId,
      body,
    });
    setPostingComment(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to post reply');
      return;
    }
    setReplyDrafts((prev) => ({ ...prev, [discussionId]: '' }));
    setDiscussions((prev) =>
      prev.map((d) => (d.id === discussionId ? { ...d, notes: [...d.notes, res.data!] } : d))
    );
  };

  const handleResolveDiscussion = async (discussionId: string, resolved: boolean) => {
    if (!activeAccount || !activeMr || !activeMrProjectRef) return;
    const res = await window.gitlabDesktop.resolveMrDiscussion({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: activeMrProjectRef,
      mrIid: activeMr.iid,
      discussionId,
      resolved,
    });
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to update thread resolution');
      return;
    }
    setDiscussions((prev) => prev.map((d) => (d.id === discussionId ? res.data! : d)));
  };

  if (!config) return null;

  if (config.accounts.length === 0) {
    return (
      <main
        className="flex flex-1 flex-col items-center justify-center p-8 text-center"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <GitPullRequest className="mb-3 h-10 w-10 text-[#fc6d26]" />
        <h2 className="text-[18px] font-semibold">Merge Request Review &amp; Management</h2>
        <p className="mt-1 max-w-[440px] text-[13px]" style={{ color: 'var(--text-secondary)' }}>
          Sign in to a GitLab domain to review diffs, post inline comments, resolve threads,
          approve, and merge Merge Requests directly from GitLab Desktop.
        </p>
        <button
          type="button"
          onClick={() => setActiveModal('accounts')}
          className="mt-4 rounded-md bg-[#fc6d26] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#e24329]"
        >
          Sign In to GitLab
        </button>
      </main>
    );
  }

  const renderDiscussionCard = (disc: GitLabMrDiscussion, compact = false) => {
    const notes = showSystemNotes ? disc.notes : disc.notes.filter((n) => !n.system);
    if (notes.length === 0) return null;
    const first = notes[0];
    const resolvable = notes.some((n) => n.resolvable);
    const allResolved = resolvable && notes.filter((n) => n.resolvable).every((n) => n.resolved);
    const pos = first.position;

    return (
      <div
        key={disc.id}
        className={`rounded-lg border ${compact ? 'my-1.5 mx-2' : ''}`}
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: allResolved ? 'var(--border-muted)' : 'var(--border-default)',
        }}
      >
        {(pos?.newPath || resolvable) && (
          <div
            className="flex items-center justify-between gap-2 border-b px-3 py-1.5 text-[11px]"
            style={{ borderColor: 'var(--border-muted)' }}
          >
            <div className="flex min-w-0 items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
              {pos?.newPath && (
                <>
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#fc6d26]" />
                  <span className="font-mono-code truncate">
                    {pos.newPath}
                    {pos.newLine ? `:${pos.newLine}` : pos.oldLine ? ` (old:${pos.oldLine})` : ''}
                  </span>
                </>
              )}
              {!pos?.newPath && <span className="font-medium">Discussion thread</span>}
            </div>
            {resolvable && (
              <button
                type="button"
                onClick={() => void handleResolveDiscussion(disc.id, !allResolved)}
                className={`inline-flex h-6 shrink-0 items-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors ${
                  allResolved
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'hover:bg-[var(--bg-hover)]'
                }`}
                style={{ borderColor: allResolved ? undefined : 'var(--border-default)' }}
              >
                <Check className="h-3 w-3" />
                <span>{allResolved ? 'Resolved' : 'Resolve thread'}</span>
              </button>
            )}
          </div>
        )}

        <div className="divide-y" style={{ borderColor: 'var(--border-muted)' }}>
          {notes.map((note) => (
            <div
              key={note.id}
              className={`px-3 py-2.5 ${note.system ? 'py-1.5 opacity-70' : ''}`}
              style={{ borderColor: 'var(--border-muted)' }}
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold">{note.author.name}</span>
                  <span style={{ color: 'var(--text-muted)' }}>@{note.author.username}</span>
                </div>
                <span style={{ color: 'var(--text-muted)' }}>
                  {formatRelativeTime(note.createdAt)}
                </span>
              </div>
              <div className="mt-1 whitespace-pre-wrap break-words text-[12px] leading-relaxed">
                {note.body}
              </div>
            </div>
          ))}
        </div>

        {/* Reply Box for non-system discussions */}
        {!first.system && (
          <div
            className="flex items-center gap-1.5 border-t px-3 py-2"
            style={{ borderColor: 'var(--border-muted)' }}
          >
            <input
              value={replyDrafts[disc.id] ?? ''}
              onChange={(e) => setReplyDrafts((p) => ({ ...p, [disc.id]: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void handleReplyDiscussion(disc.id);
                }
              }}
              placeholder="Reply to thread... (⌘↵ to send)"
              className="h-7 flex-1 rounded-md border px-2 text-[11px] outline-none focus:border-[#fc6d26]"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
            />
            <button
              type="button"
              disabled={!(replyDrafts[disc.id] || '').trim() || postingComment}
              onClick={() => void handleReplyDiscussion(disc.id)}
              className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium hover:bg-[var(--bg-hover)] disabled:opacity-40"
              style={{ borderColor: 'var(--border-default)' }}
            >
              <Send className="h-3 w-3" />
              <span>Reply</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-canvas)' }}>
      {/* Top MR Header Bar */}
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-default)',
        }}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <GitPullRequest className="h-4 w-4 shrink-0 text-[#fc6d26]" />
          <span className="text-[13px] font-semibold">Merge Requests</span>
          {activeInstance && (
            <span
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium"
              style={{ backgroundColor: `${activeInstance.color}22`, color: activeInstance.color }}
            >
              {activeInstance.host}
            </span>
          )}

          {/* Group Select */}
          <Select
            ariaLabel="Filter by GitLab group"
            value={selectedGroupId}
            onChange={(nextGroupId) => {
              setSelectedGroupId(nextGroupId);
              if (nextGroupId === 'all') {
                setSelectedProjectPath('');
              }
            }}
            placeholder="All Groups"
            className="max-w-[190px]"
            options={[
              { value: 'all', label: 'All Groups' },
              ...availableGroups.map((g) => ({
                value: String(g.id),
                label: g.name,
                description: g.fullPath !== g.path ? g.fullPath : undefined,
              })),
            ]}
          />

          <span className="text-[13px] opacity-40">/</span>

          {/* Project Select (supports All Projects instance-wide!) */}
          <Select
            ariaLabel="Filter by GitLab project"
            value={selectedProjectPath}
            disabled={loadingProjects && availableProjects.length === 0}
            onChange={(path) => {
              setSelectedProjectPath(path);
              if (path && activeAccount) {
                const proj = availableProjects.find((p) => p.pathWithNamespace === path);
                if (proj) {
                  openProjectMergeRequests({
                    instanceId: activeAccount.instanceId,
                    accountId: activeAccount.id,
                    projectIdOrPath: proj.pathWithNamespace,
                    projectName: proj.name,
                  });
                }
              }
            }}
            placeholder="All Projects"
            className="max-w-[200px]"
            options={[
              { value: '', label: 'All Projects' },
              ...(selectedProjectPath &&
              !availableProjects.some((p) => p.pathWithNamespace === selectedProjectPath)
                ? [
                    {
                      value: selectedProjectPath,
                      label: selectedProjectPath.split('/').pop() || selectedProjectPath,
                      description: selectedProjectPath.includes('/')
                        ? selectedProjectPath.split('/').slice(0, -1).join('/')
                        : undefined,
                    },
                  ]
                : []),
              ...availableProjects.map((p) => ({
                value: p.pathWithNamespace,
                label: p.name,
                description:
                  selectedGroupId === 'all' && p.namespaceFullPath ? p.namespaceFullPath : undefined,
              })),
            ]}
          />

          {/* Scope Segmented Toggle */}
          <div
            className="ml-1 inline-flex h-8 items-center gap-0.5 rounded-md border p-0.5 text-[11px]"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)' }}
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'reviews_for_me', label: 'Reviews' },
                { id: 'assigned_to_me', label: 'Assigned' },
                { id: 'created_by_me', label: 'Created' },
              ] as const
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setScope(s.id)}
                className={`inline-flex h-full items-center rounded px-2.5 font-medium transition-colors ${
                  scope === s.id
                    ? 'bg-[#fc6d26] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5">
          {activeRepo && (
            <button
              type="button"
              onClick={() => setActiveModal('createMR')}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#fc6d26] px-3 text-[12px] font-semibold text-white hover:bg-[#e24329]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New MR</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void loadMergeRequests();
              if (activeMr) void loadMrFull(activeMr);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-default)' }}
            title="Refresh Merge Requests"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingMrs || loadingDetail ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Split View */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left: MR List */}
        <aside
          className="flex w-[310px] shrink-0 flex-col border-r"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-default)',
          }}
        >
          <div className="grid grid-cols-[110px_1fr] gap-1.5 border-b p-2" style={{ borderColor: 'var(--border-muted)' }}>
            <Select
              size="sm"
              ariaLabel="Filter MR state"
              value={stateFilter}
              onChange={(v) => setStateFilter(v as MrStateFilter)}
              options={[
                { value: 'opened', label: 'Open', dotColor: '#10b981' },
                { value: 'merged', label: 'Merged', dotColor: '#8b5cf6' },
                { value: 'closed', label: 'Closed', dotColor: '#f43f5e' },
                { value: 'all', label: 'All states' },
              ]}
            />
            <div
              className="flex h-7 items-center gap-1.5 rounded-md border px-2"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
            >
              <Search className="h-3 w-3 shrink-0 opacity-60" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search MRs..."
                className="w-full bg-transparent text-[11px] outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loadingMrs ? (
              <div className="flex items-center justify-center gap-2 py-10 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading merge requests...</span>
              </div>
            ) : mrs.length === 0 ? (
              <div className="p-6 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                No merge requests match this filter.
              </div>
            ) : (
              mrs.map((mr) => {
                const st = getMrStateStyle(mr);
                const StIcon = st.Icon;
                const key = mrKeyOf(mr);
                const selected = key === selectedMrKey;
                return (
                  <div
                    key={key}
                    onClick={() => setSelectedMrKey(key)}
                    className="cursor-pointer border-b px-3 py-2.5 transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: 'var(--border-muted)',
                      backgroundColor: selected ? 'var(--bg-active)' : undefined,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <StIcon className={`h-3.5 w-3.5 shrink-0 ${st.color}`} />
                        <span className="font-mono-code text-[11px] font-semibold opacity-75">
                          !{mr.iid}
                        </span>
                        {mr.draft && (
                          <span className="rounded bg-amber-500/15 px-1 py-[0.5px] text-[9px] font-semibold uppercase text-amber-600 dark:text-amber-400">
                            Draft
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {formatRelativeTime(mr.updatedAt)}
                      </span>
                    </div>

                    <div className="mt-1 line-clamp-2 text-[12px] font-semibold leading-snug">
                      {mr.title}
                    </div>

                    {!selectedProjectPath && mr.projectPath && (
                      <div
                        className="mt-0.5 truncate font-mono-code text-[10px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {mr.projectPath}
                      </div>
                    )}

                    <div
                      className="mt-1.5 flex items-center justify-between gap-2 text-[10px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span className="truncate font-mono-code">
                        {mr.sourceBranch} → {mr.targetBranch}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {mr.hasConflicts && (
                          <span title="Has merge conflicts">
                            <AlertTriangle className="h-3 w-3 text-rose-500" />
                          </span>
                        )}
                        {mr.pipelineStatus && (
                          <span
                            title={`Pipeline: ${mr.pipelineStatus}`}
                            className={`h-2 w-2 rounded-full bg-current ${getPipelineDotColor(mr.pipelineStatus)}`}
                          />
                        )}
                        {(mr.userNotesCount ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-0.5">
                            <MessageSquare className="h-2.5 w-2.5" />
                            {mr.userNotesCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right: MR Detail Workspace */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {!activeMr ? (
            <div className="flex flex-1 items-center justify-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
              Select a Merge Request to review its description, diff, discussions, and approvals.
            </div>
          ) : (
            <>
              {/* MR Detail Top Summary & Actions */}
              <div
                className="shrink-0 border-b px-5 py-3"
                style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-subtle)' }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {(() => {
                        const st = getMrStateStyle(activeMr);
                        const StIcon = st.Icon;
                        return (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.pill}`}
                          >
                            <StIcon className="h-3 w-3" />
                            {st.label}
                          </span>
                        );
                      })()}
                      <span className="font-mono-code text-[12px] font-semibold opacity-70">
                        !{activeMr.iid}
                      </span>
                      {activeMr.draft && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                          Draft
                        </span>
                      )}
                      {activeMr.hasConflicts && (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-500">
                          <AlertTriangle className="h-3 w-3" />
                          Merge conflicts
                        </span>
                      )}
                    </div>

                    <h2 className="mt-1.5 text-[15px] font-bold leading-snug">{activeMr.title}</h2>

                    <div
                      className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <span>
                        by <strong className="text-[var(--text-primary)]">{activeMr.author.name}</strong> (@
                        {activeMr.author.username})
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 font-mono-code">
                        <GitBranch className="h-3 w-3 opacity-70" />
                        <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px]">
                          {activeMr.sourceBranch}
                        </span>
                        <span>→</span>
                        <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px]">
                          {activeMr.targetBranch}
                        </span>
                      </span>
                      <span>·</span>
                      <span>updated {formatRelativeTime(activeMr.updatedAt)}</span>
                    </div>
                  </div>

                  {/* Primary MR Action Buttons (uniform h-8) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeMr.state === 'opened' && approvals?.supported && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleToggleApprove()}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors ${
                          userApproved
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'hover:bg-[var(--bg-hover)]'
                        }`}
                        style={{ borderColor: userApproved ? undefined : 'var(--border-default)' }}
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        <span>
                          {userApproved ? 'Approved' : 'Approve'}
                          {approvals.approvedBy.length > 0 ? ` (${approvals.approvedBy.length})` : ''}
                        </span>
                      </button>
                    )}

                    {activeMr.state === 'opened' && (
                      <button
                        type="button"
                        disabled={actionBusy || activeMr.hasConflicts || activeMr.draft}
                        onClick={() => {
                          setMergeSquash(Boolean(activeMr.squash));
                          setMergeRemoveBranch(activeMr.shouldRemoveSourceBranch ?? true);
                          setMergeWhenPipeline(false);
                          setMergeMessage('');
                          setMergeModalOpen(true);
                        }}
                        title={
                          activeMr.hasConflicts
                            ? 'Resolve merge conflicts before merging'
                            : activeMr.draft
                              ? 'Mark as ready (remove Draft: prefix) before merging'
                              : 'Merge this Merge Request'
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-3 text-[12px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-45"
                      >
                        <GitMerge className="h-3.5 w-3.5" />
                        <span>Merge</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => {
                        setEditTitle(activeMr.title);
                        setEditDesc(activeMr.description ?? '');
                        setEditLabels(activeMr.labels.join(', '));
                        setEditModalOpen(true);
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-[12px] hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--border-default)' }}
                      title="Edit title, description & labels"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>

                    {activeMr.state !== 'merged' && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleCloseOrReopen()}
                        className="inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-[12px] hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border-default)' }}
                      >
                        {activeMr.state === 'opened' ? 'Close' : 'Reopen'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void window.gitlabDesktop.openExternalUrl(activeMr.webUrl)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--border-default)' }}
                      title="Open Merge Request on GitLab"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Detail Sub-Tabs */}
                <div className="mt-3 flex items-center justify-between gap-2">
                  <div
                    className="inline-flex h-8 items-center gap-0.5 rounded-md border p-0.5 text-[11px]"
                    style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)' }}
                  >
                    {(
                      [
                        {
                          id: 'overview',
                          label: 'Overview',
                          count: visibleDiscussions.length,
                        },
                        { id: 'changes', label: 'Changes', count: diffs.length },
                        { id: 'commits', label: 'Commits', count: commits.length },
                        { id: 'pipelines', label: 'Pipelines', count: pipelines.length },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDetailTab(t.id)}
                        className={`inline-flex h-full items-center gap-1.5 rounded px-2.5 font-medium transition-colors ${
                          detailTab === t.id
                            ? 'bg-[#fc6d26] text-white'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span>{t.label}</span>
                        <span
                          className={`rounded-full px-1.5 py-[0.5px] text-[10px] ${
                            detailTab === t.id ? 'bg-white/20 text-white' : 'bg-[var(--bg-subtle)]'
                          }`}
                        >
                          {t.count}
                        </span>
                      </button>
                    ))}
                  </div>

                  {unresolvedCount > 0 && (
                    <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                      {unresolvedCount} unresolved {unresolvedCount === 1 ? 'thread' : 'threads'}
                    </span>
                  )}
                </div>
              </div>

              {/* TAB 1: OVERVIEW & DISCUSSIONS */}
              {detailTab === 'overview' && (
                <div className="flex-1 overflow-y-auto p-5">
                  <div className="mx-auto max-w-[920px] space-y-4">
                    {/* Metadata Summary Card */}
                    <div
                      className="grid gap-3 rounded-lg border p-3.5 text-[12px] sm:grid-cols-3"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                      }}
                    >
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                          Approvals
                        </div>
                        <div className="mt-1">
                          {!approvals ? (
                            <span style={{ color: 'var(--text-muted)' }}>Loading...</span>
                          ) : !approvals.supported ? (
                            <span style={{ color: 'var(--text-muted)' }}>Not enabled</span>
                          ) : approvals.approvedBy.length > 0 ? (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              Approved by {approvals.approvedBy.map((u) => `@${u.username}`).join(', ')}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-secondary)' }}>
                              0{approvals.approvalsRequired > 0 ? ` / ${approvals.approvalsRequired}` : ''} approvals
                            </span>
                          )}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                          Reviewers &amp; Assignees
                        </div>
                        <div className="mt-1 truncate">
                          {(activeMr.reviewers?.length ?? 0) > 0
                            ? `Reviewers: ${activeMr.reviewers!.map((u) => `@${u.username}`).join(', ')}`
                            : (activeMr.assignees?.length ?? 0) > 0
                              ? `Assignees: ${activeMr.assignees!.map((u) => `@${u.username}`).join(', ')}`
                              : 'None assigned'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                          Labels
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {activeMr.labels.length === 0 ? (
                            <span style={{ color: 'var(--text-muted)' }}>No labels</span>
                          ) : (
                            activeMr.labels.map((lbl) => (
                              <span
                                key={lbl}
                                className="rounded bg-[#fc6d26]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#fc6d26]"
                              >
                                {lbl}
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Description */}
                    <div
                      className="rounded-lg border p-4"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                      }}
                    >
                      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                        Description
                      </div>
                      {activeMr.description?.trim() ? (
                        <div className="whitespace-pre-wrap break-words text-[12.5px] leading-relaxed">
                          {activeMr.description}
                        </div>
                      ) : (
                        <div className="text-[12px] italic" style={{ color: 'var(--text-muted)' }}>
                          No description provided.
                        </div>
                      )}
                    </div>

                    {/* Discussions Header */}
                    <div className="flex items-center justify-between pt-1">
                      <h3 className="text-[13px] font-semibold">
                        Discussions ({visibleDiscussions.length})
                      </h3>
                      <label className="flex cursor-pointer items-center gap-1.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        <input
                          type="checkbox"
                          checked={showSystemNotes}
                          onChange={(e) => setShowSystemNotes(e.target.checked)}
                          className="accent-[#fc6d26]"
                        />
                        <span>Show system activity</span>
                      </label>
                    </div>

                    {/* Discussions List */}
                    <div className="space-y-3">
                      {visibleDiscussions.length === 0 ? (
                        <div
                          className="rounded-lg border p-6 text-center text-[12px]"
                          style={{
                            borderColor: 'var(--border-muted)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          No comments yet. Start a review discussion below or add inline comments on
                          the Changes tab.
                        </div>
                      ) : (
                        visibleDiscussions.map((d) => renderDiscussionCard(d))
                      )}
                    </div>

                    {/* New Comment Composer */}
                    <form
                      onSubmit={(e) => void handlePostGeneralComment(e)}
                      className="rounded-lg border p-3.5"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                      }}
                    >
                      <label className="mb-1.5 block text-[12px] font-semibold">Add a Comment</label>
                      <textarea
                        rows={3}
                        value={newCommentBody}
                        onChange={(e) => setNewCommentBody(e.target.value)}
                        placeholder="Write a review comment (Markdown supported on GitLab)..."
                        className="w-full rounded-md border p-2.5 text-[12px] outline-none focus:border-[#fc6d26]"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-default)',
                        }}
                      />
                      <div className="mt-2 flex justify-end">
                        <button
                          type="submit"
                          disabled={!newCommentBody.trim() || postingComment}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#fc6d26] px-3.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
                        >
                          <Send className="h-3.5 w-3.5" />
                          <span>{postingComment ? 'Posting...' : 'Comment'}</span>
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* TAB 2: CHANGES (DIFF & INLINE COMMENTS) */}
              {detailTab === 'changes' && (
                <div className="flex flex-1 overflow-hidden">
                  {/* Changed Files Sidebar */}
                  <div
                    className="w-[250px] shrink-0 overflow-y-auto border-r"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-default)',
                    }}
                  >
                    {loadingDiffs ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Loading diffs...</span>
                      </div>
                    ) : diffs.length === 0 ? (
                      <div className="p-4 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        No file changes found.
                      </div>
                    ) : (
                      diffs.map((f) => {
                        const selected = f.newPath === selectedDiffFile?.newPath;
                        const fileDiscs = diffDiscussionsByFile.get(f.newPath) ?? [];
                        const badge = f.newFile
                          ? { l: 'A', c: 'text-emerald-500' }
                          : f.deletedFile
                            ? { l: 'D', c: 'text-rose-500' }
                            : f.renamedFile
                              ? { l: 'R', c: 'text-sky-500' }
                              : { l: 'M', c: 'text-amber-500' };
                        return (
                          <button
                            key={f.newPath}
                            type="button"
                            onClick={() => {
                              setSelectedDiffPath(f.newPath);
                              setInlineCommentTarget(null);
                            }}
                            className="flex w-full items-center justify-between gap-2 border-b px-2.5 py-2 text-left text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                            style={{
                              borderColor: 'var(--border-muted)',
                              backgroundColor: selected ? 'var(--bg-active)' : undefined,
                            }}
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className={`font-mono-code font-bold ${badge.c}`}>
                                {badge.l}
                              </span>
                              <span className="truncate font-mono-code" title={f.newPath}>
                                {f.newPath}
                              </span>
                            </div>
                            {fileDiscs.length > 0 && (
                              <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#fc6d26]/15 px-1 text-[10px] font-medium text-[#fc6d26]">
                                <MessageSquare className="h-2.5 w-2.5" />
                                {fileDiscs.length}
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Selected File Unified Diff + Inline Review Comments */}
                  <div className="flex-1 overflow-auto">
                    {!selectedDiffFile || !parsedSelectedDiff ? (
                      <div className="flex h-full items-center justify-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        Select a changed file to inspect its diff.
                      </div>
                    ) : (
                      <div>
                        <div
                          className="sticky top-0 z-10 flex items-center justify-between border-b px-3 py-2 text-[12px]"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: 'var(--border-default)',
                          }}
                        >
                          <span className="font-mono-code font-semibold">
                            {selectedDiffFile.renamedFile
                              ? `${selectedDiffFile.oldPath} → ${selectedDiffFile.newPath}`
                              : selectedDiffFile.newPath}
                          </span>
                          <div className="flex items-center gap-2 font-mono-code text-[11px]">
                            <span className="text-emerald-500">+{parsedSelectedDiff.additions}</span>
                            <span className="text-rose-500">-{parsedSelectedDiff.deletions}</span>
                          </div>
                        </div>

                        {parsedSelectedDiff.hunks.length === 0 ? (
                          <div className="p-6 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                            {selectedDiffFile.diff
                              ? 'Binary or collapsed diff.'
                              : 'No line diff content available.'}
                          </div>
                        ) : (
                          <div className="font-mono-code text-[11.5px] leading-[19px]">
                            {parsedSelectedDiff.hunks.map((hunk, hi) => (
                              <div key={hi}>
                                <div
                                  className="border-y px-3 py-1 text-[11px]"
                                  style={{
                                    backgroundColor: 'var(--diff-hunk-bg)',
                                    color: 'var(--diff-hunk-text)',
                                    borderColor: 'var(--border-muted)',
                                  }}
                                >
                                  {hunk.header}
                                </div>
                                {hunk.lines.map((line, li) => {
                                  const isAdd = line.type === 'add';
                                  const isDel = line.type === 'delete';
                                  const canComment =
                                    Boolean(activeMr.diffRefs) &&
                                    (line.newLineNumber !== null || line.oldLineNumber !== null);

                                  const lineDiscussions = (
                                    diffDiscussionsByFile.get(selectedDiffFile.newPath) ?? []
                                  ).filter((d) => {
                                    const pos = d.notes.find((n) => n.position)?.position;
                                    if (!pos) return false;
                                    if (isDel) {
                                      return (
                                        pos.oldLine === line.oldLineNumber &&
                                        (pos.newLine === null || pos.newLine === undefined)
                                      );
                                    }
                                    return (
                                      line.newLineNumber !== null &&
                                      pos.newLine === line.newLineNumber
                                    );
                                  });

                                  const isCommentingHere =
                                    inlineCommentTarget?.file.newPath === selectedDiffFile.newPath &&
                                    ((isDel && inlineCommentTarget.oldLine === line.oldLineNumber && inlineCommentTarget.newLine === undefined) ||
                                      (!isDel && inlineCommentTarget.newLine === line.newLineNumber));

                                  return (
                                    <React.Fragment key={li}>
                                      <div
                                        className="group flex items-stretch"
                                        style={{
                                          backgroundColor: isAdd
                                            ? 'var(--diff-add-bg)'
                                            : isDel
                                              ? 'var(--diff-del-bg)'
                                              : undefined,
                                        }}
                                      >
                                        <div className="flex w-[26px] shrink-0 items-center justify-center">
                                          {canComment && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setInlineCommentTarget({
                                                  file: selectedDiffFile,
                                                  oldLine: isAdd
                                                    ? undefined
                                                    : (line.oldLineNumber ?? undefined),
                                                  newLine: isDel
                                                    ? undefined
                                                    : (line.newLineNumber ?? undefined),
                                                });
                                                setInlineCommentBody('');
                                              }}
                                              title="Add inline review comment"
                                              className="hidden h-4 w-4 items-center justify-center rounded bg-[#fc6d26] text-white group-hover:inline-flex"
                                            >
                                              <Plus className="h-3 w-3" />
                                            </button>
                                          )}
                                        </div>
                                        <span
                                          className="w-[44px] shrink-0 select-none pr-2 text-right opacity-55"
                                          style={{
                                            backgroundColor: isAdd
                                              ? 'var(--diff-add-gutter)'
                                              : isDel
                                                ? 'var(--diff-del-gutter)'
                                                : undefined,
                                          }}
                                        >
                                          {line.oldLineNumber ?? ''}
                                        </span>
                                        <span
                                          className="w-[44px] shrink-0 select-none pr-2 text-right opacity-55"
                                          style={{
                                            backgroundColor: isAdd
                                              ? 'var(--diff-add-gutter)'
                                              : isDel
                                                ? 'var(--diff-del-gutter)'
                                                : undefined,
                                          }}
                                        >
                                          {line.newLineNumber ?? ''}
                                        </span>
                                        <span className="w-[18px] shrink-0 select-none text-center opacity-70">
                                          {isAdd ? '+' : isDel ? '-' : ' '}
                                        </span>
                                        <span className="flex-1 whitespace-pre-wrap break-words pr-3">
                                          {line.content}
                                        </span>
                                      </div>

                                      {lineDiscussions.map((d) => renderDiscussionCard(d, true))}

                                      {isCommentingHere && (
                                        <form
                                          onSubmit={(e) => void handlePostInlineComment(e)}
                                          className="mx-3 my-2 rounded-lg border p-3 font-sans"
                                          style={{
                                            backgroundColor: 'var(--bg-subtle)',
                                            borderColor: '#fc6d26',
                                          }}
                                        >
                                          <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold">
                                            <span>
                                              Comment on {selectedDiffFile.newPath}:
                                              {inlineCommentTarget.newLine ?? inlineCommentTarget.oldLine}
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => setInlineCommentTarget(null)}
                                              className="rounded p-0.5 hover:bg-[var(--bg-hover)]"
                                            >
                                              <X className="h-3.5 w-3.5" />
                                            </button>
                                          </div>
                                          <textarea
                                            autoFocus
                                            rows={3}
                                            value={inlineCommentBody}
                                            onChange={(e) => setInlineCommentBody(e.target.value)}
                                            placeholder="Write inline review comment..."
                                            className="w-full rounded-md border p-2 text-[12px] outline-none focus:border-[#fc6d26]"
                                            style={{
                                              backgroundColor: 'var(--bg-canvas)',
                                              borderColor: 'var(--border-default)',
                                            }}
                                          />
                                          <div className="mt-2 flex justify-end gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() => setInlineCommentTarget(null)}
                                              className="inline-flex h-7 items-center rounded-md border px-2.5 text-[11px]"
                                              style={{ borderColor: 'var(--border-default)' }}
                                            >
                                              Cancel
                                            </button>
                                            <button
                                              type="submit"
                                              disabled={!inlineCommentBody.trim() || postingComment}
                                              className="inline-flex h-7 items-center gap-1 rounded-md bg-[#fc6d26] px-3 text-[11px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
                                            >
                                              <Send className="h-3 w-3" />
                                              <span>Post Comment</span>
                                            </button>
                                          </div>
                                        </form>
                                      )}
                                    </React.Fragment>
                                  );
                                })}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: COMMITS */}
              {detailTab === 'commits' && (
                <div className="flex-1 overflow-y-auto p-5">
                  <div className="mx-auto max-w-[820px] space-y-2">
                    {commits.length === 0 ? (
                      <div className="py-10 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        No commits found in this Merge Request.
                      </div>
                    ) : (
                      commits.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: 'var(--border-default)',
                          }}
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <GitCommitHorizontal className="h-4 w-4 shrink-0 text-[#fc6d26]" />
                            <div className="min-w-0">
                              <div className="truncate text-[12.5px] font-semibold">{c.title}</div>
                              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {c.authorName} · {formatRelativeTime(c.createdAt)}
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className="rounded border px-2 py-0.5 font-mono-code text-[11px]"
                              style={{ borderColor: 'var(--border-default)' }}
                            >
                              {c.shortId}
                            </span>
                            {c.webUrl && (
                              <button
                                type="button"
                                onClick={() => void window.gitlabDesktop.openExternalUrl(c.webUrl!)}
                                className="rounded p-1 hover:bg-[var(--bg-hover)]"
                                title="Open commit in GitLab"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB 4: PIPELINES */}
              {detailTab === 'pipelines' && (
                <div className="flex-1 overflow-y-auto p-5">
                  <div className="mx-auto max-w-[820px] space-y-2">
                    {pipelines.length === 0 ? (
                      <div className="py-10 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        No CI/CD pipelines found for this Merge Request.
                      </div>
                    ) : (
                      pipelines.map((p) => {
                        const Icon =
                          p.status === 'success'
                            ? CheckCircle2
                            : p.status === 'failed'
                              ? XCircle
                              : p.status === 'running'
                                ? Loader2
                                : p.status === 'pending'
                                  ? Clock
                                  : CircleDashed;
                        return (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5"
                            style={{
                              backgroundColor: 'var(--bg-subtle)',
                              borderColor: 'var(--border-default)',
                            }}
                          >
                            <div className="flex items-center gap-2.5">
                              <Icon
                                className={`h-4 w-4 ${getPipelineDotColor(p.status)} ${p.status === 'running' ? 'animate-spin' : ''}`}
                              />
                              <div>
                                <div className="flex items-center gap-2 text-[12.5px] font-semibold">
                                  <span className="font-mono-code">#{p.id}</span>
                                  <span className="capitalize">{p.status}</span>
                                </div>
                                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                  {p.ref} · {p.sha.slice(0, 8)} · {formatRelativeTime(p.updatedAt)}
                                  {p.duration ? ` · ${formatDuration(p.duration)}` : ''}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {activeAccount && activeMrProjectRef && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openProjectPipelines({
                                      instanceId: activeAccount.instanceId,
                                      accountId: activeAccount.id,
                                      projectIdOrPath: activeMr.projectPath || activeMrProjectRef,
                                      projectName:
                                        (activeMr.projectPath || String(activeMrProjectRef))
                                          .split('/')
                                          .pop() || String(activeMrProjectRef),
                                      defaultBranch: activeMr.targetBranch,
                                    })
                                  }
                                  className="inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                                  style={{ borderColor: 'var(--border-default)' }}
                                >
                                  <Rocket className="h-3 w-3 text-[#fc6d26]" />
                                  <span>Inspect in CI/CD</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void window.gitlabDesktop.openExternalUrl(p.webUrl)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
                                style={{ borderColor: 'var(--border-default)' }}
                                title="Open pipeline in GitLab"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Merge Confirmation Modal */}
      {mergeModalOpen && activeMr && (
        <ModalShell
          title={`Merge !${activeMr.iid}`}
          subtitle={`${activeMr.sourceBranch} → ${activeMr.targetBranch}`}
          widthClass="max-w-[480px]"
          onClose={() => setMergeModalOpen(false)}
        >
          <form onSubmit={(e) => void handleMerge(e)} className="space-y-3.5 p-5">
            <div className="space-y-2 text-[12px]">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={mergeSquash}
                  onChange={(e) => setMergeSquash(e.target.checked)}
                  className="accent-[#fc6d26]"
                />
                <span>Squash commits when merge request is accepted</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={mergeRemoveBranch}
                  onChange={(e) => setMergeRemoveBranch(e.target.checked)}
                  className="accent-[#fc6d26]"
                />
                <span>Delete source branch ({activeMr.sourceBranch})</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={mergeWhenPipeline}
                  onChange={(e) => setMergeWhenPipeline(e.target.checked)}
                  className="accent-[#fc6d26]"
                />
                <span>Auto-merge when pipeline succeeds</span>
              </label>
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium">
                Custom Merge Commit Message (optional)
              </label>
              <textarea
                rows={3}
                value={mergeMessage}
                onChange={(e) => setMergeMessage(e.target.value)}
                placeholder="Leave blank to use GitLab default merge commit message..."
                className="w-full rounded-md border p-2 text-[12px] outline-none focus:border-[#fc6d26]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setMergeModalOpen(false)}
                className="inline-flex h-8 items-center rounded-md border px-3 text-[12px]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionBusy}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-600 px-4 text-[12px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-45"
              >
                <GitMerge className="h-3.5 w-3.5" />
                <span>{actionBusy ? 'Merging...' : mergeWhenPipeline ? 'Set Auto-Merge' : 'Confirm Merge'}</span>
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Edit MR Modal */}
      {editModalOpen && activeMr && (
        <ModalShell
          title={`Edit !${activeMr.iid}`}
          widthClass="max-w-[540px]"
          onClose={() => setEditModalOpen(false)}
        >
          <form onSubmit={(e) => void handleSaveEdit(e)} className="space-y-3.5 p-5">
            <div>
              <label className="mb-1 block text-[12px] font-medium">Title *</label>
              <input
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="h-8 w-full rounded-md border px-2.5 text-[12px] outline-none focus:border-[#fc6d26]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
              />
              <div className="mt-1 flex items-center justify-between text-[11px]" style={{ color: 'var(--text-muted)' }}>
                <span>Prefix with "Draft: " to mark as Draft</span>
                <button
                  type="button"
                  onClick={() =>
                    setEditTitle((t) =>
                      /^draft:\s*/i.test(t) ? t.replace(/^draft:\s*/i, '') : `Draft: ${t}`
                    )
                  }
                  className="text-[#fc6d26] hover:underline"
                >
                  {/^draft:\s*/i.test(editTitle) ? 'Mark as Ready' : 'Mark as Draft'}
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium">Description</label>
              <textarea
                rows={6}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full rounded-md border p-2.5 text-[12px] outline-none focus:border-[#fc6d26]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
              />
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium">Labels (comma-separated)</label>
              <input
                value={editLabels}
                onChange={(e) => setEditLabels(e.target.value)}
                placeholder="bug, frontend, priority::high"
                className="h-8 w-full rounded-md border px-2.5 text-[12px] outline-none focus:border-[#fc6d26]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="inline-flex h-8 items-center rounded-md border px-3 text-[12px]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!editTitle.trim() || actionBusy}
                className="inline-flex h-8 items-center rounded-md bg-[#fc6d26] px-4 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
              >
                {actionBusy ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
};
