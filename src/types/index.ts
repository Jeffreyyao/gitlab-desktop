export interface GitLabInstance {
  id: string;
  name: string;
  baseUrl: string;
  host: string;
  color: string;
  allowInsecureTls: boolean;
  version?: string;
  oauthClientId?: string;
  createdAt: string;
}

export interface GitLabAccount {
  id: string;
  instanceId: string;
  userId: number;
  username: string;
  name: string;
  email: string;
  avatarUrl: string;
  webUrl: string;
  authType?: 'pat' | 'oauth';
  label?: string;
  scopes?: string[];
  tokenLastValidatedAt?: string;
  createdAt: string;
}

export interface GlabDetectedHost {
  host: string;
  baseUrl: string;
  user?: string;
  hasToken: boolean;
  isOAuth: boolean;
  configPath: string;
}

export interface LocalRepository {
  id: string;
  name: string;
  path: string;
  instanceId?: string;
  accountId?: string;
  remoteUrl?: string;
  projectPath?: string;
  lastOpenedAt: string;
  lastFetchedAt?: string;
}

export interface AppSettings {
  theme: 'system' | 'light' | 'dark';
  externalEditor: 'vscode' | 'cursor' | 'zed' | 'webstorm' | 'sublime' | 'custom';
  customEditorCommand: string;
  externalTerminal: 'terminal' | 'iterm' | 'warp' | 'ghostty' | 'wt' | 'gnome-terminal';
  defaultCloneDir: string;
  defaultBranchName: string;
  diffMode: 'unified' | 'split';
  autoSyncGitAuthor: boolean;
  confirmDiscardChanges: boolean;
  preferredCloneProtocol: 'https' | 'ssh';
  defaultVisibility: 'private' | 'internal' | 'public';
  includeSubgroupProjects: boolean;
  showArchivedProjects: boolean;
  projectsPerPage: number;
  pipelineAutoRefresh: boolean;
  pipelinePollIntervalSec: number;
  pipelinesPerPage: number;
  renderAnsiColors: boolean;
  autoScrollJobLogs: boolean;
  confirmDestructiveCiActions: boolean;
}

export interface WindowBounds {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized?: boolean;
}

export interface ExternalRegistry {
  id: string;
  name: string;
  baseUrl: string;
  host: string;
  kind: 'auto' | 'docker-v2' | 'harbor';
  username?: string;
  hasSecret: boolean;
  allowInsecureTls: boolean;
  color: string;
  createdAt: string;
}

export interface ExternalRegistryRepo {
  name: string;
  fullPath: string;
  location: string;
  projectName?: string;
  artifactCount?: number;
  pullCount?: number;
  updatedAt?: string;
  detectedKind: 'harbor' | 'docker-v2';
}

export interface ExternalRegistryTag {
  name: string;
  location: string;
  digest?: string;
  mediaType?: string;
  totalSize?: number;
  architecture?: string;
  os?: string;
  createdAt?: string;
  pushedAt?: string;
  projectName?: string;
  repoName?: string;
}

export interface AppConfig {
  instances: GitLabInstance[];
  accounts: GitLabAccount[];
  repositories: LocalRepository[];
  externalRegistries: ExternalRegistry[];
  activeInstanceId: string | null;
  activeAccountId: string | null;
  activeRepositoryId: string | null;
  settings: AppSettings;
  windowBounds?: WindowBounds;
}

export type FileStatusCode =
  | 'modified'
  | 'added'
  | 'deleted'
  | 'renamed'
  | 'copied'
  | 'untracked'
  | 'conflicted';

export interface WorkingTreeFile {
  path: string;
  oldPath?: string;
  indexStatus: string;
  workTreeStatus: string;
  status: FileStatusCode;
  staged: boolean;
  unstaged: boolean;
}

export interface RepoStatus {
  branch: string;
  detached: boolean;
  upstream: string | null;
  ahead: number;
  behind: number;
  files: WorkingTreeFile[];
  hasRemote: boolean;
  remoteUrl: string | null;
  gitUserName: string | null;
  gitUserEmail: string | null;
  isMerging: boolean;
  isRebasing: boolean;
  stashCount: number;
  lastCommitSha: string | null;
  lastCommitSummary: string | null;
  lastFetchedAt: string | null;
}

