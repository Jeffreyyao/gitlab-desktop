import http from 'http';
import https from 'https';
import type {
  ExternalRegistry,
  ExternalRegistryRepo,
  ExternalRegistryTag,
} from '../types';

export interface RegistryCredentials {
  username?: string;
  password?: string;
}

interface RawHttpRes {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

const MANIFEST_ACCEPT = [
  'application/vnd.docker.distribution.manifest.v2+json',
  'application/vnd.oci.image.manifest.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.v1+prettyjws',
  'application/json',
].join(', ');

function rawRequest(opts: {
  url: string;
  method?: 'GET' | 'HEAD' | 'DELETE';
  headers?: Record<string, string>;
  allowInsecureTls?: boolean;
  timeoutMs?: number;
}): Promise<RawHttpRes> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(opts.url);
    const isHttps = parsed.protocol === 'https:';
    const agent = isHttps
      ? new https.Agent({ rejectUnauthorized: !opts.allowInsecureTls })
      : undefined;

    const req = (isHttps ? https : http).request(
      parsed,
      {
        method: opts.method ?? 'GET',
        headers: {
          'User-Agent': 'GitLab-Desktop/1.0',
          ...(opts.headers ?? {}),
        },
        agent,
        timeout: opts.timeoutMs ?? 15000,
      },
      (res) => {
        // Follow 301/302/307/308 redirects (common for registry blob downloads)
        const status = res.statusCode ?? 0;
        const loc = res.headers.location;
        if ([301, 302, 307, 308].includes(status) && loc) {
          res.resume();
          const nextUrl = new URL(loc, parsed).toString();
          const nextHeaders = { ...(opts.headers ?? {}) };
          // Strip Authorization header when redirecting cross-origin (e.g. to S3/GCS)
          if (new URL(nextUrl).origin !== parsed.origin) {
            delete nextHeaders.Authorization;
          }
          void rawRequest({ ...opts, url: nextUrl, headers: nextHeaders }).then(resolve, reject);
          return;
        }

        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          resolve({
            status,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );

    req.on('timeout', () => req.destroy(new Error('Request to registry timed out')));
    req.on('error', (err) => reject(new Error(`Failed to reach ${parsed.origin}: ${err.message}`)));
    req.end();
  });
}

function buildBasicHeader(creds?: RegistryCredentials): string | undefined {
  if (!creds?.username && !creds?.password) return undefined;
  const token = Buffer.from(`${creds.username ?? ''}:${creds.password ?? ''}`, 'utf8').toString(
    'base64'
  );
  return `Basic ${token}`;
}

export interface WwwAuthChallenge {
  scheme: string;
  params: Record<string, string>;
}

/**
 * Parses an HTTP WWW-Authenticate header, e.g.:
 * `Bearer realm="https://auth.example.com/token",service="registry.example.com",scope="repository:app/web:pull"`
 */
export function parseWwwAuthenticate(header: string): WwwAuthChallenge | null {
  const trimmed = header.trim();
  if (!trimmed) return null;
  const firstSpace = trimmed.indexOf(' ');
  const scheme = (firstSpace === -1 ? trimmed : trimmed.slice(0, firstSpace)).toLowerCase();
  const rest = firstSpace === -1 ? '' : trimmed.slice(firstSpace + 1);
  const params: Record<string, string> = {};

  const re = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|([^,\s]*))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rest)) !== null) {
    params[m[1].toLowerCase()] = m[2] !== undefined ? m[2] : (m[3] ?? '');
  }
  return { scheme, params };
}

/**
 * Computes total image size in bytes from a Docker/OCI manifest JSON object.
 */
export function computeManifestSize(manifest: Record<string, unknown>): number | undefined {
  const layers = manifest.layers as Array<{ size?: number }> | undefined;
  const config = manifest.config as { size?: number } | undefined;
  if (Array.isArray(layers) && layers.length > 0) {
    const layersSum = layers.reduce(
      (acc, l) => acc + (typeof l.size === 'number' ? l.size : 0),
      0
    );
    const configSize = typeof config?.size === 'number' ? config.size : 0;
    return layersSum + configSize;
  }
  const manifests = manifest.manifests as Array<{ size?: number }> | undefined;
  if (Array.isArray(manifests) && manifests.length > 0) {
    return manifests.reduce((acc, m) => acc + (typeof m.size === 'number' ? m.size : 0), 0);
  }
  return undefined;
}

