# Jellyfin for Dopame OS

把媒体服务器 Jellyfin 做成 Dopame OS 应用：服务端随包运行，网页客户端 jellyfin-web 作为应用页面，只在本机可见。

## 原项目

- 服务端：[jellyfin/jellyfin](https://github.com/jellyfin/jellyfin) 12.4，官方自包含发布包 `jellyfin_12.4-amd64.tar.xz`（.NET 已打在里面），GPL-2.0（见 `LICENSE`）
- 网页客户端：[jellyfin/jellyfin-web](https://github.com/jellyfin/jellyfin-web)，随上面的发布包一起，GPL-2.0
- 转码与探测：[jellyfin/jellyfin-ffmpeg](https://github.com/jellyfin/jellyfin-ffmpeg) 8.1.3-2 便携版（静态链接），GPL-3.0

三者都用官方发布的构建产物，不改源码。`scripts/vendor.ts` 按固定版本下载到 `vendor/`（不进 Git），下载后核对 SHA-256。

## 改了什么

不改原项目，只在外面加一层：

- `server.ts`、`src/server/jellyfin.ts`：应用后端。启动时在应用数据目录里建 `jellyfin/{data,config,cache,log}`，写网络配置（只监听 `127.0.0.1`，端口每次启动另取空闲的），以子进程拉起 Jellyfin，等它能应答后开始服务；页面发来的全部请求（含 WebSocket）原样转给 Jellyfin。
- `page/index.html`：入口页。Jellyfin 首次启动要几秒，入口页显示“正在启动 Jellyfin…”，服务端应答后再进入 jellyfin-web，避免空白页。
- jellyfin-web 放在页面的 `web/` 下：它把地址里 `/web` 之前的部分当作服务器地址，所以请求自然落在同源地址上，由运行时转给后端，客户端代码不用改。
- `page/acde.css`（构建时注入 jellyfin-web 的 `index.html`）：把 `.backgroundContainer`、`.backdropContainer` 设为 `z-index: -1`。当前运行时会把这两个 `position: fixed; contain: strict` 的背景层画在后面的页面上方，遮住全部内容和点击（已报告给运行时：0x00-Community/libacde#21）。

## 服务

- 随包：Jellyfin 12.4（自包含）与 jellyfin-ffmpeg 8.1.3-2，列在 `acde.config.jsonc` 的 `backend.files`。
- 通信：AF_INET 回环。Jellyfin（Kestrel）总要监听一个 TCP 端口，所以只绑 `127.0.0.1`，端口在每次启动时随机挑一个、先试连确认空闲再写进 `network.xml`，后端用同一端口转发 HTTP 和 WebSocket。没有现场安装的服务。

## 核心功能怎么验

1. **首次向导创建管理员和媒体库**：打开应用 → 等“正在启动”过去出现欢迎页 → 选语言、下一步 → 填用户名和两次密码 → “添加媒体库”，内容类型选“电影”，文件夹选放电影的目录（如“视频”文件夹）→ 一路下一步到“完成” → 出现登录页，用刚建的账号登录。
2. **扫描出一部电影并显示信息**：向导完成后会自动扫描；首页“我的媒体”出现“电影”，“最近添加的电影”里出现这部电影的封面（没有联网刮削时是 ffmpeg 截的画面）→ 点开看到标题、年份、时长、视频和音频编码。
3. **直接播放这部电影并拖动进度**：详情页点“播放”→ 开始播放（直接播放 MP4，不转码）→ 移动鼠标调出控制栏，在进度条上点后面或前面的位置，画面跳到对应时间继续播放。
4. **新建用户并限制它能看的媒体库**：右上角头像 → “管理控制台” → “用户” → “+” → 填用户名和密码，“允许访问所有媒体库”不勾，媒体库里只勾想给的（或都不勾）→ 保存 → 退出后用这个用户登录，只看得到勾选的媒体库。

## 已知限制

- 播放来自后端的视频时，当前运行时会先把整个文件读进内存再开始播放（已报告：0x00-Community/libacde#22）。实测 20 MB 的片子即点即播；文件越大，开播前等得越久、占用内存越多，几 GB 的电影不实用。
- 页面没有 MediaSource，需要 HLS 的转码播放不可用；直接播放运行时能解码的格式（H.264/AAC 的 MP4 最稳）。

## 新功能

暂无。

## 总管

暂无（总管调用接口发布后再加）。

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
