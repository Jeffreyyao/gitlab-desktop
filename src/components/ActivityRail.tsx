import React from 'react';
import { FolderGit2, GitPullRequest, Globe, Layers, Package, Rocket, Settings } from 'lucide-react';
import { useAppStore, type ActiveWorkspace } from '../store/useAppStore';

export const ActivityRail: React.FC = () => {
  const { activeWorkspace, setActiveWorkspace, setActiveModal } = useAppStore();

  const items: Array<{
    id: ActiveWorkspace;
    label: string;
    shortcut: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'git', label: 'Repositories & Git', shortcut: '⌘⇧1', Icon: FolderGit2 },
    { id: 'pipelines', label: 'CI/CD Pipelines & Jobs', shortcut: '⌘⇧2', Icon: Rocket },
    { id: 'mergeRequests', label: 'Merge Requests & Reviews', shortcut: '⌘⇧3', Icon: GitPullRequest },
    { id: 'groups', label: 'Groups, Subgroups & Projects', shortcut: '⌘⇧4', Icon: Layers },
    { id: 'registry', label: 'Container & Package Registries', shortcut: '⌘⇧5', Icon: Package },
  ];

  return (
    <nav
      className="flex w-[48px] shrink-0 flex-col items-center justify-between border-r py-2"
      style={{
        backgroundColor: 'var(--toolbar-bg)',
        borderColor: 'var(--toolbar-border)',
        color: 'var(--toolbar-text)',
      }}
      aria-label="Primary Navigation"
    >
      <div className="flex flex-col items-center gap-1.5">
        {items.map(({ id, label, shortcut, Icon }) => {
          const active = activeWorkspace === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveWorkspace(id)}
              title={`${label} (${shortcut})`}
              className={`relative flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                active
                  ? 'bg-white/12 text-[#fc6d26]'
                  : 'text-[#9198a1] hover:bg-white/8 hover:text-white'
              }`}
            >
              {active && (
                <span className="absolute -left-[6px] h-5 w-[3px] rounded-r bg-[#fc6d26]" />
              )}
              <Icon className="h-[18px] w-[18px]" />
            </button>
          );
        })}
      </div>

      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={() => setActiveModal('accounts')}
          title="GitLab Domains & Accounts"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9198a1] transition-colors hover:bg-white/8 hover:text-white"
        >
          <Globe className="h-[18px] w-[18px]" />
        </button>
        <button
          type="button"
          onClick={() => setActiveModal('settings')}
          title="Settings (⌘,)"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9198a1] transition-colors hover:bg-white/8 hover:text-white"
        >
          <Settings className="h-[18px] w-[18px]" />
        </button>
      </div>
    </nav>
  );
};
