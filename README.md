<div align="center">

<img src="apps/desktop/app-icon.png" width="144" height="144" alt="余点 MoreBit 应用 Logo：锦鲤与金色圆点">

**简体中文** · [English](README.en.md)

# 余点 MoreBit

**每天余一点，心愿近一点。**

本地优先的个人财务应用，轻松记录收支、管理资产、规划储蓄。

[![Release](https://img.shields.io/github/v/release/Kyosee/MoreBit?style=flat-square&color=F36A3D&label=Release)](https://github.com/Kyosee/MoreBit/releases/latest) [![Storage: Local-first](https://img.shields.io/badge/Storage-Local--first-557568?style=flat-square)](#数据与同步) [![Sync: WebDAV](https://img.shields.io/badge/Sync-WebDAV-64748B?style=flat-square)](#数据与同步) [![iOS: AltStore Classic](https://img.shields.io/badge/iOS-AltStore_Classic-64748B?style=flat-square)](#ios-侧载)

Android · iOS · Windows · macOS · Linux · Web · 微信小程序

**[下载应用](https://github.com/Kyosee/MoreBit/releases/latest)** · [功能一览](#功能一览) · [开始使用](#开始使用) · [数据与同步](#数据与同步) · [开发指南](#开发指南) · [反馈问题](https://github.com/Kyosee/MoreBit/issues)

</div>

---

余点把收支、资产和储蓄目标放进同一份账本，帮你了解本月可花预算、资产收益和心愿进度。**无需注册 MoreBit 账号，数据默认保存在本机**；需要多端同步时，可连接自己的 WebDAV 服务。

## 功能一览

| 功能 | 可以做什么 |
| :--- | :--- |
| **收支记账** | 分类、搜索、自定义常用项，支持补账、连续记账、一句话记账与退款；退款可关联原支出并冲减该分类 |
| **账户预算** | 管理资金账户，设置工资、固定预留和按月储蓄，查看本月可花预算 |
| **流水统计** | 按日期、分类、金额和备注查账，查看月度结余、分类占比与近六个月对比 |
| **资产收益** | 查看总资产、同日综合收益与资产／收益曲线，区分已记录、估算与待更新 |
| **截图录入** | 在设备本地识别持仓截图，核对后保存；也可粘贴文字或手动填写 |
| **付息还款** | 核对到期、月、季、半年和年付息计划，管理负债及分期还款 |
| **心愿储蓄** | 设置多个目标、期初已攒和结余分配比例，记录存入与转出 |
| **备份同步** | 导出账本，用自己的 WebDAV 服务同步；同条记录的修改冲突保留供选择 |
| **多端适配** | 界面可切换简体中文或 English；跟随系统、浅色或深色主题；手机底栏、平板窄侧栏、桌面完整侧栏 |

## 下载与安装

前往 **[GitHub Releases 下载最新稳定版](https://github.com/Kyosee/MoreBit/releases/latest)**，按设备选择对应文件。版本与下载文件以 Release 页面为准，历次改动见[更新说明](release-notes/)。

| 平台 | 下载文件与安装方式 |
| :--- | :--- |
| **Android 7.0+** | `_android.apk`<br>支持 ARM64、ARMv7、x86_64。允许安装来源后打开 APK；新版可使用相同签名覆盖安装 |
| **iPhone / iPad**<br>iOS 15+ | `_ios_unsigned.ipa`<br>使用 AltStore Classic 订阅源或手动签名侧载，详见[下方步骤](#ios-侧载) |
| **Windows x64** | `_x64-setup.exe`<br>运行安装程序；遇到未知发布者提示时，请先确认文件来自本仓库 |
| **macOS**<br>Intel / Apple Silicon | `_universal.dmg`<br>拖入 Applications。当前未公证；若系统拦截，可在「系统设置 → 隐私与安全性」允许打开 |
| **Linux x64** | `_amd64.deb` / `_amd64.AppImage`<br>Ubuntu 24.04 或兼容发行版使用 DEB；AppImage 添加执行权限后运行 |
| **网页版** | `_web.zip`<br>解压并部署到静态网站服务器，不支持通过 `file://` 直接打开 |
| **微信小程序** | `_weixin.zip`<br>解压后使用微信开发者工具导入。真机调试与发布需自己的 AppID；WebDAV 需配置 HTTPS 合法域名 |

> 升级或重装前，建议导出备份或完成 WebDAV 同步。

### iOS 侧载

MoreBit 提供适用于 **AltStore Classic** 的订阅源，支持 iPhone 和 iPad。安装包使用你自己的 Apple ID 签名，无需 DCloud 账号。已安装 AltStore Classic 时，在 **Sources（来源）→ ＋** 中添加：

```text
https://github.com/Kyosee/MoreBit/releases/latest/download/altstore.json
```

<details>
<summary><strong>首次安装、添加订阅源与续签</strong></summary>

#### 1. 安装 AltStore Classic

在电脑上安装 AltServer，连接设备并按官方说明安装 AltStore Classic：

[Windows 安装指南](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows) · [macOS 安装指南](https://faq.altstore.io/altstore-classic/how-to-install-altstore-macos)

按设备提示信任开发者；iOS 16 及以上如有提示，还需开启「设置 → 隐私与安全性 → 开发者模式」。

#### 2. 添加 MoreBit 订阅源

打开手机上的 **AltStore → Sources（来源）→ ＋**，粘贴上方订阅源地址并确认添加。

在 Browse（浏览）中找到 **余点 MoreBit** 并安装。后续稳定版会通过同一订阅源提供更新，无需重新添加地址。

#### 3. 续签与更新

| 事项 | 说明 |
| :--- | :--- |
| 免费 Apple ID | 签名通常有效 7 天；在到期前使用 AltStore 的 Refresh / Refresh All 续签，以工具提示为准 |
| 连接电脑 | 安装和续签时保持 AltServer 运行，按官方说明使用 USB 或同一局域网连接 |
| 安装数量 | 免费账号通常最多同时启用 3 个侧载 App，包含 AltStore 本身 |
| 升级与数据 | 尽量使用同一 Apple ID 覆盖更新，提前备份账本；不要为了更新先卸载应用 |

</details>

<details>
<summary><strong>手动安装 IPA / 使用 Sideloadly</strong></summary>

1. 从 [Releases](https://github.com/Kyosee/MoreBit/releases/latest) 下载 `_ios_unsigned.ipa`。
2. 在 AltStore 的 **My Apps → ＋** 中选择 IPA，或在电脑上使用 [Sideloadly](https://sideloadly.io/) 连接设备并导入 IPA。
3. 使用自己的 Apple ID 完成签名，按所选工具的提示安装和续签。

IPA 不能像 APK 一样直接点击安装。本订阅源用于 **AltStore Classic**，不适用于需要 Apple 公证的 AltStore PAL。只在自己的电脑和所选工具中登录 Apple ID，不向项目维护者提供密码或验证码。

</details>

## 开始使用

首次打开是空账本，可以从最需要的部分开始：

| 步骤 | 建议操作 |
| :--- | :--- |
| **1 · 记下第一笔** | 添加日常使用的资金账户，记录一笔收入或支出；有历史账本时也可先导入 |
| **2 · 整理资产与计划** | 添加存款或投资，设置本月预算、还款计划或心愿目标 |
| **3 · 留好备份** | 导出账本；需要在多台设备间使用时，再配置 WebDAV 同步 |

桌面非输入状态下，按 <kbd>N</kbd> 记账，按 <kbd>Esc</kbd> 返回上一页。

### 更轻松地记录资产

可以先记名称和当前金额，再补充类型、份额与收益资料；也可以从持仓截图整理草稿，核对后保存。

<details>
<summary><strong>资产类型、资金账户与快捷模板</strong></summary>

添加资产先选类型，再填写对应资料：定期与大额存单、活期、理财、场外基金、股票与场内基金、债券，以及其他资产。银行、平台和产品名称均可自行填写，不受快捷模板限制。

基金、股票和理财可先按当前金额记录，也可切换到份额模式填写份额与净值；日期与低频选项按需展开。定期按实际存单填写期限，不确定计息口径时先保存金额。

日常收付款余额记在资金账户，单独跟踪的存款和投资记在资产，同一笔钱只记一处。基金入口注明了申购赎回与场内交易的区别；债券基金按基金记录。历史利率只提示同机构、同类存款，定期还需存期一致，并由用户核对后填入。

暂时不确定类型时，选“其他 / 暂不确定”，填写名称和当前金额即可，不会自动归成理财或估算收益，之后可补充类型。常见产品模板收在可选的搜索入口，朝朝宝、建信现金添利等只是快捷填充示例；未匹配的名称也可继续选择类型。资产列表和详情都可直接编辑，已有收益记录会保留。

新建资产时选择资金来源会同步记录转出，编辑本金或买入日期会修正对应原流水；若该流水已另行修改或删除，会提示先核对。

</details>

<details>
<summary><strong>本地截图识别与收益记录</strong></summary>

选择最多 **4 张同一笔持仓的截图**，在设备本地识别并整理草稿。首次使用需下载模型；支持的设备可缓存模型和运行资源供离线使用。

原图不上传或同步，保存前需核对金额、日期与币种；旧设备和微信小程序可粘贴系统提取的文字。曲线从已有记录开始，收益缺失留空，补录会修正相应记录；更新当前金额不会重复扣除买入资金。

</details>

<details>
<summary><strong>行情来源、更新方式与平台限制</strong></summary>

| 行情更新 | 支持范围与说明 |
| :--- | :--- |
| 基金与货币基金 | 输入 6 位基金代码，核对名称和份额类别后关联天天基金数据。普通基金更新净值；货币基金更新七日年化与万份收益 |
| 沪深股票与场内基金 | 输入沪深代码并确认产品，使用腾讯财经公布的价格 |
| 更新时机 | 开启后在打开应用及前台每 5 分钟检查，也可手动更新；页面显示数据日期。失败保留原记录，不会把参考收益自动记为到账收入 |
| 产品组合 | 朝朝宝等入口可能对应多个产品，没有统一基金代码。可手动记录余额，或按实际持有产品分别添加 |
| 平台限制 | 网页请求受行情服务的跨域和访问策略影响，基金查询可能返回“暂不可用”，此时可手动填写；安装版使用原生请求。小程序需配置行情服务的 HTTPS 合法域名 |

行情可能延迟，页面中的估算只用于记账参考，余额和实收收益以购买平台为准。

</details>

## 数据与同步

在 **设置 → 数据同步** 中填写自己的 WebDAV 文件夹地址、用户名和授权密码。本机先保存，修改后约 3 秒同步；回到前台、网络恢复及前台每 5 分钟检查更新。

| 设置 | 说明 |
| :--- | :--- |
| 服务地址 | 先创建专用文件夹。公网推荐 HTTPS，HTTP 仅建议用于受信任的局域网 |
| 同步格式 | 可选 v1 单文件 `morebit-ledger-v1.json` 或 v2 按年份分片 |
| 密码保存 | 桌面使用系统凭据库；手机和网页默认不记住密码，可主动选择保存到本机应用数据 |
| 端到端加密 | 默认同步明文 JSON。启用后使用独立口令加密新写入的文件；首次上传即加密时，请先开启加密再连接新的空文件夹，并保管好口令 |
| 更换服务 | 先断开连接，本机账本会保留。连接信息仅保存在本机，JSON 导出只包含账本 |

旧版本账本中的财务记录会保留，已移除功能的数据不再进入新备份和同步记录。

<details>
<summary><strong>WebDAV 服务兼容要求</strong></summary>

- 服务需支持 GET、条件 PUT（`If-Match` / `If-None-Match`）和强 ETag。
- 网页版需允许对应来源、请求头及 GET / PUT / OPTIONS，并暴露 ETag；HTTPS 网页通常无法访问 HTTP 同步服务。
- 微信小程序需配置 HTTPS 合法域名。
- 桌面和手机安装包使用 Rust 原生请求通道，不受浏览器跨域和混合内容限制；Android 使用公共根证书，暂不支持自签名网盘证书。
- 旧账号服务的连接信息不会自动迁移为 WebDAV。

</details>

## 开发指南

客户端使用 **Vue 3 + TypeScript + uni-app**，原生安装包使用 **Tauri 2 + Rust**。

需要 **Node.js 22.18+**。克隆仓库并启动网页开发环境：

```sh
git clone https://github.com/Kyosee/MoreBit.git
cd MoreBit/apps/client
npm ci
npm run dev:h5
```

浏览器打开 `http://127.0.0.1:5173`。

| 目录 | 用途 |
| :--- | :--- |
| `apps/client` | uni-app / Vue 客户端，提供网页和微信小程序页面 |
| `apps/desktop` | Tauri 2 原生外壳，供 Windows、macOS、Linux、Android 和 iOS 使用 |
| `.github/workflows` | 云端构建、安装验证、发布与 AltStore 订阅源更新 |
| `release-notes` | 各版本更新说明 |

<details>
<summary><strong>其他平台与原生工程</strong></summary>

| 平台 | 开发入口 |
| :--- | :--- |
| 微信小程序 | 在 `apps/client` 运行 `npm run dev:mp-weixin`，导入 `dist/dev/mp-weixin`；真机或发布前配置 `src/manifest.json` 中的 `mp-weixin.appid` |
| 桌面 | 准备 Tauri 所需的 Rust 和系统依赖，在 `apps/desktop` 运行 `npm ci`、`npm run dev`；客户端依赖需先安装 |
| Android / iOS | 工作流在 GitHub Runner 上初始化移动工程并构建，复用 H5 页面，无需 DCloud AppID |

应用内图标为 `apps/client/src/static/art/logo.png`，原生图标从 `apps/desktop/app-icon.png` 自动生成。

Android 初始化后需将 `apps/desktop/src-tauri/android/MainActivity.kt` 覆盖到生成工程的 `app/src/main/java/app/morebit/mobile/MainActivity.kt`，为系统栏、屏幕缺口和键盘保留安全区域；工作流已自动处理。

</details>

### 本地验证

在仓库根目录运行以下命令；订阅源测试使用 Python 3.12+ 标准库，无需额外安装 Python 包。

```sh
node --test apps/client/tests/*.test.mjs
npm --prefix apps/client run typecheck
python -m unittest discover -s .github/scripts -p 'test_*.py' -v
```

测试覆盖记账、预算、资产收益、合同付息、还款、备份兼容、WebDAV 同步，以及 AltStore 元数据与权限提取。本地测试不等同于手机真机或正式安装包验收。

### 发布维护

<details>
<summary><strong>发布工作流与维护说明</strong></summary>

正式构建、签名、打包与发布均使用 **GitHub 托管 Runner**。

| 工作流 | 职责 |
| :--- | :--- |
| [Release packages](https://github.com/Kyosee/MoreBit/actions/workflows/release.yml) | 先测试和类型检查，再构建。`platform` 可选全部或单个平台；`publish_run` 可发布已有、通过验证且与版本标签一致的全平台产物 |
| [Android installation check](https://github.com/Kyosee/MoreBit/actions/workflows/android-check.yml) | 独立安装 APK、检查启动并保存截图和日志；可填写既有构建 run ID 重跑，避免重新编译 |
| [AltStore source](https://github.com/Kyosee/MoreBit/actions/workflows/altstore.yml) | 正式发布后更新订阅源；也可手动运行，为当前稳定版生成或修复 `altstore.json` |

AltStore 工作流从已发布 IPA 读取版本、构建号、最低系统版本和权限，核对下载大小后，将 `altstore.json` 上传到同一 Release。订阅地址始终指向最新稳定版，不使用会过期的 Actions 附件地址。首次接入现有版本时，手动运行一次 **AltStore source** 即可。格式依据 [AltStore 官方源规范](https://faq.altstore.io/developers/make-a-source)。

#### 签名、缓存与发布注意事项

- Android 签名使用 Actions Secrets：`MOREBIT_ANDROID_KEYSTORE`（Base64 PKCS#12）和 `MOREBIT_ANDROID_STORE_PASSWORD`，密钥别名为 `morebit`。后续版本必须沿用同一密钥以支持覆盖升级。
- iOS 提供未签名 IPA，由安装者使用自己的 Apple ID 签名与续期。
- Rust 缓存按平台保存，Android 额外缓存 Gradle 依赖；缓存只来自 GitHub 托管 Runner。
- 失败任务可选择 **Re-run failed jobs**；正式发布的版本标签必须指向通过验证的构建提交。
- 不提交或上传密钥、密码、本地配置及本机缓存。

</details>

## 反馈与贡献

欢迎通过 [Issues](https://github.com/Kyosee/MoreBit/issues) 提交问题或功能建议，也欢迎提交改进代码、文档和使用体验的 Pull Request。

反馈问题时，请附上应用版本、设备与系统版本、复现步骤，以及已隐去个人信息的截图。提交代码前，请运行上面的[本地验证](#本地验证)，并简要说明改动目的与验证结果。
