# Jellyfin for Dopame OS

把媒体服务器 Jellyfin 做成 Dopame OS 应用：服务端随包运行，网页客户端 jellyfin-web 作为应用页面，只在本机可见。

## 原项目

- 服务端：[jellyfin/jellyfin](https://github.com/jellyfin/jellyfin) 12.4，官方自包含发布包 `jellyfin_12.4-amd64.tar.xz`（.NET 已打在里面），GPL-2.0（见 `LICENSE`）
- 网页客户端：[jellyfin/jellyfin-web](https://github.com/jellyfin/jellyfin-web)，随上面的发布包一起，GPL-2.0
- 转码与探测：[jellyfin/jellyfin-ffmpeg](https://github.com/jellyfin/jellyfin-ffmpeg) 8.1.3-2 便携版（静态链接），GPL-3.0

三者都用官方发布的构建产物，不改源码。`scripts/vendor.ts` 按固定版本下载到 `vendor/`（不进 Git），下载后核对 SHA-256。

## 安装

在 Dopame OS 的终端里（系统自带 git、bun 和 acdev）：

```bash
git clone https://github.com/0x00-Migration/app-jellyfin-TnoxouL.git
cd app-jellyfin-TnoxouL
bun install
bun run vendor
acdev install
```

`bun run vendor` 按固定版本下载随包程序到 `vendor/` 并核对 SHA-256；`acdev install` 打包并装进 `~/.local/share/acde/packages/jellyfin`。装好后注销并重新登录（系统在登录时读取已装的应用），启动台里就有“Jellyfin”，点开即可。首次打开要等 Jellyfin 启动，几秒到十几秒，之后打开都很快。不用另装依赖、改配置或敲别的命令。

## 改了什么

不改原项目，只在外面加一层：

- `server.ts`、`src/server/jellyfin.ts`：应用后端。启动时在应用数据目录里建 `jellyfin/{data,config,cache,log}`，写网络配置（只监听 `127.0.0.1`，端口每次启动另取空闲的），以子进程拉起 Jellyfin，等它能应答后开始服务；页面发来的全部请求（含 WebSocket）原样转给 Jellyfin，只有 `/dopame/` 开头的由 `src/server/dopame/` 处理，见下文“新功能”。Jellyfin 连不上时，读请求重试 30 秒仍不通就回 503 并在日志里记一行，不抛未处理的异常；Jellyfin 进程意外退出时后端随之退出，由系统重启后端、重新拉起 Jellyfin（实测约 40 秒恢复）。
- 应用入口直接是 jellyfin-web（清单 `entry` 为 `web/index.html`）。Jellyfin 首次启动要几秒，这期间后端已经在监听，把页面的请求挂起，等 Jellyfin 能应答再转过去，页面显示 jellyfin-web 自己的加载动画。不用单独的“正在启动”页再跳转：Dopame OS 上页面换文档（跳转或重载）会让运行时重启应用后端，跳转后的第一个请求正好撞上重启。
- 后端把 `/web`、`/web/` 重定向到 `/web/index.html`：jellyfin-web 整页重载时用的是目录地址，包里没有这个文件，运行时会转给后端，Jellyfin 就回了它自带、没注入 `page/acde/` 脚本的页面。
- `page/acde/features/scan.js`：管理员登录后，如果已经建了媒体库、库里却一个条目都没有、当前也没在扫描，就重新发起一次扫描。Dopame OS 上首次向导结束时 jellyfin-web 会整页跳转到登录页，后端随之重启，正好打断向导里刚开始的首次扫描。
- jellyfin-web 放在页面的 `web/` 下：它把地址里 `/web` 之前的部分当作服务器地址，所以请求自然落在同源地址上，由运行时转给后端，客户端代码不用改。
- `page/acde.css`（构建时注入 jellyfin-web 的 `index.html`）：把 `.backgroundContainer`、`.backdropContainer` 设为 `z-index: -1`。当前运行时会把这两个 `position: fixed; contain: strict` 的背景层画在后面的页面上方，遮住全部内容和点击（已报告给运行时：0x00-Community/libacde#21）。
- `page/acde/`（构建时复制到 `web/acde/`，并在 jellyfin-web 的 `index.html` 里注入其中的 `actions.js`、`a11y.js`、`tools.js`）：给总管用的功能和控件名字，见下文“总管”；新功能的界面，见下文“新功能”。

## 服务

- 随包：Jellyfin 12.4（自包含）与 jellyfin-ffmpeg 8.1.3-2，列在 `acde.config.jsonc` 的 `backend.files`。
- OpenSSL：Jellyfin 自带的 .NET 只认 OpenSSL 3 及更早的库，Dopame OS 装的是 OpenSSL 4，找不到就直接退出。后端启动 Jellyfin 时设 `DOTNET_OPENSSL_VERSION_OVERRIDE=4`，让 .NET 先找 `libssl.so.4`，找不到再按原来的顺序找 3、1.1，所以在只有 OpenSSL 3 的系统上照样能用。
- 通信：AF_INET 回环。Jellyfin（Kestrel）总要监听一个 TCP 端口，所以只绑 `127.0.0.1`，端口在每次启动时随机挑一个、先试连确认空闲再写进 `network.xml`，后端用同一端口转发 HTTP 和 WebSocket。没有现场安装的服务。

## 核心功能怎么验

1. **首次向导创建管理员和媒体库**：打开应用 → 加载动画过去后出现欢迎页 → 选语言、下一步 → 填用户名和两次密码 → “添加媒体库”，内容类型选“电影”，文件夹选放电影的目录（如“视频”文件夹）→ 一路下一步到“完成” → 出现登录页，用刚建的账号登录。
2. **扫描出一部电影并显示信息**：向导完成后会自动扫描；首页“我的媒体”出现“电影”，“最近添加的电影”里出现这部电影的封面（没有联网刮削时是 ffmpeg 截的画面）→ 点开看到标题、年份、时长、视频和音频编码。
3. **直接播放这部电影并拖动进度**：详情页点“播放”→ 开始播放（直接播放 MP4，不转码）→ 移动鼠标调出控制栏，在进度条上点后面或前面的位置，画面跳到对应时间继续播放。
4. **新建用户并限制它能看的媒体库**：右上角头像 → “管理控制台” → “用户” → “+” → 填用户名和密码，“允许访问所有媒体库”不勾，媒体库里只勾想给的（或都不勾）→ 保存 → 退出后用这个用户登录，只看得到勾选的媒体库。

## 已知限制

- 播放来自后端的视频时，当前运行时会先把整个文件读进内存再开始播放（已报告：0x00-Community/libacde#22）。实测 20 MB 的片子即点即播；文件越大，开播前等得越久、占用内存越多，几 GB 的电影不实用。
- 页面没有 MediaSource，需要 HLS 的转码播放不可用；直接播放运行时能解码的格式（H.264/AAC 的 MP4 最稳）。

## 新功能

四个功能都和 Dopame 桌面打通：读写系统的“下载”“视频”“文档”文件夹（`acde.config.jsonc` 里声明 `fs` 的这三个位置），每个都有界面入口，也都声明成总管能调用的功能。界面入口在顶栏扳手图标“Dopame 工具”打开的面板里，播放器控制栏另有“加书签”按钮。

| 功能 | 用途 | 界面 | 总管能调用 |
| --- | --- | --- | --- |
| 播放体检与一键转码 | 找出在 Dopame 里不能直接播放的视频（容器不是 MP4、视频不是 H.264 或音频不是 AAC/MP3）并说明原因；管理员可一键转成能直接播放的 MP4，存在原文件旁边，名字后加“(Dopame)”，原文件保留 | 面板“播放体检” | `check_playability`、`convert_for_playback` |
| 整理下载 | 把系统“下载”文件夹里的视频移到“视频”文件夹并刷新媒体库，下载完的片子直接进库 | 面板“整理下载” | `list_downloads`、`import_downloads` |
| 播放书签 | 播放时给当前位置加书签（可带备注），之后从书签继续播放；书签按用户分开保存 | 控制栏“加书签”、面板“我的书签” | `add_bookmark`、`list_bookmarks`、`play_bookmark` |
| 观看记录导出 | 统计最近若干天的观看记录（管理员看全部用户，其他用户只看自己），存成 CSV 到系统“文档”文件夹，可直接用表格软件打开 | 面板“观看记录” | `watch_report` |

实现：

- 转码和书签需要服务端：`src/server/dopame/` 先用请求带的 Jellyfin 令牌调 `/Users/Me` 确认是谁，再处理。转码用随包的 ffmpeg，能直接复制的视频、音频流直接复制，其余转成 H.264/AAC，完成后刷新媒体库；能不能直接播放的规则只在这里写一份，页面和总管功能都问它。书签存在应用数据目录的 `dopame/bookmarks.json`。
- 整理下载和导出观看记录在页面里完成，用 `acde:fs` 读写系统文件夹，用 Jellyfin 的接口刷新媒体库、读观看记录。

怎么验：

1. **播放体检与一键转码**：在“视频”文件夹放一个 MKV（如 MPEG-4 视频、AC-3 音频）→ 等媒体库扫出来 → 顶栏扳手“Dopame 工具”→“检查媒体库”，列出这个文件和原因 → 点“转码”，进度走到完成 → 再点“检查媒体库”，显示“全部视频都能直接播放”，“视频”文件夹里多了“…(Dopame).mp4”，媒体库里能直接播放它。对已经能直接播放的视频转码会被拒绝。
2. **整理下载**：在“下载”文件夹放一个 MP4 → 面板“查看‘下载’”列出它 →“全部移到‘视频’”→ 文件从“下载”移到“视频”，媒体库刷新后首页“最近添加”里出现它。
3. **播放书签**：播放一部片 → 移动鼠标调出控制栏，点“加书签”，提示“已在 m:ss 加书签”→ 打开面板“我的书签”看到这条 → 点“播放”，从这个位置开始播放。
4. **观看记录导出**：看过几部片后 → 面板“观看记录”选“最近 7 天”→“导出 CSV 到‘文档’”→ 提示文件名，“文档”文件夹里出现“Jellyfin 观看记录 起始日期 至 结束日期.csv”，列为用户、标题、类型、最近观看、观看分钟、看完。

本地调试：

```bash
acdev action jellyfin check_playability '{}'
acdev action jellyfin convert_for_playback '{"item":"Test Clip"}'
acdev action jellyfin import_downloads '{}'
acdev action jellyfin add_bookmark '{"item":"Big Buck Test (2024)","seconds":12,"note":"开场"}'
acdev action jellyfin play_bookmark '{"item":"Big Buck Test (2024)","bookmark":"开场"}'
acdev action jellyfin watch_report '{"days":7}'
```

## 总管

### 总管能调用

`acde.config.jsonc` 的 `actions` 声明了下面这些功能，`page/acde/actions.js` 随 jellyfin-web 加载，用 `acde:actions` 登记处理函数。处理函数用 jellyfin-web 保存在本地的登录令牌和设备编号调用 Jellyfin 自己的接口，权限和人在窗口里操作时一样；没登录时返回 `not_signed_in`，管理媒体库和用户要管理员账号。媒体、媒体库、用户都可以用名字或编号指定。做完会把窗口切到结果页。结果里可能带 `next`：接下来可以用哪个功能做什么（如搜到片子后用 `play_media` 播放、体检发现不能直接播放的文件后用 `convert_for_playback` 转码），总管据此顺着往下做或向用户提议；这张表在 `page/acde/actions.js` 的 `NEXT`。

| 功能 | 用途 | 对应核心功能 |
| --- | --- | --- |
| `list_libraries` | 列出媒体库及其类型和文件夹 | 1 |
| `list_folders` | 浏览服务端的文件夹，给新媒体库找路径 | 1 |
| `add_library` | 新建媒体库（电影、剧集或音乐）并开始扫描 | 1 |
| `search_media` | 按片名、年份、类型、演员查电影、剧集和音乐 | 2 |
| `play_media` | 在这个窗口里播放某部片，可从指定秒数开始 | 3 |
| `seek_playback` | 把正在播放的内容跳到指定秒数 | 3 |
| `stop_playback` | 停止播放 | 3 |
| `list_users` | 列出用户及每人能看的媒体库 | 4 |
| `create_user` | 新建用户，可指定能看哪些媒体库 | 4 |
| `set_user_libraries` | 修改用户能看的媒体库 | 4 |

播放用的是 Jellyfin 的远程控制：处理函数对这个窗口自己的播放会话发“立即播放、从第几秒开始”，jellyfin-web 就像人点了播放一样打开播放器。媒体库要的是服务端上的文件夹路径，页面拿不到“视频”这类公共位置的真实路径，所以用 `list_folders` 像添加媒体库对话框那样浏览。

本地调试：

```bash
acdev action jellyfin search_media '{"title":"buck"}'
acdev action jellyfin play_media '{"item":"Big Buck Test (2024)","start_seconds":15}'
acdev action jellyfin seek_playback '{"seconds":40}'
acdev action jellyfin create_user '{"name":"kid","password":"Kid-2026!","libraries":["电影"]}'
```

### 主动提醒

`page/acde/features/reminders.js` 和转码在有事要告诉用户时发系统通知（Web Notification），显示在总管球旁边，用户不用盯着窗口：

- 媒体库里的条目变多时（扫描、目录监视或导入带来的新片）：“媒体库新增 2 个：A、B”；页面每 10 秒查一次条目数。
- 打开应用时“下载”里有还没提醒过的视频：“‘下载’里有 1 个新视频，可导入媒体库”，同一批视频只提醒一次。
- 转码完成：“转码完成：xxx (Dopame).mp4”，不论转码是从面板还是总管发起。

### 总管能操作

jellyfin-web 的界面大多已有名字，`page/acde/a11y.js` 补上剩下的、改掉错的，跟随系统语言用中文或英文：

- jellyfin-web 自己画的勾选框（`emby-checkbox`）把真正的勾选框设成透明，辅助技术只看到一个没有状态的可点击文字。现在文字标签带上勾选框角色、名字和勾选状态（随勾选同步），透明的勾选框对辅助技术隐藏。添加用户、设置用户能看的媒体库都靠它。
- “添加用户”的用户名输入框：上游把它的标签写成了“描述”，改为“用户名”。
- 播放器的播放进度、音量滑块。
- 用户卡片（“打开用户 xxx”“更多操作: xxx”）、新版控制台的媒体库卡片，只有图标的按钮按图标命名。
- 没有名字的对话框取其标题，其余没有名字的输入框取前面最近的字段标签。

按元素拖进度条只能点在中间，或用“快进”“倒回”；要精确跳到某一秒，用 `seek_playback` 或带起始秒数的 `play_media`。

## 构建与调试

```bash
bun install
bun run vendor     # 下载随包程序到 vendor/
acdev check
acdev dev          # 本机调试
acdev build        # 打包到 .acde/
```

## AI 工具

- Claude Code（Claude Opus 5.5）
