import http from 'http';
import https from 'https';
import { GitLabApiError } from './authError';
import type {
  GitLabBranch,
  GitLabCiVariable,
  GitLabContainerRepository,
  GitLabContainerTag,
  GitLabGroup,
  GitLabInstance,
  GitLabJobTraceChunk,
  GitLabMember,
  GitLabMergeRequest,
  GitLabMrApprovals,
  GitLabMrCommit,
  GitLabMrDiffFile,
  GitLabMrDiscussion,
  GitLabMrNote,
  GitLabPackage,
  GitLabPackageFile,
  GitLabPipeline,
  GitLabPipelineJob,
  GitLabPipelineSchedule,
  GitLabProject,
  GitLabUserRef,
} from '../types';

interface RequestOptions {
  baseUrl: string;
  endpoint: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  token?: string;
  authType?: 'pat' | 'oauth';
  body?: unknown;
  allowInsecureTls?: boolean;
  timeoutMs?: number;
}

interface HttpResponse<T> {
  status: number;
  data: T;
  headers: http.IncomingHttpHeaders;
}

function gitlabRequest<T>(opts: RequestOptions): Promise<HttpResponse<T>> {
  return new Promise((resolve, reject) => {
    const cleanBase = opts.baseUrl.replace(/\/+$/, '');
    const fullUrl = new URL(`${cleanBase}${opts.endpoint}`);
    const isHttps = fullUrl.protocol === 'https:';

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'User-Agent': 'GitLab-Desktop/1.0',
    };

    if (opts.token) {
      if (opts.authType === 'oauth') {
        headers['Authorization'] = `Bearer ${opts.token}`;
      } else {
        headers['PRIVATE-TOKEN'] = opts.token;
      }
    }

    let payload: string | undefined;
    if (opts.body !== undefined) {
      payload = JSON.stringify(opts.body);
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload).toString();
    }

    const agent = isHttps
      ? new https.Agent({
          rejectUnauthorized: !opts.allowInsecureTls,
        })
      : undefined;

    const req = (isHttps ? https : http).request(
      fullUrl,
      {
        method: opts.method ?? 'GET',
        headers,
        agent,
        timeout: opts.timeoutMs ?? 15000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          const status = res.statusCode ?? 0;
          let parsed: unknown = null;
          if (text) {
            try {
              parsed = JSON.parse(text);
            } catch {
              parsed = { message: text };
            }
          }

          if (status >= 200 && status < 300) {
            resolve({ status, data: parsed as T, headers: res.headers });
          } else {
            const errObj = parsed as {
              message?: string | string[];
              error?: string;
              error_description?: string;
            } | null;
            const detail =
              typeof errObj?.message === 'string'
                ? errObj.message
                : Array.isArray(errObj?.message)
                  ? errObj.message.join(', ')
                  : errObj?.error_description && errObj?.error
                    ? `${errObj.error}: ${errObj.error_description}`
                    : errObj?.error_description || errObj?.error || `HTTP ${status}`;
            reject(new GitLabApiError(status, detail, status === 401 && Boolean(opts.token)));
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error('Request to GitLab server timed out'));
    });

    req.on('error', (err) => {
      reject(new Error(`Failed to reach ${fullUrl.origin}: ${err.message}`));
    });

    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

export function parseJobTraceRangeResponse(input: {
  status: number;
  buffer: Buffer;
  requestedOffset: number;
  contentRange?: string;
}): GitLabJobTraceChunk {
  const { status, buffer, requestedOffset, contentRange } = input;
  if (status === 416) {
    return {
      chunk: '',
      offset: requestedOffset,
      nextOffset: requestedOffset,
      reset: false,
    };
  }

  const chunk = buffer.toString('utf8');
  let totalBytes: number | undefined;
  if (contentRange) {
    // e.g. "bytes 1024-2047/2048" or "bytes */2048"
    const m = contentRange.match(/\/(\d+)$/);
    if (m) totalBytes = Number(m[1]);
  }

  if (status === 206 && requestedOffset > 0) {
    return {
      chunk,
      offset: requestedOffset,
      nextOffset: requestedOffset + buffer.byteLength,
      totalBytes,
      reset: false,
    };
  }

  // HTTP 200 OK (either initial fetch or server ignored Range header)
  return {
    chunk,
    offset: 0,
    nextOffset: buffer.byteLength,
    totalBytes: totalBytes ?? buffer.byteLength,
    reset: true,
  };
}

function gitlabRequestTextRange(
  opts: RequestOptions & { offset?: number }
): Promise<GitLabJobTraceChunk> {
  return new Promise((resolve, reject) => {
    const cleanBase = opts.baseUrl.replace(/\/+$/, '');
    const fullUrl = new URL(`${cleanBase}${opts.endpoint}`);
    const isHttps = fullUrl.protocol === 'https:';
    const requestedOffset = Math.max(0, Math.floor(opts.offset ?? 0));

    const headers: Record<string, string> = {
      Accept: 'text/plain, */*',
      'User-Agent': 'GitLab-Desktop/1.0',
    };

    if (requestedOffset > 0) {
      headers['Range'] = `bytes=${requestedOffset}-`;
    }

    if (opts.token) {
      if (opts.authType === 'oauth') {
        headers['Authorization'] = `Bearer ${opts.token}`;
      } else {
        headers['PRIVATE-TOKEN'] = opts.token;
      }
    }

    const agent = isHttps
      ? new https.Agent({
          rejectUnauthorized: !opts.allowInsecureTls,
        })
      : undefined;

    const req = (isHttps ? https : http).request(
      fullUrl,
      {
        method: opts.method ?? 'GET',
        headers,
        agent,
        timeout: opts.timeoutMs ?? 20000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          const status = res.statusCode ?? 0;
          const contentRange =
            typeof res.headers['content-range'] === 'string'
              ? res.headers['content-range']
              : undefined;
          if ((status >= 200 && status < 300) || status === 416) {
            resolve(
              parseJobTraceRangeResponse({
                status,
                buffer: buf,
                requestedOffset,
                contentRange,
              })
            );
          } else {
            const text = buf.toString('utf8');
            const detail = text.slice(0, 200) || `HTTP ${status}`;
            reject(new GitLabApiError(status, detail, status === 401 && Boolean(opts.token)));
          }
        });
      }
    );

    req.on('timeout', () => req.destroy(new Error('Request to GitLab server timed out')));
    req.on('error', (err) => reject(new Error(`Failed to reach ${fullUrl.origin}: ${err.message}`)));
    req.end();
  });
}

function gitlabRequestText(opts: RequestOptions): Promise<string> {
  return gitlabRequestTextRange(opts).then((r) => r.chunk);
}

export interface GitLabUserResponse {
  id: number;
  username: string;
  name: string;
  email?: string;
  public_email?: string;
  avatar_url: string;
  web_url: string;
}

export async function testGitLabConnection(input: {
  baseUrl: string;
  allowInsecureTls?: boolean;
  token?: string;
}): Promise<{ version?: string; username?: string; name?: string }> {
  let version: string | undefined;
  let username: string | undefined;
  let name: string | undefined;

  if (input.token) {
    const userRes = await gitlabRequest<GitLabUserResponse>({
      baseUrl: input.baseUrl,
      endpoint: '/api/v4/user',
      token: input.token,
      allowInsecureTls: input.allowInsecureTls,
    });
    username = userRes.data.username;
    name = userRes.data.name;

    try {
      const verRes = await gitlabRequest<{ version: string }>({
        baseUrl: input.baseUrl,
        endpoint: '/api/v4/version',
        token: input.token,
        allowInsecureTls: input.allowInsecureTls,
      });
      version = verRes.data.version;
    } catch {
      // Version endpoint may be restricted on some instances
    }
    return { version, username, name };
  }

  // Without token, probe /api/v4/metadata or /api/v4/projects?per_page=1 to verify reachability
  try {
    const meta = await gitlabRequest<{ version?: string }>({
      baseUrl: input.baseUrl,
      endpoint: '/api/v4/metadata',
      allowInsecureTls: input.allowInsecureTls,
    });
    version = meta.data?.version;
    return { version };
  } catch (err) {
    // Some older/private instances return 401 on /metadata which still proves GitLab API is reachable!
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('(401)') || msg.includes('(403)')) {
      return { version: 'Auth required (reachable)' };
    }
    throw err;
  }
}

