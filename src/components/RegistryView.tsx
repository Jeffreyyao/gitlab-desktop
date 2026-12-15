import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Container,
  Copy,
  ExternalLink,
  FileArchive,
  Folder,
  FolderOpen,
  Globe,
  Loader2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Server,
  Tag,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type {
  ExternalRegistry,
  ExternalRegistryRepo,
  ExternalRegistryTag,
  GitLabContainerRepository,
  GitLabContainerTag,
  GitLabGroup,
  GitLabPackage,
  GitLabPackageFile,
  GitLabProject,
} from '../types';
import { formatBytes, formatRelativeTime } from '../utils/format';
import { ModalShell } from './modals/ModalShell';
import { Select } from './ui/Select';

type RegistryTab = 'containers' | 'packages' | 'external';

const PACKAGE_TYPE_OPTIONS = [
  { value: 'all', label: 'All types' },
  { value: 'npm', label: 'npm' },
  { value: 'pypi', label: 'PyPI' },
  { value: 'maven', label: 'Maven' },
  { value: 'generic', label: 'Generic' },
  { value: 'nuget', label: 'NuGet' },
  { value: 'golang', label: 'Go' },
  { value: 'helm', label: 'Helm' },
  { value: 'composer', label: 'Composer' },
  { value: 'conan', label: 'Conan' },
  { value: 'rubygems', label: 'RubyGems' },
  { value: 'terraform_module', label: 'Terraform' },
  { value: 'ml_model', label: 'ML Model' },
];

const REGISTRY_COLORS = ['#1F75CB', '#6E49CB', '#FC6D26', '#108548', '#D93870', '#E09B13', '#0E7C7B'];

const LAST_REGISTRY_TAB_KEY = 'gitlab-desktop:registry:lastTab';
const LAST_EXTERNAL_REGISTRY_ID_KEY = 'gitlab-desktop:registry:lastExternalRegistryId';

function loadSavedRegistryTab(): RegistryTab | null {
  try {
    const val = window.localStorage.getItem(LAST_REGISTRY_TAB_KEY);
    if (val === 'containers' || val === 'packages' || val === 'external') return val;
  } catch {
    // ignore storage errors
  }
  return null;
}

function loadSavedExternalRegistryId(): string | null {
  try {
    return window.localStorage.getItem(LAST_EXTERNAL_REGISTRY_ID_KEY);
  } catch {
    return null;
  }
}

