<p align="center">
  <img src="assets/icon.png" width="128" alt="Mori Logo">
</p>

<h1 align="center">Mori</h1>
<p align="center"><em><strong>随处保存，随心所存。</strong></em></p>
<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-v4.9.0-brown?style=flat-square" alt="Version">
  <img src="https://img.shields.io/badge/Scraper%20Core-v22-teal?style=flat-square" alt="Scraper Core">
  <img src="https://img.shields.io/badge/iOS-16%2B%20Native%20Swift-0A84FF?style=flat-square&logo=swift&logoColor=white" alt="iOS Native Swift">
  <a href="https://github.com/uclort/Mori/releases"><img src="https://img.shields.io/github/downloads/uclort/Mori/total?style=flat-square&color=blue" alt="Downloads"></a>
  <img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square" alt="License">
</p>

<div align="center">

基于 [coflyn/Mori](https://github.com/coflyn/Mori) 的 **iOS 原生 Swift 重构分支** —— 支持 **18 个平台** 的视频、图片与音频保存，无水印、免登录、无追踪。

> **分支与发布说明：** 本仓库默认分支为 **`custom/features`**。本说明文档与全部 **`Mori-Swift`** Release 均基于 `custom/features` 分支构建，`main` 分支保持不动。版本号与上游保持一致（当前 `v4.9.0`）；`Mori-Swift` 仅用于 Release 命名与打包产物（`Mori-Swift-v<版本>-iOS-Unsigned.ipa`），安装到手机后的 App 名称仍为 **`Mori`**。

</div>

---

## 目录

1. [项目简介与原生架构](#项目简介与原生架构)
2. [功能特性与技术栈](#功能特性与技术栈)
3. [支持的平台](#支持的平台)
4. [下载与安装](#下载与安装)
5. [从源码构建](#从源码构建)
6. [上游同步与 OTA 引擎](#上游同步与-ota-引擎)
7. [免责声明与开源协议](#免责声明与开源协议)

---

## 项目简介与原生架构

本分支移除了上游 iOS 版的 Capacitor + WebView 界面，使用 **Swift**（SwiftUI + UIKit + Apple 原生系统框架）完全重写整个 iOS 客户端，同时完整保留并复用上游的解析核心：

- **解析核心原样复用（支持 OTA 热更新）**：18 个平台的解析器及统一链接二次解析器保留在 `public/js/scrapers/bundle.js`（当前已同步至上游 **Core v22**）。
- **不可见 JS 运行时 + 原生网络层**：解析核心运行在一个 1×1 的不可见 `WKWebView` 中，仅提供标准 JS 运行时（`DOMParser`、`URL`、定时器）；所有网络请求均通过 `CapacitorHttp` 兼容层交由原生 `URLSession`（`ios/Mori/Engine/EngineHTTP.swift`）执行，上游解析器无需任何修改即可直接热更新。
- **其余能力全面原生化**：界面、下载队列、HLS 音频分片合并、图集浏览、视频播放、PDF 导出、文件与相册存储、面容 ID / 密码锁与本地化均为纯 Swift 原生实现。

---

## 功能特性与技术栈

| 模块 | 原生实现方案 |
| :--- | :--- |
| **界面与导航** | SwiftUI（首页 / 图库 / 历史 / 设置四个标签页），支持浅色、深色与跟随系统 |
| **网络层** | `URLSession`（Cookie 共享、重定向 Cookie 收集、可配置超时与 User-Agent、请求头伪装、可选跳过 SSL 校验） |
| **下载管理** | 原生 `URLSession` 下载任务：实时进度与速度、1–20 并发控制、取消/重试、跳过已下载链接、后台完成本地通知、原生 HLS（`.m3u8`）分片合并 |
| **存储与命名** | 支持保存到「文件」App（`我的 iPhone › Mori`）、相册（PhotoKit，WebP 自动转 JPEG）或两者；支持按平台分文件夹、多种文件名模板与精简文件名 |
| **图片加载** | [Kingfisher](https://github.com/onevcat/Kingfisher)（自动携带 CDN Referer/Origin 请求头、降采样、内存+磁盘缓存、weserv 兜底与一键清理缓存） |
| **图片预览** | [JXPhotoBrowser](https://github.com/JiongXing/PhotoBrowser) + 自定义 UIKit 缩放转场动画（从点击缩略图展开并缩回原位），支持双指缩放、下拉关闭与预览内直接下载 |
| **视频与文档预览** | 系统 `AVPlayerViewController`（在线预览自动携带 CDN 请求头）与 `QLPreviewController`（音频 / PDF） |
| **图库与历史** | 内置图库支持筛选、搜索及多选批量存相册/分享/删除；历史记录支持搜索、重新解析、重命名标题、复制文案与多选删除 |
| **图集导出 PDF** | 原生 `UIGraphicsPDFRenderer` 将多图帖子一键导出为 PDF |
| **批量模式** | 输入框每行一个链接即可自动进入批量模式，支持逐项勾选、自动切换服务器 2 兜底与一键重试失败项 |
| **剪贴板与深链** | 系统 `PasteButton`（无粘贴权限弹窗）、剪贴板链接检测、`mori://analyze?url=<链接>` URL Scheme |
| **隐私保护** | 无痕模式（不写入历史记录）与面容 ID / 设备密码应用锁（`LocalAuthentication`） |
| **解析引擎** | 设置中查看引擎版本、一键在线检查并安装上游 OTA 热更新，或随时恢复内置引擎 |
| **多语言** | 支持简体中文与英文（`zh-Hans`、`en`） |

> **目录兼容性说明**：下载目录沿用 `Documents/Download/Mori/<平台>` 与 `Documents/Music/Mori/<平台>`，与旧版保持一致，原有文件在图库与「文件」App 中均正常可见。

---

## 支持的平台

已同步至上游 **Scraper Core v22**，完整支持 18 个平台：

| 平台 | 支持能力 |
| :--- | :--- |
| **TikTok** | 无水印视频（HD / 1080p）、MP3、图集与实况图（服务器 1：TikTokIO / 服务器 2：TikDownloader） |
| **抖音（Douyin）** | 短链解析（`v.douyin.com`）、无水印视频与图集 |
| **Instagram** | Reels、帖子、多图与照片（服务器 1：InDown / 服务器 2：FastDL），支持 `kkinstagram` 等直连代理链接 |
| **YouTube** | 多分辨率 MP4、MP3、Shorts 与播放列表（服务器 1：YTMP3.gg / 服务器 2：YTMP3.gl） |
| **X / Twitter** | 高清视频、GIF 与图片（服务器 1：TVD / 服务器 2：SaveTWT），支持 `fxtwitter` / `vxtwitter` / `fixupx` / `fixvx` 直连解析 |
| **Spotify** | 单曲、专辑与播放列表（服务器 1：SpotiDown / 服务器 2：SoundLoaders），支持 `spoti.fi` |
| **Apple Music** | 单曲与专辑下载，自动按专辑曲目长度补齐编号 |
| **Pinterest** | 视频、GIF 与高清图片（`pinterest.com`、`pin.it`） |
| **Facebook** | Reels、支持 SnapSave 服务端合成 1080p 视频与帖子（`facebook.com`、`fb.watch`、`fb.com`） |
| **小红书（RedNote）** | 视频与多图笔记（`xiaohongshu.com`、`rednote.com`、`xhslink.com`） |
| **Bilibili** | 视频与多分 P 剧集（`?p=`），支持 `b23.tv` / `bili.im` / `bilibili.tv` |
| **Threads** | 视频与图片帖子（`threads.net`、`threads.com`） |
| **Bandcamp** | 单曲与专辑音频直链提取 |
| **Pixiv** | 原图插画与多页作品 |
| **Reddit** | 优先直接解析 Reddit 内嵌页最高 1080p 视频与图集（RapidSave 兜底） |
| **TeraBox** | 支持各镜像域名的分享文件与目录 |
| **SoundCloud** | 短链解析（`on.soundcloud.com`）、渐进式 MP3 与原生 HLS 音频合并 |
| **微博（Weibo）** | 微博正文、多图、转发内容与微博视频 |

---

## 下载与安装

未签名 IPA 包基于 `custom/features` 分支构建并发布在 [**GitHub Releases**](https://github.com/uclort/Mori/releases)：

- **Release 标签规范**：纯版本号 `<版本>`，不带 `v` 前缀（例如 `4.9.0`，用于与上游 `v<版本>` 标签区分）
- **Release 产物命名**：`Mori-Swift-v<版本>-iOS-Unsigned.ipa`（例如 `Mori-Swift-v4.9.0-iOS-Unsigned.ipa`）
- **最低系统要求**：iOS 16.0 及以上
- **安装方式**：使用 [AltStore](https://altstore.io/)、[SideStore](https://sidestore.io/)、[TrollStore](https://github.com/opa334/TrollStore) 或其他自签工具安装。

---

## 从源码构建

环境要求：macOS + Xcode（含 iOS 16+ SDK）；如修改了 `ios/project.yml`，可按需安装 [XcodeGen](https://github.com/yonaskolb/XcodeGen)。

```bash
# 克隆本仓库（默认分支已设为 custom/features）
git clone https://github.com/uclort/Mori.git
cd Mori

# 可选：修改 ios/project.yml 后重新生成工程文件
brew install xcodegen
cd ios && xcodegen generate && cd ..

# 使用 Xcode 打开并运行到模拟器或真机
open ios/Mori.xcodeproj

# 打包未签名 IPA → dist/Mori-Swift-v<版本>-iOS-Unsigned.ipa
npm run build:ios:ipa
# 等价于：bash ios/build-ipa.sh
```

仓库内置的 GitHub Actions（`.github/workflows/build-mobile.yml`）会在推送 `<版本>`（如 `4.9.0`）标签时自动打包并上传 `Mori-Swift-v<版本>-iOS-Unsigned.ipa`。

---

## 上游同步与 OTA 引擎

- **版本策略**：App 版本号（`ios/project.yml` 的 `MARKETING_VERSION` 与 `package.json`）与上游 `coflyn/Mori` 保持一致（当前 `4.9.0`）。
- **OTA 热更新**：在「设置 → 解析引擎 → 检查引擎更新」中可直接拉取上游 `coflyn/Mori` 最新的 `public/scrapers-version.json` 与 `public/js/scrapers/bundle.js`，解析修复无需重新安装 App。
- **分支说明**：
  - `custom/features` *（默认分支）*：iOS 原生 Swift 代码、双语 README 与 `Mori-Swift` Release 构建分支。
  - `main`：保持不动，仅用于对照上游。

---

## 免责声明与开源协议

- **致谢**：原项目与共享解析核心由 [coflyn](https://github.com/coflyn/Mori) 及贡献者维护。
- **免责声明**：本工具仅供个人学习与合法用途使用，请遵守各平台服务条款与相关版权法规，仅下载您有权保存的内容。
- **开源协议**：基于 [GNU General Public License v3.0](LICENSE) 开源。
