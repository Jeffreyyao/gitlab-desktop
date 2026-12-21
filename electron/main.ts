import { app, BrowserWindow, Menu, nativeImage, screen, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import { ConfigStore } from './store/configStore';
import { isMacAdhocOrUnsigned, SecretStore } from './store/secretStore';
import { registerIpcHandlers } from './ipc/handlers';
import type { WindowBounds } from './types';

const DEFAULT_WINDOW_WIDTH = 1020;
const DEFAULT_WINDOW_HEIGHT = 680;
const MIN_WINDOW_WIDTH = 780;
const MIN_WINDOW_HEIGHT = 520;

app.setName('GitLab Desktop');

// On unsigned / ad-hoc signed macOS builds, prevent Chromium & Electron from repeatedly
// prompting for the "GitLab Desktop Safe Storage" login keychain password on every launch.
// If legacy safeStorage entries exist, allow one final unlock to auto-migrate them to AES-256-GCM.
const macAdhoc = isMacAdhocOrUnsigned();
if (macAdhoc && !SecretStore.hasSafeStorageEntries(app.getPath('userData'))) {
  app.commandLine.appendSwitch('use-mock-keychain');
}

let mainWindow: BrowserWindow | null = null;
let sharedConfigStore: ConfigStore | null = null;

function resolveInitialBounds(saved?: WindowBounds): {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized: boolean;
} {
  if (!saved) {
    return {
      width: DEFAULT_WINDOW_WIDTH,
      height: DEFAULT_WINDOW_HEIGHT,
      isMaximized: false,
    };
  }

  const width = Math.max(MIN_WINDOW_WIDTH, Math.round(saved.width || DEFAULT_WINDOW_WIDTH));
  const height = Math.max(MIN_WINDOW_HEIGHT, Math.round(saved.height || DEFAULT_WINDOW_HEIGHT));

  let x = saved.x;
  let y = saved.y;

  // Ensure restored position is still visible on at least one connected display
  if (typeof x === 'number' && typeof y === 'number') {
    const displays = screen.getAllDisplays();
    const visibleOnAny = displays.some((d) => {
      const wa = d.workArea;
      const overlapX = Math.min(x! + width, wa.x + wa.width) - Math.max(x!, wa.x);
      const overlapY = Math.min(y! + height, wa.y + wa.height) - Math.max(y!, wa.y);
      return overlapX >= 100 && overlapY >= 100;
    });
    if (!visibleOnAny) {
      x = undefined;
      y = undefined;
    }
  } else {
    x = undefined;
    y = undefined;
  }

  return {
    width,
    height,
    x,
    y,
    isMaximized: Boolean(saved.isMaximized),
  };
}

function resolveAppIconPath(): string | undefined {
  const candidates = [
    path.join(app.getAppPath(), 'assets', 'icon.png'),
    path.join(__dirname, '..', 'assets', 'icon.png'),
    path.join(process.cwd(), 'assets', 'icon.png'),
  ];
  return candidates.find((p) => fs.existsSync(p));
}

function createWindow(configStore: ConfigStore): void {
  const isMac = process.platform === 'darwin';
  const initial = resolveInitialBounds(configStore.getWindowBounds());
  const iconPath = resolveAppIconPath();

  mainWindow = new BrowserWindow({
    width: initial.width,
    height: initial.height,
    x: initial.x,
    y: initial.y,
    minWidth: MIN_WINDOW_WIDTH,
    minHeight: MIN_WINDOW_HEIGHT,
    title: 'GitLab Desktop',
    icon: iconPath,
    backgroundColor: '#161b22',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 14, y: 18 } : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (initial.isMaximized) {
    mainWindow.maximize();
  }

  let saveTimer: NodeJS.Timeout | null = null;
  const persistBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const isMaximized = mainWindow.isMaximized();
    // Always preserve the normal (unmaximized) bounds when maximized
    const bounds = mainWindow.getNormalBounds();
    configStore.setWindowBounds({
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized,
    });
  };

  const schedulePersistBounds = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      persistBounds();
    }, 250);
  };

  mainWindow.on('resize', schedulePersistBounds);
  mainWindow.on('move', schedulePersistBounds);
  mainWindow.on('maximize', persistBounds);
  mainWindow.on('unmaximize', persistBounds);
  mainWindow.on('close', () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    persistBounds();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  const isDev = process.env.NODE_ENV === 'development' || process.argv.includes('--dev');
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else if (isDev) {
    mainWindow.loadURL('http://localhost:5176');
  } else {
    const indexHtml = path.join(__dirname, '..', 'dist', 'index.html');
    mainWindow.loadFile(indexHtml);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createMenu(): void {
  const isMac = process.platform === 'darwin';
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: 'GitLab Desktop',
            submenu: [
              { role: 'about' as const, label: 'About GitLab Desktop' },
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [isMac ? { role: 'close' } : { role: 'quit' }],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, ...(isMac ? [{ role: 'front' as const }] : [])],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  app.setName('GitLab Desktop');

// On unsigned / ad-hoc signed macOS builds, prevent Chromium & Electron from repeatedly
// prompting for the "GitLab Desktop Safe Storage" login keychain password on every launch.
// If legacy safeStorage entries exist, allow one final unlock to auto-migrate them to AES-256-GCM.
const macAdhoc = isMacAdhocOrUnsigned();
if (macAdhoc && !SecretStore.hasSafeStorageEntries(app.getPath('userData'))) {
  app.commandLine.appendSwitch('use-mock-keychain');
}
  const iconPath = resolveAppIconPath();
  app.setAboutPanelOptions({
    applicationName: 'GitLab Desktop',
    applicationVersion: app.getVersion(),
    iconPath,
  });
  if (process.platform === 'darwin' && app.dock && iconPath) {
    const dockIcon = nativeImage.createFromPath(iconPath);
    if (!dockIcon.isEmpty()) {
      app.dock.setIcon(dockIcon);
    }
  }
  sharedConfigStore = new ConfigStore();
  const secretStore = new SecretStore(undefined, { avoidSafeStorage: macAdhoc });
  if (macAdhoc) {
    secretStore.migrateSafeStorageToAes();
  }

  registerIpcHandlers(sharedConfigStore, secretStore, () => mainWindow);
  createMenu();
  createWindow(sharedConfigStore);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && sharedConfigStore) {
      createWindow(sharedConfigStore);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
