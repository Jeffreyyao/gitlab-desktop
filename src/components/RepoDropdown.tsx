import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type { LocalRepository } from '../types';

export const RepoDropdown: React.FC = () => {
  const {
    config,
    selectRepository,
    setActiveModal,
    setOpenDropdown,
    setConfig,
    pushToast,
    refreshRepo,
  } = useAppStore();
  const [query, setQuery] = useState('');

  const instancesById = useMemo(() => {
    const map = new Map<string, { name: string; host: string; color: string }>();
    for (const i of config?.instances ?? []) {
      map.set(i.id, i);
    }
    return map;
  }, [config?.instances]);

  const accountsById = useMemo(() => {
    const map = new Map<string, { username: string; label?: string }>();
    for (const a of config?.accounts ?? []) {
      map.set(a.id, a);
    }
    return map;
  }, [config?.accounts]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const repos = (config?.repositories ?? []).filter(
      (r) =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.path.toLowerCase().includes(q) ||
        (r.projectPath && r.projectPath.toLowerCase().includes(q))
    );

    const groups = new Map<string, { title: string; color: string; items: LocalRepository[] }>();
    for (const repo of repos) {
      const inst = repo.instanceId ? instancesById.get(repo.instanceId) : undefined;
      const key = inst ? inst.host : '__local__';
      if (!groups.has(key)) {
        groups.set(key, {
          title: inst ? `${inst.name} (${inst.host})` : 'Local / Other Remotes',
          color: inst?.color ?? '#8b949e',
          items: [],
        });
      }
      groups.get(key)!.items.push(repo);
    }
    return Array.from(groups.values());
  }, [config?.repositories, instancesById, query]);

  const handleAddLocal = async () => {
    setOpenDropdown(null);
    const res = await window.gitlabDesktop.addLocalRepository();
    if (!res.ok) {
      if (res.error !== 'Canceled') {
        pushToast('error', res.error || 'Could not add repository');
      }
      return;
    }
    if (res.data) {
      setConfig(res.data.config);
      pushToast('success', `Added repository "${res.data.repo.name}"`);
      await refreshRepo();
    }
  };

  const handleRemoveRepo = async (e: React.MouseEvent, repo: LocalRepository) => {
    e.stopPropagation();
    const res = await window.gitlabDesktop.removeRepository(repo.id);
    if (res.ok && res.data) {
      setConfig(res.data);
      pushToast('info', `Removed "${repo.name}" from GitLab Desktop (files kept on disk)`);
      await refreshRepo();
    }
  };

  return (
    <div
      className="absolute left-0 top-[54px] z-50 flex w-[340px] flex-col overflow-hidden rounded-b-lg border shadow-2xl"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-default)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Search + Add bar */}
      <div
        className="flex items-center gap-2 border-b p-2.5"
        style={{ borderColor: 'var(--border-muted)' }}
      >
        <div
          className="flex flex-1 items-center gap-1.5 rounded-md border px-2 py-1"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-default)',
          }}
        >
          <Search className="h-3.5 w-3.5 opacity-60" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter repositories..."
            className="w-full bg-transparent text-[12px] outline-none"
          />
        </div>
      </div>

      {/* Repo List */}
      <div className="max-h-[340px] overflow-y-auto py-1">
        {grouped.length === 0 ? (
          <div className="px-4 py-8 text-center text-[12px]" style={{ color: 'var(--text-secondary)' }}>
            No repositories found. Clone from GitLab or add an existing local folder below.
          </div>
        ) : (
          grouped.map((group) => (
            <div key={group.title} className="mb-1">
              <div
                className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: 'var(--text-muted)' }}
              >
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: group.color }}
                />
                <span className="truncate">{group.title}</span>
              </div>
              {group.items.map((repo) => {
                const isActive = repo.id === config?.activeRepositoryId;
                const boundAcc = repo.accountId ? accountsById.get(repo.accountId) : null;
                return (
                  <div
                    key={repo.id}
                    onClick={() => void selectRepository(repo.id)}
                    className="group flex cursor-pointer items-center justify-between gap-2 px-3 py-2 transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: isActive ? 'var(--bg-active)' : undefined,
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FolderGit2 className="h-4 w-4 shrink-0 opacity-70" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[13px] font-medium">
                          <span className="truncate">{repo.name}</span>
                          {boundAcc && (
                            <span
                              className="rounded px-1 text-[10px]"
                              style={{
                                backgroundColor: 'var(--bg-subtle)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              @{boundAcc.username}
                            </span>
                          )}
                        </div>
                        <div
                          className="truncate text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {repo.projectPath || repo.path}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {isActive && <Check className="h-4 w-4 text-[#fc6d26]" />}
                      <button
                        type="button"
                        onClick={(e) => void handleRemoveRepo(e, repo)}
                        className="rounded p-1 opacity-0 transition-opacity hover:bg-rose-500/15 hover:text-rose-500 group-hover:opacity-100"
                        title="Remove from list"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {/* Footer Actions */}
      <div
        className="grid grid-cols-3 gap-1 border-t p-2"
        style={{
          borderColor: 'var(--border-muted)',
          backgroundColor: 'var(--bg-subtle)',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveModal('clone')}
          className="flex items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <Download className="h-3.5 w-3.5 text-[#fc6d26]" />
          <span>Clone</span>
        </button>
        <button
          type="button"
          onClick={() => void handleAddLocal()}
          className="flex items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <FolderOpen className="h-3.5 w-3.5" />
          <span>Add Local</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveModal('createRepo')}
          className="flex items-center justify-center gap-1.5 rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <FolderPlus className="h-3.5 w-3.5" />
          <span>Create</span>
        </button>
      </div>
    </div>
  );
};
