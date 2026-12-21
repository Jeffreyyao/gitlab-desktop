import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  ImageDown,
  KeyRound,
  Loader2,
  LogIn,
  Plus,
  RefreshCw,
  ShieldAlert,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { GlabDetectedHost } from '../../types';
import {
  buildOAuthAppsUrl,
  buildPatCreationUrl,
  buildPatSettingsUrl,
  formatRelativeTime,
} from '../../utils/format';
import { UserAvatar } from '../UserAvatar';
import { ModalShell } from './ModalShell';

const COLOR_SWATCHES = ['#FC6D26', '#6E49CB', '#1F75CB', '#108548', '#D93870', '#E09B13', '#0E7C7B'];

type SignInMethod = 'oauth' | 'pat' | 'glab';

export const AccountManagerModal: React.FC = () => {
  const {
    config,
    expiredAccounts,
    accountManagerFocusInstanceId,
    setConfig,
    setActiveModal,
    switchActiveAccount,
    clearAccountExpired,
    openSessionExpiredPrompt,
    refreshGitLabData,
    pushToast,
  } = useAppStore();

  const [selectedInstanceId, setSelectedInstanceId] = useState<string>(
    accountManagerFocusInstanceId ?? config?.activeInstanceId ?? config?.instances[0]?.id ?? ''
  );

  // Add Domain form state
  const [showAddDomain, setShowAddDomain] = useState(false);
  const [domainName, setDomainName] = useState('');
  const [domainUrl, setDomainUrl] = useState('');
  const [domainColor, setDomainColor] = useState(COLOR_SWATCHES[1]);
  const [allowInsecureTls, setAllowInsecureTls] = useState(false);
  const [testingDomain, setTestingDomain] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [savingDomain, setSavingDomain] = useState(false);

  // Sign-In Method Tabs
  const [signInMethod, setSignInMethod] = useState<SignInMethod>('oauth');

  // OAuth 2.0 PKCE state
  const [oauthClientId, setOauthClientId] = useState('');
  const [oauthLabel, setOauthLabel] = useState('');
  const [redirectUri, setRedirectUri] = useState('http://127.0.0.1:42891/oauth/callback');
  const [waitingOAuth, setWaitingOAuth] = useState(false);
  const [showOAuthGuide, setShowOAuthGuide] = useState(true);

  // PAT state
  const [tokenInput, setTokenInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [addingAccount, setAddingAccount] = useState(false);
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);

  // glab CLI import state
  const [glabHosts, setGlabHosts] = useState<GlabDetectedHost[]>([]);
  const [loadingGlab, setLoadingGlab] = useState(false);
  const [importingGlab, setImportingGlab] = useState(false);

  const selectedInstance =
    config?.instances.find((i) => i.id === selectedInstanceId) ?? config?.instances[0] ?? null;

  useEffect(() => {
    void window.gitlabDesktop.getOAuthRedirectUri().then((uri) => {
      if (uri) setRedirectUri(uri);
    });
    return () => {
      void window.gitlabDesktop.cancelOAuthLogin();
    };
  }, []);

  useEffect(() => {
    if (selectedInstance) {
      const savedId = selectedInstance.oauthClientId ?? '';
      setOauthClientId(savedId);
      setShowOAuthGuide(!savedId);
    }
  }, [selectedInstance?.id, selectedInstance?.oauthClientId]);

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

  useEffect(() => {
    if (signInMethod === 'glab') {
      void scanGlab();
    }
  }, [signInMethod]);

  if (!config) return null;

  const instanceAccounts = selectedInstance
    ? config.accounts.filter((a) => a.instanceId === selectedInstance.id)
    : [];

  const handleTestDomain = async () => {
    if (!domainUrl.trim()) return;
    setTestingDomain(true);
    setTestResult(null);
    const url = /^https?:\/\//i.test(domainUrl.trim())
      ? domainUrl.trim()
      : `https://${domainUrl.trim()}`;
    const res = await window.gitlabDesktop.testInstanceConnection({
      baseUrl: url,
      allowInsecureTls,
    });
    setTestingDomain(false);
    if (res.ok) {
      setTestResult(`Connected!${res.data?.version ? ` GitLab ${res.data.version}` : ''}`);
    } else {
      setTestResult(`Error: ${res.error}`);
    }
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domainUrl.trim() || savingDomain) return;
    setSavingDomain(true);
    const res = await window.gitlabDesktop.addInstance({
      name: domainName.trim() || domainUrl.replace(/^https?:\/\//i, '').split('/')[0],
      baseUrl: domainUrl.trim(),
      color: domainColor,
      allowInsecureTls,
    });
    setSavingDomain(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Could not add GitLab domain');
      return;
    }
    setConfig(res.data.config);
    setSelectedInstanceId(res.data.instance.id);
    setShowAddDomain(false);
    setDomainName('');
    setDomainUrl('');
    setAllowInsecureTls(false);
    setTestResult(null);
    pushToast('success', `Added GitLab deployment "${res.data.instance.name}"`);
  };

  const handleRemoveDomain = async (instId: string, name: string) => {
    if (!window.confirm(`Remove GitLab deployment "${name}" and sign out its accounts?`)) return;
    const res = await window.gitlabDesktop.removeInstance(instId);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Could not remove domain');
      return;
    }
    setConfig(res.data);
    setSelectedInstanceId(res.data.instances[0]?.id ?? '');
    pushToast('info', `Removed "${name}"`);
  };

  const handleStartOAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstance || !oauthClientId.trim() || waitingOAuth) return;
    setWaitingOAuth(true);
    const res = await window.gitlabDesktop.startOAuthLogin({
      instanceId: selectedInstance.id,
      clientId: oauthClientId.trim(),
      label: oauthLabel.trim() || undefined,
    });
    setWaitingOAuth(false);
    if (!res.ok || !res.data) {
      if (res.error && !res.error.includes('canceled')) {
        pushToast('error', res.error);
      }
      return;
    }
    setConfig(res.data.config);
    clearAccountExpired(res.data.account.id);
    setOauthLabel('');
    pushToast(
      'success',
      `Signed in via Browser as @${res.data.account.username} on ${selectedInstance.host}`
    );
    void refreshGitLabData();
  };

  const handleCancelOAuth = async () => {
    await window.gitlabDesktop.cancelOAuthLogin();
    setWaitingOAuth(false);
  };

  const handleAddAccountPat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstance || !tokenInput.trim() || addingAccount) return;
    setAddingAccount(true);
    const res = await window.gitlabDesktop.addAccount({
      instanceId: selectedInstance.id,
      token: tokenInput.trim(),
      label: labelInput.trim() || undefined,
    });
    setAddingAccount(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Authentication failed');
      return;
    }
    setConfig(res.data.config);
    clearAccountExpired(res.data.account.id);
    setTokenInput('');
    setLabelInput('');
    pushToast('success', `Signed in as @${res.data.account.username} on ${selectedInstance.host}`);
    void refreshGitLabData();
  };

  const handleImportGlab = async (hosts?: string[]) => {
    if (importingGlab) return;
    setImportingGlab(true);
    const res = await window.gitlabDesktop.importGlabAccounts(hosts);
    setImportingGlab(false);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Could not import glab credentials');
      return;
    }
    setConfig(res.data.config);
    if (res.data.imported > 0) {
      for (const acc of res.data.config.accounts) {
        if (expiredAccounts[acc.id]) {
          clearAccountExpired(acc.id);
        }
      }
      pushToast(
        'success',
        `Imported ${res.data.imported} GitLab account${res.data.imported === 1 ? '' : 's'} from glab CLI`
      );
      void refreshGitLabData();
    }
    if (res.data.errors.length > 0) {
      pushToast('error', `Some imports failed: ${res.data.errors[0]}`);
    }
    if (res.data.imported === 0 && res.data.errors.length === 0) {
      pushToast('info', 'No valid tokens found in glab CLI config.');
    }
  };

  const handleRevalidate = async (accountId: string) => {
    setBusyAccountId(accountId);
    const res = await window.gitlabDesktop.revalidateAccount(accountId);
    setBusyAccountId(null);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Token validation failed');
      return;
    }
    setConfig(res.data.config);
    clearAccountExpired(res.data.account.id);
    pushToast('success', `Verified @${res.data.account.username}`);
  };

  const handleRemoveAccount = async (accountId: string, username: string) => {
    const res = await window.gitlabDesktop.removeAccount(accountId);
    if (res.ok && res.data) {
      setConfig(res.data);
      pushToast('info', `Signed out @${username}`);
    }
  };

  const handleSyncAvatarWeb = async (accountId: string) => {
    setBusyAccountId(accountId);
    const res = await window.gitlabDesktop.syncAvatarWeb(accountId);
    setBusyAccountId(null);
    if (!res.ok || !res.data) {
      if (res.error && !res.error.includes('closed')) {
        pushToast('error', res.error);
      }
      return;
    }
    setConfig(res.data.config);
    pushToast('success', `Synced profile picture for @${res.data.account.username}`);
  };

  const handlePickAvatarFile = async (accountId: string) => {
    const res = await window.gitlabDesktop.pickAvatarFile(accountId);
    if (!res.ok) {
      if (res.error && res.error !== 'Canceled') {
        pushToast('error', res.error);
      }
      return;
    }
    if (res.data) {
      setConfig(res.data.config);
      pushToast('success', `Updated profile picture for @${res.data.account.username}`);
    }
  };

  return (
    <ModalShell
      title="GitLab Domains & Accounts"
      subtitle="Connect multiple self-hosted or SaaS GitLab deployments and switch user accounts seamlessly"
      widthClass="max-w-[820px]"
      onClose={() => {
        void window.gitlabDesktop.cancelOAuthLogin();
        setActiveModal(null);
      }}
    >
      <div className="flex min-h-[500px] flex-col sm:flex-row">
        {/* Left Column: GitLab Deployments (Domains) */}
        <div
          className="flex w-full shrink-0 flex-col border-b sm:w-[245px] sm:border-b-0 sm:border-r"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-default)',
          }}
        >
          <div className="flex items-center justify-between px-3.5 py-2.5">
            <span
              className="text-[11px] font-semibold uppercase tracking-wide"
              style={{ color: 'var(--text-muted)' }}
            >
              Deployments ({config.instances.length})
            </span>
            <button
              type="button"
              onClick={() => setShowAddDomain((v) => !v)}
              className="flex items-center gap-1 rounded bg-[#fc6d26] px-2 py-0.5 text-[11px] font-medium text-white hover:bg-[#e24329]"
            >
              <Plus className="h-3 w-3" />
              <span>Add Domain</span>
            </button>
          </div>

          <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
            {config.instances.map((inst) => {
              const count = config.accounts.filter((a) => a.instanceId === inst.id).length;
              const isSelected = selectedInstance?.id === inst.id && !showAddDomain;
              return (
                <div
                  key={inst.id}
                  onClick={() => {
                    setSelectedInstanceId(inst.id);
                    setShowAddDomain(false);
                  }}
                  className="group flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 transition-colors hover:bg-[var(--bg-hover)]"
                  style={{ backgroundColor: isSelected ? 'var(--bg-active)' : undefined }}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: inst.color }}
                    />
                    <div className="min-w-0">
                      <div className="truncate text-[12px] font-semibold">{inst.name}</div>
                      <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {inst.host} · {count} acc
                      </div>
                    </div>
                  </div>
                  {inst.id !== 'gitlab-com' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleRemoveDomain(inst.id, inst.name);
                      }}
                      className="rounded p-1 opacity-0 hover:bg-rose-500/15 hover:text-rose-500 group-hover:opacity-100"
                      title="Remove domain"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Add Domain Form OR Selected Domain Accounts */}
        <div className="flex-1 p-5">
          {showAddDomain ? (
            <form onSubmit={(e) => void handleAddDomain(e)} className="space-y-4">
              <div>
                <h3 className="flex items-center gap-2 text-[14px] font-semibold">
                  <Globe className="h-4 w-4 text-[#fc6d26]" />
                  <span>Add Self-Hosted / Enterprise GitLab Domain</span>
                </h3>
                <p className="mt-0.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                  Connect a company GitLab CE/EE instance, staging server, or private deployment.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-[12px] font-medium">GitLab Server URL *</label>
                  <input
                    required
                    value={domainUrl}
                    onChange={(e) => setDomainUrl(e.target.value)}
                    placeholder="https://gitlab.company.com"
                    className="w-full rounded-md border px-3 py-2 text-[13px] outline-none focus:border-[#fc6d26]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-default)',
                    }}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-medium">Display Name</label>
                  <input
                    value={domainName}
                    onChange={(e) => setDomainName(e.target.value)}
                    placeholder="e.g. Acme Corp GitLab"
                    className="w-full rounded-md border px-3 py-2 text-[13px] outline-none focus:border-[#fc6d26]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-default)',
                    }}
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-[12px] font-medium">Badge Color</label>
                  <div className="flex items-center gap-2">
                    {COLOR_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setDomainColor(c)}
                        className={`h-6 w-6 rounded-full transition-transform ${
                          domainColor === c ? 'scale-110 ring-2 ring-offset-2 ring-[#fc6d26]' : ''
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-[12px]">
                  <input
                    type="checkbox"
                    checked={allowInsecureTls}
                    onChange={(e) => setAllowInsecureTls(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                  />
                  <span>Allow self-signed / internal CA TLS certificates</span>
                </label>

                {testResult && (
                  <div
                    className={`rounded-md border px-3 py-2 text-[12px] ${
                      testResult.startsWith('Error')
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {testResult}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={!domainUrl.trim() || testingDomain}
                  onClick={() => void handleTestDomain()}
                  className="rounded-md border px-3 py-1.5 text-[12px] font-medium transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-45"
                  style={{ borderColor: 'var(--border-default)' }}
                >
                  {testingDomain ? 'Testing...' : 'Test Connection'}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddDomain(false)}
                    className="rounded-md border px-3 py-1.5 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-default)' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!domainUrl.trim() || savingDomain}
                    className="rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
                  >
                    {savingDomain ? 'Adding...' : 'Add Deployment'}
                  </button>
                </div>
              </div>
            </form>
          ) : selectedInstance ? (
            <div className="space-y-5">
              {/* Selected Instance Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: selectedInstance.color }}
                    />
                    <h3 className="text-[15px] font-semibold">{selectedInstance.name}</h3>
                    {selectedInstance.allowInsecureTls && (
                      <span className="flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                        <ShieldAlert className="h-3 w-3" />
                        Self-signed TLS
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    {selectedInstance.baseUrl}
                    {selectedInstance.version ? ` · GitLab v${selectedInstance.version}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void window.gitlabDesktop.openExternalUrl(selectedInstance.baseUrl)}
                  className="flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: 'var(--border-default)' }}
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>Open</span>
                </button>
              </div>

              {/* Existing Accounts on this Domain */}
              <div className="space-y-2">
                <div
                  className="text-[11px] font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Signed-in Accounts ({instanceAccounts.length})
                </div>

                {instanceAccounts.length === 0 ? (
                  <div
                    className="rounded-lg border border-dashed p-3.5 text-center text-[12px]"
                    style={{ borderColor: 'var(--border-default)', color: 'var(--text-secondary)' }}
                  >
                    No accounts signed in on {selectedInstance.host} yet. Sign in below.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {instanceAccounts.map((acc) => {
                      const isActive = config.activeAccountId === acc.id;
                      const isExpired = Boolean(expiredAccounts[acc.id]);
                      return (
                        <div
                          key={acc.id}
                          className="flex items-center justify-between gap-3 rounded-lg border p-3"
                          style={{
                            borderColor: isExpired
                              ? 'rgba(245, 158, 11, 0.7)'
                              : isActive
                                ? '#fc6d26'
                                : 'var(--border-default)',
                            backgroundColor: 'var(--bg-canvas)',
                          }}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <button
                              type="button"
                              onClick={() => void handlePickAvatarFile(acc.id)}
                              className="group relative shrink-0 rounded-full"
                              title="Click to choose a local profile picture"
                            >
                              <UserAvatar
                                src={acc.avatarUrl}
                                name={acc.name}
                                color={selectedInstance.color}
                                sizeClass="h-9 w-9"
                                textClass="text-[12px]"
                                ringClass={isExpired ? 'ring-2 ring-amber-500' : undefined}
                              />
                              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100">
                                <Camera className="h-3.5 w-3.5" />
                              </span>
                            </button>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold">
                                <span className="truncate">{acc.name}</span>
                                <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                                  @{acc.username}
                                </span>
                                {isExpired && (
                                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-[1px] text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                    <AlertTriangle className="h-2.5 w-2.5" />
                                    Session expired
                                  </span>
                                )}
                                <span
                                  className="rounded px-1.5 py-[1px] text-[10px] font-medium"
                                  style={{
                                    backgroundColor:
                                      acc.authType === 'oauth'
                                        ? 'rgba(31, 117, 203, 0.15)'
                                        : 'var(--bg-hover)',
                                    color:
                                      acc.authType === 'oauth'
                                        ? '#388bfd'
                                        : 'var(--text-secondary)',
                                  }}
                                >
                                  {acc.authType === 'oauth' ? 'OAuth' : 'PAT'}
                                </span>
                                {acc.label && (
                                  <span
                                    className="rounded px-1.5 py-[1px] text-[10px]"
                                    style={{
                                      backgroundColor: 'var(--accent-soft)',
                                      color: 'var(--accent)',
                                    }}
                                  >
                                    {acc.label}
                                  </span>
                                )}
                              </div>
                              <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                {acc.email}
                                {acc.tokenLastValidatedAt
                                  ? ` · Verified ${formatRelativeTime(acc.tokenLastValidatedAt)}`
                                  : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {isExpired ? (
                              <button
                                type="button"
                                onClick={() => openSessionExpiredPrompt(acc.id)}
                                className="inline-flex h-7 items-center gap-1 rounded-md bg-[#fc6d26] px-2.5 text-[11px] font-semibold text-white hover:bg-[#e24329]"
                              >
                                <LogIn className="h-3 w-3" />
                                <span>Sign In Again</span>
                              </button>
                            ) : isActive ? (
                              <span className="inline-flex h-7 items-center gap-1 rounded-md bg-emerald-500/15 px-2 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Active
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void switchActiveAccount(selectedInstance.id, acc.id)}
                                className="inline-flex h-7 items-center rounded-md border px-2.5 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                                style={{ borderColor: 'var(--border-default)' }}
                              >
                                Switch
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyAccountId === acc.id}
                              onClick={() => void handleSyncAvatarWeb(acc.id)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
                              style={{ borderColor: 'var(--border-default)' }}
                              title="Sync profile picture from GitLab web session (for private GitLab instances)"
                            >
                              <ImageDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busyAccountId === acc.id}
                              onClick={() => void handleRevalidate(acc.id)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
                              style={{ borderColor: 'var(--border-default)' }}
                              title="Revalidate & refresh profile"
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${
                                  busyAccountId === acc.id ? 'animate-spin' : ''
                                }`}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRemoveAccount(acc.id, acc.username)}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border text-rose-500 hover:bg-rose-500/10"
                              style={{ borderColor: 'var(--border-default)' }}
                              title="Sign out account"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Multi-Method Sign-In Card */}
              <div
                className="overflow-hidden rounded-lg border"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-default)',
                }}
              >
                {/* Sign-In Method Tabs */}
                <div
                  className="grid grid-cols-3 border-b text-[12px] font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-muted)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setSignInMethod('oauth')}
                    className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${
                      signInMethod === 'oauth'
                        ? 'border-[#fc6d26] text-[var(--text-primary)]'
                        : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>Browser (OAuth)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignInMethod('pat')}
                    className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${
                      signInMethod === 'pat'
                        ? 'border-[#fc6d26] text-[var(--text-primary)]'
                        : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Access Token</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignInMethod('glab')}
                    className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${
                      signInMethod === 'glab'
                        ? 'border-[#fc6d26] text-[var(--text-primary)]'
                        : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Terminal className="h-3.5 w-3.5" />
                    <span>Import glab CLI</span>
                  </button>
                </div>

                {/* TAB 1: Browser OAuth 2.0 (PKCE) */}
                {signInMethod === 'oauth' && (
                  <form onSubmit={(e) => void handleStartOAuth(e)} className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                        Sign in via your browser using SSO, 2FA, or Passkeys with automatic token refresh.
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowOAuthGuide((v) => !v)}
                        className="shrink-0 text-[11px] font-medium text-[#fc6d26] hover:underline"
                      >
                        {showOAuthGuide ? 'Hide setup' : 'One-time setup'}
                      </button>
                    </div>

                    {showOAuthGuide && (
                      <div
                        className="space-y-2 rounded-md border p-3 text-[11px]"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: 'var(--border-default)',
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">
                            One-time OAuth App setup on {selectedInstance.host}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void window.gitlabDesktop.openExternalUrl(
                                buildOAuthAppsUrl(selectedInstance)
                              )
                            }
                            className="flex items-center gap-1 font-medium text-[#fc6d26] hover:underline"
                          >
                            <span>Open GitLab Applications</span>
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        </div>
                        <ol
                          className="list-decimal space-y-1 pl-4"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <li>
                            Click <strong>Add new application</strong>, set Name to{' '}
                            <code className="font-mono-code">GitLab Desktop</code>, and{' '}
                            <strong>uncheck "Confidential"</strong> (PKCE public client).
                          </li>
                          <li className="flex flex-wrap items-center gap-1.5">
                            <span>Set Redirect URI to:</span>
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
                          </li>
                          <li>
                            Check scopes <code className="font-mono-code">api</code>,{' '}
                            <code className="font-mono-code">read_user</code>, and{' '}
                            <code className="font-mono-code">write_repository</code>, save, and paste
                            the <strong>Application ID</strong> below (saved once per domain).
                          </li>
                        </ol>
                      </div>
                    )}

                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] font-medium">
                          OAuth Application ID (Client ID) *
                        </label>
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
                      <div>
                        <label className="mb-1 block text-[11px] font-medium">Label (optional)</label>
                        <input
                          value={oauthLabel}
                          onChange={(e) => setOauthLabel(e.target.value)}
                          placeholder="Work / Personal"
                          className="w-full rounded-md border px-2.5 py-1.5 text-[12px] outline-none focus:border-[#fc6d26]"
                          style={{
                            backgroundColor: 'var(--bg-canvas)',
                            borderColor: 'var(--border-default)',
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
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
                        className="flex items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
                      >
                        {waitingOAuth ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ExternalLink className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {waitingOAuth
                            ? 'Waiting for browser authorization...'
                            : `Sign in with Browser on ${selectedInstance.host}`}
                        </span>
                      </button>
                    </div>
                  </form>
                )}

                {/* TAB 2: Access Token (Fine-Grained or Classic PAT) */}
                {signInMethod === 'pat' && (
                  <form onSubmit={(e) => void handleAddAccountPat(e)} className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span style={{ color: 'var(--text-secondary)' }}>
                        Supports both <strong>Fine-grained PATs</strong> and{' '}
                        <strong>Classic/Legacy PATs</strong>. Encrypted via OS Keychain.
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            void window.gitlabDesktop.openExternalUrl(
                              buildPatSettingsUrl(selectedInstance)
                            )
                          }
                          className="flex items-center gap-1 font-medium text-[#fc6d26] hover:underline"
                        >
                          <span>Token Settings</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void window.gitlabDesktop.openExternalUrl(
                              buildPatCreationUrl(selectedInstance)
                            )
                          }
                          className="flex items-center gap-1 font-medium hover:underline"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <span>Pre-filled Classic PAT</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label className="mb-1 block text-[11px] font-medium">
                          Personal Access Token *
                        </label>
                        <input
                          required
                          type="password"
                          value={tokenInput}
                          onChange={(e) => setTokenInput(e.target.value)}
                          placeholder="glpat-xxxxxxxxxxxxxxxxxxxx"
                          className="w-full rounded-md border px-2.5 py-1.5 font-mono-code text-[12px] outline-none focus:border-[#fc6d26]"
                          style={{
                            backgroundColor: 'var(--bg-canvas)',
                            borderColor: 'var(--border-default)',
                          }}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium">Label (optional)</label>
                        <input
                          value={labelInput}
                          onChange={(e) => setLabelInput(e.target.value)}
                          placeholder="Work / Personal"
                          className="w-full rounded-md border px-2.5 py-1.5 text-[12px] outline-none focus:border-[#fc6d26]"
                          style={{
                            backgroundColor: 'var(--bg-canvas)',
                            borderColor: 'var(--border-default)',
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={!tokenInput.trim() || addingAccount}
                        className="flex items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{addingAccount ? 'Verifying...' : 'Sign In & Save Token'}</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* TAB 3: Import from glab CLI */}
                {signInMethod === 'glab' && (
                  <div className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                        Import GitLab domains &amp; tokens already authenticated with{' '}
                        <code className="font-mono-code">glab auth login</code>.
                      </p>
                      <button
                        type="button"
                        onClick={() => void scanGlab()}
                        className="flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                        style={{ borderColor: 'var(--border-default)' }}
                      >
                        <RefreshCw className={`h-3 w-3 ${loadingGlab ? 'animate-spin' : ''}`} />
                        <span>Rescan</span>
                      </button>
                    </div>

                    {loadingGlab ? (
                      <div
                        className="flex items-center justify-center gap-2 py-6 text-[12px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Scanning ~/.config/glab-cli/config.yml...</span>
                      </div>
                    ) : glabHosts.length === 0 ? (
                      <div
                        className="rounded-md border border-dashed p-4 text-center text-[12px]"
                        style={{
                          borderColor: 'var(--border-default)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        No <code className="font-mono-code">glab</code> CLI configuration found on
                        this machine.
                        <div className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Run <code className="font-mono-code">glab auth login</code> in your
                          terminal, then click Rescan.
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {glabHosts.map((entry) => (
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
                              onClick={() => void handleImportGlab([entry.host])}
                              className="shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-medium hover:border-[#fc6d26] hover:text-[#fc6d26] disabled:opacity-45"
                              style={{ borderColor: 'var(--border-default)' }}
                            >
                              {entry.hasToken ? 'Import' : 'No token'}
                            </button>
                          </div>
                        ))}

                        {glabHosts.some((h) => h.hasToken) && (
                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              disabled={importingGlab}
                              onClick={() => void handleImportGlab()}
                              className="flex items-center gap-1.5 rounded-md bg-[#fc6d26] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#e24329] disabled:opacity-45"
                            >
                              {importingGlab ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              <span>
                                {importingGlab ? 'Importing...' : 'Import All Detected Accounts'}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </ModalShell>
  );
};
