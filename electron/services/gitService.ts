import { execFile, spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import type {
  CommitDetail,
  CommitFileChange,
  FileDiffResult,
  FileStatusCode,
  GitBranch,
  GitCommit,
  RepoStatus,
  StashEntry,
  WorkingTreeFile,
} from '../types';

export interface GitAuthContext {
  username?: string;
  token?: string;
  allowInsecureTls?: boolean;
}

interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

const MAX_BUFFER = 20 * 1024 * 1024; // 20MB for large diffs
const MAX_DIFF_BYTES = 1.5 * 1024 * 1024;

function runGit(
  cwd: string,
  args: string[],
  options?: {
    auth?: GitAuthContext;
    stdin?: string;
    allowNonZero?: boolean;
  }
): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      LC_ALL: 'C',
    };

    const finalArgs: string[] = [];
    let askPassFile: string | null = null;

    if (options?.auth?.allowInsecureTls) {
      finalArgs.push('-c', 'http.sslVerify=false');
    }

    if (options?.auth?.token) {
      // Disable global credential helpers for this invocation so multi-account switching
      // on the same domain (e.g. two gitlab.com accounts) never collides with OS keychain.
      finalArgs.push('-c', 'credential.helper=');
      const tmpId = crypto.randomUUID().slice(0, 12);
      if (process.platform === 'win32') {
        askPassFile = path.join(os.tmpdir(), `gitlab-desktop-askpass-${tmpId}.cmd`);
        const script = [
          '@echo off',
          'echo %* | findstr /I "Username" >nul',
          'if %errorlevel%==0 (',
          '  echo %GITLAB_DESKTOP_GIT_USER%',
          ') else (',
          '  echo %GITLAB_DESKTOP_GIT_TOKEN%',
          ')',
        ].join('\r\n');
        fs.writeFileSync(askPassFile, script, 'utf8');
      } else {
        askPassFile = path.join(os.tmpdir(), `gitlab-desktop-askpass-${tmpId}.sh`);
        const script = [
          '#!/bin/sh',
          'case "$1" in',
          '  *Username*|*username*) printf "%s\\n" "$GITLAB_DESKTOP_GIT_USER" ;;',
          '  *) printf "%s\\n" "$GITLAB_DESKTOP_GIT_TOKEN" ;;',
          'esac',
        ].join('\n');
        fs.writeFileSync(askPassFile, script, { mode: 0o700 });
      }
      env.GIT_ASKPASS = askPassFile;
      env.GITLAB_DESKTOP_GIT_USER = options.auth.username || 'oauth2';
      env.GITLAB_DESKTOP_GIT_TOKEN = options.auth.token;
    }

    finalArgs.push(...args);

    const cleanup = () => {
      if (askPassFile) {
        try {
          fs.unlinkSync(askPassFile);
        } catch {
          // Ignore cleanup errors
        }
      }
    };

    if (options?.stdin !== undefined) {
      const child = spawn('git', finalArgs, { cwd, env });
      const outChunks: Buffer[] = [];
      const errChunks: Buffer[] = [];

      child.stdout.on('data', (d: Buffer) => outChunks.push(d));
      child.stderr.on('data', (d: Buffer) => errChunks.push(d));

      child.on('error', (err) => {
        cleanup();
        reject(err);
      });

      child.on('close', (code) => {
        cleanup();
        const stdout = Buffer.concat(outChunks).toString('utf8');
        const stderr = Buffer.concat(errChunks).toString('utf8');
        const exitCode = code ?? 0;
        if (exitCode !== 0 && !options.allowNonZero) {
          reject(new Error(stderr.trim() || stdout.trim() || `git ${args[0]} failed (${exitCode})`));
        } else {
          resolve({ stdout, stderr, exitCode });
        }
      });

      child.stdin.write(options.stdin);
      child.stdin.end();
      return;
    }

    execFile(
      'git',
      finalArgs,
      { cwd, env, maxBuffer: MAX_BUFFER },
      (err, stdout, stderr) => {
        cleanup();
        const exitCode = err && typeof (err as NodeJS.ErrnoException & { code?: number }).code === 'number'
          ? Number((err as unknown as { code: number }).code)
          : err
            ? 1
            : 0;

        if (err && !options?.allowNonZero) {
          const msg = (stderr || stdout || err.message || 'Git command failed').trim();
          reject(new Error(msg));
          return;
        }
        resolve({ stdout, stderr, exitCode });
      }
    );
  });
}

