# 余点 MoreBit

余点是一个个人账本，用于记录收支、管理存款与投资、核对实际收益，并计算本月可花预算与心愿进度。

项目围绕记账、预算、资产收益、还款和心愿储蓄展开，数据默认保存在本机，可选 WebDAV 同步。

## 纯记账首版 1.0.1

在 GitHub 的「Release packages」运行页面下载对应平台的构建产物。此前发布的 1.0.0 仍可在历史版本中下载。[各平台构建](https://github.com/Kyosee/MoreBit/actions/workflows/release.yml) · [历史版本 1.0.0](https://github.com/Kyosee/MoreBit/releases/tag/v1.0.0)

| 平台 | 文件与安装方式 |
| --- | --- |
| Android 7.0+ | `MoreBit_1.0.1_android.apk`，支持 ARM64、ARMv7 和 x86_64。下载后允许当前浏览器或文件管理器安装应用，再打开 APK；以后使用同一签名的新版覆盖安装 |
| iOS / iPadOS 15+ | `MoreBit_1.0.1_ios_unsigned.ipa`，需要在电脑上用 [AltStore Classic](https://altstore.io/) 或 [Sideloadly](https://sideloadly.io/) 配合自己的 Apple ID 签名侧载。IPA 不能直接点击安装，不需要 DCloud 账号；签名和续期由所选工具完成 |
| Windows x64 | 下载 `.exe` 安装程序。首次安装可能提示未知发布者；确认来源为本仓库后继续 |
| macOS Intel / Apple Silicon | 下载通用 `.dmg`，将 MoreBit 拖入 Applications。当前为 ad-hoc 签名，未获 Apple 公证；若系统拦截，可在「系统设置 → 隐私与安全性」允许打开 |
| Linux x64 | Ubuntu 24.04 或兼容发行版使用 `.deb`；也可给 `.AppImage` 添加执行权限后运行 |
| 微信小程序 | 解压 `MoreBit-weixin`，使用微信开发者工具导入目录。真机调试和发布需要自己的 AppID，使用 WebDAV 还需配置 HTTPS 合法域名 |
| 网页版 | `MoreBit_1.0.1_web.zip` 解压后部署到静态网站服务器，通过浏览器访问；不支持直接用 `file://` 打开 |

iOS 安装时只需你在自己的电脑和侧载工具中登录 Apple ID、连接设备并按提示信任。免费 Apple ID 通常需要每 7 天续签，请以工具提示为准；不要把密码或验证码发给项目维护者。更新或重装前建议导出备份或完成 WebDAV 同步。

## 运行开发版

使用 Node.js 22.18 或更新版本。正式客户端首次打开为空账本，以设备当天的日期记账。

```sh
cd apps/client
npm ci
npm run dev:h5
```

开发预览默认在 `http://127.0.0.1:5173`。总览、账本、统计、资产、收益、付息、心愿使用独立路由。手机使用底栏，平板窄侧栏，桌面完整侧栏；非输入状态按 N 记账，Esc 返回上一页。

| 功能 | 当前入口 |
| --- | --- |
| 收支与分类 | 「记一笔」有 14 组、99 种支出，另有 14 种收入和 8 种退款。录入页八个常用项可直接点选；完整分类支持分组、搜索日常叫法和自定义。补账可点「昨天」「保存并再记一笔」 |
| 预算与资产 | 总览设置工资、固定预留和按月储蓄。资产页手工登记六类持仓，自定义机构、存款凭证、到期提醒与转存方式。已到账与按日均摊预算可切换 |
| 流水查询 | 账本按月份和日期整理，支持收支/退款筛选、分类筛选及备注、金额、日期搜索。收入不包含退款，退款单独冲减支出 |
| 收支统计 | 账本进入独立统计页，查看月收入、净支出、结余、分类占比及近六个月对比。点击分类回到对应流水 |
| 收益到账 | 总览「查看收益」或资产页「收益明细」进入独立页面；区分实际到账、合同利息估算与理财参考估算。到账记录可新增、修改和删除，联动流水及预算 |
| 合同付息 | 到期、月、季、半年、年付息计划；按期核对部分到账与结清。跨月实收按计息天数分配；旧到账在原记录上补期间，避免重复 |
| 短页面 | 首页最近 3 笔；流水每页 6 笔、资产每页 4 项、付息每页 2 期；统计和收益按标签查看；新增资产分两步 |
| 心愿 | 支持多个目标、期初已攒、结余分配比例、存入与转出。账本页可确认今日零支出；有记录的天数少于 7 天时按储蓄计划估算，7 至 29 天结合计划与实际情况，满 30 天按实际记录推算 |
| 多端同步 | 设置 → 数据同步，填写自己的 WebDAV 文件夹、用户名及授权密码。本机先保存，修改后约 3 秒同步；回到前台、网络恢复及前台每 5 分钟检查。不同记录合并，同一条双端修改保留冲突供选择 |
| 外观主题 | 设置 → 偏好设置，可选跟随系统、浅色、深色。记住本机选择，适配卡片、表单、图表与导航 |

### 其他平台

| 平台 | 开发或构建入口 |
| --- | --- |
| 微信小程序 | 在 `apps/client` 运行 `npm run dev:mp-weixin`，用微信开发者工具导入 `dist/dev/mp-weixin`。真机或发布前在 `src/manifest.json` 填写自己的 `mp-weixin.appid`，并配置同步服务的 HTTPS 合法域名 |
| iOS、Android | 正式安装包复用 `apps/desktop` 的 Tauri 2 外壳和 H5 页面，无需 DCloud AppID。移动工程在 GitHub Runner 上通过 `tauri android init` / `tauri ios init` 生成；iOS 输出供用户自行签名的 IPA |
| Windows、macOS、Linux | `apps/desktop` 使用 Tauri 2，开发时运行 `npm ci` 与 `npm run dev`。手动运行 GitHub 的 `Release packages` 工作流构建全部平台 |

应用内 Logo 使用 `apps/client/src/static/art/logo.png`。桌面和手机安装包通过 `apps/desktop/app-icon.png` 生成原生图标，桌面开发和正式构建均会自动生成所需尺寸。

Android 工程初始化后需将 `apps/desktop/src-tauri/android/MainActivity.kt` 覆盖到生成工程的 `app/src/main/java/app/morebit/mobile/MainActivity.kt`。工作流已自动处理；该入口为状态栏、导航栏、屏幕缺口与键盘保留安全区域。

### WebDAV 同步

当前客户端直接使用 WebDAV，无需注册 MoreBit 账号。先在网盘或自建服务（如局域网 NAS）创建专用文件夹，再在设置填写 HTTP 或 HTTPS 文件夹地址、用户名与授权密码（公网环境推荐使用 HTTPS，HTTP 仅建议在受信任的局域网使用）。设置中可选 v1 单文件 `morebit-ledger-v1.json` 或 v2 按年份分片。连接信息保存在本机，JSON 导出只包含账本。更换网盘或账号前先断开连接，本机数据会保留。原账号服务连接不会自动迁移为 WebDAV。

服务需支持 GET、条件 PUT（If-Match / If-None-Match）及强 ETag。网页版还需允许其来源、请求头、GET/PUT/OPTIONS，并暴露 ETag 响应头（若网页版部署在 HTTPS 下，浏览器通常会拦截明文 HTTP 混合内容）；微信小程序受平台限制仍需配置 HTTPS 合法域名。桌面和手机安装包使用 Rust 原生请求通道，不受浏览器跨域和混合内容限制。桌面密码使用系统凭据库；手机及网页默认不记住密码，可明确选择保存在本机应用数据中，未记住时重启需重新填写。Android 使用随应用提供的公共根证书验证 HTTPS，暂不支持自签名网盘证书。默认同步明文 JSON。启用端到端加密后，客户端使用独立口令加密新写入的文件。需要整份账本从首次上传就加密时，请使用新的空文件夹，并在首次连接前启用加密。请妥善保管口令。


### 验证

```sh
node --test apps/client/tests/*.test.mjs
npm --prefix apps/client run typecheck
```


测试覆盖记账、预算、资产收益、合同付息、还款、备份兼容与 WebDAV 同步。旧版本账本中的财务记录会保留，已移除功能的数据不再进入新备份和同步记录。

正式构建、签名、打包及发布使用 GitHub 托管 Runner。本地测试不等同于 Android、iOS、微信真机、真实 WebDAV 服务或正式安装包验收。

### 发布维护

`Release packages` 工作流先运行测试和类型检查，再生成各端安装包及网页压缩包。Android 签名材料仅通过 GitHub Actions Secrets `MOREBIT_ANDROID_KEYSTORE`（Base64 PKCS#12）和 `MOREBIT_ANDROID_STORE_PASSWORD` 提供，密钥别名为 `morebit`；后续版本必须沿用同一密钥，才能覆盖升级。密钥、密码和本地配置不得提交或上传为构建附件。

手动运行时，`platform` 默认选择 `all`，也可只构建 Windows、macOS、Linux、Android、iOS、网页或微信小程序；测试和类型检查始终执行。Rust 依赖编译缓存按平台保存，Android 另缓存 Gradle 依赖与包装器；缓存只来自 GitHub 托管 Runner。首次构建、工具链或依赖升级后仍可能较慢，后续命中缓存时可减少重复编译。

Android 的 APK 构建和模拟器安装检查使用独立 Runner，先保存签名 APK，再验证启动并保存截图和诊断日志。某个任务失败时，在该次运行选择「Re-run failed jobs」即可。调整检查脚本后，也可手动运行 `Android installation check`，填入已有构建的 run ID，直接复用 APK，避免重新编译。

正式发布时，将新版本标签指向通过验证的同一提交，使用该运行产物创建 Release。微信小程序提供可导入的工程。
