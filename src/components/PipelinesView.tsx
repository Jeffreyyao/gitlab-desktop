import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Clock,
  Copy,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Rocket,
  RotateCw,
  Search,
  Square,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type {
  GitLabBranch,
  GitLabCiVariable,
  GitLabGroup,
  GitLabPipeline,
  GitLabPipelineJob,
  GitLabPipelineSchedule,
  GitLabProject,
} from '../types';

const ACTIVE_CI_STATUSES = new Set([
  'running',
  'pending',
  'created',
  'preparing',
  'waiting_for_resource',
]);

function isActiveCiStatus(status?: string | null): boolean {
  return Boolean(status && ACTIVE_CI_STATUSES.has(status));
}
import { formatDuration, formatRelativeTime } from '../utils/format';
import { parseGitLabTrace } from '../utils/ansi';
import { ModalShell } from './modals/ModalShell';
import { Select } from './ui/Select';

function getStatusStyle(status: string) {
  switch (status) {
    case 'success':
      return {
        Icon: CheckCircle2,
        color: 'text-emerald-500',
        pill: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
        label: 'Passed',
      };
    case 'failed':
      return {
        Icon: XCircle,
        color: 'text-rose-500',
        pill: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
        label: 'Failed',
      };
    case 'running':
      return {
        Icon: Loader2,
        color: 'text-sky-500',
        pill: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
        spin: true,
        label: 'Running',
      };
    case 'pending':
    case 'preparing':
    case 'waiting_for_resource':
    case 'created':
      return {
        Icon: Clock,
        color: 'text-amber-500',
        pill: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
        label: status,
      };
    case 'manual':
      return {
        Icon: Play,
        color: 'text-violet-500',
        pill: 'bg-violet-500/15 text-violet-600 dark:text-violet-400',
        label: 'Manual',
      };
    case 'canceled':
      return {
        Icon: Ban,
        color: 'text-zinc-500',
        pill: 'bg-zinc-500/15 text-zinc-500',
        label: 'Canceled',
      };
    default:
      return {
        Icon: CircleDashed,
        color: 'text-zinc-400',
        pill: 'bg-zinc-500/15 text-zinc-500',
        label: status,
      };
  }
}

