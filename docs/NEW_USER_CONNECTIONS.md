# First connections

## Current source

1. [Install with an agent](AGENT_INSTALL.md#english) and open the credit center. The overview shows measured balances, exhausted plans with resets and user records. Unused empty wallets and unfinished connections stay in the manager. Hidden providers stay hidden. You can go straight to the overview.
2. Select a platform to follow and connect it, or search by name. Confirm sign-in yourself. Missing readings and failed checks are never treated as zero.
3. For [Dreamina](https://jimeng.jianying.com/tutorials/canvas-cli), [Pippit](https://github.com/Pippit-dev/cli) and Codex, copy the setup instruction to a local agent if needed. Sign in and choose **Check again**. A website session, cached plugin or Skill alone cannot provide quota.
4. On Windows, open Kimi Code Desktop, sign in and rescan while it is running. Gauge also checks signed-in **Kimi Code CLI** and **MiniMax CLI (mmx)** installations directly. Neither requires Relay, Python or an extra key in Gauge. If you only use a chat app, website or MiniMax Code desktop app, choose **Copy agent instruction** to prepare the official tool. Sign in yourself, then check again. Never send secrets to an agent.
5. Choose **All platforms** to manage visibility. Use **Add / manage platforms** to return later. Rescan respects automatic refresh settings. You can retry individual platforms manually.

### Restore a previous Kling or TapNow connection

If Gauge previously read the platform through Codex on this computer, open **Add / manage platforms** and look for **Verify and restore**. Only select this to reuse that connection. Gauge performs an isolated quota check against the official endpoint, checks the previous record and saves the choice on success. Codex global settings stay unchanged even when the server is globally disabled. Hiding the platform pauses scheduled checks on this route.

Kling must match the previously verified personal account. TapNow does not supply a stable user or team ID. Check which workspace Codex is using. To switch accounts, use separate authorization under **Details and other options**.

For browser authorization, finish within ten minutes. Choose **Open Codex Gauge** when prompted. The return page confirms receipt only. Check for a new quota reading in Gauge. Expired links cannot finish a new connection.

### Visibility and privacy

Gauge checks known tools and connection paths. It does not scan the entire drive or analyze chats for activity. A recent positive reading for a verified account can keep an exhausted balance visible for up to 30 days. Refresh time is not a measure of usage frequency. Explicit hides are respected and data is retained. Cursor, Devin and Kilo checks are off by default. Enable them individually in **Gauge settings → Other coding tools**.

### Local sign-in

- [Kimi Code Desktop](https://moonshotai.github.io/kimi-code/en/reference/server-api) was verified on Windows 1.5.1. Gauge checks a single active loopback instance, socket ownership and the publisher signature before using the local service authorization in memory. It reads service metadata, identity and quota only. It does not persist that authorization or the raw user ID. Keep the app running for refreshes.
- For MiniMax Code Desktop, open the account menu and choose **Usage** to verify the model source and plan. This screen is not read automatically. Daily check-in credits and an API connection do not establish plan quota.

- [Kimi Code CLI](https://moonshotai.github.io/kimi-code/en/guides/web) runs a temporary loopback service for each check. Gauge verifies the account before and after the read and closes the process. The local quota endpoint may change between client versions. The [Kimi console](https://www.kimi.com/code/console) remains available.
- [MiniMax CLI](https://github.com/MiniMax-AI/cli) reports applicable windows and video entitlement. Inactive windows are excluded. Its quota response provides no stable account ID, so identity-dependent recovery alerts are disabled.
- Explicit MiniMax Subscription Key or Relay choices take priority. The local route is retained on success. A failed check never switches accounts. Change routes in **Details and other options**.
- Verified with Kimi Code CLI 2.10.0 and mmx 1.0.22 on Windows in standard locations. Other desktop-only logins, custom profiles, other versions and macOS require separate checks.

## Earlier release workflow

[简体中文](NEW_USER_CONNECTIONS.zh-CN.md) · [Capabilities and sources](CONNECTION_CAPABILITIES.md) · [Stable installer guide](GETTING_STARTED.md)

This flow is included in the stable Windows 0.4.5 installer.

1. A new installation opens the credit center and platform chooser. Existing installations keep their previous view without a forced welcome screen. **Add / manage platforms** opens the same manager later.
2. Current measured quotas enter the overview automatically, including verified zero balances. Cache, Skills, configuration alone, failed queries and unknown amounts cannot auto-add a platform. You can also follow a platform before connecting it; its row stays unconfirmed.
3. Choose **Continue to connections**. Select a platform to see its current status, missing components, verified source instructions and a read-only query button. Detected components need no reinstallation. Install components yourself, complete provider authorization in the original client or official page, and choose **Ready; rescan**. The app does not run installers or approve OAuth.
4. Membership notes are optional: **Skip / unsure**, **Free account**, **Paid subscription** or **API account**. Choices save locally as user input, never as verified entitlements. **Open overview** works with every field skipped. Credit dates remain in platform details and retain their existing account bindings and reminders.

**Continue later** or Escape closes the guide and retains unfinished progress. Reopening before completion, or restarting the app, resumes the saved step and selected platform. After completion the manager opens on the chooser. There is no requirement to connect or purchase anything before entering the overview.

## Manage and restore

Use the chooser checkboxes or **Details → Hide from overview**. Hiding retains accounts, credentials, dates, reminders and existing refresh settings. Explicit hiding survives successful new reads, rescans and restarts. Restore the checkbox in **Add / manage platforms**. The manager separates its supported catalog, locally discovered tools and followed platforms; it does not put the entire catalog on the personal home view. Old discovered tools remain available without turning old cache-only inventory into new overview rows.

## Current dependencies

- Codex quota uses the original badge and local Codex CLI account. ChatGPT coding subscription and OpenAI API billing are separate.
- Runway and Recraft can connect directly: choose **Connect on official page**, confirm the official account/permission page in your system browser, then return here. No Codex, Relay or Python is needed for this route. **Cancel authorization**, **Reauthorize / switch account**, **Disconnect locally** and **Use original Codex connection** manage this separate grant. Broader provider scopes are disclosed; Gauge calls account/credit tools only. [Details and current validation](NATIVE_CONNECTIONS.md).
- Suno and existing Lovart paths still require local Codex CLI. Existing Runway/Recraft Codex routes remain available. Their hosted MCP services run at the provider. The guide shows manual Codex setup commands for the verified Suno, Runway and Recraft endpoints. Existing connection names/configuration should be preserved. Login happens through the original client.
- Kling retains its existing China MCP or CLI path. A verified public China installer is unavailable; the guide does not invent one or substitute the global endpoint.
- MiniMax international users may use **Connect Subscription Key**. This reads general subscription windows, separately from pay-as-you-go balances and video entitlement. It requires no companions. Existing MiniMax Relay users may keep that route. A key change creates a separate source; failures never switch to a Relay identity.
- Legacy Kimi and MiniMax Relay readers require the separate Agent Relay companion, Python and Gauge's bundled bridge. A public Relay installer is unverified. Coding quota does not establish video, general API or membership entitlement.
- DeepSeek, Firecrawl and Tavily use existing API keys through the original encrypted connection form. Free API accounts can work with supported readers; chat membership is separate. No Codex/Relay/Python requirement for these normal API paths.
- TapNow and Ideogram use the existing optional browser-component instructions. Users install, pair and grant site access themselves. Page readings keep unverified account identity; Ideogram live reading remains unvalidated.

The capability catalog lists the exact sources and limits checked on **2026-11-03**. Codex manual commands were also checked against its [official CLI reference](https://developers.openai.com/codex/cli/reference/). Missing components, sign-in needed, unknown amounts, verified zero, offline and old failed readings remain distinct. A self-entered membership never creates a balance or confirms a grant.

## Local data and validation

`credit-center.json` retains its existing version and fields. Additive `connectionPreferences` stores flow position and per-platform choices. `tools[].followed` controls visibility; `userFollowed` separately identifies explicit choices, so legacy visibility does not create empty overview rows. Automatic successful readings remember visibility with `userChoice: false`; explicit checkbox changes use `true`. No credentials are stored in these preferences. Hiding is a view preference and leaves reminders and background queries unchanged.

Tests cover blank profiles, interruption/restart, automatic successful/zero reads, explicit hide/restore, old cache-only inventories, unchanged record references and badge settings, invalid input and failed-save rollback. Windows Electron checks use the production renderer/preload with an isolated real center and synthetic upstream responses; they exercise actions rather than relying on screenshots. Runway/Recraft official authorization and MiniMax international Subscription Key reads passed on Windows, including encrypted persistence and refresh after restarting the installed app. A separate clean physical machine and Mac validation remain separate work. See the [0.4.5 stable release](releases/0.4.5.md).