async function fetchBearerToken(
  challenge: WwwAuthChallenge,
  creds?: RegistryCredentials,
  allowInsecureTls?: boolean
): Promise<string | null> {
  const realm = challenge.params.realm;
  if (!realm) return null;

  const url = new URL(realm);
  if (challenge.params.service) url.searchParams.set('service', challenge.params.service);
  if (challenge.params.scope) url.searchParams.set('scope', challenge.params.scope);
  if (creds?.username) url.searchParams.set('account', creds.username);

  const headers: Record<string, string> = { Accept: 'application/json' };
  const basic = buildBasicHeader(creds);
  if (basic) headers.Authorization = basic;

  const res = await rawRequest({
    url: url.toString(),
    headers,
    allowInsecureTls,
  });
  if (res.status < 200 || res.status >= 300) return null;

  try {
    const data = JSON.parse(res.body) as { token?: string; access_token?: string };
    return data.token || data.access_token || null;
  } catch {
    return null;
  }
}

/**
 * Performs an authenticated Docker/OCI Registry v2 request, automatically handling
 * 401 `WWW-Authenticate: Bearer` token exchange and Basic auth fallback.
 */
async function ociRequest(opts: {
  baseUrl: string;
  endpoint: string;
  method?: 'GET' | 'HEAD' | 'DELETE';
  accept?: string;
  creds?: RegistryCredentials;
  allowInsecureTls?: boolean;
}): Promise<RawHttpRes> {
  const cleanBase = opts.baseUrl.replace(/\/+$/, '');
  const url = `${cleanBase}${opts.endpoint}`;
  const baseHeaders: Record<string, string> = {
    Accept: opts.accept ?? 'application/json',
  };

  // First try without auth or with Basic auth? Try unauth first if Bearer is likely,
  // or attach Basic right away if credentials are provided — if server returns 401 Bearer, exchange token!
  const basic = buildBasicHeader(opts.creds);
  const firstHeaders = { ...baseHeaders };
  if (basic) firstHeaders.Authorization = basic;

  const firstRes = await rawRequest({
    url,
    method: opts.method,
    headers: firstHeaders,
    allowInsecureTls: opts.allowInsecureTls,
  });

  if (firstRes.status !== 401) {
    return firstRes;
  }

  const wwwAuth =
    typeof firstRes.headers['www-authenticate'] === 'string'
      ? firstRes.headers['www-authenticate']
      : Array.isArray(firstRes.headers['www-authenticate'])
        ? firstRes.headers['www-authenticate'][0]
        : '';

  const challenge = wwwAuth ? parseWwwAuthenticate(wwwAuth) : null;
  if (challenge?.scheme === 'bearer') {
    const token = await fetchBearerToken(challenge, opts.creds, opts.allowInsecureTls);
    if (token) {
      return rawRequest({
        url,
        method: opts.method,
        headers: {
          ...baseHeaders,
          Authorization: `Bearer ${token}`,
        },
        allowInsecureTls: opts.allowInsecureTls,
      });
    }
  }

  return firstRes;
}

async function harborRequest<T>(opts: {
  baseUrl: string;
  endpoint: string;
  method?: 'GET' | 'DELETE';
  creds?: RegistryCredentials;
  allowInsecureTls?: boolean;
}): Promise<{ ok: boolean; status: number; data: T | null; error?: string }> {
  const cleanBase = opts.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = { Accept: 'application/json' };
  const basic = buildBasicHeader(opts.creds);
  if (basic) headers.Authorization = basic;

  const res = await rawRequest({
    url: `${cleanBase}${opts.endpoint}`,
    method: opts.method ?? 'GET',
    headers,
    allowInsecureTls: opts.allowInsecureTls,
  });

  if (res.status >= 200 && res.status < 300) {
    if (!res.body.trim()) return { ok: true, status: res.status, data: null };
    try {
      return { ok: true, status: res.status, data: JSON.parse(res.body) as T };
    } catch {
      return { ok: true, status: res.status, data: null };
    }
  }
  return {
    ok: false,
    status: res.status,
    data: null,
    error: `HTTP ${res.status}: ${res.body.slice(0, 180)}`,
  };
}

async function detectHarbor(
  baseUrl: string,
  creds?: RegistryCredentials,
  allowInsecureTls?: boolean
): Promise<{ isHarbor: boolean; version?: string }> {
  try {
    const res = await harborRequest<{ harbor_version?: string; registry_url?: string }>({
      baseUrl,
      endpoint: '/api/v2.0/systeminfo',
      creds,
      allowInsecureTls,
    });
    if (res.ok && res.data && (res.data.harbor_version || res.data.registry_url)) {
      return { isHarbor: true, version: res.data.harbor_version };
    }
  } catch {
    // Not Harbor
  }
  return { isHarbor: false };
}

