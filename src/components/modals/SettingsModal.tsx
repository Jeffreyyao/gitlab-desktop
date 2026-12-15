import React, { useState } from 'react';
import {
  FolderOpen,
  Keyboard,
  Layers,
  Monitor,
  Moon,
  Rocket,
  Sliders,
  Sun,
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { AppSettings } from '../../types';
import { ModalShell } from './ModalShell';
import { Select } from '../ui/Select';

type SettingsTab = 'general' | 'groups' | 'cicd' | 'shortcuts';

export const SettingsModal: React.FC = () => {
  const { config, updateSettings, setActiveModal } = useAppStore();
  const [tab, setTab] = useState<SettingsTab>('general');

  if (!config) return null;
  const s = config.settings;

  const isMac = window.gitlabDesktop?.platform === 'darwin';
  const mod = isMac ? '⌘' : 'Ctrl+';

  return (
    <ModalShell
      title="Settings"
      subtitle="Configure GitLab Desktop appearance, Git defaults, Groups & Projects, and CI/CD behavior"
      widthClass="max-w-[660px]"
      onClose={() => setActiveModal(null)}
    >
      {/* Tabs */}
      <div
        className="grid grid-cols-4 border-b text-[12px] font-semibold"
        style={{
          backgroundColor: 'var(--bg-subtle)',
          borderColor: 'var(--border-muted)',
        }}
      >
        {(
          [
            { id: 'general', label: 'General', Icon: Sliders },
            { id: 'groups', label: 'Groups & Projects', Icon: Layers },
            { id: 'cicd', label: 'CI/CD & Pipelines', Icon: Rocket },
            { id: 'shortcuts', label: 'Shortcuts', Icon: Keyboard },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`flex items-center justify-center gap-1.5 border-b-2 py-2.5 transition-colors ${
              tab === id
                ? 'border-[#fc6d26] text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      <div className="space-y-5 p-5">
        {/* GENERAL TAB */}
        {tab === 'general' && (
          <>
            <div>
              <label className="mb-2 block text-[12px] font-semibold">Appearance</label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'system', label: 'System', Icon: Monitor },
                    { id: 'light', label: 'Light', Icon: Sun },
                    { id: 'dark', label: 'Dark', Icon: Moon },
                  ] as const
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => void updateSettings({ theme: id })}
                    className="flex items-center justify-center gap-2 rounded-lg border py-2.5 text-[12px] font-medium transition-colors"
                    style={{
                      borderColor: s.theme === id ? '#fc6d26' : 'var(--border-default)',
                      backgroundColor: s.theme === id ? 'var(--accent-soft)' : 'var(--bg-canvas)',
                    }}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[12px] font-semibold">External Editor</label>
                <Select
                  value={s.externalEditor}
                  onChange={(v) =>
                    void updateSettings({
                      externalEditor: v as AppSettings['externalEditor'],
                    })
                  }
                  className="w-full"
                  options={[
                    { value: 'vscode', label: 'Visual Studio Code' },
                    { value: 'cursor', label: 'Cursor' },
                    { value: 'zed', label: 'Zed' },
                    { value: 'webstorm', label: 'WebStorm' },
                    { value: 'sublime', label: 'Sublime Text' },
                    { value: 'custom', label: 'Custom Command' },
                  ]}
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-semibold">External Terminal</label>
                <Select
                  value={s.externalTerminal}
                  onChange={(v) =>
                    void updateSettings({
                      externalTerminal: v as AppSettings['externalTerminal'],
                    })
                  }
                  className="w-full"
                  options={[
                    { value: 'terminal', label: 'macOS Terminal' },
                    { value: 'iterm', label: 'iTerm2' },
                    { value: 'warp', label: 'Warp' },
                    { value: 'ghostty', label: 'Ghostty' },
                    { value: 'wt', label: 'Windows Terminal' },
                    { value: 'gnome-terminal', label: 'GNOME Terminal' },
                  ]}
                />
              </div>
            </div>

            {s.externalEditor === 'custom' && (
              <div>
                <label className="mb-1 block text-[12px] font-medium">Custom Editor Binary</label>
                <input
                  value={s.customEditorCommand}
                  onChange={(e) => void updateSettings({ customEditorCommand: e.target.value })}
                  placeholder="/usr/local/bin/my-editor"
                  className="w-full rounded-md border px-3 py-1.5 text-[12px]"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-default)',
                  }}
                />
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[12px] font-semibold">Default Clone Folder</label>
                <div className="flex gap-1.5">
                  <input
                    value={s.defaultCloneDir}
                    onChange={(e) => void updateSettings({ defaultCloneDir: e.target.value })}
                    className="h-8 flex-1 rounded-md border px-2.5 text-[12px] outline-none focus:border-[#fc6d26]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-default)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const dir = await window.gitlabDesktop.pickDirectory(s.defaultCloneDir);
                      if (dir) void updateSettings({ defaultCloneDir: dir });
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md border hover:bg-[var(--bg-hover)]"
                    style={{ borderColor: 'var(--border-default)' }}
                  >
                    <FolderOpen className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-semibold">Default Branch</label>
                <input
                  value={s.defaultBranchName}
                  onChange={(e) => void updateSettings({ defaultBranchName: e.target.value })}
                  className="h-8 w-full rounded-md border px-2.5 text-[12px] outline-none focus:border-[#fc6d26]"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-default)',
                  }}
                />
              </div>
            </div>

            <div className="space-y-2.5">
              <label className="flex cursor-pointer items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={s.autoSyncGitAuthor}
                  onChange={(e) => void updateSettings({ autoSyncGitAuthor: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>
                  Automatically sync repo-local <code className="font-mono-code">user.name</code> &amp;{' '}
                  <code className="font-mono-code">user.email</code> when cloning or binding an account
                </span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={s.confirmDiscardChanges}
                  onChange={(e) =>
                    void updateSettings({ confirmDiscardChanges: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>Ask for confirmation before discarding local file or hunk changes</span>
              </label>
            </div>
          </>
        )}

        {/* GROUPS & PROJECTS TAB */}
        {tab === 'groups' && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[12px] font-semibold">
                  Preferred Clone Protocol
                </label>
                <Select
                  value={s.preferredCloneProtocol}
                  onChange={(v) =>
                    void updateSettings({
                      preferredCloneProtocol: v as 'https' | 'ssh',
                    })
                  }
                  className="w-full"
                  options={[
                    { value: 'https', label: 'HTTPS (stored OAuth/PAT token)' },
                    { value: 'ssh', label: 'SSH (local ~/.ssh agent keys)' },
                  ]}
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-semibold">
                  Default Visibility (New Groups &amp; Projects)
                </label>
                <Select
                  value={s.defaultVisibility}
                  onChange={(v) =>
                    void updateSettings({
                      defaultVisibility: v as 'private' | 'internal' | 'public',
                    })
                  }
                  className="w-full"
                  options={[
                    { value: 'private', label: 'Private', dotColor: '#f59e0b' },
                    { value: 'internal', label: 'Internal', dotColor: '#38bdf8' },
                    { value: 'public', label: 'Public', dotColor: '#10b981' },
                  ]}
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[12px] font-semibold">
                Projects Loaded Per Page
              </label>
              <Select
                value={String(s.projectsPerPage)}
                onChange={(v) => void updateSettings({ projectsPerPage: Number(v) })}
                className="w-48"
                options={[
                  { value: '25', label: '25 projects' },
                  { value: '50', label: '50 projects' },
                  { value: '100', label: '100 projects' },
                ]}
              />
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={s.includeSubgroupProjects}
                  onChange={(e) =>
                    void updateSettings({ includeSubgroupProjects: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>Include projects from nested subgroups by default when viewing a group</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={s.showArchivedProjects}
                  onChange={(e) => void updateSettings({ showArchivedProjects: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>Show archived projects by default in the Groups &amp; Projects browser</span>
              </label>
            </div>
          </div>
        )}

        {/* CI/CD & PIPELINES TAB */}
        {tab === 'cicd' && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[12px] font-semibold">
                  Live Pipeline Polling Interval
                </label>
                <Select
                  value={String(s.pipelinePollIntervalSec)}
                  onChange={(v) => void updateSettings({ pipelinePollIntervalSec: Number(v) })}
                  className="w-full"
                  options={[
                    { value: '5', label: 'Every 5 seconds' },
                    { value: '10', label: 'Every 10 seconds' },
                    { value: '15', label: 'Every 15 seconds' },
                    { value: '30', label: 'Every 30 seconds' },
                    { value: '60', label: 'Every 60 seconds' },
                  ]}
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-semibold">
                  Pipelines Loaded Per Page
                </label>
                <Select
                  value={String(s.pipelinesPerPage)}
                  onChange={(v) => void updateSettings({ pipelinesPerPage: Number(v) })}
                  className="w-full"
                  options={[
                    { value: '20', label: '20 pipelines' },
                    { value: '30', label: '30 pipelines' },
                    { value: '50', label: '50 pipelines' },
                  ]}
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={s.pipelineAutoRefresh}
                  onChange={(e) => void updateSettings({ pipelineAutoRefresh: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>Enable live auto-refresh for pipelines and running job logs by default</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={s.renderAnsiColors}
                  onChange={(e) => void updateSettings({ renderAnsiColors: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>Render ANSI terminal colors in CI/CD job trace logs</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={s.autoScrollJobLogs}
                  onChange={(e) => void updateSettings({ autoScrollJobLogs: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>Auto-scroll to bottom when new job log lines arrive</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  checked={s.confirmDestructiveCiActions}
                  onChange={(e) =>
                    void updateSettings({ confirmDestructiveCiActions: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded accent-[#fc6d26]"
                />
                <span>
                  Ask for confirmation before canceling/deleting pipelines, erasing jobs, or deleting
                  variables &amp; schedules
                </span>
              </label>
            </div>
          </div>
        )}

        {/* SHORTCUTS TAB */}
        {tab === 'shortcuts' && (
          <div
            className="rounded-lg border p-4"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-default)',
            }}
          >
            <div className="grid grid-cols-1 gap-x-6 gap-y-2 text-[12px] sm:grid-cols-2">
              {[
                ['Repositories & Git Workspace', `${mod}⇧1`],
                ['CI/CD Pipelines & Jobs', `${mod}⇧2`],
                ['Merge Requests & Reviews', `${mod}⇧3`],
                ['Groups & Projects Manager', `${mod}⇧4`],
                ['Container & Package Registries', `${mod}⇧5`],
                ['Switch Repository', `${mod}T`],
                ['Switch Branch / MR', `${mod}B`],
                ['Switch Domain / Account', `${mod}⇧A`],
                ['Changes / History Tab', `${mod}1 / ${mod}2`],
                ['Fetch Origin', `${mod}⇧F`],
                ['Push Origin', `${mod}⇧P`],
                ['Refresh Repo Status', `${mod}R`],
                ['Open Settings', `${mod},`],
              ].map(([label, key]) => (
                <div key={label} className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
                  <kbd
                    className="font-mono-code shrink-0 rounded border px-1.5 py-0.5 text-[10px]"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-default)',
                    }}
                  >
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
