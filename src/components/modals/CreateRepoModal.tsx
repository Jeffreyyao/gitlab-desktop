import React, { useState } from 'react';
import { FolderOpen, FolderPlus } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { ModalShell } from './ModalShell';
import { Select } from '../ui/Select';

export const CreateRepoModal: React.FC = () => {
  const { config, setConfig, setActiveModal, refreshRepo, pushToast } = useAppStore();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [parentDir, setParentDir] = useState(config?.settings.defaultCloneDir ?? '');
  const [initReadme, setInitReadme] = useState(true);
  const [publishToGitLab, setPublishToGitLab] = useState(false);
  const [accountId, setAccountId] = useState(
    config?.activeAccountId ?? config?.accounts[0]?.id ?? ''
  );
  const [visibility, setVisibility] = useState<'private' | 'internal' | 'public'>('private');
  const [creating, setCreating] = useState(false);

  if (!config) return null;

  const selectedAccount = config.accounts.find((a) => a.id === accountId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !parentDir.trim() || creating) return;
    setCreating(true);
    const res = await window.gitlabDesktop.createRepository({
      name: name.trim(),
      parentDir: parentDir.trim(),
      description: description.trim(),
      initReadme,
      defaultBranch: config.settings.defaultBranchName,
      publishToGitLab: publishToGitLab && Boolean(selectedAccount),
      instanceId: selectedAccount?.instanceId,
      accountId: selectedAccount?.id,
      visibility,
    });
    setCreating(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to create repository');
      return;
    }
    setConfig(res.data.config);
    setActiveModal(null);
    pushToast('success', `Created repository "${res.data.repo.name}"`);
    await refreshRepo();
  };

  return (
    <ModalShell
      title="Create a New Repository"
      subtitle="Initialize a new Git repository locally and optionally publish it to GitLab"
      onClose={() => setActiveModal(null)}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
        <div>
          <label className="mb-1 block text-[12px] font-medium">Repository Name *</label>
          <input
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="my-awesome-service"
            className="w-full rounded-md border px-3 py-2 text-[13px] outline-none focus:border-[#fc6d26]"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-default)',
            }}
          />
        </div>

        <div>
          <label className="mb-1 block text-[12px] font-medium">Description</label>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional project description"
            className="w-full rounded-md border px-3 py-2 text-[13px] outline-none focus:border-[#fc6d26]"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-default)',
            }}
          />
        </div>

        <div>
          <label className="mb-1 block text-[12px] font-medium">Parent Directory *</label>
          <div className="flex gap-2">
            <input
              required
              value={parentDir}
              onChange={(e) => setParentDir(e.target.value)}
              className="h-8 flex-1 rounded-md border px-3 text-[12px] outline-none focus:border-[#fc6d26]"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-default)',
              }}
            />
            <button
              type="button"
              onClick={async () => {
                const picked = await window.gitlabDesktop.pickDirectory(parentDir);
                if (picked) setParentDir(picked);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-default)' }}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Choose...</span>
            </button>
          </div>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-[12px]">
          <input
            type="checkbox"
            checked={initReadme}
            onChange={(e) => setInitReadme(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
          />
          <span>Initialize this repository with a README.md</span>
        </label>

        {config.accounts.length > 0 && (
          <div
            className="space-y-3 rounded-lg border p-3.5"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-default)',
            }}
          >
            <label className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold">
              <input
                type="checkbox"
                checked={publishToGitLab}
                onChange={(e) => setPublishToGitLab(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
              />
              <span>Create & publish remote project on GitLab immediately</span>
            </label>

            {publishToGitLab && (
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium">Target Account &amp; Domain</label>
                  <Select
                    value={accountId}
                    onChange={setAccountId}
                    className="w-full"
                    options={config.accounts.map((acc) => {
                      const inst = config.instances.find((i) => i.id === acc.instanceId);
                      return {
                        value: acc.id,
                        label: `@${acc.username} (${inst?.host})`,
                        dotColor: inst?.color,
                      };
                    })}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium">Visibility</label>
                  <Select
                    value={visibility}
                    onChange={(v) => setVisibility(v as 'private' | 'internal' | 'public')}
                    className="w-full"
                    options={[
                      { value: 'private', label: 'Private', dotColor: '#f59e0b' },
                      { value: 'internal', label: 'Internal', dotColor: '#38bdf8' },
                      { value: 'public', label: 'Public', dotColor: '#10b981' },
                    ]}
                  />
                </div>
              </div>
            )}
          </div>
        )}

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
            disabled={!name.trim() || !parentDir.trim() || creating}
            className="flex items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>{creating ? 'Creating...' : 'Create Repository'}</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
