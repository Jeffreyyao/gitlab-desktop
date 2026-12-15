import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CircleDashed,
  Clock,
  ExternalLink,
  Loader2,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { formatDuration, formatRelativeTime } from '../utils/format';

function getPipelineVisual(status: string) {
  switch (status) {
    case 'success':
      return { icon: CheckCircle2, color: 'text-emerald-400', label: 'Passed' };
    case 'failed':
      return { icon: XCircle, color: 'text-rose-400', label: 'Failed' };
    case 'running':
      return { icon: Loader2, color: 'text-sky-400', spin: true, label: 'Running' };
    case 'pending':
    case 'preparing':
    case 'created':
      return { icon: Clock, color: 'text-amber-400', label: 'Pending' };
    default:
      return { icon: CircleDashed, color: 'text-zinc-400', label: status };
  }
}

const ACTIVE_PIPELINE_STATUSES = new Set([
  'running',
  'pending',
  'preparing',
  'created',
  'waiting_for_resource',
]);

export const PipelineBar: React.FC = () => {
  const { config, status, latestPipeline, pipelineJobs, openProjectPipelines, refreshGitLabData } =
    useAppStore();
  const [open, setOpen] = useState(false);

  const isActive = Boolean(latestPipeline && ACTIVE_PIPELINE_STATUSES.has(latestPipeline.status));
  const autoRefresh = config?.settings.pipelineAutoRefresh ?? true;

  // Poll active repo pipeline every 5s while running/pending so the top-bar CI pill updates live
  useEffect(() => {
    if (!isActive || !autoRefresh) return;
    const timer = setInterval(() => {
      void refreshGitLabData();
    }, 5000);
    return () => clearInterval(timer);
  }, [isActive, autoRefresh, refreshGitLabData]);

  if (!latestPipeline) return null;

  const activeRepo = config?.repositories.find((r) => r.id === config.activeRepositoryId) ?? null;

  const vis = getPipelineVisual(latestPipeline.status);
  const Icon = vis.icon;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-[42px] items-center gap-1.5 rounded-md border px-2.5 text-[11px] font-medium transition-colors hover:bg-white/10"
        style={{ borderColor: 'var(--toolbar-border)' }}
        title={`Latest CI/CD Pipeline #${latestPipeline.id} (${latestPipeline.status})`}
      >
        <Icon className={`h-3.5 w-3.5 ${vis.color} ${vis.spin ? 'animate-spin' : ''}`} />
        <span className="hidden md:inline">CI: {vis.label}</span>
      </button>

      {open && (
        <div
          className="absolute right-0 top-[48px] z-50 w-[300px] overflow-hidden rounded-lg border shadow-2xl"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-default)',
            color: 'var(--text-primary)',
          }}
        >
          <div
            className="flex items-center justify-between border-b px-3 py-2"
            style={{ borderColor: 'var(--border-muted)' }}
          >
            <div>
              <div className="text-[12px] font-semibold">
                Pipeline #{latestPipeline.id} · {vis.label}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {latestPipeline.ref} · {formatRelativeTime(latestPipeline.updatedAt)}
              </div>
            </div>
            <div className="flex items-center gap-1">
              {activeRepo?.instanceId && activeRepo?.accountId && activeRepo?.projectPath && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    openProjectPipelines({
                      instanceId: activeRepo.instanceId!,
                      accountId: activeRepo.accountId!,
                      projectIdOrPath: activeRepo.projectPath!,
                      projectName: activeRepo.projectPath!,
                      defaultBranch: status?.branch || 'main',
                    });
                  }}
                  className="rounded border px-2 py-0.5 text-[11px] font-medium text-[#fc6d26] hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: 'var(--border-default)' }}
                >
                  Manage CI/CD
                </button>
              )}
              <button
                type="button"
                onClick={() => void window.gitlabDesktop.openExternalUrl(latestPipeline.webUrl)}
                className="rounded p-1 hover:bg-[var(--bg-hover)]"
                title="Open Pipeline on GitLab"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="max-h-[240px] overflow-y-auto p-1.5">
            {pipelineJobs.length === 0 ? (
              <div className="p-3 text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
                No individual job details available.
              </div>
            ) : (
              pipelineJobs.map((job) => {
                const jv = getPipelineVisual(job.status);
                const JIcon = jv.icon;
                return (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => void window.gitlabDesktop.openExternalUrl(job.webUrl)}
                    className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[12px] transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <JIcon className={`h-3.5 w-3.5 shrink-0 ${jv.color} ${jv.spin ? 'animate-spin' : ''}`} />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{job.name}</div>
                        <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          stage: {job.stage}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {formatDuration(job.duration)}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
