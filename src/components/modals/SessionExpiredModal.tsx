import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  Loader2,
  RefreshCw,
  Settings2,
  Terminal,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { GlabDetectedHost } from '../../types';
import {
  buildOAuthAppsUrl,
  buildPatCreationUrl,
  buildPatSettingsUrl,
} from '../../utils/format';
import { UserAvatar } from '../UserAvatar';

type ReauthMethod = 'oauth' | 'pat' | 'glab';

export const SessionExpiredModal: React.FC = () => {
  const {
    config,
    sessionExpiredPrompt,
    setConfig,
    dismissSessionExpiredPrompt,
    clearAccountExpired,
    openAccountManagerForInstance,
    refreshGitLabData,
    pushToast,
  } = useAppStore();

  const account = config?.accounts.find((a) => a.id === sessionExpiredPrompt?.accountId) ?? null;
  const instance =
    config?.instances.find(
      (i) => i.id === (account?.instanceId ?? sessionExpiredPrompt?.instanceId)
    ) ?? null;

  const initialMethod: ReauthMethod =
    account?.label === 'glab'
      ? 'glab'
      : (account?.authType ?? sessionExpiredPrompt?.authType) === 'oauth'
        ? 'oauth'
        : 'pat';

  const [method, setMethod] = useState<ReauthMethod>(initialMethod);
  const [oauthClientId, setOauthClientId] = useState(instance?.oauthClientId ?? '');
  const [showOAuthConfig, setShowOAuthConfig] = useState(!instance?.oauthClientId);
  const [redirectUri, setRedirectUri] = useState('http://127.0.0.1:42891/oauth/callback');
  const [waitingOAuth, setWaitingOAuth] = useState(false);

  const [tokenInput, setTokenInput] = useState('');
  const [submittingPat, setSubmittingPat] = useState(false);

  const [glabHosts, setGlabHosts] = useState<GlabDetectedHost[]>([]);
  const [loadingGlab, setLoadingGlab] = useState(false);
  const [importingGlab, setImportingGlab] = useState(false);

  const [inlineError, setInlineError] = useState<string | null>(null);
  const patInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMethod(initialMethod);
    setOauthClientId(instance?.oauthClientId ?? '');
    setShowOAuthConfig(!instance?.oauthClientId);
    setTokenInput('');
    setInlineError(null);
  }, [sessionExpiredPrompt?.accountId, instance?.id, instance?.oauthClientId]);

  useEffect(() => {
    void window.gitlabDesktop.getOAuthRedirectUri().then((uri) => {
      if (uri) setRedirectUri(uri);
    });
    return () => {
      void window.gitlabDesktop.cancelOAuthLogin();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        void window.gitlabDesktop.cancelOAuthLogin();
        dismissSessionExpiredPrompt();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dismissSessionExpiredPrompt]);

  useEffect(() => {
    if (method === 'pat') {
      patInputRef.current?.focus();
    } else if (method === 'glab') {
      void scanGlab();
    }
  }, [method]);

  const scanGlab = async () => {
    setLoadingGlab(true);
    const res = await window.gitlabDesktop.detectGlabAccounts();
    setLoadingGlab(false);
    if (res.ok && res.data) {
      setGlabHosts(res.data);
    } else {
      setGlabHosts([]);
    }
  };

  if (!sessionExpiredPrompt) return null;

  const displayName = account?.name || sessionExpiredPrompt.accountName || sessionExpiredPrompt.username || 'GitLab Account';
  const username = account?.username || sessionExpiredPrompt.username || '';
  const host = instance?.host || sessionExpiredPrompt.host || 'GitLab';
  const instanceName = instance?.name || sessionExpiredPrompt.instanceName || host;
  const authType = account?.authType || sessionExpiredPrompt.authType || 'pat';

  const handleClose = () => {
    void window.gitlabDesktop.cancelOAuthLogin();
    dismissSessionExpiredPrompt();
  };

  const finishSuccess = (
    nextConfig: NonNullable<typeof config>,
    signedInAccountId: string,
    signedInUsername: string
  ) => {
    setConfig(nextConfig);
    clearAccountExpired(signedInAccountId);
    if (signedInAccountId !== sessionExpiredPrompt.accountId) {
      dismissSessionExpiredPrompt();
    }
    pushToast('success', `Signed in again as @${signedInUsername} on ${host}`);
    void refreshGitLabData();
  };

  const handleOAuthLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instance || !oauthClientId.trim() || waitingOAuth) return;
    setInlineError(null);
    setWaitingOAuth(true);
    const res = await window.gitlabDesktop.startOAuthLogin({
      instanceId: instance.id,
      clientId: oauthClientId.trim(),
      label: account?.label,
    });
    setWaitingOAuth(false);
    if (!res.ok || !res.data) {
      if (res.error && !res.error.includes('canceled')) {
        setInlineError(res.error);
      }
      return;
    }
    finishSuccess(res.data.config, res.data.account.id, res.data.account.username);
  };

  const handleCancelOAuth = async () => {
    await window.gitlabDesktop.cancelOAuthLogin();
    setWaitingOAuth(false);
  };

  const handlePatLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instance || !tokenInput.trim() || submittingPat) return;
    setInlineError(null);
    setSubmittingPat(true);
    const res = await window.gitlabDesktop.addAccount({
      instanceId: instance.id,
      token: tokenInput.trim(),
      label: account?.label,
    });
    setSubmittingPat(false);
    if (!res.ok || !res.data) {
      setInlineError(res.error || 'Token verification failed. Check that the token is valid and active.');
      return;
    }
    setTokenInput('');
    finishSuccess(res.data.config, res.data.account.id, res.data.account.username);
  };

  const handleImportGlab = async (targetHost?: string) => {
    if (importingGlab) return;
    setInlineError(null);
    setImportingGlab(true);
    const res = await window.gitlabDesktop.importGlabAccounts(targetHost ? [targetHost] : undefined);
    setImportingGlab(false);
    if (!res.ok || !res.data) {
      setInlineError(res.error || 'Could not import credentials from glab CLI.');
      return;
    }
    if (res.data.imported === 0) {
      setInlineError(
        res.data.errors[0] ||
          'No valid active token found in glab CLI config. Run "glab auth login" first, then click Rescan.'
      );
      return;
    }
    setConfig(res.data.config);
    clearAccountExpired(sessionExpiredPrompt.accountId);
    pushToast(
      'success',
      `Refreshed credentials from glab CLI (${res.data.imported} account${res.data.imported === 1 ? '' : 's'})`
    );
    void refreshGitLabData();
  };

  const matchingGlabHosts = instance
    ? glabHosts.filter((h) => h.host.toLowerCase() === instance.host.toLowerCase())
    : glabHosts;
  const displayGlabHosts = matchingGlabHosts.length > 0 ? matchingGlabHosts : glabHosts;

  const showDetail =
    Boolean(sessionExpiredPrompt.detail) &&
    sessionExpiredPrompt.detail?.trim() !== sessionExpiredPrompt.reason.trim();

  return (
    <div
      className="fixed inset-0 z-[55] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-[540px] flex-col overflow-hidden rounded-xl border shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-default)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Header */}
        <div
          className="flex shrink-0 items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: 'var(--border-muted)' }}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold leading-tight">Login Session Expired</h2>
              <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                Sign in again to continue working with {instanceName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Expired Account Summary */}
          <div
            className="rounded-lg border p-3.5"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-default)',
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar
                  src={account?.avatarUrl}
                  name={displayName}
                  color={instance?.color ?? '#fc6d26'}
                  sizeClass="h-9 w-9"
                  textClass="text-[12px]"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold">
                    <span className="truncate">{displayName}</span>
                    {username && (
                      <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                        @{username}
                      </span>
                    )}
                    <span
                      className="rounded px-1.5 py-[1px] text-[10px] font-medium"
                      style={{
                        backgroundColor:
                          authType === 'oauth'
                            ? 'rgba(31, 117, 203, 0.15)'
                            : 'var(--bg-hover)',
                        color: authType === 'oauth' ? '#388bfd' : 'var(--text-secondary)',
                      }}
                    >
                      {authType === 'oauth' ? 'OAuth' : 'PAT'}
                    </span>
                  </div>
                  <div
                    className="mt-0.5 flex items-center gap-1.5 text-[11px]"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <span
                      className="inline-block h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: instance?.color ?? '#fc6d26' }}
                    />
                    <span className="truncate">{instance?.baseUrl ?? host}</span>
                  </div>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-amber-600 dark:text-amber-400">
                Expired
              </span>
            </div>

            <div className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-800 dark:text-amber-200">
              <div>{sessionExpiredPrompt.reason}</div>
              {showDetail && (
                <div className="mt-1 truncate font-mono-code text-[11px] opacity-80" title={sessionExpiredPrompt.detail}>
                  {sessionExpiredPrompt.detail}
                </div>
              )}
            </div>
          </div>

          {/* Inline Re-Authentication Card */}
          {instance ? (
            <div
              className="overflow-hidden rounded-lg border"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-default)',
              }}
            >
              {/* Tabs */}
              <div
                className="grid grid-cols-3 border-b text-[12px] font-semibold"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-muted)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMethod('oauth');
                    setInlineError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${
                    method === 'oauth'
                      ? 'border-[#fc6d26] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>Browser (OAuth)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMethod('pat');
                    setInlineError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${
                    method === 'pat'
                      ? 'border-[#fc6d26] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Access Token</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMethod('glab');
                    setInlineError(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${
                    method === 'glab'
                      ? 'border-[#fc6d26] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Terminal className="h-3.5 w-3.5" />
                  <span>glab CLI</span>
                </button>
              </div>

              {/* OAuth Tab */}
              {method === 'oauth' && (
                <form onSubmit={(e) => void handleOAuthLogin(e)} className="space-y-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                      {instance.oauthClientId
                        ? `Re-authorize via your browser on ${instance.host} to restore your session.`
                        : `Enter your GitLab OAuth Application ID for ${instance.host} to sign in via browser.`}
                    </p>
                    {instance.oauthClientId && (
                      <button
                        type="button"
                        onClick={() => setShowOAuthConfig((v) => !v)}
                        className="shrink-0 text-[11px] font-medium text-[#fc6d26] hover:underline"
                      >
                        {showOAuthConfig ? 'Hide Client ID' : 'Edit Client ID'}
                      </button>
                    )}
                  </div>

                  {showOAuthConfig && (
                    <div className="space-y-2.5">
                      <div>
                        <div className="mb-1 flex items-center justify-between">
                          <label className="text-[11px] font-medium">
                            OAuth Application ID (Client ID) *
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              void window.gitlabDesktop.openExternalUrl(buildOAuthAppsUrl(instance))
                            }
                            className="flex items-center gap-1 text-[11px] font-medium text-[#fc6d26] hover:underline"
                          >
                            <span>GitLab Applications</span>
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        </div>
                        <input
                          required
                          value={oauthClientId}
                          onChange={(e) => setOauthClientId(e.target.value)}
                          placeholder="Paste Application ID from GitLab"
                          className="w-full rounded-md border px-2.5 py-1.5 font-mono-code text-[12px] outline-none focus:border-[#fc6d26]"
                          style={{
                            backgroundColor: 'var(--bg-canvas)',
                            borderColor: 'var(--border-default)',
                          }}
                        />
                      </div>
                      <div
                        className="flex flex-wrap items-center gap-1.5 text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <span>Redirect URI:</span>
                        <code className="font-mono-code rounded bg-black/5 px-1.5 py-0.5 dark:bg-white/10">
                          {redirectUri}
                        </code>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(redirectUri);
                            pushToast('info', 'Copied Redirect URI');
                          }}
                          className="inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] hover:bg-[var(--bg-hover)]"
                          style={{ borderColor: 'var(--border-default)' }}
                        >
                          <Copy className="h-2.5 w-2.5" />
                          Copy
                        </button>
                      </div>
                    </div>
                  )}

                  {inlineError && (
                    <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-300">
                      {inlineError}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    {waitingOAuth && (
                      <button
                        type="button"
                        onClick={() => void handleCancelOAuth()}
                        className="flex items-center gap-1 rounded-md border px-3 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border-default)' }}
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>Cancel</span>
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={!oauthClientId.trim() || waitingOAuth}
                      className="flex items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
                    >
                      {waitingOAuth ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ExternalLink className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {waitingOAuth
                          ? 'Waiting for browser authorization...'
                          : `Sign in again with Browser`}
                      </span>
                    </button>
                  </div>
                </form>
              )}

              {/* PAT Tab */}
              {method === 'pat' && (
                <form onSubmit={(e) => void handlePatLogin(e)} className="space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Paste a new Personal Access Token for <strong>{instance.host}</strong>.
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          void window.gitlabDesktop.openExternalUrl(buildPatSettingsUrl(instance))
                        }
                        className="flex items-center gap-1 font-medium text-[#fc6d26] hover:underline"
                      >
                        <span>Token Settings</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void window.gitlabDesktop.openExternalUrl(buildPatCreationUrl(instance))
                        }
                        className="flex items-center gap-1 font-medium hover:underline"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        <span>Create Classic PAT</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium">
                      New Personal Access Token *
                    </label>
                    <input
                      ref={patInputRef}
                      required
                      type="password"
                      value={tokenInput}
                      onChange={(e) => setTokenInput(e.target.value)}
                      placeholder="glpat-xxxxxxxxxxxxxxxxxxxx"
                      className="w-full rounded-md border px-2.5 py-2 font-mono-code text-[12px] outline-none focus:border-[#fc6d26]"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-default)',
                      }}
                    />
                  </div>

                  {inlineError && (
                    <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-300">
                      {inlineError}
                    </div>
                  )}

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={!tokenInput.trim() || submittingPat}
                      className="flex items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 py-2 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
                    >
                      {submittingPat ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      <span>{submittingPat ? 'Verifying token...' : 'Sign In Again'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* glab CLI Tab */}
              {method === 'glab' && (
                <div className="space-y-3 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                      Run <code className="font-mono-code">glab auth login</code> in your terminal,
                      then re-import the refreshed token below.
                    </p>
                    <button
                      type="button"
                      onClick={() => void scanGlab()}
                      className="flex shrink-0 items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                      style={{ borderColor: 'var(--border-default)' }}
                    >
                      <RefreshCw className={`h-3 w-3 ${loadingGlab ? 'animate-spin' : ''}`} />
                      <span>Rescan</span>
                    </button>
                  </div>

                  {inlineError && (
                    <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-600 dark:text-rose-300">
                      {inlineError}
                    </div>
                  )}

                  {loadingGlab ? (
                    <div
                      className="flex items-center justify-center gap-2 py-5 text-[12px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Scanning glab CLI config...</span>
                    </div>
                  ) : displayGlabHosts.length === 0 ? (
                    <div
                      className="rounded-md border border-dashed p-4 text-center text-[12px]"
                      style={{
                        borderColor: 'var(--border-default)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      No <code className="font-mono-code">glab</code> CLI credentials found.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {displayGlabHosts.map((entry) => (
                        <div
                          key={entry.host}
                          className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-[12px]"
                          style={{
                            backgroundColor: 'var(--bg-canvas)',
                            borderColor: 'var(--border-default)',
                          }}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-semibold">
                              <span className="truncate">{entry.host}</span>
                              <span
                                className="rounded px-1.5 py-[1px] text-[10px] font-normal"
                                style={{
                                  backgroundColor: 'var(--bg-hover)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                {entry.isOAuth ? 'OAuth' : 'Token'}
                              </span>
                            </div>
                            <div
                              className="truncate text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {entry.user ? `@${entry.user} · ` : ''}
                              {entry.baseUrl}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!entry.hasToken || importingGlab}
                            onClick={() => void handleImportGlab(entry.host)}
                            className="shrink-0 rounded-md bg-[#fc6d26] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
                          >
                            {importingGlab ? 'Importing...' : 'Re-import'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div
          className="flex shrink-0 items-center justify-between gap-2 border-t px-5 py-3"
          style={{
            borderColor: 'var(--border-muted)',
            backgroundColor: 'var(--bg-subtle)',
          }}
        >
          <button
            type="button"
            onClick={() => openAccountManagerForInstance(instance?.id ?? null)}
            className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>Manage Accounts</span>
          </button>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-md px-3 py-1.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            Remind Me Later
          </button>
        </div>
      </div>
    </div>
  );
};
