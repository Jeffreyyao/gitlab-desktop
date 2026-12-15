import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  Folder,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  GitFork,
  Globe,
  Layers,
  Loader2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Shield,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type { GitLabGroup, GitLabMember, GitLabProject } from '../types';
import { formatRelativeTime } from '../utils/format';
import { formatAccessLevel } from '../utils/ansi';
import { ModalShell } from './modals/ModalShell';
import { Select } from './ui/Select';

interface GroupTreeNode {
  group: GitLabGroup;
  children: GroupTreeNode[];
}

function buildGroupTree(groups: GitLabGroup[]): GroupTreeNode[] {
  const byId = new Map<number, GroupTreeNode>();
  for (const g of groups) {
    byId.set(g.id, { group: g, children: [] });
  }
  const roots: GroupTreeNode[] = [];
  for (const node of byId.values()) {
    if (node.group.parentId && byId.has(node.group.parentId)) {
      byId.get(node.group.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortNodes = (nodes: GroupTreeNode[]) => {
    nodes.sort((a, b) => a.group.name.localeCompare(b.group.name));
    nodes.forEach((n) => sortNodes(n.children));
  };
  sortNodes(roots);
  return roots;
}

function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function VisibilityBadge({ visibility }: { visibility: 'private' | 'internal' | 'public' }) {
  if (visibility === 'public') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-[1px] text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
        <Globe className="h-2.5 w-2.5" />
        Public
      </span>
    );
  }
  if (visibility === 'internal') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-1.5 py-[1px] text-[10px] font-medium text-sky-600 dark:text-sky-400">
        <Shield className="h-2.5 w-2.5" />
        Internal
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-[1px] text-[10px] font-medium text-amber-600 dark:text-amber-400">
      <Lock className="h-2.5 w-2.5" />
      Private
    </span>
  );
}

