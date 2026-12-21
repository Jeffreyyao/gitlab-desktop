import React from 'react';
import {
  AlertTriangle,
  Check,
  Globe,
  Link2,
  LogIn,
  Plus,
  Settings2,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { UserAvatar } from './UserAvatar';

export const AccountSwitcher: React.FC = () => {
  const {
    config,
    expiredAccounts,
    switchActiveAccount,
    openSessionExpiredPrompt,
    setActiveModal,
    setConfig,
    pushToast,
    refreshRepo,
  } = useAppStore();

  if (!config) return null;

  const activeRepo = config.repositories.find((r) => r.id === config.activeRepositoryId) ?? null;

  const handleBindRepo = async (
    e: React.MouseEvent,
    instanceId: string,
    accountId: string
  ) => {
    e.stopPropagation();
    if (!activeRepo) return;
    const res = await window.gitlabDesktop.bindRepositoryAccount({
      repoId: activeRepo.id,
      instanceId,
      accountId,
      syncGitIdentity: config.settings.autoSyncGitAuthor,
    });
    if (res.ok && res.data) {
      setConfig(res.data);
      const acc = res.data.accounts.find((a) => a.id === accountId);
      pushToast(
        'success',
        `Bound "${activeRepo.name}" to @${acc?.username ?? 'account'}${
          config.settings.autoSyncGitAuthor ? ' & synced git author' : ''
        }`
      );
      await refreshRepo({ silent: true });
    } else {
      pushToast('error', res.error || 'Failed to bind account');
    }
  };

  return (
    <div
      className="absolute right-0 top-[48px] z-50 flex w-[360px] flex-col overflow-hidden rounded-lg border shadow-2xl"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-default)',
        color: 'var(--text-primary)',
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between border-b px-3.5 py-2.5"
        style={{ borderColor: 'var(--border-muted)' }}
      >
        <div>
          <div className="text-[12px] font-semibold">GitLab Domains & Accounts</div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Switch active deployment or user identity
          </div>
        </div>
        <button
          type="button"
          onClick={() => setActiveModal('accounts')}
          className="flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
          style={{ borderColor: 'var(--border-default)' }}
        >
          <Settings2 className="h-3 w-3" />
          <span>Manage</span>
        </button>
      </div>

      {/* Instances & Nested Accounts */}
      <div className="max-h-[380px] overflow-y-auto py-1.5">
        {config.instances.map((inst) => {
          const instAccounts = config.accounts.filter((a) => a.instanceId === inst.id);
          const isInstActive = config.activeInstanceId === inst.id;

          return (
            <div key={inst.id} className="mb-2 last:mb-0">
              {/* Domain Header */}
              <div
                onClick={() =>
                  void switchActiveAccount(inst.id, instAccounts[0]?.id ?? null)
                }
                className="flex cursor-pointer items-center justify-between px-3.5 py-1.5 transition-colors hover:bg-[var(--bg-hover)]"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: inst.color }}
                  />
                  <span className="truncate text-[12px] font-semibold">{inst.name}</span>
                  <span className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {inst.host}
                  </span>
                  {inst.allowInsecureTls && (
                    <span title="Self-signed TLS enabled">
                      <ShieldAlert className="h-3 w-3 text-amber-500" />
                    </span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {inst.version && (
                    <span
                      className="rounded px-1 text-[10px]"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      v{inst.version}
                    </span>
                  )}
                  {isInstActive && !config.activeAccountId && (
                    <Check className="h-3.5 w-3.5 text-[#fc6d26]" />
                  )}
                </div>
              </div>

              {/* Accounts under this domain */}
              {instAccounts.length === 0 ? (
                <div className="px-8 py-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveModal('accounts')}
                    className="flex items-center gap-1.5 text-[11px] font-medium text-[#fc6d26] hover:underline"
                  >
                    <UserPlus className="h-3 w-3" />
                    <span>Sign in to {inst.host}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-0.5 px-2">
                  {instAccounts.map((acc) => {
                    const isActive = config.activeAccountId === acc.id;
                    const isBoundToCurrentRepo = activeRepo?.accountId === acc.id;
                    const isExpired = Boolean(expiredAccounts[acc.id]);

                    return (
                      <div
                        key={acc.id}
                        onClick={() => void switchActiveAccount(inst.id, acc.id)}
                        className="group flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 transition-colors hover:bg-[var(--bg-hover)]"
                        style={{
                          backgroundColor: isActive ? 'var(--bg-active)' : undefined,
                        }}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <UserAvatar
                            src={acc.avatarUrl}
                            name={acc.name}
                            color={inst.color}
                            sizeClass="h-7 w-7"
                            textClass="text-[11px]"
                            ringClass={isExpired ? 'ring-2 ring-amber-500' : undefined}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[12px] font-semibold">
                              <span className="truncate">{acc.name}</span>
                              {isExpired && (
                                <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-[1px] text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                  <AlertTriangle className="h-2.5 w-2.5" />
                                  Expired
                                </span>
                              )}
                              {acc.label && (
                                <span
                                  className="rounded px-1.5 py-[1px] text-[10px] font-medium"
                                  style={{
                                    backgroundColor: 'var(--accent-soft)',
                                    color: 'var(--accent)',
                                  }}
                                >
                                  {acc.label}
                                </span>
                              )}
                            </div>
                            <div
                              className="truncate text-[11px]"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              @{acc.username} · {acc.email}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {isExpired && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSessionExpiredPrompt(acc.id);
                              }}
                              className="inline-flex items-center gap-1 rounded bg-[#fc6d26] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#e24329]"
                            >
                              <LogIn className="h-2.5 w-2.5" />
                              <span>Sign in</span>
                            </button>
                          )}
                          {activeRepo && !isBoundToCurrentRepo && !isExpired && (
                            <button
                              type="button"
                              onClick={(e) => void handleBindRepo(e, inst.id, acc.id)}
                              className="hidden items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors hover:border-[#fc6d26] hover:text-[#fc6d26] group-hover:flex"
                              style={{ borderColor: 'var(--border-default)' }}
                              title={`Use @${acc.username} for "${activeRepo.name}"`}
                            >
                              <Link2 className="h-3 w-3" />
                              <span>Use for repo</span>
                            </button>
                          )}
                          {isBoundToCurrentRepo && (
                            <span
                              className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400"
                              title="Current repository authenticates with this account"
                            >
                              Repo
                            </span>
                          )}
                          {isActive && <Check className="h-4 w-4 text-[#fc6d26]" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer Quick Actions */}
      <div
        className="flex items-center justify-between gap-2 border-t p-2.5"
        style={{
          borderColor: 'var(--border-muted)',
          backgroundColor: 'var(--bg-subtle)',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveModal('accounts')}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#fc6d26] px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[#e24329]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Domain or Account</span>
        </button>
      </div>
    </div>
  );
};
