# 刻度 0.4.9 · Mac 安装指南

[English](MAC.md) · [下载 Mac 源码包](https://github.com/Akenaiai/codex-gauge/releases/download/v0.4.9/Codex.Gauge-0.4.9-mac-source.zip) · [发布页和校验值](https://github.com/Akenaiai/codex-gauge/releases/tag/v0.4.9)

**适用 Apple Silicon Mac（M 系列芯片）。** 本版提供开源代码，在你的 Mac 上构建。首次需要准备两个工具。准备好以后，解压下载的文件，双击 `Install.command` 即可。没有预编译的 Mac 安装包。

## 首次准备

1. 在苹果菜单打开「关于本机」。芯片应为 Apple M 系列。请使用原生终端，不要在 Rosetta 模式下运行。Intel Mac 暂未支持。
2. 从 [Node.js 官网](https://nodejs.org/zh-cn/download) 选择 macOS、ARM64 和 LTS 版安装器，安装 Node.js 和 npm。版本至少为 22.12，建议使用当前 LTS。
3. 按 ⌘ 空格，搜索「终端」并打开。输入下面这行，按回车，按苹果提示安装命令行工具。若提示已经安装，可直接继续。

```sh
xcode-select --install
```

这是一次性的系统工具准备。安装完成后重新打开终端。可用下面三行分别确认 Node、npm 和 Swift 能正常使用。

```sh
node -v
npm -v
xcrun --find swiftc
```

## 下载与安装

1. 在 [0.4.9 发布页](https://github.com/Akenaiai/codex-gauge/releases/tag/v0.4.9) 的 Assets 中下载 **Codex.Gauge-0.4.9-mac-source.zip**。Windows 的 EXE 和 win.zip 不适用于 Mac。
2. 建议核对下载文件。在终端输入 `shasum -a 256 `，保留最后的空格，把 ZIP 拖到终端后按回车。结果应与同一发布页 `SHA256SUMS.txt` 中该文件对应的值一致。不一致请停止。
3. 若正在运行刻度，从菜单栏退出。双击 ZIP，打开解压出的 `Codex-Gauge-0.4.9` 文件夹，保留完整目录。可以先查看 [安装入口](../Install.command) 和 [构建脚本](../scripts/install-mac.cjs)，再双击最外层的 **Install.command**。
4. 保持网络连接和终端窗口打开。依次完成安装依赖、编译原生组件、校验并构建、验证并安装。首次下载可能较慢。看到「安装完成」后，刻度会尝试启动。

在访达中按 ⇧⌘G，输入 `~/Applications`，可找到 **Codex Gauge.app**。这是你的用户应用程序目录。安装器不会替换系统级 `/Applications` 中的应用。以后从这里打开即可，确认正常后可以移除下载的 ZIP 和解压目录。

## 如何判断安装成功

- 在屏幕顶部菜单栏找小仪表，点开「查看额度」。应能切换 Codex、编程工具、创作积分。点「额度中心」可设置其他平台。
- 查看 Codex 读数需要本机已登录的官方 Codex CLI。刻度会优先使用明确指定的 `CODEX_GAUGE_CLI`，再尝试桌面应用内置的 CLI 和常用安装位置。若未找到，可以按 [Codex CLI 官方说明](https://developers.openai.com/codex/cli/) 安装并登录，然后重启刻度。请勿把密钥或登录文件放入源码目录。
- 菜单栏显示有效周期中较低的剩余百分比。断线、未登录或数据过期时可能只显示图标。此时先点「查看额度」，根据提示重试。
- 想让小仪表跟随窗口，在菜单选择「跟随 ChatGPT 窗口」。它会估算侧栏位置，调整侧栏宽度后可拖动校准。选择「仅用菜单栏」可关闭跟随。查看菜单栏和按窗口边界跟随均无需给刻度整机控制权限。
- 精准跟随为可选功能，依赖系统授权和可识别的宿主控件。若系统允许选择具体应用，仅选择 ChatGPT 或 Codex 宿主即可。重新构建后系统可能要求重新确认权限。

## 遇到问题

| 现象 | 处理 |
|---|---|
| 找不到 Node、npm 或头文件 | 安装原生 ARM64 Node.js LTS 和 npm，重新打开终端。自定义安装可设置 `NODE_INCLUDE` 指向包含 `node_api.h` 的目录。 |
| 双击没有运行 | 确认已完整解压。若只是解压工具未保留可执行位，在终端输入 `cd ` 后拖入解压目录并回车，再运行 `/bin/bash ./Install.command`。 |
| 系统弹出安全警告 | 先停止，核对仓库、版本和校验值，参考[苹果安全说明](https://support.apple.com/zh-cn/102445)。请不要关闭 Gatekeeper、移除隔离标记或使用 sudo 运行本脚本。 |
| 下载中断或校验失败 | 先检查网络和磁盘空间。校验失败时不使用该文件，重新下载可信源码后再试。 |
| 同名应用或链接 | 如果目标身份与刻度不同，脚本会停止。请先自行确认原文件用途，不要直接覆盖。 |

## 更新、恢复与卸载

更新前退出正在使用的刻度。下载新版完整源码，运行其中的脚本。若用户应用目录已有同标识的刻度，输入 `y` 确认备份和更新，按回车默认取消。备份位于 `~/Applications/Codex Gauge Backup …`。回退时先退出应用，将新应用移到别处，再把备份里的 `Codex Gauge.app` 放回原位置。应用备份不包含个人配置。

卸载时先在刻度内关闭随 Codex 启动，再退出并移除用户应用目录中的刻度。偏好与连接资料保留在本机。若仅需清理构建缓存，可移除 `~/Library/Caches/CodexGaugeBuild`。

## 脚本做了什么

安装器在临时目录按锁文件用 npm 获取依赖，禁用依赖安装脚本，显式编译项目自己的原生组件。Electron 运行库优先从 GitHub 下载，网络失败时尝试 npmmirror，两者都必须匹配锁定的 Electron 包提供的 SHA-256。成功校验的运行库可在本机重复使用。

应用使用本机临时签名，无需苹果开发者证书。脚本不发布构建产物，不上传账号资料，也不会修改系统安全策略。构建完成后启动的应用会按连接设置在本机检测工具并向对应服务查询额度。请不要把本机构建的应用作为官方签名包分发。
