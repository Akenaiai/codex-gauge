# 用 Agent 安装刻度 · Agent installation

把这句话发给能操作你电脑的 Agent。无需自己找安装包。

```text
帮我从 https://github.com/Akenaiai/codex-gauge 按 README 安装刻度并打开额度中心。已有版本请直接打开，不要覆盖。登录授权交给我。
```

## 安装与核验

1. 先检查已安装和运行的刻度，包括自选安装目录、开始菜单和 Mac 用户应用目录。已有版本直接打开额度中心，不覆盖、不降级、不重复安装。更新请单独确认。Windows 运行现有可执行文件并传入 `--credit-center`，Mac 用 `open -a "Codex Gauge" --args --credit-center`。旧版若只出现小仪表，从托盘或菜单栏点「额度中心 · 全部 AI 工具」，确认中心窗口可见。
2. 通过 Git 或 GitHub 源码归档取得官方默认分支的干净副本，记录提交号，检查源码。仅在当前普通用户下执行。Windows x64 需要 x64 Node.js 22.12+、npm、系统 .NET Framework 编译器。Apple Silicon Mac 需要原生 ARM64 Node.js 22.12+、npm、Node 头文件和 Xcode 命令行工具。优先复用本机工具。缺 Node 时可在用户目录准备[官方发行版](https://nodejs.org/)并核对官方校验值。涉及系统授权时说明需要本人完成的具体动作，不关闭系统保护。
3. 在仓库根目录执行 `npm run install:local`。会联网下载锁定依赖和 Electron 运行环境，在本机编译并校验。Mac 自动调用原来的 `Install.command`。不需要刻度安装包，不用先装 Codex。仅安装、不打开时用 `npm run install:local -- --no-launch`。
4. 检查文件和窗口。Windows 程序在 `%LOCALAPPDATA%\Programs\Codex Gauge Source\Codex Gauge.exe`，开始菜单名为 **Codex Gauge (Source)**。Mac 在 `~/Applications/Codex Gauge.app`。若没有看到额度中心，从托盘或菜单栏打开。分别说明已安装、已启动和能否看到额度，未验证的步骤如实标明。
5. 刻度自动检查已有连接。仅按需指出待处理的平台，不代确认授权，不输出账号、余额或凭据，不读取浏览器会话，不额外购买或生成内容。安装第三方工具需用户另行指定。失败时给出具体卡点，保留原应用和数据。

Windows 本地构建没有代码签名。移除时，先关闭已开启的随 Codex 启动选项并退出应用，只移除本次源码应用和对应快捷方式，保留用户数据。

## English

Use a clean checkout of the official default branch and report the revision. Check for a running or installed copy first. Reuse it without replacing, downgrading or creating a second copy. Pass `--credit-center` to the existing executable on Windows or use `open -a "Codex Gauge" --args --credit-center` on macOS. If an older version opens only the badge, choose **Credit center · All AI tools** in its tray or menu bar and verify the window. Work as the current user. Keep OS protections enabled.

Windows x64 needs x64 Node.js 22.12+, npm and the system .NET Framework compiler. Apple Silicon needs native ARM64 Node.js 22.12+, npm, Node headers and Xcode Command Line Tools. Reuse local tools or prepare a verified user-local Node distribution from nodejs.org. Explain any required system prompt to the owner.

Run `npm run install:local` from the repository root. It fetches locked dependencies and Electron, builds locally and opens the credit center. On macOS this delegates to `Install.command`. Use `-- --no-launch` only for an install without launch. Check the executable at the platform path above and verify the window if possible. Windows builds are unsigned. Report installation, launch and quota availability separately. Leave sign-in and permissions to the owner. Never collect secrets, report balances, install other tools without a separate request, purchase or generate content. To remove, turn off any startup option, quit and remove only the source app and its shortcut. Keep user data.