export interface GitBranch {
  name: string;
  current: boolean;
  isRemote: boolean;
  upstream?: string;
  lastCommitSha: string;
  lastCommitSubject: string;
  lastCommitDate: string;
  ahead?: number;
  behind?: number;
}

export interface GitCommit {
  sha: string;
  shortSha: string;
  parents: string[];
  authorName: string;
  authorEmail: string;
  date: string;
  subject: string;
  body: string;
  refs: string[];
}

export interface CommitFileChange {
  path: string;
  oldPath?: string;
  status: FileStatusCode;
  additions: number;
  deletions: number;
  binary: boolean;
}

export interface CommitDetail {
  commit: GitCommit;
  files: CommitFileChange[];
  totalAdditions: number;
  totalDeletions: number;
}

export interface StashEntry {
  index: number;
  ref: string;
  branch: string;
  message: string;
  date: string;
}

export interface FileDiffResult {
  path: string;
  rawDiff: string;
  isBinary: boolean;
  isTooLarge: boolean;
  isNew: boolean;
  isDeleted: boolean;
  oldContent?: string;
  newContent?: string;
}

export interface GitLabProject {
  id: number;
  name: string;
  nameWithNamespace: string;
  path: string;
  pathWithNamespace: string;
  description: string | null;
  visibility: 'private' | 'internal' | 'public';
  httpUrlToRepo: string;
  sshUrlToRepo: string;
  webUrl: string;
  defaultBranch: string | null;
  lastActivityAt: string;
  starCount: number;
  forksCount: number;
  openIssuesCount: number;
  archived: boolean;
  namespaceId?: number;
  namespaceFullPath?: string;
  avatarUrl: string | null;
}

export interface GitLabGroup {
  id: number;
  name: string;
  path: string;
  fullName: string;
  fullPath: string;
  description: string | null;
  visibility: 'private' | 'internal' | 'public';
  parentId: number | null;
  webUrl: string;
  avatarUrl: string | null;
  subgroupCreationLevel?: string;
  projectCreationLevel?: string;
  createdAt?: string;
}

export interface GitLabMember {
  id: number;
  username: string;
  name: string;
  state: string;
  accessLevel: number;
  webUrl: string;
  expiresAt: string | null;
}

export interface GitLabUserRef {
  id?: number;
  name: string;
  username: string;
  avatarUrl: string;
}

export interface GitLabBranch {
  name: string;
  default: boolean;
  protected: boolean;
  merged: boolean;
  webUrl?: string;
  commitSha?: string;
}

export interface GitLabJobTraceChunk {
  chunk: string;
  offset: number;
  nextOffset: number;
  totalBytes?: number;
  reset: boolean;
}

export interface GitLabMergeRequest {
  id: number;
  iid: number;
  projectId?: number;
  projectPath?: string;
  title: string;
  description: string | null;
  state: 'opened' | 'closed' | 'merged' | 'locked';
  draft: boolean;
  sourceBranch: string;
  targetBranch: string;
  webUrl: string;
  createdAt: string;
  updatedAt: string;
  mergedAt?: string | null;
  closedAt?: string | null;
  author: GitLabUserRef;
  assignees?: GitLabUserRef[];
  reviewers?: GitLabUserRef[];
  labels: string[];
  hasConflicts: boolean;
  mergeStatus: string;
  detailedMergeStatus?: string;
  pipelineStatus?: string;
  userNotesCount?: number;
  upvotes?: number;
  downvotes?: number;
  squash?: boolean;
  shouldRemoveSourceBranch?: boolean;
  sha?: string;
  diffRefs?: {
    baseSha: string;
    headSha: string;
    startSha: string;
  } | null;
}

export interface GitLabMrDiffFile {
  oldPath: string;
  newPath: string;
  newFile: boolean;
  renamedFile: boolean;
  deletedFile: boolean;
  diff: string;
  generatedFile?: boolean;
}

