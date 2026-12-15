import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Code2,
  Columns2,
  ExternalLink,
  FileCode2,
  FolderOpen,
  GitPullRequest,
  Globe,
  RotateCcw,
  Rows2,
  Terminal,
  UserCheck,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { buildHunkPatch, buildSplitRows, parseUnifiedDiff } from '../utils/diffParser';
import type { FileDiffResult } from '../types';

interface DiffContentProps {
  diff: FileDiffResult | null;
  loading?: boolean;
  readOnly?: boolean;
  onDiscardHunk?: (patch: string) => void;
}

export const DiffTable: React.FC<DiffContentProps> = ({
  diff,
  loading,
  readOnly = false,
  onDiscardHunk,
}) => {
  const { config, updateSettings } = useAppStore();
  const diffMode = config?.settings.diffMode ?? 'unified';

  const parsed = useMemo(() => (diff ? parseUnifiedDiff(diff.rawDiff) : null), [diff]);

  if (loading) {
    return (
      <div className="flex flex-1 items-center justify-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
        Loading diff...
      </div>
    );
  }

  if (!diff) return null;

  if (diff.isTooLarge) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        <div className="text-[14px] font-semibold">Diff too large to render</div>
        <div className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
          {diff.path} exceeds the inline diff size limit (1.5 MB).
        </div>
      </div>
    );
  }

  if (diff.isBinary) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        <div className="text-[14px] font-semibold">Binary file changed</div>
        <div className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
          {diff.path} is a binary file and cannot be displayed as text diff.
        </div>
      </div>
    );
  }

  if (!parsed || parsed.hunks.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        <div className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
          No textual changes to display for {diff.path} (empty file or mode/rename-only change).
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Diff toolbar */}
      <div
        className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-default)',
        }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="font-mono-code truncate text-[12px] font-semibold">{diff.path}</span>
          <span className="flex shrink-0 items-center gap-1.5 font-mono-code text-[11px]">
            <span className="text-emerald-600 dark:text-emerald-400">+{parsed.additions}</span>
            <span className="text-rose-600 dark:text-rose-400">-{parsed.deletions}</span>
          </span>
        </div>

        <div
          className="inline-flex h-7 shrink-0 items-center gap-0.5 rounded-md border p-0.5"
          style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)' }}
        >
          <button
            type="button"
            onClick={() => void updateSettings({ diffMode: 'unified' })}
            className={`inline-flex h-full items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors ${
              diffMode === 'unified'
                ? 'bg-[#fc6d26] text-white'
                : 'hover:bg-[var(--bg-hover)]'
            }`}
            title="Unified diff view"
          >
            <Rows2 className="h-3.5 w-3.5" />
            <span>Unified</span>
          </button>
          <button
            type="button"
            onClick={() => void updateSettings({ diffMode: 'split' })}
            className={`inline-flex h-full items-center gap-1 rounded px-2 text-[11px] font-medium transition-colors ${
              diffMode === 'split'
                ? 'bg-[#fc6d26] text-white'
                : 'hover:bg-[var(--bg-hover)]'
            }`}
            title="Side-by-side split diff view"
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>Split</span>
          </button>
        </div>
      </div>

      {/* Hunks */}
      <div className="flex-1 overflow-auto font-mono-code text-[12px] leading-[1.45] select-text">
        {parsed.hunks.map((hunk, hunkIdx) => (
          <div key={`${hunk.header}-${hunkIdx}`} className="border-b" style={{ borderColor: 'var(--border-muted)' }}>
            {/* Hunk Header */}
            <div
              className="sticky top-0 z-10 flex items-center justify-between px-3 py-1 text-[11px]"
              style={{
                backgroundColor: 'var(--diff-hunk-bg)',
                color: 'var(--diff-hunk-text)',
              }}
            >
              <span className="truncate">{hunk.header}</span>
              {!readOnly && !diff.isNew && onDiscardHunk && (
                <button
                  type="button"
                  onClick={() => onDiscardHunk(buildHunkPatch(parsed, hunkIdx))}
                  className="ml-2 flex shrink-0 items-center gap-1 rounded border border-current/30 px-1.5 py-0.5 text-[10px] font-medium opacity-80 transition-opacity hover:opacity-100"
                  title="Discard this hunk"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>Discard hunk</span>
                </button>
              )}
            </div>

            {diffMode === 'unified' ? (
              <table className="w-full border-collapse">
                <tbody>
                  {hunk.lines.map((line, i) => {
                    const bg =
                      line.type === 'add'
                        ? 'var(--diff-add-bg)'
                        : line.type === 'delete'
                          ? 'var(--diff-del-bg)'
                          : 'transparent';
                    const gutterBg =
                      line.type === 'add'
                        ? 'var(--diff-add-gutter)'
                        : line.type === 'delete'
                          ? 'var(--diff-del-gutter)'
                          : 'transparent';
                    const prefix =
                      line.type === 'add' ? '+' : line.type === 'delete' ? '-' : ' ';
                    return (
                      <tr key={i} style={{ backgroundColor: bg }}>
                        <td
                          className="w-[46px] select-none border-r px-2 text-right text-[11px]"
                          style={{
                            backgroundColor: gutterBg,
                            borderColor: 'var(--border-muted)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {line.oldLineNumber ?? ''}
                        </td>
                        <td
                          className="w-[46px] select-none border-r px-2 text-right text-[11px]"
                          style={{
                            backgroundColor: gutterBg,
                            borderColor: 'var(--border-muted)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {line.newLineNumber ?? ''}
                        </td>
                        <td
                          className="w-[18px] select-none pl-2 text-center font-bold"
                          style={{
                            color:
                              line.type === 'add'
                                ? 'var(--diff-add-text)'
                                : line.type === 'delete'
                                  ? 'var(--diff-del-text)'
                                  : 'var(--text-muted)',
                          }}
                        >
                          {prefix}
                        </td>
                        <td className="whitespace-pre pr-4">{line.content}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <table className="w-full table-fixed border-collapse">
                <tbody>
                  {buildSplitRows(hunk).map((row, i) => (
                    <tr key={i}>
                      {/* Left (Old) */}
                      <td
                        className="w-[44px] select-none border-r px-1.5 text-right text-[11px]"
                        style={{
                          backgroundColor:
                            row.left?.type === 'delete'
                              ? 'var(--diff-del-gutter)'
                              : 'transparent',
                          borderColor: 'var(--border-muted)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {row.left?.oldLineNumber ?? ''}
                      </td>
                      <td
                        className="w-1/2 overflow-x-hidden whitespace-pre-wrap break-all border-r px-2"
                        style={{
                          backgroundColor:
                            row.left?.type === 'delete'
                              ? 'var(--diff-del-bg)'
                              : 'transparent',
                          borderColor: 'var(--border-default)',
                        }}
                      >
                        {row.left ? row.left.content : ''}
                      </td>

                      {/* Right (New) */}
                      <td
                        className="w-[44px] select-none border-r px-1.5 text-right text-[11px]"
                        style={{
                          backgroundColor:
                            row.right?.type === 'add'
                              ? 'var(--diff-add-gutter)'
                              : 'transparent',
                          borderColor: 'var(--border-muted)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {row.right?.newLineNumber ?? ''}
                      </td>
                      <td
                        className="w-1/2 overflow-x-hidden whitespace-pre-wrap break-all px-2"
                        style={{
                          backgroundColor:
                            row.right?.type === 'add' ? 'var(--diff-add-bg)' : 'transparent',
                        }}
                      >
                        {row.right ? row.right.content : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export const DiffViewer: React.FC = () => {
  const {
    config,
    status,
    currentDiff,
    loadingDiff,
    selectedFilePath,
    refreshRepo,
    pushToast,
    setActiveModal,
  } = useAppStore();

  const activeRepo = config?.repositories.find((r) => r.id === config.activeRepositoryId) ?? null;
  const repoInstance = activeRepo?.instanceId
    ? config?.instances.find((i) => i.id === activeRepo.instanceId)
    : null;
  const repoAccount = activeRepo?.accountId
    ? config?.accounts.find((a) => a.id === activeRepo.accountId)
    : null;

  const handleDiscardHunk = async (patch: string) => {
    if (!activeRepo || !patch) return;
    if (config?.settings.confirmDiscardChanges) {
      if (!window.confirm('Discard changes in this hunk? This cannot be undone.')) return;
    }
    const res = await window.gitlabDesktop.discardPatch(activeRepo.id, patch);
    if (!res.ok) {
      pushToast('error', res.error || 'Could not discard hunk');
      return;
    }
    pushToast('info', 'Discarded hunk');
    await refreshRepo();
  };

  if (selectedFilePath && (currentDiff || loadingDiff)) {
    return (
      <main className="flex flex-1 flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-canvas)' }}>
        <DiffTable
          diff={currentDiff}
          loading={loadingDiff}
          onDiscardHunk={(patch) => void handleDiscardHunk(patch)}
        />
      </main>
    );
  }

  // Zero-state dashboard (GitHub Desktop-style "No local changes")
  const gitlabProjectUrl =
    repoInstance && activeRepo?.projectPath
      ? `${repoInstance.baseUrl}/${activeRepo.projectPath}`
      : null;

  return (
    <main
      className="flex flex-1 flex-col items-center justify-center overflow-y-auto p-8"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      <div className="w-full max-w-[540px] space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              <h2 className="text-[20px] font-semibold">No local changes</h2>
            </div>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              There are no uncommitted changes in{' '}
              <span className="font-semibold text-[var(--text-primary)]">{activeRepo?.name}</span>{' '}
              on branch{' '}
              <code className="font-mono-code rounded bg-black/5 px-1.5 py-0.5 text-[12px] dark:bg-white/10">
                {status?.branch}
              </code>
              .
            </p>
          </div>
        </div>

        {/* Bound GitLab Domain & Account Card */}
        <div
          className="flex items-center justify-between gap-3 rounded-lg border p-3.5"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-default)',
          }}
        >
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
              style={{
                backgroundColor: repoInstance ? `${repoInstance.color}22` : 'var(--bg-hover)',
                color: repoInstance?.color ?? 'var(--text-secondary)',
              }}
            >
              <Globe className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[12px] font-semibold">
                {repoInstance ? `${repoInstance.name} (${repoInstance.host})` : 'Local Repository'}
              </div>
              <div className="truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {repoAccount
                  ? `Authenticating as @${repoAccount.username} (${repoAccount.email})`
                  : 'No GitLab account bound — bind one to push, pull & view Merge Requests'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveModal('repoAccount')}
            className="flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <UserCheck className="h-3.5 w-3.5 text-[#fc6d26]" />
            <span>Switch Account</span>
          </button>
        </div>

        {/* Action Cards */}
        <div className="grid gap-2.5">
          <div
            className="flex items-center justify-between rounded-lg border p-3.5 transition-colors hover:bg-[var(--bg-subtle)]"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div className="flex items-center gap-3">
              <Code2 className="h-5 w-5 text-sky-500" />
              <div>
                <div className="text-[13px] font-semibold">Open in your external editor</div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Launch {config?.settings.externalEditor.toUpperCase()} in this repository
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!activeRepo) return;
                const res = await window.gitlabDesktop.openInEditor(activeRepo.path);
                if (!res.ok) pushToast('error', res.error || 'Could not open editor');
              }}
              className="rounded-md border px-3 py-1.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-default)' }}
            >
              Open Editor
            </button>
          </div>

          <div
            className="flex items-center justify-between rounded-lg border p-3.5 transition-colors hover:bg-[var(--bg-subtle)]"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div className="flex items-center gap-3">
              <FolderOpen className="h-5 w-5 text-amber-500" />
              <div>
                <div className="text-[13px] font-semibold">View files on disk or in terminal</div>
                <div className="truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {activeRepo?.path}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => activeRepo && void window.gitlabDesktop.openInFinder(activeRepo.path)}
                className="inline-flex h-8 items-center rounded-md border px-2.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                Show Files
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!activeRepo) return;
                  const res = await window.gitlabDesktop.openInTerminal(activeRepo.path);
                  if (!res.ok) pushToast('error', res.error || 'Could not open terminal');
                }}
                className="inline-flex h-8 items-center gap-1 rounded-md border px-2.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                <Terminal className="h-3.5 w-3.5" />
                <span>Terminal</span>
              </button>
            </div>
          </div>

          <div
            className="flex items-center justify-between rounded-lg border p-3.5 transition-colors hover:bg-[var(--bg-subtle)]"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <div className="flex items-center gap-3">
              <GitPullRequest className="h-5 w-5 text-[#fc6d26]" />
              <div>
                <div className="text-[13px] font-semibold">GitLab Merge Request & Web</div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {gitlabProjectUrl
                    ? `Open or create an MR on ${repoInstance?.host}`
                    : 'Link this repo to a GitLab deployment to open Merge Requests'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveModal('createMR')}
                className="inline-flex h-8 items-center rounded-md bg-[#fc6d26] px-3 text-[12px] font-medium text-white transition-colors hover:bg-[#e24329]"
              >
                Create MR
              </button>
              {gitlabProjectUrl && (
                <button
                  type="button"
                  onClick={() => void window.gitlabDesktop.openExternalUrl(gitlabProjectUrl)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: 'var(--border-default)' }}
                  title={`Open on ${repoInstance?.host}`}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
};
