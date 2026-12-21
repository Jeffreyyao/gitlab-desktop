import React, { useEffect, useState } from 'react';
import {
  Download,
  FolderOpen,
  Globe,
  Link2,
  Loader2,
  Lock,
  Search,
  Star,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { GitLabProject } from '../../types';
import { ModalShell } from './ModalShell';
import { Select } from '../ui/Select';

export const CloneRepoModal: React.FC = () => {
  const { config, authRevision, setConfig, setActiveModal, refreshRepo, pushToast } = useAppStore();

  const [tab, setTab] = useState<'gitlab' | 'url'>('gitlab');
  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    config?.activeAccountId ?? config?.accounts[0]?.id ?? ''
  );
  const [search, setSearch] = useState('');
  const [projects, setProjects] = useState<GitLabProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [selectedProject, setSelectedProject] = useState<GitLabProject | null>(null);

  const [customUrl, setCustomUrl] = useState('');
  const [parentDir, setParentDir] = useState(config?.settings.defaultCloneDir ?? '');
  const [cloning, setCloning] = useState(false);

  const account = config?.accounts.find((a) => a.id === selectedAccountId) ?? null;
  const instance = account
    ? config?.instances.find((i) => i.id === account.instanceId) ?? null
    : null;

  useEffect(() => {
    if (tab !== 'gitlab' || !account || !instance) {
      setProjects([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingProjects(true);
      const res = await window.gitlabDesktop.listGitLabProjects({
        instanceId: instance.id,
        accountId: account.id,
        search,
      });
      if (cancelled) return;
      setLoadingProjects(false);
      if (res.ok && res.data) {
        setProjects(res.data);
      } else {
        setProjects([]);
        if (res.error) pushToast('error', res.error);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [tab, account, instance, search, authRevision, pushToast]);

  const repoNameFromUrl = (url: string) => {
    const clean = url.trim().replace(/\/+$/, '').replace(/\.git$/, '');
    const parts = clean.split(/[/:]/);
    return parts[parts.length - 1] || 'repo';
  };

  const targetFolderName =
    tab === 'gitlab'
      ? selectedProject?.name ?? ''
      : customUrl.trim()
        ? repoNameFromUrl(customUrl)
        : '';

  const fullTargetPath =
    parentDir && targetFolderName
      ? `${parentDir.replace(/[\\/]+$/, '')}/${targetFolderName}`
      : parentDir;

  const handleClone = async () => {
    const useSsh = config?.settings.preferredCloneProtocol === 'ssh';
    const cloneUrl =
      tab === 'gitlab'
        ? useSsh
          ? selectedProject?.sshUrlToRepo
          : selectedProject?.httpUrlToRepo
        : customUrl.trim();
    if (!cloneUrl || !fullTargetPath || cloning) return;

    setCloning(true);
    const res = await window.gitlabDesktop.cloneRepository({
      url: cloneUrl,
      targetDir: fullTargetPath,
      instanceId: instance?.id,
      accountId: account?.id,
      projectPath: tab === 'gitlab' ? selectedProject?.pathWithNamespace : undefined,
    });
    setCloning(false);

    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Clone failed');
      return;
    }
    setConfig(res.data.config);
    setActiveModal(null);
    pushToast('success', `Cloned "${res.data.repo.name}"`);
    await refreshRepo();
  };

  const handleBrowse = async () => {
    const picked = await window.gitlabDesktop.pickDirectory(parentDir);
    if (picked) setParentDir(picked);
  };

  if (!config) return null;

  return (
    <ModalShell
      title="Clone a Repository"
      subtitle="Browse projects from any connected GitLab domain & account, or clone via URL"
      widthClass="max-w-[600px]"
      onClose={() => setActiveModal(null)}
    >
      {/* Tabs */}
      <div
        className="grid grid-cols-2 border-b text-[12px] font-semibold"
        style={{ borderColor: 'var(--border-muted)' }}
      >
        <button
          type="button"
          onClick={() => setTab('gitlab')}
          className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 ${
            tab === 'gitlab' ? 'border-[#fc6d26]' : 'border-transparent opacity-65'
          }`}
        >
          <Globe className="h-3.5 w-3.5" />
          <span>GitLab Instances</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('url')}
          className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 ${
            tab === 'url' ? 'border-[#fc6d26]' : 'border-transparent opacity-65'
          }`}
        >
          <Link2 className="h-3.5 w-3.5" />
          <span>URL</span>
        </button>
      </div>

      <div className="space-y-4 p-5">
        {tab === 'gitlab' ? (
          config.accounts.length === 0 ? (
            <div
              className="rounded-lg border border-dashed p-6 text-center"
              style={{ borderColor: 'var(--border-default)' }}
            >
              <p className="text-[13px] font-medium">No GitLab accounts connected yet</p>
              <p className="mt-1 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                Sign in to gitlab.com or your self-hosted GitLab deployment to browse and clone repositories.
              </p>
              <button
                type="button"
                onClick={() => setActiveModal('accounts')}
                className="mt-3 rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329]"
              >
                Sign In to GitLab
              </button>
            </div>
          ) : (
            <>
              {/* Account & Domain Selector */}
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium">
                    GitLab Domain &amp; Account
                  </label>
                  <Select
                    value={selectedAccountId}
                    onChange={(val) => {
                      setSelectedAccountId(val);
                      setSelectedProject(null);
                    }}
                    className="w-full"
                    options={config.accounts.map((acc) => {
                      const inst = config.instances.find((i) => i.id === acc.instanceId);
                      return {
                        value: acc.id,
                        label: `@${acc.username} — ${inst?.name ?? inst?.host}${acc.label ? ` (${acc.label})` : ''}`,
                        dotColor: inst?.color,
                      };
                    })}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium">Search Projects</label>
                  <div
                    className="flex h-8 items-center gap-1.5 rounded-md border px-2.5"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-default)',
                    }}
                  >
                    <Search className="h-3.5 w-3.5 opacity-60" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter by name or group..."
                      className="w-full bg-transparent text-[12px] outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Project list */}
              <div
                className="h-[220px] overflow-y-auto rounded-lg border"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-default)',
                }}
              >
                {loadingProjects ? (
                  <div
                    className="flex h-full items-center justify-center gap-2 text-[12px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading projects from {instance?.host}...</span>
                  </div>
                ) : projects.length === 0 ? (
                  <div
                    className="flex h-full items-center justify-center text-[12px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    No matching projects found.
                  </div>
                ) : (
                  projects.map((p) => {
                    const isSelected = selectedProject?.id === p.id;
                    return (
                      <div
                        key={p.id}
                        onClick={() => setSelectedProject(p)}
                        className="flex cursor-pointer items-center justify-between gap-2 border-b px-3 py-2 text-[12px] transition-colors last:border-b-0 hover:bg-[var(--bg-hover)]"
                        style={{
                          borderColor: 'var(--border-muted)',
                          backgroundColor: isSelected ? 'var(--bg-active)' : undefined,
                        }}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-semibold">
                            {p.visibility === 'private' && (
                              <Lock className="h-3 w-3 shrink-0 opacity-60" />
                            )}
                            <span className="truncate">{p.pathWithNamespace}</span>
                          </div>
                          {p.description && (
                            <div
                              className="truncate text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {p.description}
                            </div>
                          )}
                        </div>
                        <span
                          className="flex shrink-0 items-center gap-1 text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Star className="h-3 w-3" />
                          {p.starCount}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )
        ) : (
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[12px] font-medium">Repository URL *</label>
              <input
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://gitlab.company.com/team/project.git"
                className="w-full rounded-md border px-3 py-2 text-[13px] outline-none focus:border-[#fc6d26]"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-default)',
                }}
              />
            </div>

            {config.accounts.length > 0 && (
              <div>
                <label className="mb-1 block text-[12px] font-medium">
                  Authenticate With Account (optional)
                </label>
                <Select
                  value={selectedAccountId}
                  onChange={setSelectedAccountId}
                  className="w-full"
                  options={[
                    { value: '', label: 'None (Public / SSH key)' },
                    ...config.accounts.map((acc) => {
                      const inst = config.instances.find((i) => i.id === acc.instanceId);
                      return {
                        value: acc.id,
                        label: `@${acc.username} on ${inst?.host}`,
                        dotColor: inst?.color,
                      };
                    }),
                  ]}
                />
              </div>
            )}
          </div>
        )}

        {/* Destination path */}
        <div>
          <label className="mb-1 block text-[12px] font-medium">Local Path</label>
          <div className="flex gap-2">
            <input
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
              onClick={() => void handleBrowse()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-default)' }}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Choose...</span>
            </button>
          </div>
          {targetFolderName && (
            <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Will clone into: <code className="font-mono-code">{fullTargetPath}</code>
            </div>
          )}
        </div>

        {/* Footer buttons */}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-md border px-3.5 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-default)' }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              cloning ||
              !parentDir.trim() ||
              (tab === 'gitlab' ? !selectedProject : !customUrl.trim())
            }
            onClick={() => void handleClone()}
            className="flex items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
          >
            {cloning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>{cloning ? 'Cloning...' : 'Clone Repository'}</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
};