function unquoteGitPath(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    const inner = trimmed.slice(1, -1);
    return inner
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\')
      .replace(/\\t/g, '\t')
      .replace(/\\n/g, '\n');
  }
  return trimmed;
}

function classifyStatus(indexStatus: string, workTreeStatus: string): FileStatusCode {
  if (indexStatus === '?' && workTreeStatus === '?') return 'untracked';
  if (
    indexStatus === 'U' ||
    workTreeStatus === 'U' ||
    (indexStatus === 'A' && workTreeStatus === 'A') ||
    (indexStatus === 'D' && workTreeStatus === 'D')
  ) {
    return 'conflicted';
  }
  if (indexStatus === 'R' || workTreeStatus === 'R') return 'renamed';
  if (indexStatus === 'C' || workTreeStatus === 'C') return 'copied';
  if (indexStatus === 'A') return 'added';
  if (indexStatus === 'D' || workTreeStatus === 'D') return 'deleted';
  return 'modified';
}

export async function isGitRepository(dirPath: string): Promise<boolean> {
  if (!fs.existsSync(dirPath)) return false;
  const res = await runGit(dirPath, ['rev-parse', '--is-inside-work-tree'], {
    allowNonZero: true,
  });
  return res.exitCode === 0 && res.stdout.trim() === 'true';
}

export async function getRepoRoot(dirPath: string): Promise<string> {
  const res = await runGit(dirPath, ['rev-parse', '--show-toplevel']);
  return res.stdout.trim();
}

export async function getRemoteOriginUrl(repoPath: string): Promise<string | null> {
  const res = await runGit(repoPath, ['remote', 'get-url', 'origin'], { allowNonZero: true });
  if (res.exitCode !== 0) return null;
  const url = res.stdout.trim();
  return url || null;
}

export async function initRepository(input: {
  dirPath: string;
  defaultBranch?: string;
  initReadme?: boolean;
  name?: string;
  description?: string;
  gitUserName?: string;
  gitUserEmail?: string;
}): Promise<void> {
  if (!fs.existsSync(input.dirPath)) {
    fs.mkdirSync(input.dirPath, { recursive: true });
  }
  const branch = input.defaultBranch || 'main';
  await runGit(input.dirPath, ['init', '-b', branch]);

  if (input.gitUserName) {
    await runGit(input.dirPath, ['config', 'user.name', input.gitUserName]);
  }
  if (input.gitUserEmail) {
    await runGit(input.dirPath, ['config', 'user.email', input.gitUserEmail]);
  }

  if (input.initReadme) {
    const readmePath = path.join(input.dirPath, 'README.md');
    const title = input.name || path.basename(input.dirPath);
    const body = `# ${title}\n\n${input.description ? `${input.description}\n` : ''}`;
    fs.writeFileSync(readmePath, body, 'utf8');
    await runGit(input.dirPath, ['add', 'README.md']);
    await runGit(input.dirPath, ['commit', '-m', 'Initial commit'], { allowNonZero: true });
  }
}

export async function setRemoteOrigin(repoPath: string, url: string): Promise<void> {
  const existing = await getRemoteOriginUrl(repoPath);
  if (existing) {
    await runGit(repoPath, ['remote', 'set-url', 'origin', url]);
  } else {
    await runGit(repoPath, ['remote', 'add', 'origin', url]);
  }
}

