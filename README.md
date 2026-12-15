<div align="center">

<img src="assets/icon.png" alt="GitLab Desktop" width="112" height="112" />

# GitLab Desktop

**A fast, cross-platform GitHub Desktop–style client built for GitLab — with multi-domain & multi-account switching, live CI/CD log streaming, Merge Request review, and Container/Package registries.**

[![Electron](https://img.shields.io/badge/Electron-35-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Platform](https://img.shields.io/badge/macOS%20%7C%20Windows%20%7C%20Linux-cross--platform-fc6d26)](#packaging)

[Features](#features) · [Keyboard Shortcuts](#keyboard-shortcuts) · [Security](#security--isolated-authentication) · [Getting Started](#getting-started) · [Packaging](#packaging)

<br />

<img src="docs/screenshots/git-changes.png" alt="GitLab Desktop — Repositories & Git Workspace" width="960" />

</div>

---

## Why GitLab Desktop?

Teams using GitLab often juggle **multiple GitLab deployments** (`gitlab.com` + self-hosted enterprise CE/EE instances) and **multiple user accounts** (Work, Personal, Automation) alongside CI/CD pipelines, Merge Request reviews, and private container registries.

**GitLab Desktop** brings the clean, familiar **GitHub Desktop** ergonomics to GitLab—and pairs it with first-class GitLab workspaces so you rarely need to leave your desktop client.

---

## Features

### 1. Multi-Domain & Multi-Account Switching

Connect `gitlab.com` alongside unlimited self-hosted GitLab CE/EE deployments (including custom ports, subpaths, accent color badges, and optional self-signed TLS certificates) and sign in with multiple accounts—even on the same domain.

- **Three sign-in methods:**
  - **Browser OAuth 2.0 (PKCE `S256`)** with SSO, 2FA, Passkeys, and automatic background token refresh.
  - **Personal Access Tokens** (fine-grained or classic).
  - **1-click `glab` CLI import** from `~/.config/glab-cli/config.yml`.
- **Per-repository account binding:** Bind each local repository to a specific GitLab domain and user account—switch accounts in one click without credential collisions.
- **Enterprise avatar sync:** Works even on private self-hosted instances where `/uploads/` requires a web session cookie, plus custom local photo upload.

<p align="center">
  <img src="docs/screenshots/account-manager.png" alt="Multi-Domain & Multi-Account Manager" width="920" />
</p>

---

### 2. GitHub Desktop–Style Git Workflow

A focused, responsive local Git experience that remembers your window size and fetch state across restarts.

- **Signature 3-segment top toolbar:** Current Repository (grouped by GitLab domain with color dots), Current Branch & Open Merge Requests, and Fetch / Pull / Push Origin (with ahead/behind indicators and persisted `Last fetched` timestamps).
- **Changes & Staging:** File checkboxes, filterable file list, Stash drawer, right-click actions (discard, reveal in Finder, open in editor, add to `.gitignore`), Commit composer with **Amend**, **Undo Last Commit**, and Git author mismatch warnings.
- **Unified & Split Diff Viewer:** Toggle between Unified and side-by-side Split diffs with inline **Discard hunk** support.
- **History Inspector:** Searchable commit log with file-by-file diffs, **Revert**, **Cherry-pick**, and direct links to GitLab.

<p align="center">
  <img src="docs/screenshots/git-changes.png" alt="Git Changes and Diff Viewer" width="920" />
</p>

---

### 3. Real-Time CI/CD Pipelines, Jobs & Live Log Streaming

Inspect, trigger, and troubleshoot GitLab CI/CD pipelines without opening a browser tab.

- **Clean Group / Project / Branch filtering:** Separate Group and Project selectors plus a remote **Branch selector** (defaulting to *All branches*) and status filter.
- **Adaptive live polling & incremental log streaming:**
  - Automatically accelerates pipeline/stage polling to **3s** whenever any pipeline or job is active.
  - Streams live job traces every **2s** using HTTP `Range: bytes=<offset>-` and runs a final tail fetch on completion so final lines are never missed.
  - Live top-bar **CI status pill** stays updated while pipelines run.
- **Resizable Stage Graph + ANSI Terminal:** Drag the horizontal splitter between stages and job logs (or maximize the terminal), collapse/expand GitLab Runner log sections with durations, search logs, copy plain text, and **Play**, **Retry**, **Cancel**, or **Erase** jobs directly.
- **Group & Project CI Variables + Schedules:** View and manage both **inherited Group CI/CD variables** and **Project CI/CD variables** (with reveal/copy/edit/delete), plus **Pipeline Schedules**.

<p align="center">
  <img src="docs/screenshots/cicd-pipelines.png" alt="CI/CD Pipelines, Stage Graph, and Live ANSI Job Log Streaming" width="920" />
</p>

---

### 4. Merge Request Review & Management

Review code, participate in discussions, approve, and merge directly from the app.

- **Flexible filtering:** Browse MRs for a specific Group/Project or across **All Projects** on an instance, filtered by scope (**All**, **Reviews**, **Assigned**, **Created**), state (**Open**, **Merged**, **Closed**), and search.
- **Overview & Discussions:** Inspect approvals, reviewers, labels, description, general comments, thread replies, and **Resolve / Unresolve** discussion threads.
- **Code Diff & Inline Review Comments:** Browse changed files, view existing inline review threads directly on their diff lines, and click `+` on any diff line to post a new inline review comment.
- **One-click actions:** **Approve / Unapprove**, **Merge** (with *Squash commits*, *Delete source branch*, *Auto-merge when pipeline succeeds*, and custom commit message options), **Edit** (including Draft toggle), **Close / Reopen**, plus **Commits** and **Pipelines** tabs.

<p align="center">
  <img src="docs/screenshots/merge-requests.png" alt="Merge Request Review & Management" width="920" />
</p>

---

### 5. Groups, Subgroups & Project Management

Navigate and administer your entire GitLab organization hierarchy.

- **Hierarchical group & subgroup tree** with search and member access-level listings.
- **Full CRUD:** Create, edit, archive/unarchive, transfer, and delete groups, subgroups, and projects.
- **Fast local workflows:** 1-click **Clone** (HTTPS or SSH), **Open Repo** for already-cloned projects, and jump directly to a project's **CI/CD** pipelines.

<p align="center">
  <img src="docs/screenshots/groups-projects.png" alt="Groups, Subgroups & Projects Management" width="920" />
</p>

---

### 6. Container, Package & External Registries

Browse both GitLab's built-in registries and externally managed container registries in one unified view.

- **GitLab Container Registry & Package Registry:** Inspect project or group container repositories, image tags, digests, sizes, and published packages (`npm`, `PyPI`, `Maven`, `Generic`, `NuGet`, `Go`, `Helm`, `Terraform`, etc.) with file checksums.
- **Externally Managed Registries (Harbor v2 & Docker / OCI v2):** Click **+ Add Registry** to connect Harbor, self-hosted Docker Registry v2, Nexus, Zot, or any OCI registry—with OS Keychain–encrypted credentials, automatic `WWW-Authenticate` Bearer token exchange, and Harbor v2 auto-detection.
- **Repository-grouped folder tree:** Clean collapsible repository groups (collapsed by default, remembers your last selected registry tab & external registry across restarts), 1-click `docker pull` copy, platform (`os/arch`), digest, size, and tag deletion.

<p align="center">
  <img src="docs/screenshots/registries.png" alt="Container, Package & External Registries" width="920" />
</p>

---

## Security & Isolated Authentication

- **OS-Encrypted Secret Storage:** GitLab PATs, OAuth2 access/refresh tokens, and external registry credentials are encrypted at rest via Electron's `safeStorage` (**macOS Keychain**, **Windows DPAPI**, **Linux Secret Service**, with an AES-256-GCM fallback).
- **Zero Credential Collisions:** All network Git operations (`clone`, `fetch`, `pull`, `push`) invoke Git with `-c credential.helper=` and an ephemeral `GIT_ASKPASS` script deleted immediately in a `finally` block—tokens are never written to `.git/config` and multiple accounts on the same domain never overwrite each other.
- **Scoped TLS:** Self-signed TLS certificates (`allowInsecureTls`) are configured strictly per GitLab instance or external registry, never globally.

---

## Keyboard Shortcuts

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Repositories & Git Workspace | `⌘⇧1` | `Ctrl+Shift+1` |
| CI/CD Pipelines & Jobs | `⌘⇧2` | `Ctrl+Shift+2` |
| Merge Requests & Reviews | `⌘⇧3` | `Ctrl+Shift+3` |
| Groups, Subgroups & Projects | `⌘⇧4` | `Ctrl+Shift+4` |
| Container & Package Registries | `⌘⇧5` | `Ctrl+Shift+5` |
| Changes / History Tab | `⌘1` / `⌘2` | `Ctrl+1` / `Ctrl+2` |
| Switch Repository | `⌘T` | `Ctrl+T` |
| Switch Branch / MR | `⌘B` | `Ctrl+B` |
| Switch Domain / Account | `⌘⇧A` | `Ctrl+Shift+A` |
| Fetch Origin / Push Origin | `⌘⇧F` / `⌘⇧P` | `Ctrl+Shift+F` / `Ctrl+Shift+P` |
| Refresh Repo Status | `⌘R` | `Ctrl+R` |
| Open Settings | `⌘,` | `Ctrl+,` |

---

## Tech Stack

- **Desktop Runtime:** Electron 35 (`safeStorage`, `net.fetch`, isolated web sessions, native menus)
- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4, Zustand, Lucide Icons
- **Testing & Packaging:** Vitest, `electron-builder` (macOS `.dmg`/`.zip`, Windows NSIS/portable, Linux AppImage/`.deb`)

---

## Getting Started

### Prerequisites

- **Node.js 20+** and **npm**
- **Git** available on your `PATH`

### Install & Run in Development

```bash
git clone https://github.com/Jeffreyyao/gitlab-desktop.git
cd gitlab-desktop
npm install
npm run dev:electron
```

The Vite renderer dev server listens on `http://localhost:5176` and automatically launches the Electron shell.

### Typecheck, Test & Production Build

```bash
npm run typecheck
npm test
npm run build
npm start
```

---

## Packaging

Build native installers for your platform using `electron-builder`:

```bash
npm run package:mac    # macOS (.dmg, .zip)
npm run package:win    # Windows (NSIS installer, portable)
npm run package:linux  # Linux (AppImage, .deb)
```
