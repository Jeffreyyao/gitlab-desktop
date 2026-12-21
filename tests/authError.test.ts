import { describe, expect, it } from 'vitest';
import {
  AuthExpiredError,
  GitLabApiError,
  OAuthTokenError,
  detectAuthExpiredError,
} from '../electron/services/authError';

describe('detectAuthExpiredError', () => {
  it('detects AuthExpiredError instances directly', () => {
    const err = new AuthExpiredError('Session expired', { detail: 'invalid_token', statusCode: 401 });
    const res = detectAuthExpiredError(err);
    expect(res.expired).toBe(true);
    expect(res.reason).toBe('Session expired');
    expect(res.detail).toBe('invalid_token');
  });

  it('detects authenticated GitLab API 401 errors', () => {
    const err = new GitLabApiError(
      401,
      'invalid_token: Token is expired. You can either do re-authorization or token refresh.',
      true
    );
    const res = detectAuthExpiredError(err);
    expect(res.expired).toBe(true);
    expect(res.reason).toMatch(/session has expired/i);
  });

  it('detects revoked token errors with specific message', () => {
    const err = new GitLabApiError(401, 'invalid_token: Token was revoked.', true);
    const res = detectAuthExpiredError(err);
    expect(res.expired).toBe(true);
    expect(res.reason).toMatch(/revoked/i);
  });

  it('does NOT treat unauthenticated 401 or 403 Forbidden as expired session', () => {
    const unauth401 = new GitLabApiError(401, '401 Unauthorized', false);
    expect(detectAuthExpiredError(unauth401).expired).toBe(false);

    const forbidden403 = new GitLabApiError(403, '403 Forbidden', false);
    expect(detectAuthExpiredError(forbidden403).expired).toBe(false);

    const notFound404 = new GitLabApiError(404, '404 Project Not Found', false);
    expect(detectAuthExpiredError(notFound404).expired).toBe(false);
  });

  it('detects OAuth refresh token rejection (invalid_grant)', () => {
    const err = new OAuthTokenError(
      400,
      'The provided authorization grant is invalid, expired, revoked',
      'invalid_grant'
    );
    expect(err.isGrantRejected).toBe(true);
    const res = detectAuthExpiredError(err);
    expect(res.expired).toBe(true);
    expect(res.reason).toMatch(/OAuth session has expired|revoked/i);
  });

  it('does NOT treat OAuth 503 server error as expired session', () => {
    const err = new OAuthTokenError(503, 'Service Unavailable');
    expect(err.isGrantRejected).toBe(false);
    expect(detectAuthExpiredError(err).expired).toBe(false);
  });

  it('detects missing or undecryptable stored credentials', () => {
    const err = new Error('Stored credential could not be decrypted. Please sign in again.');
    const res = detectAuthExpiredError(err);
    expect(res.expired).toBe(true);
    expect(res.reason).toMatch(/missing or could not be decrypted/i);
  });

  it('detects Git HTTPS remote authentication failures when isGitRemote is true', () => {
    const httpBasic = new Error(
      "remote: HTTP Basic: Access denied. If a password was provided for Git authentication...\nfatal: Authentication failed for 'https://gitlab.example.com/group/repo.git/'"
    );
    expect(detectAuthExpiredError(httpBasic, { isGitRemote: true }).expired).toBe(true);
    expect(detectAuthExpiredError(httpBasic, { isGitRemote: false }).expired).toBe(false);

    const http401 = new Error(
      "fatal: unable to access 'https://gitlab.example.com/group/repo.git/': The requested URL returned error: 401"
    );
    expect(detectAuthExpiredError(http401, { isGitRemote: true }).expired).toBe(true);
  });

  it('does NOT treat SSH publickey failures or network errors as expired sessions', () => {
    const sshErr = new Error(
      'git@gitlab.com: Permission denied (publickey).\nfatal: Could not read from remote repository.'
    );
    expect(detectAuthExpiredError(sshErr, { isGitRemote: true }).expired).toBe(false);

    const netErr = new Error('Failed to reach https://gitlab.com: getaddrinfo ENOTFOUND gitlab.com');
    expect(detectAuthExpiredError(netErr).expired).toBe(false);

    const timeoutErr = new Error('Request to GitLab server timed out');
    expect(detectAuthExpiredError(timeoutErr).expired).toBe(false);
  });
});