export const PipelinesView: React.FC = () => {
  const {
    config,
    status: repoStatus,
    selectedCiTarget,
    openProjectPipelines,
    setActiveModal,
    pushToast,
  } = useAppStore();

  const activeRepo = config?.repositories.find((r) => r.id === config.activeRepositoryId) ?? null;

  // Resolve target (explicit selectedCiTarget > activeRepo bound GitLab project > first available account)
  const resolvedTarget = useMemo(() => {
    if (selectedCiTarget) return selectedCiTarget;
    if (activeRepo?.instanceId && activeRepo?.accountId && activeRepo?.projectPath) {
      return {
        instanceId: activeRepo.instanceId,
        accountId: activeRepo.accountId,
        projectIdOrPath: activeRepo.projectPath,
        projectName: activeRepo.projectPath,
        defaultBranch: repoStatus?.branch || config?.settings.defaultBranchName || 'main',
      };
    }
    return null;
  }, [selectedCiTarget, activeRepo, repoStatus?.branch, config?.settings.defaultBranchName]);

  const [availableGroups, setAvailableGroups] = useState<GitLabGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [availableProjects, setAvailableProjects] = useState<GitLabProject[]>([]);
  const [loadingProjectList, setLoadingProjectList] = useState(false);
  const [subTab, setSubTab] = useState<'pipelines' | 'variables' | 'schedules'>('pipelines');

  // Pipelines state
  const [pipelines, setPipelines] = useState<GitLabPipeline[]>([]);
  const [projectBranches, setProjectBranches] = useState<GitLabBranch[]>([]);
  const [loadingPipelines, setLoadingPipelines] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [refFilter, setRefFilter] = useState('all');
  const [autoRefresh, setAutoRefresh] = useState(config?.settings.pipelineAutoRefresh ?? true);

  const [selectedPipelineId, setSelectedPipelineId] = useState<number | null>(null);
  const [selectedPipeline, setSelectedPipeline] = useState<GitLabPipeline | null>(null);
  const [jobs, setJobs] = useState<GitLabPipelineJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);

  // Job Trace Log state
  const [selectedJob, setSelectedJob] = useState<GitLabPipelineJob | null>(null);
  const [jobTrace, setJobTrace] = useState<string>('');
  const [loadingTrace, setLoadingTrace] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const logContainerRef = useRef<HTMLDivElement>(null);
  const traceOffsetRef = useRef<number>(0);
  const activeTraceJobIdRef = useRef<number | null>(null);
  const prevJobStatusRef = useRef<{ jobId: number; status: string } | null>(null);

  // Resizable vertical split (upper Stages vs lower Terminal)
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const [stagesHeightPct, setStagesHeightPct] = useState<number>(42);
  const [terminalMaximized, setTerminalMaximized] = useState<boolean>(false);
  const [isResizingSplit, setIsResizingSplit] = useState<boolean>(false);

  // CI Variables state (Project + Inherited Group variables)
  const [variables, setVariables] = useState<GitLabCiVariable[]>([]);
  const [groupVariableSets, setGroupVariableSets] = useState<
    Array<{
      groupIdOrPath: string | number;
      groupName: string;
      groupFullPath: string;
      variables: GitLabCiVariable[];
      error?: string;
    }>
  >([]);
  const [loadingVars, setLoadingVars] = useState(false);
  const [revealedVars, setRevealedVars] = useState<Record<string, boolean>>({});
  const [varDialog, setVarDialog] = useState<
    null | {
      mode: 'create' | 'edit';
      targetKey: string; // 'project' or `group:${groupIdOrPath}`
      variable: GitLabCiVariable;
    }
  >(null);

  // Schedules state
  const [schedules, setSchedules] = useState<GitLabPipelineSchedule[]>([]);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [scheduleDialog, setScheduleDialog] = useState(false);
  const [schedDesc, setSchedDesc] = useState('');
  const [schedRef, setSchedRef] = useState('main');
  const [schedCron, setSchedCron] = useState('0 2 * * *');
  const [schedTz, setSchedTz] = useState('UTC');

  // Run Pipeline Modal
  const [runModalOpen, setRunModalOpen] = useState(false);
  const [runRef, setRunRef] = useState('main');
  const [runVars, setRunVars] = useState<Array<{ key: string; value: string }>>([
    { key: '', value: '' },
  ]);
  const [submitting, setSubmitting] = useState(false);

  const targetInstance = resolvedTarget
    ? config?.instances.find((i) => i.id === resolvedTarget.instanceId) ?? null
    : null;
  const targetAccount = resolvedTarget
    ? config?.accounts.find((a) => a.id === resolvedTarget.accountId) ?? null
    : null;

  const activeCiAccount = useMemo(() => {
    const accId = resolvedTarget?.accountId ?? config?.activeAccountId ?? config?.accounts[0]?.id;
    return config?.accounts.find((a) => a.id === accId) ?? null;
  }, [resolvedTarget?.accountId, config?.activeAccountId, config?.accounts]);

  // 1. Load groups/subgroups for the active GitLab account & auto-match current project's group
  useEffect(() => {
    if (!activeCiAccount) {
      setAvailableGroups([]);
      setSelectedGroupId('all');
      return;
    }
    let cancelled = false;
    void window.gitlabDesktop
      .listGitLabGroups({
        instanceId: activeCiAccount.instanceId,
        accountId: activeCiAccount.id,
      })
      .then((res) => {
        if (cancelled || !res.ok || !res.data) return;
        const sorted = [...res.data].sort((a, b) => a.fullPath.localeCompare(b.fullPath));
        setAvailableGroups(sorted);

        // Auto-select matching group/subgroup for the current project if any
        if (resolvedTarget && typeof resolvedTarget.projectIdOrPath === 'string') {
          const parts = resolvedTarget.projectIdOrPath.split('/');
          if (parts.length > 1) {
            const nsPath = parts.slice(0, -1).join('/').toLowerCase();
            const exact = sorted.find((g) => g.fullPath.toLowerCase() === nsPath);
            if (exact) {
              setSelectedGroupId(String(exact.id));
            }
          }
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeCiAccount?.id, activeCiAccount?.instanceId]);

  // Sync group dropdown if user jumps here from Groups & Projects for another project
  useEffect(() => {
    if (!resolvedTarget || typeof resolvedTarget.projectIdOrPath !== 'string' || availableGroups.length === 0) {
      return;
    }
    const parts = resolvedTarget.projectIdOrPath.split('/');
    if (parts.length > 1) {
      const nsPath = parts.slice(0, -1).join('/').toLowerCase();
      const exact = availableGroups.find((g) => g.fullPath.toLowerCase() === nsPath);
      if (exact) {
        setSelectedGroupId(String(exact.id));
      }
    }
  }, [resolvedTarget?.projectIdOrPath, availableGroups]);

  // 2. Load projects for the selected group (or all projects when 'all')
  useEffect(() => {
    if (!activeCiAccount) {
      setAvailableProjects([]);
      return;
    }
    let cancelled = false;
    setLoadingProjectList(true);

    const req =
      selectedGroupId !== 'all'
        ? window.gitlabDesktop.listGroupProjects({
            instanceId: activeCiAccount.instanceId,
            accountId: activeCiAccount.id,
            groupId: Number(selectedGroupId),
            includeSubgroups: config?.settings.includeSubgroupProjects ?? true,
            archived: config?.settings.showArchivedProjects ? undefined : false,
            perPage: config?.settings.projectsPerPage ?? 50,
          })
        : window.gitlabDesktop.listGitLabProjects({
            instanceId: activeCiAccount.instanceId,
            accountId: activeCiAccount.id,
            archived: config?.settings.showArchivedProjects ? undefined : false,
            perPage: config?.settings.projectsPerPage ?? 50,
          });

    void req.then((res) => {
      if (cancelled) return;
      setLoadingProjectList(false);
      if (res.ok && res.data) {
        setAvailableProjects(res.data);
        if (!resolvedTarget && res.data[0]) {
          openProjectPipelines({
            instanceId: activeCiAccount.instanceId,
            accountId: activeCiAccount.id,
            projectIdOrPath: res.data[0].pathWithNamespace,
            projectName: res.data[0].name,
            defaultBranch: res.data[0].defaultBranch ?? 'main',
          });
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    activeCiAccount?.id,
    activeCiAccount?.instanceId,
    selectedGroupId,
    config?.settings.includeSubgroupProjects,
    config?.settings.showArchivedProjects,
    config?.settings.projectsPerPage,
  ]);

  const loadPipelines = useCallback(
    async (silent = false) => {
      if (!resolvedTarget) return;
      if (!silent) setLoadingPipelines(true);
      const res = await window.gitlabDesktop.listPipelines({
        instanceId: resolvedTarget.instanceId,
        accountId: resolvedTarget.accountId,
        projectIdOrPath: resolvedTarget.projectIdOrPath,
        ref: refFilter !== 'all' ? refFilter : undefined,
        status: statusFilter,
        perPage: config?.settings.pipelinesPerPage ?? 30,
      });
      if (!silent) setLoadingPipelines(false);
      if (res.ok && res.data) {
        setPipelines(res.data);
        setSelectedPipelineId((prev) => {
          if (prev && res.data!.some((p) => p.id === prev)) return prev;
          return res.data![0]?.id ?? null;
        });
      } else if (!silent && res.error) {
        pushToast('error', res.error);
      }
    },
    [resolvedTarget, refFilter, statusFilter, config?.settings.pipelinesPerPage, pushToast]
  );

  // Load remote branches for the selected project (for CI/CD branch selector)
  useEffect(() => {
    if (!resolvedTarget) {
      setProjectBranches([]);
      return;
    }
    let cancelled = false;
    void window.gitlabDesktop
      .listProjectBranches({
        instanceId: resolvedTarget.instanceId,
        accountId: resolvedTarget.accountId,
        projectIdOrPath: resolvedTarget.projectIdOrPath,
      })
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.data) {
          const sorted = [...res.data].sort((a, b) => {
            if (a.default !== b.default) return a.default ? -1 : 1;
            return a.name.localeCompare(b.name);
          });
          setProjectBranches(sorted);
        } else {
          setProjectBranches([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [resolvedTarget?.instanceId, resolvedTarget?.accountId, resolvedTarget?.projectIdOrPath]);

  const loadPipelineDetail = useCallback(
    async (pipelineId: number, silent = false) => {
      if (!resolvedTarget) return;
      if (!silent) setLoadingJobs(true);
      const res = await window.gitlabDesktop.getPipelineDetail({
        instanceId: resolvedTarget.instanceId,
        accountId: resolvedTarget.accountId,
        projectIdOrPath: resolvedTarget.projectIdOrPath,
        pipelineId,
      });
      if (!silent) setLoadingJobs(false);
      if (res.ok && res.data) {
        setSelectedPipeline(res.data.pipeline);
        setJobs(res.data.jobs);
        setSelectedJob((prev) => {
          if (prev && res.data!.jobs.some((j) => j.id === prev.id)) {
            return res.data!.jobs.find((j) => j.id === prev.id) ?? null;
          }
          // Default to first failed/running job, or first job
          return (
            res.data!.jobs.find((j) => j.status === 'failed' || j.status === 'running') ??
            res.data!.jobs[0] ??
            null
          );
        });
      }
    },
    [resolvedTarget]
  );

  const loadJobTrace = useCallback(
    async (jobId: number, options?: { silent?: boolean; incremental?: boolean }) => {
      if (!resolvedTarget) return;
      const silent = options?.silent ?? false;
      const incremental = options?.incremental ?? false;
      if (!silent) setLoadingTrace(true);
      const offset = incremental && activeTraceJobIdRef.current === jobId ? traceOffsetRef.current : 0;
      const res = await window.gitlabDesktop.getJobTraceChunk({
        instanceId: resolvedTarget.instanceId,
        accountId: resolvedTarget.accountId,
        projectIdOrPath: resolvedTarget.projectIdOrPath,
        jobId,
        offset,
      });
      if (!silent) setLoadingTrace(false);
      if (activeTraceJobIdRef.current !== jobId) return;
      if (res.ok && res.data) {
        const { chunk, nextOffset, reset } = res.data;
        traceOffsetRef.current = nextOffset;
        if (reset) {
          setJobTrace(chunk);
        } else if (chunk.length > 0) {
          setJobTrace((prev) => prev + chunk);
        }
        if ((reset || chunk.length > 0) && config?.settings.autoScrollJobLogs && logContainerRef.current) {
          requestAnimationFrame(() => {
            if (logContainerRef.current) {
              logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
            }
          });
        }
      }
    },
    [resolvedTarget, config?.settings.autoScrollJobLogs]
  );

  // Derive all ancestor groups for the selected project + selected group dropdown
  const variableGroups = useMemo(() => {
    const out: Array<{ idOrPath: string | number; name: string; fullPath: string }> = [];
    const seen = new Set<string>();

    const pushGroup = (fullPath: string, fallbackId?: number, fallbackName?: string) => {
      const lower = fullPath.toLowerCase();
      if (seen.has(lower)) return;
      seen.add(lower);
      const matched = availableGroups.find((g) => g.fullPath.toLowerCase() === lower);
      out.push({
        idOrPath: matched?.id ?? fallbackId ?? fullPath,
        name: matched?.name ?? fallbackName ?? (fullPath.split('/').pop() || fullPath),
        fullPath: matched?.fullPath ?? fullPath,
      });
    };

    if (resolvedTarget && typeof resolvedTarget.projectIdOrPath === 'string') {
      const parts = resolvedTarget.projectIdOrPath.split('/').filter(Boolean);
      // Every prefix before the final project segment is a group or subgroup
      for (let i = 1; i < parts.length; i++) {
        pushGroup(parts.slice(0, i).join('/'));
      }
    }

    if (selectedGroupId !== 'all') {
      const selectedGrp = availableGroups.find((g) => String(g.id) === selectedGroupId);
      if (selectedGrp) {
        pushGroup(selectedGrp.fullPath, selectedGrp.id, selectedGrp.name);
      }
    }

    return out;
  }, [resolvedTarget?.projectIdOrPath, selectedGroupId, availableGroups]);

  const loadVariables = useCallback(async () => {
    const accountId = resolvedTarget?.accountId ?? activeCiAccount?.id;
    const instanceId = resolvedTarget?.instanceId ?? activeCiAccount?.instanceId;
    if (!accountId || !instanceId) return;

    setLoadingVars(true);

    const projectPromise = resolvedTarget
      ? window.gitlabDesktop.listCiVariables({
          instanceId,
          accountId,
          projectIdOrPath: resolvedTarget.projectIdOrPath,
        })
      : Promise.resolve<{ ok: boolean; data?: GitLabCiVariable[]; error?: string }>({
          ok: true,
          data: [],
        });

    const groupPromises = variableGroups.map((g) =>
      window.gitlabDesktop
        .listGroupCiVariables({
          instanceId,
          accountId,
          groupIdOrPath: g.idOrPath,
        })
        .then((res) => ({
          groupIdOrPath: g.idOrPath,
          groupName: g.name,
          groupFullPath: g.fullPath,
          variables: res.ok && res.data ? res.data : [],
          error: res.ok ? undefined : res.error,
        }))
    );

    const [projRes, ...grpResults] = await Promise.all([projectPromise, ...groupPromises]);
    setLoadingVars(false);

    if (projRes.ok && projRes.data) {
      setVariables(projRes.data);
    } else {
      setVariables([]);
      // Only show error toast if group variables also failed or none exist
      if (projRes.error && grpResults.every((g) => g.variables.length === 0)) {
        pushToast('error', projRes.error);
      }
    }
    setGroupVariableSets(grpResults);
  }, [resolvedTarget, activeCiAccount?.id, activeCiAccount?.instanceId, variableGroups, pushToast]);

  const loadSchedules = useCallback(async () => {
    if (!resolvedTarget) return;
    setLoadingSchedules(true);
    const res = await window.gitlabDesktop.listPipelineSchedules({
      instanceId: resolvedTarget.instanceId,
      accountId: resolvedTarget.accountId,
      projectIdOrPath: resolvedTarget.projectIdOrPath,
    });
    setLoadingSchedules(false);
    if (res.ok && res.data) {
      setSchedules(res.data);
    } else {
      setSchedules([]);
      if (res.error) pushToast('error', res.error);
    }
  }, [resolvedTarget, pushToast]);

  useEffect(() => {
    setRefFilter('all');
    setSelectedPipelineId(null);
    setSelectedPipeline(null);
    setJobs([]);
    setSelectedJob(null);
    setJobTrace('');
    traceOffsetRef.current = 0;
    activeTraceJobIdRef.current = null;
    if (subTab === 'pipelines') void loadPipelines();
    if (subTab === 'variables') void loadVariables();
    if (subTab === 'schedules') void loadSchedules();
  }, [resolvedTarget?.projectIdOrPath, resolvedTarget?.instanceId, subTab]);

  useEffect(() => {
    if (subTab === 'variables') {
      void loadVariables();
    }
  }, [subTab, loadVariables]);

  useEffect(() => {
    if (subTab === 'pipelines') {
      const t = setTimeout(() => void loadPipelines(), 120);
      return () => clearTimeout(t);
    }
  }, [statusFilter, refFilter, loadPipelines, subTab]);

  useEffect(() => {
    if (selectedPipelineId) {
      void loadPipelineDetail(selectedPipelineId);
    }
  }, [selectedPipelineId, loadPipelineDetail]);

  useEffect(() => {
    if (selectedJob) {
      activeTraceJobIdRef.current = selectedJob.id;
      traceOffsetRef.current = 0;
      setJobTrace('');
      void loadJobTrace(selectedJob.id, { silent: false, incremental: false });
    } else {
      activeTraceJobIdRef.current = null;
      traceOffsetRef.current = 0;
      setJobTrace('');
    }
  }, [selectedJob?.id, loadJobTrace]);

  // Final tail fetch when a watched job transitions from active -> terminal so final lines are never missed
  useEffect(() => {
    if (!selectedJob) {
      prevJobStatusRef.current = null;
      return;
    }
    const prev = prevJobStatusRef.current;
    if (
      prev &&
      prev.jobId === selectedJob.id &&
      isActiveCiStatus(prev.status) &&
      !isActiveCiStatus(selectedJob.status)
    ) {
      void loadJobTrace(selectedJob.id, { silent: true, incremental: true });
    }
    prevJobStatusRef.current = { jobId: selectedJob.id, status: selectedJob.status };
  }, [selectedJob?.id, selectedJob?.status, loadJobTrace]);

  const hasActiveCi = useMemo(() => {
    if (isActiveCiStatus(selectedPipeline?.status)) return true;
    if (jobs.some((j) => isActiveCiStatus(j.status))) return true;
    return pipelines.some((p) => isActiveCiStatus(p.status));
  }, [selectedPipeline?.status, jobs, pipelines]);

  const isStreamingJob = Boolean(
    autoRefresh && subTab === 'pipelines' && selectedJob && isActiveCiStatus(selectedJob.status)
  );

  const configuredPollSec = Math.max(5, config?.settings.pipelinePollIntervalSec ?? 10);
  const effectivePollSec = hasActiveCi ? Math.min(configuredPollSec, 3) : configuredPollSec;

  // Adaptive live auto-refresh polling for pipelines & stages (3s when active, configured cadence when idle)
  useEffect(() => {
    if (!autoRefresh || subTab !== 'pipelines' || !resolvedTarget) return;
    const timer = setInterval(() => {
      void loadPipelines(true);
      if (selectedPipelineId) {
        void loadPipelineDetail(selectedPipelineId, true);
      }
    }, effectivePollSec * 1000);
    return () => clearInterval(timer);
  }, [
    autoRefresh,
    subTab,
    resolvedTarget,
    effectivePollSec,
    selectedPipelineId,
    loadPipelines,
    loadPipelineDetail,
  ]);

  // Fast 2-second incremental log streaming (HTTP Range bytes=<offset>-) while selected job is active
  useEffect(() => {
    if (!isStreamingJob || !selectedJob || !resolvedTarget) return;
    const jobId = selectedJob.id;
    const timer = setInterval(() => {
      void loadJobTrace(jobId, { silent: true, incremental: true });
    }, 2000);
    return () => clearInterval(timer);
  }, [isStreamingJob, selectedJob?.id, resolvedTarget, loadJobTrace]);

  const branchFilterOptions = useMemo(() => {
    const seen = new Set<string>();
    const opts: Array<{ value: string; label: string; description?: string; dotColor?: string }> = [
      { value: 'all', label: 'All branches' },
    ];
    for (const b of projectBranches) {
      if (seen.has(b.name)) continue;
      seen.add(b.name);
      opts.push({
        value: b.name,
        label: b.name,
        description: b.default ? 'default' : b.protected ? 'protected' : undefined,
        dotColor: b.default ? '#fc6d26' : undefined,
      });
    }
    for (const p of pipelines) {
      if (p.ref && !seen.has(p.ref)) {
        seen.add(p.ref);
        opts.push({ value: p.ref, label: p.ref });
      }
    }
    return opts;
  }, [projectBranches, pipelines]);

  // Group jobs by stage preserving GitLab stage order
  const stages = useMemo(() => {
    const map = new Map<string, GitLabPipelineJob[]>();
    for (const j of jobs) {
      if (!map.has(j.stage)) map.set(j.stage, []);
      map.get(j.stage)!.push(j);
    }
    return Array.from(map.entries()).map(([name, stageJobs]) => ({ name, jobs: stageJobs }));
  }, [jobs]);

  const allParsedTraceLines = useMemo(() => parseGitLabTrace(jobTrace), [jobTrace]);

  // Initialize default-collapsed GitLab Runner sections when switching jobs
  useEffect(() => {
    const defaults: Record<string, boolean> = {};
    for (const line of allParsedTraceLines) {
      if (line.sectionHeader?.defaultCollapsed) {
        defaults[line.sectionHeader.id] = true;
      }
    }
    setCollapsedSections(defaults);
  }, [selectedJob?.id]);

  const traceLines = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (q) {
      // When searching, show all matching lines regardless of collapse state
      return allParsedTraceLines.filter((l) => l.plain.toLowerCase().includes(q));
    }
    return allParsedTraceLines.filter(
      (l) => !l.parentSections.some((secId) => collapsedSections[secId])
    );
  }, [allParsedTraceLines, logSearch, collapsedSections]);

  const startSplitResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setTerminalMaximized(false);
    setIsResizingSplit(true);

    const onMove = (ev: MouseEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.height <= 0) return;
      const relY = ev.clientY - rect.top;
      const pct = (relY / rect.height) * 100;
      setStagesHeightPct(Math.max(14, Math.min(82, pct)));
    };

    const onUp = () => {
      setIsResizingSplit(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const confirmDestructive = (msg: string) => {
    if (!config?.settings.confirmDestructiveCiActions) return true;
    return window.confirm(msg);
  };

  // --- Pipeline & Job Actions ---
  const handleTriggerPipeline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedTarget || !runRef.trim() || submitting) return;
    setSubmitting(true);
    const res = await window.gitlabDesktop.triggerPipeline({
      instanceId: resolvedTarget.instanceId,
      accountId: resolvedTarget.accountId,
      projectIdOrPath: resolvedTarget.projectIdOrPath,
      ref: runRef.trim(),
      variables: runVars.filter((v) => v.key.trim()),
    });
    setSubmitting(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Failed to trigger pipeline');
      return;
    }
    setRunModalOpen(false);
    pushToast('success', `Triggered pipeline #${res.data.id} on ${res.data.ref}`);
    await loadPipelines();
    setSelectedPipelineId(res.data.id);
  };

  const handlePipelineAction = async (
    action: 'retry' | 'cancel' | 'delete',
    pipeline: GitLabPipeline
  ) => {
    if (!resolvedTarget) return;
    if (
      (action === 'cancel' || action === 'delete') &&
      !confirmDestructive(`${action === 'delete' ? 'Delete' : 'Cancel'} pipeline #${pipeline.id}?`)
    ) {
      return;
    }
    const input = {
      instanceId: resolvedTarget.instanceId,
      accountId: resolvedTarget.accountId,
      projectIdOrPath: resolvedTarget.projectIdOrPath,
      pipelineId: pipeline.id,
    };
    const res =
      action === 'retry'
        ? await window.gitlabDesktop.retryPipeline(input)
        : action === 'cancel'
          ? await window.gitlabDesktop.cancelPipeline(input)
          : await window.gitlabDesktop.deletePipeline(input);
    if (!res.ok) {
      pushToast('error', res.error || `Failed to ${action} pipeline`);
      return;
    }
    pushToast('success', `${action[0].toUpperCase()}${action.slice(1)}d pipeline #${pipeline.id}`);
    await loadPipelines(true);
    if (action !== 'delete') {
      await loadPipelineDetail(pipeline.id, true);
    } else if (selectedPipelineId === pipeline.id) {
      setSelectedPipelineId(null);
    }
  };

  const handleJobAction = async (
    action: 'play' | 'retry' | 'cancel' | 'erase',
    job: GitLabPipelineJob
  ) => {
    if (!resolvedTarget) return;
    if (
      (action === 'cancel' || action === 'erase') &&
      !confirmDestructive(`${action === 'erase' ? 'Erase logs & artifacts for' : 'Cancel'} job "${job.name}"?`)
    ) {
      return;
    }
    const input = {
      instanceId: resolvedTarget.instanceId,
      accountId: resolvedTarget.accountId,
      projectIdOrPath: resolvedTarget.projectIdOrPath,
      jobId: job.id,
    };
    const res =
      action === 'play'
        ? await window.gitlabDesktop.playJob(input)
        : action === 'retry'
          ? await window.gitlabDesktop.retryJob(input)
          : action === 'cancel'
            ? await window.gitlabDesktop.cancelJob(input)
            : await window.gitlabDesktop.eraseJob(input);
    if (!res.ok) {
      pushToast('error', res.error || `Failed to ${action} job`);
      return;
    }
    pushToast('success', `Job "${job.name}" ${action} requested`);
    if (selectedPipelineId) {
      await loadPipelineDetail(selectedPipelineId, true);
    }
    if (selectedJob?.id === job.id) {
      await loadJobTrace(job.id, { silent: true, incremental: false });
    }
  };

  const handleSaveVariable = async (e: React.FormEvent) => {
    e.preventDefault();
    const accountId = resolvedTarget?.accountId ?? activeCiAccount?.id;
    const instanceId = resolvedTarget?.instanceId ?? activeCiAccount?.instanceId;
    if (!accountId || !instanceId || !varDialog || !varDialog.variable.key.trim() || submitting) {
      return;
    }
    setSubmitting(true);

    const isGroupTarget = varDialog.targetKey.startsWith('group:');
    const res = isGroupTarget
      ? await window.gitlabDesktop.saveGroupCiVariable({
          instanceId,
          accountId,
          groupIdOrPath: varDialog.targetKey.slice('group:'.length),
          variable: varDialog.variable,
          isUpdate: varDialog.mode === 'edit',
        })
      : resolvedTarget
        ? await window.gitlabDesktop.saveCiVariable({
            instanceId,
            accountId,
            projectIdOrPath: resolvedTarget.projectIdOrPath,
            variable: varDialog.variable,
            isUpdate: varDialog.mode === 'edit',
          })
        : { ok: false, error: 'No target project selected' };

    setSubmitting(false);
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to save CI/CD variable');
      return;
    }
    setVarDialog(null);
    pushToast(
      'success',
      `Saved ${isGroupTarget ? 'group' : 'project'} variable "${varDialog.variable.key}"`
    );
    await loadVariables();
  };

  const handleDeleteVariable = async (
    v: GitLabCiVariable,
    target: { scope: 'project' } | { scope: 'group'; groupIdOrPath: string | number; groupName: string }
  ) => {
    const accountId = resolvedTarget?.accountId ?? activeCiAccount?.id;
    const instanceId = resolvedTarget?.instanceId ?? activeCiAccount?.instanceId;
    if (!accountId || !instanceId) return;
    const scopeLabel = target.scope === 'group' ? `group "${target.groupName}"` : 'project';
    if (
      !confirmDestructive(
        `Delete ${scopeLabel} CI/CD variable "${v.key}" (scope: ${v.environmentScope})?`
      )
    ) {
      return;
    }
    const res =
      target.scope === 'group'
        ? await window.gitlabDesktop.deleteGroupCiVariable({
            instanceId,
            accountId,
            groupIdOrPath: target.groupIdOrPath,
            key: v.key,
            environmentScope: v.environmentScope,
          })
        : resolvedTarget
          ? await window.gitlabDesktop.deleteCiVariable({
              instanceId,
              accountId,
              projectIdOrPath: resolvedTarget.projectIdOrPath,
              key: v.key,
              environmentScope: v.environmentScope,
            })
          : { ok: false, error: 'No target project selected' };
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to delete variable');
      return;
    }
    pushToast('info', `Deleted variable "${v.key}"`);
    await loadVariables();
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolvedTarget || !schedDesc.trim() || !schedCron.trim() || submitting) return;
    setSubmitting(true);
    const res = await window.gitlabDesktop.createPipelineSchedule({
      instanceId: resolvedTarget.instanceId,
      accountId: resolvedTarget.accountId,
      projectIdOrPath: resolvedTarget.projectIdOrPath,
      description: schedDesc.trim(),
      ref: schedRef.trim() || 'main',
      cron: schedCron.trim(),
      cronTimezone: schedTz.trim() || 'UTC',
      active: true,
    });
    setSubmitting(false);
    if (!res.ok) {
      pushToast('error', res.error || 'Failed to create pipeline schedule');
      return;
    }
    setScheduleDialog(false);
    setSchedDesc('');
    pushToast('success', 'Created pipeline schedule');
    await loadSchedules();
  };

  if (!config) return null;

  if (config.accounts.length === 0) {
    return (
      <main
        className="flex flex-1 flex-col items-center justify-center p-8 text-center"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <Rocket className="mb-3 h-10 w-10 text-[#fc6d26]" />
        <h2 className="text-[18px] font-semibold">CI/CD Pipelines &amp; Jobs</h2>
        <p className="mt-1 max-w-[420px] text-[13px]" style={{ color: 'var(--text-secondary)' }}>
          Sign in to a GitLab domain to trigger pipelines, inspect live job logs, play manual jobs,
          and manage CI/CD variables and schedules.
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
      {/* Top CI/CD Header Bar */}
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-default)',
        }}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <Rocket className="h-4 w-4 shrink-0 text-[#fc6d26]" />
          <span className="text-[13px] font-semibold">CI/CD</span>
          {targetInstance && (
            <span
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium"
              style={{ backgroundColor: `${targetInstance.color}22`, color: targetInstance.color }}
            >
              {targetInstance.host}
            </span>
          )}
          {/* 1. Group / Subgroup Select */}
          <Select
            ariaLabel="Select GitLab group"
            value={selectedGroupId}
            onChange={(nextGroupId) => {
              setSelectedGroupId(nextGroupId);
              if (nextGroupId !== 'all' && activeCiAccount) {
                // Immediately load and select first project in the newly chosen group
                void window.gitlabDesktop
                  .listGroupProjects({
                    instanceId: activeCiAccount.instanceId,
                    accountId: activeCiAccount.id,
                    groupId: Number(nextGroupId),
                    includeSubgroups: config.settings.includeSubgroupProjects,
                    archived: config.settings.showArchivedProjects ? undefined : false,
                    perPage: config.settings.projectsPerPage,
                  })
                  .then((res) => {
                    if (res.ok && res.data) {
                      setAvailableProjects(res.data);
                      const alreadyInGroup =
                        resolvedTarget &&
                        res.data.some(
                          (p) => p.pathWithNamespace === String(resolvedTarget.projectIdOrPath)
                        );
                      if (!alreadyInGroup && res.data[0]) {
                        openProjectPipelines({
                          instanceId: activeCiAccount.instanceId,
                          accountId: activeCiAccount.id,
                          projectIdOrPath: res.data[0].pathWithNamespace,
                          projectName: res.data[0].name,
                          defaultBranch: res.data[0].defaultBranch ?? 'main',
                        });
                      }
                    }
                  });
              }
            }}
            placeholder="All Groups"
            className="max-w-[200px]"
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

          {/* 2. Project Select (clean project name without long group prefix) */}
          <Select
            ariaLabel="Select GitLab project"
            value={resolvedTarget ? String(resolvedTarget.projectIdOrPath) : ''}
            disabled={loadingProjectList && availableProjects.length === 0}
            onChange={(path) => {
              const proj = availableProjects.find((p) => p.pathWithNamespace === path);
              if (proj && activeCiAccount) {
                openProjectPipelines({
                  instanceId: activeCiAccount.instanceId,
                  accountId: activeCiAccount.id,
                  projectIdOrPath: proj.pathWithNamespace,
                  projectName: proj.name,
                  defaultBranch: proj.defaultBranch ?? 'main',
                });
              }
            }}
            placeholder={loadingProjectList ? 'Loading projects...' : 'Select project...'}
            className="max-w-[210px]"
            options={[
              ...(resolvedTarget &&
              !availableProjects.some(
                (p) => p.pathWithNamespace === String(resolvedTarget.projectIdOrPath)
              )
                ? [
                    {
                      value: String(resolvedTarget.projectIdOrPath),
                      label:
                        String(resolvedTarget.projectName).split('/').pop() ||
                        resolvedTarget.projectName,
                      description:
                        String(resolvedTarget.projectIdOrPath).includes('/')
                          ? String(resolvedTarget.projectIdOrPath).split('/').slice(0, -1).join('/')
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

          {/* Sub-Tabs */}
          <div
            className="ml-1 inline-flex h-8 items-center gap-0.5 rounded-md border p-0.5 text-[11px]"
            style={{ borderColor: 'var(--border-default)', backgroundColor: 'var(--bg-canvas)' }}
          >
            {(
              [
                { id: 'pipelines', label: 'Pipelines & Jobs' },
                { id: 'variables', label: 'CI Variables' },
                { id: 'schedules', label: 'Schedules' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex h-full items-center rounded px-2.5 font-medium transition-colors ${
                  subTab === t.id
                    ? 'bg-[#fc6d26] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5">
          {subTab === 'pipelines' && (
            <>
              <button
                type="button"
                onClick={() => setAutoRefresh((v) => !v)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-medium transition-colors ${
                  autoRefresh
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : ''
                }`}
                style={{ borderColor: autoRefresh ? undefined : 'var(--border-default)' }}
                title={
                  autoRefresh
                    ? hasActiveCi
                      ? `Live polling accelerated to ${effectivePollSec}s while CI is active (logs stream every 2s)`
                      : `Live polling every ${effectivePollSec}s (auto-accelerates to 3s when active)`
                    : 'Resume live polling'
                }
              >
                {autoRefresh && hasActiveCi ? (
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
                ) : autoRefresh ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                <span>Live ({effectivePollSec}s)</span>
              </button>
              <button
                type="button"
                disabled={!resolvedTarget}
                onClick={() => {
                  setRunRef(resolvedTarget?.defaultBranch || 'main');
                  setRunVars([{ key: '', value: '' }]);
                  setRunModalOpen(true);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#fc6d26] px-3 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Run Pipeline</span>
              </button>
            </>
          )}

          {subTab === 'variables' && (
            <button
              type="button"
              disabled={!resolvedTarget && variableGroups.length === 0}
              onClick={() =>
                setVarDialog({
                  mode: 'create',
                  targetKey: resolvedTarget
                    ? 'project'
                    : `group:${variableGroups[0]?.idOrPath ?? ''}`,
                  variable: {
                    key: '',
                    value: '',
                    variableType: 'env_var',
                    protected: false,
                    masked: false,
                    raw: false,
                    environmentScope: '*',
                  },
                })
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#fc6d26] px-3 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Variable</span>
            </button>
          )}

          {subTab === 'schedules' && (
            <button
              type="button"
              disabled={!resolvedTarget}
              onClick={() => {
                setSchedRef(resolvedTarget?.defaultBranch || 'main');
                setScheduleDialog(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#fc6d26] px-3 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Schedule</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (subTab === 'pipelines') {
                void loadPipelines();
                if (selectedPipelineId) void loadPipelineDetail(selectedPipelineId);
              } else if (subTab === 'variables') {
                void loadVariables();
              } else {
                void loadSchedules();
              }
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-default)' }}
            title="Refresh"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                loadingPipelines || loadingJobs || loadingVars || loadingSchedules ? 'animate-spin' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* TAB 1: PIPELINES & JOBS */}
      {subTab === 'pipelines' && (
        <div className="flex flex-1 overflow-hidden">
          {/* Left: Pipelines List */}
          <aside
            className="flex w-[290px] shrink-0 flex-col border-r"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-default)',
            }}
          >
            {/* Status & Ref Filters */}
            <div className="space-y-1.5 border-b p-2" style={{ borderColor: 'var(--border-muted)' }}>
              <div className="grid grid-cols-2 gap-1.5">
                <Select
                  size="sm"
                  value={statusFilter}
                  onChange={setStatusFilter}
                  className="w-full"
                  options={[
                    { value: 'all', label: 'All statuses' },
                    { value: 'running', label: 'Running', dotColor: '#38bdf8' },
                    { value: 'pending', label: 'Pending', dotColor: '#f59e0b' },
                    { value: 'success', label: 'Passed', dotColor: '#10b981' },
                    { value: 'failed', label: 'Failed', dotColor: '#f43f5e' },
                    { value: 'manual', label: 'Manual', dotColor: '#8b5cf6' },
                    { value: 'canceled', label: 'Canceled', dotColor: '#71717a' },
                  ]}
                />
                <Select
                  size="sm"
                  ariaLabel="Filter pipelines by branch"
                  value={refFilter}
                  onChange={setRefFilter}
                  className="w-full"
                  placeholder="All branches"
                  options={branchFilterOptions}
                />
              </div>
            </div>

            {/* Pipeline List */}
            <div className="flex-1 overflow-y-auto">
              {loadingPipelines ? (
                <div className="flex items-center justify-center gap-2 py-10 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading pipelines...</span>
                </div>
              ) : pipelines.length === 0 ? (
                <div className="p-6 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  No pipelines found for this project/filter.
                </div>
              ) : (
                pipelines.map((p) => {
                  const st = getStatusStyle(p.status);
                  const StIcon = st.Icon;
                  const isSelected = selectedPipelineId === p.id;
                  return (
                    <div
                      key={p.id}
                      onClick={() => setSelectedPipelineId(p.id)}
                      className="cursor-pointer border-b px-3 py-2.5 transition-colors hover:bg-[var(--bg-hover)]"
                      style={{
                        borderColor: 'var(--border-muted)',
                        backgroundColor: isSelected ? 'var(--bg-active)' : undefined,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <StIcon className={`h-4 w-4 shrink-0 ${st.color} ${st.spin ? 'animate-spin' : ''}`} />
                          <span className="font-mono-code text-[12px] font-semibold">#{p.id}</span>
                          <span className={`rounded px-1.5 py-[0.5px] text-[10px] font-medium ${st.pill}`}>
                            {st.label}
                          </span>
                        </div>
                        <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {formatRelativeTime(p.updatedAt)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono-code truncate font-medium">{p.ref}</span>
                        <span className="font-mono-code shrink-0 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {p.sha.slice(0, 8)}
                        </span>
                      </div>
                      {p.source && (
                        <div className="mt-0.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          trigger: {p.source}
                          {p.duration ? ` · ${formatDuration(p.duration)}` : ''}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right: Pipeline Stage Graph + Live Job Trace Viewer */}
          <main className="flex flex-1 flex-col overflow-hidden">
            {!selectedPipeline ? (
              <div className="flex flex-1 items-center justify-center text-[13px]" style={{ color: 'var(--text-muted)' }}>
                Select a pipeline to inspect its stages, jobs, and logs.
              </div>
            ) : (
              <>
                {/* Selected Pipeline Toolbar */}
                <div
                  className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                  }}
                >
                  <div className="flex flex-wrap items-center gap-2 text-[12px]">
                    <span className="font-mono-code font-bold">Pipeline #{selectedPipeline.id}</span>
                    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${getStatusStyle(selectedPipeline.status).pill}`}>
                      {getStatusStyle(selectedPipeline.status).label}
                    </span>
                    <code className="font-mono-code rounded bg-black/5 px-1.5 py-0.5 text-[11px] dark:bg-white/10">
                      {selectedPipeline.ref}
                    </code>
                    <span className="font-mono-code text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {selectedPipeline.sha.slice(0, 8)}
                    </span>
                    {selectedPipeline.user && (
                      <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        by @{selectedPipeline.user.username}
                      </span>
                    )}
                    {selectedPipeline.duration != null && (
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        · {formatDuration(selectedPipeline.duration)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handlePipelineAction('retry', selectedPipeline)}
                      className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--border-default)' }}
                      title="Retry failed jobs in pipeline"
                    >
                      <RotateCw className="h-3 w-3" />
                      <span>Retry</span>
                    </button>
                    {(selectedPipeline.status === 'running' ||
                      selectedPipeline.status === 'pending' ||
                      selectedPipeline.status === 'created') && (
                      <button
                        type="button"
                        onClick={() => void handlePipelineAction('cancel', selectedPipeline)}
                        className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium text-amber-600 hover:bg-amber-500/10 dark:text-amber-400"
                        style={{ borderColor: 'var(--border-default)' }}
                      >
                        <Square className="h-3 w-3" />
                        <span>Cancel</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void window.gitlabDesktop.openExternalUrl(selectedPipeline.webUrl)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--border-default)' }}
                      title="Open pipeline in GitLab"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePipelineAction('delete', selectedPipeline)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border text-rose-500 hover:bg-rose-500/10"
                      style={{ borderColor: 'var(--border-default)' }}
                      title="Delete pipeline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Resizable Split Container: Upper Stages & Jobs + Draggable Divider + Lower Terminal */}
                <div
                  ref={splitContainerRef}
                  className={`flex flex-1 flex-col overflow-hidden ${isResizingSplit ? 'select-none' : ''}`}
                >
                  {/* Stage-Grouped Jobs Horizontal & Vertical Scrollable Graph */}
                  {!terminalMaximized && (
                    <div
                      className="shrink-0 overflow-auto px-4 py-3"
                      style={{ height: `${stagesHeightPct}%` }}
                    >
                      {loadingJobs ? (
                        <div className="flex items-center gap-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Loading stages &amp; jobs...</span>
                        </div>
                      ) : stages.length === 0 ? (
                        <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>
                          No jobs in this pipeline.
                        </div>
                      ) : (
                        <div className="flex items-start gap-4">
                          {stages.map((stage) => (
                            <div
                              key={stage.name}
                              className="w-[210px] shrink-0 rounded-lg border p-2.5"
                              style={{
                                backgroundColor: 'var(--bg-subtle)',
                                borderColor: 'var(--border-default)',
                              }}
                            >
                              <div
                                className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                <span className="truncate">{stage.name}</span>
                                <span>{stage.jobs.length}</span>
                              </div>

                              <div className="space-y-1.5">
                                {stage.jobs.map((job) => {
                                  const jst = getStatusStyle(job.status);
                                  const JIcon = jst.Icon;
                                  const isActiveJob = selectedJob?.id === job.id;
                                  return (
                                    <div
                                      key={job.id}
                                      onClick={() => setSelectedJob(job)}
                                      className="cursor-pointer rounded-md border p-2 transition-colors hover:border-[#fc6d26]"
                                      style={{
                                        backgroundColor: isActiveJob
                                          ? 'var(--bg-active)'
                                          : 'var(--bg-canvas)',
                                        borderColor: isActiveJob ? '#fc6d26' : 'var(--border-default)',
                                      }}
                                    >
                                      <div className="flex items-center justify-between gap-1.5">
                                        <div className="flex min-w-0 items-center gap-1.5">
                                          <JIcon
                                            className={`h-3.5 w-3.5 shrink-0 ${jst.color} ${
                                              jst.spin ? 'animate-spin' : ''
                                            }`}
                                          />
                                          <span className="truncate text-[12px] font-medium" title={job.name}>
                                            {job.name}
                                          </span>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-0.5">
                                          {job.status === 'manual' && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                void handleJobAction('play', job);
                                              }}
                                              className="rounded p-1 text-violet-500 hover:bg-violet-500/15"
                                              title="Run manual job"
                                            >
                                              <Play className="h-3 w-3" />
                                            </button>
                                          )}
                                          {(job.status === 'running' || job.status === 'pending') && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                void handleJobAction('cancel', job);
                                              }}
                                              className="rounded p-1 text-amber-500 hover:bg-amber-500/15"
                                              title="Cancel job"
                                            >
                                              <Square className="h-3 w-3" />
                                            </button>
                                          )}
                                          {(job.status === 'failed' ||
                                            job.status === 'success' ||
                                            job.status === 'canceled') && (
                                            <button
                                              type="button"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                void handleJobAction('retry', job);
                                              }}
                                              className="rounded p-1 opacity-75 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/10"
                                              title="Retry job"
                                            >
                                              <RotateCw className="h-3 w-3" />
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                      <div
                                        className="mt-1 flex items-center justify-between text-[10px]"
                                        style={{ color: 'var(--text-muted)' }}
                                      >
                                        <span>{job.duration != null ? formatDuration(job.duration) : job.status}</span>
                                        {job.allowFailure && <span>allow_failure</span>}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Draggable Horizontal Resize Handle */}
                  {!terminalMaximized && (
                    <div
                      onMouseDown={startSplitResize}
                      onDoubleClick={() => setStagesHeightPct(42)}
                      role="separator"
                      aria-orientation="horizontal"
                      title="Drag to resize stages & terminal (double-click to reset)"
                      className={`group relative flex h-[7px] shrink-0 cursor-row-resize items-center justify-center border-y transition-colors ${
                        isResizingSplit ? 'bg-[#fc6d26]/25' : 'hover:bg-[#fc6d26]/15'
                      }`}
                      style={{
                        borderColor: isResizingSplit ? '#fc6d26' : 'var(--border-default)',
                        backgroundColor: isResizingSplit ? undefined : 'var(--bg-subtle)',
                      }}
                    >
                      <span
                        className={`h-[3px] w-10 rounded-full transition-colors ${
                          isResizingSplit
                            ? 'bg-[#fc6d26]'
                            : 'bg-zinc-400/50 group-hover:bg-[#fc6d26]'
                        }`}
                      />
                    </div>
                  )}

                  {/* Live Job Log Viewer */}
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0d1117] text-[#e6edf3]">
                    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#30363d] bg-[#161b22] px-3 py-1.5 text-[11px]">
                      <div className="flex items-center gap-2">
                        <Terminal className="h-3.5 w-3.5 text-[#fc6d26]" />
                        <span className="font-semibold">
                          {selectedJob ? `${selectedJob.stage} / ${selectedJob.name} (#${selectedJob.id})` : 'Job Log'}
                        </span>
                        {selectedJob?.runnerDescription && (
                          <span className="text-[#8b949e]">· runner: {selectedJob.runnerDescription}</span>
                        )}
                        {isStreamingJob && (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-400">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                            Streaming
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <div className="flex h-6 items-center gap-1 rounded border border-[#30363d] bg-[#0d1117] px-2">
                          <Search className="h-3 w-3 text-[#8b949e]" />
                          <input
                            value={logSearch}
                            onChange={(e) => setLogSearch(e.target.value)}
                            placeholder="Search log..."
                            className="w-[130px] bg-transparent text-[11px] text-[#e6edf3] outline-none"
                          />
                        </div>
                        {selectedJob && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                void loadJobTrace(selectedJob.id, {
                                  silent: false,
                                  incremental: false,
                                })
                              }
                              className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#30363d] hover:bg-white/10"
                              title="Reload full log"
                            >
                              <RefreshCw className={`h-3 w-3 ${loadingTrace ? 'animate-spin' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard.writeText(
                                  allParsedTraceLines.map((l) => l.plain).join('\n')
                                );
                                pushToast('info', 'Copied job log to clipboard');
                              }}
                              className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#30363d] hover:bg-white/10"
                              title="Copy plain text log"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleJobAction('erase', selectedJob)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#30363d] text-rose-400 hover:bg-rose-500/15"
                              title="Erase job log & artifacts"
                            >
                              <Eraser className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void window.gitlabDesktop.openExternalUrl(selectedJob.webUrl)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#30363d] hover:bg-white/10"
                              title="Open job in GitLab"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setTerminalMaximized((v) => !v)}
                          className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#30363d] hover:bg-white/10"
                          title={terminalMaximized ? 'Restore split view' : 'Maximize terminal'}
                        >
                          {terminalMaximized ? (
                            <Minimize2 className="h-3 w-3" />
                          ) : (
                            <Maximize2 className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div
                      ref={logContainerRef}
                      className="flex-1 overflow-auto p-3 font-mono-code text-[11.5px] leading-[1.55] select-text"
                    >
                      {loadingTrace && !jobTrace ? (
                        <div className="flex items-center gap-2 text-[#8b949e]">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Loading job trace...</span>
                        </div>
                      ) : traceLines.length === 0 ? (
                        <div className="text-[#8b949e]">
                          {selectedJob
                            ? 'No log output yet (job may be pending, manual, or erased).'
                            : 'Select a job above to view its log trace.'}
                        </div>
                      ) : (
                        traceLines.map((line) => {
                          const sec = line.sectionHeader;
                          const isCollapsed = sec ? Boolean(collapsedSections[sec.id]) : false;
                          return (
                            <div
                              key={line.lineNumber}
                              onClick={
                                sec
                                  ? () =>
                                      setCollapsedSections((prev) => ({
                                        ...prev,
                                        [sec.id]: !prev[sec.id],
                                      }))
                                  : undefined
                              }
                              className={`flex items-start rounded px-1 hover:bg-white/5 ${
                                sec ? 'cursor-pointer' : ''
                              }`}
                            >
                              <span className="mr-1.5 flex w-[14px] shrink-0 select-none items-center justify-center pt-[3px] text-[#8b949e]">
                                {sec ? (
                                  isCollapsed ? (
                                    <ChevronRight className="h-3 w-3" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3" />
                                  )
                                ) : null}
                              </span>
                              <span className="mr-3 w-[38px] shrink-0 select-none text-right text-[#6e7681]">
                                {line.lineNumber}
                              </span>
                              <span className="min-w-0 flex-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                                {config.settings.renderAnsiColors
                                  ? line.segments.map((seg, i) => (
                                      <span
                                        key={i}
                                        style={{
                                          color: seg.color,
                                          fontWeight: seg.bold ? 700 : undefined,
                                          opacity: seg.dim ? 0.65 : undefined,
                                        }}
                                      >
                                        {seg.text}
                                      </span>
                                    ))
                                  : line.plain}
                              </span>
                              {sec && sec.durationSec !== undefined && (
                                <span className="ml-3 shrink-0 select-none rounded bg-white/10 px-1.5 py-[1px] text-[10px] text-[#8b949e]">
                                  {formatDuration(sec.durationSec)}
                                </span>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </main>
        </div>
      )}

      {/* TAB 2: CI/CD VARIABLES (Project + Inherited Group Variables) */}
      {subTab === 'variables' && (
        <div className="flex-1 overflow-y-auto p-5">
          {loadingVars ? (
            <div className="flex items-center gap-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading project &amp; group CI/CD variables...</span>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Helper renderer for a CI Variables table */}
              {(() => {
                const renderVarsTable = (
                  items: GitLabCiVariable[],
                  keyPrefix: string,
                  target:
                    | { scope: 'project' }
                    | { scope: 'group'; groupIdOrPath: string | number; groupName: string }
                ) => (
                  <div
                    className="overflow-x-auto rounded-lg border"
                    style={{ borderColor: 'var(--border-default)' }}
                  >
                    <table className="w-full min-w-[600px] border-collapse text-left text-[12px]">
                      <thead>
                        <tr
                          className="border-b whitespace-nowrap text-[11px] font-semibold uppercase"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: 'var(--border-default)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          <th className="px-3 py-2">Key</th>
                          <th className="px-3 py-2">Value</th>
                          <th className="px-3 py-2">Scope</th>
                          <th className="px-3 py-2">Flags</th>
                          <th className="px-3 py-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((v) => {
                          const rowKey = `${keyPrefix}:${v.key}:${v.environmentScope}`;
                          const revealed = Boolean(revealedVars[rowKey]);
                          return (
                            <tr
                              key={rowKey}
                              className="border-b last:border-b-0 hover:bg-[var(--bg-subtle)]"
                              style={{ borderColor: 'var(--border-muted)' }}
                            >
                              <td className="px-3 py-2 font-mono-code font-semibold">{v.key}</td>
                              <td className="max-w-[280px] px-3 py-2 font-mono-code">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate">
                                    {revealed ? v.value : '••••••••••••'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedVars((prev) => ({
                                        ...prev,
                                        [rowKey]: !prev[rowKey],
                                      }))
                                    }
                                    className="rounded p-0.5 opacity-60 hover:opacity-100"
                                    title={revealed ? 'Hide value' : 'Reveal value'}
                                  >
                                    {revealed ? (
                                      <EyeOff className="h-3.5 w-3.5" />
                                    ) : (
                                      <Eye className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void navigator.clipboard.writeText(v.value);
                                      pushToast('info', `Copied value of "${v.key}"`);
                                    }}
                                    className="rounded p-0.5 opacity-60 hover:opacity-100"
                                    title="Copy value"
                                  >
                                    <Copy className="h-3 w-3" />
                                  </button>
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 font-mono-code text-[11px]">
                                {v.environmentScope}
                              </td>
                              <td className="px-3 py-2">
                                <div className="flex flex-wrap gap-1 text-[10px]">
                                  <span className="rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                                    {v.variableType}
                                  </span>
                                  {v.protected && (
                                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-600 dark:text-amber-400">
                                      protected
                                    </span>
                                  )}
                                  {v.masked && (
                                    <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-sky-600 dark:text-sky-400">
                                      masked
                                    </span>
                                  )}
                                  {v.raw && (
                                    <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-violet-600 dark:text-violet-400">
                                      raw
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setVarDialog({
                                        mode: 'edit',
                                        targetKey:
                                          target.scope === 'group'
                                            ? `group:${target.groupIdOrPath}`
                                            : 'project',
                                        variable: { ...v },
                                      })
                                    }
                                    className="rounded p-1 hover:bg-[var(--bg-hover)]"
                                    title="Edit variable"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteVariable(v, target)}
                                    className="rounded p-1 text-rose-500 hover:bg-rose-500/10"
                                    title="Delete variable"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );

                return (
                  <>
                    {/* 1. Group CI/CD Variables (inherited by project) */}
                    {groupVariableSets.map((grp) => (
                      <section key={String(grp.groupIdOrPath)} className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <KeyRound className="h-4 w-4 text-[#fc6d26]" />
                            <h3 className="text-[13px] font-semibold">
                              Group Variables — {grp.groupName}
                            </h3>
                            <span className="rounded bg-[#6e49cb]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#6e49cb] dark:text-[#a88ef0]">
                              Inherited · {grp.variables.length}
                            </span>
                            <span
                              className="hidden font-mono-code text-[11px] sm:inline"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {grp.groupFullPath}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setVarDialog({
                                mode: 'create',
                                targetKey: `group:${grp.groupIdOrPath}`,
                                variable: {
                                  key: '',
                                  value: '',
                                  variableType: 'env_var',
                                  protected: false,
                                  masked: false,
                                  raw: false,
                                  environmentScope: '*',
                                },
                              })
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                            style={{ borderColor: 'var(--border-default)' }}
                          >
                            <Plus className="h-3 w-3 text-[#fc6d26]" />
                            <span>Add Group Variable</span>
                          </button>
                        </div>

                        {grp.variables.length === 0 ? (
                          <div
                            className="rounded-lg border border-dashed px-4 py-4 text-[12px]"
                            style={{
                              borderColor: 'var(--border-default)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {grp.error
                              ? `Unable to read variables for ${grp.groupName} (${grp.error}). Owner/Maintainer access may be required.`
                              : `No CI/CD variables defined on group "${grp.groupName}".`}
                          </div>
                        ) : (
                          renderVarsTable(grp.variables, `grp:${grp.groupIdOrPath}`, {
                            scope: 'group',
                            groupIdOrPath: grp.groupIdOrPath,
                            groupName: grp.groupName,
                          })
                        )}
                      </section>
                    ))}

                    {/* 2. Project CI/CD Variables */}
                    {resolvedTarget && (
                      <section className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <KeyRound className="h-4 w-4 text-sky-500" />
                            <h3 className="text-[13px] font-semibold">
                              Project Variables —{' '}
                              {String(resolvedTarget.projectName).split('/').pop() ||
                                resolvedTarget.projectName}
                            </h3>
                            <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                              Project · {variables.length}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setVarDialog({
                                mode: 'create',
                                targetKey: 'project',
                                variable: {
                                  key: '',
                                  value: '',
                                  variableType: 'env_var',
                                  protected: false,
                                  masked: false,
                                  raw: false,
                                  environmentScope: '*',
                                },
                              })
                            }
                            className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                            style={{ borderColor: 'var(--border-default)' }}
                          >
                            <Plus className="h-3 w-3 text-[#fc6d26]" />
                            <span>Add Project Variable</span>
                          </button>
                        </div>

                        {variables.length === 0 ? (
                          <div
                            className="rounded-lg border border-dashed px-4 py-4 text-[12px]"
                            style={{
                              borderColor: 'var(--border-default)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            No project-level CI/CD variables defined (Maintainer+ access required to
                            view/edit).
                          </div>
                        ) : (
                          renderVarsTable(variables, 'proj', { scope: 'project' })
                        )}
                      </section>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PIPELINE SCHEDULES */}
      {subTab === 'schedules' && (
        <div className="flex-1 overflow-y-auto p-5">
          {loadingSchedules ? (
            <div className="flex items-center gap-2 text-[12px]" style={{ color: 'var(--text-muted)' }}>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Loading pipeline schedules...</span>
            </div>
          ) : schedules.length === 0 ? (
            <div
              className="rounded-lg border border-dashed p-8 text-center text-[12px]"
              style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
            >
              <CalendarClock className="mx-auto mb-2 h-6 w-6 opacity-50" />
              No pipeline schedules configured for this project.
            </div>
          ) : (
            <div className="space-y-2">
              {schedules.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3.5"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-default)',
                  }}
                >
                  <div>
                    <div className="flex items-center gap-2 text-[13px] font-semibold">
                      <span>{s.description}</span>
                      <span
                        className={`rounded px-1.5 py-[1px] text-[10px] font-medium ${
                          s.active
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-zinc-500/15 text-zinc-500'
                        }`}
                      >
                        {s.active ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      <code className="font-mono-code rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                        {s.cron} ({s.cronTimezone})
                      </code>
                      <span>
                        Branch: <code className="font-mono-code">{s.ref}</code>
                      </span>
                      {s.nextRunAt && <span>Next run: {new Date(s.nextRunAt).toLocaleString()}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!resolvedTarget) return;
                        const r = await window.gitlabDesktop.playPipelineSchedule({
                          instanceId: resolvedTarget.instanceId,
                          accountId: resolvedTarget.accountId,
                          projectIdOrPath: resolvedTarget.projectIdOrPath,
                          scheduleId: s.id,
                        });
                        if (r.ok) {
                          pushToast('success', `Triggered schedule "${s.description}"`);
                          setSubTab('pipelines');
                          void loadPipelines();
                        } else {
                          pushToast('error', r.error || 'Failed to trigger schedule');
                        }
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-[11px] font-medium hover:border-[#fc6d26] hover:text-[#fc6d26]"
                      style={{ borderColor: 'var(--border-default)' }}
                    >
                      <Play className="h-3 w-3" />
                      <span>Run Now</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!resolvedTarget) return;
                        if (!confirmDestructive(`Delete schedule "${s.description}"?`)) return;
                        const r = await window.gitlabDesktop.deletePipelineSchedule({
                          instanceId: resolvedTarget.instanceId,
                          accountId: resolvedTarget.accountId,
                          projectIdOrPath: resolvedTarget.projectIdOrPath,
                          scheduleId: s.id,
                        });
                        if (r.ok) {
                          pushToast('info', `Deleted schedule "${s.description}"`);
                          await loadSchedules();
                        } else {
                          pushToast('error', r.error || 'Failed to delete schedule');
                        }
                      }}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md border text-rose-500 hover:bg-rose-500/10"
                      style={{ borderColor: 'var(--border-default)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Run Pipeline Modal */}
      {runModalOpen && (
        <ModalShell
          title="Run Pipeline"
          subtitle={`Trigger a manual pipeline on ${resolvedTarget?.projectName}`}
          widthClass="max-w-[500px]"
          onClose={() => setRunModalOpen(false)}
        >
          <form onSubmit={(e) => void handleTriggerPipeline(e)} className="space-y-4 p-5">
            <div>
              <label className="mb-1 block text-[12px] font-medium">Branch or Tag (ref) *</label>
              <input
                required
                autoFocus
                value={runRef}
                onChange={(e) => setRunRef(e.target.value)}
                placeholder="main"
                className="w-full rounded-md border px-3 py-2 font-mono-code text-[12px] outline-none focus:border-[#fc6d26]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[12px] font-medium">Pipeline Variables (optional)</label>
                <button
                  type="button"
                  onClick={() => setRunVars((prev) => [...prev, { key: '', value: '' }])}
                  className="text-[11px] font-medium text-[#fc6d26] hover:underline"
                >
                  + Add variable
                </button>
              </div>
              {runVars.map((v, idx) => (
                <div key={idx} className="flex gap-1.5">
                  <input
                    value={v.key}
                    onChange={(e) =>
                      setRunVars((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, key: e.target.value } : item))
                      )
                    }
                    placeholder="VARIABLE_KEY"
                    className="w-1/2 rounded-md border px-2.5 py-1.5 font-mono-code text-[12px]"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                  />
                  <input
                    value={v.value}
                    onChange={(e) =>
                      setRunVars((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, value: e.target.value } : item
                        )
                      )
                    }
                    placeholder="value"
                    className="flex-1 rounded-md border px-2.5 py-1.5 font-mono-code text-[12px]"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                  />
                  {runVars.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setRunVars((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded p-1.5 opacity-60 hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRunModalOpen(false)}
                className="rounded-md border px-3.5 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!runRef.trim() || submitting}
                className="flex items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{submitting ? 'Starting...' : 'Run Pipeline'}</span>
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Add / Edit CI Variable Modal */}
      {varDialog && (
        <ModalShell
          title={varDialog.mode === 'create' ? 'Add CI/CD Variable' : `Edit "${varDialog.variable.key}"`}
          widthClass="max-w-[500px]"
          onClose={() => setVarDialog(null)}
        >
          <form onSubmit={(e) => void handleSaveVariable(e)} className="space-y-3.5 p-5">
            <div>
              <label className="mb-1 block text-[12px] font-medium">Target Level</label>
              <Select
                disabled={varDialog.mode === 'edit'}
                value={varDialog.targetKey}
                onChange={(val) => setVarDialog({ ...varDialog, targetKey: val })}
                className="w-full"
                options={[
                  ...(resolvedTarget
                    ? [
                        {
                          value: 'project',
                          label: `Project: ${String(resolvedTarget.projectName).split('/').pop() || resolvedTarget.projectName}`,
                          dotColor: '#38bdf8',
                        },
                      ]
                    : []),
                  ...variableGroups.map((g) => ({
                    value: `group:${g.idOrPath}`,
                    label: `Group: ${g.name}`,
                    description: g.fullPath,
                    dotColor: '#6e49cb',
                  })),
                ]}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[12px] font-medium">Key *</label>
                <input
                  required
                  disabled={varDialog.mode === 'edit'}
                  value={varDialog.variable.key}
                  onChange={(e) =>
                    setVarDialog({
                      ...varDialog,
                      variable: { ...varDialog.variable, key: e.target.value },
                    })
                  }
                  placeholder="API_ENDPOINT"
                  className="w-full rounded-md border px-2.5 py-1.5 font-mono-code text-[12px] disabled:opacity-60"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium">Environment Scope</label>
                <input
                  value={varDialog.variable.environmentScope}
                  onChange={(e) =>
                    setVarDialog({
                      ...varDialog,
                      variable: { ...varDialog.variable, environmentScope: e.target.value },
                    })
                  }
                  placeholder="*"
                  className="w-full rounded-md border px-2.5 py-1.5 font-mono-code text-[12px]"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-medium">Value *</label>
              <textarea
                required
                rows={3}
                value={varDialog.variable.value}
                onChange={(e) =>
                  setVarDialog({
                    ...varDialog,
                    variable: { ...varDialog.variable, value: e.target.value },
                  })
                }
                className="w-full rounded-md border px-2.5 py-1.5 font-mono-code text-[12px]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
              />
            </div>

            <div className="flex flex-wrap gap-4 text-[12px]">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={varDialog.variable.protected}
                  onChange={(e) =>
                    setVarDialog({
                      ...varDialog,
                      variable: { ...varDialog.variable, protected: e.target.checked },
                    })
                  }
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>Protected</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={varDialog.variable.masked}
                  onChange={(e) =>
                    setVarDialog({
                      ...varDialog,
                      variable: { ...varDialog.variable, masked: e.target.checked },
                    })
                  }
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>Masked</span>
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={varDialog.variable.raw}
                  onChange={(e) =>
                    setVarDialog({
                      ...varDialog,
                      variable: { ...varDialog.variable, raw: e.target.checked },
                    })
                  }
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>Raw (do not expand $)</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVarDialog(null)}
                className="rounded-md border px-3.5 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329]"
              >
                {submitting ? 'Saving...' : 'Save Variable'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* New Schedule Modal */}
      {scheduleDialog && (
        <ModalShell
          title="New Pipeline Schedule"
          widthClass="max-w-[460px]"
          onClose={() => setScheduleDialog(false)}
        >
          <form onSubmit={(e) => void handleCreateSchedule(e)} className="space-y-3.5 p-5">
            <div>
              <label className="mb-1 block text-[12px] font-medium">Description *</label>
              <input
                required
                autoFocus
                value={schedDesc}
                onChange={(e) => setSchedDesc(e.target.value)}
                placeholder="Nightly regression build"
                className="w-full rounded-md border px-3 py-2 text-[12px]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[12px] font-medium">Cron Expression *</label>
                <input
                  required
                  value={schedCron}
                  onChange={(e) => setSchedCron(e.target.value)}
                  placeholder="0 2 * * *"
                  className="w-full rounded-md border px-2.5 py-1.5 font-mono-code text-[12px]"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium">Timezone</label>
                <input
                  value={schedTz}
                  onChange={(e) => setSchedTz(e.target.value)}
                  placeholder="UTC"
                  className="w-full rounded-md border px-2.5 py-1.5 text-[12px]"
                  style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium">Target Branch / Tag *</label>
              <input
                required
                value={schedRef}
                onChange={(e) => setSchedRef(e.target.value)}
                className="w-full rounded-md border px-2.5 py-1.5 font-mono-code text-[12px]"
                style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-default)' }}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setScheduleDialog(false)}
                className="rounded-md border px-3.5 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-default)' }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329]"
              >
                {submitting ? 'Creating...' : 'Create Schedule'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
};
