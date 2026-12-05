<div align="center">

<img src="apps/desktop/app-icon.png" width="144" height="144" alt="MoreBit app logo: a koi fish and a golden dot">

[简体中文](README.md) · **English**

# MoreBit · 余点

**Save a little. Get closer to your dreams.**

A local-first personal finance app for tracking spending, managing assets, and planning your savings.

[![Release](https://img.shields.io/github/v/release/Kyosee/MoreBit?style=flat-square&color=F36A3D&label=Release)](https://github.com/Kyosee/MoreBit/releases/latest) [![Storage: Local-first](https://img.shields.io/badge/Storage-Local--first-557568?style=flat-square)](#data-and-sync) [![Sync: WebDAV](https://img.shields.io/badge/Sync-WebDAV-64748B?style=flat-square)](#data-and-sync) [![iOS: AltStore Classic](https://img.shields.io/badge/iOS-AltStore_Classic-64748B?style=flat-square)](#ios-sideloading)

Android · iOS · Windows · macOS · Linux · Web · WeChat Mini Program

**[Download](https://github.com/Kyosee/MoreBit/releases/latest)** · [Features](#features) · [Getting started](#getting-started) · [Data and sync](#data-and-sync) · [Development](#development) · [Report an issue](https://github.com/Kyosee/MoreBit/issues)

</div>

---

MoreBit brings spending, assets, and savings goals into one ledger, so you can see your available budget, investment returns, and progress toward your goals. **No MoreBit account is required, and your data stays on your device by default.** Connect your own WebDAV service when you want to sync across devices.

> The app interface is currently in Simplified Chinese.

## Features

| Feature | What you can do |
| :--- | :--- |
| **Transactions** | Categorize and search entries, customize frequent categories, backdate entries, record several in a row or in one sentence; a refund can point at the original expense and reduce its category |
| **Accounts and budgets** | Manage cash accounts, set salary, fixed reserves, and monthly savings, and see how much you can spend this month |
| **Reports** | Filter entries by date, category, amount, or note; review monthly balances, spending by category, and a six-month comparison |
| **Assets and returns** | Track total assets, combined returns for the same date, and asset and return charts; distinguish recorded, estimated, and pending figures |
| **Screenshot import** | Recognize holdings screenshots on your device and review the results before saving; pasted text and manual entry are also supported |
| **Interest and repayments** | Check interest due at maturity or monthly, quarterly, semiannually, or annually; manage debt and installment repayments |
| **Savings goals** | Set multiple goals, starting balances, and surplus allocation percentages; record contributions and withdrawals |
| **Backup and sync** | Export your ledger or sync through your own WebDAV service; conflicting edits to the same record are kept for you to resolve |
| **Across devices** | Switch the interface between Simplified Chinese and English; use system, light, or dark themes, with bottom navigation on phones, a compact sidebar on tablets, and a full sidebar on desktops |

## Download and install

Get the **[latest stable release on GitHub](https://github.com/Kyosee/MoreBit/releases/latest)** and choose the file for your device. The release page lists the available versions and downloads; see [release notes](release-notes/) for past changes.

| Platform | File and installation |
| :--- | :--- |
| **Android 7.0+** | `_android.apk`<br>Supports ARM64, ARMv7, and x86_64. Allow installation from your chosen source, then open the APK. Updates signed with the same key can be installed over the existing app |
| **iPhone / iPad**<br>iOS 15+ | `_ios_unsigned.ipa`<br>Use the AltStore Classic source or sign and sideload manually; see the [instructions below](#ios-sideloading) |
| **Windows x64** | `_x64-setup.exe`<br>Run the installer. If Windows shows an unknown publisher warning, first confirm that the file came from this repository |
| **macOS**<br>Intel / Apple Silicon | `_universal.dmg`<br>Drag the app into Applications. The app is not currently notarized; if macOS blocks it, allow it in System Settings → Privacy & Security |
| **Linux x64** | `_amd64.deb` / `_amd64.AppImage`<br>Use the DEB on Ubuntu 24.04 or a compatible distribution, or make the AppImage executable and run it |
| **Web** | `_web.zip`<br>Extract and deploy to a static web server. Opening it directly with `file://` is not supported |
| **WeChat Mini Program** | `_weixin.zip`<br>Extract and import into WeChat DevTools. Testing on a device and publishing require your own AppID; WebDAV requires an approved HTTPS domain |

> Export a backup or complete a WebDAV sync before upgrading or reinstalling.

### iOS sideloading

MoreBit provides an **AltStore Classic** source for iPhone and iPad. You sign the app with your own Apple ID; no DCloud account is needed. If AltStore Classic is already installed, add this address under **Sources → ＋**:

```text
https://github.com/Kyosee/MoreBit/releases/latest/download/altstore.json
```

<details>
<summary><strong>First installation, adding the source, and refreshing</strong></summary>

#### 1. Install AltStore Classic

Install AltServer on your computer, connect your device, and follow the official instructions to install AltStore Classic:

[Windows guide](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows) · [macOS guide](https://faq.altstore.io/altstore-classic/how-to-install-altstore-macos)

Trust the developer when prompted on your device. On iOS 16 or later, also enable Settings → Privacy & Security → Developer Mode if prompted.

#### 2. Add the MoreBit source

On your device, open **AltStore → Sources → ＋**, paste the source address above, and confirm.

Find **余点 MoreBit** in Browse and install it. Future stable releases use the same source, so you do not need to add it again.

#### 3. Refresh and update

| Topic | Details |
| :--- | :--- |
| Free Apple ID | Signing usually lasts 7 days. Use Refresh / Refresh All in AltStore before it expires, following the tool's current guidance |
| Computer connection | Keep AltServer running during installation and refreshes. Use USB or the same local network as described in the official instructions |
| Active app limit | Free accounts usually allow up to 3 active sideloaded apps, including AltStore itself |
| Updates and data | Use the same Apple ID for updates when possible and back up your ledger first. Install over the existing app instead of uninstalling it |

</details>

<details>
<summary><strong>Manual IPA installation / Sideloadly</strong></summary>

1. Download `_ios_unsigned.ipa` from [Releases](https://github.com/Kyosee/MoreBit/releases/latest).
2. Select the IPA under **My Apps → ＋** in AltStore, or connect your device to your computer and import it into [Sideloadly](https://sideloadly.io/).
3. Sign with your own Apple ID and follow the chosen tool's installation and refresh instructions.

An IPA cannot be installed simply by opening it as you would an APK. This source is for **AltStore Classic**, not AltStore PAL, which requires Apple notarization. Sign in with your Apple ID only on your own computer and in your chosen tool; do not send passwords or verification codes to project maintainers.

</details>

## Getting started

The app starts with an empty ledger. Begin with what you need most:

| Step | Suggested action |
| :--- | :--- |
| **1 · Add your first entry** | Add a cash account you use regularly, then record income or an expense. You can also import an existing ledger first |
| **2 · Organize assets and plans** | Add deposits or investments, then set a monthly budget, repayment plan, or savings goal |
| **3 · Keep a backup** | Export your ledger. Set up WebDAV sync when you want to use multiple devices |

On desktop, when you are not typing in a field, press <kbd>N</kbd> to add an entry or <kbd>Esc</kbd> to go back.

### Easier asset tracking

Start with a name and current value, then add the asset type, units, and return details later. You can also create a draft from holdings screenshots and review it before saving.

<details>
<summary><strong>Asset types, cash accounts, and quick templates</strong></summary>

Choose an asset type first, then fill in its details: fixed-term deposits and large-denomination certificates of deposit, demand deposits, wealth management products, non-exchange-traded funds, stocks and exchange-traded funds, bonds, or other assets. Bank, platform, and product names can be entered freely; you are not limited to the quick templates.

For funds, stocks, and wealth management products, record the current value directly or switch to units mode to enter units and unit value. Dates and less frequently used options expand when needed. For fixed-term deposits, use the term on the actual deposit certificate; if you are unsure how interest is calculated, save the amount first.

Keep everyday payment balances in cash accounts and separately tracked deposits and investments in assets, recording each sum only once. Fund entry distinguishes subscription and redemption from exchange trading; bond funds are recorded as funds. Suggested historical rates come from the same institution and deposit category, with the same term required for fixed-term deposits. Review a suggested rate before applying it.

If you are unsure of the type, select “Other / Not sure yet” (其他 / 暂不确定) and enter a name and current value. The app will not automatically classify it as a wealth management product or estimate returns; you can add details later. Common product templates are available through an optional search. Products such as ChaChaBao (朝朝宝) and Jianxin Cash Tianli (建信现金添利) are quick-fill examples; unrecognized names can still be assigned a type. Edit an asset from its list or detail page while keeping its existing return records.

Selecting a funding account when creating an asset also records a transfer out. Editing the principal or purchase date corrects the original linked transaction. If that transaction has been changed or deleted separately, the app asks you to review it first.

</details>

<details>
<summary><strong>On-device screenshot recognition and return records</strong></summary>

Select up to **4 screenshots of the same holding** to recognize them on your device and prepare a draft. The first use requires a model download; supported devices can cache the model and runtime resources for offline use.

Original images are not uploaded or synced. Check amounts, dates, and currencies before saving. On older devices and in the WeChat Mini Program, paste text extracted by the system instead. Charts begin with your existing records, missing returns remain blank, and backdated entries update the corresponding records. Updating the current value does not deduct the purchase funds again.

</details>

<details>
<summary><strong>Market data, refresh behavior, and platform limits</strong></summary>

| Market data | Coverage and behavior |
| :--- | :--- |
| Funds and money market funds | Enter a 6-digit fund code and confirm the name and share class to connect Eastmoney Fund (天天基金) data. Regular funds update net asset value; money market funds update the 7-day annualized yield and income per 10,000 units |
| Shanghai/Shenzhen stocks and exchange-traded funds | Enter a Shanghai or Shenzhen security code, confirm the product, and use prices published by Tencent Finance |
| Refresh timing | When enabled, the app checks on launch and every 5 minutes in the foreground; manual refresh is also available. The page shows the data date. Failed updates preserve existing records, and reference returns are not automatically recorded as received income |
| Product bundles | Products such as ChaChaBao may include multiple underlying products without one shared fund code. Record the balance manually or add each holding separately |
| Platform limits | Web requests depend on the data provider's cross-origin and access policies. If fund lookup is temporarily unavailable, enter the details manually. Installed apps use native requests; the WeChat Mini Program requires approved HTTPS domains for market data services |

Market data may be delayed. Estimates are for bookkeeping reference; use your financial provider's figures for actual balances and received returns.

</details>

## Data and sync

Under **Settings (设置) → Data sync (数据同步)**, enter your own WebDAV folder URL, username, and app password. Changes are saved locally first and synced after about 3 seconds. The app also checks for updates when returning to the foreground, when connectivity returns, and every 5 minutes while in the foreground.

| Setting | Details |
| :--- | :--- |
| Server address | Create a dedicated folder first. HTTPS is recommended over the public internet; use HTTP only on trusted local networks |
| Sync format | Choose a single v1 file, `morebit-ledger-v1.json`, or v2 files split by year |
| Password storage | Desktop uses the system credential store. Mobile and web do not remember passwords by default; you can choose to save them in local app data |
| End-to-end encryption | Sync uses plain-text JSON by default. Enable encryption to protect newly written files with a separate passphrase. To encrypt from the first upload, enable it before connecting to a new, empty folder, and keep the passphrase safe |
| Switching services | Disconnect first; your local ledger is kept. Connection settings stay on the device, and JSON exports contain only the ledger |

Financial records from older ledgers are preserved. Data belonging to removed features is no longer included in new backups or sync records.

<details>
<summary><strong>WebDAV compatibility requirements</strong></summary>

- The service must support GET, conditional PUT (`If-Match` / `If-None-Match`), and strong ETags.
- For web use, allow the relevant origin and request headers, enable GET / PUT / OPTIONS, and expose the ETag response header. HTTPS pages generally cannot access HTTP sync services.
- The WeChat Mini Program requires an approved HTTPS domain.
- Desktop and mobile packages use native Rust requests, avoiding browser cross-origin and mixed-content restrictions. Android uses public root certificates; self-signed WebDAV certificates are not currently supported.
- Connection settings from the former account service are not automatically migrated to WebDAV.

</details>

## Development

The client uses **Vue 3 + TypeScript + uni-app**. Native packages use **Tauri 2 + Rust**.

You need **Node.js 22.18+**. Clone the repository and start the web development server:

```sh
git clone https://github.com/Kyosee/MoreBit.git
cd MoreBit/apps/client
npm ci
npm run dev:h5
```

Open `http://127.0.0.1:5173` in your browser.

| Directory | Purpose |
| :--- | :--- |
| `apps/client` | uni-app / Vue client for web and WeChat Mini Program pages |
| `apps/desktop` | Tauri 2 native shell for Windows, macOS, Linux, Android, and iOS |
| `.github/workflows` | Cloud builds, installation checks, releases, and AltStore source updates |
| `release-notes` | Release notes for each version |

<details>
<summary><strong>Other platforms and native projects</strong></summary>

| Platform | Development setup |
| :--- | :--- |
| WeChat Mini Program | Run `npm run dev:mp-weixin` in `apps/client` and import `dist/dev/mp-weixin`. Set `mp-weixin.appid` in `src/manifest.json` before device testing or publishing |
| Desktop | Install Tauri's Rust and system dependencies, then run `npm ci` and `npm run dev` in `apps/desktop`. Install the client dependencies first |
| Android / iOS | Workflows initialize and build the mobile projects on GitHub-hosted runners, reusing the H5 pages without a DCloud AppID |

The in-app icon is `apps/client/src/static/art/logo.png`. Native icons are generated from `apps/desktop/app-icon.png`.

After Android initialization, copy `apps/desktop/src-tauri/android/MainActivity.kt` over the generated `app/src/main/java/app/morebit/mobile/MainActivity.kt` to reserve safe areas for system bars, display cutouts, and the keyboard. The workflow handles this automatically.

</details>

### Local checks

Run these commands from the repository root. The AltStore source tests use only the Python 3.12+ standard library, so no extra Python packages are needed.

```sh
node --test apps/client/tests/*.test.mjs
npm --prefix apps/client run typecheck
python -m unittest discover -s .github/scripts -p 'test_*.py' -v
```

Tests cover transactions, budgets, asset returns, contractual interest payments, repayments, backup compatibility, WebDAV sync, and AltStore metadata and permission extraction. Local tests do not replace checks on physical mobile devices or formal installation packages.

### Release maintenance

<details>
<summary><strong>Release workflows and maintenance</strong></summary>

Formal builds, signing, packaging, and publishing all use **GitHub-hosted runners**.

| Workflow | Responsibility |
| :--- | :--- |
| [Release packages](https://github.com/Kyosee/MoreBit/actions/workflows/release.yml) | Runs tests and type checks before building. Choose all platforms or one with `platform`; use `publish_run` to publish an existing, verified all-platform build matching the version tag |
| [Android installation check](https://github.com/Kyosee/MoreBit/actions/workflows/android-check.yml) | Installs the APK independently, checks startup, and saves screenshots and logs. Provide an existing build run ID to rerun without recompiling |
| [AltStore source](https://github.com/Kyosee/MoreBit/actions/workflows/altstore.yml) | Updates the source after a stable release. It can also be run manually to generate or repair `altstore.json` for the current stable version |

The AltStore workflow reads the version, build number, minimum OS version, and permissions from the published IPA, verifies the download size, and uploads `altstore.json` to the same release. The source address always points to the latest stable release rather than an expiring Actions artifact. To add the source to an existing release for the first time, run **AltStore source** manually. Its format follows the [official AltStore source specification](https://faq.altstore.io/developers/make-a-source).

#### Signing, caches, and publishing

- Android signing uses the Actions secrets `MOREBIT_ANDROID_KEYSTORE` (Base64-encoded PKCS#12) and `MOREBIT_ANDROID_STORE_PASSWORD`, with the key alias `morebit`. Future versions must use the same key to support in-place updates.
- iOS packages are unsigned IPAs for users to sign and refresh with their own Apple IDs.
- Rust caches are separated by platform. Android also caches Gradle dependencies; caches come only from GitHub-hosted runners.
- Use **Re-run failed jobs** for failed tasks. A release version tag must point to the commit whose build passed verification.
- Do not commit or upload keys, passwords, local configuration, or local caches.

</details>

## Feedback and contributions

Use [Issues](https://github.com/Kyosee/MoreBit/issues) to report problems or suggest features. Pull requests improving code, documentation, and usability are welcome.

For bug reports, include the app version, device and OS version, steps to reproduce, and screenshots with personal information removed. Before submitting code, run the [local checks](#local-checks) above and briefly describe the purpose of your change and how you verified it.
