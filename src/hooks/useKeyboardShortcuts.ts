import { useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';

export function useKeyboardShortcuts() {
  const {
    setOpenDropdown,
    setActiveModal,
    setActiveWorkspace,
    setSidebarTab,
    fetchOrigin,
    pushOrigin,
    refreshRepo,
  } = useAppStore();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;

      const key = e.key.toLowerCase();
      if (key === '1' && e.shiftKey) {
        e.preventDefault();
        setActiveWorkspace('git');
      } else if (key === '2' && e.shiftKey) {
        e.preventDefault();
        setActiveWorkspace('pipelines');
      } else if (key === '3' && e.shiftKey) {
        e.preventDefault();
        setActiveWorkspace('mergeRequests');
      } else if (key === '4' && e.shiftKey) {
        e.preventDefault();
        setActiveWorkspace('groups');
      } else if (key === '5' && e.shiftKey) {
        e.preventDefault();
        setActiveWorkspace('registry');
      } else if (key === 't' && !e.shiftKey) {
        e.preventDefault();
        setOpenDropdown('repo');
      } else if (key === 'b' && !e.shiftKey) {
        e.preventDefault();
        setOpenDropdown('branch');
      } else if (key === 'a' && e.shiftKey) {
        e.preventDefault();
        setOpenDropdown('account');
      } else if (key === '1' && !e.shiftKey) {
        e.preventDefault();
        setActiveWorkspace('git');
        setSidebarTab('changes');
      } else if (key === '2' && !e.shiftKey) {
        e.preventDefault();
        setActiveWorkspace('git');
        setSidebarTab('history');
      } else if (key === 'f' && e.shiftKey) {
        e.preventDefault();
        void fetchOrigin();
      } else if (key === 'p' && e.shiftKey) {
        e.preventDefault();
        void pushOrigin();
      } else if (key === ',') {
        e.preventDefault();
        setActiveModal('settings');
      } else if (key === 'r' && !e.shiftKey) {
        // Avoid intercepting hard reload
        e.preventDefault();
        void refreshRepo();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    setOpenDropdown,
    setActiveModal,
    setActiveWorkspace,
    setSidebarTab,
    fetchOrigin,
    pushOrigin,
    refreshRepo,
  ]);
}