export interface GitLabMrNotePosition {
  baseSha?: string;
  startSha?: string;
  headSha?: string;
  positionType?: string;
  oldPath?: string;
  newPath?: string;
  oldLine?: number | null;
  newLine?: number | null;
}

export interface GitLabMrNote {
  id: number;
  body: string;
  system: boolean;
  resolvable: boolean;
  resolved: boolean;
  resolvedBy?: GitLabUserRef | null;
  author: GitLabUserRef;
  createdAt: string;
  updatedAt: string;
  type?: string | null;
  position?: GitLabMrNotePosition | null;
}

export interface GitLabMrDiscussion {
  id: string;
  individualNote: boolean;
  notes: GitLabMrNote[];
}

export interface GitLabMrCommit {
  id: string;
  shortId: string;
  title: string;
  message: string;
  authorName: string;
  authorEmail: string;
  createdAt: string;
  webUrl?: string;
}

export interface GitLabMrApprovals {
  approved: boolean;
  approvalsRequired: number;
  approvalsLeft: number;
  approvedBy: GitLabUserRef[];
  supported: boolean;
}

export interface GitLabContainerRepository {
  id: number;
  name: string;
  path: string;
  location: string;
  projectId: number;
  createdAt: string;
  tagsCount?: number;
}

export interface GitLabContainerTag {
  name: string;
  path: string;
  location: string;
  revision?: string;
  shortRevision?: string;
  digest?: string;
  totalSize?: number;
  createdAt?: string;
}

export interface GitLabPackage {
  id: number;
  name: string;
  version: string;
  packageType: string;
  status?: string;
  createdAt: string;
  projectId?: number;
  webUrl?: string;
  tags?: string[];
  pipelineRef?: string;
  pipelineSha?: string;
}

export interface GitLabPackageFile {
  id: number;
  packageId: number;
  fileName: string;
  size: number;
  fileSha256?: string | null;
  fileMd5?: string | null;
  createdAt: string;
}

export interface GitLabPipeline {
  id: number;
  iid: number;
  status:
    | 'created'
    | 'waiting_for_resource'
    | 'preparing'
    | 'pending'
    | 'running'
    | 'success'
    | 'failed'
    | 'canceled'
    | 'skipped'
    | 'manual'
    | 'scheduled';
  ref: string;
  sha: string;
  source?: string;
  webUrl: string;
  createdAt: string;
  updatedAt: string;
  duration?: number | null;
  user?: {
    name: string;
    username: string;
  };
}

export interface GitLabPipelineJob {
  id: number;
  name: string;
  stage: string;
  status: string;
  webUrl: string;
  duration: number | null;
  queuedDuration?: number | null;
  allowFailure?: boolean;
  ref?: string;
  createdAt?: string;
  startedAt?: string | null;
  finishedAt?: string | null;
  runnerDescription?: string | null;
  failureReason?: string | null;
  hasArtifacts?: boolean;
}

export interface GitLabCiVariable {
  key: string;
  value: string;
  variableType: 'env_var' | 'file';
  protected: boolean;
  masked: boolean;
  raw: boolean;
  environmentScope: string;
  description?: string | null;
}

export interface GitLabPipelineSchedule {
  id: number;
  description: string;
  ref: string;
  cron: string;
  cronTimezone: string;
  nextRunAt: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  owner?: {
    name: string;
    username: string;
  };
}

export interface SessionExpiredEvent {
  accountId: string;
  instanceId: string;
  username?: string;
  accountName?: string;
  instanceName?: string;
  host?: string;
  authType?: 'pat' | 'oauth';
  reason: string;
  detail?: string;
  detectedAt: string;
  silent?: boolean;
}

export interface ActionResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
  errorCode?: 'AUTH_EXPIRED';
  authExpired?: SessionExpiredEvent;
}

export interface GitLabDesktopAPI {
  platform: string;
  // Config & App State
  getConfig: () => Promise<AppConfig>;
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppConfig>;