export async function setRepoGitIdentity(
  repoPath: string,
  name: string,
  email: string
): Promise<void> {
  if (name.trim()) {
    await runGit(repoPath, ['config', '--local', 'user.name', name.trim()]);
  }
  if (email.trim()) {
    await runGit(repoPath, ['config', '--local', 'user.email', email.trim()]);
  }
}

export async function getRepoStatus(repoPath: string): Promise<RepoStatus> {
  const [statusRes, remoteUrl, userNameRes, userEmailRes, stashRes, headRes] = await Promise.all([
    runGit(repoPath, ['status', '--porcelain=v1', '-uall', '-b']),
    getRemoteOriginUrl(repoPath),
    runGit(repoPath, ['config', 'user.name'], { allowNonZero: true }),
    runGit(repoPath, ['config', 'user.email'], { allowNonZero: true }),
    runGit(repoPath, ['stash', 'list'], { allowNonZero: true }),
    runGit(repoPath, ['log', '-1', '--format=%H%x1f%s'], { allowNonZero: true }),
  ]);

  const lines = statusRes.stdout.split(/\r?\n/).filter((l) => l.length > 0);
  let branch = 'HEAD';
  let detached = false;
  let upstream: string | null = null;
  let ahead = 0;
  let behind = 0;
  const files: WorkingTreeFile[] = [];

  for (const line of lines) {
    if (line.startsWith('## ')) {
      const header = line.slice(3).trim();
      if (header.startsWith('No commits yet on ')) {
        branch = header.replace('No commits yet on ', '').trim();
      } else if (header.startsWith('HEAD (no branch)')) {
        branch = 'HEAD (detached)';
        detached = true;
      } else {
        const bracketMatch = header.match(/\s+\[(.+)\]$/);
        const branchPart = bracketMatch ? header.slice(0, bracketMatch.index) : header;
        const [localPart, upstreamPart] = branchPart.split('...');
        branch = localPart.trim();
        upstream = upstreamPart ? upstreamPart.trim() : null;
        if (bracketMatch) {
          const stats = bracketMatch[1];
          const aheadMatch = stats.match(/ahead (\d+)/);
          const behindMatch = stats.match(/behind (\d+)/);
          if (aheadMatch) ahead = parseInt(aheadMatch[1], 10);
          if (behindMatch) behind = parseInt(behindMatch[1], 10);
        }
      }
      continue;
    }

    if (line.length < 4) continue;
    const indexStatus = line[0];
    const workTreeStatus = line[1];
    const pathPart = line.slice(3);

    let filePath = pathPart;
    let oldPath: string | undefined;
    if ((indexStatus === 'R' || indexStatus === 'C') && pathPart.includes(' -> ')) {
      const [from, to] = pathPart.split(' -> ');
      oldPath = unquoteGitPath(from);
      filePath = unquoteGitPath(to);
    } else {
      filePath = unquoteGitPath(pathPart);
    }

    const status = classifyStatus(indexStatus, workTreeStatus);
    const staged = indexStatus !== ' ' && indexStatus !== '?';
    const unstaged = workTreeStatus !== ' ' || status === 'untracked';

    files.push({
      path: filePath,
      oldPath,
      indexStatus,
      workTreeStatus,
      status,
      staged,
      unstaged,
    });
  }

  const gitDirRes = await runGit(repoPath, ['rev-parse', '--git-dir'], { allowNonZero: true });
  const gitDir = gitDirRes.exitCode === 0 ? path.resolve(repoPath, gitDirRes.stdout.trim()) : path.join(repoPath, '.git');
  const isMerging = fs.existsSync(path.join(gitDir, 'MERGE_HEAD'));
  const isRebasing =
    fs.existsSync(path.join(gitDir, 'rebase-merge')) ||
    fs.existsSync(path.join(gitDir, 'rebase-apply'));

  let lastFetchedAt: string | null = null;
  try {
    const fetchHeadPath = path.join(gitDir, 'FETCH_HEAD');
    if (fs.existsSync(fetchHeadPath)) {
      const st = fs.statSync(fetchHeadPath);
      lastFetchedAt = st.mtime.toISOString();
    }
  } catch {
    // ignore stat errors
  }

  const stashCount = stashRes.stdout
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0).length;

  let lastCommitSha: string | null = null;
  let lastCommitSummary: string | null = null;
  if (headRes.exitCode === 0 && headRes.stdout.trim()) {
    const [sha, summary] = headRes.stdout.trim().split('\x1f');
    lastCommitSha = sha || null;
    lastCommitSummary = summary || null;
  }

  return {
    branch,
    detached,
    upstream,
    ahead,
    behind,
    files,
    hasRemote: Boolean(remoteUrl),
    remoteUrl,
    gitUserName: userNameRes.stdout.trim() || null,
    gitUserEmail: userEmailRes.stdout.trim() || null,
    isMerging,
    isRebasing,
    stashCount,
    lastCommitSha,
    lastCommitSummary,
    lastFetchedAt,
  };
}

