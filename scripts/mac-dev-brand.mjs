import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

if (process.platform !== 'darwin') {
  process.exit(0);
}

const APP_NAME = 'GitLab Desktop';
const BUNDLE_ID = 'com.gitlabdesktop.dev';

const rootDir = process.cwd();
const electronPkgDir = path.join(rootDir, 'node_modules', 'electron');
const distDir = path.join(electronPkgDir, 'dist');
const defaultBundle = path.join(distDir, 'Electron.app');
const brandedBundle = path.join(distDir, `${APP_NAME}.app`);
const pathTxt = path.join(electronPkgDir, 'path.txt');
const projectIcon = path.join(rootDir, 'assets', 'icon.icns');

if (!fs.existsSync(distDir)) {
  process.exit(0);
}

try {
  // Rename Electron.app -> "GitLab Desktop.app" so macOS Dock displays "GitLab Desktop"
  if (fs.existsSync(defaultBundle) && !fs.existsSync(brandedBundle)) {
    fs.renameSync(defaultBundle, brandedBundle);
  }

  const targetBundle = fs.existsSync(brandedBundle) ? brandedBundle : defaultBundle;
  const infoPlist = path.join(targetBundle, 'Contents', 'Info.plist');
  const resourcesIcon = path.join(targetBundle, 'Contents', 'Resources', 'electron.icns');

  if (!fs.existsSync(infoPlist)) {
    process.exit(0);
  }

  // Point electron CLI to the renamed bundle
  if (fs.existsSync(brandedBundle) && fs.existsSync(pathTxt)) {
    fs.writeFileSync(pathTxt, `${APP_NAME}.app/Contents/MacOS/Electron`, 'utf8');
  }

  const plistBuddy = '/usr/libexec/PlistBuddy';
  execFileSync(plistBuddy, ['-c', `Set :CFBundleName "${APP_NAME}"`, infoPlist], {
    stdio: 'ignore',
  });
  execFileSync(plistBuddy, ['-c', `Set :CFBundleDisplayName "${APP_NAME}"`, infoPlist], {
    stdio: 'ignore',
  });
  execFileSync(plistBuddy, ['-c', `Set :CFBundleIdentifier "${BUNDLE_ID}"`, infoPlist], {
    stdio: 'ignore',
  });

  if (fs.existsSync(projectIcon)) {
    fs.copyFileSync(projectIcon, resourcesIcon);
  }

  // Touch bundle so LaunchServices refreshes metadata immediately
  const now = new Date();
  fs.utimesSync(targetBundle, now, now);
} catch {
  // Non-fatal in restricted environments
}