  // Instances (GitLab Deployments / Domains)
  addInstance: (input: {
    name: string;
    baseUrl: string;
    color?: string;
    allowInsecureTls?: boolean;
  }) => Promise<ActionResult<{ instance: GitLabInstance; config: AppConfig }>>;
  updateInstance: (
    id: string,
    patch: Partial<
      Pick<GitLabInstance, 'name' | 'baseUrl' | 'color' | 'allowInsecureTls' | 'oauthClientId'>
    >
  ) => Promise<ActionResult<{ instance: GitLabInstance; config: AppConfig }>>;
  removeInstance: (id: string) => Promise<ActionResult<AppConfig>>;
  testInstanceConnection: (input: {
    baseUrl: string;
    allowInsecureTls?: boolean;
    token?: string;
  }) => Promise<ActionResult<{ version?: string; username?: string; name?: string }>>;

  // Accounts
  addAccount: (input: {
    instanceId: string;
    token: string;
    label?: string;
  }) => Promise<ActionResult<{ account: GitLabAccount; config: AppConfig }>>;
  startOAuthLogin: (input: {
    instanceId: string;
    clientId: string;
    label?: string;
  }) => Promise<ActionResult<{ account: GitLabAccount; config: AppConfig }>>;
  cancelOAuthLogin: () => Promise<void>;
  getOAuthRedirectUri: () => Promise<string>;
  detectGlabAccounts: () => Promise<ActionResult<GlabDetectedHost[]>>;
  importGlabAccounts: (hosts?: string[]) => Promise<
    ActionResult<{ imported: number; errors: string[]; config: AppConfig }>
  >;
  updateAccount: (
    accountId: string,
    patch: { label?: string; token?: string }
  ) => Promise<ActionResult<{ account: GitLabAccount; config: AppConfig }>>;
  removeAccount: (accountId: string) => Promise<ActionResult<AppConfig>>;
  switchActiveAccount: (input: {
    instanceId: string;
    accountId: string | null;
  }) => Promise<ActionResult<AppConfig>>;
  revalidateAccount: (
    accountId: string,
    options?: { silent?: boolean }
  ) => Promise<ActionResult<{ account: GitLabAccount; config: AppConfig }>>;
  onSessionExpired: (callback: (event: SessionExpiredEvent) => void) => () => void;
  refreshAvatars: () => Promise<
    ActionResult<{
      changed: boolean;
      debug?: Array<{
        username: string;
        rawAvatarUrl: string;
        resolvedUrl?: string;
        status?: number;
        contentType?: string;
        finalUrl?: string;
        via?: string;
        error?: string;
      }>;
      config: AppConfig;
    }>
  >;
  syncAvatarWeb: (
    accountId: string
  ) => Promise<ActionResult<{ account: GitLabAccount; config: AppConfig }>>;
  pickAvatarFile: (
    accountId: string
  ) => Promise<ActionResult<{ account: GitLabAccount; config: AppConfig }>>;

  // Repositories
  addLocalRepository: (dirPath?: string) => Promise<ActionResult<{ repo: LocalRepository; config: AppConfig }>>;
  createRepository: (input: {
    name: string;
    parentDir: string;
    description?: string;
    initReadme?: boolean;
    defaultBranch?: string;
    publishToGitLab?: boolean;
    instanceId?: string;
    accountId?: string;
    visibility?: 'private' | 'internal' | 'public';
  }) => Promise<ActionResult<{ repo: LocalRepository; config: AppConfig }>>;
  cloneRepository: (input: {
    url: string;
    targetDir: string;
    instanceId?: string;
    accountId?: string;
    projectPath?: string;
  }) => Promise<ActionResult<{ repo: LocalRepository; config: AppConfig }>>;
  removeRepository: (repoId: string) => Promise<ActionResult<AppConfig>>;
  selectRepository: (repoId: string) => Promise<ActionResult<AppConfig>>;
  bindRepositoryAccount: (input: {
    repoId: string;
    instanceId?: string | null;
    accountId?: string | null;
    syncGitIdentity?: boolean;
  }) => Promise<ActionResult<AppConfig>>;

