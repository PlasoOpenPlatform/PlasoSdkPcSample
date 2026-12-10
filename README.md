# 伯索 PC 课堂 SDK 示例

Web 课堂与历史播放器使用 `1.74.111`，Electron 使用 `@plasosdk/plaso-electron-sdk@1.3.22`。浏览器示例使用原生 ES 模块，无需构建。接口与角色范围以[伯索开放平台文档](https://open.plaso.cn/)的「SDK 接入」各分端章节为准。

## 在本机运行

```sh
npm ci
npm start
```

打开 [本机示例首页](http://127.0.0.1:8080/)。课堂、监课和回放页均可直接粘贴业务后端签发的完整 query，选择与签名一致的角色和课堂模式。页面只在内存中使用签名。浏览器生产环境使用 HTTPS，本机可用 localhost。课堂与播放器从伯索公开 CDN 加载。

| 入口 | 使用方式 |
|---|---|
| [学生上课](live/web/live.html) | `listener`，实时或极速，URL 直入或 JS SDK 嵌入 |
| [监课](monitor/monitor.html) | `monitor`，实时或极速。带 `?meetingId=...` 自动向业务后端取签并嵌入 |
| [历史回放](player/player.html) | `appType=player`，带 `?recordId=...` 自动取签。JS SDK 示例包含播放、暂停、进度、倍速、音量和切换回放 |
| [Electron](live/electron) | 主讲、助教、学生的实时与极速课堂，以及本地微课录制 |
| [云录制页](cloud-recorder/cloud-recorder.html) / [转视频页](player-recorder/player-recorder.html) | 客户托管，供伯索录制与转码服务自动访问，部署方法见下文 |

极速课堂须在签名前加入 `d_lowLatencyClass=1`。按 ID 打开 Web 课堂时可用 `?meetingId=class-001&d_lowLatencyClass=1` 指示业务后端申请极速签名。URL 直入适合普通观看；需要换签、私有资源回调或学生资料中心时选择 JS SDK。后端模式通过 `getQuery` 重新取签，手动粘贴模式需使用覆盖体验时长的签名。课堂和播放器使用各自的 `appType`。

### 在 Node 端生成联调签名

在服务端或本地终端环境设置 `PLASO_APP_ID`、`PLASO_APP_KEY`，可选 `PLASO_LOGIN_NAME`、`PLASO_USER_NAME`。多用户同时进课时使用不同登录名。示例使用视频课堂、16:9 和三小时有效期。

```sh
node query.js live class-001 listener
node query.js live class-001 monitor --fast
node query.js live class-001 speaker --preload
node query.js player record-001
```

命令输出可直接粘贴。正式签名在业务后端完成，appKey 只从服务端环境读取。所有业务字段先参与签名，再编码成 query。

## 对接客户业务后端

在 [common/mock.js](common/mock.js) 设置 `API_BASE` 或替换对应函数。浏览器默认访问同源 `/demo-api/`，Electron 的本地文件页面须配置完整的 HTTPS 后端地址。下表是示例约定的业务接口，客户可换成已有接口。请求使用 JSON POST，文件上传使用 multipart。请按客户会话或双方确认的录制授权校验身份、课堂、文件归属及角色。示例请求携带 Cookie，跨域时配置受信任来源，按业务需要调整认证方式。

从旧版升级时，原 `mockCloudRecorderQuery(meetingId)` 与 `mockPlayerQuery(recordId)` 的业务实现分别迁入 `getRecordingQuery` 和 `getPlayerQuery`。学生、监课与 Electron 的取签实现合并到 `getClassQuery`。

| POST 路径 | 请求 | 成功响应 |
|---|---|---|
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

Web 学生在 16:9 课堂取得画笔权限后可打开资料中心。示例配置 `supportStudentCloudBox`、`showResourceCenter` 和 `openFileMode: 1`；监课只查看课堂已有资料。Electron 实时课堂在窗口就绪后插入资源。主讲或符合权限的助教可用签入 `d_preload=1` 的 query 和 `onGetPreloadFilesFn` 自动加载伯索存储课件；助教权限以机构设置为准。预加载清单使用 210 / 1000 / 1010 / 1100 / 1110 / 1200（依次为 PPT、PDF 单页/连续、Word 单页/连续、Excel）；返回完整清单，服务端最多自动打开前三份不同路径的课件。微课支持普通文件和自有存储预解析文件。

## Electron 与微课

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