export const RegistryView: React.FC = () => {
  const { config, setConfig, selectedRegistryTarget, setActiveModal, pushToast } = useAppStore();

  const activeRepo = config?.repositories.find((r) => r.id === config.activeRepositoryId) ?? null;
  const externalRegistries = config?.externalRegistries ?? [];

  const activeAccount = useMemo(() => {
    const accId =
      selectedRegistryTarget?.accountId ??
      activeRepo?.accountId ??
      config?.activeAccountId ??
      config?.accounts[0]?.id;
    return config?.accounts.find((a) => a.id === accId) ?? null;
  }, [
    selectedRegistryTarget?.accountId,
    activeRepo?.accountId,
    config?.activeAccountId,
    config?.accounts,
  ]);

  const activeInstance = useMemo(() => {
    if (!activeAccount) return null;
    return config?.instances.find((i) => i.id === activeAccount.instanceId) ?? null;
  }, [activeAccount, config?.instances]);

  const [registryTab, setRegistryTab] = useState<RegistryTab>(() => {
    const saved = loadSavedRegistryTab();
    if (saved) return saved;
    return config && config.accounts.length === 0 && (config.externalRegistries?.length ?? 0) > 0
      ? 'external'
      : 'containers';
  });
  const [availableGroups, setAvailableGroups] = useState<GitLabGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [availableProjects, setAvailableProjects] = useState<GitLabProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  const [selectedProjectPath, setSelectedProjectPath] = useState<string>(
    selectedRegistryTarget?.projectIdOrPath
      ? String(selectedRegistryTarget.projectIdOrPath)
      : activeRepo?.projectPath ?? ''
  );

  useEffect(() => {
    if (selectedRegistryTarget?.projectIdOrPath) {
      setSelectedProjectPath(String(selectedRegistryTarget.projectIdOrPath));
    }
  }, [selectedRegistryTarget?.projectIdOrPath]);

  // GitLab Container Registry state
  const [containerRepos, setContainerRepos] = useState<GitLabContainerRepository[]>([]);
  const [loadingContainers, setLoadingContainers] = useState(false);
  const [containerError, setContainerError] = useState<string | null>(null);
  const [repoSearch, setRepoSearch] = useState('');
  const [selectedContainerRepoId, setSelectedContainerRepoId] = useState<number | null>(null);
  const [containerTags, setContainerTags] = useState<GitLabContainerTag[]>([]);
  const [loadingTags, setLoadingTags] = useState(false);
  const [tagSearch, setTagSearch] = useState('');
  const [tagDetails, setTagDetails] = useState<Record<string, GitLabContainerTag>>({});
  const [loadingTagDetailName, setLoadingTagDetailName] = useState<string | null>(null);

  // GitLab Package Registry state
  const [packages, setPackages] = useState<GitLabPackage[]>([]);
  const [loadingPackages, setLoadingPackages] = useState(false);
  const [packageError, setPackageError] = useState<string | null>(null);
  const [packageType, setPackageType] = useState('all');
  const [packageSearch, setPackageSearch] = useState('');
  const [selectedPackageId, setSelectedPackageId] = useState<number | null>(null);
  const [packageFiles, setPackageFiles] = useState<GitLabPackageFile[]>([]);
  const [loadingPackageFiles, setLoadingPackageFiles] = useState(false);

  // External Container Registries state
  const [selectedExtRegistryId, setSelectedExtRegistryId] = useState<string>(() => {
    const savedId = loadSavedExternalRegistryId();
    if (savedId && externalRegistries.some((r) => r.id === savedId)) {
      return savedId;
    }
    return externalRegistries[0]?.id ?? '';
  });

  // Persist last selected registry tab & external registry across restarts
  useEffect(() => {
    try {
      window.localStorage.setItem(LAST_REGISTRY_TAB_KEY, registryTab);
    } catch {
      // ignore storage errors
    }
  }, [registryTab]);

  useEffect(() => {
    if (!selectedExtRegistryId) return;
    try {
      window.localStorage.setItem(LAST_EXTERNAL_REGISTRY_ID_KEY, selectedExtRegistryId);
    } catch {
      // ignore storage errors
    }
  }, [selectedExtRegistryId]);
  const [extRepos, setExtRepos] = useState<ExternalRegistryRepo[]>([]);
  const [loadingExtRepos, setLoadingExtRepos] = useState(false);
  const [extError, setExtError] = useState<string | null>(null);
  const [extRepoSearch, setExtRepoSearch] = useState('');
  const [selectedExtRepoPath, setSelectedExtRepoPath] = useState<string | null>(null);
  const [extTags, setExtTags] = useState<ExternalRegistryTag[]>([]);
  const [loadingExtTags, setLoadingExtTags] = useState(false);
  const [extTagSearch, setExtTagSearch] = useState('');
  const [extTagDetails, setExtTagDetails] = useState<Record<string, ExternalRegistryTag>>({});
  const [loadingExtTagDetailName, setLoadingExtTagDetailName] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  const toggleRepoGroup = (key: string) => {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Add / Edit External Registry Modal state
  const [regModal, setRegModal] = useState<null | { mode: 'create' | 'edit'; existing?: ExternalRegistry }>(null);
  const [regName, setRegName] = useState('');
  const [regUrl, setRegUrl] = useState('');
  const [regKind, setRegKind] = useState<'auto' | 'docker-v2' | 'harbor'>('auto');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regAllowInsecure, setRegAllowInsecure] = useState(false);
  const [regColor, setRegColor] = useState(REGISTRY_COLORS[0]);
  const [regTesting, setRegTesting] = useState(false);
  const [regTestResult, setRegTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [regSaving, setRegSaving] = useState(false);

  // Keep selectedExtRegistryId valid when registries list changes
  useEffect(() => {
    if (externalRegistries.length === 0) {
      setSelectedExtRegistryId('');
      return;
    }
    if (!externalRegistries.some((r) => r.id === selectedExtRegistryId)) {
      setSelectedExtRegistryId(externalRegistries[0].id);
    }
  }, [externalRegistries, selectedExtRegistryId]);

  const selectedExtRegistry = useMemo(
    () => externalRegistries.find((r) => r.id === selectedExtRegistryId) ?? null,
    [externalRegistries, selectedExtRegistryId]
  );

  const selectedExtRepo = useMemo(
    () => extRepos.find((r) => r.fullPath === selectedExtRepoPath) ?? null,
    [extRepos, selectedExtRepoPath]
  );

  // 1. Load GitLab groups for active account
  useEffect(() => {
    if (!activeAccount) {
      setAvailableGroups([]);
      setSelectedGroupId('all');
      return;
    }
    let cancelled = false;
    void window.gitlabDesktop
      .listGitLabGroups({
        instanceId: activeAccount.instanceId,
        accountId: activeAccount.id,
      })
      .then((res) => {
        if (cancelled || !res.ok || !res.data) return;
        const sorted = [...res.data].sort((a, b) => a.fullPath.localeCompare(b.fullPath));
        setAvailableGroups(sorted);
        if (selectedProjectPath) {
          const parts = selectedProjectPath.split('/');
          if (parts.length > 1) {
            const nsPath = parts.slice(0, -1).join('/').toLowerCase();
            const match = sorted.find((g) => g.fullPath.toLowerCase() === nsPath);
            if (match) setSelectedGroupId(String(match.id));
          }
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeAccount?.id, activeAccount?.instanceId]);

  // 2. Load GitLab projects for selected group
  useEffect(() => {
    if (!activeAccount) {
      setAvailableProjects([]);
      return;
    }
    let cancelled = false;
    setLoadingProjects(true);
    const req =
      selectedGroupId !== 'all'
        ? window.gitlabDesktop.listGroupProjects({
            instanceId: activeAccount.instanceId,
            accountId: activeAccount.id,
            groupId: Number(selectedGroupId),
            includeSubgroups: config?.settings.includeSubgroupProjects ?? true,
            archived: config?.settings.showArchivedProjects ? undefined : false,
            perPage: config?.settings.projectsPerPage ?? 50,
          })
        : window.gitlabDesktop.listGitLabProjects({
            instanceId: activeAccount.instanceId,
            accountId: activeAccount.id,
            archived: config?.settings.showArchivedProjects ? undefined : false,
            perPage: config?.settings.projectsPerPage ?? 50,
          });
    void req.then((res) => {
      if (cancelled) return;
      setLoadingProjects(false);
      if (res.ok && res.data) {
        setAvailableProjects(res.data);
        if (!selectedProjectPath && selectedGroupId === 'all' && res.data[0]) {
          setSelectedProjectPath(res.data[0].pathWithNamespace);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    activeAccount?.id,
    activeAccount?.instanceId,
    selectedGroupId,
    config?.settings.includeSubgroupProjects,
    config?.settings.showArchivedProjects,
    config?.settings.projectsPerPage,
  ]);

  const effectiveTarget = useMemo(() => {
    if (selectedProjectPath) return { projectIdOrPath: selectedProjectPath };
    if (selectedGroupId !== 'all') return { groupId: Number(selectedGroupId) };
    return null;
  }, [selectedProjectPath, selectedGroupId]);

  // 3. Load GitLab Container Repositories
  const loadContainerRepos = useCallback(async () => {
    if (!activeAccount || !effectiveTarget) {
      setContainerRepos([]);
      return;
    }
    setLoadingContainers(true);
    setContainerError(null);
    const res = await window.gitlabDesktop.listContainerRepositories({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      ...effectiveTarget,
    });
    setLoadingContainers(false);
    if (res.ok && res.data) {
      setContainerRepos(res.data);
      setSelectedContainerRepoId((prev) => {
        if (prev && res.data!.some((r) => r.id === prev)) return prev;
        return res.data![0]?.id ?? null;
      });
    } else {
      setContainerRepos([]);
      setSelectedContainerRepoId(null);
      setContainerError(res.error || 'Could not load Container Registry');
    }
  }, [activeAccount, effectiveTarget]);

  const selectedContainerRepo = useMemo(
    () => containerRepos.find((r) => r.id === selectedContainerRepoId) ?? null,
    [containerRepos, selectedContainerRepoId]
  );

  // 4. Load Tags for Selected GitLab Container Repository
  const loadContainerTags = useCallback(
    async (repo: GitLabContainerRepository) => {
      if (!activeAccount) return;
      setLoadingTags(true);
      setTagDetails({});
      const res = await window.gitlabDesktop.listContainerTags({
        instanceId: activeAccount.instanceId,
        accountId: activeAccount.id,
        projectIdOrPath: repo.projectId,
        repositoryId: repo.id,
      });
      setLoadingTags(false);
      if (res.ok && res.data) {
        setContainerTags(res.data);
        const initialBatch = res.data.slice(0, 12);
        void Promise.all(
          initialBatch.map((tag) =>
            window.gitlabDesktop
              .getContainerTagDetail({
                instanceId: activeAccount.instanceId,
                accountId: activeAccount.id,
                projectIdOrPath: repo.projectId,
                repositoryId: repo.id,
                tagName: tag.name,
              })
              .then((detailRes) => {
                if (detailRes.ok && detailRes.data) {
                  setTagDetails((prev) => ({ ...prev, [tag.name]: detailRes.data! }));
                }
              })
          )
        );
      } else {
        setContainerTags([]);
        if (res.error) pushToast('error', res.error);
      }
    },
    [activeAccount, pushToast]
  );

  // 5. Load GitLab Packages
  const loadPackages = useCallback(async () => {
    if (!activeAccount || !effectiveTarget) {
      setPackages([]);
      return;
    }
    setLoadingPackages(true);
    setPackageError(null);
    const res = await window.gitlabDesktop.listPackages({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      ...effectiveTarget,
      packageType,
      packageName: packageSearch.trim() || undefined,
    });
    setLoadingPackages(false);
    if (res.ok && res.data) {
      setPackages(res.data);
      setSelectedPackageId((prev) => {
        if (prev && res.data!.some((p) => p.id === prev)) return prev;
        return res.data![0]?.id ?? null;
      });
    } else {
      setPackages([]);
      setSelectedPackageId(null);
      setPackageError(res.error || 'Could not load Package Registry');
    }
  }, [activeAccount, effectiveTarget, packageType, packageSearch]);

  const selectedPackage = useMemo(
    () => packages.find((p) => p.id === selectedPackageId) ?? null,
    [packages, selectedPackageId]
  );

  // 6. Load GitLab Package Files
  const loadPackageFiles = useCallback(
    async (pkg: GitLabPackage) => {
      if (!activeAccount) return;
      const projectRef = pkg.projectId ?? selectedProjectPath;
      if (!projectRef) return;
      setLoadingPackageFiles(true);
      const res = await window.gitlabDesktop.listPackageFiles({
        instanceId: activeAccount.instanceId,
        accountId: activeAccount.id,
        projectIdOrPath: projectRef,
        packageId: pkg.id,
      });
      setLoadingPackageFiles(false);
      if (res.ok && res.data) {
        setPackageFiles(res.data);
      } else {
        setPackageFiles([]);
        if (res.error) pushToast('error', res.error);
      }
    },
    [activeAccount, selectedProjectPath, pushToast]
  );

  // 7. Load External Registry Repositories
  const loadExtRepos = useCallback(async () => {
    if (!selectedExtRegistry) {
      setExtRepos([]);
      setSelectedExtRepoPath(null);
      setExtError(null);
      return;
    }
    setLoadingExtRepos(true);
    setExtError(null);
    const res = await window.gitlabDesktop.listExternalRegistryRepos({
      registryId: selectedExtRegistry.id,
    });
    setLoadingExtRepos(false);
    if (res.ok && res.data) {
      setExtRepos(res.data);
      setSelectedExtRepoPath((prev) => {
        if (prev && res.data!.some((r) => r.fullPath === prev)) return prev;
        return res.data![0]?.fullPath ?? null;
      });
    } else {
      setExtRepos([]);
      setSelectedExtRepoPath(null);
      setExtError(res.error || 'Could not load repositories from external registry');
    }
  }, [selectedExtRegistry]);

  // 8. Load Tags for Selected External Registry Repo
  const loadExtTags = useCallback(
    async (repo: ExternalRegistryRepo) => {
      if (!selectedExtRegistry) return;
      setLoadingExtTags(true);
      setExtTagDetails({});
      const res = await window.gitlabDesktop.listExternalRegistryTags({
        registryId: selectedExtRegistry.id,
        repoFullPath: repo.fullPath,
        detectedKind: repo.detectedKind,
      });
      setLoadingExtTags(false);
      if (res.ok && res.data) {
        setExtTags(res.data);
        // For Docker/OCI v2 (tags/list returns only tag names), hydrate metadata for first 12 tags
        if (repo.detectedKind === 'docker-v2') {
          const batch = res.data.slice(0, 12);
          void Promise.all(
            batch.map((t) =>
              window.gitlabDesktop
                .getExternalRegistryTagDetail({
                  registryId: selectedExtRegistry.id,
                  repoFullPath: repo.fullPath,
                  tagName: t.name,
                })
                .then((d) => {
                  if (d.ok && d.data) {
                    setExtTagDetails((prev) => ({ ...prev, [t.name]: d.data! }));
                  }
                })
            )
          );
        }
      } else {
        setExtTags([]);
        if (res.error) pushToast('error', res.error);
      }
    },
    [selectedExtRegistry, pushToast]
  );

  useEffect(() => {
    if (registryTab === 'containers') {
      void loadContainerRepos();
    } else if (registryTab === 'packages') {
      const t = setTimeout(() => void loadPackages(), 150);
      return () => clearTimeout(t);
    } else if (registryTab === 'external') {
      void loadExtRepos();
    }
  }, [registryTab, loadContainerRepos, loadPackages, loadExtRepos]);

  useEffect(() => {
    if (registryTab === 'containers' && selectedContainerRepo) {
      void loadContainerTags(selectedContainerRepo);
    } else if (!selectedContainerRepo) {
      setContainerTags([]);
    }
  }, [registryTab, selectedContainerRepo?.id]);

  useEffect(() => {
    if (registryTab === 'packages' && selectedPackage) {
      void loadPackageFiles(selectedPackage);
    } else if (!selectedPackage) {
      setPackageFiles([]);
    }
  }, [registryTab, selectedPackage?.id]);

  useEffect(() => {
    if (registryTab === 'external' && selectedExtRepo) {
      void loadExtTags(selectedExtRepo);
    } else if (!selectedExtRepo) {
      setExtTags([]);
    }
  }, [registryTab, selectedExtRegistry?.id, selectedExtRepo?.fullPath]);

  const filteredContainerRepos = useMemo(() => {
    const q = repoSearch.trim().toLowerCase();
    if (!q) return containerRepos;
    return containerRepos.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.path.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q)
    );
  }, [containerRepos, repoSearch]);

  const filteredContainerTags = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    if (!q) return containerTags;
    return containerTags.filter((t) => t.name.toLowerCase().includes(q));
  }, [containerTags, tagSearch]);

  const filteredExtRepos = useMemo(() => {
    const q = extRepoSearch.trim().toLowerCase();
    if (!q) return extRepos;
    return extRepos.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.fullPath.toLowerCase().includes(q) ||
        (r.projectName?.toLowerCase().includes(q) ?? false)
    );
  }, [extRepos, extRepoSearch]);

  const groupedGitLabContainerRepos = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        fullPath: string;
        items: Array<{ repo: GitLabContainerRepository; imageLabel: string }>;
      }
    >();

    for (const repo of filteredContainerRepos) {
      const hasSubImage =
        Boolean(repo.name) && repo.path.endsWith(`/${repo.name}`) && repo.path.length > repo.name.length + 1;
      const ownerPath = hasSubImage
        ? repo.path.slice(0, -(repo.name.length + 1))
        : repo.path;
      const imageLabel = hasSubImage ? repo.name : repo.name || '(root image)';
      const leafLabel = ownerPath.split('/').pop() || ownerPath;

      if (!map.has(ownerPath)) {
        map.set(ownerPath, {
          key: `gl:${ownerPath}`,
          label: leafLabel,
          fullPath: ownerPath,
          items: [],
        });
      }
      map.get(ownerPath)!.items.push({ repo, imageLabel });
    }

    const groups = Array.from(map.values()).sort((a, b) => a.fullPath.localeCompare(b.fullPath));
    for (const g of groups) {
      g.items.sort((a, b) => a.imageLabel.localeCompare(b.imageLabel));
    }
    return groups;
  }, [filteredContainerRepos]);

  const groupedExtRepos = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        fullPath: string;
        items: ExternalRegistryRepo[];
      }
    >();

    for (const repo of filteredExtRepos) {
      const slashIdx = repo.fullPath.lastIndexOf('/');
      const groupPath =
        repo.projectName || (slashIdx > 0 ? repo.fullPath.slice(0, slashIdx) : '(root)');
      const label = groupPath === '(root)' ? 'root' : groupPath;

      if (!map.has(groupPath)) {
        map.set(groupPath, {
          key: `ext:${groupPath}`,
          label,
          fullPath: groupPath,
          items: [],
        });
      }
      map.get(groupPath)!.items.push(repo);
    }

    const groups = Array.from(map.values()).sort((a, b) => {
      if (a.fullPath === '(root)') return 1;
      if (b.fullPath === '(root)') return -1;
      return a.fullPath.localeCompare(b.fullPath);
    });
    for (const g of groups) {
      g.items.sort((a, b) => a.name.localeCompare(b.name));
    }
    return groups;
  }, [filteredExtRepos]);

  const filteredExtTags = useMemo(() => {
    const q = extTagSearch.trim().toLowerCase();
    if (!q) return extTags;
    return extTags.filter((t) => t.name.toLowerCase().includes(q));
  }, [extTags, extTagSearch]);

  // --- Add / Edit External Registry Modal Handlers ---
  const openCreateRegistryModal = () => {
    setRegName('');
    setRegUrl('');
    setRegKind('auto');
    setRegUsername('');
    setRegPassword('');
    setRegAllowInsecure(false);
    setRegColor(REGISTRY_COLORS[externalRegistries.length % REGISTRY_COLORS.length]);
    setRegTestResult(null);
    setRegModal({ mode: 'create' });
  };

  const openEditRegistryModal = (reg: ExternalRegistry) => {
    setRegName(reg.name);
    setRegUrl(reg.baseUrl);
    setRegKind(reg.kind);
    setRegUsername(reg.username ?? '');
    setRegPassword('');
    setRegAllowInsecure(reg.allowInsecureTls);
    setRegColor(reg.color);
    setRegTestResult(null);
    setRegModal({ mode: 'edit', existing: reg });
  };

  const handleTestExternalRegistry = async () => {
    if (!regUrl.trim()) return;
    setRegTesting(true);
    setRegTestResult(null);
    const res = await window.gitlabDesktop.testExternalRegistry({
      baseUrl: regUrl.trim(),
      kind: regKind,
      username: regUsername.trim() || undefined,
      password: regPassword || undefined,
      allowInsecureTls: regAllowInsecure,
    });
    setRegTesting(false);
    if (res.ok && res.data) {
      setRegTestResult({ ok: true, message: res.data.message });
    } else {
      setRegTestResult({ ok: false, message: res.error || 'Connection test failed' });
    }
  };

  const handleSaveExternalRegistry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regUrl.trim() || regSaving || !regModal) return;
    setRegSaving(true);
    const res =
      regModal.mode === 'create'
        ? await window.gitlabDesktop.addExternalRegistry({
            name: regName.trim(),
            baseUrl: regUrl.trim(),
            kind: regKind,
            username: regUsername.trim() || undefined,
            password: regPassword || undefined,
            allowInsecureTls: regAllowInsecure,
            color: regColor,
          })
        : await window.gitlabDesktop.updateExternalRegistry(regModal.existing!.id, {
            name: regName.trim(),
            baseUrl: regUrl.trim(),
            kind: regKind,
            username: regUsername.trim(),
            password: regPassword || undefined,
            allowInsecureTls: regAllowInsecure,
            color: regColor,
          });
    setRegSaving(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to save external registry');
      return;
    }
    setConfig(res.data.config);
    setSelectedExtRegistryId(res.data.registry.id);
    setRegistryTab('external');
    setRegModal(null);
    pushToast(
      'success',
      regModal.mode === 'create'
        ? `Added registry "${res.data.registry.name}"`
        : `Updated registry "${res.data.registry.name}"`
    );
  };

  const handleRemoveExternalRegistry = async (reg: ExternalRegistry) => {
    if (!window.confirm(`Remove external registry "${reg.name}" (${reg.host})?`)) return;
    const res = await window.gitlabDesktop.removeExternalRegistry(reg.id);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to remove registry');
      return;
    }
    setConfig(res.data);
    pushToast('info', `Removed registry "${reg.name}"`);
  };

  // --- GitLab Container & Package Action Handlers ---
  const handleLoadSingleTagDetail = async (tag: GitLabContainerTag) => {
    if (!activeAccount || !selectedContainerRepo) return;
    setLoadingTagDetailName(tag.name);
    const res = await window.gitlabDesktop.getContainerTagDetail({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: selectedContainerRepo.projectId,
      repositoryId: selectedContainerRepo.id,
      tagName: tag.name,
    });
    setLoadingTagDetailName(null);
    if (res.ok && res.data) {
      setTagDetails((prev) => ({ ...prev, [tag.name]: res.data! }));
    }
  };

  const handleLoadSingleExtTagDetail = async (tag: ExternalRegistryTag) => {
    if (!selectedExtRegistry || !selectedExtRepo) return;
    setLoadingExtTagDetailName(tag.name);
    const res = await window.gitlabDesktop.getExternalRegistryTagDetail({
      registryId: selectedExtRegistry.id,
      repoFullPath: selectedExtRepo.fullPath,
      tagName: tag.name,
    });
    setLoadingExtTagDetailName(null);
    if (res.ok && res.data) {
      setExtTagDetails((prev) => ({ ...prev, [tag.name]: res.data! }));
    } else if (res.error) {
      pushToast('error', res.error);
    }
  };

  const handleDeleteExtTag = async (tag: ExternalRegistryTag) => {
    if (!selectedExtRegistry || !selectedExtRepo) return;
    if (!window.confirm(`Delete tag "${tag.name}" from ${selectedExtRepo.fullPath}?`)) return;
    const detail = extTagDetails[tag.name] ?? tag;
    const res = await window.gitlabDesktop.deleteExternalRegistryTag({
      registryId: selectedExtRegistry.id,
      repoFullPath: selectedExtRepo.fullPath,
      tagName: tag.name,
      digest: detail.digest,
      detectedKind: selectedExtRepo.detectedKind,
    });
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to delete tag');
      return;
    }
    pushToast('info', `Deleted tag "${tag.name}"`);
    setExtTags((prev) => prev.filter((t) => t.name !== tag.name));
  };

  const handleDeleteTag = async (tag: GitLabContainerTag) => {
    if (!activeAccount || !selectedContainerRepo) return;
    if (!window.confirm(`Delete container image tag "${tag.name}"? This cannot be undone.`)) {
      return;
    }
    const res = await window.gitlabDesktop.deleteContainerTag({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: selectedContainerRepo.projectId,
      repositoryId: selectedContainerRepo.id,
      tagName: tag.name,
    });
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to delete tag');
      return;
    }
    pushToast('info', `Deleted tag "${tag.name}"`);
    setContainerTags((prev) => prev.filter((t) => t.name !== tag.name));
  };

  const handleDeleteContainerRepo = async (repo: GitLabContainerRepository) => {
    if (!activeAccount) return;
    if (
      !window.confirm(
        `Delete entire container repository "${repo.path}" and all of its tags? This cannot be undone.`
      )
    ) {
      return;
    }
    const res = await window.gitlabDesktop.deleteContainerRepository({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: repo.projectId,
      repositoryId: repo.id,
    });
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to delete container repository');
      return;
    }
    pushToast('info', `Scheduled deletion of container repository "${repo.path}"`);
    await loadContainerRepos();
  };

  const handleDeletePackage = async (pkg: GitLabPackage) => {
    if (!activeAccount) return;
    const projectRef = pkg.projectId ?? selectedProjectPath;
    if (!projectRef) return;
    if (!window.confirm(`Delete package "${pkg.name}@${pkg.version}" (${pkg.packageType})?`)) {
      return;
    }
    const res = await window.gitlabDesktop.deletePackage({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: projectRef,
      packageId: pkg.id,
    });
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to delete package');
      return;
    }
    pushToast('info', `Deleted package "${pkg.name}@${pkg.version}"`);
    await loadPackages();
  };

  const handleDeletePackageFile = async (file: GitLabPackageFile) => {
    if (!activeAccount || !selectedPackage) return;
    const projectRef = selectedPackage.projectId ?? selectedProjectPath;
    if (!projectRef) return;
    if (!window.confirm(`Delete package file "${file.fileName}"?`)) return;
    const res = await window.gitlabDesktop.deletePackageFile({
      instanceId: activeAccount.instanceId,
      accountId: activeAccount.id,
      projectIdOrPath: projectRef,
      packageId: selectedPackage.id,
      packageFileId: file.id,
    });
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to delete package file');
      return;
    }
    pushToast('info', `Deleted file "${file.fileName}"`);
    setPackageFiles((prev) => prev.filter((f) => f.id !== file.id));
  };

  if (!config) return null;

  return (
    <div className="flex flex-1 flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-canvas)' }}>
      {/* Top Registry Header Bar */}
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-default)',
        }}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <Package className="h-4 w-4 shrink-0 text-[#fc6d26]" />
          <span className="text-[13px] font-semibold">Registries</span>

          {registryTab !== 'external' ? (
            <>
              {activeInstance && (
                <span
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium"
                  style={{
                    backgroundColor: `${activeInstance.color}22`,
                    color: activeInstance.color,
                  }}
                >
                  {activeInstance.host}
                </span>
              )}

              {/* Group Select */}
              <Select
                ariaLabel="Select GitLab group"
                value={selectedGroupId}
                disabled={config.accounts.length === 0}
                onChange={(nextGroupId) => {
                  setSelectedGroupId(nextGroupId);
                  if (nextGroupId !== 'all') {
                    setSelectedProjectPath('');
                  }
                }}
                placeholder="All Groups"
                className="max-w-[185px]"
                options={[
                  { value: 'all', label: 'All Groups' },
                  ...availableGroups.map((g) => ({
                    value: String(g.id),
                    label: g.name,
                    description: g.fullPath !== g.path ? g.fullPath : undefined,
                  })),
                ]}
              />

              <span className="text-[13px] opacity-40">/</span>

              {/* Project Select */}
              <Select
                ariaLabel="Select GitLab project"
                value={selectedProjectPath}
                disabled={config.accounts.length === 0 || (loadingProjects && availableProjects.length === 0)}
                onChange={setSelectedProjectPath}
                placeholder={
                  selectedGroupId !== 'all'
                    ? 'Entire Group'
                    : loadingProjects
                      ? 'Loading...'
                      : 'Select project...'
                }
                className="max-w-[195px]"
                options={[
                  ...(selectedGroupId !== 'all' ? [{ value: '', label: 'Entire Group' }] : []),
                  ...(selectedProjectPath &&
                  !availableProjects.some((p) => p.pathWithNamespace === selectedProjectPath)
                    ? [
                        {
                          value: selectedProjectPath,
                          label: selectedProjectPath.split('/').pop() || selectedProjectPath,
                          description: selectedProjectPath.includes('/')
                            ? selectedProjectPath.split('/').slice(0, -1).join('/')
                            : undefined,
                        },
                      ]
                    : []),
                  ...availableProjects.map((p) => ({
                    value: p.pathWithNamespace,
                    label: p.name,
                    description:
                      selectedGroupId === 'all' && p.namespaceFullPath
                        ? p.namespaceFullPath
                        : undefined,
                  })),
                ]}
              />
            </>
          ) : (
            <>
              {/* External Registry Selector */}
              <Select
                ariaLabel="Select external container registry"
                value={selectedExtRegistryId}
                disabled={externalRegistries.length === 0}
                onChange={setSelectedExtRegistryId}
                placeholder="No external registries"
                className="max-w-[260px]"
                options={externalRegistries.map((r) => ({
                  value: r.id,
                  label: r.name,
                  description: r.host,
                  dotColor: r.color,
                }))}
              />
              {selectedExtRegistry && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditRegistryModal(selectedExtRegistry)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-default)' }}
                    title="Edit registry settings & credentials"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRemoveExternalRegistry(selectedExtRegistry)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border text-rose-500 hover:bg-rose-500/10"
                    style={{ borderColor: 'var(--border-default)' }}
                    title="Remove external registry"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </>
          )}

          {/* Registry Sub-Tabs */}
          <div
            className="ml-1 inline-flex h-8 items-center gap-0.5 rounded-md border p-0.5 text-[11px]"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)' }}
          >
            <button
              type="button"
              onClick={() => setRegistryTab('containers')}
              className={`inline-flex h-full items-center gap-1.5 rounded px-2.5 font-medium transition-colors ${
                registryTab === 'containers'
                  ? 'bg-[#fc6d26] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Container className="h-3.5 w-3.5" />
              <span>GitLab Containers</span>
            </button>
            <button
              type="button"
              onClick={() => setRegistryTab('packages')}
              className={`inline-flex h-full items-center gap-1.5 rounded px-2.5 font-medium transition-colors ${
                registryTab === 'packages'
                  ? 'bg-[#fc6d26] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>Packages</span>
            </button>
            <button
              type="button"
              onClick={() => setRegistryTab('external')}
              className={`inline-flex h-full items-center gap-1.5 rounded px-2.5 font-medium transition-colors ${
                registryTab === 'external'
                  ? 'bg-[#fc6d26] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Server className="h-3.5 w-3.5" />
              <span>External</span>
              {externalRegistries.length > 0 && (
                <span
                  className={`rounded-full px-1.5 py-[0.5px] text-[10px] ${
                    registryTab === 'external' ? 'bg-white/20 text-white' : 'bg-[var(--bg-subtle)]'
                  }`}
                >
                  {externalRegistries.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Right Controls: + Add Registry & Refresh */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={openCreateRegistryModal}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#fc6d26] px-3 text-[12px] font-semibold text-white hover:bg-[#e24329]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Registry</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (registryTab === 'containers') {
                void loadContainerRepos();
                if (selectedContainerRepo) void loadContainerTags(selectedContainerRepo);
              } else if (registryTab === 'packages') {
                void loadPackages();
                if (selectedPackage) void loadPackageFiles(selectedPackage);
              } else {
                void loadExtRepos();
                if (selectedExtRepo) void loadExtTags(selectedExtRepo);
              }
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-default)' }}
            title="Refresh Registry"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                loadingContainers ||
                loadingTags ||
                loadingPackages ||
                loadingPackageFiles ||
                loadingExtRepos ||
                loadingExtTags
                  ? 'animate-spin'
                  : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* TAB 1: GITLAB CONTAINER REGISTRY */}
      {registryTab === 'containers' && (
        config.accounts.length === 0 ? (
          <main className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <Container className="mb-3 h-10 w-10 text-[#fc6d26]" />
            <h2 className="text-[16px] font-semibold">GitLab Container Registry</h2>
            <p className="mt-1 max-w-[420px] text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
              Sign in to a GitLab account to browse GitLab project containers, or add an externally
              managed Docker / Harbor registry directly.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveModal('accounts')}
                className="inline-flex h-8 items-center rounded-md border px-3.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                Sign In to GitLab
              </button>
              <button
                type="button"
                onClick={openCreateRegistryModal}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#fc6d26] px-3.5 text-[12px] font-semibold text-white hover:bg-[#e24329]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add External Registry</span>
              </button>
            </div>
          </main>
        ) : (
          <div className="flex flex-1 overflow-hidden">
            {/* Left: Image Repositories */}
            <aside
              className="flex w-[310px] shrink-0 flex-col border-r"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
              }}
            >
              <div className="border-b p-2" style={{ borderColor: 'var(--border-muted)' }}>
                <div
                  className="flex h-7 items-center gap-1.5 rounded-md border px-2"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                >
                  <Search className="h-3 w-3 shrink-0 opacity-60" />
                  <input
                    value={repoSearch}
                    onChange={(e) => setRepoSearch(e.target.value)}
                    placeholder="Filter container repositories..."
                    className="w-full bg-transparent text-[11px] outline-none"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {!effectiveTarget ? (
                  <div className="p-6 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    Select a group or project to inspect its GitLab Container Registry.
                  </div>
                ) : loadingContainers ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading container images...</span>
                  </div>
                ) : containerError ? (
                  <div className="space-y-2.5 p-5 text-center text-[12px]">
                    <div className="text-rose-500">{containerError}</div>
                    <button
                      type="button"
                      onClick={openCreateRegistryModal}
                      className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--border-default)' }}
                    >
                      <Plus className="h-3 w-3 text-[#fc6d26]" />
                      <span>Connect External Registry</span>
                    </button>
                  </div>
                ) : filteredContainerRepos.length === 0 ? (
                  <div className="space-y-2.5 p-6 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    <div>No GitLab container repositories found here.</div>
                    <button
                      type="button"
                      onClick={openCreateRegistryModal}
                      className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--border-default)' }}
                    >
                      <Plus className="h-3 w-3 text-[#fc6d26]" />
                      <span>Add External Registry</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-0.5 px-1.5 py-2">
                    {groupedGitLabContainerRepos.map((group) => {
                      const isCollapsed = !expandedGroups[group.key];
                      const hasSelected = group.items.some(
                        ({ repo }) => repo.id === selectedContainerRepoId
                      );
                      const isHighlighted = !isCollapsed || hasSelected;
                      const FolderIcon = !isCollapsed ? FolderOpen : Folder;
                      return (
                        <div key={group.key}>
                          <button
                            type="button"
                            onClick={() => toggleRepoGroup(group.key)}
                            title={group.fullPath}
                            className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              {isCollapsed ? (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
                              )}
                              <FolderIcon
                                className={`h-4 w-4 shrink-0 ${
                                  isHighlighted ? 'text-[#fc6d26]' : 'text-[var(--text-secondary)]'
                                }`}
                              />
                              <span className="truncate text-[13px] font-semibold">
                                {group.label}
                              </span>
                            </div>
                            <span
                              className="inline-flex min-w-[24px] shrink-0 items-center justify-center rounded-full border px-1.5 py-0.5 text-[11px] font-medium"
                              style={{
                                borderColor: 'var(--border-default)',
                                backgroundColor: 'var(--bg-canvas)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {group.items.length}
                            </span>
                          </button>

                          {!isCollapsed && (
                            <div
                              className="relative mb-1.5 ml-[15px] mt-0.5 space-y-0.5 border-l pl-2"
                              style={{ borderColor: 'var(--border-default)' }}
                            >
                              {group.items.map(({ repo, imageLabel }) => {
                                const selected = repo.id === selectedContainerRepoId;
                                return (
                                  <div key={repo.id} className="relative">
                                    {selected && (
                                      <span className="absolute -left-[9.5px] bottom-0.5 top-0.5 w-[2.5px] rounded-full bg-[#fc6d26]" />
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setSelectedContainerRepoId(repo.id)}
                                      className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors ${
                                        selected
                                          ? 'bg-[#fc6d26]/12 dark:bg-[#fc6d26]/18'
                                          : 'hover:bg-[var(--bg-hover)]'
                                      }`}
                                    >
                                      <div className="flex min-w-0 items-center gap-2">
                                        <Box
                                          className={`h-3.5 w-3.5 shrink-0 ${
                                            selected ? 'text-[#fc6d26]' : 'text-[var(--text-muted)]'
                                          }`}
                                        />
                                        <span
                                          className={`truncate font-mono-code text-[12.5px] ${
                                            selected
                                              ? 'font-semibold text-[var(--text-primary)]'
                                              : 'font-normal text-[var(--text-secondary)]'
                                          }`}
                                          title={repo.path}
                                        >
                                          {imageLabel}
                                        </span>
                                      </div>
                                      {repo.tagsCount !== undefined && (
                                        <span
                                          className="shrink-0 text-[10px]"
                                          style={{ color: 'var(--text-muted)' }}
                                        >
                                          {repo.tagsCount}
                                        </span>
                                      )}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </aside>

            {/* Right: Tags List for Selected GitLab Container Repository */}
            <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
              {!selectedContainerRepo ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  <div>Select a container repository to browse tags, digests, sizes, and pull commands.</div>
                  <div className="text-[11.5px]">
                    Using an external Docker or Harbor registry? Click{' '}
                    <button
                      type="button"
                      onClick={openCreateRegistryModal}
                      className="font-medium text-[#fc6d26] hover:underline"
                    >
                      + Add Registry
                    </button>{' '}
                    above.
                  </div>
                </div>
              ) : (
                <>
                  <div
                    className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
                    style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-subtle)' }}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono-code text-[13px] font-semibold">
                        {selectedContainerRepo.path}
                      </div>
                      <div className="mt-0.5 truncate font-mono-code text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {selectedContainerRepo.location}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div
                        className="flex h-7 items-center gap-1.5 rounded-md border px-2"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                      >
                        <Search className="h-3 w-3 opacity-60" />
                        <input
                          value={tagSearch}
                          onChange={(e) => setTagSearch(e.target.value)}
                          placeholder="Filter tags..."
                          className="w-[140px] bg-transparent text-[11px] outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(
                            `docker pull ${selectedContainerRepo.location}`
                          );
                          pushToast('info', 'Copied docker pull command');
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border-default)' }}
                      >
                        <Copy className="h-3 w-3" />
                        <span>Copy image path</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteContainerRepo(selectedContainerRepo)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md border text-rose-500 hover:bg-rose-500/10"
                        style={{ borderColor: 'var(--border-default)' }}
                        title="Delete container repository"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4">
                    {loadingTags ? (
                      <div className="flex items-center justify-center gap-2 py-12 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Loading image tags...</span>
                      </div>
                    ) : filteredContainerTags.length === 0 ? (
                      <div className="py-12 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        No image tags found.
                      </div>
                    ) : (
                      <div
                        className="overflow-x-auto rounded-lg border"
                        style={{ borderColor: 'var(--border-default)' }}
                      >
                        <table className="w-full min-w-[560px] border-collapse text-left text-[12px]">
                          <thead>
                            <tr
                              className="border-b text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap"
                              style={{
                                backgroundColor: 'var(--bg-subtle)',
                                borderColor: 'var(--border-default)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              <th className="px-3 py-2">Tag</th>
                              <th className="px-3 py-2">Digest / Revision</th>
                              <th className="px-3 py-2">Size</th>
                              <th className="px-3 py-2">Published</th>
                              <th className="px-3 py-2 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y" style={{ borderColor: 'var(--border-muted)' }}>
                            {filteredContainerTags.map((tag) => {
                              const detail = tagDetails[tag.name] ?? tag;
                              const digestShort = detail.digest
                                ? detail.digest.replace(/^sha256:/, '').slice(0, 12)
                                : detail.shortRevision || '—';
                              const pullCmd = `docker pull ${detail.location}`;
                              return (
                                <tr
                                  key={tag.name}
                                  className="transition-colors hover:bg-[var(--bg-hover)]"
                                  style={{ borderColor: 'var(--border-muted)' }}
                                >
                                  <td className="max-w-[260px] px-3 py-2.5 font-mono-code font-semibold">
                                    <span className="flex items-center gap-1.5" title={tag.name}>
                                      <Tag className="h-3 w-3 shrink-0 text-[#fc6d26]" />
                                      <span className="truncate">{tag.name}</span>
                                    </span>
                                  </td>
                                  <td
                                    className="whitespace-nowrap px-3 py-2.5 font-mono-code text-[11px]"
                                    style={{ color: 'var(--text-secondary)' }}
                                  >
                                    {detail.digest || detail.shortRevision ? (
                                      <span title={detail.digest || detail.revision}>{digestShort}</span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => void handleLoadSingleTagDetail(tag)}
                                        className="text-[11px] text-[#fc6d26] hover:underline"
                                      >
                                        {loadingTagDetailName === tag.name ? 'Loading...' : 'Load info'}
                                      </button>
                                    )}
                                  </td>
                                  <td className="whitespace-nowrap px-3 py-2.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                                    {formatBytes(detail.totalSize)}
                                  </td>
                                  <td className="whitespace-nowrap px-3 py-2.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                    {detail.createdAt ? formatRelativeTime(detail.createdAt) : '—'}
                                  </td>
                                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          void navigator.clipboard.writeText(pullCmd);
                                          pushToast('info', `Copied: ${pullCmd}`);
                                        }}
                                        className="inline-flex h-6 items-center gap-1 rounded border px-2 text-[11px] hover:bg-[var(--bg-hover)]"
                                        style={{ borderColor: 'var(--border-default)' }}
                                        title={pullCmd}
                                      >
                                        <Copy className="h-3 w-3" />
                                        <span>Pull</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteTag(tag)}
                                        className="inline-flex h-6 w-6 items-center justify-center rounded border text-rose-500 hover:bg-rose-500/10"
                                        style={{ borderColor: 'var(--border-default)' }}
                                        title={`Delete tag ${tag.name}`}
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}
            </main>
          </div>
        )
      )}

      {/* TAB 2: GITLAB PACKAGE REGISTRY */}
      {registryTab === 'packages' && (
        config.accounts.length === 0 ? (
          <main className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <Box className="mb-3 h-10 w-10 text-[#fc6d26]" />
            <h2 className="text-[16px] font-semibold">GitLab Package Registry</h2>
            <p className="mt-1 max-w-[420px] text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
              Sign in to a GitLab account to browse npm, PyPI, Maven, Generic, Helm, and NuGet
              packages published in your projects and groups.
            </p>
            <button
              type="button"
              onClick={() => setActiveModal('accounts')}
              className="mt-4 inline-flex h-8 items-center rounded-md bg-[#fc6d26] px-4 text-[12px] font-semibold text-white hover:bg-[#e24329]"
            >
              Sign In to GitLab
            </button>
          </main>
        ) : (
          <div className="flex flex-1 overflow-hidden">
            {/* Left: Packages List */}
            <aside
              className="flex w-[340px] shrink-0 flex-col border-r"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
              }}
            >
              <div className="grid grid-cols-[112px_1fr] gap-1.5 border-b p-2" style={{ borderColor: 'var(--border-muted)' }}>
                <Select
                  size="sm"
                  ariaLabel="Filter package type"
                  value={packageType}
                  onChange={setPackageType}
                  options={PACKAGE_TYPE_OPTIONS}
                />
                <div
                  className="flex h-7 items-center gap-1.5 rounded-md border px-2"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                >
                  <Search className="h-3 w-3 shrink-0 opacity-60" />
                  <input
                    value={packageSearch}
                    onChange={(e) => setPackageSearch(e.target.value)}
                    placeholder="Search packages..."
                    className="w-full bg-transparent text-[11px] outline-none"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {!effectiveTarget ? (
                  <div className="p-6 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    Select a group or project to inspect its Package Registry.
                  </div>
                ) : loadingPackages ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading packages...</span>
                  </div>
                ) : packageError ? (
                  <div className="p-5 text-center text-[12px] text-rose-500">{packageError}</div>
                ) : packages.length === 0 ? (
                  <div className="p-6 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    No packages found for this filter.
                  </div>
                ) : (
                  packages.map((pkg) => {
                    const selected = pkg.id === selectedPackageId;
                    return (
                      <div
                        key={pkg.id}
                        onClick={() => setSelectedPackageId(pkg.id)}
                        className="cursor-pointer border-b px-3 py-2.5 transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          borderColor: 'var(--border-muted)',
                          backgroundColor: selected ? 'var(--bg-active)' : undefined,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono-code text-[12px] font-semibold">
                            {pkg.name}
                          </span>
                          <span className="shrink-0 rounded bg-[#6e49cb]/15 px-1.5 py-[0.5px] text-[10px] font-semibold uppercase text-[#6e49cb] dark:text-[#a88ef0]">
                            {pkg.packageType}
                          </span>
                        </div>
                        <div
                          className="mt-1 flex items-center justify-between gap-2 text-[11px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <span className="font-mono-code">v{pkg.version}</span>
                          <span>{formatRelativeTime(pkg.createdAt)}</span>
                        </div>
                        {pkg.pipelineRef && (
                          <div className="mt-0.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                            branch: {pkg.pipelineRef}
                            {pkg.pipelineSha ? ` · ${pkg.pipelineSha.slice(0, 8)}` : ''}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </aside>

            {/* Right: Selected Package & Package Files */}
            <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
              {!selectedPackage ? (
                <div className="flex flex-1 items-center justify-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  Select a package to view its version metadata, checksums, and files.
                </div>
              ) : (
                <>
                  <div
                    className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
                    style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-subtle)' }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Box className="h-4 w-4 text-[#fc6d26]" />
                        <span className="truncate font-mono-code text-[13px] font-semibold">
                          {selectedPackage.name}
                        </span>
                        <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono-code text-[11px]">
                          {selectedPackage.version}
                        </span>
                        <span className="rounded bg-[#6e49cb]/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#6e49cb] dark:text-[#a88ef0]">
                          {selectedPackage.packageType}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Published {formatRelativeTime(selectedPackage.createdAt)}
                        {selectedPackage.pipelineRef ? ` · ref: ${selectedPackage.pipelineRef}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {selectedPackage.webUrl && (
                        <button
                          type="button"
                          onClick={() => void window.gitlabDesktop.openExternalUrl(selectedPackage.webUrl!)}
                          className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] hover:bg-[var(--bg-hover)]"
                          style={{ borderColor: 'var(--border-default)' }}
                        >
                          <ExternalLink className="h-3 w-3" />
                          <span>Open in GitLab</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleDeletePackage(selectedPackage)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] text-rose-500 hover:bg-rose-500/10"
                        style={{ borderColor: 'var(--border-default)' }}
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete Package</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4">
                    <div className="mb-2 text-[12px] font-semibold">
                      Package Files ({packageFiles.length})
                    </div>
                    {loadingPackageFiles ? (
                      <div className="flex items-center justify-center gap-2 py-10 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Loading package files...</span>
                      </div>
                    ) : packageFiles.length === 0 ? (
                      <div className="py-10 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        No package files listed.
                      </div>
                    ) : (
                      <div
                        className="overflow-x-auto rounded-lg border"
                        style={{ borderColor: 'var(--border-default)' }}
                      >
                        <table className="w-full min-w-[540px] border-collapse text-left text-[12px]">
                          <thead>
                            <tr
                              className="border-b text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap"
                              style={{
                                backgroundColor: 'var(--bg-subtle)',
                                borderColor: 'var(--border-default)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              <th className="px-3 py-2">File</th>
                              <th className="px-3 py-2">Size</th>
                              <th className="px-3 py-2">SHA256</th>
                              <th className="px-3 py-2">Uploaded</th>
                              <th className="px-3 py-2 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y" style={{ borderColor: 'var(--border-muted)' }}>
                            {packageFiles.map((f) => (
                              <tr
                                key={f.id}
                                className="transition-colors hover:bg-[var(--bg-hover)]"
                                style={{ borderColor: 'var(--border-muted)' }}
                              >
                                <td className="max-w-[260px] px-3 py-2.5 font-mono-code font-medium">
                                  <span className="flex items-center gap-1.5" title={f.fileName}>
                                    <FileArchive className="h-3.5 w-3.5 shrink-0 text-[#fc6d26]" />
                                    <span className="truncate">{f.fileName}</span>
                                  </span>
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                                  {formatBytes(f.size)}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 font-mono-code text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                  {f.fileSha256 ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void navigator.clipboard.writeText(f.fileSha256!);
                                        pushToast('info', 'Copied SHA256 checksum');
                                      }}
                                      className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                                      title={`Copy SHA256: ${f.fileSha256}`}
                                    >
                                      <span>{f.fileSha256.slice(0, 14)}…</span>
                                      <Copy className="h-3 w-3 opacity-60" />
                                    </button>
                                  ) : (
                                    '—'
                                  )}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                  {formatRelativeTime(f.createdAt)}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeletePackageFile(f)}
                                    className="inline-flex h-6 w-6 items-center justify-center rounded border text-rose-500 hover:bg-rose-500/10"
                                    style={{ borderColor: 'var(--border-default)' }}
                                    title={`Delete ${f.fileName}`}
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}
            </main>
          </div>
        )
      )}

      {/* TAB 3: EXTERNALLY MANAGED CONTAINER REGISTRIES (Docker/OCI v2 & Harbor v2) */}
      {registryTab === 'external' && (
        externalRegistries.length === 0 ? (
          <main className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <Server className="mb-3 h-10 w-10 text-[#fc6d26]" />
            <h2 className="text-[17px] font-semibold">Externally Managed Container Registries</h2>
            <p className="mt-1 max-w-[460px] text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
              Connect Harbor, self-hosted Docker Registry v2, Nexus, Zot, or any OCI-compliant
              registry (e.g. <span className="font-mono-code">https://registry.example.com</span>)
              to browse repositories, inspect tags/digests/sizes, copy{' '}
              <span className="font-mono-code">docker pull</span> commands, and clean up old tags.
            </p>
            <button
              type="button"
              onClick={openCreateRegistryModal}
              className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 text-[12px] font-semibold text-white hover:bg-[#e24329]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add External Registry</span>
            </button>
          </main>
        ) : (
          <div className="flex flex-1 overflow-hidden">
            {/* Left: External Registry Repositories */}
            <aside
              className="flex w-[310px] shrink-0 flex-col border-r"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
              }}
            >
              <div className="border-b p-2" style={{ borderColor: 'var(--border-muted)' }}>
                <div
                  className="flex h-7 items-center gap-1.5 rounded-md border px-2"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                >
                  <Search className="h-3 w-3 shrink-0 opacity-60" />
                  <input
                    value={extRepoSearch}
                    onChange={(e) => setExtRepoSearch(e.target.value)}
                    placeholder="Filter repositories..."
                    className="w-full bg-transparent text-[11px] outline-none"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {loadingExtRepos ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Loading repositories...</span>
                  </div>
                ) : extError ? (
                  <div className="space-y-2.5 p-5 text-center text-[12px]">
                    <div className="text-rose-500">{extError}</div>
                    {selectedExtRegistry && (
                      <button
                        type="button"
                        onClick={() => openEditRegistryModal(selectedExtRegistry)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border-default)' }}
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Check Credentials / Settings</span>
                      </button>
                    )}
                  </div>
                ) : filteredExtRepos.length === 0 ? (
                  <div className="p-6 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    No repositories found on this registry.
                  </div>
                ) : (
                  <div className="space-y-0.5 px-1.5 py-2">
                    {groupedExtRepos.map((group) => {
                      const isCollapsed = !expandedGroups[group.key];
                      const hasSelected = group.items.some(
                        (repo) => repo.fullPath === selectedExtRepoPath
                      );
                      const isHighlighted = !isCollapsed || hasSelected;
                      const FolderIcon = !isCollapsed ? FolderOpen : Folder;
                      return (
                        <div key={group.key}>
                          <button
                            type="button"
                            onClick={() => toggleRepoGroup(group.key)}
                            title={group.fullPath}
                            className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              {isCollapsed ? (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
                              )}
                              <FolderIcon
                                className={`h-4 w-4 shrink-0 ${
                                  isHighlighted ? 'text-[#fc6d26]' : 'text-[var(--text-secondary)]'
                                }`}
                              />
                              <span className="truncate text-[13px] font-semibold">
                                {group.label}
                              </span>
                            </div>
                            <span
                              className="inline-flex min-w-[24px] shrink-0 items-center justify-center rounded-full border px-1.5 py-0.5 text-[11px] font-medium"
                              style={{
                                borderColor: 'var(--border-default)',
                                backgroundColor: 'var(--bg-canvas)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {group.items.length}
                            </span>
                          </button>

                          {!isCollapsed && (
                            <div
                              className="relative mb-1.5 ml-[15px] mt-0.5 space-y-0.5 border-l pl-2"
                              style={{ borderColor: 'var(--border-default)' }}
                            >
                              {group.items.map((repo) => {
                                const selected = repo.fullPath === selectedExtRepoPath;
                                return (
                                  <div key={repo.fullPath} className="relative">
                                    {selected && (
                                      <span className="absolute -left-[9.5px] bottom-0.5 top-0.5 w-[2.5px] rounded-full bg-[#fc6d26]" />
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setSelectedExtRepoPath(repo.fullPath)}
                                      className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors ${
                                        selected
                                          ? 'bg-[#fc6d26]/12 dark:bg-[#fc6d26]/18'
                                          : 'hover:bg-[var(--bg-hover)]'
                                      }`}
                                    >
                                      <div className="flex min-w-0 items-center gap-2">
                                        <Box
                                          className={`h-3.5 w-3.5 shrink-0 ${
                                            selected ? 'text-[#fc6d26]' : 'text-[var(--text-muted)]'
                                          }`}
                                        />
                                        <span
                                          className={`truncate font-mono-code text-[12.5px] ${
                                            selected
                                              ? 'font-semibold text-[var(--text-primary)]'
                                              : 'font-normal text-[var(--text-secondary)]'
                                          }`}
                                          title={repo.fullPath}
                                        >
                                          {repo.name}
                                        </span>
                                      </div>
                                      {repo.artifactCount !== undefined && (
                                        <span
                                          className="shrink-0 text-[10px]"
                                          style={{ color: 'var(--text-muted)' }}
                                        >
                                          {repo.artifactCount}
                                        </span>
                                      )}
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </aside>

            {/* Right: Tags Table for Selected External Repo */}
            <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
              {!selectedExtRepo ? (
                <div className="flex flex-1 items-center justify-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
                  Select a repository to view image tags, digests, sizes, and pull commands.
                </div>
              ) : (
                <>
                  <div
                    className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
                    style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-subtle)' }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-mono-code text-[13px] font-semibold">
                          {selectedExtRepo.fullPath}
                        </span>
                        <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-600 dark:text-sky-400">
                          {selectedExtRepo.detectedKind === 'harbor' ? 'Harbor v2' : 'OCI / Docker v2'}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono-code text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {selectedExtRepo.location}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div
                        className="flex h-7 items-center gap-1.5 rounded-md border px-2"
                        style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                      >
                        <Search className="h-3 w-3 opacity-60" />
                        <input
                          value={extTagSearch}
                          onChange={(e) => setExtTagSearch(e.target.value)}
                          placeholder="Filter tags..."
                          className="w-[140px] bg-transparent text-[11px] outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(`docker pull ${selectedExtRepo.location}`);
                          pushToast('info', 'Copied image path');
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border-default)' }}
                      >
                        <Copy className="h-3 w-3" />
                        <span>Copy image path</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4">
                    {loadingExtTags ? (
                      <div className="flex items-center justify-center gap-2 py-12 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Loading image tags...</span>
                      </div>
                    ) : filteredExtTags.length === 0 ? (
                      <div className="py-12 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                        No tags found in this repository.
                      </div>
                    ) : (
                      <div
                        className="overflow-x-auto rounded-lg border"
                        style={{ borderColor: 'var(--border-default)' }}
                      >
                        <table className="w-full min-w-[620px] border-collapse text-left text-[12px]">
                          <thead>
                            <tr
                              className="border-b text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap"
                              style={{
                                backgroundColor: 'var(--bg-subtle)',
                                borderColor: 'var(--border-default)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              <th className="px-3 py-2">Tag</th>
                              <th className="px-3 py-2">Digest</th>
                              <th className="px-3 py-2">Platform</th>
                              <th className="px-3 py-2">Size</th>
                              <th className="px-3 py-2">Published</th>
                              <th className="px-3 py-2 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y" style={{ borderColor: 'var(--border-muted)' }}>
                            {filteredExtTags.map((tag) => {
                              const detail = extTagDetails[tag.name] ?? tag;
                              const digestShort = detail.digest
                                ? detail.digest.replace(/^sha256:/, '').slice(0, 12)
                                : '';
                              const platform =
                                detail.os && detail.architecture
                                  ? `${detail.os}/${detail.architecture}`
                                  : detail.architecture || detail.os || '—';
                              const ts = detail.pushedAt || detail.createdAt;
                              const pullCmd = `docker pull ${detail.location}`;
                              return (
                                <tr
                                  key={tag.name}
                                  className="transition-colors hover:bg-[var(--bg-hover)]"
                                  style={{ borderColor: 'var(--border-muted)' }}
                                >
                                  <td className="max-w-[260px] px-3 py-2.5 font-mono-code font-semibold">
                                    <span className="flex items-center gap-1.5" title={tag.name}>
                                      <Tag className="h-3 w-3 shrink-0 text-[#fc6d26]" />
                                      <span className="truncate">{tag.name}</span>
                                    </span>
                                  </td>
                                  <td
                                    className="whitespace-nowrap px-3 py-2.5 font-mono-code text-[11px]"
                                    style={{ color: 'var(--text-secondary)' }}
                                  >
                                    {digestShort ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          void navigator.clipboard.writeText(detail.digest!);
                                          pushToast('info', 'Copied digest');
                                        }}
                                        title={detail.digest}
                                        className="hover:underline"
                                      >
                                        {digestShort}
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => void handleLoadSingleExtTagDetail(tag)}
                                        className="text-[11px] text-[#fc6d26] hover:underline"
                                      >
                                        {loadingExtTagDetailName === tag.name
                                          ? 'Loading...'
                                          : 'Load info'}
                                      </button>
                                    )}
                                  </td>
                                  <td
                                    className="whitespace-nowrap px-3 py-2.5 font-mono-code text-[11px]"
                                    style={{ color: 'var(--text-secondary)' }}
                                  >
                                    {platform}
                                  </td>
                                  <td className="whitespace-nowrap px-3 py-2.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                                    {formatBytes(detail.totalSize)}
                                  </td>
                                  <td className="whitespace-nowrap px-3 py-2.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                    {ts ? formatRelativeTime(ts) : '—'}
                                  </td>
                                  <td className="whitespace-nowrap px-3 py-2.5 text-right">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          void navigator.clipboard.writeText(pullCmd);
                                          pushToast('info', `Copied: ${pullCmd}`);
                                        }}
                                        className="inline-flex h-6 items-center gap-1 rounded border px-2 text-[11px] hover:bg-[var(--bg-hover)]"
                                        style={{ borderColor: 'var(--border-default)' }}
                                        title={pullCmd}
                                      >
                                        <Copy className="h-3 w-3" />
                                        <span>Pull</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteExtTag(tag)}
                                        className="inline-flex h-6 w-6 items-center justify-center rounded border text-rose-500 hover:bg-rose-500/10"
                                        style={{ borderColor: 'var(--border-default)' }}
                                        title={`Delete tag ${tag.name}`}
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              )}
            </main>
          </div>
        )
      )}

      {/* Add / Edit External Container Registry Modal */}
      {regModal && (
        <ModalShell
          title={regModal.mode === 'create' ? 'Add External Container Registry' : 'Edit External Registry'}
          subtitle="Supports Harbor v2, Docker Registry v2, Nexus, Zot, and OCI-compliant registries"
          widthClass="max-w-[520px]"
          onClose={() => setRegModal(null)}
        >
          <form onSubmit={(e) => void handleSaveExternalRegistry(e)} className="space-y-3.5 p-5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[12px] font-medium">Display Name</label>
                <input
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. SCIL Registry"
                  className="h-8 w-full rounded-md border px-2.5 text-[12px] outline-none focus:border-[#fc6d26]"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium">Registry Type</label>
                <Select
                  value={regKind}
                  onChange={(v) => setRegKind(v as 'auto' | 'docker-v2' | 'harbor')}
                  className="w-full"
                  options={[
                    { value: 'auto', label: 'Auto-detect (Harbor / OCI v2)' },
                    { value: 'docker-v2', label: 'Docker / OCI Registry v2' },
                    { value: 'harbor', label: 'Harbor API v2.0' },
                  ]}
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium">Registry URL *</label>
              <div className="flex items-center gap-2">
                <div
                  className="flex h-8 flex-1 items-center gap-1.5 rounded-md border px-2.5 focus-within:border-[#fc6d26]"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                >
                  <Globe className="h-3.5 w-3.5 shrink-0 opacity-60" />
                  <input
                    required
                    value={regUrl}
                    onChange={(e) => setRegUrl(e.target.value)}
                    placeholder="https://registry.sciliot.com"
                    className="w-full bg-transparent font-mono-code text-[12px] outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={!regUrl.trim() || regTesting}
                  onClick={() => void handleTestExternalRegistry()}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-3 text-[12px] font-medium hover:bg-[var(--bg-hover)] disabled:opacity-45"
                  style={{ borderColor: 'var(--border-default)' }}
                >
                  {regTesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  <span>Test</span>
                </button>
              </div>
              {regTestResult && (
                <div
                  className={`mt-1.5 flex items-center gap-1.5 text-[11px] ${
                    regTestResult.ok ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {regTestResult.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{regTestResult.message}</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[12px] font-medium">Username (optional)</label>
                <input
                  value={regUsername}
                  onChange={(e) => setRegUsername(e.target.value)}
                  placeholder="robot$ci or username"
                  className="h-8 w-full rounded-md border px-2.5 text-[12px] outline-none focus:border-[#fc6d26]"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium">
                  Password / Token {regModal.mode === 'edit' && regModal.existing?.hasSecret ? '(saved)' : '(optional)'}
                </label>
                <input
                  type="password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder={
                    regModal.mode === 'edit' && regModal.existing?.hasSecret
                      ? 'Leave blank to keep saved secret'
                      : 'Encrypted in OS Keychain'
                  }
                  className="h-8 w-full rounded-md border px-2.5 text-[12px] outline-none focus:border-[#fc6d26]"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-0.5">
              <label className="flex cursor-pointer items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={regAllowInsecure}
                  onChange={(e) => setRegAllowInsecure(e.target.checked)}
                  className="accent-[#fc6d26]"
                />
                <span>Allow self-signed TLS certificate</span>
              </label>

              <div className="flex items-center gap-1.5">
                {REGISTRY_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setRegColor(c)}
                    className={`h-4 w-4 rounded-full transition-transform ${
                      regColor === c ? 'scale-125 ring-2 ring-white/80' : 'opacity-70 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: c }}
                    title={c}
                  />
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRegModal(null)}
                className="inline-flex h-8 items-center rounded-md border px-3 text-[12px]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!regUrl.trim() || regSaving}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>
                  {regSaving
                    ? 'Saving...'
                    : regModal.mode === 'create'
                      ? 'Add Registry'
                      : 'Save Changes'}
                </span>
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
};