export const GroupsProjectsView: React.FC = () => {
  const {
    config,
    setConfig,
    setActiveModal,
    setActiveWorkspace,
    selectRepository,
    openProjectPipelines,
    pushToast,
    refreshRepo,
  } = useAppStore();

  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    config?.activeAccountId ?? config?.accounts[0]?.id ?? ''
  );

  useEffect(() => {
    if (config?.activeAccountId && config.accounts.some((a) => a.id === config.activeAccountId)) {
      setSelectedAccountId(config.activeAccountId);
    } else if (!selectedAccountId && config?.accounts[0]) {
      setSelectedAccountId(config.accounts[0].id);
    }
  }, [config?.activeAccountId, config?.accounts]);

  const account = config?.accounts.find((a) => a.id === selectedAccountId) ?? null;
  const instance = account
    ? config?.instances.find((i) => i.id === account.instanceId) ?? null
    : null;

  const [groups, setGroups] = useState<GitLabGroup[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [groupSearch, setGroupSearch] = useState('');

  const [projects, setProjects] = useState<GitLabProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [projectSearch, setProjectSearch] = useState('');
  const [includeSubgroups, setIncludeSubgroups] = useState(
    config?.settings.includeSubgroupProjects ?? true
  );
  const [showArchived, setShowArchived] = useState(config?.settings.showArchivedProjects ?? false);

  const [detailTab, setDetailTab] = useState<'projects' | 'members'>('projects');
  const [members, setMembers] = useState<GitLabMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  const [cloningProjectId, setCloningProjectId] = useState<number | null>(null);

  // Dialogs
  const [groupDialog, setGroupDialog] = useState<
    | null
    | { mode: 'create'; parentGroup: GitLabGroup | null }
    | { mode: 'edit'; group: GitLabGroup }
  >(null);
  const [projectDialog, setProjectDialog] = useState<
    | null
    | { mode: 'create'; targetGroup: GitLabGroup | null }
    | { mode: 'edit'; project: GitLabProject }
  >(null);
  const [transferDialog, setTransferDialog] = useState<GitLabProject | null>(null);

  // Form states for dialogs
  const [formName, setFormName] = useState('');
  const [formPath, setFormPath] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formVis, setFormVis] = useState<'private' | 'internal' | 'public'>('private');
  const [formBranch, setFormBranch] = useState('main');
  const [formInitReadme, setFormInitReadme] = useState(true);
  const [formTransferNs, setFormTransferNs] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId]
  );

  const directSubgroups = useMemo(
    () =>
      selectedGroup
        ? groups
            .filter((g) => g.parentId === selectedGroup.id)
            .sort((a, b) => a.name.localeCompare(b.name))
        : [],
    [groups, selectedGroup]
  );

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.fullPath.toLowerCase().includes(q)
    );
  }, [groups, groupSearch]);

  const groupTree = useMemo(() => buildGroupTree(filteredGroups), [filteredGroups]);

  const loadGroups = useCallback(async () => {
    if (!instance || !account) {
      setGroups([]);
      return;
    }
    setLoadingGroups(true);
    const res = await window.gitlabDesktop.listGitLabGroups({
      instanceId: instance.id,
      accountId: account.id,
    });
    setLoadingGroups(false);
    if (res.ok && res.data) {
      setGroups(res.data);
    } else {
      setGroups([]);
      if (res.error) pushToast('error', res.error);
    }
  }, [instance, account, pushToast]);

  const loadProjects = useCallback(async () => {
    if (!instance || !account) {
      setProjects([]);
      return;
    }
    setLoadingProjects(true);
    const perPage = config?.settings.projectsPerPage ?? 50;
    const res = selectedGroupId
      ? await window.gitlabDesktop.listGroupProjects({
          instanceId: instance.id,
          accountId: account.id,
          groupId: selectedGroupId,
          search: projectSearch,
          includeSubgroups,
          archived: showArchived ? undefined : false,
          perPage,
        })
      : await window.gitlabDesktop.listGitLabProjects({
          instanceId: instance.id,
          accountId: account.id,
          search: projectSearch,
          archived: showArchived ? undefined : false,
          perPage,
        });
    setLoadingProjects(false);
    if (res.ok && res.data) {
      setProjects(res.data);
    } else {
      setProjects([]);
      if (res.error) pushToast('error', res.error);
    }
  }, [
    instance,
    account,
    selectedGroupId,
    projectSearch,
    includeSubgroups,
    showArchived,
    config?.settings.projectsPerPage,
    pushToast,
  ]);

  const loadMembers = useCallback(async () => {
    if (!instance || !account || !selectedGroupId) {
      setMembers([]);
      return;
    }
    setLoadingMembers(true);
    const res = await window.gitlabDesktop.listGroupMembers({
      instanceId: instance.id,
      accountId: account.id,
      groupId: selectedGroupId,
    });
    setLoadingMembers(false);
    if (res.ok && res.data) {
      setMembers(res.data);
    } else {
      setMembers([]);
    }
  }, [instance, account, selectedGroupId]);

  useEffect(() => {
    setSelectedGroupId(null);
    setDetailTab('projects');
    void loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadProjects();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadProjects]);

  useEffect(() => {
    if (detailTab === 'members' && selectedGroupId) {
      void loadMembers();
    }
  }, [detailTab, selectedGroupId, loadMembers]);

  const toggleExpand = async (group: GitLabGroup) => {
    const next = !expandedIds[group.id];
    setExpandedIds((prev) => ({ ...prev, [group.id]: next }));
    if (next && instance && account) {
      // Lazy-fetch any nested subgroups not yet in list
      const res = await window.gitlabDesktop.listGroupSubgroups({
        instanceId: instance.id,
        accountId: account.id,
        groupId: group.id,
      });
      if (res.ok && res.data && res.data.length > 0) {
        setGroups((prev) => {
          const map = new Map(prev.map((g) => [g.id, g]));
          for (const sg of res.data!) map.set(sg.id, sg);
          return Array.from(map.values());
        });
      }
    }
  };

  // --- Dialog Openers ---
  const openCreateGroup = (parentGroup: GitLabGroup | null) => {
    setFormName('');
    setFormPath('');
    setFormDesc('');
    setFormVis(parentGroup?.visibility ?? config?.settings.defaultVisibility ?? 'private');
    setGroupDialog({ mode: 'create', parentGroup });
  };

  const openEditGroup = (group: GitLabGroup) => {
    setFormName(group.name);
    setFormPath(group.path);
    setFormDesc(group.description ?? '');
    setFormVis(group.visibility);
    setGroupDialog({ mode: 'edit', group });
  };

  const openCreateProject = (targetGroup: GitLabGroup | null) => {
    setFormName('');
    setFormPath('');
    setFormDesc('');
    setFormVis(targetGroup?.visibility ?? config?.settings.defaultVisibility ?? 'private');
    setFormBranch(config?.settings.defaultBranchName ?? 'main');
    setFormInitReadme(true);
    setProjectDialog({ mode: 'create', targetGroup });
  };

  const openEditProject = (project: GitLabProject) => {
    setFormName(project.name);
    setFormPath(project.path);
    setFormDesc(project.description ?? '');
    setFormVis(project.visibility);
    setFormBranch(project.defaultBranch ?? 'main');
    setProjectDialog({ mode: 'edit', project });
  };

  // --- CRUD Handlers ---
  const handleSubmitGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instance || !account || !groupDialog || submitting) return;
    setSubmitting(true);

    if (groupDialog.mode === 'create') {
      const res = await window.gitlabDesktop.createGitLabGroup({
        instanceId: instance.id,
        accountId: account.id,
        name: formName.trim(),
        path: formPath.trim() || slugify(formName),
        parentId: groupDialog.parentGroup?.id,
        description: formDesc.trim(),
        visibility: formVis,
      });
      setSubmitting(false);
      if (!res.ok || !res.data) {
        pushToast('error', res.error || 'Failed to create group');
        return;
      }
      setGroupDialog(null);
      pushToast(
        'success',
        `Created ${groupDialog.parentGroup ? 'subgroup' : 'group'} "${res.data.fullPath}"`
      );
      if (groupDialog.parentGroup) {
        setExpandedIds((prev) => ({ ...prev, [groupDialog.parentGroup!.id]: true }));
      }
      await loadGroups();
      setSelectedGroupId(res.data.id);
    } else {
      const res = await window.gitlabDesktop.updateGitLabGroup({
        instanceId: instance.id,
        accountId: account.id,
        groupId: groupDialog.group.id,
        name: formName.trim(),
        description: formDesc.trim(),
        visibility: formVis,
      });
      setSubmitting(false);
      if (!res.ok || !res.data) {
        pushToast('error', res.error || 'Failed to update group');
        return;
      }
      setGroupDialog(null);
      pushToast('success', `Updated group "${res.data.name}"`);
      await loadGroups();
    }
  };

  const handleDeleteGroup = async (group: GitLabGroup) => {
    if (!instance || !account) return;
    const typed = window.prompt(
      `DANGER: Deleting group "${group.fullPath}" will delete or schedule deletion of its subgroups and projects.\n\nType "${group.path}" to confirm:`
    );
    if (typed !== group.path) return;
    const res = await window.gitlabDesktop.deleteGitLabGroup({
      instanceId: instance.id,
      accountId: account.id,
      groupId: group.id,
    });
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to delete group');
      return;
    }
    pushToast('info', `Deleted group "${group.fullPath}"`);
    if (selectedGroupId === group.id) setSelectedGroupId(group.parentId);
    await loadGroups();
  };

  const handleSubmitProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instance || !account || !projectDialog || submitting) return;
    setSubmitting(true);

    if (projectDialog.mode === 'create') {
      const res = await window.gitlabDesktop.createGitLabProjectRemote({
        instanceId: instance.id,
        accountId: account.id,
        name: formName.trim(),
        path: formPath.trim() || slugify(formName),
        namespaceId: projectDialog.targetGroup?.id,
        description: formDesc.trim(),
        visibility: formVis,
        initializeWithReadme: formInitReadme,
        defaultBranch: formBranch.trim() || 'main',
      });
      setSubmitting(false);
      if (!res.ok || !res.data) {
        pushToast('error', res.error || 'Failed to create project');
        return;
      }
      setProjectDialog(null);
      pushToast('success', `Created project "${res.data.pathWithNamespace}"`);
      await loadProjects();
    } else {
      const res = await window.gitlabDesktop.updateGitLabProjectRemote({
        instanceId: instance.id,
        accountId: account.id,
        projectId: projectDialog.project.id,
        name: formName.trim(),
        description: formDesc.trim(),
        visibility: formVis,
        defaultBranch: formBranch.trim() || undefined,
      });
      setSubmitting(false);
      if (!res.ok || !res.data) {
        pushToast('error', res.error || 'Failed to update project');
        return;
      }
      setProjectDialog(null);
      pushToast('success', `Updated project "${res.data.name}"`);
      await loadProjects();
    }
  };

  const handleArchiveProject = async (project: GitLabProject) => {
    if (!instance || !account) return;
    const nextArchive = !project.archived;
    const res = await window.gitlabDesktop.archiveGitLabProject({
      instanceId: instance.id,
      accountId: account.id,
      projectId: project.id,
      archive: nextArchive,
    });
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to update archive state');
      return;
    }
    pushToast('success', `${nextArchive ? 'Archived' : 'Unarchived'} "${project.name}"`);
    await loadProjects();
  };

  const handleTransferProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instance || !account || !transferDialog || !formTransferNs.trim() || submitting) return;
    setSubmitting(true);
    const nsValue = /^\d+$/.test(formTransferNs.trim())
      ? Number(formTransferNs.trim())
      : formTransferNs.trim();
    const res = await window.gitlabDesktop.transferGitLabProject({
      instanceId: instance.id,
      accountId: account.id,
      projectId: transferDialog.id,
      namespace: nsValue,
    });
    setSubmitting(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to transfer project');
      return;
    }
    setTransferDialog(null);
    pushToast('success', `Transferred to "${res.data.pathWithNamespace}"`);
    await loadProjects();
  };

  const handleDeleteProject = async (project: GitLabProject) => {
    if (!instance || !account) return;
    const typed = window.prompt(
      `DANGER: Delete project "${project.pathWithNamespace}" on ${instance.host}?\n\nType "${project.path}" to confirm:`
    );
    if (typed !== project.path) return;
    const res = await window.gitlabDesktop.deleteGitLabProjectRemote({
      instanceId: instance.id,
      accountId: account.id,
      projectId: project.id,
    });
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to delete project');
      return;
    }
    pushToast('info', `Deleted project "${project.pathWithNamespace}"`);
    await loadProjects();
  };

  const handleQuickClone = async (project: GitLabProject) => {
    if (!instance || !account || !config || cloningProjectId) return;
    const useSsh = config.settings.preferredCloneProtocol === 'ssh';
    const url = useSsh ? project.sshUrlToRepo : project.httpUrlToRepo;
    const baseDir = config.settings.defaultCloneDir.replace(/[\\/]+$/, '');
    const targetDir = `${baseDir}/${project.path}`;

    setCloningProjectId(project.id);
    const res = await window.gitlabDesktop.cloneRepository({
      url,
      targetDir,
      instanceId: instance.id,
      accountId: account.id,
      projectPath: project.pathWithNamespace,
    });
    setCloningProjectId(null);

    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Clone failed');
      return;
    }
    setConfig(res.data.config);
    pushToast('success', `Cloned "${project.name}" to ${targetDir}`);
    setActiveWorkspace('git');
    await refreshRepo();
  };

  const findLocalRepo = (project: GitLabProject) =>
    config?.repositories.find(
      (r) =>
        r.instanceId === instance?.id &&
        r.projectPath?.toLowerCase() === project.pathWithNamespace.toLowerCase()
    ) ?? null;

  const renderTreeNodes = (nodes: GroupTreeNode[], depth = 0) =>
    nodes.map((node) => {
      const g = node.group;
      const isSelected = selectedGroupId === g.id;
      const isExpanded = Boolean(expandedIds[g.id]);
      return (
        <div key={g.id}>
          <div
            onClick={() => {
              setSelectedGroupId(g.id);
              setDetailTab('projects');
            }}
            className="group flex cursor-pointer items-center justify-between gap-1 rounded-md py-1.5 pr-2 text-[12px] transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              paddingLeft: `${8 + depth * 14}px`,
              backgroundColor: isSelected ? 'var(--bg-active)' : undefined,
            }}
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void toggleExpand(g);
                }}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded hover:bg-black/10 dark:hover:bg-white/10"
                title="Expand subgroups"
              >
                {isExpanded ? (
                  <ChevronDown className="h-3 w-3 opacity-70" />
                ) : (
                  <ChevronRight className="h-3 w-3 opacity-70" />
                )}
              </button>
              {isExpanded ? (
                <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#fc6d26]" />
              ) : (
                <Folder className="h-3.5 w-3.5 shrink-0 text-[#fc6d26]" />
              )}
              <span className="truncate font-medium" title={g.fullPath}>
                {g.name}
              </span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openCreateGroup(g);
              }}
              className="rounded p-0.5 opacity-0 hover:bg-black/10 group-hover:opacity-100 dark:hover:bg-white/10"
              title={`Create subgroup inside ${g.name}`}
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
          {isExpanded && node.children.length > 0 && renderTreeNodes(node.children, depth + 1)}
        </div>
      );
    });

  if (!config) return null;

  if (config.accounts.length === 0) {
    return (
      <main
        className="flex flex-1 flex-col items-center justify-center p-8 text-center"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <Layers className="mb-3 h-10 w-10 text-[#fc6d26]" />
        <h2 className="text-[18px] font-semibold">Groups, Subgroups &amp; Projects</h2>
        <p className="mt-1 max-w-[420px] text-[13px]" style={{ color: 'var(--text-secondary)' }}>
          Sign in to one or more GitLab domains to browse and manage groups, nested subgroups, and
          projects directly from GitLab Desktop.
        </p>
        <button
          type="button"
          onClick={() => setActiveModal('accounts')}
          className="mt-4 rounded-md bg-[#fc6d26] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#e24329]"
        >
          Sign In to GitLab
        </button>
      </main>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-canvas)' }}>
      {/* Top Action Header */}
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-default)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <Layers className="h-4 w-4 text-[#fc6d26]" />
          <span className="text-[13px] font-semibold">Groups &amp; Projects</span>
          <Select
            value={selectedAccountId}
            onChange={setSelectedAccountId}
            className="max-w-[280px]"
            options={config.accounts.map((acc) => {
              const inst = config.instances.find((i) => i.id === acc.instanceId);
              return {
                value: acc.id,
                label: `@${acc.username} — ${inst?.name ?? inst?.host}`,
                dotColor: inst?.color,
              };
            })}
          />
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => openCreateGroup(null)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <FolderPlus className="h-3.5 w-3.5 text-[#fc6d26]" />
            <span>New Group</span>
          </button>
          {selectedGroup && (
            <button
              type="button"
              onClick={() => openCreateGroup(selectedGroup)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-default)' }}
            >
              <Plus className="h-3.5 w-3.5 text-[#fc6d26]" />
              <span>New Subgroup</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreateProject(selectedGroup)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#fc6d26] px-3 text-[12px] font-semibold text-white transition-colors hover:bg-[#e24329]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Project</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void loadGroups();
              void loadProjects();
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-default)' }}
            title="Refresh groups and projects"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingGroups || loadingProjects ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Split: Left Group/Subgroup Tree + Right Group Details & Projects */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Tree Sidebar */}
        <aside
          className="flex w-[260px] shrink-0 flex-col border-r"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-default)',
          }}
        >
          <div className="border-b p-2" style={{ borderColor: 'var(--border-muted)' }}>
            <div
              className="flex items-center gap-1.5 rounded-md border px-2 py-1"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-default)',
              }}
            >
              <Search className="h-3.5 w-3.5 opacity-50" />
              <input
                value={groupSearch}
                onChange={(e) => setGroupSearch(e.target.value)}
                placeholder="Filter groups & subgroups..."
                className="w-full bg-transparent text-[12px] outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-1.5">
            {/* All My Projects root */}
            <div
              onClick={() => {
                setSelectedGroupId(null);
                setDetailTab('projects');
              }}
              className="mb-1 flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-[12px] font-semibold transition-colors hover:bg-[var(--bg-hover)]"
              style={{ backgroundColor: selectedGroupId === null ? 'var(--bg-active)' : undefined }}
            >
              <FolderGit2 className="h-4 w-4 text-[#fc6d26]" />
              <span>All My Projects</span>
            </div>

            <div
              className="mt-2 px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide"
              style={{ color: 'var(--text-muted)' }}
            >
              Groups &amp; Subgroups ({groups.length})
            </div>

            {loadingGroups ? (
              <div className="flex items-center gap-2 px-3 py-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Loading groups...</span>
              </div>
            ) : groupTree.length === 0 ? (
              <div className="px-3 py-4 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                No groups found.
              </div>
            ) : (
              renderTreeNodes(groupTree)
            )}
          </div>
        </aside>

        {/* Right Detail & Projects Pane */}
        <main className="flex flex-1 flex-col overflow-hidden">
          {/* Selected Group Banner */}
          {selectedGroup && (
            <div
              className="shrink-0 border-b px-5 py-3.5"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[16px] font-semibold">{selectedGroup.name}</h2>
                    <VisibilityBadge visibility={selectedGroup.visibility} />
                    <span
                      className="font-mono-code text-[11px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {selectedGroup.fullPath}
                    </span>
                  </div>
                  {selectedGroup.description && (
                    <p className="mt-1 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                      {selectedGroup.description}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditGroup(selectedGroup)}
                    className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-default)' }}
                  >
                    <Pencil className="h-3 w-3" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.gitlabDesktop.openExternalUrl(selectedGroup.webUrl)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-default)' }}
                    title="Open group in GitLab"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteGroup(selectedGroup)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border text-rose-500 hover:bg-rose-500/10"
                    style={{ borderColor: 'var(--border-default)' }}
                    title="Delete group"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Direct Subgroups Pills */}
              {directSubgroups.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Subgroups:
                  </span>
                  {directSubgroups.map((sg) => (
                    <button
                      key={sg.id}
                      type="button"
                      onClick={() => {
                        setSelectedGroupId(sg.id);
                        setExpandedIds((p) => ({ ...p, [selectedGroup.id]: true }));
                      }}
                      className="flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors hover:border-[#fc6d26] hover:text-[#fc6d26]"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-default)',
                      }}
                    >
                      <Folder className="h-3 w-3 text-[#fc6d26]" />
                      <span>{sg.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Group Sub-Tabs: Projects | Members */}
              <div className="mt-3 flex items-center gap-4 text-[12px] font-semibold">
                <button
                  type="button"
                  onClick={() => setDetailTab('projects')}
                  className={`border-b-2 pb-1 ${
                    detailTab === 'projects'
                      ? 'border-[#fc6d26] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)]'
                  }`}
                >
                  Projects ({projects.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailTab('members')}
                  className={`flex items-center gap-1 border-b-2 pb-1 ${
                    detailTab === 'members'
                      ? 'border-[#fc6d26] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)]'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  <span>Members</span>
                </button>
              </div>
            </div>
          )}

          {detailTab === 'members' && selectedGroup ? (
            <div className="flex-1 overflow-y-auto p-4">
              {loadingMembers ? (
                <div className="flex items-center gap-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading group members...</span>
                </div>
              ) : members.length === 0 ? (
                <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  No members returned (you may need Reporter+ access to view group members).
                </div>
              ) : (
                <div className="space-y-1.5">
                  {members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-lg border px-3.5 py-2.5"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-default)',
                      }}
                    >
                      <div>
                        <div className="text-[13px] font-semibold">
                          {m.name}{' '}
                          <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                            @{m.username}
                          </span>
                        </div>
                        {m.expiresAt && (
                          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            Expires {m.expiresAt}
                          </div>
                        )}
                      </div>
                      <span
                        className="rounded-md px-2 py-0.5 text-[11px] font-medium"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent)',
                        }}
                      >
                        {formatAccessLevel(m.accessLevel)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Filter Bar */}
              <div
                className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2"
                style={{ borderColor: 'var(--border-muted)' }}
              >
                <div
                  className="flex h-8 min-w-[220px] flex-1 items-center gap-1.5 rounded-md border px-2.5"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                  }}
                >
                  <Search className="h-3.5 w-3.5 opacity-55" />
                  <input
                    value={projectSearch}
                    onChange={(e) => setProjectSearch(e.target.value)}
                    placeholder={
                      selectedGroup
                        ? `Search projects in ${selectedGroup.name}...`
                        : 'Search all your GitLab projects...'
                    }
                    className="w-full bg-transparent text-[12px] outline-none"
                  />
                </div>

                <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {selectedGroup && (
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={includeSubgroups}
                        onChange={(e) => setIncludeSubgroups(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                      />
                      <span>Include subgroups</span>
                    </label>
                  )}
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={showArchived}
                      onChange={(e) => setShowArchived(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                    />
                    <span>Show archived</span>
                  </label>
                </div>
              </div>

              {/* Projects List */}
              <div className="flex-1 overflow-y-auto p-4">
                {loadingProjects ? (
                  <div
                    className="flex h-40 items-center justify-center gap-2 text-[12px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading projects...</span>
                  </div>
                ) : projects.length === 0 ? (
                  <div
                    className="flex h-40 flex-col items-center justify-center gap-2 text-center text-[12px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span>No projects found in this scope.</span>
                    <button
                      type="button"
                      onClick={() => openCreateProject(selectedGroup)}
                      className="font-medium text-[#fc6d26] hover:underline"
                    >
                      + Create a new project here
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {projects.map((p) => {
                      const localRepo = findLocalRepo(p);
                      const isCloning = cloningProjectId === p.id;
                      return (
                        <div
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3.5 transition-colors hover:bg-[var(--bg-subtle)]"
                          style={{ borderColor: 'var(--border-default)' }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-[13px] font-semibold">
                                {p.name}
                              </span>
                              <VisibilityBadge visibility={p.visibility} />
                              {p.archived && (
                                <span className="rounded bg-zinc-500/20 px-1.5 py-[1px] text-[10px] font-medium text-zinc-500">
                                  Archived
                                </span>
                              )}
                              {localRepo && (
                                <span className="rounded bg-emerald-500/15 px-1.5 py-[1px] text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                  Cloned locally
                                </span>
                              )}
                            </div>
                            <div
                              className="mt-0.5 truncate font-mono-code text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {p.pathWithNamespace}
                              {p.defaultBranch ? ` · ${p.defaultBranch}` : ''}
                            </div>
                            {p.description && (
                              <p
                                className="mt-1 line-clamp-2 text-[12px]"
                                style={{ color: 'var(--text-secondary)' }}
                              >
                                {p.description}
                              </p>
                            )}
                            <div
                              className="mt-1.5 flex items-center gap-3 text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              <span className="flex items-center gap-1">
                                <Star className="h-3 w-3" /> {p.starCount}
                              </span>
                              <span className="flex items-center gap-1">
                                <GitFork className="h-3 w-3" /> {p.forksCount}
                              </span>
                              <span>Updated {formatRelativeTime(p.lastActivityAt)}</span>
                            </div>
                          </div>

                          {/* Project Actions */}
                          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                            {localRepo ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await selectRepository(localRepo.id);
                                  setActiveWorkspace('git');
                                }}
                                className="inline-flex h-7 items-center gap-1 rounded-md bg-[#fc6d26] px-2.5 text-[11px] font-semibold text-white hover:bg-[#e24329]"
                              >
                                <FolderGit2 className="h-3.5 w-3.5" />
                                <span>Open Repo</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={Boolean(cloningProjectId)}
                                onClick={() => void handleQuickClone(p)}
                                className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium hover:border-[#fc6d26] hover:text-[#fc6d26] disabled:opacity-45"
                                style={{ borderColor: 'var(--border-default)' }}
                                title={`Clone via ${config.settings.preferredCloneProtocol.toUpperCase()} into ${config.settings.defaultCloneDir}`}
                              >
                                {isCloning ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <Download className="h-3.5 w-3.5" />
                                )}
                                <span>{isCloning ? 'Cloning...' : 'Clone'}</span>
                              </button>
                            )}

                            {instance && account && (
                              <button
                                type="button"
                                onClick={() =>
                                  openProjectPipelines({
                                    instanceId: instance.id,
                                    accountId: account.id,
                                    projectIdOrPath: p.pathWithNamespace,
                                    projectName: p.name,
                                    defaultBranch: p.defaultBranch ?? 'main',
                                  })
                                }
                                className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                                style={{ borderColor: 'var(--border-default)' }}
                                title="Open CI/CD Pipelines & Jobs"
                              >
                                <Rocket className="h-3.5 w-3.5 text-sky-500" />
                                <span>CI/CD</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openEditProject(p)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
                              style={{ borderColor: 'var(--border-default)' }}
                              title="Edit project settings"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFormTransferNs('');
                                setTransferDialog(p);
                              }}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
                              style={{ borderColor: 'var(--border-default)' }}
                              title="Transfer project to another group/subgroup"
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleArchiveProject(p)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
                              style={{ borderColor: 'var(--border-default)' }}
                              title={p.archived ? 'Unarchive project' : 'Archive project'}
                            >
                              {p.archived ? (
                                <ArchiveRestore className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <Archive className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void window.gitlabDesktop.openExternalUrl(p.webUrl)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
                              style={{ borderColor: 'var(--border-default)' }}
                              title="Open in GitLab"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteProject(p)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border text-rose-500 hover:bg-rose-500/10"
                              style={{ borderColor: 'var(--border-default)' }}
                              title="Delete project"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </main>
      </div>

      {/* Create / Edit Group or Subgroup Modal */}
      {groupDialog && (
        <ModalShell
          title={
            groupDialog.mode === 'create'
              ? groupDialog.parentGroup
                ? `Create Subgroup under "${groupDialog.parentGroup.fullPath}"`
                : 'Create New Group'
              : `Edit Group "${groupDialog.group.name}"`
          }
          widthClass="max-w-[480px]"
          onClose={() => setGroupDialog(null)}
        >
          <form onSubmit={(e) => void handleSubmitGroup(e)} className="space-y-3.5 p-5">
            <div>
              <label className="mb-1 block text-[12px] font-medium">Name *</label>
              <input
                required
                autoFocus
                value={formName}
                onChange={(e) => {
                  setFormName(e.target.value);
                  if (groupDialog.mode === 'create') {
                    setFormPath(slugify(e.target.value));
                  }
                }}
                placeholder="Platform Engineering"
                className="w-full rounded-md border px-3 py-2 text-[13px] outline-none focus:border-[#fc6d26]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
              />
            </div>

            {groupDialog.mode === 'create' && (
              <div>
                <label className="mb-1 block text-[12px] font-medium">URL Path Slug *</label>
                <input
                  required
                  value={formPath}
                  onChange={(e) => setFormPath(e.target.value)}
                  placeholder="platform-engineering"
                  className="w-full rounded-md border px-3 py-2 font-mono-code text-[12px] outline-none focus:border-[#fc6d26]"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-[12px] font-medium">Description</label>
              <textarea
                rows={3}
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                className="w-full resize-none rounded-md border px-3 py-2 text-[12px] outline-none focus:border-[#fc6d26]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
              />
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium">Visibility</label>
              <Select
                value={formVis}
                onChange={(v) => setFormVis(v as 'private' | 'internal' | 'public')}
                className="w-full"
                options={[
                  { value: 'private', label: 'Private', dotColor: '#f59e0b' },
                  { value: 'internal', label: 'Internal', dotColor: '#38bdf8' },
                  { value: 'public', label: 'Public', dotColor: '#10b981' },
                ]}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setGroupDialog(null)}
                className="rounded-md border px-3.5 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!formName.trim() || submitting}
                className="rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
              >
                {submitting
                  ? 'Saving...'
                  : groupDialog.mode === 'create'
                    ? 'Create'
                    : 'Save Changes'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Create / Edit Project Modal */}
      {projectDialog && (
        <ModalShell
          title={
            projectDialog.mode === 'create'
              ? projectDialog.targetGroup
                ? `Create Project in "${projectDialog.targetGroup.fullPath}"`
                : 'Create Personal GitLab Project'
              : `Edit Project "${projectDialog.project.name}"`
          }
          widthClass="max-w-[500px]"
          onClose={() => setProjectDialog(null)}
        >
          <form onSubmit={(e) => void handleSubmitProject(e)} className="space-y-3.5 p-5">
            <div>
              <label className="mb-1 block text-[12px] font-medium">Project Name *</label>
              <input
                required
                autoFocus
                value={formName}
                onChange={(e) => {
                  setFormName(e.target.value);
                  if (projectDialog.mode === 'create') setFormPath(slugify(e.target.value));
                }}
                placeholder="billing-service"
                className="w-full rounded-md border px-3 py-2 text-[13px] outline-none focus:border-[#fc6d26]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
              />
            </div>

            {projectDialog.mode === 'create' && (
              <div>
                <label className="mb-1 block text-[12px] font-medium">Repository Slug</label>
                <input
                  value={formPath}
                  onChange={(e) => setFormPath(e.target.value)}
                  placeholder="billing-service"
                  className="w-full rounded-md border px-3 py-2 font-mono-code text-[12px] outline-none focus:border-[#fc6d26]"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-[12px] font-medium">Description</label>
              <textarea
                rows={3}
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                className="w-full resize-none rounded-md border px-3 py-2 text-[12px] outline-none focus:border-[#fc6d26]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[12px] font-medium">Visibility</label>
                <Select
                  value={formVis}
                  onChange={(v) => setFormVis(v as 'private' | 'internal' | 'public')}
                  className="w-full"
                  options={[
                    { value: 'private', label: 'Private', dotColor: '#f59e0b' },
                    { value: 'internal', label: 'Internal', dotColor: '#38bdf8' },
                    { value: 'public', label: 'Public', dotColor: '#10b981' },
                  ]}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium">Default Branch</label>
                <input
                  value={formBranch}
                  onChange={(e) => setFormBranch(e.target.value)}
                  className="w-full rounded-md border px-2.5 py-2 font-mono-code text-[12px]"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                />
              </div>
            </div>

            {projectDialog.mode === 'create' && (
              <label className="flex cursor-pointer items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={formInitReadme}
                  onChange={(e) => setFormInitReadme(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>Initialize repository with README.md</span>
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProjectDialog(null)}
                className="rounded-md border px-3.5 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!formName.trim() || submitting}
                className="rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
              >
                {submitting
                  ? 'Saving...'
                  : projectDialog.mode === 'create'
                    ? 'Create Project'
                    : 'Save Changes'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Transfer Project Modal */}
      {transferDialog && (
        <ModalShell
          title={`Transfer "${transferDialog.name}"`}
          subtitle={`Current namespace: ${transferDialog.pathWithNamespace}`}
          widthClass="max-w-[460px]"
          onClose={() => setTransferDialog(null)}
        >
          <form onSubmit={(e) => void handleTransferProject(e)} className="space-y-4 p-5">
            <div>
              <label className="mb-1 block text-[12px] font-medium">
                Destination Group / Subgroup
              </label>
              <Select
                value={formTransferNs}
                onChange={setFormTransferNs}
                placeholder="Select destination group..."
                className="w-full"
                options={groups.map((g) => ({
                  value: String(g.id),
                  label: g.fullPath,
                  description: `ID: ${g.id}`,
                }))}
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTransferDialog(null)}
                className="rounded-md border px-3.5 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!formTransferNs || submitting}
                className="rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
              >
                {submitting ? 'Transferring...' : 'Transfer Project'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
};
