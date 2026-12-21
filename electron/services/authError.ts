export type AuthExpiredCode = 'AUTH_EXPIRED';

export class AuthExpiredError extends Error {
  readonly code: AuthExpiredCode = 'AUTH_EXPIRED';
  readonly reason: string;
  readonly detail?: string;
  readonly statusCode?: number;

  constructor(
    reason: string,
    options?: {
      detail?: string;
      statusCode?: number;
    }
  ) {
    super(reason);
    this.name = 'AuthExpiredError';
    this.reason = reason;
    this.detail = options?.detail;
    this.statusCode = options?.statusCode;
  }
}

export class GitLabApiError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly isAuthExpired: boolean;

  constructor(status: number, detail: string, isAuthExpired: boolean) {
    super(`GitLab API error (${status}): ${detail}`);
    this.name = 'GitLabApiError';
    this.status = status;
    this.detail = detail;
    this.isAuthExpired = isAuthExpired;
  }
}

export class OAuthTokenError extends Error {
  readonly status: number;
  readonly oauthError?: string;
  readonly detail: string;
  readonly isGrantRejected: boolean;

  constructor(status: number, detail: string, oauthError?: string) {
    super(`OAuth token exchange failed (${status}): ${detail}`);
    this.name = 'OAuthTokenError';
    this.status = status;
    this.oauthError = oauthError;
    this.detail = detail;
    const lowerErr = (oauthError || '').toLowerCase();
    const lowerDetail = detail.toLowerCase();
    this.isGrantRejected =
      status === 400 ||
      status === 401 ||
      lowerErr === 'invalid_grant' ||
      lowerErr === 'invalid_token' ||
      lowerErr === 'unauthorized_client' ||
      lowerDetail.includes('invalid_grant') ||
      lowerDetail.includes('invalid_token') ||
      lowerDetail.includes('token is expired') ||
      lowerDetail.includes('token was revoked') ||
      lowerDetail.includes('revoked');
  }
}

export interface DetectedAuthExpired {
  expired: boolean;
  reason: string;
  detail: string;
}

const API_EXPIRED_PATTERNS: RegExp[] = [
  /GitLab API error \(401\)/i,
  /\b401\s+Unauthorized\b/i,
  /\binvalid_token\b/i,
  /\btoken (?:is|has) expired\b/i,
  /\btoken (?:is|was|has been) revoked\b/i,
  /OAuth session expired/i,
  /OAuth Client ID missing on instance/i,
  /OAuth token exchange failed \((?:400|401)\).*?(?:invalid_grant|invalid_token|revoked|expired|unauthorized)/i,
  /Stored credential could not be decrypted/i,
  /Account credentials (?:not found|missing)/i,
];

const GIT_REMOTE_EXPIRED_PATTERNS: RegExp[] = [
  /HTTP Basic:\s*Access denied/i,
  /Authentication failed for ['"]?https?:\/\//i,
  /The requested URL returned error:\s*401\b/i,
  /returned error:\s*401\b/i,
  /Your personal access token has expired/i,
  /Your OAuth token has expired/i,
  /remote:.*(?:invalid_token|token (?:is|has) expired|token (?:is|was) revoked)/i,
];

function classifyReason(rawMessage: string, detail?: string): string {
  const combined = `${rawMessage} ${detail ?? ''}`.toLowerCase();

  if (
    combined.includes('could not be decrypted') ||
    combined.includes('credentials not found') ||
    combined.includes('credentials missing')
  ) {
    return 'Stored login credentials are missing or could not be decrypted. Please sign in again.';
  }

  if (combined.includes('revoked')) {
    return 'Your GitLab access token was revoked. Please sign in again.';
  }

  if (
    combined.includes('oauth') ||
    combined.includes('invalid_grant') ||
    combined.includes('refresh token')
  ) {
    return 'Your GitLab OAuth session has expired and could not be automatically refreshed. Please sign in again.';
  }

  if (combined.includes('personal access token')) {
    return 'Your GitLab Personal Access Token has expired or is no longer valid. Please sign in again.';
  }

  return 'Your GitLab login session has expired. Please sign in again.';
}

/**
 * Determines whether an error thrown during an authenticated GitLab API or Git HTTPS
 * operation represents an expired, revoked, or missing login session.
 *
 * Intentionally excludes HTTP 403 Forbidden (permission errors), network/DNS/TLS errors,
 * and SSH publickey failures so those surface as normal errors instead of a re-login prompt.
 */
export function detectAuthExpiredError(
  err: unknown,
  options?: { isGitRemote?: boolean }
): DetectedAuthExpired {
  if (err instanceof AuthExpiredError) {
    return {
      expired: true,
      reason: err.reason,
      detail: err.detail || err.message,
    };
  }

  if (err instanceof GitLabApiError) {
    if (err.isAuthExpired) {
      return {
        expired: true,
        reason: classifyReason(err.message, err.detail),
        detail: err.detail || err.message,
      };
    }
    return { expired: false, reason: '', detail: err.message };
  }

  if (err instanceof OAuthTokenError) {
    if (err.isGrantRejected) {
      return {
        expired: true,
        reason: classifyReason(err.message, err.detail),
        detail: err.detail || err.message,
      };
    }
    return { expired: false, reason: '', detail: err.message };
  }

  const message = err instanceof Error ? err.message : String(err ?? '');
  if (!message) {
    return { expired: false, reason: '', detail: '' };
  }

  // Never treat SSH key errors as expired GitLab login sessions
  if (options?.isGitRemote && /Permission denied \(publickey/i.test(message)) {
    return { expired: false, reason: '', detail: message };
  }

  for (const pattern of API_EXPIRED_PATTERNS) {
    if (pattern.test(message)) {
      return {
        expired: true,
        reason: classifyReason(message),
        detail: message,
      };
    }
  }

  if (options?.isGitRemote) {
    for (const pattern of GIT_REMOTE_EXPIRED_PATTERNS) {
      if (pattern.test(message)) {
        return {
          expired: true,
          reason: classifyReason(message),
          detail: message,
        };
      }
    }
  }

  return { expired: false, reason: '', detail: message };
}
