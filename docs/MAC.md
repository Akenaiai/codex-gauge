# macOS on Apple Silicon / Apple Silicon Mac

## Using the menu bar

The menu bar shows the smallest remaining percentage among the current five-hour and weekly windows. Zero is a valid reading. Stale or disconnected readings clear the percentage. Open the menu and choose **Open gauge** or **Credit center**. Dismissing the menu leaves the panel closed.

Choose **Follow ChatGPT window** for the floating meter. With the host in front, the meter follows its visible window. The fallback estimates the account row from the lower-left corner. It cannot detect sidebar width, collapsed sidebars or individual controls. Drag the meter if it covers a control. Use **Menu bar only** to turn off following.

Precise placement depends on the host exposing its profile controls and macOS allowing access to them. Use **Set up precise profile anchoring** only if you need this. If the system offers app-specific access, select just the ChatGPT / Codex host. Window following and the menu bar work without full control of the computer. The observer uses window geometry and, when allowed, accessibility control labels and positions. The account-row and window-only offsets are stored locally and separately.

## Build and test on Apple Silicon

Use Node.js with npm, Swift and the Xcode Command Line Tools. Set `NODE_INCLUDE` to the Node header directory if `node_api.h` is not in a standard location. The badge uses local Codex sign-in. An explicit `CODEX_GAUGE_CLI` executable takes precedence, followed by the CLI bundled with the desktop app on the default Mac profile and normal CLI discovery.

```sh
npm ci
npm test
native/bin/GaugeHostMac --self-test
python3 scripts/mac-follow-acceptance.py
```

The acceptance script uses temporary native fixture apps. For an isolated preview application with its own preferences and startup label, run the following after compiling the native helpers.

```sh
npx --no-install electron-builder --mac dir --arm64 --config scripts/mac-preview.build.cjs --publish never
```

The local preview uses a separate application ID and an ad hoc signature by default. Updating an ad hoc build may require renewed permissions. The preview uses the same local tool discovery as the desktop application. Use synthetic data for published screenshots and tests. Keep application profiles, credentials, signing identities and build outputs out of Git.

## Verification limits

Apple Silicon checks covered menu actions, quota refresh, visible-window placement and lifecycle fixtures. A local read verified weekly quota availability. The checks do not establish precise Accessibility tracking on a real profile, all display configurations, live provider parity, Intel support or notarization. Check the release page for distribution status.

---

## 使用方式

菜单栏显示五小时和周额度中剩余比例较低的一项。用完显示 0%，断开连接或读数过期时隐藏百分比。点开菜单选择「查看额度」或「额度中心」。取消菜单会保持面板关闭。

选择「跟随 ChatGPT 窗口」后，浮窗跟随前台可见窗口。未获取控件位置时，程序根据窗口左下角估算账号行位置，无法感知侧栏宽度、折叠状态和各按钮位置。若浮窗遮挡按钮，可以拖动调整，或选择「仅用菜单栏」。

需要精准跟随时再打开「精准头像跟随设置」。宿主需要提供可识别的控件，系统也需要允许访问。系统提供按应用授权时，只选择 ChatGPT 或 Codex 宿主。菜单栏和按窗口边界跟随均无需整机控制。程序使用窗口几何信息，授权后还会使用辅助功能控件标签与位置。按窗口和按账号行定位的偏移量分别保存在本机。

## 构建与验证

在 Apple Silicon Mac 上准备 Node.js、npm、Swift 及 Xcode 命令行工具，按上方命令安装依赖、测试和构建。找不到 `node_api.h` 时，可用 `NODE_INCLUDE` 指定 Node 头文件目录。额度仪表沿用本机 Codex 登录，优先采用 `CODEX_GAUGE_CLI` 明确指定的可执行文件，常规用户环境再尝试桌面应用自带的 CLI 和标准路径。

启停验证使用独立的临时应用。预览构建使用单独的应用标识、偏好目录和启动项名称，默认使用临时签名，重建后可能需要重新授权。预览版仍会检测本机工具。公开示例和测试请使用模拟数据，个人配置、凭据、签名身份和构建产物留在本机。

Apple Silicon 已完成菜单操作、额度刷新、可见窗口定位和模拟宿主启停测试，本机只读查询确认可取得周额度。真实头像精准跟随、不同显示器、第三方服务完整覆盖、Intel 设备与公证仍待验证。公开分发状态以发布页为准。
