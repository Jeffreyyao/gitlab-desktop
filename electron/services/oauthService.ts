import http from 'http';
import https from 'https';
import crypto from 'crypto';
import { shell } from 'electron';
import type { GitLabInstance } from '../types';
import type { AccountCredential, SecretStore } from '../store/secretStore';
import type { ConfigStore } from '../store/configStore';
import { AuthExpiredError, OAuthTokenError } from './authError';

export const OAUTH_REDIRECT_PORT = 42891;
export const OAUTH_REDIRECT_PATH = '/oauth/callback';
export const OAUTH_REDIRECT_URI = `http://127.0.0.1:${OAUTH_REDIRECT_PORT}${OAUTH_REDIRECT_PATH}`;
export const OAUTH_SCOPES = 'api read_user write_repository';

interface OAuthTokenResponse {
  access_token: string;
  token_type?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  created_at?: number;
  error?: string;
  error_description?: string;
}

let activeAuthCancel: (() => void) | null = null;
const inflightRefreshMap = new Map<string, Promise<AccountCredential>>();

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function postOAuthToken(
  instance: GitLabInstance,
  formParams: Record<string, string>
): Promise<OAuthTokenResponse> {
  return new Promise((resolve, reject) => {
    const cleanBase = instance.baseUrl.replace(/\/+$/, '');
    const fullUrl = new URL(`${cleanBase}/oauth/token`);
    const isHttps = fullUrl.protocol === 'https:';
    const body = new URLSearchParams(formParams).toString();

    const agent = isHttps
      ? new https.Agent({ rejectUnauthorized: !instance.allowInsecureTls })
      : undefined;

    const req = (isHttps ? https : http).request(
      fullUrl,
      {
        method: 'POST',
        agent,
        timeout: 15000,
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(body).toString(),
          Accept: 'application/json',
          'User-Agent': 'GitLab-Desktop/1.0',
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let parsed: OAuthTokenResponse = {} as OAuthTokenResponse;
          try {
            parsed = JSON.parse(text) as OAuthTokenResponse;
          } catch {
            // Non-JSON response
          }
          const status = res.statusCode ?? 0;
          if (status >= 200 && status < 300 && parsed.access_token) {
            resolve(parsed);
          } else {
            const detail =
              parsed.error_description || parsed.error || text.slice(0, 200) || `HTTP ${status}`;
            reject(new OAuthTokenError(status, detail, parsed.error));
          }
        });
      }
    );

    req.on('timeout', () => req.destroy(new Error('OAuth token request timed out')));
    req.on('error', (err) => reject(new Error(`Could not reach ${fullUrl.origin}: ${err.message}`)));
    req.write(body);
    req.end();
  });
}

function renderCallbackHtml(success: boolean, title: string, detail: string): string {
  const color = success ? '#108548' : '#e24329';
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${title} — GitLab Desktop</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #0d1117; color: #e6edf3; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
      .card { background: #161b22; border: 1px solid #30363d; border-radius: 12px; padding: 32px 36px; max-width: 440px; text-align: center; box-shadow: 0 20px 50px rgba(0,0,0,0.45); }
      .dot { width: 48px; height: 48px; border-radius: 999px; background: ${color}22; color: ${color}; display: inline-flex; align-items: center; justify-content: center; font-size: 24px; font-weight: bold; margin-bottom: 14px; }
      h1 { font-size: 18px; margin: 0 0 8px; }
      p { font-size: 13px; color: #8b949e; margin: 0; line-height: 1.5; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="dot">${success ? '✓' : '!'}</div>
      <h1>${title}</h1>
      <p>${detail}</p>
    </div>
  </body>
</html>`;
}

export function cancelOAuthLogin(): void {
  if (activeAuthCancel) {
    activeAuthCancel();
    activeAuthCancel = null;
  }
}

export async function startOAuthLogin(
  instance: GitLabInstance,
  clientId: string
): Promise<{ credential: AccountCredential; scopes: string[] }> {
  const trimmedClientId = clientId.trim();
  if (!trimmedClientId) {
    throw new Error('OAuth Application (Client) ID is required.');
  }

  // Cancel any previous in-flight browser sign-in
  cancelOAuthLogin();

  const state = crypto.randomBytes(24).toString('hex');
  const codeVerifier = base64UrlEncode(crypto.randomBytes(48));
  const codeChallenge = base64UrlEncode(crypto.createHash('sha256').update(codeVerifier).digest());

  const cleanBase = instance.baseUrl.replace(/\/+$/, '');
  const authorizeUrl = new URL(`${cleanBase}/oauth/authorize`);
  authorizeUrl.searchParams.set('client_id', trimmedClientId);
  authorizeUrl.searchParams.set('redirect_uri', OAUTH_REDIRECT_URI);
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('state', state);
  authorizeUrl.searchParams.set('scope', OAUTH_SCOPES);
  authorizeUrl.searchParams.set('code_challenge', codeChallenge);
  authorizeUrl.searchParams.set('code_challenge_method', 'S256');

  return new Promise((resolve, reject) => {
    let settled = false;
    let timeoutHandle: NodeJS.Timeout | null = null;

    const server = http.createServer(async (req, res) => {
      try {
        const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${OAUTH_REDIRECT_PORT}`);
        if (reqUrl.pathname !== OAUTH_REDIRECT_PATH) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }

        const returnedError = reqUrl.searchParams.get('error');
        const returnedDesc = reqUrl.searchParams.get('error_description');
        const returnedState = reqUrl.searchParams.get('state');
        const code = reqUrl.searchParams.get('code');

        if (returnedError) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackHtml(
              false,
              'Authorization Declined',
              returnedDesc || returnedError
            )
          );
          finishError(new Error(`GitLab OAuth error: ${returnedDesc || returnedError}`));
          return;
        }

        if (!code || returnedState !== state) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackHtml(
              false,
              'Invalid OAuth Callback',
              'Missing authorization code or state mismatch. Please try signing in again.'
            )
          );
          finishError(new Error('OAuth callback state mismatch or missing authorization code.'));
          return;
        }

        const tokenRes = await postOAuthToken(instance, {
          client_id: trimmedClientId,
          code,
          grant_type: 'authorization_code',
          redirect_uri: OAUTH_REDIRECT_URI,
          code_verifier: codeVerifier,
        });

        const expiresAt = tokenRes.expires_in
          ? Date.now() + tokenRes.expires_in * 1000
          : undefined;
        const scopes = tokenRes.scope ? tokenRes.scope.split(/\s+/).filter(Boolean) : [];

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          renderCallbackHtml(
            true,
            'Signed in to GitLab Desktop',
            `You have successfully authorized ${instance.host}. You can close this browser tab and return to GitLab Desktop.`
          )
        );

        finishSuccess({
          credential: {
            authType: 'oauth',
            accessToken: tokenRes.access_token,
            refreshToken: tokenRes.refresh_token,
            expiresAt,
            clientId: trimmedClientId,
          },
          scopes,
        });
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          renderCallbackHtml(
            false,
            'Sign-In Failed',
            err instanceof Error ? err.message : String(err)
          )
        );
        finishError(err instanceof Error ? err : new Error(String(err)));
      }
    });

    const cleanup = () => {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      if (activeAuthCancel === cancelFn) {
        activeAuthCancel = null;
      }
      try {
        server.close();
      } catch {
        // Ignore close errors
      }
    };

    const finishSuccess = (result: { credential: AccountCredential; scopes: string[] }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const finishError = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const cancelFn = () => {
      finishError(new Error('Browser sign-in was canceled.'));
    };
    activeAuthCancel = cancelFn;

    server.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        finishError(
          new Error(
            `Port ${OAUTH_REDIRECT_PORT} is already in use. Close any other OAuth login window and try again.`
          )
        );
      } else {
        finishError(new Error(`Could not start OAuth callback listener: ${err.message}`));
      }
    });

    server.listen(OAUTH_REDIRECT_PORT, '127.0.0.1', () => {
      timeoutHandle = setTimeout(() => {
        finishError(new Error('Browser sign-in timed out after 3 minutes. Please try again.'));
      }, 3 * 60 * 1000);

      void shell.openExternal(authorizeUrl.toString());
    });
  });
}

