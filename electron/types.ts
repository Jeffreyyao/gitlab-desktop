export interface GitLabInstance {
  id: string;
  name: string;
  /** Normalized base URL without trailing slash, e.g. https://gitlab.com or https://git.corp.internal */
  baseUrl: string;
  /** Hostname extracted from baseUrl, e.g. gitlab.com */
  host: string;
  /** Optional accent color for visual distinction between deployments */
  color: string;
  /** Allow self-signed TLS certificates for internal enterprise GitLab instances */
  allowInsecureTls: boolean;
  /** Optional detected GitLab server version */
  version?: string;
  /** Optional saved OAuth 2.0 Application (Client) ID for 1-click browser sign-in */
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
  /** How this account was authenticated */
  authType?: 'pat' | 'oauth';
  /** Label e.g. "Work", "Personal", "Bot" */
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
  /** Bound GitLab instance ID (auto-matched from origin remote or user-selected) */
  instanceId?: string;
  /** Bound GitLab account ID (allows multiple accounts on the same domain) */
  accountId?: string;
  /** Cached remote origin URL */
  remoteUrl?: string;
  /** GitLab project path with namespace, e.g. group/subgroup/project */
  projectPath?: string;
  lastOpenedAt: string;
  /** ISO timestamp of the last fetch/pull performed on this repo */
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
  // Groups & Projects settings
  preferredCloneProtocol: 'https' | 'ssh';
  defaultVisibility: 'private' | 'internal' | 'public';
  includeSubgroupProjects: boolean;
  showArchivedProjects: boolean;
  projectsPerPage: number;
  // CI/CD & Pipelines settings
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
  /** Normalized base URL without trailing slash, e.g. https://registry.sciliot.com */
  baseUrl: string;
  /** Hostname[:port], e.g. registry.sciliot.com */
  host: string;
  /** auto-detect (Harbor v2 or Docker/OCI v2), docker-v2, or harbor */
  kind: 'auto' | 'docker-v2' | 'harbor';
  /** Optional username for Basic / Bearer token auth */
  username?: string;
  /** Whether a password/token is saved encrypted in OS Keychain */
  hasSecret: boolean;
  /** Allow self-signed TLS certificates */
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