  // Git Operations
  getRepoStatus: (repoId: string) => Promise<ActionResult<RepoStatus>>;
  getFileDiff: (repoId: string, filePath: string, staged?: boolean) => Promise<ActionResult<FileDiffResult>>;
  stageFiles: (repoId: string, paths: string[]) => Promise<ActionResult<void>>;
  unstageFiles: (repoId: string, paths: string[]) => Promise<ActionResult<void>>;
  stagePatch: (repoId: string, patch: string) => Promise<ActionResult<void>>;
  unstagePatch: (repoId: string, patch: string) => Promise<ActionResult<void>>;
  discardFiles: (repoId: string, paths: string[]) => Promise<ActionResult<void>>;
  discardPatch: (repoId: string, patch: string) => Promise<ActionResult<void>>;
  addToGitignore: (repoId: string, pattern: string) => Promise<ActionResult<void>>;
  commit: (input: {
    repoId: string;
    summary: string;
    description?: string;
    amend?: boolean;
    selectedPaths?: string[];
  }) => Promise<ActionResult<{ sha: string }>>;
  undoLastCommit: (repoId: string) => Promise<ActionResult<void>>;
  setRepoGitIdentity: (input: {
    repoId: string;
    name: string;
    email: string;
  }) => Promise<ActionResult<void>>;

  // Branches & History & Stashes
  getBranches: (repoId: string) => Promise<ActionResult<GitBranch[]>>;
  checkoutBranch: (repoId: string, branchName: string, isRemote?: boolean) => Promise<ActionResult<void>>;
  createBranch: (repoId: string, branchName: string, baseBranch?: string) => Promise<ActionResult<void>>;
  deleteBranch: (repoId: string, branchName: string, force?: boolean) => Promise<ActionResult<void>>;
  mergeBranch: (repoId: string, sourceBranch: string) => Promise<ActionResult<void>>;
  getCommitLog: (repoId: string, limit?: number) => Promise<ActionResult<GitCommit[]>>;
  getCommitDetail: (repoId: string, sha: string) => Promise<ActionResult<CommitDetail>>;
  getCommitFileDiff: (repoId: string, sha: string, filePath: string) => Promise<ActionResult<FileDiffResult>>;
  revertCommit: (repoId: string, sha: string) => Promise<ActionResult<void>>;
  cherryPickCommit: (repoId: string, sha: string) => Promise<ActionResult<void>>;
  getStashes: (repoId: string) => Promise<ActionResult<StashEntry[]>>;
  stashChanges: (repoId: string, message?: string) => Promise<ActionResult<void>>;
  applyStash: (repoId: string, index: number, pop?: boolean) => Promise<ActionResult<void>>;
  dropStash: (repoId: string, index: number) => Promise<ActionResult<void>>;

  // Remote Sync (Authenticated with bound GitLab account/domain)
  fetchOrigin: (repoId: string) => Promise<ActionResult<void>>;
  pullOrigin: (repoId: string) => Promise<ActionResult<void>>;
  pushOrigin: (repoId: string, forceWithLease?: boolean) => Promise<ActionResult<void>>;
  publishBranch: (repoId: string, branchName: string) => Promise<ActionResult<void>>;

  // GitLab API Operations
  listGitLabProjects: (input: {
    instanceId: string;
    accountId: string;
    search?: string;
    page?: number;
    perPage?: number;
    archived?: boolean;
  }) => Promise<ActionResult<GitLabProject[]>>;
  listMergeRequests: (repoId: string, state?: 'opened' | 'merged' | 'closed' | 'all') => Promise<ActionResult<GitLabMergeRequest[]>>;
  createMergeRequest: (input: {
    repoId: string;
    title: string;
    description?: string;
    sourceBranch: string;
    targetBranch: string;
    removeSourceBranch?: boolean;
    draft?: boolean;
  }) => Promise<ActionResult<GitLabMergeRequest>>;
  getLatestPipeline: (repoId: string, branch?: string) => Promise<ActionResult<{ pipeline: GitLabPipeline | null; jobs: GitLabPipelineJob[] }>>;