export function resolveAvatarUrl(rawAvatarUrl: string | undefined, baseUrl: string): string {
  const trimmed = (rawAvatarUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/')) return trimmed;
  try {
    const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    return new URL(trimmed, cleanBase).toString();
  } catch {
    return '';
  }
}

const MAX_AVATAR_BYTES = 1024 * 1024; // 1MB

export interface AvatarFetchResult {
  dataUrl: string;
  resolvedUrl: string;
  status?: number;
  contentType?: string;
  finalUrl?: string;
  via?: 'electron-net' | 'node-http';
  error?: string;
}

function getElectronNetFetch(): ((input: string, init?: RequestInit) => Promise<Response>) | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electronMod = require('electron') as {
      net?: { fetch?: (input: string, init?: RequestInit) => Promise<Response> };
    };
    if (electronMod?.net?.fetch) {
      return electronMod.net.fetch.bind(electronMod.net);
    }
  } catch {
    // Outside Electron (e.g. Vitest)
  }
  return null;
}

/**
 * Downloads a user's GitLab avatar in the main process, preferring Electron's net.fetch
 * (which honors OS system proxies, PAC scripts, and OS-trusted corporate root CAs)
 * with a Node http/https fallback (for self-signed TLS or unit tests).
 */
export async function fetchAvatarWithDebug(
  instance: GitLabInstance,
  rawAvatarUrl: string | undefined,
  token?: string,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<AvatarFetchResult> {
  const resolved = resolveAvatarUrl(rawAvatarUrl, instance.baseUrl);
  if (!resolved) {
    return { dataUrl: '', resolvedUrl: '', error: 'Empty or invalid avatar_url from GitLab' };
  }
  if (resolved.startsWith('data:image/')) {
    return { dataUrl: resolved, resolvedUrl: resolved, status: 200, contentType: 'data:image' };
  }

  let instanceOrigin = '';
  try {
    instanceOrigin = new URL(instance.baseUrl).origin;
  } catch {
    // Ignore
  }

  const isSameOrigin = (() => {
    try {
      return Boolean(instanceOrigin && new URL(resolved).origin === instanceOrigin);
    } catch {
      return false;
    }
  })();

  const buildHeaders = (includeAuth: boolean): Record<string, string> => {
    const headers: Record<string, string> = {
      Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,image/svg+xml,image/*;q=0.8',
    };
    if (includeAuth && token && isSameOrigin) {
      if (authType === 'oauth') {
        headers['Authorization'] = `Bearer ${token}`;
      } else {
        headers['PRIVATE-TOKEN'] = token;
      }
    }
    return headers;
  };

  const buildUrlWithQueryToken = (): string | null => {
    if (!token || !isSameOrigin) return null;
    try {
      const u = new URL(resolved);
      u.searchParams.set(authType === 'oauth' ? 'access_token' : 'private_token', token);
      return u.toString();
    } catch {
      return null;
    }
  };

  // 1. Prefer Electron's net.fetch (respects macOS/Windows system proxy & Keychain CAs)
  const netFetch = !instance.allowInsecureTls ? getElectronNetFetch() : null;
  if (netFetch) {
    const tryNetFetch = async (
      targetUrl: string,
      includeAuth: boolean
    ): Promise<AvatarFetchResult> => {
      try {
        const res = await netFetch(targetUrl, {
          method: 'GET',
          headers: buildHeaders(includeAuth),
          redirect: 'follow',
        });
        const contentType = (res.headers.get('content-type') || '')
          .split(';')[0]
          .trim()
          .toLowerCase();
        if (res.status !== 200 || !contentType.startsWith('image/')) {
          return {
            dataUrl: '',
            resolvedUrl: resolved,
            status: res.status,
            contentType: contentType || '(none)',
            finalUrl: res.url,
            via: 'electron-net',
            error: `Unexpected response: HTTP ${res.status} (${contentType || 'no content-type'})`,
          };
        }
        const arrayBuf = await res.arrayBuffer();
        if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_AVATAR_BYTES) {
          return {
            dataUrl: '',
            resolvedUrl: resolved,
            status: res.status,
            contentType,
            finalUrl: res.url,
            via: 'electron-net',
            error: `Avatar byte size out of bounds (${arrayBuf.byteLength} bytes)`,
          };
        }
        const buf = Buffer.from(arrayBuf);
        return {
          dataUrl: `data:${contentType};base64,${buf.toString('base64')}`,
          resolvedUrl: resolved,
          status: res.status,
          contentType,
          finalUrl: res.url,
          via: 'electron-net',
        };
      } catch (err) {
        return {
          dataUrl: '',
          resolvedUrl: resolved,
          via: 'electron-net',
          error: err instanceof Error ? err.message : String(err),
        };
      }
    };

    const first = await tryNetFetch(resolved, true);
    if (first.dataUrl) return first;

    // Try query parameter token (?access_token= / ?private_token=) for GitLab UploadsController
    const queryTokenUrl = buildUrlWithQueryToken();
    if (queryTokenUrl && (!first.status || [400, 401, 403].includes(first.status))) {
      const retryQuery = await tryNetFetch(queryTokenUrl, false);
      if (retryQuery.dataUrl) return retryQuery;
    }

    // Some static upload proxies reject Bearer/PRIVATE-TOKEN on /uploads/ with 400/401/403
    if (token && isSameOrigin && (!first.status || [400, 401, 403].includes(first.status))) {
      const retryNoAuth = await tryNetFetch(resolved, false);
      if (retryNoAuth.dataUrl) return retryNoAuth;
      return retryNoAuth;
    }
    return first;
  }

  // 2. Fallback to Node http/https (used for allowInsecureTls or non-Electron unit tests)
  const downloadNode = (
    targetUrl: string,
    redirectsLeft: number,
    includeAuth: boolean
  ): Promise<AvatarFetchResult> =>
    new Promise((resolve) => {
      let parsed: URL;
      try {
        parsed = new URL(targetUrl);
      } catch {
        resolve({ dataUrl: '', resolvedUrl: resolved, via: 'node-http', error: 'Invalid URL' });
        return;
      }

      const isHttps = parsed.protocol === 'https:';
      const targetSameOrigin = Boolean(instanceOrigin && parsed.origin === instanceOrigin);
      const headers = buildHeaders(includeAuth && targetSameOrigin);
      headers['User-Agent'] = 'GitLab-Desktop/1.0';

      const agent = isHttps
        ? new https.Agent({
            rejectUnauthorized: !(targetSameOrigin && instance.allowInsecureTls),
          })
        : undefined;

      const req = (isHttps ? https : http).request(
        parsed,
        {
          method: 'GET',
          headers,
          agent,
          timeout: 8000,
        },
        (res) => {
          const status = res.statusCode ?? 0;
          const loc = res.headers.location;
          if (status >= 300 && status < 400 && loc && redirectsLeft > 0) {
            res.resume();
            try {
              const nextUrl = new URL(loc, parsed).toString();
              void downloadNode(nextUrl, redirectsLeft - 1, includeAuth).then(resolve);
            } catch {
              resolve({
                dataUrl: '',
                resolvedUrl: resolved,
                status,
                via: 'node-http',
                error: 'Invalid redirect URL',
              });
            }
            return;
          }

          const contentType = (res.headers['content-type'] || '')
            .split(';')[0]
            .trim()
            .toLowerCase();
          if (status !== 200 || !contentType.startsWith('image/')) {
            res.resume();
            resolve({
              dataUrl: '',
              resolvedUrl: resolved,
              status,
              contentType: contentType || '(none)',
              finalUrl: targetUrl,
              via: 'node-http',
              error: `Unexpected response: HTTP ${status} (${contentType || 'no content-type'})`,
            });
            return;
          }

          const chunks: Buffer[] = [];
          let total = 0;
          let exceeded = false;

          res.on('data', (chunk: Buffer) => {
            total += chunk.length;
            if (total > MAX_AVATAR_BYTES) {
              exceeded = true;
              res.destroy();
              return;
            }
            chunks.push(chunk);
          });

          res.on('end', () => {
            if (exceeded || chunks.length === 0) {
              resolve({
                dataUrl: '',
                resolvedUrl: resolved,
                status,
                contentType,
                finalUrl: targetUrl,
                via: 'node-http',
                error: exceeded ? 'Avatar exceeded 1MB limit' : 'Empty response body',
              });
              return;
            }
            const buf = Buffer.concat(chunks);
            resolve({
              dataUrl: `data:${contentType};base64,${buf.toString('base64')}`,
              resolvedUrl: resolved,
              status,
              contentType,
              finalUrl: targetUrl,
              via: 'node-http',
            });
          });

          res.on('error', (err) =>
            resolve({
              dataUrl: '',
              resolvedUrl: resolved,
              via: 'node-http',
              error: err.message,
            })
          );
        }
      );

      req.on('timeout', () => {
        req.destroy();
        resolve({
          dataUrl: '',
          resolvedUrl: resolved,
          via: 'node-http',
          error: 'Request timed out (8s)',
        });
      });
      req.on('error', (err) =>
        resolve({
          dataUrl: '',
          resolvedUrl: resolved,
          via: 'node-http',
          error: err.message,
        })
      );
      req.end();
    });

  const first = await downloadNode(resolved, 5, true);
  if (first.dataUrl) return first;
  if (token && isSameOrigin && (!first.status || [400, 401, 403].includes(first.status))) {
    return downloadNode(resolved, 5, false);
  }
  return first;
}

export async function fetchAvatarAsDataUrl(
  instance: GitLabInstance,
  rawAvatarUrl: string | undefined,
  token?: string,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<string> {
  const res = await fetchAvatarWithDebug(instance, rawAvatarUrl, token, authType);
  return res.dataUrl;
}

export async function fetchGitLabUserRaw(
  instance: GitLabInstance,
  token: string,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabUserResponse> {
  const userRes = await gitlabRequest<GitLabUserResponse>({
    baseUrl: instance.baseUrl,
    endpoint: '/api/v4/user',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return userRes.data;
}

export async function fetchGitLabUser(
  instance: GitLabInstance,
  token: string,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<{
  user: GitLabUserResponse;
  scopes: string[];
  version?: string;
}> {
  const userData = await fetchGitLabUserRaw(instance, token, authType);

  let scopes: string[] = [];
  if (authType === 'pat') {
    try {
      const patRes = await gitlabRequest<{ scopes?: string[] }>({
        baseUrl: instance.baseUrl,
        endpoint: '/api/v4/personal_access_tokens/self',
        token,
        authType,
        allowInsecureTls: instance.allowInsecureTls,
      });
      if (Array.isArray(patRes.data?.scopes)) {
        scopes = patRes.data.scopes;
      }
    } catch {
      // Older GitLab versions or fine-grained PATs may not expose /personal_access_tokens/self
    }
  }

  let version = instance.version;
  try {
    const verRes = await gitlabRequest<{ version?: string }>({
      baseUrl: instance.baseUrl,
      endpoint: '/api/v4/version',
      token,
      authType,
      allowInsecureTls: instance.allowInsecureTls,
    });
    if (verRes.data?.version) version = verRes.data.version;
  } catch {
    // Ignore version lookup failures
  }

  // Fetch avatar in main process as a data: URL so self-hosted relative paths,
  // authenticated /uploads/, system proxies, and self-signed TLS never produce broken images.
  const avatarDataUrl = await fetchAvatarAsDataUrl(
    instance,
    userData.avatar_url,
    token,
    authType
  );

  return {
    user: {
      ...userData,
      avatar_url: avatarDataUrl,
    },
    scopes,
    version,
  };
}

interface RawGitLabProject {
  id: number;
  name: string;
  name_with_namespace: string;
  path?: string;
  path_with_namespace: string;
  description: string | null;
  visibility: 'private' | 'internal' | 'public';
  http_url_to_repo: string;
  ssh_url_to_repo: string;
  web_url: string;
  default_branch: string | null;
  last_activity_at: string;
  star_count?: number;
  forks_count?: number;
  open_issues_count?: number;
  archived?: boolean;
  namespace?: { id?: number; full_path?: string };
  avatar_url: string | null;
}

function mapProject(p: RawGitLabProject): GitLabProject {
  return {
    id: p.id,
    name: p.name,
    nameWithNamespace: p.name_with_namespace,
    path: p.path ?? p.path_with_namespace.split('/').pop() ?? p.name,
    pathWithNamespace: p.path_with_namespace,
    description: p.description,
    visibility: p.visibility,
    httpUrlToRepo: p.http_url_to_repo,
    sshUrlToRepo: p.ssh_url_to_repo,
    webUrl: p.web_url,
    defaultBranch: p.default_branch,
    lastActivityAt: p.last_activity_at,
    starCount: p.star_count ?? 0,
    forksCount: p.forks_count ?? 0,
    openIssuesCount: p.open_issues_count ?? 0,
    archived: Boolean(p.archived),
    namespaceId: p.namespace?.id,
    namespaceFullPath: p.namespace?.full_path,
    avatarUrl: p.avatar_url,
  };
}

export async function listGitLabProjects(
  instance: GitLabInstance,
  token: string,
  search = '',
  page = 1,
  authType: 'pat' | 'oauth' = 'pat',
  options?: { perPage?: number; archived?: boolean }
): Promise<GitLabProject[]> {
  const params = new URLSearchParams({
    membership: 'true',
    simple: 'false',
    order_by: 'last_activity_at',
    sort: 'desc',
    per_page: String(options?.perPage ?? 50),
    page: String(page),
  });
  if (search.trim()) {
    params.set('search', search.trim());
  }
  if (options?.archived === false) {
    params.set('archived', 'false');
  }

  const res = await gitlabRequest<RawGitLabProject[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects?${params.toString()}`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });

  return res.data.map(mapProject);
}

export async function createGitLabProject(
  instance: GitLabInstance,
  token: string,
  input: {
    name: string;
    path?: string;
    namespaceId?: number;
    description?: string;
    visibility?: 'private' | 'internal' | 'public';
    initializeWithReadme?: boolean;
    defaultBranch?: string;
  },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabProject> {
  const body: Record<string, unknown> = {
    name: input.name,
    description: input.description ?? '',
    visibility: input.visibility ?? 'private',
    initialize_with_readme: Boolean(input.initializeWithReadme),
  };
  if (input.path?.trim()) body.path = input.path.trim();
  if (input.namespaceId) body.namespace_id = input.namespaceId;
  if (input.defaultBranch?.trim()) body.default_branch = input.defaultBranch.trim();

  const res = await gitlabRequest<RawGitLabProject>({
    baseUrl: instance.baseUrl,
    endpoint: '/api/v4/projects',
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body,
  });

  return mapProject(res.data);
}

export async function updateGitLabProject(
  instance: GitLabInstance,
  token: string,
  projectId: number,
  patch: {
    name?: string;
    description?: string;
    visibility?: 'private' | 'internal' | 'public';
    defaultBranch?: string;
  },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabProject> {
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body.name = patch.name;
  if (patch.description !== undefined) body.description = patch.description;
  if (patch.visibility !== undefined) body.visibility = patch.visibility;
  if (patch.defaultBranch !== undefined) body.default_branch = patch.defaultBranch;

  const res = await gitlabRequest<RawGitLabProject>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${projectId}`,
    method: 'PUT',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body,
  });
  return mapProject(res.data);
}

export async function archiveGitLabProject(
  instance: GitLabInstance,
  token: string,
  projectId: number,
  archive: boolean,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabProject> {
  const res = await gitlabRequest<RawGitLabProject>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${projectId}/${archive ? 'archive' : 'unarchive'}`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return mapProject(res.data);
}

export async function transferGitLabProject(
  instance: GitLabInstance,
  token: string,
  projectId: number,
  namespace: string | number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabProject> {
  const res = await gitlabRequest<RawGitLabProject>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${projectId}/transfer`,
    method: 'PUT',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body: { namespace },
  });
  return mapProject(res.data);
}

export async function deleteGitLabProject(
  instance: GitLabInstance,
  token: string,
  projectId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<void> {
  await gitlabRequest({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${projectId}`,
    method: 'DELETE',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
}

// --- Groups & Subgroups ---

interface RawGitLabGroup {
  id: number;
  name: string;
  path: string;
  full_name: string;
  full_path: string;
  description: string | null;
  visibility: 'private' | 'internal' | 'public';
  parent_id: number | null;
  web_url: string;
  avatar_url: string | null;
  subgroup_creation_level?: string;
  project_creation_level?: string;
  created_at?: string;
}

function mapGroup(g: RawGitLabGroup): GitLabGroup {
  return {
    id: g.id,
    name: g.name,
    path: g.path,
    fullName: g.full_name || g.name,
    fullPath: g.full_path || g.path,
    description: g.description,
    visibility: g.visibility,
    parentId: g.parent_id ?? null,
    webUrl: g.web_url,
    avatarUrl: g.avatar_url,
    subgroupCreationLevel: g.subgroup_creation_level,
    projectCreationLevel: g.project_creation_level,
    createdAt: g.created_at,
  };
}

export async function listGitLabGroups(
  instance: GitLabInstance,
  token: string,
  options?: { search?: string; topLevelOnly?: boolean },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabGroup[]> {
  const params = new URLSearchParams({
    per_page: '100',
    all_available: 'false',
    order_by: 'name',
    sort: 'asc',
  });
  if (options?.search?.trim()) params.set('search', options.search.trim());
  if (options?.topLevelOnly) params.set('top_level_only', 'true');

  const res = await gitlabRequest<RawGitLabGroup[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/groups?${params.toString()}`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map(mapGroup);
}

export async function listGroupSubgroups(
  instance: GitLabInstance,
  token: string,
  groupId: number,
  search = '',
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabGroup[]> {
  const params = new URLSearchParams({
    per_page: '100',
    order_by: 'name',
    sort: 'asc',
  });
  if (search.trim()) params.set('search', search.trim());

  const res = await gitlabRequest<RawGitLabGroup[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/groups/${groupId}/subgroups?${params.toString()}`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map(mapGroup);
}

export async function listGroupProjects(
  instance: GitLabInstance,
  token: string,
  groupId: number,
  options?: { search?: string; includeSubgroups?: boolean; archived?: boolean; perPage?: number },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabProject[]> {
  const params = new URLSearchParams({
    per_page: String(options?.perPage ?? 50),
    order_by: 'last_activity_at',
    sort: 'desc',
    include_subgroups: String(options?.includeSubgroups ?? true),
  });
  if (options?.search?.trim()) params.set('search', options.search.trim());
  if (options?.archived === false) params.set('archived', 'false');

  const res = await gitlabRequest<RawGitLabProject[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/groups/${groupId}/projects?${params.toString()}`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map(mapProject);
}

export async function createGitLabGroup(
  instance: GitLabInstance,
  token: string,
  input: {
    name: string;
    path: string;
    parentId?: number;
    description?: string;
    visibility?: 'private' | 'internal' | 'public';
  },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabGroup> {
  const body: Record<string, unknown> = {
    name: input.name.trim(),
    path: input.path.trim(),
    description: input.description ?? '',
    visibility: input.visibility ?? 'private',
  };
  if (input.parentId) body.parent_id = input.parentId;

  const res = await gitlabRequest<RawGitLabGroup>({
    baseUrl: instance.baseUrl,
    endpoint: '/api/v4/groups',
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body,
  });
  return mapGroup(res.data);
}

export async function updateGitLabGroup(
  instance: GitLabInstance,
  token: string,
  groupId: number,
  patch: {
    name?: string;
    description?: string;
    visibility?: 'private' | 'internal' | 'public';
  },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabGroup> {
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body.name = patch.name;
  if (patch.description !== undefined) body.description = patch.description;
  if (patch.visibility !== undefined) body.visibility = patch.visibility;

  const res = await gitlabRequest<RawGitLabGroup>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/groups/${groupId}`,
    method: 'PUT',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body,
  });
  return mapGroup(res.data);
}

export async function deleteGitLabGroup(
  instance: GitLabInstance,
  token: string,
  groupId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<void> {
  await gitlabRequest({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/groups/${groupId}`,
    method: 'DELETE',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
}

interface RawGitLabMember {
  id: number;
  username: string;
  name: string;
  state: string;
  access_level: number;
  web_url: string;
  expires_at: string | null;
}

export async function listGroupMembers(
  instance: GitLabInstance,
  token: string,
  groupId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMember[]> {
  const res = await gitlabRequest<RawGitLabMember[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/groups/${groupId}/members/all?per_page=100`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map((m) => ({
    id: m.id,
    username: m.username,
    name: m.name,
    state: m.state,
    accessLevel: m.access_level,
    webUrl: m.web_url,
    expiresAt: m.expires_at,
  }));
}

interface RawGitLabUserRef {
  id?: number;
  name?: string;
  username?: string;
  avatar_url?: string;
}

function mapUserRef(u?: RawGitLabUserRef | null): GitLabUserRef {
  return {
    id: u?.id,
    name: u?.name ?? u?.username ?? 'Unknown',
    username: u?.username ?? 'unknown',
    avatarUrl: u?.avatar_url ?? '',
  };
}

interface RawGitLabMR {
  id: number;
  iid: number;
  project_id?: number;
  references?: { full?: string };
  title: string;
  description: string | null;
  state: 'opened' | 'closed' | 'merged' | 'locked';
  draft?: boolean;
  work_in_progress?: boolean;
  source_branch: string;
  target_branch: string;
  web_url: string;
  created_at: string;
  updated_at: string;
  merged_at?: string | null;
  closed_at?: string | null;
  author: RawGitLabUserRef;
  assignees?: RawGitLabUserRef[];
  reviewers?: RawGitLabUserRef[];
  labels: string[];
  has_conflicts: boolean;
  merge_status: string;
  detailed_merge_status?: string;
  head_pipeline?: { status?: string } | null;
  user_notes_count?: number;
  upvotes?: number;
  downvotes?: number;
  squash?: boolean;
  should_remove_source_branch?: boolean | null;
  force_remove_source_branch?: boolean | null;
  sha?: string;
  diff_refs?: {
    base_sha?: string;
    head_sha?: string;
    start_sha?: string;
  } | null;
}

function extractProjectPathFromMr(mr: RawGitLabMR): string | undefined {
  if (mr.references?.full) {
    const idx = mr.references.full.lastIndexOf('!');
    if (idx > 0) return mr.references.full.slice(0, idx);
  }
  try {
    const u = new URL(mr.web_url);
    const marker = '/-/merge_requests/';
    const idx = u.pathname.indexOf(marker);
    if (idx > 1) return u.pathname.slice(1, idx);
  } catch {
    // ignore
  }
  return undefined;
}

function mapMergeRequest(mr: RawGitLabMR): GitLabMergeRequest {
  return {
    id: mr.id,
    iid: mr.iid,
    projectId: mr.project_id,
    projectPath: extractProjectPathFromMr(mr),
    title: mr.title,
    description: mr.description,
    state: mr.state,
    draft: Boolean(mr.draft ?? mr.work_in_progress),
    sourceBranch: mr.source_branch,
    targetBranch: mr.target_branch,
    webUrl: mr.web_url,
    createdAt: mr.created_at,
    updatedAt: mr.updated_at,
    mergedAt: mr.merged_at ?? null,
    closedAt: mr.closed_at ?? null,
    author: mapUserRef(mr.author),
    assignees: (mr.assignees ?? []).map(mapUserRef),
    reviewers: (mr.reviewers ?? []).map(mapUserRef),
    labels: mr.labels ?? [],
    hasConflicts: Boolean(mr.has_conflicts),
    mergeStatus: mr.merge_status ?? 'unchecked',
    detailedMergeStatus: mr.detailed_merge_status,
    pipelineStatus: mr.head_pipeline?.status,
    userNotesCount: mr.user_notes_count,
    upvotes: mr.upvotes,
    downvotes: mr.downvotes,
    squash: mr.squash,
    shouldRemoveSourceBranch: Boolean(
      mr.should_remove_source_branch ?? mr.force_remove_source_branch
    ),
    sha: mr.sha,
    diffRefs:
      mr.diff_refs?.base_sha && mr.diff_refs?.head_sha && mr.diff_refs?.start_sha
        ? {
            baseSha: mr.diff_refs.base_sha,
            headSha: mr.diff_refs.head_sha,
            startSha: mr.diff_refs.start_sha,
          }
        : null,
  };
}

export async function listGitLabMergeRequests(
  instance: GitLabInstance,
  token: string,
  projectPath: string,
  state: 'opened' | 'merged' | 'closed' | 'all' = 'opened',
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMergeRequest[]> {
  const encoded = encodeURIComponent(projectPath);
  const res = await gitlabRequest<RawGitLabMR[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/merge_requests?state=${state}&per_page=30&order_by=updated_at`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });

  return res.data.map(mapMergeRequest);
}

export async function createGitLabMergeRequest(
  instance: GitLabInstance,
  token: string,
  projectPath: string,
  input: {
    title: string;
    description?: string;
    sourceBranch: string;
    targetBranch: string;
    removeSourceBranch?: boolean;
    draft?: boolean;
  },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMergeRequest> {
  const encoded = encodeURIComponent(projectPath);
  const title = input.draft && !/^draft:/i.test(input.title) ? `Draft: ${input.title}` : input.title;
  const res = await gitlabRequest<RawGitLabMR>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/merge_requests`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body: {
      title,
      description: input.description ?? '',
      source_branch: input.sourceBranch,
      target_branch: input.targetBranch,
      remove_source_branch: input.removeSourceBranch ?? false,
    },
  });

  return mapMergeRequest(res.data);
}

interface RawGitLabPipeline {
  id: number;
  iid: number;
  status: GitLabPipeline['status'];
  ref: string;
  sha: string;
  source?: string;
  web_url: string;
  created_at: string;
  updated_at: string;
  duration?: number | null;
  user?: {
    name?: string;
    username?: string;
  };
}

interface RawGitLabJob {
  id: number;
  name: string;
  stage: string;
  status: string;
  web_url: string;
  duration: number | null;
  queued_duration?: number | null;
  allow_failure?: boolean;
  ref?: string;
  created_at?: string;
  started_at?: string | null;
  finished_at?: string | null;
  runner?: { description?: string | null } | null;
  failure_reason?: string | null;
  artifacts_file?: { filename?: string } | null;
}

function encodeProject(projectIdOrPath: string | number): string {
  return typeof projectIdOrPath === 'number'
    ? String(projectIdOrPath)
    : encodeURIComponent(projectIdOrPath);
}

function mapPipeline(p: RawGitLabPipeline): GitLabPipeline {
  return {
    id: p.id,
    iid: p.iid,
    status: p.status,
    ref: p.ref,
    sha: p.sha,
    source: p.source,
    webUrl: p.web_url,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    duration: p.duration ?? null,
    user: p.user?.username
      ? { name: p.user.name || p.user.username, username: p.user.username }
      : undefined,
  };
}

function mapJob(j: RawGitLabJob): GitLabPipelineJob {
  return {
    id: j.id,
    name: j.name,
    stage: j.stage,
    status: j.status,
    webUrl: j.web_url,
    duration: j.duration,
    queuedDuration: j.queued_duration ?? null,
    allowFailure: Boolean(j.allow_failure),
    ref: j.ref,
    createdAt: j.created_at,
    startedAt: j.started_at ?? null,
    finishedAt: j.finished_at ?? null,
    runnerDescription: j.runner?.description ?? null,
    failureReason: j.failure_reason ?? null,
    hasArtifacts: Boolean(j.artifacts_file?.filename),
  };
}

export async function getLatestGitLabPipeline(
  instance: GitLabInstance,
  token: string,
  projectPath: string,
  ref?: string,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<{ pipeline: GitLabPipeline | null; jobs: GitLabPipelineJob[] }> {
  const encoded = encodeProject(projectPath);
  const query = new URLSearchParams({ per_page: '1' });
  if (ref) query.set('ref', ref);

  const res = await gitlabRequest<RawGitLabPipeline[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/pipelines?${query.toString()}`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });

  const latest = res.data[0];
  if (!latest) {
    return { pipeline: null, jobs: [] };
  }

  let jobs: GitLabPipelineJob[] = [];
  try {
    const jobsRes = await gitlabRequest<RawGitLabJob[]>({
      baseUrl: instance.baseUrl,
      endpoint: `/api/v4/projects/${encoded}/pipelines/${latest.id}/jobs?per_page=100`,
      token,
      authType,
      allowInsecureTls: instance.allowInsecureTls,
    });
    jobs = jobsRes.data.map(mapJob);
  } catch {
    // Jobs might not be accessible
  }

  return {
    pipeline: mapPipeline(latest),
    jobs,
  };
}

export async function listGitLabPipelines(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  options?: { ref?: string; status?: string; perPage?: number },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPipeline[]> {
  const encoded = encodeProject(projectIdOrPath);
  const params = new URLSearchParams({
    per_page: String(options?.perPage ?? 30),
    order_by: 'id',
    sort: 'desc',
  });
  if (options?.ref?.trim()) params.set('ref', options.ref.trim());
  if (options?.status && options.status !== 'all') params.set('status', options.status);

  const res = await gitlabRequest<RawGitLabPipeline[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/pipelines?${params.toString()}`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map(mapPipeline);
}

export async function getGitLabPipelineDetail(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  pipelineId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<{ pipeline: GitLabPipeline; jobs: GitLabPipelineJob[] }> {
  const encoded = encodeProject(projectIdOrPath);
  const [pipeRes, jobsRes] = await Promise.all([
    gitlabRequest<RawGitLabPipeline>({
      baseUrl: instance.baseUrl,
      endpoint: `/api/v4/projects/${encoded}/pipelines/${pipelineId}`,
      token,
      authType,
      allowInsecureTls: instance.allowInsecureTls,
    }),
    gitlabRequest<RawGitLabJob[]>({
      baseUrl: instance.baseUrl,
      endpoint: `/api/v4/projects/${encoded}/pipelines/${pipelineId}/jobs?per_page=100`,
      token,
      authType,
      allowInsecureTls: instance.allowInsecureTls,
    }),
  ]);
  return {
    pipeline: mapPipeline(pipeRes.data),
    jobs: jobsRes.data.map(mapJob),
  };
}

export async function triggerGitLabPipeline(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  input: { ref: string; variables?: Array<{ key: string; value: string }> },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPipeline> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabPipeline>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/pipeline`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body: {
      ref: input.ref.trim(),
      variables: (input.variables ?? [])
        .filter((v) => v.key.trim())
        .map((v) => ({ key: v.key.trim(), value: v.value })),
    },
  });
  return mapPipeline(res.data);
}

export async function retryGitLabPipeline(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  pipelineId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPipeline> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabPipeline>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/pipelines/${pipelineId}/retry`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return mapPipeline(res.data);
}

export async function cancelGitLabPipeline(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  pipelineId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPipeline> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabPipeline>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/pipelines/${pipelineId}/cancel`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return mapPipeline(res.data);
}

export async function deleteGitLabPipeline(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  pipelineId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<void> {
  const encoded = encodeProject(projectIdOrPath);
  await gitlabRequest({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/pipelines/${pipelineId}`,
    method: 'DELETE',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
}

export async function getGitLabJobTrace(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  jobId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<string> {
  const encoded = encodeProject(projectIdOrPath);
  return gitlabRequestText({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/jobs/${jobId}/trace`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
}

export async function getGitLabJobTraceChunk(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  jobId: number,
  offset = 0,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabJobTraceChunk> {
  const encoded = encodeProject(projectIdOrPath);
  return gitlabRequestTextRange({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/jobs/${jobId}/trace`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    offset,
  });
}

export async function retryGitLabJob(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  jobId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPipelineJob> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabJob>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/jobs/${jobId}/retry`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return mapJob(res.data);
}

export async function cancelGitLabJob(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  jobId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPipelineJob> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabJob>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/jobs/${jobId}/cancel`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return mapJob(res.data);
}

export async function playGitLabJob(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  jobId: number,
  variables?: Array<{ key: string; value: string }>,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPipelineJob> {
  const encoded = encodeProject(projectIdOrPath);
  const body =
    variables && variables.length > 0
      ? {
          job_variables_attributes: variables
            .filter((v) => v.key.trim())
            .map((v) => ({ key: v.key.trim(), value: v.value })),
        }
      : undefined;
  const res = await gitlabRequest<RawGitLabJob>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/jobs/${jobId}/play`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body,
  });
  return mapJob(res.data);
}

export async function eraseGitLabJob(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  jobId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPipelineJob> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabJob>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/jobs/${jobId}/erase`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return mapJob(res.data);
}

// --- CI/CD Variables ---

interface RawGitLabCiVariable {
  key: string;
  value: string;
  variable_type?: 'env_var' | 'file';
  protected?: boolean;
  masked?: boolean;
  raw?: boolean;
  environment_scope?: string;
  description?: string | null;
}

function mapCiVariable(v: RawGitLabCiVariable): GitLabCiVariable {
  return {
    key: v.key,
    value: v.value ?? '',
    variableType: v.variable_type === 'file' ? 'file' : 'env_var',
    protected: Boolean(v.protected),
    masked: Boolean(v.masked),
    raw: Boolean(v.raw),
    environmentScope: v.environment_scope || '*',
    description: v.description ?? null,
  };
}

export async function listGitLabCiVariables(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabCiVariable[]> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabCiVariable[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/variables?per_page=100`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map(mapCiVariable);
}

export async function saveGitLabCiVariable(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  variable: GitLabCiVariable,
  isUpdate = false,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabCiVariable> {
  const encoded = encodeProject(projectIdOrPath);
  const body = {
    key: variable.key.trim(),
    value: variable.value,
    variable_type: variable.variableType,
    protected: variable.protected,
    masked: variable.masked,
    raw: variable.raw,
    environment_scope: variable.environmentScope || '*',
    description: variable.description ?? undefined,
  };
  const endpoint = isUpdate
    ? `/api/v4/projects/${encoded}/variables/${encodeURIComponent(variable.key.trim())}?filter[environment_scope]=${encodeURIComponent(variable.environmentScope || '*')}`
    : `/api/v4/projects/${encoded}/variables`;

  const res = await gitlabRequest<RawGitLabCiVariable>({
    baseUrl: instance.baseUrl,
    endpoint,
    method: isUpdate ? 'PUT' : 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body,
  });
  return mapCiVariable(res.data);
}

export async function deleteGitLabCiVariable(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  key: string,
  environmentScope?: string,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<void> {
  const encoded = encodeProject(projectIdOrPath);
  const scopeQuery = environmentScope
    ? `?filter[environment_scope]=${encodeURIComponent(environmentScope)}`
    : '';
  await gitlabRequest({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/variables/${encodeURIComponent(key)}${scopeQuery}`,
    method: 'DELETE',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
}

// --- Group CI/CD Variables (inherited by projects & subgroups) ---

export async function listGitLabGroupCiVariables(
  instance: GitLabInstance,
  token: string,
  groupIdOrPath: string | number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabCiVariable[]> {
  const encoded = encodeProject(groupIdOrPath);
  const res = await gitlabRequest<RawGitLabCiVariable[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/groups/${encoded}/variables?per_page=100`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map(mapCiVariable);
}

export async function saveGitLabGroupCiVariable(
  instance: GitLabInstance,
  token: string,
  groupIdOrPath: string | number,
  variable: GitLabCiVariable,
  isUpdate = false,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabCiVariable> {
  const encoded = encodeProject(groupIdOrPath);
  const body = {
    key: variable.key.trim(),
    value: variable.value,
    variable_type: variable.variableType,
    protected: variable.protected,
    masked: variable.masked,
    raw: variable.raw,
    environment_scope: variable.environmentScope || '*',
    description: variable.description ?? undefined,
  };
  const endpoint = isUpdate
    ? `/api/v4/groups/${encoded}/variables/${encodeURIComponent(variable.key.trim())}?filter[environment_scope]=${encodeURIComponent(variable.environmentScope || '*')}`
    : `/api/v4/groups/${encoded}/variables`;

  const res = await gitlabRequest<RawGitLabCiVariable>({
    baseUrl: instance.baseUrl,
    endpoint,
    method: isUpdate ? 'PUT' : 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body,
  });
  return mapCiVariable(res.data);
}

export async function deleteGitLabGroupCiVariable(
  instance: GitLabInstance,
  token: string,
  groupIdOrPath: string | number,
  key: string,
  environmentScope?: string,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<void> {
  const encoded = encodeProject(groupIdOrPath);
  const scopeQuery = environmentScope
    ? `?filter[environment_scope]=${encodeURIComponent(environmentScope)}`
    : '';
  await gitlabRequest({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/groups/${encoded}/variables/${encodeURIComponent(key)}${scopeQuery}`,
    method: 'DELETE',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
}

// --- Pipeline Schedules ---

interface RawGitLabSchedule {
  id: number;
  description: string;
  ref: string;
  cron: string;
  cron_timezone?: string;
  next_run_at: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
  owner?: { name?: string; username?: string };
}

function mapSchedule(s: RawGitLabSchedule): GitLabPipelineSchedule {
  return {
    id: s.id,
    description: s.description,
    ref: s.ref,
    cron: s.cron,
    cronTimezone: s.cron_timezone || 'UTC',
    nextRunAt: s.next_run_at,
    active: Boolean(s.active),
    createdAt: s.created_at,
    updatedAt: s.updated_at,
    owner: s.owner?.username
      ? { name: s.owner.name || s.owner.username, username: s.owner.username }
      : undefined,
  };
}

export async function listGitLabPipelineSchedules(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPipelineSchedule[]> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabSchedule[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/pipeline_schedules?per_page=100`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map(mapSchedule);
}

export async function createGitLabPipelineSchedule(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  input: {
    description: string;
    ref: string;
    cron: string;
    cronTimezone?: string;
    active?: boolean;
  },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPipelineSchedule> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabSchedule>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/pipeline_schedules`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body: {
      description: input.description.trim(),
      ref: input.ref.trim(),
      cron: input.cron.trim(),
      cron_timezone: input.cronTimezone || 'UTC',
      active: input.active ?? true,
    },
  });
  return mapSchedule(res.data);
}

export async function playGitLabPipelineSchedule(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  scheduleId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<void> {
  const encoded = encodeProject(projectIdOrPath);
  await gitlabRequest({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/pipeline_schedules/${scheduleId}/play`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
}

export async function deleteGitLabPipelineSchedule(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  scheduleId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<void> {
  const encoded = encodeProject(projectIdOrPath);
  await gitlabRequest({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/pipeline_schedules/${scheduleId}`,
    method: 'DELETE',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
}


// --- Repository Branches (for CI/CD branch selector & MR creation) ---

interface RawGitLabBranch {
  name: string;
  default?: boolean;
  protected?: boolean;
  merged?: boolean;
  web_url?: string;
  commit?: { id?: string };
}

export async function listGitLabBranches(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  search = '',
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabBranch[]> {
  const encoded = encodeProject(projectIdOrPath);
  const params = new URLSearchParams({ per_page: '100' });
  if (search.trim()) params.set('search', search.trim());
  const res = await gitlabRequest<RawGitLabBranch[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/repository/branches?${params.toString()}`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map((b) => ({
    name: b.name,
    default: Boolean(b.default),
    protected: Boolean(b.protected),
    merged: Boolean(b.merged),
    webUrl: b.web_url,
    commitSha: b.commit?.id,
  }));
}

// --- Merge Request Review & Management ---

export async function listProjectOrGlobalMergeRequests(
  instance: GitLabInstance,
  token: string,
  options: {
    projectIdOrPath?: string | number;
    scope?: 'all' | 'assigned_to_me' | 'created_by_me' | 'reviews_for_me';
    reviewerUsername?: string;
    state?: 'opened' | 'merged' | 'closed' | 'all';
    search?: string;
    perPage?: number;
  },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMergeRequest[]> {
  const params = new URLSearchParams({
    state: options.state ?? 'opened',
    per_page: String(options.perPage ?? 40),
    order_by: 'updated_at',
    sort: 'desc',
  });
  if (options.search?.trim()) params.set('search', options.search.trim());
  if (options.scope === 'assigned_to_me') {
    params.set('scope', 'assigned_to_me');
  } else if (options.scope === 'created_by_me') {
    params.set('scope', 'created_by_me');
  } else if (options.scope === 'reviews_for_me') {
    params.set('scope', 'all');
    if (options.reviewerUsername) {
      params.set('reviewer_username', options.reviewerUsername);
    }
  } else {
    params.set('scope', 'all');
  }

  const endpoint =
    options.projectIdOrPath !== undefined && String(options.projectIdOrPath).trim() !== ''
      ? `/api/v4/projects/${encodeProject(options.projectIdOrPath)}/merge_requests?${params.toString()}`
      : `/api/v4/merge_requests?${params.toString()}`;

  const res = await gitlabRequest<RawGitLabMR[]>({
    baseUrl: instance.baseUrl,
    endpoint,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map(mapMergeRequest);
}

export async function getGitLabMergeRequest(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  mrIid: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMergeRequest> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabMR>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return mapMergeRequest(res.data);
}

interface RawGitLabMrDiff {
  old_path: string;
  new_path: string;
  new_file?: boolean;
  renamed_file?: boolean;
  deleted_file?: boolean;
  diff?: string;
  generated_file?: boolean;
}

export async function getGitLabMrDiffs(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  mrIid: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMrDiffFile[]> {
  const encoded = encodeProject(projectIdOrPath);
  try {
    const res = await gitlabRequest<RawGitLabMrDiff[]>({
      baseUrl: instance.baseUrl,
      endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}/diffs?per_page=100`,
      token,
      authType,
      allowInsecureTls: instance.allowInsecureTls,
    });
    return res.data.map((d) => ({
      oldPath: d.old_path,
      newPath: d.new_path,
      newFile: Boolean(d.new_file),
      renamedFile: Boolean(d.renamed_file),
      deletedFile: Boolean(d.deleted_file),
      diff: d.diff ?? '',
      generatedFile: Boolean(d.generated_file),
    }));
  } catch {
    // Fallback for older GitLab instances that use /changes
    const res = await gitlabRequest<{ changes?: RawGitLabMrDiff[] }>({
      baseUrl: instance.baseUrl,
      endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}/changes`,
      token,
      authType,
      allowInsecureTls: instance.allowInsecureTls,
    });
    return (res.data.changes ?? []).map((d) => ({
      oldPath: d.old_path,
      newPath: d.new_path,
      newFile: Boolean(d.new_file),
      renamedFile: Boolean(d.renamed_file),
      deletedFile: Boolean(d.deleted_file),
      diff: d.diff ?? '',
      generatedFile: Boolean(d.generated_file),
    }));
  }
}

interface RawGitLabNote {
  id: number;
  body: string;
  system?: boolean;
  resolvable?: boolean;
  resolved?: boolean;
  resolved_by?: RawGitLabUserRef | null;
  author?: RawGitLabUserRef;
  created_at: string;
  updated_at: string;
  type?: string | null;
  position?: {
    base_sha?: string;
    start_sha?: string;
    head_sha?: string;
    position_type?: string;
    old_path?: string;
    new_path?: string;
    old_line?: number | null;
    new_line?: number | null;
  } | null;
}

interface RawGitLabDiscussion {
  id: string;
  individual_note?: boolean;
  notes?: RawGitLabNote[];
}

function mapNote(n: RawGitLabNote): GitLabMrNote {
  return {
    id: n.id,
    body: n.body ?? '',
    system: Boolean(n.system),
    resolvable: Boolean(n.resolvable),
    resolved: Boolean(n.resolved),
    resolvedBy: n.resolved_by ? mapUserRef(n.resolved_by) : null,
    author: mapUserRef(n.author),
    createdAt: n.created_at,
    updatedAt: n.updated_at,
    type: n.type ?? null,
    position: n.position
      ? {
          baseSha: n.position.base_sha,
          startSha: n.position.start_sha,
          headSha: n.position.head_sha,
          positionType: n.position.position_type,
          oldPath: n.position.old_path,
          newPath: n.position.new_path,
          oldLine: n.position.old_line ?? null,
          newLine: n.position.new_line ?? null,
        }
      : null,
  };
}

function mapDiscussion(d: RawGitLabDiscussion): GitLabMrDiscussion {
  return {
    id: d.id,
    individualNote: Boolean(d.individual_note),
    notes: (d.notes ?? []).map(mapNote),
  };
}

export async function getGitLabMrDiscussions(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  mrIid: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMrDiscussion[]> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabDiscussion[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}/discussions?per_page=100`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map(mapDiscussion);
}

interface RawGitLabMrCommit {
  id: string;
  short_id: string;
  title: string;
  message: string;
  author_name: string;
  author_email: string;
  created_at: string;
  web_url?: string;
}

export async function getGitLabMrCommits(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  mrIid: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMrCommit[]> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabMrCommit[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}/commits?per_page=100`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map((c) => ({
    id: c.id,
    shortId: c.short_id,
    title: c.title,
    message: c.message,
    authorName: c.author_name,
    authorEmail: c.author_email,
    createdAt: c.created_at,
    webUrl: c.web_url,
  }));
}

export async function getGitLabMrPipelines(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  mrIid: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPipeline[]> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabPipeline[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}/pipelines?per_page=30`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map(mapPipeline);
}

interface RawGitLabApprovals {
  approved?: boolean;
  approvals_required?: number;
  approvals_left?: number;
  approved_by?: Array<{ user?: RawGitLabUserRef }>;
}

function mapApprovals(a: RawGitLabApprovals): GitLabMrApprovals {
  return {
    approved: Boolean(a.approved),
    approvalsRequired: a.approvals_required ?? 0,
    approvalsLeft: a.approvals_left ?? 0,
    approvedBy: (a.approved_by ?? [])
      .map((entry) => entry.user)
      .filter((u): u is RawGitLabUserRef => Boolean(u))
      .map(mapUserRef),
    supported: true,
  };
}

export async function getGitLabMrApprovals(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  mrIid: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMrApprovals> {
  const encoded = encodeProject(projectIdOrPath);
  try {
    const res = await gitlabRequest<RawGitLabApprovals>({
      baseUrl: instance.baseUrl,
      endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}/approvals`,
      token,
      authType,
      allowInsecureTls: instance.allowInsecureTls,
    });
    return mapApprovals(res.data);
  } catch {
    return {
      approved: false,
      approvalsRequired: 0,
      approvalsLeft: 0,
      approvedBy: [],
      supported: false,
    };
  }
}

export async function approveGitLabMergeRequest(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  mrIid: number,
  approve: boolean,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMrApprovals> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabApprovals>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}/${approve ? 'approve' : 'unapprove'}`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return mapApprovals(res.data);
}

export async function mergeGitLabMergeRequest(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  mrIid: number,
  options: {
    squash?: boolean;
    shouldRemoveSourceBranch?: boolean;
    mergeWhenPipelineSucceeds?: boolean;
    mergeCommitMessage?: string;
    squashCommitMessage?: string;
  },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMergeRequest> {
  const encoded = encodeProject(projectIdOrPath);
  const body: Record<string, unknown> = {};
  if (options.squash !== undefined) body.squash = options.squash;
  if (options.shouldRemoveSourceBranch !== undefined) {
    body.should_remove_source_branch = options.shouldRemoveSourceBranch;
  }
  if (options.mergeWhenPipelineSucceeds !== undefined) {
    body.merge_when_pipeline_succeeds = options.mergeWhenPipelineSucceeds;
  }
  if (options.mergeCommitMessage?.trim()) {
    body.merge_commit_message = options.mergeCommitMessage.trim();
  }
  if (options.squashCommitMessage?.trim()) {
    body.squash_commit_message = options.squashCommitMessage.trim();
  }

  const res = await gitlabRequest<RawGitLabMR>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}/merge`,
    method: 'PUT',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body,
  });
  return mapMergeRequest(res.data);
}

export async function updateGitLabMergeRequest(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  mrIid: number,
  patch: {
    title?: string;
    description?: string;
    stateEvent?: 'close' | 'reopen';
    labels?: string;
  },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMergeRequest> {
  const encoded = encodeProject(projectIdOrPath);
  const body: Record<string, unknown> = {};
  if (patch.title !== undefined) body.title = patch.title;
  if (patch.description !== undefined) body.description = patch.description;
  if (patch.stateEvent !== undefined) body.state_event = patch.stateEvent;
  if (patch.labels !== undefined) body.labels = patch.labels;

  const res = await gitlabRequest<RawGitLabMR>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}`,
    method: 'PUT',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body,
  });
  return mapMergeRequest(res.data);
}

export async function createGitLabMrDiscussion(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  mrIid: number,
  input: {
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
  },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMrDiscussion> {
  const encoded = encodeProject(projectIdOrPath);
  const payload: Record<string, unknown> = {
    body: input.body,
  };
  if (input.position) {
    const pos: Record<string, unknown> = {
      position_type: 'text',
      base_sha: input.position.baseSha,
      start_sha: input.position.startSha,
      head_sha: input.position.headSha,
      old_path: input.position.oldPath,
      new_path: input.position.newPath,
    };
    if (input.position.oldLine !== undefined) pos.old_line = input.position.oldLine;
    if (input.position.newLine !== undefined) pos.new_line = input.position.newLine;
    payload.position = pos;
  }

  const res = await gitlabRequest<RawGitLabDiscussion>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}/discussions`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body: payload,
  });
  return mapDiscussion(res.data);
}

export async function replyGitLabMrDiscussion(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  mrIid: number,
  discussionId: string,
  body: string,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMrNote> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabNote>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}/discussions/${encodeURIComponent(discussionId)}/notes`,
    method: 'POST',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body: { body },
  });
  return mapNote(res.data);
}

export async function resolveGitLabMrDiscussion(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  mrIid: number,
  discussionId: string,
  resolved: boolean,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabMrDiscussion> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabDiscussion>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/merge_requests/${mrIid}/discussions/${encodeURIComponent(discussionId)}`,
    method: 'PUT',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
    body: { resolved },
  });
  return mapDiscussion(res.data);
}

// --- Container Registry & Package Registry ---

interface RawContainerRepo {
  id: number;
  name: string;
  path: string;
  location: string;
  project_id: number;
  created_at: string;
  tags_count?: number;
}

interface RawContainerTag {
  name: string;
  path: string;
  location: string;
  revision?: string;
  short_revision?: string;
  digest?: string;
  total_size?: number;
  created_at?: string;
}

export async function listContainerRepositories(
  instance: GitLabInstance,
  token: string,
  target: { projectIdOrPath?: string | number; groupId?: number },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabContainerRepository[]> {
  const endpoint =
    target.projectIdOrPath !== undefined && String(target.projectIdOrPath).trim() !== ''
      ? `/api/v4/projects/${encodeProject(target.projectIdOrPath)}/registry/repositories?tags_count=true&per_page=100`
      : target.groupId !== undefined
        ? `/api/v4/groups/${target.groupId}/registry/repositories?tags_count=true&per_page=100`
        : '';

  if (!endpoint) return [];

  const res = await gitlabRequest<RawContainerRepo[]>({
    baseUrl: instance.baseUrl,
    endpoint,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map((r) => ({
    id: r.id,
    name: r.name,
    path: r.path,
    location: r.location,
    projectId: r.project_id,
    createdAt: r.created_at,
    tagsCount: r.tags_count,
  }));
}

function mapContainerTag(t: RawContainerTag): GitLabContainerTag {
  return {
    name: t.name,
    path: t.path,
    location: t.location,
    revision: t.revision,
    shortRevision: t.short_revision,
    digest: t.digest,
    totalSize: t.total_size,
    createdAt: t.created_at,
  };
}

export async function listContainerTags(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  repositoryId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabContainerTag[]> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawContainerTag[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/registry/repositories/${repositoryId}/tags?per_page=100`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map(mapContainerTag);
}

export async function getContainerTagDetail(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  repositoryId: number,
  tagName: string,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabContainerTag> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawContainerTag>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/registry/repositories/${repositoryId}/tags/${encodeURIComponent(tagName)}`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return mapContainerTag(res.data);
}

export async function deleteContainerTag(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  repositoryId: number,
  tagName: string,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<void> {
  const encoded = encodeProject(projectIdOrPath);
  await gitlabRequest({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/registry/repositories/${repositoryId}/tags/${encodeURIComponent(tagName)}`,
    method: 'DELETE',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
}

export async function deleteContainerRepository(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  repositoryId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<void> {
  const encoded = encodeProject(projectIdOrPath);
  await gitlabRequest({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/registry/repositories/${repositoryId}`,
    method: 'DELETE',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
}

interface RawGitLabPackage {
  id: number;
  name: string;
  version: string;
  package_type: string;
  status?: string;
  created_at: string;
  project_id?: number;
  _links?: { web_path?: string };
  tags?: Array<{ name?: string } | string>;
  pipeline?: { ref?: string; sha?: string } | null;
}

interface RawGitLabPackageFile {
  id: number;
  package_id: number;
  file_name: string;
  size: number;
  file_sha256?: string | null;
  file_md5?: string | null;
  created_at: string;
}

export async function listPackages(
  instance: GitLabInstance,
  token: string,
  target: {
    projectIdOrPath?: string | number;
    groupId?: number;
    packageType?: string;
    packageName?: string;
  },
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPackage[]> {
  const params = new URLSearchParams({
    per_page: '100',
    order_by: 'created_at',
    sort: 'desc',
  });
  if (target.packageType && target.packageType !== 'all') {
    params.set('package_type', target.packageType);
  }
  if (target.packageName?.trim()) {
    params.set('package_name', target.packageName.trim());
  }

  const base =
    target.projectIdOrPath !== undefined && String(target.projectIdOrPath).trim() !== ''
      ? `/api/v4/projects/${encodeProject(target.projectIdOrPath)}/packages`
      : target.groupId !== undefined
        ? `/api/v4/groups/${target.groupId}/packages`
        : '';

  if (!base) return [];

  const res = await gitlabRequest<RawGitLabPackage[]>({
    baseUrl: instance.baseUrl,
    endpoint: `${base}?${params.toString()}`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });

  const cleanBaseUrl = instance.baseUrl.replace(/\/+$/, '');
  return res.data.map((p) => ({
    id: p.id,
    name: p.name,
    version: p.version,
    packageType: p.package_type,
    status: p.status,
    createdAt: p.created_at,
    projectId: p.project_id,
    webUrl: p._links?.web_path ? `${cleanBaseUrl}${p._links.web_path}` : undefined,
    tags: (p.tags ?? [])
      .map((t) => (typeof t === 'string' ? t : t.name || ''))
      .filter(Boolean),
    pipelineRef: p.pipeline?.ref,
    pipelineSha: p.pipeline?.sha,
  }));
}

export async function listPackageFiles(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  packageId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<GitLabPackageFile[]> {
  const encoded = encodeProject(projectIdOrPath);
  const res = await gitlabRequest<RawGitLabPackageFile[]>({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/packages/${packageId}/package_files?per_page=100`,
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
  return res.data.map((f) => ({
    id: f.id,
    packageId: f.package_id,
    fileName: f.file_name,
    size: f.size,
    fileSha256: f.file_sha256 ?? null,
    fileMd5: f.file_md5 ?? null,
    createdAt: f.created_at,
  }));
}

export async function deletePackage(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  packageId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<void> {
  const encoded = encodeProject(projectIdOrPath);
  await gitlabRequest({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/packages/${packageId}`,
    method: 'DELETE',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
}

export async function deletePackageFile(
  instance: GitLabInstance,
  token: string,
  projectIdOrPath: string | number,
  packageId: number,
  packageFileId: number,
  authType: 'pat' | 'oauth' = 'pat'
): Promise<void> {
  const encoded = encodeProject(projectIdOrPath);
  await gitlabRequest({
    baseUrl: instance.baseUrl,
    endpoint: `/api/v4/projects/${encoded}/packages/${packageId}/package_files/${packageFileId}`,
    method: 'DELETE',
    token,
    authType,
    allowInsecureTls: instance.allowInsecureTls,
  });
}