export async function testExternalRegistryConnection(input: {
  baseUrl: string;
  kind?: 'auto' | 'docker-v2' | 'harbor';
  username?: string;
  password?: string;
  allowInsecureTls?: boolean;
}): Promise<{ detectedKind: 'harbor' | 'docker-v2'; message: string }> {
  const cleanBase = input.baseUrl.replace(/\/+$/, '');
  const creds: RegistryCredentials | undefined =
    input.username || input.password
      ? { username: input.username, password: input.password }
      : undefined;

  if (input.kind === 'harbor' || input.kind === 'auto' || !input.kind) {
    const harbor = await detectHarbor(cleanBase, creds, input.allowInsecureTls);
    if (harbor.isHarbor) {
      // Also verify credentials if provided via /api/v2.0/projects?page_size=1
      const projRes = await harborRequest<unknown[]>({
        baseUrl: cleanBase,
        endpoint: '/api/v2.0/projects?page_size=1',
        creds,
        allowInsecureTls: input.allowInsecureTls,
      });
      if (!projRes.ok && projRes.status === 401) {
        throw new Error('Harbor registry reached, but authentication failed (HTTP 401).');
      }
      return {
        detectedKind: 'harbor',
        message: harbor.version
          ? `Connected to Harbor ${harbor.version}`
          : 'Connected to Harbor API v2.0',
      };
    }
    if (input.kind === 'harbor') {
      throw new Error('Could not reach Harbor API v2.0 at /api/v2.0/systeminfo.');
    }
  }

  // Test standard Docker / OCI Registry v2 (/v2/)
  const v2Res = await ociRequest({
    baseUrl: cleanBase,
    endpoint: '/v2/',
    creds,
    allowInsecureTls: input.allowInsecureTls,
  });

  if (v2Res.status >= 200 && v2Res.status < 300) {
    return {
      detectedKind: 'docker-v2',
      message: 'Connected to Docker / OCI Distribution Registry v2',
    };
  }
  if (v2Res.status === 401 || v2Res.status === 403) {
    throw new Error(`Registry reached, but authentication failed (HTTP ${v2Res.status}).`);
  }
  throw new Error(`Registry check failed (HTTP ${v2Res.status}): ${v2Res.body.slice(0, 160)}`);
}

// --- List Repositories ---

interface RawHarborProject {
  project_id: number;
  name: string;
}

interface RawHarborRepo {
  id: number;
  name: string; // e.g. "tieai/ingestion"
  project_id: number;
  artifact_count?: number;
  pull_count?: number;
  update_time?: string;
}

async function listHarborRepos(
  registry: ExternalRegistry,
  creds?: RegistryCredentials
): Promise<ExternalRegistryRepo[]> {
  const projRes = await harborRequest<RawHarborProject[]>({
    baseUrl: registry.baseUrl,
    endpoint: '/api/v2.0/projects?page=1&page_size=100',
    creds,
    allowInsecureTls: registry.allowInsecureTls,
  });
  if (!projRes.ok || !Array.isArray(projRes.data)) {
    throw new Error(projRes.error || 'Failed to list Harbor projects');
  }

  const allRepos: ExternalRegistryRepo[] = [];
  await Promise.all(
    projRes.data.map(async (proj) => {
      const repoRes = await harborRequest<RawHarborRepo[]>({
        baseUrl: registry.baseUrl,
        endpoint: `/api/v2.0/projects/${encodeURIComponent(proj.name)}/repositories?page=1&page_size=100`,
        creds,
        allowInsecureTls: registry.allowInsecureTls,
      });
      if (repoRes.ok && Array.isArray(repoRes.data)) {
        for (const r of repoRes.data) {
          const shortName = r.name.startsWith(`${proj.name}/`)
            ? r.name.slice(proj.name.length + 1)
            : r.name;
          allRepos.push({
            name: shortName,
            fullPath: r.name,
            location: `${registry.host}/${r.name}`,
            projectName: proj.name,
            artifactCount: r.artifact_count,
            pullCount: r.pull_count,
            updatedAt: r.update_time,
            detectedKind: 'harbor',
          });
        }
      }
    })
  );

  return allRepos.sort((a, b) => a.fullPath.localeCompare(b.fullPath));
}

