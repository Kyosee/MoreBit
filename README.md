# 余点 MoreBit

余点是一个个人账本。记下一笔支出，就能看到这个月还可以花多少、离心愿还有多远，以及住在小屋里的伙伴今天有了什么变化。

## 运行开发版

使用 Node.js 22.18 或更新版本。正式客户端首次打开为空账本，以设备当天的日期记账。

```sh
cd apps/client
npm ci
npm run dev:h5
```

开发预览默认在 `http://127.0.0.1:5173`。总览、账本、资产、心愿和小屋使用独立路由。桌面键盘按 N 记账，Esc 返回上一页。

| 功能 | 当前入口 |
| --- | --- |
| 收支与分类 | 「记一笔」支持 56 种日常支出及 9 种收入预设。最近用过的分类可以直接点选，展开后可搜索或自行命名。固定账单和退款单独记账 |
| 预算与资产 | 总览设置工资、固定预留和按月储蓄。资产页手工登记六类持仓，自定义机构、存款凭证、到期提醒与转存方式。已到账与按日均摊预算可切换 |
| 心愿 | 支持多个目标、期初已攒、结余分配比例、存入与转出。已确认的 30 天记录用于预测，记录不足时按每月储蓄计划估算 |
| 像素小屋 | 支持按物种选伙伴、记账回应、零支出日和家具奖励。美术使用 TeleAPI 静态原画，在本地对齐、裁切并编码动画。[制作记录](art/asset-production.md) |
| 多端同步 | 设置页可关联同一服务与账号。本机先保存，联网再同步。遇到同一笔记录的双端修改，可核对并选择保留的版本 |

### 其他平台

| 平台 | 开发或构建入口 |
| --- | --- |
| 微信小程序 | 在 `apps/client` 运行 `npm run dev:mp-weixin`，用微信开发者工具导入 `dist/dev/mp-weixin`。真机或发布前在 `src/manifest.json` 填写自己的 `mp-weixin.appid`，并配置同步服务的 HTTPS 合法域名 |
| iOS、Android | 运行 `npm run dev:app` 生成调试资源，与 DCloud 真机调试工具配合使用。正式原生包还需 DCloud AppID、平台签名和相应渠道配置 |
| Windows、macOS | `apps/desktop` 使用 Tauri 2，开发时运行 `npm ci` 与 `npm run dev`。手动运行 GitHub 的 `Desktop packages` 工作流可在托管 Runner 构建 Windows x64 安装程序和 macOS 通用 DMG |

### 同步服务

`apps/server` 使用 Node.js 和 PostgreSQL。配置 `DATABASE_URL` 与 `MOREBIT_ORIGINS`（逗号分隔的网页来源），然后执行 `npm ci` 和 `npm start`。默认监听 `127.0.0.1:8787`。部署时可配置 `HOST`、`PORT`，用 HTTPS 反向代理提供服务。初次启动在指定数据库创建业务表，设备设置页填写同一服务地址。

### 验证

```sh
node --test apps/client/tests/*.test.mjs docs/prototype/tests/assets.test.cjs
npm --prefix apps/client run typecheck
```

服务集成测试需要可写的测试数据库。设置 `TEST_DATABASE_URL` 后运行 `npm --prefix apps/server test`，覆盖独立账号、两台设备、并发写入、重复提交、删除与冲突。

### 设计草图

早期浏览器示例使用固定日期和虚构数字，独立于正式账本。[桌面草图](docs/prototype/index.html) · [手机草图](docs/prototype/phone.html) · [资产直达](docs/prototype/assets.html) · [产品方案](docs/superpowers/specs/2026-11-27-morebit-design.md)
