import { afterEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  checkoutBranch,
  commitChanges,
  createBranch,
  discardFiles,
  getBranches,
  getCommitLog,
  getFileDiff,
  getRepoStatus,
  initRepository,
  stashChanges,
  getStashes,
  applyStash,
  undoLastCommit,
} from '../electron/services/gitService';
import { normalizeGitLabUrl, parseGitRemoteUrl } from '../electron/store/configStore';
import { resolveAvatarUrl } from '../electron/services/gitlabApi';

const tmpDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tmpDirs.length > 0) {
    const dir = tmpDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('GitLab URL and remote parsing', () => {
  it('normalizes GitLab domain URLs cleanly', () => {
    expect(normalizeGitLabUrl('gitlab.com')).toEqual({
      baseUrl: 'https://gitlab.com',
      host: 'gitlab.com',
    });
    expect(normalizeGitLabUrl('https://git.corp.internal:8443/gitlab///')).toEqual({
      baseUrl: 'https://git.corp.internal:8443/gitlab',
      host: 'git.corp.internal:8443',
    });
  });

  it('parses both HTTPS and SSH GitLab remotes including nested subgroups', () => {
    expect(parseGitRemoteUrl('https://gitlab.com/org/team/service.git')).toEqual({
      host: 'gitlab.com',
      projectPath: 'org/team/service',
    });
    expect(parseGitRemoteUrl('git@git.company.io:platform/infra/app.git')).toEqual({
      host: 'git.company.io',
      projectPath: 'platform/infra/app',
    });
  });

  it('resolves relative and absolute GitLab avatar URLs', () => {
    expect(
      resolveAvatarUrl('/uploads/-/system/user/avatar/42/avatar.png', 'https://git.corp.internal')
    ).toBe('https://git.corp.internal/uploads/-/system/user/avatar/42/avatar.png');
    expect(
      resolveAvatarUrl('https://secure.gravatar.com/avatar/abc?s=80', 'https://gitlab.com')
    ).toBe('https://secure.gravatar.com/avatar/abc?s=80');
    expect(resolveAvatarUrl('data:image/png;base64,AAAA', 'https://gitlab.com')).toBe(
      'data:image/png;base64,AAAA'
    );
  });
});

describe('gitService end-to-end against a real local repo', () => {
  it('supports init, diff, commit, undo, branch switching, stash, and discard', async () => {
    const repoDir = makeTempDir('gitlab-desktop-test-');
    await initRepository({
      dirPath: repoDir,
      defaultBranch: 'main',
      initReadme: true,
      name: 'demo-repo',
      gitUserName: 'Test Dev',
      gitUserEmail: 'dev@example.com',
    });

    const initialStatus = await getRepoStatus(repoDir);
    expect(initialStatus.branch).toBe('main');
    expect(initialStatus.files).toHaveLength(0);
    expect(initialStatus.gitUserName).toBe('Test Dev');

    // Modify README and add a new untracked file
    fs.writeFileSync(path.join(repoDir, 'README.md'), '# demo-repo\n\nUpdated line\n', 'utf8');
    fs.writeFileSync(path.join(repoDir, 'notes.txt'), 'hello world\n', 'utf8');

    const dirtyStatus = await getRepoStatus(repoDir);
    expect(dirtyStatus.files.map((f) => f.path).sort()).toEqual(['README.md', 'notes.txt']);

    // Inspect diffs for both tracked and untracked files
    const readmeDiff = await getFileDiff(repoDir, 'README.md');
    expect(readmeDiff.rawDiff).toContain('+Updated line');
    const newFileDiff = await getFileDiff(repoDir, 'notes.txt');
    expect(newFileDiff.isNew).toBe(true);
    expect(newFileDiff.rawDiff).toContain('+hello world');

    // Commit only README.md (leaving notes.txt uncommitted, just like GitHub Desktop checkboxes)
    const committed = await commitChanges({
      repoPath: repoDir,
      summary: 'Update README',
      selectedPaths: ['README.md'],
    });
    expect(committed.sha).toHaveLength(40);

    const afterCommit = await getRepoStatus(repoDir);
    expect(afterCommit.files.map((f) => f.path)).toEqual(['notes.txt']);

    // Stash notes.txt and pop it back
    await stashChanges(repoDir, 'temp notes');
    expect((await getRepoStatus(repoDir)).files).toHaveLength(0);
    expect(await getStashes(repoDir)).toHaveLength(1);
    await applyStash(repoDir, 0, true);
    expect((await getRepoStatus(repoDir)).files.map((f) => f.path)).toEqual(['notes.txt']);

    // Discard untracked notes.txt
    await discardFiles(repoDir, ['notes.txt']);
    expect((await getRepoStatus(repoDir)).files).toHaveLength(0);

    // Create & switch branches
    await createBranch(repoDir, 'feature/multi-account', 'main');
    const branches = await getBranches(repoDir);
    expect(branches.find((b) => b.current)?.name).toBe('feature/multi-account');
    await checkoutBranch(repoDir, 'main');

    // Undo last commit
    const logBefore = await getCommitLog(repoDir);
    expect(logBefore).toHaveLength(2);
    await undoLastCommit(repoDir);
    const logAfter = await getCommitLog(repoDir);
    expect(logAfter).toHaveLength(1);
  });
});
