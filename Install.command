#!/bin/bash
# Install a local build for the current user. No sudo or system-wide writes.
set -euo pipefail
cd -P "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
unset NODE_OPTIONS NODE_PATH
fail() { printf '\n%s\n' "$1" >&2; exit 1; }
[ "$(uname -s)" = Darwin ] && [ "$(uname -m)" = arm64 ] || fail "需要 Apple Silicon Mac，请关闭终端的 Rosetta 模式。 / Use a native Apple Silicon terminal."
[ "$(id -u)" -ne 0 ] || fail "请使用普通账户，不要用 sudo。 / Do not run as root."
[ -f scripts/install-mac.cjs ] && [ -f package-lock.json ] || fail "请完整解压源码包。 / Extract the entire source archive first."
command -v node >/dev/null && command -v npm >/dev/null || fail "请从 nodejs.org 安装 Node.js LTS（含 npm），再重新打开。 / Install Node.js LTS with npm and retry."
node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(process.arch==="arm64"&&(a>22||a===22&&b>=12)?0:1)' || fail "需要原生 ARM64 Node.js 22.12 或更高版本。 / Install ARM64 Node.js 22.12 or newer."
xcode-select -p >/dev/null 2>&1 && xcrun --find swiftc >/dev/null 2>&1 && xcrun --find clang++ >/dev/null 2>&1 || fail "请在终端运行 xcode-select --install，安装完成后重新打开。 / Run xcode-select --install, then retry."
exec node scripts/install-mac.cjs "$@"
