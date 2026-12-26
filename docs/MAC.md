# Codex Gauge 0.4.9 for Apple Silicon

[简体中文](MAC.zh-CN.md) · [Download Mac source](https://github.com/Akenaiai/codex-gauge/releases/download/v0.4.9/Codex.Gauge-0.4.9-mac-source.zip) · [Release and checksums](https://github.com/Akenaiai/codex-gauge/releases/tag/v0.4.9)

**This is a source distribution for M-series Macs.** Prepare the two prerequisites once. Then extract the ZIP and double-click **Install.command**. Your Mac builds the app locally. There is no prebuilt Mac installer in this release.

## First-time setup

1. Check **About This Mac** for an Apple M-series chip. Use a native terminal, with Rosetta off. Intel Macs are unsupported.
2. Install the ARM64 macOS LTS package from [Node.js](https://nodejs.org/en/download) with npm. Use Node.js 22.12 or newer.
3. Open Terminal with Spotlight, run the following command and complete Apple's installer. If the tools are already installed, continue.

```sh
xcode-select --install
```

Reopen Terminal and verify that each command below returns a version or a path.

```sh
node -v
npm -v
xcrun --find swiftc
```

## Install

1. Download **Codex.Gauge-0.4.9-mac-source.zip** from [release assets](https://github.com/Akenaiai/codex-gauge/releases/tag/v0.4.9). The EXE and win.zip are Windows builds.
2. To verify the download, type `shasum -a 256 ` in Terminal, including the trailing space. Drag the ZIP into Terminal and press Return. Compare the digest with the matching entry in `SHA256SUMS.txt`. Stop if they differ.
3. Quit any running copy of Codex Gauge. Extract the entire ZIP. Open the `Codex-Gauge-0.4.9` folder. Review the [launcher](../Install.command) and [installer](../scripts/install-mac.cjs), then double-click **Install.command** at the top level.
4. Keep Terminal open and stay online. The installer fetches dependencies, compiles the native helpers, verifies the runtime and builds the application. After checking the result it installs and attempts to open the app.

Press ⇧⌘G in Finder and enter `~/Applications` to find **Codex Gauge.app**. The installer leaves system-wide applications in `/Applications` alone. You can discard the ZIP and extracted folder after checking your installation.

## First launch

- Open the menu bar gauge and choose **Open gauge**. Try the Codex, coding and creative tabs. Other providers are available in **Credit center**.
- Codex readings require a signed-in official Codex CLI. An explicit `CODEX_GAUGE_CLI` executable takes precedence, followed by the desktop app's bundled CLI and common installation locations. See [Codex CLI setup](https://developers.openai.com/codex/cli/) if needed. Sign in locally and restart the gauge. Keep keys and sign-in files outside the source folder.
- The menu bar shows the smallest remaining percentage among current windows. Offline or stale data clears the number. Open the gauge for details.
- Choose **Follow ChatGPT window** to attach the small meter. The fallback estimates sidebar position. Drag to adjust after changing the sidebar. **Menu bar only** turns off following. Neither mode requires full control of your Mac.
- Precise placement depends on the host exposing profile controls and your permission. If macOS offers app-specific access, select only the ChatGPT or Codex host. Rebuilding may require renewed permission.

## Troubleshooting

- **Missing Node or headers:** Install native ARM64 Node.js LTS with npm, reopen Terminal and retry. For custom layouts set `NODE_INCLUDE` to the folder containing `node_api.h`.
- **Executable bit missing after extraction:** Type `cd ` in Terminal, drag in the extracted folder and press Return. Then run `/bin/bash ./Install.command`.
- **macOS security alert:** Stop and check the source and checksum. Follow [Apple's safety guidance](https://support.apple.com/en-us/102445). Keep Gatekeeper enabled and quarantine metadata intact. Do not run the installer as root.
- **Download error:** Check network connectivity and free disk space. If a digest fails, discard the download and get a fresh trusted copy.
- **Different app or link at the destination:** The installer refuses to replace it. Check it manually before retrying.

## Update, restore or uninstall

Quit the app and run the new source installer. If the same application already exists in your user Applications folder, type `y` to confirm a backup and replacement. Return cancels. Find the backup in `~/Applications/Codex Gauge Backup …`. To roll back, quit the app, move the new bundle aside and return the previous bundle to its original location. The backup contains the application only.

To uninstall, disable automatic startup in the app, quit it and remove the bundle. Local settings and connections remain. The build cache at `~/Library/Caches/CodexGaugeBuild` can be removed separately.

## Build and privacy

A temporary directory isolates the build from your checkout. npm uses the lockfile with dependency install scripts disabled. The installer compiles the project's native helpers explicitly. It downloads Electron from GitHub with npmmirror as a network fallback, checks the archive against the pinned Electron package's SHA-256 and caches only verified downloads.

Local ad hoc signing requires no Apple developer certificate. The installer does not publish binaries, upload account data or change security settings. Once started, the desktop app discovers local tools and queries providers according to connection settings. Do not distribute locally built copies as signed releases.