async function listDockerV2Repos(
  registry: ExternalRegistry,
  creds?: RegistryCredentials
): Promise<ExternalRegistryRepo[]> {
  const res = await ociRequest({
    baseUrl: registry.baseUrl,
    endpoint: '/v2/_catalog?n=200',
    creds,
    allowInsecureTls: registry.allowInsecureTls,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(
      `Registry catalog error (HTTP ${res.status}). Some registries disable /v2/_catalog or require credentials with catalog scope.`
    );
  }
  const parsed = JSON.parse(res.body) as { repositories?: string[] };
  const names = parsed.repositories ?? [];
  return names
    .sort((a, b) => a.localeCompare(b))
    .map((fullPath) => {
      const parts = fullPath.split('/');
      return {
        name: parts[parts.length - 1] || fullPath,
        fullPath,
        location: `${registry.host}/${fullPath}`,
        projectName: parts.length > 1 ? parts.slice(0, -1).join('/') : undefined,
        detectedKind: 'docker-v2' as const,
      };
    });
}

export async function listExternalRegistryRepositories(
  registry: ExternalRegistry,
  creds?: RegistryCredentials
): Promise<ExternalRegistryRepo[]> {
  if (registry.kind === 'harbor') {
    return listHarborRepos(registry, creds);
  }
  if (registry.kind === 'auto') {
    const harbor = await detectHarbor(registry.baseUrl, creds, registry.allowInsecureTls);
    if (harbor.isHarbor) {
      return listHarborRepos(registry, creds);
    }
  }
  return listDockerV2Repos(registry, creds);
}

// --- List Tags ---

interface RawHarborArtifact {
  digest?: string;
  size?: number;
  push_time?: string;
  media_type?: string;
  extra_attrs?: {
    architecture?: string;
    os?: string;
    created?: string;
  };
  tags?: Array<{ name: string; push_time?: string }>;
}

async function listHarborTags(
  registry: ExternalRegistry,
  repoFullPath: string,
  creds?: RegistryCredentials
): Promise<ExternalRegistryTag[]> {
  const slashIdx = repoFullPath.indexOf('/');
  if (slashIdx === -1) return [];
  const projectName = repoFullPath.slice(0, slashIdx);
  const repoName = repoFullPath.slice(slashIdx + 1);
  // Harbor v2 requires double URL encoding when repoName contains "/"
  const encodedRepo = encodeURIComponent(encodeURIComponent(repoName));

  const res = await harborRequest<RawHarborArtifact[]>({
    baseUrl: registry.baseUrl,
    endpoint: `/api/v2.0/projects/${encodeURIComponent(projectName)}/repositories/${encodedRepo}/artifacts?page=1&page_size=100&with_tag=true`,
    creds,
    allowInsecureTls: registry.allowInsecureTls,
  });
  if (!res.ok || !Array.isArray(res.data)) {
    throw new Error(res.error || 'Failed to list Harbor artifacts');
  }

  const tags: ExternalRegistryTag[] = [];
  for (const art of res.data) {
    if (art.tags && art.tags.length > 0) {
      for (const t of art.tags) {
        tags.push({
          name: t.name,
          location: `${registry.host}/${repoFullPath}:${t.name}`,
          digest: art.digest,
          mediaType: art.media_type,
          totalSize: art.size,
          architecture: art.extra_attrs?.architecture,
          os: art.extra_attrs?.os,
          createdAt: art.extra_attrs?.created,
          pushedAt: t.push_time ?? art.push_time,
          projectName,
          repoName,
        });
      }
    }
  }
  return tags;
}

export async function listExternalRegistryTags(
  registry: ExternalRegistry,
  repoFullPath: string,
  detectedKind?: 'harbor' | 'docker-v2',
  creds?: RegistryCredentials
): Promise<ExternalRegistryTag[]> {
  if (detectedKind === 'harbor' || registry.kind === 'harbor') {
    try {
      return await listHarborTags(registry, repoFullPath, creds);
    } catch {
      if (registry.kind === 'harbor') throw new Error('Failed to list Harbor tags');
    }
  }

  const res = await ociRequest({
    baseUrl: registry.baseUrl,
    endpoint: `/v2/${repoFullPath}/tags/list`,
    creds,
    allowInsecureTls: registry.allowInsecureTls,
  });
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Failed to list tags (HTTP ${res.status})`);
  }
  const parsed = JSON.parse(res.body) as { tags?: string[] | null };
  return (parsed.tags ?? []).map((name) => ({
    name,
    location: `${registry.host}/${repoFullPath}:${name}`,
  }));
}

export async function getExternalRegistryTagDetail(
  registry: ExternalRegistry,
  repoFullPath: string,
  tagName: string,
  creds?: RegistryCredentials
): Promise<ExternalRegistryTag> {
  const res = await ociRequest({
    baseUrl: registry.baseUrl,
    endpoint: `/v2/${repoFullPath}/manifests/${encodeURIComponent(tagName)}`,
    accept: MANIFEST_ACCEPT,
    creds,
    allowInsecureTls: registry.allowInsecureTls,
  });

  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Failed to inspect manifest (HTTP ${res.status})`);
  }

  const digest =
    typeof res.headers['docker-content-digest'] === 'string'
      ? res.headers['docker-content-digest']
      : undefined;

  let mediaType: string | undefined;
  let totalSize: number | undefined;
  let architecture: string | undefined;
  let os: string | undefined;
  let createdAt: string | undefined;

  try {
    const manifest = JSON.parse(res.body) as Record<string, unknown>;
    mediaType = typeof manifest.mediaType === 'string' ? manifest.mediaType : undefined;
    totalSize = computeManifestSize(manifest);

    // If single-arch manifest has a config digest, fetch config blob for os/arch/created
    const configDigest = (manifest.config as { digest?: string } | undefined)?.digest;
    if (configDigest) {
      const blobRes = await ociRequest({
        baseUrl: registry.baseUrl,
        endpoint: `/v2/${repoFullPath}/blobs/${encodeURIComponent(configDigest)}`,
        creds,
        allowInsecureTls: registry.allowInsecureTls,
      });
      if (blobRes.status >= 200 && blobRes.status < 300) {
        try {
          const cfg = JSON.parse(blobRes.body) as {
            architecture?: string;
            os?: string;
            created?: string;
          };
          architecture = cfg.architecture;
          os = cfg.os;
          createdAt = cfg.created;
        } catch {
          // ignore non-json config
        }
      }
    }
  } catch {
    // ignore parse failure
  }

  return {
    name: tagName,
    location: `${registry.host}/${repoFullPath}:${tagName}`,
    digest,
    mediaType,
    totalSize,
    architecture,
    os,
    createdAt,
  };
}

