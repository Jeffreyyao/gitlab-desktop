import React, { useState } from 'react';
import { GitPullRequest } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { ModalShell } from './ModalShell';

export const CreateMRModal: React.FC = () => {
  const { config, status, branches, setActiveModal, refreshGitLabData, pushToast } = useAppStore();
  const activeRepo = config?.repositories.find((r) => r.id === config.activeRepositoryId) ?? null;
  const repoInstance = activeRepo?.instanceId
    ? config?.instances.find((i) => i.id === activeRepo.instanceId)
    : null;

  const localBranches = branches.filter((b) => !b.isRemote).map((b) => b.name);
  const defaultTarget = localBranches.includes('main')
    ? 'main'
    : localBranches.includes('master')
      ? 'master'
      : localBranches[0] ?? 'main';

  const [title, setTitle] = useState(
    status?.lastCommitSummary || (status?.branch ? status.branch.replace(/[-_/]+/g, ' ') : '')
  );
  const [description, setDescription] = useState('');
  const [sourceBranch, setSourceBranch] = useState(status?.branch ?? '');
  const [targetBranch, setTargetBranch] = useState(defaultTarget);
  const [draft, setDraft] = useState(false);
  const [removeSourceBranch, setRemoveSourceBranch] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRepo || !title.trim() || !sourceBranch || !targetBranch || submitting) return;
    if (sourceBranch === targetBranch) {
      pushToast('error', 'Source and target branches must be different.');
      return;
    }
    setSubmitting(true);
    const res = await window.gitlabDesktop.createMergeRequest({
      repoId: activeRepo.id,
      title: title.trim(),
      description: description.trim(),
      sourceBranch,
      targetBranch,
      draft,
      removeSourceBranch,
    });
    setSubmitting(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to create Merge Request');
      return;
    }
    setActiveModal(null);
    pushToast('success', `Created Merge Request !${res.data.iid}`);
    await refreshGitLabData();
    void window.gitlabDesktop.openExternalUrl(res.data.webUrl);
  };

  return (
    <ModalShell
      title="Create Merge Request"
      subtitle={
        repoInstance
          ? `Target instance: ${repoInstance.name} (${repoInstance.host})`
          : 'Requires a GitLab account & remote project bound to this repository'
      }
      onClose={() => setActiveModal(null)}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium">Source Branch</label>
            <input
              required
              value={sourceBranch}
              onChange={(e) => setSourceBranch(e.target.value)}
              className="w-full rounded-md border px-2.5 py-1.5 font-mono-code text-[12px]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-default)',
              }}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium">Target Branch</label>
            <input
              required
              value={targetBranch}
              onChange={(e) => setTargetBranch(e.target.value)}
              className="w-full rounded-md border px-2.5 py-1.5 font-mono-code text-[12px]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-default)',
              }}
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[12px] font-medium">Title *</label>
          <input
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Implement multi-account switcher"
            className="w-full rounded-md border px-3 py-2 text-[13px] outline-none focus:border-[#fc6d26]"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-default)',
            }}
          />
        </div>

        <div>
          <label className="mb-1 block text-[12px] font-medium">Description</label>
          <textarea
            rows={4}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe your changes (Markdown supported)..."
            className="w-full resize-none rounded-md border px-3 py-2 text-[12px] outline-none focus:border-[#fc6d26]"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-default)',
            }}
          />
        </div>

        <div className="flex flex-wrap gap-4 text-[12px]">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={draft}
              onChange={(e) => setDraft(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
            />
            <span>Mark as Draft</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={removeSourceBranch}
              onChange={(e) => setRemoveSourceBranch(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
            />
            <span>Delete source branch when merged</span>
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-md border px-3.5 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-default)' }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!title.trim() || submitting}
            className="flex items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
          >
            <GitPullRequest className="h-3.5 w-3.5" />
            <span>{submitting ? 'Creating MR...' : 'Create Merge Request'}</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
