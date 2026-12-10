# 伯索 PC SDK 示例

云学堂模块化SDK 的示例使用 `@plasosdk/client-sdk@3.1.0`，Web 课堂SDK 与历史课堂播放器的示例版本均为 `1.74.111`，Electron 课堂SDK 使用 `@plasosdk/plaso-electron-sdk@1.3.22`。浏览器示例使用原生 ES 模块，无需构建。接口与角色范围见[伯索开放平台文档](https://open.plaso.cn/)。

## 在本机运行

```sh
npm ci
npm start
```

打开 [本机示例首页](http://127.0.0.1:8080/)。课堂、监课和回放页均可直接粘贴业务后端签发的完整 query，选择与签名一致的角色和课堂模式。页面只在内存中使用签名。浏览器生产环境使用 HTTPS，本机可用 localhost。课堂与播放器从伯索公开 CDN 加载。

| 入口 | 使用方式 |
|---|---|
| [云学堂模块化SDK](client-sdk/index.html) | Web 内嵌或 Electron 独立开窗，使用用户访问 Token 打开作业、课堂列表和资料中心 |
| [Web 课堂SDK · 学生上课](live/web/live.html) | `listener`，实时或极速，URL 直入或 JS SDK 嵌入 |
| [Web 课堂SDK · 监课](monitor/monitor.html) | `monitor`，实时或极速。带 `?meetingId=...` 自动向业务后端取签并嵌入 |
| [历史回放](player/player.html) | `appType=player`，带 `?recordId=...` 自动取签。JS SDK 示例包含播放、暂停、进度、倍速、音量和切换回放 |
| [Electron 课堂SDK](live/electron) | 主讲、助教、学生的实时与极速课堂，以及本地微课录制 |
| [云录制页](cloud-recorder/cloud-recorder.html) / [转视频页](player-recorder/player-recorder.html) | 客户托管，供伯索录制与转码服务自动访问，部署方法见下文 |

极速课堂须在签名前加入 `d_lowLatencyClass=1`。使用 Web 课堂SDK 按 ID 进课时，可用 `?meetingId=class-001&d_lowLatencyClass=1` 指示业务后端申请极速签名。URL 直入适合普通观看；需要换签、私有资源回调或学生资料中心时选择 JS SDK。后端模式通过 `getQuery` 重新取签，手动粘贴模式需使用覆盖体验时长的签名。课堂和播放器使用各自的 `appType`。

### 在 Node 端生成联调签名

在服务端或本地终端环境设置 `PLASO_APP_ID`、`PLASO_APP_KEY`，可选 `PLASO_LOGIN_NAME`、`PLASO_USER_NAME`。多用户同时进课时使用不同登录名。示例使用视频课堂、16:9 和三小时有效期。

```sh
node query.js live class-001 listener
node query.js live class-001 monitor --fast
node query.js live class-001 speaker --preload
node query.js player record-001
```

命令输出可直接粘贴。正式签名在业务后端完成，appKey 只从服务端环境读取。所有业务字段先参与签名，再编码成 query。

## 云学堂模块化SDK

**Web** 在仓库根目录执行 `npm ci`、`npm start`，打开首页的「云学堂模块化SDK」。示例从 jsDelivr 加载固定版本的 ES 模块。选择「手动粘贴」并填写用户访问 Token，或选择「从业务后端获取」，点击「使用此账号」后选择模块。示例使用 `platform: 'plaso'` 和生产环境，Token 应由同一环境签发。[PC 接入指南](https://open.plaso.cn/doc-9691829)

```js
import { PlasoClient, PlasoContentType } from 'https://cdn.jsdelivr.net/npm/@plasosdk/client-sdk@3.1.0/dist/index.mjs';

// token 来自当前用户，container 是页面中已挂载且设置了宽高的 DOM 元素。
const client = new PlasoClient({ token, container, platform: 'plaso' });
await client.createModule(PlasoContentType.NHOMEWORK);  // 作业
await client.createModule(PlasoContentType.LIVECLASS);  // 切换到课堂列表
await client.createModule(PlasoContentType.RESOURCES);  // 切换到资料中心
const nextContainer = client.destroy();                // 下次创建实例时使用新容器
```

**Electron** 在同一仓库运行以下命令。三个模块各有独立窗口，再次打开同一模块会聚焦原窗口。「退出并更换账号」会请求关闭模块。正在上课或备课时，请先退出课堂并关闭列表，宿主在旧窗口全部关闭后恢复 Token 表单。

```sh
cd live/electron
npm install --install-strategy=shallow
npm start -- --client-sdk
```

主进程把宿主的 `remoteMain`、`fluent-ffmpeg` 和 `ffmpeg-static` 可执行文件路径传给 `@plasosdk/client-sdk/electron` 的 `init()`，以支持作业录音转码。SDK 发出 `relaunch` 时，宿主在正常退出后按原启动参数重启。渲染进程从本地 npm 包加载 SDK。[主进程示例](live/electron/main.js)

### 从业务后端获取 Token

页面携带登录 Cookie 向 `POST /demo-api/client/token` 发送 `{}`。业务服务端从已登录用户映射出伯索的 `loginName` 和 `userType`（`student`、`teacher` 或 `assistant`），签名调用 `POST /dataentry/user/getToken`。当伯索返回 `code: 0` 时，业务接口取 `obj.token` 并返回 `{"token":"…"}`。机构密钥存放在服务端。示例宿主只在内存中使用用户 Token。[伯索用户访问 Token 接口](https://open.plaso.cn/api-120430699)

使用 Node 18+ 和 Express 的业务服务可挂载示例处理函数。将机构凭证配置为服务端环境变量 `PLASO_APP_ID`、`PLASO_APP_KEY`，由已有登录中间件把当前用户的伯索账号映射写入 `req.user.plaso`。[服务端实现](server/client-token.cjs)

```js
app.post('/demo-api/client/token', requireLogin, require('./server/client-token.cjs'));
```

根目录的 `npm start` 提供静态页面。使用后端模式时，将同源 `/demo-api/` 转发到业务服务，或将 `API_BASE` 改为业务后端地址。Electron 的本地文件页需填写完整的 HTTPS 地址（如 `https://school.example.com/demo-api/`），并使用该宿主可用的业务登录会话。[接口配置](common/mock.js)

## 对接客户业务后端

在 [common/mock.js](common/mock.js) 设置 `API_BASE` 或替换对应函数。浏览器默认访问同源 `/demo-api/`，Electron 的本地文件页面须配置完整的 HTTPS 后端地址。下表是示例约定的业务接口，客户可换成已有接口。请求使用 JSON POST，文件上传使用 multipart。请按客户会话或双方确认的录制授权校验身份、课堂、文件归属及角色。示例请求携带 Cookie，跨域时配置受信任来源，按业务需要调整认证方式。

从旧版升级时，原 `mockCloudRecorderQuery(meetingId)` 与 `mockPlayerQuery(recordId)` 的业务实现分别迁入 `getRecordingQuery` 和 `getPlayerQuery`。Web 课堂SDK 和 Electron 课堂SDK 的进课示例共用 `getClassQuery`。

| POST 路径 | 请求 | 成功响应 |
|---|---|---|
| `client/token` | `{}`，由服务端读取当前登录用户 | `{ "token": "用户访问 Token" }` |
| `class/query` | `meetingId, userType`，极速或自动加载时另带 `d_lowLatencyClass: 1`、`d_preload: 1` | `{ "query": "已签课堂参数" }` |
| `cloud-recorder/query` | `meetingId` 及事先约定的录制服务认证上下文 | `{ "query": "已授权的录制进课参数" }` |
| `player/query` | `recordId` | `{ "query": "已签回放参数" }` |
| `files/url` | `info`，例如 `["file",{"id":"video-001"}]` | `{ "url": "完整短时 HTTPS URL" }` |
| `files/parsed-url` | `info, suffix`，保留原始路径及查询串 | `{ "url": "对应解析产物的短时 HTTPS URL" }` |
| `files/list` | `{}`，读取客户资料中心的解析任务 | `{ "files": [{"id":"f1","name":"讲义.pdf","status":"completed","totalPages":12}] }` |
| `files/upload` | multipart 表单，文件字段为 `file` | 收件成功返回 HTTP 2xx，由客户后端发起解析，页面可刷新任务状态 |
| `class/preload-files` | `meetingId` | `{ "files": [["机构/课件目录","讲义.pdf",1000]] }`，无课件返回空数组，取不到完整清单返回 null |
| `mini-lesson/upload` | `lessonId, loginName, topic` | `{ "query": "含 recordId、signature 的上传签名", "token": { ... } }`，token 使用微课文档规定的 OSS 临时凭证 |

业务接口失败应返回对应 HTTP 状态码。前端报告失败的接口或 SDK 资源；资源回调同时向 SDK 返回 rejected Promise。业务服务端校验解析产物路径的归属，再按原始 `suffix` 签发短时 URL，例如 `/1.jpg?x-oss-process=...`。

## 客户托管录制页

在同一 HTTPS 站点按仓库相对位置部署 `common/`、`cloud-recorder/`、`player-recorder/` 和业务接口。JS 文件须以 JavaScript MIME 类型提供。若提供完整示例导航，再部署首页和其他示例目录。以下域名为客户站点占位符。

| 用途 | 访问示例 | 如何接入 |
|---|---|---|
| 实时课堂云录制 | `https://sdk.example.com/cloud-recorder/cloud-recorder.html?meetingId=class-001` | 与伯索确认录制服务访问的页面地址、鉴权方式和授权进课参数来源。页面凭 ID 自动取签并展示课堂。 |
| 历史课堂转 MP4 | `https://sdk.example.com/player-recorder/player-recorder.html?recordId=record-001` | 客户业务后端向伯索提交转视频任务时，可把该 URL 作为 `recordUrl`。历史课堂含通过 `info` 插入的自有存储预解析课件时必须提供；仅含伯索存储预解析课件时可省略。 |

录制服务必须能访问部署域名、业务签名接口、SDK 资源和课件 URL。通过人工登录才能访问的站点，需要为录制程序另行接入双方约定的身份凭证。录制和转码由伯索服务执行。缺少 ID 时页面显示调用说明，取签失败时显示原因并提供重试。

转码浏览器须允许媒体自动播放。播放器就绪后页面通知 `window.upimePlayReady()`，录制程序再调用 `window.plasoUpimePlayerController.play()`、`pause()`、`seekTo(seconds)`。成功开始播放与播放结束时，页面分别通知 `window.upimePlayStart()` 和 `window.upimePlayEnd()`。这里的跳转单位为秒。对应服务端说明见开放平台「SDK 接入 → 服务端接口与协议 → 历史课堂转视频与下载」。

## 资料中心和预解析

课堂内打开“资料中心”，可直接填写客户文件信息。自有存储预解析还支持从业务文件列表选择课件、上传新文件和刷新解析状态。只有解析完成的文件可插入。

| 来源 | 调用与准备 |
|---|---|
| 普通公开文件 | `insertObject({ type, title, url })`，填写可访问的 HTTPS 地址 |
| 私有资源 | `insertObject({ type, title, info })`，使用业务文件 ID。课堂、云录制、历史回放、转视频页都接入同一组 URL 回调 |
| 自有存储预解析 | 解析完成后用 `insertObject` 插入 `info`，PDF / Word / Excel 同时提供真实总页数。SDK 按页或入口请求资源 URL |
| 伯索存储预解析 | 实时或极速课堂使用 `insertPreParsedDocument(targetPath, name, legacyFileType)`。手动插入类型码为 21 / 100 / 110 / 120（iSpring PPT / PDF / Word / Excel），由课堂签名加载资源 |

使用 Web 课堂SDK 时，学生在 16:9 课堂取得画笔权限后可打开资料中心。示例配置 `supportStudentCloudBox`、`showResourceCenter` 和 `openFileMode: 1`；监课只查看课堂已有资料。使用 Electron 课堂SDK 时，实时课堂窗口就绪后即可插入资源。主讲或符合权限的助教可用签入 `d_preload=1` 的 query 和 `onGetPreloadFilesFn` 自动加载伯索存储课件；助教权限以机构设置为准。预加载清单使用 210 / 1000 / 1010 / 1100 / 1110 / 1200（依次为 PPT、PDF 单页/连续、Word 单页/连续、Excel）；返回完整清单，服务端最多自动打开前三份不同路径的课件。微课支持普通文件和自有存储预解析文件。

## Electron 课堂SDK

```sh
cd live/electron
npm install --install-strategy=shallow
npm start
# 直接打开微课入口
npm start -- --lesson
# 在目标平台构建解包后的应用
npm run pack
```

示例使用 Electron `22.3.27`，在目标系统和架构上安装。安装脚本需要联网下载原生依赖。宿主初始化同一份 `@electron/remote` 并调用 `initRemoteMain`，渲染侧调用 SDK。构建会把共用页面资源和 SDK 的 `lib/agora-v4` 一并打入应用。macOS 上按需授予摄像头、麦克风和屏幕录制权限。

微课只需用户 ID、显示名和标题即可本地录制。每份录制有独立目录，保存在应用用户数据目录的 `mini-lessons/` 下。保存草稿后，同一用户可从“录制内容”继续。制作完成触发 `onMiniLessonFinishedFn` 后，示例在微课窗口仍打开时获取签名和 OSS 临时凭证，调用 `uploadMiniLesson`。上传失败保留本地目录，可在关闭窗口前重试。

## 联调验证

自动化用例会启动本机静态站点，用浏览器模拟业务后端、SDK 与录制程序，覆盖签名、课件回调、转码控制和窗口生命周期。首次运行先执行 `npx playwright install chromium`，然后运行 `npm test`。已有 Chrome 或 Chromium 时也可通过 `PLASO_CHROME_BIN` 指定可执行文件。

1. 分别粘贴学生、监课及回放签名，核对实时与极速、URL 与嵌入、角色不符、过期提示、退出重进和切换回放。短有效期签名配合业务后端验证动态换签。
2. 在录制程序可达的域名分别打开上述两个 URL。检查自动取签、课堂画面与全屏回放，并在收到 ready 通知后验证播放、暂停、按秒跳转和结束通知。
3. 用带自有存储预解析课件的真实记录提交转视频任务，确认任务完成并查看输出视频中相应课件页。实时云录制另需与伯索确认已配置该客户页面，再核对录制结果。
4. 运行 Electron 开发版及打包版，验证进出课堂、保存板书、课件加载和微课草稿/完成/上传流程。
5. 在仓库根目录运行 `node --test tests/client-electron.test.cjs`，用本地模拟业务页验证云学堂模块化SDK 的窗口聚焦、关闭问询、换账号、录音转码和重启参数。验收打包版时，在 `live/electron` 运行 `npm run pack`，将 `PLASO_ELECTRON_BIN` 指向产物的可执行文件，从仓库根目录运行同一测试。验收实际业务数据时，用机构测试账号分别打开三个模块，并在课堂中尝试关闭列表，随后退出课堂再更换账号。