export async function deleteExternalRegistryTag(
  registry: ExternalRegistry,
  repoFullPath: string,
  tagName: string,
  digest?: string,
  detectedKind?: 'harbor' | 'docker-v2',
  creds?: RegistryCredentials
): Promise<void> {
  if ((detectedKind === 'harbor' || registry.kind === 'harbor') && digest) {
    const slashIdx = repoFullPath.indexOf('/');
    if (slashIdx > 0) {
      const projectName = repoFullPath.slice(0, slashIdx);
      const repoName = repoFullPath.slice(slashIdx + 1);
      const encodedRepo = encodeURIComponent(encodeURIComponent(repoName));
      const delRes = await harborRequest({
        baseUrl: registry.baseUrl,
        endpoint: `/api/v2.0/projects/${encodeURIComponent(projectName)}/repositories/${encodedRepo}/artifacts/${encodeURIComponent(digest)}/tags/${encodeURIComponent(tagName)}`,
        method: 'DELETE',
        creds,
        allowInsecureTls: registry.allowInsecureTls,
      });
      if (delRes.ok) return;
      throw new Error(delRes.error || 'Failed to delete Harbor tag');
    }
  }

  let targetDigest = digest;
  if (!targetDigest) {
    const detail = await getExternalRegistryTagDetail(registry, repoFullPath, tagName, creds);
    targetDigest = detail.digest;
  }
  if (!targetDigest) {
    throw new Error('Could not resolve manifest digest required for deletion.');
  }

  const delRes = await ociRequest({
    baseUrl: registry.baseUrl,
    endpoint: `/v2/${repoFullPath}/manifests/${encodeURIComponent(targetDigest)}`,
    method: 'DELETE',
    accept: MANIFEST_ACCEPT,
    creds,
    allowInsecureTls: registry.allowInsecureTls,
  });

  if (delRes.status < 200 || delRes.status >= 300) {
    throw new Error(
      `Registry rejected tag deletion (HTTP ${delRes.status}). Ensure deletion is enabled on the registry server.`
    );
  }
}