  // Group, Subgroup & Project Management
  listGitLabGroups: (input: {
    instanceId: string;
    accountId: string;
    search?: string;
    topLevelOnly?: boolean;
  }) => Promise<ActionResult<GitLabGroup[]>>;
  listGroupSubgroups: (input: {
    instanceId: string;
    accountId: string;
    groupId: number;
    search?: string;
  }) => Promise<ActionResult<GitLabGroup[]>>;
  listGroupProjects: (input: {
    instanceId: string;
    accountId: string;
    groupId: number;
    search?: string;
    includeSubgroups?: boolean;
    archived?: boolean;
    perPage?: number;
  }) => Promise<ActionResult<GitLabProject[]>>;
  createGitLabGroup: (input: {
    instanceId: string;
    accountId: string;
    name: string;
    path: string;
    parentId?: number;
    description?: string;
    visibility?: 'private' | 'internal' | 'public';
  }) => Promise<ActionResult<GitLabGroup>>;
  updateGitLabGroup: (input: {
    instanceId: string;
    accountId: string;
    groupId: number;
    name?: string;
    description?: string;
    visibility?: 'private' | 'internal' | 'public';
  }) => Promise<ActionResult<GitLabGroup>>;
  deleteGitLabGroup: (input: {
    instanceId: string;
    accountId: string;
    groupId: number;
  }) => Promise<ActionResult<void>>;
  createGitLabProjectRemote: (input: {
    instanceId: string;
    accountId: string;
    name: string;
    path?: string;
    namespaceId?: number;
    description?: string;
    visibility?: 'private' | 'internal' | 'public';
    initializeWithReadme?: boolean;
    defaultBranch?: string;
  }) => Promise<ActionResult<GitLabProject>>;
  updateGitLabProjectRemote: (input: {
    instanceId: string;
    accountId: string;
    projectId: number;
    name?: string;
    description?: string;
    visibility?: 'private' | 'internal' | 'public';
    defaultBranch?: string;
  }) => Promise<ActionResult<GitLabProject>>;
  archiveGitLabProject: (input: {
    instanceId: string;
    accountId: string;
    projectId: number;
    archive: boolean;
  }) => Promise<ActionResult<GitLabProject>>;
  transferGitLabProject: (input: {
    instanceId: string;
    accountId: string;
    projectId: number;
    namespace: string | number;
  }) => Promise<ActionResult<GitLabProject>>;
  deleteGitLabProjectRemote: (input: {
    instanceId: string;
    accountId: string;
    projectId: number;
  }) => Promise<ActionResult<void>>;
  listGroupMembers: (input: {
    instanceId: string;
    accountId: string;
    groupId: number;
  }) => Promise<ActionResult<GitLabMember[]>>;

