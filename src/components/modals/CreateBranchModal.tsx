import React, { useState } from 'react';
import { GitBranch } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { ModalShell } from './ModalShell';
import { Select } from '../ui/Select';

export const CreateBranchModal: React.FC = () => {
  const { config, status, branches, setActiveModal, refreshRepo, pushToast } = useAppStore();
  const [name, setName] = useState('');
  const [baseBranch, setBaseBranch] = useState(status?.branch ?? 'main');
  const [creating, setCreating] = useState(false);

  const repoId = config?.activeRepositoryId;
  const localBranches = branches.filter((b) => !b.isRemote);

  const sanitized = name.trim().replace(/\s+/g, '-');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoId || !sanitized || creating) return;
    setCreating(true);
    const res = await window.gitlabDesktop.createBranch(repoId, sanitized, baseBranch);
    setCreating(false);
    if (!res.ok) {
      pushToast('error', res.error || 'Could not create branch');
      return;
    }
    setActiveModal(null);
    pushToast('success', `Created and switched to branch "${sanitized}"`);
    await refreshRepo();
  };

  return (
    <ModalShell
      title="Create a Branch"
      subtitle="Create a new branch from an existing local branch"
      widthClass="max-w-[460px]"
      onClose={() => setActiveModal(null)}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
        <div>
          <label className="mb-1 block text-[12px] font-medium">Branch Name *</label>
          <input
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="feature/my-new-feature"
            className="w-full rounded-md border px-3 py-2 text-[13px] outline-none focus:border-[#fc6d26]"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-default)',
            }}
          />
          {name.includes(' ') && (
            <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Will be created as <code className="font-mono-code">{sanitized}</code>
            </div>
          )}
        </div>

        <div>
          <label className="mb-1 block text-[12px] font-medium">Create branch based on</label>
          <Select
            value={baseBranch}
            onChange={setBaseBranch}
            className="w-full"
            options={localBranches.map((b) => ({
              value: b.name,
              label: `${b.name}${b.current ? ' (current)' : ''}`,
            }))}
          />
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
            disabled={!sanitized || creating}
            className="flex items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
          >
            <GitBranch className="h-3.5 w-3.5" />
            <span>{creating ? 'Creating...' : 'Create Branch'}</span>
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