export async function refreshOAuthCredential(
  instance: GitLabInstance,
  cred: AccountCredential
): Promise<AccountCredential> {
  if (!cred.refreshToken) {
    throw new AuthExpiredError(
      'Your GitLab OAuth session has expired and no refresh token is available. Please sign in again.'
    );
  }
  const clientId = cred.clientId || instance.oauthClientId;
  if (!clientId) {
    throw new AuthExpiredError(
      'OAuth Client ID is missing on this GitLab instance. Please sign in again.'
    );
  }

  const tokenRes = await postOAuthToken(instance, {
    client_id: clientId,
    refresh_token: cred.refreshToken,
    grant_type: 'refresh_token',
    redirect_uri: OAUTH_REDIRECT_URI,
  });

  return {
    authType: 'oauth',
    accessToken: tokenRes.access_token,
    refreshToken: tokenRes.refresh_token ?? cred.refreshToken,
    expiresAt: tokenRes.expires_in ? Date.now() + tokenRes.expires_in * 1000 : undefined,
    clientId,
  };
}

/**
 * Returns a valid, refreshed credential for an account.
 * Deduplicates concurrent refreshes for the same account so rotating refresh tokens aren't consumed twice.
 */
export async function resolveValidCredential(
  configStore: ConfigStore,
  secretStore: SecretStore,
  accountId: string
): Promise<AccountCredential | null> {
  const cred = secretStore.getCredential(accountId);
  if (!cred) return null;

  if (cred.authType !== 'oauth' || !cred.refreshToken) {
    return cred;
  }

  // Refresh if token expires within 2 minutes
  const needsRefresh = !cred.expiresAt || Date.now() > cred.expiresAt - 120_000;
  if (!needsRefresh) {
    return cred;
  }

  const existing = inflightRefreshMap.get(accountId);
  if (existing) return existing;

  const account = configStore.getAccount(accountId);
  const instance = account ? configStore.getInstance(account.instanceId) : undefined;
  if (!instance) return cred;

  const promise = refreshOAuthCredential(instance, cred)
    .then((nextCred) => {
      secretStore.setCredential(accountId, nextCred);
      return nextCred;
    })
    .catch((err) => {
      // If the OAuth server explicitly rejected the refresh token (e.g. invalid_grant / revoked)
      // and the access token is already expired (or has no known expiry), surface session expiry
      // immediately instead of silently reusing a dead token.
      const isAlreadyExpired = !cred.expiresAt || Date.now() >= cred.expiresAt;
      if (isAlreadyExpired) {
        if (err instanceof AuthExpiredError) throw err;
        if (err instanceof OAuthTokenError && err.isGrantRejected) {
          throw new AuthExpiredError(
            'Your GitLab OAuth session has expired and could not be automatically refreshed. Please sign in again.',
            { detail: err.detail, statusCode: err.status }
          );
        }
      }
      // Fall back to existing token on transient offline/network/5xx errors
      return cred;
    })
    .finally(() => {
      inflightRefreshMap.delete(accountId);
    });

  inflightRefreshMap.set(accountId, promise);
  return promise;
}
