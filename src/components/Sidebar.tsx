import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  EyeOff,
  FileCode2,
  FolderOpen,
  GitCommitHorizontal,
  History,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import {
  formatRelativeTime,
  getStatusBadge,
  splitFilePath,
} from '../utils/format';
import { UserAvatar } from './UserAvatar';
import type { GitCommit, WorkingTreeFile } from '../types';

export const Sidebar: React.FC = () => {
  const {
    config,
    status,
    commits,
    stashes,
    sidebarTab,
    setSidebarTab,
    selectedFilePath,
    checkedFiles,
    selectFile,
    toggleFileChecked,
    toggleAllFilesChecked,
    selectedCommitSha,
    selectCommit,
    commit,
    undoLastCommit,
    justCommitted,
    refreshRepo,
    pushToast,
    setActiveModal,
  } = useAppStore();

  const [fileFilter, setFileFilter] = useState('');
  const [historyFilter, setHistoryFilter] = useState('');
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [amend, setAmend] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [stashesOpen, setStashesOpen] = useState(false);

  const [fileMenu, setFileMenu] = useState<{ x: number; y: number; file: WorkingTreeFile } | null>(
    null
  );
  const [commitMenu, setCommitMenu] = useState<{ x: number; y: number; commit: GitCommit } | null>(
    null
  );

  const activeRepo = config?.repositories.find((r) => r.id === config.activeRepositoryId) ?? null;
  const repoInstance = activeRepo?.instanceId
    ? config?.instances.find((i) => i.id === activeRepo.instanceId)
    : null;
  const repoAccount = activeRepo?.accountId
    ? config?.accounts.find((a) => a.id === activeRepo.accountId)
    : null;

  const files = status?.files ?? [];
  const filteredFiles = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    return q ? files.filter((f) => f.path.toLowerCase().includes(q)) : files;
  }, [files, fileFilter]);

  const filteredCommits = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return commits;
    return commits.filter(
      (c) =>
        c.subject.toLowerCase().includes(q) ||
        c.authorName.toLowerCase().includes(q) ||
        c.shortSha.toLowerCase().includes(q)
    );
  }, [commits, historyFilter]);

  const checkedCount = useMemo(
    () => files.filter((f) => checkedFiles[f.path]).length,
    [files, checkedFiles]
  );
  const allChecked = files.length > 0 && checkedCount === files.length;

  const handleCommitSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!summary.trim() || committing) return;
    setCommitting(true);
    const ok = await commit(summary, description, amend);
    setCommitting(false);
    if (ok) {
      setSummary('');
      setDescription('');
      setAmend(false);
    }
  };

  const handleStashAll = async () => {
    if (!activeRepo || files.length === 0) return;
    const res = await window.gitlabDesktop.stashChanges(activeRepo.id);
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to stash changes');
      return;
    }
    pushToast('success', 'Stashed local changes');
    setStashesOpen(true);
    await refreshRepo();
  };

  const handleDiscardFile = async (file: WorkingTreeFile) => {
    if (!activeRepo) return;
    if (config?.settings.confirmDiscardChanges) {
      const confirmed = window.confirm(
        `Discard all local changes to "${file.path}"? This cannot be undone.`
      );
      if (!confirmed) return;
    }
    const res = await window.gitlabDesktop.discardFiles(activeRepo.id, [file.path]);
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to discard changes');
      return;
    }
    pushToast('info', `Discarded changes in ${file.path}`);
    await refreshRepo();
  };

  const handleIgnoreFile = async (file: WorkingTreeFile) => {
    if (!activeRepo) return;
    const res = await window.gitlabDesktop.addToGitignore(activeRepo.id, file.path);
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to update .gitignore');
      return;
    }
    pushToast('info', `Added "${file.path}" to .gitignore`);
    await refreshRepo();
  };

  const authorName = status?.gitUserName || repoAccount?.name || 'Git User';
  const authorEmail = status?.gitUserEmail || repoAccount?.email || 'No email configured';
  const identityMismatch =
    repoAccount &&
    status?.gitUserEmail &&
    repoAccount.email.toLowerCase() !== status.gitUserEmail.toLowerCase();

  return (
    <aside
      className="relative flex w-[310px] shrink-0 flex-col border-r"
      style={{
        backgroundColor: 'var(--bg-subtle)',
        borderColor: 'var(--border-default)',
      }}
      onClick={() => {
        if (fileMenu) setFileMenu(null);
        if (commitMenu) setCommitMenu(null);
      }}
    >
      {/* Changes | History Tabs */}
      <div
        className="grid shrink-0 grid-cols-2 border-b text-[12px] font-semibold"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-default)',
        }}
      >
        <button
          type="button"
          onClick={() => setSidebarTab('changes')}
          className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${
            sidebarTab === 'changes'
              ? 'border-[#fc6d26] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <span>Changes</span>
          <span
            className="rounded-full px-1.5 py-[0.5px] text-[10px] font-semibold"
            style={{
              backgroundColor:
                files.length > 0 ? 'var(--accent-soft)' : 'var(--bg-hover)',
              color: files.length > 0 ? 'var(--accent)' : 'var(--text-secondary)',
            }}
          >
            {files.length}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setSidebarTab('history')}
          className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${
            sidebarTab === 'history'
              ? 'border-[#fc6d26] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          <span>History</span>
        </button>
      </div>

      {/* CHANGES TAB */}
      {sidebarTab === 'changes' ? (
        <>
          {/* File selection header & filter */}
          <div
            className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2"
            style={{ borderColor: 'var(--border-muted)' }}
          >
            <label className="flex cursor-pointer items-center gap-2 text-[12px] font-medium">
              <input
                type="checkbox"
                checked={allChecked}
                disabled={files.length === 0}
                onChange={(e) => toggleAllFilesChecked(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
              />
              <span>
                {files.length === 0
                  ? '0 changed files'
                  : `${checkedCount}/${files.length} changed file${files.length === 1 ? '' : 's'}`}
              </span>
            </label>
            {files.length > 0 && (
              <button
                type="button"
                onClick={() => void handleStashAll()}
                className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
                title="Stash all local changes"
              >
                <Archive className="h-3.5 w-3.5" />
                <span>Stash</span>
              </button>
            )}
          </div>

          {files.length > 5 && (
            <div className="border-b px-2.5 py-1.5" style={{ borderColor: 'var(--border-muted)' }}>
              <div
                className="flex items-center gap-1.5 rounded border px-2 py-1"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-default)',
                }}
              >
                <Search className="h-3 w-3 opacity-50" />
                <input
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  placeholder="Filter changed files..."
                  className="w-full bg-transparent text-[11px] outline-none"
                />
              </div>
            </div>
          )}

          {/* Stashes collapsible bar */}
          {stashes.length > 0 && (
            <div className="shrink-0 border-b" style={{ borderColor: 'var(--border-muted)' }}>
              <button
                type="button"
                onClick={() => setStashesOpen((o) => !o)}
                className="flex w-full items-center justify-between px-3 py-1.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span className="flex items-center gap-1.5">
                  {stashesOpen ? (
                    <ChevronDown className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5" />
                  )}
                  <Archive className="h-3.5 w-3.5 text-[#fc6d26]" />
                  <span>Stashed Changes ({stashes.length})</span>
                </span>
              </button>
              {stashesOpen && activeRepo && (
                <div className="max-h-[140px] space-y-1 overflow-y-auto px-2 pb-2">
                  {stashes.map((st) => (
                    <div
                      key={st.ref}
                      className="flex items-center justify-between gap-2 rounded border px-2 py-1.5 text-[11px]"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-default)',
                      }}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">{st.message}</div>
                        <div style={{ color: 'var(--text-muted)' }}>
                          {st.ref} · {formatRelativeTime(st.date)}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await window.gitlabDesktop.applyStash(activeRepo.id, st.index, true);
                            if (r.ok) {
                              pushToast('success', `Restored ${st.ref}`);
                              await refreshRepo();
                            } else {
                              pushToast('error', r.error || 'Failed to restore stash');
                            }
                          }}
                          className="rounded p-1 hover:bg-emerald-500/15 hover:text-emerald-500"
                          title="Pop (restore & drop) stash"
                        >
                          <ArchiveRestore className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await window.gitlabDesktop.dropStash(activeRepo.id, st.index);
                            if (r.ok) {
                              pushToast('info', `Dropped ${st.ref}`);
                              await refreshRepo({ silent: true });
                            }
                          }}
                          className="rounded p-1 hover:bg-rose-500/15 hover:text-rose-500"
                          title="Drop stash"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Changed files list */}
          <div className="flex-1 overflow-y-auto">
            {filteredFiles.length === 0 ? (
              <div
                className="flex h-full flex-col items-center justify-center px-6 text-center"
                style={{ color: 'var(--text-muted)' }}
              >
                <p className="text-[12px]">Working tree is clean</p>
              </div>
            ) : (
              filteredFiles.map((file) => {
                const badge = getStatusBadge(file.status);
                const isSelected = selectedFilePath === file.path;
                const { dir, file: fileName } = splitFilePath(file.path);
                return (
                  <div
                    key={file.path}
                    onClick={() => void selectFile(file.path)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setFileMenu({ x: e.clientX, y: e.clientY, file });
                    }}
                    className="flex cursor-pointer items-center justify-between gap-2 border-b px-3 py-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: 'var(--border-muted)',
                      backgroundColor: isSelected ? 'var(--bg-active)' : undefined,
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={Boolean(checkedFiles[file.path])}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => toggleFileChecked(file.path)}
                        className="h-3.5 w-3.5 shrink-0 rounded accent-[#fc6d26]"
                      />
                      <div className="min-w-0 truncate text-[12px]" title={file.path}>
                        {dir && <span style={{ color: 'var(--text-muted)' }}>{dir}</span>}
                        <span className="font-medium">{fileName}</span>
                      </div>
                    </div>
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${badge.className}`}
                      title={badge.label}
                    >
                      {badge.letter}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {/* Undo Last Commit Toast Bar (GitHub Desktop iconic UX) */}
          {justCommitted && (
            <div
              className="flex shrink-0 items-center justify-between gap-2 border-t px-3 py-2"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-default)',
              }}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold">Committed just now</div>
                <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {justCommitted.summary}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void undoLastCommit()}
                className="flex shrink-0 items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                <Undo2 className="h-3 w-3" />
                <span>Undo</span>
              </button>
            </div>
          )}

          {/* Commit Box */}
          <form
            onSubmit={(e) => void handleCommitSubmit(e)}
            className="shrink-0 space-y-2 border-t p-3"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-default)',
            }}
          >
            {/* Author Row */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setActiveModal('repoAccount')}
                className="flex min-w-0 items-center gap-2 rounded py-0.5 text-left transition-colors hover:opacity-80"
                title="Click to change repository GitLab account or git commit author"
              >
                <UserAvatar
                  src={repoAccount?.avatarUrl}
                  name={authorName}
                  color={repoInstance?.color ?? '#6e7681'}
                  sizeClass="h-6 w-6"
                  textClass="text-[10px]"
                />
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-semibold leading-tight">
                    {authorName}
                  </div>
                  <div
                    className="truncate text-[10px] leading-tight"
                    style={{ color: identityMismatch ? '#f59e0b' : 'var(--text-muted)' }}
                  >
                    {authorEmail}
                    {identityMismatch ? ' (differs from account)' : ''}
                  </div>
                </div>
              </button>
              <span
                className="shrink-0 text-[10px]"
                style={{
                  color: summary.length > 72 ? '#f43f5e' : 'var(--text-muted)',
                }}
              >
                {summary.length > 0 ? `${summary.length}` : ''}
              </span>
            </div>

            <input
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  void handleCommitSubmit();
                }
              }}
              placeholder="Summary (required)"
              className="w-full rounded-md border px-2.5 py-1.5 text-[12px] outline-none focus:border-[#fc6d26]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
              }}
            />

            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  void handleCommitSubmit();
                }
              }}
              rows={3}
              placeholder="Description (optional)"
              className="w-full resize-none rounded-md border px-2.5 py-1.5 text-[12px] outline-none focus:border-[#fc6d26]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
              }}
            />

            <div className="flex items-center justify-between">
              <label
                className="flex cursor-pointer items-center gap-1.5 text-[11px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <input
                  type="checkbox"
                  checked={amend}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setAmend(next);
                    if (next && !summary && status?.lastCommitSummary) {
                      setSummary(status.lastCommitSummary);
                    }
                  }}
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>Amend last commit</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={!summary.trim() || (!amend && checkedCount === 0) || committing}
              className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#fc6d26] px-3 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-[#e24329] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <GitCommitHorizontal className="h-4 w-4" />
              <span className="truncate">
                {committing
                  ? 'Committing...'
                  : amend
                    ? `Amend commit on ${status?.branch ?? 'HEAD'}`
                    : `Commit to ${status?.branch ?? 'HEAD'}`}
              </span>
            </button>
          </form>
        </>
      ) : (
        /* HISTORY TAB */
        <>
          <div className="shrink-0 border-b p-2" style={{ borderColor: 'var(--border-muted)' }}>
            <div
              className="flex items-center gap-1.5 rounded-md border px-2 py-1"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-default)',
              }}
            >
              <Search className="h-3.5 w-3.5 opacity-50" />
              <input
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value)}
                placeholder="Filter commits by message, author, SHA..."
                className="w-full bg-transparent text-[12px] outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {filteredCommits.length === 0 ? (
              <div className="p-6 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                No commits yet.
              </div>
            ) : (
              filteredCommits.map((c) => {
                const isSelected = selectedCommitSha === c.sha;
                return (
                  <div
                    key={c.sha}
                    onClick={() => void selectCommit(c.sha)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setCommitMenu({ x: e.clientX, y: e.clientY, commit: c });
                    }}
                    className="cursor-pointer border-b px-3 py-2.5 transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      borderColor: 'var(--border-muted)',
                      backgroundColor: isSelected ? 'var(--bg-active)' : undefined,
                    }}
                  >
                    <div className="truncate text-[12px] font-semibold leading-snug">
                      {c.subject}
                    </div>
                    <div
                      className="mt-1 flex items-center justify-between gap-2 text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <span className="truncate">{c.authorName}</span>
                      <span className="shrink-0">
                        <span className="font-mono-code mr-1.5">{c.shortSha}</span>
                        {formatRelativeTime(c.date)}
                      </span>
                    </div>
                    {c.refs.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {c.refs.slice(0, 3).map((ref) => (
                          <span
                            key={ref}
                            className="rounded px-1.5 py-[0.5px] text-[10px] font-medium"
                            style={{
                              backgroundColor: ref.includes('HEAD')
                                ? 'var(--accent-soft)'
                                : 'var(--bg-hover)',
                              color: ref.includes('HEAD') ? 'var(--accent)' : 'var(--text-secondary)',
                            }}
                          >
                            {ref}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* File Context Menu */}
      {fileMenu && activeRepo && (
        <div
          className="fixed z-50 w-[200px] overflow-hidden rounded-lg border py-1 text-[12px] shadow-xl"
          style={{
            left: fileMenu.x,
            top: fileMenu.y,
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-default)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              void handleDiscardFile(fileMenu.file);
              setFileMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-rose-500 hover:bg-rose-500/10"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Discard changes...</span>
          </button>
          <div className="my-1 border-t" style={{ borderColor: 'var(--border-muted)' }} />
          <button
            type="button"
            onClick={() => {
              void window.gitlabDesktop.openInEditor(`${activeRepo.path}/${fileMenu.file.path}`);
              setFileMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
          >
            <FileCode2 className="h-3.5 w-3.5 opacity-70" />
            <span>Open in External Editor</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void window.gitlabDesktop.openInFinder(`${activeRepo.path}/${fileMenu.file.path}`);
              setFileMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
          >
            <FolderOpen className="h-3.5 w-3.5 opacity-70" />
            <span>Reveal in File Manager</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(fileMenu.file.path);
              pushToast('info', 'Copied relative file path');
              setFileMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
          >
            <Copy className="h-3.5 w-3.5 opacity-70" />
            <span>Copy Relative Path</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void handleIgnoreFile(fileMenu.file);
              setFileMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
          >
            <EyeOff className="h-3.5 w-3.5 opacity-70" />
            <span>Ignore File (.gitignore)</span>
          </button>
        </div>
      )}

      {/* Commit Context Menu */}
      {commitMenu && activeRepo && (
        <div
          className="fixed z-50 w-[200px] overflow-hidden rounded-lg border py-1 text-[12px] shadow-xl"
          style={{
            left: commitMenu.x,
            top: commitMenu.y,
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-default)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(commitMenu.commit.sha);
              pushToast('info', `Copied SHA ${commitMenu.commit.shortSha}`);
              setCommitMenu(null);
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
          >
            <Copy className="h-3.5 w-3.5 opacity-70" />
            <span>Copy Commit SHA</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              setCommitMenu(null);
              const r = await window.gitlabDesktop.revertCommit(activeRepo.id, commitMenu.commit.sha);
              if (r.ok) {
                pushToast('success', `Reverted commit ${commitMenu.commit.shortSha}`);
                await refreshRepo();
              } else {
                pushToast('error', r.error || 'Revert failed');
              }
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
          >
            <RotateCcw className="h-3.5 w-3.5 opacity-70" />
            <span>Revert Commit</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              setCommitMenu(null);
              const r = await window.gitlabDesktop.cherryPickCommit(activeRepo.id, commitMenu.commit.sha);
              if (r.ok) {
                pushToast('success', `Cherry-picked ${commitMenu.commit.shortSha}`);
                await refreshRepo();
              } else {
                pushToast('error', r.error || 'Cherry-pick failed');
              }
            }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
          >
            <GitCommitHorizontal className="h-3.5 w-3.5 opacity-70" />
            <span>Cherry-Pick Commit</span>
          </button>
          {repoInstance && activeRepo.projectPath && (
            <button
              type="button"
              onClick={() => {
                void window.gitlabDesktop.openExternalUrl(
                  `${repoInstance.baseUrl}/${activeRepo.projectPath}/-/commit/${commitMenu.commit.sha}`
                );
                setCommitMenu(null);
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-hover)]"
            >
              <ExternalLink className="h-3.5 w-3.5 opacity-70" />
              <span>View on {repoInstance.name}</span>
            </button>
          )}
        </div>
      )}
    </aside>
  );
};