function buildSyntheticNewFileDiff(filePath: string, content: string): string {
  const lines = content.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  const count = lines.length;
  const header = [
    `diff --git a/${filePath} b/${filePath}`,
    'new file mode 100644',
    '--- /dev/null',
    `+++ b/${filePath}`,
    `@@ -0,0 +1,${count} @@`,
  ];
  const body = lines.map((line) => `+${line}`);
  return [...header, ...body].join('\n');
}

function isBufferBinary(buf: Buffer): boolean {
  const checkLen = Math.min(buf.length, 8000);
  for (let i = 0; i < checkLen; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

export async function getFileDiff(
  repoPath: string,
  filePath: string,
  staged = false
): Promise<FileDiffResult> {
  const absPath = path.join(repoPath, filePath);

  // Check if file is untracked
  const untrackedCheck = await runGit(
    repoPath,
    ['ls-files', '--others', '--exclude-standard', '--', filePath],
    { allowNonZero: true }
  );

  if (untrackedCheck.stdout.trim().length > 0) {
    if (!fs.existsSync(absPath)) {
      return {
        path: filePath,
        rawDiff: '',
        isBinary: false,
        isTooLarge: false,
        isNew: true,
        isDeleted: false,
      };
    }
    const stat = fs.statSync(absPath);
    if (stat.size > MAX_DIFF_BYTES) {
      return {
        path: filePath,
        rawDiff: '',
        isBinary: false,
        isTooLarge: true,
        isNew: true,
        isDeleted: false,
      };
    }
    const buf = fs.readFileSync(absPath);
    if (isBufferBinary(buf)) {
      return {
        path: filePath,
        rawDiff: '',
        isBinary: true,
        isTooLarge: false,
        isNew: true,
        isDeleted: false,
      };
    }
    const text = buf.toString('utf8');
    return {
      path: filePath,
      rawDiff: buildSyntheticNewFileDiff(filePath, text),
      isBinary: false,
      isTooLarge: false,
      isNew: true,
      isDeleted: false,
      newContent: text,
    };
  }

  // First try diff against HEAD (or cached if staged requested)
  const diffArgs = staged
    ? ['diff', '--cached', '--no-ext-diff', '-U3', '--', filePath]
    : ['diff', '--no-ext-diff', '-U3', '--', filePath];

  let res = await runGit(repoPath, diffArgs, { allowNonZero: true });
  // If unstaged diff is empty, check staged diff (for files staged via git add)
  if (!res.stdout.trim() && !staged) {
    res = await runGit(repoPath, ['diff', '--cached', '--no-ext-diff', '-U3', '--', filePath], {
      allowNonZero: true,
    });
  }

  const rawDiff = res.stdout;
  if (Buffer.byteLength(rawDiff, 'utf8') > MAX_DIFF_BYTES) {
    return {
      path: filePath,
      rawDiff: '',
      isBinary: false,
      isTooLarge: true,
      isNew: false,
      isDeleted: false,
    };
  }

  const isBinary =
    rawDiff.includes('Binary files ') || rawDiff.includes('GIT binary patch');
  const isNew = rawDiff.includes('\nnew file mode ');
  const isDeleted = rawDiff.includes('\ndeleted file mode ');

  return {
    path: filePath,
    rawDiff,
    isBinary,
    isTooLarge: false,
    isNew,
    isDeleted,
  };
}

export async function stageFiles(repoPath: string, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  await runGit(repoPath, ['add', '-A', '--', ...paths]);
}

export async function unstageFiles(repoPath: string, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const hasHead = await runGit(repoPath, ['rev-parse', '--verify', 'HEAD'], { allowNonZero: true });
  if (hasHead.exitCode === 0) {
    await runGit(repoPath, ['reset', 'HEAD', '--', ...paths]);
  } else {
    await runGit(repoPath, ['rm', '--cached', '--', ...paths]);
  }
}

export async function stagePatch(repoPath: string, patch: string): Promise<void> {
  await runGit(repoPath, ['apply', '--cached', '--unidiff-zero', '-'], { stdin: patch });
}

export async function unstagePatch(repoPath: string, patch: string): Promise<void> {
  await runGit(repoPath, ['apply', '--cached', '--reverse', '--unidiff-zero', '-'], {
    stdin: patch,
  });
}

export async function discardPatch(repoPath: string, patch: string): Promise<void> {
  await runGit(repoPath, ['apply', '--reverse', '--unidiff-zero', '-'], { stdin: patch });
}

export async function discardFiles(repoPath: string, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const untrackedRes = await runGit(
    repoPath,
    ['ls-files', '--others', '--exclude-standard', '--', ...paths],
    { allowNonZero: true }
  );
  const untrackedSet = new Set(
    untrackedRes.stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
  );

  const trackedPaths = paths.filter((p) => !untrackedSet.has(p));
  for (const u of untrackedSet) {
    const abs = path.join(repoPath, u);
    if (fs.existsSync(abs)) {
      fs.rmSync(abs, { recursive: true, force: true });
    }
  }

  if (trackedPaths.length > 0) {
    const hasHead = await runGit(repoPath, ['rev-parse', '--verify', 'HEAD'], { allowNonZero: true });
    if (hasHead.exitCode === 0) {
      await runGit(repoPath, ['checkout', 'HEAD', '--', ...trackedPaths]);
    } else {
      await runGit(repoPath, ['rm', '-rf', '--', ...trackedPaths]);
    }
  }
}

export async function addToGitignore(repoPath: string, pattern: string): Promise<void> {
  const ignorePath = path.join(repoPath, '.gitignore');
  const existing = fs.existsSync(ignorePath) ? fs.readFileSync(ignorePath, 'utf8') : '';
  const lines = existing.split(/\r?\n/).map((l) => l.trim());
  if (!lines.includes(pattern)) {
    const prefix = existing.length > 0 && !existing.endsWith('\n') ? '\n' : '';
    fs.appendFileSync(ignorePath, `${prefix}${pattern}\n`, 'utf8');
  }
}

export async function commitChanges(input: {
  repoPath: string;
  summary: string;
  description?: string;
  amend?: boolean;
  selectedPaths?: string[];
}): Promise<{ sha: string }> {
  const summary = input.summary.trim();
  if (!summary) throw new Error('Commit summary is required');

  // If selectedPaths is provided (GitHub Desktop checkbox workflow), reset index & stage selected paths
  if (input.selectedPaths) {
    const hasHead = await runGit(input.repoPath, ['rev-parse', '--verify', 'HEAD'], {
      allowNonZero: true,
    });
    if (hasHead.exitCode === 0) {
      await runGit(input.repoPath, ['reset', 'HEAD'], { allowNonZero: true });
    } else {
      await runGit(input.repoPath, ['rm', '-r', '--cached', '.'], { allowNonZero: true });
    }
    if (input.selectedPaths.length > 0) {
      await stageFiles(input.repoPath, input.selectedPaths);
    }
  }

  const args = ['commit', '-m', summary];
  if (input.description && input.description.trim()) {
    args.push('-m', input.description.trim());
  }
  if (input.amend) {
    args.push('--amend');
  }

  await runGit(input.repoPath, args);
  const shaRes = await runGit(input.repoPath, ['rev-parse', 'HEAD']);
  return { sha: shaRes.stdout.trim() };
}

export async function undoLastCommit(repoPath: string): Promise<void> {
  const parentCheck = await runGit(repoPath, ['rev-parse', '--verify', 'HEAD~1'], {
    allowNonZero: true,
  });
  if (parentCheck.exitCode === 0) {
    await runGit(repoPath, ['reset', '--soft', 'HEAD~1']);
  } else {
    // Initial commit: move HEAD back to unborn branch while keeping files staged
    await runGit(repoPath, ['update-ref', '-d', 'HEAD']);
  }
}

export async function getBranches(repoPath: string): Promise<GitBranch[]> {
  const format = [
    '%(refname:short)',
    '%(HEAD)',
    '%(refname)',
    '%(upstream:short)',
    '%(objectname:short)',
    '%(contents:subject)',
    '%(committerdate:iso-strict)',
  ].join('%1f');

  const res = await runGit(
    repoPath,
    ['for-each-ref', '--sort=-committerdate', `--format=${format}`, 'refs/heads', 'refs/remotes'],
    { allowNonZero: true }
  );

  if (res.exitCode !== 0 || !res.stdout.trim()) return [];

  const branches: GitBranch[] = [];
  for (const line of res.stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [name = '', headMarker = '', fullRef = '', upstream = '', sha = '', subject = '', date = ''] =
      line.split('\x1f');
    if (!name || name.endsWith('/HEAD') || fullRef.endsWith('/HEAD')) continue;
    const isRemote = fullRef.startsWith('refs/remotes/');
    branches.push({
      name,
      current: headMarker.trim() === '*',
      isRemote,
      upstream: upstream || undefined,
      lastCommitSha: sha || '',
      lastCommitSubject: subject || '',
      lastCommitDate: date || '',
    });
  }
  return branches;
}

export async function checkoutBranch(
  repoPath: string,
  branchName: string,
  isRemote = false
): Promise<void> {
  if (isRemote) {
    // Strip remote prefix e.g. origin/feature -> feature
    const slashIdx = branchName.indexOf('/');
    const localName = slashIdx > 0 ? branchName.slice(slashIdx + 1) : branchName;
    // Check if local branch already exists
    const exists = await runGit(repoPath, ['show-ref', '--verify', `refs/heads/${localName}`], {
      allowNonZero: true,
    });
    if (exists.exitCode === 0) {
      await runGit(repoPath, ['checkout', localName]);
    } else {
      await runGit(repoPath, ['checkout', '-b', localName, '--track', branchName]);
    }
    return;
  }
  await runGit(repoPath, ['checkout', branchName]);
}

export async function createBranch(
  repoPath: string,
  branchName: string,
  baseBranch?: string
): Promise<void> {
  const trimmed = branchName.trim();
  if (!trimmed) throw new Error('Branch name is required');
  const args = ['checkout', '-b', trimmed];
  if (baseBranch) args.push(baseBranch);
  await runGit(repoPath, args);
}

export async function deleteBranch(
  repoPath: string,
  branchName: string,
  force = false
): Promise<void> {
  await runGit(repoPath, ['branch', force ? '-D' : '-d', branchName]);
}

export async function mergeBranch(repoPath: string, sourceBranch: string): Promise<void> {
  await runGit(repoPath, ['merge', sourceBranch]);
}

export async function getCommitLog(repoPath: string, limit = 100): Promise<GitCommit[]> {
  const format = [
    '%H',
    '%h',
    '%P',
    '%an',
    '%ae',
    '%aI',
    '%s',
    '%b',
    '%D',
  ].join('%x1f');

  const res = await runGit(
    repoPath,
    ['log', `-n`, String(limit), `--format=${format}%x1e`],
    { allowNonZero: true }
  );

  if (res.exitCode !== 0 || !res.stdout.trim()) return [];

  const commits: GitCommit[] = [];
  for (const record of res.stdout.split('\x1e')) {
    const trimmed = record.trim();
    if (!trimmed) continue;
    const [sha, shortSha, parentsRaw, authorName, authorEmail, date, subject, body, refsRaw] =
      trimmed.split('\x1f');
    if (!sha) continue;
    commits.push({
      sha,
      shortSha,
      parents: parentsRaw ? parentsRaw.split(' ').filter(Boolean) : [],
      authorName: authorName || 'Unknown',
      authorEmail: authorEmail || '',
      date: date || '',
      subject: subject || '',
      body: (body || '').trim(),
      refs: refsRaw
        ? refsRaw
            .split(',')
            .map((r) => r.trim())
            .filter(Boolean)
        : [],
    });
  }
  return commits;
}

export async function getCommitDetail(repoPath: string, sha: string): Promise<CommitDetail> {
  const format = ['%H', '%h', '%P', '%an', '%ae', '%aI', '%s', '%b', '%D'].join('%x1f');
  const [metaRes, numstatRes, nameStatusRes] = await Promise.all([
    runGit(repoPath, ['show', '-s', `--format=${format}`, sha]),
    runGit(repoPath, ['show', '--numstat', '--format=', sha]),
    runGit(repoPath, ['show', '--name-status', '--format=', sha]),
  ]);

  const [fullSha, shortSha, parentsRaw, authorName, authorEmail, date, subject, body, refsRaw] =
    metaRes.stdout.trim().split('\x1f');

  const statusMap = new Map<string, { status: FileStatusCode; oldPath?: string }>();
  for (const line of nameStatusRes.stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    const code = parts[0][0];
    if ((code === 'R' || code === 'C') && parts.length >= 3) {
      statusMap.set(parts[2], {
        status: code === 'R' ? 'renamed' : 'copied',
        oldPath: parts[1],
      });
    } else if (parts.length >= 2) {
      const mapped: FileStatusCode =
        code === 'A'
          ? 'added'
          : code === 'D'
            ? 'deleted'
            : 'modified';
      statusMap.set(parts[1], { status: mapped });
    }
  }

  const files: CommitFileChange[] = [];
  let totalAdditions = 0;
  let totalDeletions = 0;

  for (const line of numstatRes.stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const addRaw = parts[0];
    const delRaw = parts[1];
    const filePath = parts.slice(2).join('\t');
    const binary = addRaw === '-' && delRaw === '-';
    const additions = binary ? 0 : parseInt(addRaw, 10) || 0;
    const deletions = binary ? 0 : parseInt(delRaw, 10) || 0;
    totalAdditions += additions;
    totalDeletions += deletions;

    // Handle rename format in numstat like "old => new"
    const meta = statusMap.get(filePath);
    files.push({
      path: filePath,
      oldPath: meta?.oldPath,
      status: meta?.status ?? 'modified',
      additions,
      deletions,
      binary,
    });
  }

  return {
    commit: {
      sha: fullSha,
      shortSha,
      parents: parentsRaw ? parentsRaw.split(' ').filter(Boolean) : [],
      authorName: authorName || 'Unknown',
      authorEmail: authorEmail || '',
      date: date || '',
      subject: subject || '',
      body: (body || '').trim(),
      refs: refsRaw
        ? refsRaw
            .split(',')
            .map((r) => r.trim())
            .filter(Boolean)
        : [],
    },
    files,
    totalAdditions,
    totalDeletions,
  };
}

export async function getCommitFileDiff(
  repoPath: string,
  sha: string,
  filePath: string
): Promise<FileDiffResult> {
  const res = await runGit(
    repoPath,
    ['show', '--format=', '--no-ext-diff', '-U3', sha, '--', filePath],
    { allowNonZero: true }
  );
  const rawDiff = res.stdout;
  if (Buffer.byteLength(rawDiff, 'utf8') > MAX_DIFF_BYTES) {
    return {
      path: filePath,
      rawDiff: '',
      isBinary: false,
      isTooLarge: true,
      isNew: false,
      isDeleted: false,
    };
  }
  return {
    path: filePath,
    rawDiff,
    isBinary: rawDiff.includes('Binary files ') || rawDiff.includes('GIT binary patch'),
    isTooLarge: false,
    isNew: rawDiff.includes('\nnew file mode '),
    isDeleted: rawDiff.includes('\ndeleted file mode '),
  };
}

export async function revertCommit(repoPath: string, sha: string): Promise<void> {
  await runGit(repoPath, ['revert', '--no-edit', sha]);
}

export async function cherryPickCommit(repoPath: string, sha: string): Promise<void> {
  await runGit(repoPath, ['cherry-pick', sha]);
}

export async function getStashes(repoPath: string): Promise<StashEntry[]> {
  const res = await runGit(
    repoPath,
    ['stash', 'list', '--format=%gd%x1f%gs%x1f%aI'],
    { allowNonZero: true }
  );
  if (res.exitCode !== 0 || !res.stdout.trim()) return [];
  return res.stdout
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .map((line, index) => {
      const [ref, msg, date] = line.split('\x1f');
      const branchMatch = (msg || '').match(/^WIP on ([^:]+):|^On ([^:]+):/);
      const branch = branchMatch ? branchMatch[1] || branchMatch[2] : '';
      return {
        index,
        ref: ref || `stash@{${index}}`,
        branch,
        message: msg || 'Stashed changes',
        date: date || '',
      };
    });
}

export async function stashChanges(repoPath: string, message?: string): Promise<void> {
  const args = ['stash', 'push', '--include-untracked'];
  if (message?.trim()) {
    args.push('-m', message.trim());
  }
  await runGit(repoPath, args);
}

export async function applyStash(repoPath: string, index: number, pop = false): Promise<void> {
  await runGit(repoPath, ['stash', pop ? 'pop' : 'apply', `stash@{${index}}`]);
}

export async function dropStash(repoPath: string, index: number): Promise<void> {
  await runGit(repoPath, ['stash', 'drop', `stash@{${index}}`]);
}

// --- Network / Authenticated Git Operations ---

export async function fetchOrigin(repoPath: string, auth?: GitAuthContext): Promise<void> {
  await runGit(repoPath, ['fetch', '--prune', 'origin'], { auth });
}

export async function pullOrigin(repoPath: string, auth?: GitAuthContext): Promise<void> {
  await runGit(repoPath, ['pull', '--ff-only'], { auth });
}

export async function pushOrigin(
  repoPath: string,
  auth?: GitAuthContext,
  forceWithLease = false
): Promise<void> {
  const args = ['push'];
  if (forceWithLease) args.push('--force-with-lease');
  await runGit(repoPath, args, { auth });
}

export async function publishBranch(
  repoPath: string,
  branchName: string,
  auth?: GitAuthContext
): Promise<void> {
  await runGit(repoPath, ['push', '-u', 'origin', branchName], { auth });
}

export async function cloneRepository(
  url: string,
  targetDir: string,
  auth?: GitAuthContext
): Promise<void> {
  const parent = path.dirname(targetDir);
  if (!fs.existsSync(parent)) {
    fs.mkdirSync(parent, { recursive: true });
  }
  await runGit(parent, ['clone', url, targetDir], { auth });
}
