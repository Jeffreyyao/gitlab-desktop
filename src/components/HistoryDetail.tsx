import React from 'react';
import { Copy, ExternalLink, FileDiff, GitCommitHorizontal } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { formatRelativeTime, getInitials, getStatusBadge, splitFilePath } from '../utils/format';
import { DiffTable } from './DiffViewer';

export const HistoryDetail: React.FC = () => {
  const {
    config,
    commitDetail,
    selectedCommitFile,
    commitFileDiff,
    loadingCommitDetail,
    selectCommitFile,
    pushToast,
  } = useAppStore();

  const activeRepo = config?.repositories.find((r) => r.id === config.activeRepositoryId) ?? null;
  const repoInstance = activeRepo?.instanceId
    ? config?.instances.find((i) => i.id === activeRepo.instanceId)
    : null;

  if (loadingCommitDetail) {
    return (
      <main
        className="flex flex-1 items-center justify-center text-[13px]"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-muted)' }}
      >
        Loading commit details...
      </main>
    );
  }

  if (!commitDetail) {
    return (
      <main
        className="flex flex-1 flex-col items-center justify-center gap-2 text-[13px]"
        style={{ backgroundColor: 'var(--bg-canvas)', color: 'var(--text-muted)' }}
      >
        <GitCommitHorizontal className="h-8 w-8 opacity-40" />
        <span>Select a commit from the history list to inspect its changes.</span>
      </main>
    );
  }

  const { commit, files, totalAdditions, totalDeletions } = commitDetail;

  return (
    <main className="flex flex-1 flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-canvas)' }}>
      {/* Commit Summary Header */}
      <div
        className="shrink-0 border-b px-5 py-3.5"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-default)',
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold leading-snug">{commit.subject}</h2>
            {commit.body && (
              <pre
                className="mt-1.5 whitespace-pre-wrap font-sans text-[12px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                {commit.body}
              </pre>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(commit.sha);
                pushToast('info', `Copied ${commit.shortSha}`);
              }}
              className="flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono-code text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-default)' }}
              title="Copy full SHA"
            >
              <Copy className="h-3 w-3 opacity-70" />
              <span>{commit.shortSha}</span>
            </button>
            {repoInstance && activeRepo?.projectPath && (
              <button
                type="button"
                onClick={() =>
                  void window.gitlabDesktop.openExternalUrl(
                    `${repoInstance.baseUrl}/${activeRepo.projectPath}/-/commit/${commit.sha}`
                  )
                }
                className="flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                <ExternalLink className="h-3 w-3" />
                <span>View on GitLab</span>
              </button>
            )}
          </div>
        </div>

        <div
          className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <span className="flex items-center gap-1.5">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#fc6d26]/20 text-[9px] font-bold text-[#fc6d26]">
              {getInitials(commit.authorName)}
            </span>
            <span className="font-medium text-[var(--text-primary)]">{commit.authorName}</span>
            <span>&lt;{commit.authorEmail}&gt;</span>
          </span>
          <span>·</span>
          <span>{formatRelativeTime(commit.date)}</span>
          <span>·</span>
          <span className="flex items-center gap-1">
            <FileDiff className="h-3.5 w-3.5" />
            <span>
              {files.length} changed file{files.length === 1 ? '' : 's'}
            </span>
          </span>
          <span className="font-mono-code text-emerald-600 dark:text-emerald-400">
            +{totalAdditions}
          </span>
          <span className="font-mono-code text-rose-600 dark:text-rose-400">
            -{totalDeletions}
          </span>
        </div>
      </div>

      {/* Commit Files List + Selected File Diff */}
      <div className="flex flex-1 overflow-hidden">
        <div
          className="w-[240px] shrink-0 overflow-y-auto border-r"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-default)',
          }}
        >
          {files.map((f) => {
            const badge = getStatusBadge(f.status);
            const { dir, file } = splitFilePath(f.path);
            const isSelected = selectedCommitFile === f.path;
            return (
              <div
                key={f.path}
                onClick={() => void selectCommitFile(f.path)}
                className="flex cursor-pointer items-center justify-between gap-2 border-b px-3 py-2 text-[12px] transition-colors hover:bg-[var(--bg-hover)]"
                style={{
                  borderColor: 'var(--border-muted)',
                  backgroundColor: isSelected ? 'var(--bg-active)' : undefined,
                }}
              >
                <div className="min-w-0 truncate" title={f.path}>
                  {dir && <span style={{ color: 'var(--text-muted)' }}>{dir}</span>}
                  <span className="font-medium">{file}</span>
                </div>
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${badge.className}`}
                >
                  {badge.letter}
                </span>
              </div>
            );
          })}
        </div>

        <DiffTable diff={commitFileDiff} readOnly />
      </div>
    </main>
  );
};
