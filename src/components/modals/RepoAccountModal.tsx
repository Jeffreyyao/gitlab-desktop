import React, { useState } from 'react';
import { Check, UserCheck } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { ModalShell } from './ModalShell';
import { Select } from '../ui/Select';

export const RepoAccountModal: React.FC = () => {
  const { config, status, setConfig, setActiveModal, refreshRepo, pushToast } = useAppStore();
  const activeRepo = config?.repositories.find((r) => r.id === config.activeRepositoryId) ?? null;

  const [instanceId, setInstanceId] = useState(activeRepo?.instanceId ?? '');
  const [accountId, setAccountId] = useState(activeRepo?.accountId ?? '');
  const [gitName, setGitName] = useState(status?.gitUserName ?? '');
  const [gitEmail, setGitEmail] = useState(status?.gitUserEmail ?? '');
  const [syncAuthorOnSave, setSyncAuthorOnSave] = useState(true);
  const [saving, setSaving] = useState(false);

  if (!config || !activeRepo) return null;

  const matchingAccounts = instanceId
    ? config.accounts.filter((a) => a.instanceId === instanceId)
    : config.accounts;

  const handleAccountSelect = (nextAccountId: string) => {
    setAccountId(nextAccountId);
    const acc = config.accounts.find((a) => a.id === nextAccountId);
    if (acc) {
      setInstanceId(acc.instanceId);
      if (syncAuthorOnSave) {
        setGitName(acc.name);
        setGitEmail(acc.email);
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const bindRes = await window.gitlabDesktop.bindRepositoryAccount({
      repoId: activeRepo.id,
      instanceId: instanceId || null,
      accountId: accountId || null,
      syncGitIdentity: false,
    });

    if (!bindRes.ok || !bindRes.data) {
      setSaving(false);
      pushToast('error', bindRes.error || 'Failed to update repository account binding');
      return;
    }

    if (gitName.trim() || gitEmail.trim()) {
      await window.gitlabDesktop.setRepoGitIdentity({
        repoId: activeRepo.id,
        name: gitName.trim(),
        email: gitEmail.trim(),
      });
    }

    setConfig(bindRes.data);
    setSaving(false);
    setActiveModal(null);
    pushToast('success', `Updated GitLab account & author identity for "${activeRepo.name}"`);
    await refreshRepo({ silent: true });
  };

  return (
    <ModalShell
      title="Repository Account & Git Identity"
      subtitle={`Configure which GitLab deployment and user account "${activeRepo.name}" uses`}
      widthClass="max-w-[500px]"
      onClose={() => setActiveModal(null)}
    >
      <form onSubmit={(e) => void handleSave(e)} className="space-y-4 p-5">
        <div>
          <label className="mb-1 block text-[12px] font-medium">GitLab Deployment (Domain)</label>
          <Select
            value={instanceId}
            onChange={(nextInst) => {
              setInstanceId(nextInst);
              const firstAcc = config.accounts.find((a) => a.instanceId === nextInst);
              setAccountId(firstAcc?.id ?? '');
              if (firstAcc && syncAuthorOnSave) {
                setGitName(firstAcc.name);
                setGitEmail(firstAcc.email);
              }
            }}
            className="w-full"
            options={[
              { value: '', label: 'None (Local / Unlinked)' },
              ...config.instances.map((inst) => ({
                value: inst.id,
                label: `${inst.name} (${inst.host})`,
                dotColor: inst.color,
              })),
            ]}
          />
        </div>

        <div>
          <label className="mb-1 block text-[12px] font-medium">
            GitLab User Account (for Fetch, Pull, Push, MRs &amp; CI)
          </label>
          <Select
            value={accountId}
            onChange={handleAccountSelect}
            className="w-full"
            options={[
              { value: '', label: 'None (Use system Git credentials / SSH)' },
              ...matchingAccounts.map((acc) => {
                const inst = config.instances.find((i) => i.id === acc.instanceId);
                return {
                  value: acc.id,
                  label: `@${acc.username} — ${acc.name}${acc.label ? ` [${acc.label}]` : ''} (${inst?.host})`,
                  dotColor: inst?.color,
                };
              }),
            ]}
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-[12px]">
          <input
            type="checkbox"
            checked={syncAuthorOnSave}
            onChange={(e) => setSyncAuthorOnSave(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
          />
          <span>Automatically fill git commit author when switching account above</span>
        </label>

        <div
          className="space-y-3 rounded-lg border p-3.5"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-default)',
          }}
        >
          <div className="flex items-center gap-1.5 text-[12px] font-semibold">
            <UserCheck className="h-4 w-4 text-[#fc6d26]" />
            <span>Repository-Local Git Commit Author</span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium">user.name</label>
              <input
                value={gitName}
                onChange={(e) => setGitName(e.target.value)}
                placeholder="Jane Doe"
                className="w-full rounded-md border px-2.5 py-1.5 text-[12px]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-default)',
                }}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium">user.email</label>
              <input
                value={gitEmail}
                onChange={(e) => setGitEmail(e.target.value)}
                placeholder="jane@company.com"
                className="w-full rounded-md border px-2.5 py-1.5 text-[12px]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-default)',
                }}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={() => setActiveModal('accounts')}
            className="text-[12px] font-medium text-[#fc6d26] hover:underline"
          >
            Manage Domains & Accounts →
          </button>
          <div className="flex gap-2">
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
              disabled={saving}
              className="flex items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329]"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving...' : 'Save Binding'}</span>
            </button>
          </div>
        </div>
      </form>
    </ModalShell>
  );
};
