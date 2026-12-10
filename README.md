# 伯索 PC SDK 示例（PlasoSdkPcSample）

本仓库提供伯索开放平台 **PC 端（Web & Electron）** 的完整接入示例，涵盖**Web 课堂 SDK**、**Electron 课堂 SDK**、**历史课堂播放器 SDK**、**云学堂模块化 SDK** 以及**服务端录制/转码配套页**。

浏览器示例使用原生 ES 模块，无需构建即可运行。完整接口参数与平台能力说明见 [伯索开放平台文档](https://open.plaso.cn/) 与 [SDK 接入总览](https://open.plaso.cn/doc-9691767)。

---

## 一、先选接入路线

开工前建议先确认自己的业务接入形态。大多数业务接入使用前三项（签名 query 驱动的单点课堂/回放能力）；如需整体嵌入云学堂业务页面，再选用「云学堂模块化 SDK」：

| 接入路线 | 适用场景 | 鉴权方式 | 支持角色 | 本仓库示例版本 | 官方文档 |
|---|---|---|---|---|---|
| **Web 课堂 SDK** | 在浏览器中直接进入单次实时课堂 / 极速课堂 | 业务服务端签发**课堂 query**（`appType=liveclassSDK`） | **仅学生、监课**（不支持老师/助教） | `1.74.111`（伯索 CDN） | [Web SDK 概述](https://open.plaso.cn/doc-9691789) |
| **Electron 课堂 SDK** | 在桌面客户端进入单次实时/极速课堂，或进行本地微课录制与上传 | 课堂使用**签名 query**；微课本地录制无需 query，上传时取签 | 主讲、助教、学生 | `@plasosdk/plaso-electron-sdk@1.3.22` | [Electron SDK 概述](https://open.plaso.cn/doc-9691796) |
| **历史课堂播放器** | 在页面中播放历史课堂回放 | 业务服务端签发**回放 query**（`appType=player`） | 通用回放 | `1.74.111`（伯索 CDN） | [播放器 SDK 概述](https://open.plaso.cn/doc-9691816) |
| **云学堂模块化 SDK** | 在自有 Web / Electron 应用中整体嵌入**作业、课堂列表、资料中心**等云学堂业务页 | 业务服务端签发**用户访问 Token**（`getToken`） | 老师、助教、学生 | `@plasosdk/client-sdk@3.1.0` | [PC 接入指南](https://open.plaso.cn/doc-9691829) |

> **浏览器与环境说明**
> - Web 端建议使用 PC 端 **Chrome 100+ / 新版 Edge**，不支持手机浏览器。
> - 生产环境页面（含 iframe 宿主页）**必须部署在 HTTPS 下**，否则无法调用摄像头与麦克风；本机联调可使用 `http://localhost` 或 `http://127.0.0.1`。
> - 所有示例页面只在内存中使用签名或 Token，不做本地持久化。

---

## 二、快速上手

### 1. 运行浏览器示例（两种方式）

- **方式 A：本地一键联调服务（推荐，开箱体验「从业务后端获取」与动态换签）**

  ```sh
  npm ci
  PLASO_APP_ID=你的appId PLASO_APP_KEY=你的appKey npm run dev
  ```

  `server/dev-server.cjs` 仅监听本机 `127.0.0.1:8080`，同时托管静态页面并提供本地 `/demo-api/class/query`、`/demo-api/player/query`、`/demo-api/cloud-recorder/query`、`/demo-api/client/token` 等联调接口。如需体验模块化 SDK 的后端 Token 签发，额外设置 `PLASO_LOGIN_NAME`（及可选 `PLASO_CLIENT_USER_TYPE=student|teacher|assistant`）。

- **方式 B：纯静态服务（配合手动粘贴签名体验）**

  ```sh
  npm ci
  npm start
  ```

启动后打开 [http://127.0.0.1:8080/](http://127.0.0.1:8080/) 即可浏览全部入口：

| 示例入口 | 适用角色 / 用途 | 接入要点 |
|---|---|---|
| [Web 课堂 SDK · 学生上课](web/live/live.html) | 学生（`listener`） | 支持实时与极速课堂，支持 URL 接入或 JS SDK 嵌入（含私有课件、16:9 资料中心） |
| [Web 课堂 SDK · 监课](web/monitor/monitor.html) | 监课（`monitor`） | 无声旁观课堂，不入成员列表、不互动；URL 带 `?meetingId=...` 可自动取签嵌入 |
| [历史课堂回放](player/player.html) | 历史课堂（`appType=player`） | URL 带 `?recordId=...` 自动取签；JS SDK 示例演示自定义控制条与切换回放 |
| [Electron 桌面示例](electron) | 主讲 / 助教 / 学生 / 微课 | 独立桌面窗口，启动后可在模式选择页自由切换，或通过根目录脚本直达 |
| [云学堂模块化 SDK](client-sdk/index.html) | 老师 / 助教 / 学生 | 输入用户访问 Token 或由后端签发，打开作业、课堂列表、资料中心 |
| [实时课堂云录制](cloud-recorder/cloud-recorder.html) / [历史课堂转 MP4](player-recorder/player-recorder.html) | 伯索录制/转码服务自动访问 | 需部署到自有 HTTPS 站点，普通体验无需手动打开 |

### 2. 命令行生成单次联调签名

若使用纯静态服务或需手工验证特定签名，可用内置脚本 [query.js](query.js) 在终端生成已签名 query（注：`PLASO_APP_KEY` 与开放平台文档中的 `signKey` 为**同一把密钥**，仅存放在服务端；多人同时进课请设置不同的 `PLASO_LOGIN_NAME`）：

```sh
# 学生进入实时课堂
PLASO_APP_ID=你的appId PLASO_APP_KEY=你的appKey node query.js live class-001 listener

# 监课进入极速课堂（自动签入 d_lowLatencyClass=1）
PLASO_APP_ID=你的appId PLASO_APP_KEY=你的appKey node query.js live class-001 monitor --fast

# 主讲进入实时课堂并开启进课自动加载课件（自动签入 d_preload=1）
PLASO_APP_ID=你的appId PLASO_APP_KEY=你的appKey node query.js live class-001 speaker --preload

# 历史课堂回放
PLASO_APP_ID=你的appId PLASO_APP_KEY=你的appKey node query.js player record-001
```

> 正式环境务必在业务后端算签：所有业务字段先按字典序排序参与 HMAC-SHA1 签名，最后再进行 URL 编码拼接为 query。运行 `node query.js --help` 可查看全部选项与环境变量。

### 3. 运行 Electron 桌面示例

在仓库根目录直接执行快捷脚本（无需手动切换目录）：

```sh
npm run electron:install     # 首次安装桌面依赖（自动附加 --install-strategy=shallow）

npm run electron             # 启动模式选择页（可在界面内切换课堂 SDK、微课与模块化 SDK）
npm run electron:live        # 直达 Electron 课堂 SDK：实时与极速课堂
npm run electron:lesson      # 直达 Electron 课堂 SDK：本地微课录制
npm run electron:client      # 直达云学堂模块化 SDK：独立窗口模式
npm run electron:pack        # 在目标平台构建未压缩的可运行包
```

---

## 三、目录结构

```text
PlasoSdkPcSample/
├── index.html                  # 示例导航首页
├── package.json                # 根目录统一入口脚本（Web、本地联调服务、Electron、测试）
├── query.js                    # 本地命令行签名脚本与算签核心（signParams / build*Query）
├── web/
│   ├── live/                   # Web 课堂 SDK · 学生上课示例
│   └── monitor/                # Web 课堂 SDK · 监课示例
├── electron/                   # Electron 桌面工程（启动器 + 课堂 SDK + 微课 + 模块化 SDK 宿主）
├── player/                     # 历史课堂回放示例（播放器 SDK）
├── client-sdk/                 # 云学堂模块化 SDK 页面（Web 内嵌与 Electron 宿主共用）
├── cloud-recorder/             # 实时课堂云录制托管页（供伯索录制服务访问）
├── player-recorder/            # 历史课堂转 MP4 托管页（供伯索转视频服务访问）
├── common/                     # 公共样式、启动表单、SDK 加载、后端接口契约（mock.js）与资料中心
├── server/
│   ├── dev-server.cjs          # 本地一键联调服务（静态页面 + /demo-api/* 签发接口）
│   └── client-token.cjs        # Express 用户访问 Token 接口参考实现
└── tests/                      # 自动化测试套件（Playwright + Node Test）
```

---

## 四、各能力接入说明

### 1. Web 课堂 SDK 与历史课堂回放

- **URL 接入 vs JS SDK 嵌入**：
  - **实时/极速课堂**：普通观看推荐使用 **URL 接入**（可直接显示公开文件及伯索存储预解析课件）；需要动态换签（`getQuery`）、查看私有/自有存储预解析课件，或开启 16:9 学生资料中心时，请选择 **JS SDK 嵌入**。
  - **历史课堂回放**：**URL 接入**直接使用自带控制条的内置播放页；需要自定义播放控制条，或回放中包含以 `info` 方式插入的私有/自有存储预解析资源时，请选择 **JS SDK 嵌入**。
- **极速课堂参数**：须在签名前加入 `d_lowLatencyClass=1`。通过 URL 直达进入 Web 课堂时，可附加 `?meetingId=class-001&d_lowLatencyClass=1` 通知业务后端签发极速课堂签名。
- **签名有效期与换签**：后端模式在签名前后由 `getQuery` 回调自动换签（本地联调可通过 `PLASO_VALID_TIME=90 npm run dev` 验证短有效期自动换签）；手动粘贴模式不支持换签，请使用有效期覆盖完整体验时长的签名。课堂（`appType=liveclassSDK`）与播放器（`appType=player`）的签名不可混用。

---

### 2. Electron 课堂 SDK 与本地微课录制

- **模式启动与打包**：
  - `npm run electron` 打开模式选择页（打包后的 `.app`/`.exe` 直接双击也会进入此页，可一站体验所有桌面模式）。
  - `npm run electron:live` / `npm run electron:lesson` 分别直达实时课堂和微课录制入口。
  - `npm run electron:pack` 在目标平台构建未压缩的可运行包（自动打入共用页面资源与 `lib/agora-v4`）。
- **依赖与运行环境**：示例基于 Electron `22.3.27`，须在目标操作系统和架构下安装依赖（安装脚本需联网下载原生组件）。主进程初始化同一份 `@electron/remote` 并调用 `initRemoteMain`，渲染进程调用 SDK。macOS 上按需授予摄像头、麦克风与屏幕录制权限。
- **微课录制与上传**：
  - 本地录制无需课堂 query，填写 `loginName`、`userName` 和 `topic` 即可开始。
  - 每份微课使用独立本地目录，保存在应用用户数据目录的 `mini-lessons/` 下；保存草稿后，同一用户可从「新建或继续草稿」继续录制。
  - 制作完成触发 `onMiniLessonFinishedFn` 后，示例会在**微课窗口仍打开时**请求业务后端获取上传签名和 OSS 临时凭证，并调用 `uploadMiniLesson`。上传失败时保留本地文件，可在关闭窗口前点击「重试上传微课」。
  - 微课支持插入普通文件与自有存储预解析课件（不支持伯索存储预解析课件）。

---

### 3. 资料中心与文件预解析

在课堂内打开「资料中心」可按资源来源插入课件；自有存储预解析模式还支持从业务文件列表选择已解析文件、上传新文件并刷新解析状态（仅状态为「可插入」的文件可选中）：

| 资源来源 | 插入方式与说明 | 是否需要 URL 回调 |
|---|---|---|
| **公开文件 URL** | `insertObject({ type, title, url })`，填写公开可访问的 HTTPS 地址 | 不需要 |
| **私有文件** | `insertObject({ type, title, info })`，传入业务文件 ID | 需要（`getExtFileName`） |
| **自有存储预解析课件** | 解析完成后调用 `insertObject({ type, title, info, totalPages })`（PDF / Word / Excel 必填 `totalPages`） | 需要（`getPreParseFileName`） |
| **伯索存储预解析课件** | 实时/极速课堂调用 `insertPreParsedDocument(targetPath, name, legacyFileType)`，手动插入类型码为 `21`（iSpring PPT）/ `100`（PDF）/ `110`（Word）/ `120`（Excel） | **不需要**（复用课堂/回放签名自动加载） |

**分端差异要点**：
- **Web 课堂 SDK**：16:9 课堂中，配置 `supportStudentCloudBox: true`、`showResourceCenter` 及 `openFileMode: 1` 后，持有画笔权限的学生可打开资料中心插入课件；监课仅可查看，不支持打开资料中心。
- **Electron 课堂 SDK**：实时课堂窗口就绪后即可插入资源。主讲或未被限制权限的助教（以机构设置为准）在签入 `d_preload=1` 并实现 `onGetPreloadFilesFn` 后，可实现**进课自动加载伯索存储预解析课件**：
  - 预加载类型码：`210`（PPT）、`1000` / `1010`（PDF 单页/连续）、`1100` / `1110`（Word 单页/连续）、`1200`（Excel）。
  - 返回本课完整清单，服务端去重后最多自动打开前 3 份不同路径的课件；无课件返回 `[]`，取不到完整清单时返回 `null`。

---

### 4. 云学堂模块化 SDK（`@plasosdk/client-sdk`）

#### Web 内嵌方式

启动 `npm run dev` 或 `npm start` 后，打开首页的「云学堂模块化 SDK」。示例从 jsDelivr 加载固定版本 ES 模块，使用 `platform: 'plaso'` 与生产环境（Token 须由同一环境签发）。

```js
import { PlasoClient, PlasoContentType } from 'https://cdn.jsdelivr.net/npm/@plasosdk/client-sdk@3.1.0/dist/index.mjs';

// token 来自当前登录用户；container 为已挂载且设置了明确宽高的 DOM 元素
const client = new PlasoClient({ token, container, platform: 'plaso' });
await client.createModule(PlasoContentType.NHOMEWORK);  // 作业
await client.createModule(PlasoContentType.LIVECLASS);  // 切换到课堂列表
await client.createModule(PlasoContentType.RESOURCES);  // 切换到资料中心
const nextContainer = client.destroy();                 // destroy 会替换原节点，下次创建请使用返回值
```

#### Electron 独立窗口方式

执行 `npm run electron:client` 直达，或执行 `npm run electron` 在模式选择页点击「云学堂模块化 SDK」：

- **独立窗口**：作业、课堂列表、资料中心各自打开独立窗口；重复点击同一模块会聚焦已有窗口。
- **更换账号与模式切换**：点击「退出并更换账号」会请求关闭模块窗口；若正在上课或备课，请先退出课堂并关闭课堂列表，宿主会在旧窗口全部关闭后恢复 Token 表单，此时也可点击顶部「← 切换示例模式」返回启动器。
- **录音转码与重启**：主进程将宿主的 `remoteMain`、`fluent-ffmpeg` 和 `ffmpeg-static` 路径显式传给 `@plasosdk/client-sdk/electron` 的 `init()` 以支持作业录音转码；SDK 触发 `relaunch` 时，宿主在退出后自动以 `--client-sdk` 重启。渲染进程直接从本地 npm 包加载 SDK。详见 [electron/main.js](electron/main.js)。

#### 业务后端获取用户访问 Token

页面携带登录 Cookie 向 `POST /demo-api/client/token` 发送 `{}`：

1. 业务后端根据当前登录态映射到伯索账号 `loginName` 与 `userType`（注意此处取值为 `student`、`teacher` 或 `assistant`，与课堂 query 的 `listener`/`speaker` 不同）。
2. 服务端签名调用伯索 `POST /dataentry/user/getToken`（[接口文档](https://open.plaso.cn/api-120430699)）。
3. 伯索返回 `code: 0` 时，业务后端提取 `obj.token` 并以 `{"token":"…"}` 返回前端。

使用 Node 18+ 与 Express 的服务可直接参考挂载 [server/client-token.cjs](server/client-token.cjs)（需配置环境变量 `PLASO_APP_ID`、`PLASO_APP_KEY`，由已有登录中间件写入 `req.user.plaso`）：

```js
app.post('/demo-api/client/token', requireLogin, require('./server/client-token.cjs'));
```

> 使用 `npm run dev` 时，本地 `/demo-api/client/token` 已内置复用上述实现。生产对接时，请在 [common/mock.js](common/mock.js) 中配置 `API_BASE` 或代理同源 `/demo-api/`；Electron 本地文件页须填写完整地址（生产环境须 HTTPS，本机联调可指向 `http://127.0.0.1:8080/demo-api/`）。

---

## 五、对接客户业务后端

示例所有业务请求集中在 [common/mock.js](common/mock.js) 中。修改 `API_BASE` 或直接替换对应函数即可对接您的业务后端：

- 浏览器默认访问同源 `/demo-api/`；Electron 本地页面须配置为完整的后端地址（生产环境须 HTTPS）。
- 下表为示例约定的接口契约（JSON POST，文件上传为 `multipart/form-data`），您可按实际接口调整。
- 示例请求默认携带 Cookie；跨域部署时请配置受信任来源，并按业务鉴权规则校验用户身份、课堂/文件归属与角色权限。
- **旧版升级提示**：原 `mockCloudRecorderQuery(meetingId)` 与 `mockPlayerQuery(recordId)` 已分别迁入 `getRecordingQuery` 与 `getPlayerQuery`；Web 与 Electron 课堂进课共用 `getClassQuery`。

| POST 路径 | 请求体 | 成功响应 | 本地 `npm run dev` 支持 |
|---|---|---|---|
| `class/query` | `meetingId, userType`（极速或自动加载另带 `d_lowLatencyClass: 1`、`d_preload: 1`） | `{ "query": "已签名课堂参数" }` | 支持 |
| `cloud-recorder/query` | `meetingId` 及双方约定的录制服务鉴权上下文 | `{ "query": "已授权的录制进课参数" }` | 支持 |
| `player/query` | `recordId` | `{ "query": "已签名回放参数" }` | 支持 |
| `files/url` | `info`，例如 `["file",{"id":"video-001"}]` | `{ "url": "短时 HTTPS URL" }` | 需业务后端实现 |
| `files/parsed-url` | `info, suffix`（保留原始路径及查询串） | `{ "url": "解析产物的短时 HTTPS URL" }` | 需业务后端实现 |
| `files/list` | `{}`（查询资料中心解析任务列表） | `{ "files": [{"id":"f1","name":"讲义.pdf","status":"completed","totalPages":12}] }` | 返回空列表 `[]` |
| `files/upload` | `multipart/form-data`，文件字段名 `file` | 返回 HTTP 2xx，由后端发起解析 | 需业务后端实现 |
| `class/preload-files` | `meetingId` | `{ "files": [["机构/课件目录","讲义.pdf",1000]] }`（无课件返回 `[]`，失败返回 `null`） | 支持（默认 `[]`，可用 `PLASO_PRELOAD_FILES` 覆盖） |
| `mini-lesson/upload` | `lessonId, loginName, topic` | `{ "query": "含 recordId、signature 的上传签名", "token": { ... } }`（OSS 临时凭证见微课文档） | 需业务后端实现 |
| `client/token` | `{}`（服务端读取当前登录用户，云学堂模块化 SDK 用） | `{ "token": "用户访问 Token" }` | 支持（需 `PLASO_LOGIN_NAME`） |

> 业务接口失败应返回对应的 HTTP 状态码（可选返回 `{"error": "原因说明"}`，前端会自动展示详情）。资源回调失败时同时向 SDK 返回 rejected Promise。服务端在签发解析产物短时 URL 前须校验 `info` 归属与 `suffix` 合法性（如 `/1.jpg?x-oss-process=...`）。

---

## 六、客户托管录制页（云录制与转 MP4）

在同一 HTTPS 站点按仓库相对路径部署 `common/`、`cloud-recorder/`、`player-recorder/` 及配套业务接口（确保 JS 文件以正确的 JavaScript MIME 类型返回）。以下域名为占位示例：

| 用途 | 服务访问地址示例 | 接入说明 |
|---|---|---|
| **实时课堂云录制** | `https://sdk.example.com/cloud-recorder/cloud-recorder.html?meetingId=class-001` | 与伯索确认录制服务访问地址、鉴权方式和授权进课参数来源；页面凭 `meetingId` 自动取签并进入课堂 |
| **历史课堂转 MP4** | `https://sdk.example.com/player-recorder/player-recorder.html?recordId=record-001` | 业务后端提交转视频任务时可将其传入 `recordUrl`。**含以 `info` 插入的自有存储预解析课件时必须提供**；仅含伯索存储预解析课件时可省略 |

- **网络与鉴权**：伯索录制/转码服务必须能够访问您的部署域名、业务签名接口、SDK 静态资源及课件 URL。若站点默认需要人工登录，请为录制程序单独接入双方约定的鉴权凭证。缺少 ID 时页面展示调用说明，取签失败时展示原因并提供重试。
- **转码页面控制协议**（详参 [历史课堂转视频与下载](https://open.plaso.cn/doc-9691784)）：
  - 转码浏览器须允许媒体自动播放。
  - 播放器就绪后页面调用 `window.upimePlayReady()`；转码程序通过 `window.plasoUpimePlayerController` 调用 `play()`、`pause()`、`seekTo(seconds)`（跳转单位为**秒**）。
  - 播放开始与结束时，页面分别通知 `window.upimePlayStart()` 与 `window.upimePlayEnd()`。

---

## 七、联调与自动化验证

### 自动化测试

1. **Web 示例、签名脚本、Token 接口与本地联调服务测试**：
   ```sh
   npx playwright install chromium   # 首次运行需安装浏览器；也可通过 PLASO_CHROME_BIN 指定本机 Chrome
   npm test
   ```
2. **Electron 启动器与模块化 SDK 专项测试**（验证模式选择与热切换、独立开窗、重复聚焦、关闭拦截、换账号、录音转码与重启参数）：
   ```sh
   npm run test:electron
   ```
   验收打包版时，先执行 `npm run electron:pack`，再将环境变量 `PLASO_ELECTRON_BIN` 指向产物可执行文件后运行 `npm run test:electron`。

### 真实环境联调检查清单

1. **课堂与回放**：使用 `npm run dev` 或手工粘贴学生、监课及回放签名，核对实时/极速模式、URL/JS SDK 嵌入、角色不符拦截、过期提示、退出重进与切换回放；配合短有效期签名（`PLASO_VALID_TIME`）验证动态换签。
2. **云录制与转 MP4**：在录制服务可达的 HTTPS 域名打开两个托管页 URL，确认自动取签、课堂画面与全屏回放正常，并核对 ready 通知、播放/暂停/按秒跳转与结束通知；使用含自有存储预解析课件的真实记录提交转视频任务并核验成片。
3. **Electron 桌面应用**：分别运行开发版（`npm run electron`）和打包版（`npm run electron:pack`），核验启动器模式切换、进出课堂、保存板书、资料中心与预加载课件，以及微课新建/草稿续录/完成/上传重试流程。
4. **云学堂模块化 SDK**：使用机构测试账号在 Web 和 Electron 中分别打开作业、课堂列表和资料中心；在 Electron 进课状态下测试关闭课堂列表拦截，退出课堂后再测试退出换账号。
