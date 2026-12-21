import { contextBridge, ipcRenderer } from 'electron';

const api = {
  platform: process.platform,

  // Config & Settings
  getConfig: () => ipcRenderer.invoke('config:get'),
  updateSettings: (patch: unknown) => ipcRenderer.invoke('config:updateSettings', patch),

  // Instances (GitLab Domains)
  addInstance: (input: unknown) => ipcRenderer.invoke('instances:add', input),
  updateInstance: (id: string, patch: unknown) => ipcRenderer.invoke('instances:update', id, patch),
  removeInstance: (id: string) => ipcRenderer.invoke('instances:remove', id),
  testInstanceConnection: (input: unknown) => ipcRenderer.invoke('instances:test', input),

  // Accounts
  addAccount: (input: unknown) => ipcRenderer.invoke('accounts:add', input),
  startOAuthLogin: (input: unknown) => ipcRenderer.invoke('accounts:startOAuth', input),
  cancelOAuthLogin: () => ipcRenderer.invoke('accounts:cancelOAuth'),
  getOAuthRedirectUri: () => ipcRenderer.invoke('accounts:oauthRedirectUri'),
  detectGlabAccounts: () => ipcRenderer.invoke('accounts:detectGlab'),
  importGlabAccounts: (hosts?: string[]) => ipcRenderer.invoke('accounts:importGlab', hosts),
  updateAccount: (accountId: string, patch: unknown) =>
    ipcRenderer.invoke('accounts:update', accountId, patch),
  removeAccount: (accountId: string) => ipcRenderer.invoke('accounts:remove', accountId),
  switchActiveAccount: (input: unknown) => ipcRenderer.invoke('accounts:switch', input),
  revalidateAccount: (accountId: string, options?: { silent?: boolean }) =>
    ipcRenderer.invoke('accounts:revalidate', accountId, options),
  onSessionExpired: (callback: (event: unknown) => void) => {
    const listener = (_ipcEvent: Electron.IpcRendererEvent, payload: unknown) => {
      callback(payload);
    };
    ipcRenderer.on('auth:sessionExpired', listener);
    return () => {
      ipcRenderer.removeListener('auth:sessionExpired', listener);
    };
  },
  refreshAvatars: () => ipcRenderer.invoke('accounts:refreshAvatars'),
  syncAvatarWeb: (accountId: string) => ipcRenderer.invoke('accounts:syncAvatarWeb', accountId),
  pickAvatarFile: (accountId: string) => ipcRenderer.invoke('accounts:pickAvatarFile', accountId),

  // Repositories
  addLocalRepository: (dirPath?: string) => ipcRenderer.invoke('repos:addLocal', dirPath),
  createRepository: (input: unknown) => ipcRenderer.invoke('repos:create', input),
  cloneRepository: (input: unknown) => ipcRenderer.invoke('repos:clone', input),
  removeRepository: (repoId: string) => ipcRenderer.invoke('repos:remove', repoId),
  selectRepository: (repoId: string) => ipcRenderer.invoke('repos:select', repoId),
  bindRepositoryAccount: (input: unknown) => ipcRenderer.invoke('repos:bindAccount', input),

  // Git Operations
  getRepoStatus: (repoId: string) => ipcRenderer.invoke('git:status', repoId),
  getFileDiff: (repoId: string, filePath: string, staged?: boolean) =>
    ipcRenderer.invoke('git:diff', repoId, filePath, staged),
  stageFiles: (repoId: string, paths: string[]) => ipcRenderer.invoke('git:stage', repoId, paths),
  unstageFiles: (repoId: string, paths: string[]) =>
    ipcRenderer.invoke('git:unstage', repoId, paths),
  stagePatch: (repoId: string, patch: string) => ipcRenderer.invoke('git:stagePatch', repoId, patch),
  unstagePatch: (repoId: string, patch: string) =>
    ipcRenderer.invoke('git:unstagePatch', repoId, patch),
  discardFiles: (repoId: string, paths: string[]) =>
    ipcRenderer.invoke('git:discardFiles', repoId, paths),
  discardPatch: (repoId: string, patch: string) =>
    ipcRenderer.invoke('git:discardPatch', repoId, patch),
  addToGitignore: (repoId: string, pattern: string) =>
    ipcRenderer.invoke('git:addToGitignore', repoId, pattern),
  commit: (input: unknown) => ipcRenderer.invoke('git:commit', input),
  undoLastCommit: (repoId: string) => ipcRenderer.invoke('git:undoLastCommit', repoId),
  setRepoGitIdentity: (input: unknown) => ipcRenderer.invoke('git:setIdentity', input),

  // Branches, History & Stashes
  getBranches: (repoId: string) => ipcRenderer.invoke('git:branches', repoId),
  checkoutBranch: (repoId: string, branchName: string, isRemote?: boolean) =>
    ipcRenderer.invoke('git:checkoutBranch', repoId, branchName, isRemote),
  createBranch: (repoId: string, branchName: string, baseBranch?: string) =>
    ipcRenderer.invoke('git:createBranch', repoId, branchName, baseBranch),
  deleteBranch: (repoId: string, branchName: string, force?: boolean) =>
    ipcRenderer.invoke('git:deleteBranch', repoId, branchName, force),
  mergeBranch: (repoId: string, sourceBranch: string) =>
    ipcRenderer.invoke('git:mergeBranch', repoId, sourceBranch),
  getCommitLog: (repoId: string, limit?: number) => ipcRenderer.invoke('git:log', repoId, limit),
  getCommitDetail: (repoId: string, sha: string) =>
    ipcRenderer.invoke('git:commitDetail', repoId, sha),
  getCommitFileDiff: (repoId: string, sha: string, filePath: string) =>
    ipcRenderer.invoke('git:commitFileDiff', repoId, sha, filePath),
  revertCommit: (repoId: string, sha: string) => ipcRenderer.invoke('git:revertCommit', repoId, sha),
  cherryPickCommit: (repoId: string, sha: string) =>
    ipcRenderer.invoke('git:cherryPick', repoId, sha),
  getStashes: (repoId: string) => ipcRenderer.invoke('git:stashes', repoId),
  stashChanges: (repoId: string, message?: string) =>
    ipcRenderer.invoke('git:stashChanges', repoId, message),
  applyStash: (repoId: string, index: number, pop?: boolean) =>
    ipcRenderer.invoke('git:applyStash', repoId, index, pop),
  dropStash: (repoId: string, index: number) => ipcRenderer.invoke('git:dropStash', repoId, index),

  // Remote Sync
  fetchOrigin: (repoId: string) => ipcRenderer.invoke('git:fetch', repoId),
  pullOrigin: (repoId: string) => ipcRenderer.invoke('git:pull', repoId),
  pushOrigin: (repoId: string, forceWithLease?: boolean) =>
    ipcRenderer.invoke('git:push', repoId, forceWithLease),
  publishBranch: (repoId: string, branchName: string) =>
    ipcRenderer.invoke('git:publishBranch', repoId, branchName),

  // GitLab API
  listGitLabProjects: (input: unknown) => ipcRenderer.invoke('gitlab:projects', input),
  listMergeRequests: (repoId: string, state?: string) =>
    ipcRenderer.invoke('gitlab:mergeRequests', repoId, state),
  createMergeRequest: (input: unknown) => ipcRenderer.invoke('gitlab:createMR', input),
  getLatestPipeline: (repoId: string, branch?: string) =>
    ipcRenderer.invoke('gitlab:latestPipeline', repoId, branch),

  // Group, Subgroup & Project Management
  listGitLabGroups: (input: unknown) => ipcRenderer.invoke('gitlab:groups', input),
  listGroupSubgroups: (input: unknown) => ipcRenderer.invoke('gitlab:subgroups', input),
  listGroupProjects: (input: unknown) => ipcRenderer.invoke('gitlab:groupProjects', input),
  createGitLabGroup: (input: unknown) => ipcRenderer.invoke('gitlab:createGroup', input),
  updateGitLabGroup: (input: unknown) => ipcRenderer.invoke('gitlab:updateGroup', input),
  deleteGitLabGroup: (input: unknown) => ipcRenderer.invoke('gitlab:deleteGroup', input),
  createGitLabProjectRemote: (input: unknown) => ipcRenderer.invoke('gitlab:createProject', input),
  updateGitLabProjectRemote: (input: unknown) => ipcRenderer.invoke('gitlab:updateProject', input),
  archiveGitLabProject: (input: unknown) => ipcRenderer.invoke('gitlab:archiveProject', input),
  transferGitLabProject: (input: unknown) => ipcRenderer.invoke('gitlab:transferProject', input),
  deleteGitLabProjectRemote: (input: unknown) => ipcRenderer.invoke('gitlab:deleteProject', input),
  listGroupMembers: (input: unknown) => ipcRenderer.invoke('gitlab:groupMembers', input),

  // Pipeline, Job & CI/CD Management
  listProjectBranches: (input: unknown) => ipcRenderer.invoke('gitlab:branches', input),
  listPipelines: (input: unknown) => ipcRenderer.invoke('gitlab:listPipelines', input),
  getPipelineDetail: (input: unknown) => ipcRenderer.invoke('gitlab:pipelineDetail', input),
  triggerPipeline: (input: unknown) => ipcRenderer.invoke('gitlab:triggerPipeline', input),
  retryPipeline: (input: unknown) => ipcRenderer.invoke('gitlab:retryPipeline', input),
  cancelPipeline: (input: unknown) => ipcRenderer.invoke('gitlab:cancelPipeline', input),
  deletePipeline: (input: unknown) => ipcRenderer.invoke('gitlab:deletePipeline', input),
  getJobTrace: (input: unknown) => ipcRenderer.invoke('gitlab:jobTrace', input),
  getJobTraceChunk: (input: unknown) => ipcRenderer.invoke('gitlab:jobTraceChunk', input),
  retryJob: (input: unknown) => ipcRenderer.invoke('gitlab:retryJob', input),
  cancelJob: (input: unknown) => ipcRenderer.invoke('gitlab:cancelJob', input),
  playJob: (input: unknown) => ipcRenderer.invoke('gitlab:playJob', input),
  eraseJob: (input: unknown) => ipcRenderer.invoke('gitlab:eraseJob', input),
  listCiVariables: (input: unknown) => ipcRenderer.invoke('gitlab:ciVariables', input),
  saveCiVariable: (input: unknown) => ipcRenderer.invoke('gitlab:saveCiVariable', input),
  deleteCiVariable: (input: unknown) => ipcRenderer.invoke('gitlab:deleteCiVariable', input),
  listGroupCiVariables: (input: unknown) => ipcRenderer.invoke('gitlab:groupCiVariables', input),
  saveGroupCiVariable: (input: unknown) => ipcRenderer.invoke('gitlab:saveGroupCiVariable', input),
  deleteGroupCiVariable: (input: unknown) => ipcRenderer.invoke('gitlab:deleteGroupCiVariable', input),
  listPipelineSchedules: (input: unknown) => ipcRenderer.invoke('gitlab:schedules', input),
  createPipelineSchedule: (input: unknown) => ipcRenderer.invoke('gitlab:createSchedule', input),
  playPipelineSchedule: (input: unknown) => ipcRenderer.invoke('gitlab:playSchedule', input),
  deletePipelineSchedule: (input: unknown) => ipcRenderer.invoke('gitlab:deleteSchedule', input),

  // Merge Request Review & Management
  listProjectMergeRequests: (input: unknown) => ipcRenderer.invoke('gitlab:listProjectMRs', input),
  getMergeRequestDetail: (input: unknown) => ipcRenderer.invoke('gitlab:mrDetail', input),
  getMergeRequestDiffs: (input: unknown) => ipcRenderer.invoke('gitlab:mrDiffs', input),
  getMergeRequestDiscussions: (input: unknown) => ipcRenderer.invoke('gitlab:mrDiscussions', input),
  getMergeRequestCommits: (input: unknown) => ipcRenderer.invoke('gitlab:mrCommits', input),
  getMergeRequestPipelines: (input: unknown) => ipcRenderer.invoke('gitlab:mrPipelines', input),
  approveMergeRequest: (input: unknown) => ipcRenderer.invoke('gitlab:mrApprove', input),
  mergeMergeRequest: (input: unknown) => ipcRenderer.invoke('gitlab:mrMerge', input),
  updateMergeRequest: (input: unknown) => ipcRenderer.invoke('gitlab:mrUpdate', input),
  createMrDiscussion: (input: unknown) => ipcRenderer.invoke('gitlab:mrCreateDiscussion', input),
  replyMrDiscussion: (input: unknown) => ipcRenderer.invoke('gitlab:mrReplyDiscussion', input),
  resolveMrDiscussion: (input: unknown) => ipcRenderer.invoke('gitlab:mrResolveDiscussion', input),

  // Container Registry & Package Registry
  listContainerRepositories: (input: unknown) =>
    ipcRenderer.invoke('gitlab:containerRepos', input),
  listContainerTags: (input: unknown) => ipcRenderer.invoke('gitlab:containerTags', input),
  getContainerTagDetail: (input: unknown) => ipcRenderer.invoke('gitlab:containerTagDetail', input),
  deleteContainerTag: (input: unknown) => ipcRenderer.invoke('gitlab:deleteContainerTag', input),
  deleteContainerRepository: (input: unknown) =>
    ipcRenderer.invoke('gitlab:deleteContainerRepo', input),
  listPackages: (input: unknown) => ipcRenderer.invoke('gitlab:packages', input),
  listPackageFiles: (input: unknown) => ipcRenderer.invoke('gitlab:packageFiles', input),
  deletePackage: (input: unknown) => ipcRenderer.invoke('gitlab:deletePackage', input),
  deletePackageFile: (input: unknown) => ipcRenderer.invoke('gitlab:deletePackageFile', input),

  // External Container Registries
  addExternalRegistry: (input: unknown) => ipcRenderer.invoke('registries:add', input),
  updateExternalRegistry: (id: string, patch: unknown) =>
    ipcRenderer.invoke('registries:update', id, patch),
  removeExternalRegistry: (id: string) => ipcRenderer.invoke('registries:remove', id),
  testExternalRegistry: (input: unknown) => ipcRenderer.invoke('registries:test', input),
  listExternalRegistryRepos: (input: unknown) => ipcRenderer.invoke('registries:listRepos', input),
  listExternalRegistryTags: (input: unknown) => ipcRenderer.invoke('registries:listTags', input),
  getExternalRegistryTagDetail: (input: unknown) =>
    ipcRenderer.invoke('registries:tagDetail', input),
  deleteExternalRegistryTag: (input: unknown) => ipcRenderer.invoke('registries:deleteTag', input),

  // OS Utilities
  pickDirectory: (defaultPath?: string) => ipcRenderer.invoke('os:pickDirectory', defaultPath),
  openExternalUrl: (url: string) => ipcRenderer.invoke('os:openExternal', url),
  openInFinder: (targetPath: string) => ipcRenderer.invoke('os:openInFinder', targetPath),
  openInEditor: (targetPath: string) => ipcRenderer.invoke('os:openInEditor', targetPath),
  openInTerminal: (targetPath: string) => ipcRenderer.invoke('os:openInTerminal', targetPath),
};

contextBridge.exposeInMainWorld('gitlabDesktop', api);