  // Pipeline, Job & CI/CD Management
  listProjectBranches: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    search?: string;
  }) => Promise<ActionResult<GitLabBranch[]>>;
  listPipelines: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    ref?: string;
    status?: string;
    perPage?: number;
  }) => Promise<ActionResult<GitLabPipeline[]>>;
  getPipelineDetail: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    pipelineId: number;
  }) => Promise<ActionResult<{ pipeline: GitLabPipeline; jobs: GitLabPipelineJob[] }>>;
  triggerPipeline: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    ref: string;
    variables?: Array<{ key: string; value: string }>;
  }) => Promise<ActionResult<GitLabPipeline>>;
  retryPipeline: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    pipelineId: number;
  }) => Promise<ActionResult<GitLabPipeline>>;
  cancelPipeline: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    pipelineId: number;
  }) => Promise<ActionResult<GitLabPipeline>>;
  deletePipeline: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    pipelineId: number;
  }) => Promise<ActionResult<void>>;
  getJobTrace: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    jobId: number;
  }) => Promise<ActionResult<string>>;
  getJobTraceChunk: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    jobId: number;
    offset?: number;
  }) => Promise<ActionResult<GitLabJobTraceChunk>>;
  retryJob: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    jobId: number;
  }) => Promise<ActionResult<GitLabPipelineJob>>;
  cancelJob: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    jobId: number;
  }) => Promise<ActionResult<GitLabPipelineJob>>;
  playJob: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    jobId: number;
    variables?: Array<{ key: string; value: string }>;
  }) => Promise<ActionResult<GitLabPipelineJob>>;
  eraseJob: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    jobId: number;
  }) => Promise<ActionResult<GitLabPipelineJob>>;
  listCiVariables: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
  }) => Promise<ActionResult<GitLabCiVariable[]>>;
  saveCiVariable: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    variable: GitLabCiVariable;
    isUpdate?: boolean;
  }) => Promise<ActionResult<GitLabCiVariable>>;
  deleteCiVariable: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    key: string;
    environmentScope?: string;
  }) => Promise<ActionResult<void>>;
  listGroupCiVariables: (input: {
    instanceId: string;
    accountId: string;
    groupIdOrPath: string | number;
  }) => Promise<ActionResult<GitLabCiVariable[]>>;
  saveGroupCiVariable: (input: {
    instanceId: string;
    accountId: string;
    groupIdOrPath: string | number;
    variable: GitLabCiVariable;
    isUpdate?: boolean;
  }) => Promise<ActionResult<GitLabCiVariable>>;
  deleteGroupCiVariable: (input: {
    instanceId: string;
    accountId: string;
    groupIdOrPath: string | number;
    key: string;
    environmentScope?: string;
  }) => Promise<ActionResult<void>>;
  listPipelineSchedules: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
  }) => Promise<ActionResult<GitLabPipelineSchedule[]>>;
  createPipelineSchedule: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    description: string;
    ref: string;
    cron: string;
    cronTimezone?: string;
    active?: boolean;
  }) => Promise<ActionResult<GitLabPipelineSchedule>>;
  playPipelineSchedule: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    scheduleId: number;
  }) => Promise<ActionResult<void>>;
  deletePipelineSchedule: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    scheduleId: number;
  }) => Promise<ActionResult<void>>;

  // Merge Request Review & Management
  listProjectMergeRequests: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath?: string | number;
    scope?: 'all' | 'assigned_to_me' | 'created_by_me' | 'reviews_for_me';
    state?: 'opened' | 'merged' | 'closed' | 'all';
    search?: string;
    perPage?: number;
  }) => Promise<ActionResult<GitLabMergeRequest[]>>;
  getMergeRequestDetail: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    mrIid: number;
  }) => Promise<
    ActionResult<{
      mr: GitLabMergeRequest;
      approvals: GitLabMrApprovals;
    }>
  >;
  getMergeRequestDiffs: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    mrIid: number;
  }) => Promise<ActionResult<GitLabMrDiffFile[]>>;
  getMergeRequestDiscussions: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    mrIid: number;
  }) => Promise<ActionResult<GitLabMrDiscussion[]>>;
  getMergeRequestCommits: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    mrIid: number;
  }) => Promise<ActionResult<GitLabMrCommit[]>>;
  getMergeRequestPipelines: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    mrIid: number;
  }) => Promise<ActionResult<GitLabPipeline[]>>;
  approveMergeRequest: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    mrIid: number;
    approve: boolean;
  }) => Promise<ActionResult<GitLabMrApprovals>>;
  mergeMergeRequest: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    mrIid: number;
    squash?: boolean;
    shouldRemoveSourceBranch?: boolean;
    mergeWhenPipelineSucceeds?: boolean;
    mergeCommitMessage?: string;
    squashCommitMessage?: string;
  }) => Promise<ActionResult<GitLabMergeRequest>>;
  updateMergeRequest: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    mrIid: number;
    title?: string;
    description?: string;
    stateEvent?: 'close' | 'reopen';
    labels?: string;
  }) => Promise<ActionResult<GitLabMergeRequest>>;
  createMrDiscussion: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    mrIid: number;
    body: string;
    position?: {
      baseSha: string;
      startSha: string;
      headSha: string;
      oldPath: string;
      newPath: string;
      oldLine?: number;
      newLine?: number;
    };
  }) => Promise<ActionResult<GitLabMrDiscussion>>;
  replyMrDiscussion: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    mrIid: number;
    discussionId: string;
    body: string;
  }) => Promise<ActionResult<GitLabMrNote>>;
  resolveMrDiscussion: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    mrIid: number;
    discussionId: string;
    resolved: boolean;
  }) => Promise<ActionResult<GitLabMrDiscussion>>;

  // Container Registry & Package Registry
  listContainerRepositories: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath?: string | number;
    groupId?: number;
  }) => Promise<ActionResult<GitLabContainerRepository[]>>;
  listContainerTags: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    repositoryId: number;
  }) => Promise<ActionResult<GitLabContainerTag[]>>;
  getContainerTagDetail: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    repositoryId: number;
    tagName: string;
  }) => Promise<ActionResult<GitLabContainerTag>>;
  deleteContainerTag: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    repositoryId: number;
    tagName: string;
  }) => Promise<ActionResult<void>>;
  deleteContainerRepository: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    repositoryId: number;
  }) => Promise<ActionResult<void>>;
  listPackages: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath?: string | number;
    groupId?: number;
    packageType?: string;
    packageName?: string;
  }) => Promise<ActionResult<GitLabPackage[]>>;
  listPackageFiles: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    packageId: number;
  }) => Promise<ActionResult<GitLabPackageFile[]>>;
  deletePackage: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    packageId: number;
  }) => Promise<ActionResult<void>>;
  deletePackageFile: (input: {
    instanceId: string;
    accountId: string;
    projectIdOrPath: string | number;
    packageId: number;
    packageFileId: number;
  }) => Promise<ActionResult<void>>;

  // External Container Registries (Docker/OCI v2 & Harbor v2)
  addExternalRegistry: (input: {
    name: string;
    baseUrl: string;
    kind?: 'auto' | 'docker-v2' | 'harbor';
    username?: string;
    password?: string;
    allowInsecureTls?: boolean;
    color?: string;
  }) => Promise<ActionResult<{ registry: ExternalRegistry; config: AppConfig }>>;
  updateExternalRegistry: (
    id: string,
    patch: {
      name?: string;
      baseUrl?: string;
      kind?: 'auto' | 'docker-v2' | 'harbor';
      username?: string;
      password?: string;
      clearPassword?: boolean;
      allowInsecureTls?: boolean;
      color?: string;
    }
  ) => Promise<ActionResult<{ registry: ExternalRegistry; config: AppConfig }>>;
  removeExternalRegistry: (id: string) => Promise<ActionResult<AppConfig>>;
  testExternalRegistry: (input: {
    baseUrl: string;
    kind?: 'auto' | 'docker-v2' | 'harbor';
    username?: string;
    password?: string;
    allowInsecureTls?: boolean;
  }) => Promise<ActionResult<{ detectedKind: 'harbor' | 'docker-v2'; message: string }>>;
  listExternalRegistryRepos: (input: {
    registryId: string;
    search?: string;
  }) => Promise<ActionResult<ExternalRegistryRepo[]>>;
  listExternalRegistryTags: (input: {
    registryId: string;
    repoFullPath: string;
    detectedKind?: 'harbor' | 'docker-v2';
  }) => Promise<ActionResult<ExternalRegistryTag[]>>;
  getExternalRegistryTagDetail: (input: {
    registryId: string;
    repoFullPath: string;
    tagName: string;
  }) => Promise<ActionResult<ExternalRegistryTag>>;
  deleteExternalRegistryTag: (input: {
    registryId: string;
    repoFullPath: string;
    tagName: string;
    digest?: string;
    detectedKind?: 'harbor' | 'docker-v2';
  }) => Promise<ActionResult<void>>;

  // OS / Shell Utilities
  pickDirectory: (defaultPath?: string) => Promise<string | null>;
  openExternalUrl: (url: string) => Promise<void>;
  openInFinder: (targetPath: string) => Promise<void>;
  openInEditor: (targetPath: string) => Promise<ActionResult<void>>;
  openInTerminal: (targetPath: string) => Promise<ActionResult<void>>;
}

declare global {
  interface Window {
    gitlabDesktop: GitLabDesktopAPI;
  }
}
