import type { FileStatusCode, GitLabInstance } from '../types';

export function formatRelativeTime(isoDate: string): string {
  if (!isoDate) return '';
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return isoDate;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));

  if (diffSec < 45) return 'just now';
  if (diffSec < 3600) {
    const m = Math.floor(diffSec / 60);
    return `${m}m ago`;
  }
  if (diffSec < 86400) {
    const h = Math.floor(diffSec / 3600);
    return `${h}h ago`;
  }
  if (diffSec < 2592000) {
    const d = Math.floor(diffSec / 86400);
    return `${d}d ago`;
  }
  if (diffSec < 31536000) {
    const mo = Math.floor(diffSec / 2592000);
    return `${mo}mo ago`;
  }
  const y = Math.floor(diffSec / 31536000);
  return `${y}y ago`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getStatusBadge(status: FileStatusCode): {
  letter: string;
  label: string;
  className: string;
} {
  switch (status) {
    case 'added':
    case 'untracked':
      return {
        letter: '+',
        label: status === 'untracked' ? 'Untracked' : 'Added',
        className: 'text-emerald-600 dark:text-emerald-400 border-emerald-500/40 bg-emerald-500/10',
      };
    case 'deleted':
      return {
        letter: '−',
        label: 'Deleted',
        className: 'text-rose-600 dark:text-rose-400 border-rose-500/40 bg-rose-500/10',
      };
    case 'renamed':
      return {
        letter: 'R',
        label: 'Renamed',
        className: 'text-sky-600 dark:text-sky-400 border-sky-500/40 bg-sky-500/10',
      };
    case 'copied':
      return {
        letter: 'C',
        label: 'Copied',
        className: 'text-sky-600 dark:text-sky-400 border-sky-500/40 bg-sky-500/10',
      };
    case 'conflicted':
      return {
        letter: '!',
        label: 'Conflicted',
        className: 'text-red-600 dark:text-red-400 border-red-500/50 bg-red-500/15',
      };
    default:
      return {
        letter: 'M',
        label: 'Modified',
        className: 'text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10',
      };
  }
}

export function buildPatCreationUrl(instance: GitLabInstance): string {
  const clean = instance.baseUrl.replace(/\/+$/, '');
  const params = new URLSearchParams({
    name: 'GitLab Desktop',
    scopes: 'api,read_user,write_repository',
  });
  return `${clean}/-/user_settings/personal_access_tokens?${params.toString()}`;
}

export function buildPatSettingsUrl(instance: GitLabInstance): string {
  return `${instance.baseUrl.replace(/\/+$/, '')}/-/user_settings/personal_access_tokens`;
}

export function buildOAuthAppsUrl(instance: GitLabInstance): string {
  return `${instance.baseUrl.replace(/\/+$/, '')}/-/user_settings/applications`;
}

export function splitFilePath(filePath: string): { dir: string; file: string } {
  const idx = filePath.lastIndexOf('/');
  if (idx === -1) return { dir: '', file: filePath };
  return {
    dir: filePath.slice(0, idx + 1),
    file: filePath.slice(idx + 1),
  };
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null || Number.isNaN(seconds)) return '';
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes) || bytes < 0) return '—';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}
