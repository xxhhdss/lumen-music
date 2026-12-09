<div align="center">

<img src="public/icon.png" alt="Lumen Music Logo" width="120" height="120" />

# Lumen Music

**Apple Music 风格的本地无损音乐播放器 · 逐字双语歌词 · 实时空间声效 · 动态流光星空界面**

*An Apple Music–inspired local lossless desktop music player built with Electron, React, TypeScript, and Web Audio DSP.*

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Electron](https://img.shields.io/badge/Electron-36-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![CI](https://github.com/xxhhdss/lumen-music/actions/workflows/ci.yml/badge.svg)](https://github.com/xxhhdss/lumen-music/actions/workflows/ci.yml)

**简体中文** | [English](README.en.md)

</div>

---

## 关于本项目

**Lumen Music** 是一款面向桌面端的本地无损音乐播放器，专注于高质感视觉体验、精准的毫秒级逐字双语歌词、专业实时空间声效以及玩游戏/多任务场景下的极低资源占用。

---

## 核心特性

### 1. 本地无损曲库与真实格式嗅探
- **多目录扫描与实时监听**：支持添加多个本地音乐目录并自动监听文件增删变动，支持 `.flac` / `.mp3` / `.wav` / `.m4a` / `.aac` / `.ogg` / `.opus` / `.aiff` 等主流无损与有损音频格式。
- **文件头魔数嗅探**：自动识别真实音频容器格式（兼容下载器产生的假后缀文件），自动过滤加密或损坏文件，避免播放报错。
- **多源高清封面补全**：优先读取音频内嵌封面，缺失时支持从 QQ 音乐 / 网易云音乐 / iTunes 自动匹配高清专辑封面并缓存至本地。
- **持久化播放队列**：跨重启自动记忆上次播放曲目、完整播放队列顺序与播放位置。

### 2. 毫秒级逐字歌词与多语种翻译引擎
- **多源智能竞价与四重校验**：优先读取本地 `.lrc` / `.zh.lrc` 与音频内嵌多段歌词（原文 / 中文译文 / 罗马音），在线支持 **网易云 YRC / 酷狗原生 KRC / QQ 音乐 / LRCLIB** 并行匹配，内置标题、版本标签（Live / Remix / TV Size / Inst）与时长校验，减少错配。
- **Apple Music Sing 逐字动效**：支持真实逐字毫秒时间轴（YRC / KRC）平滑扫过与渐显效果，无逐字轴时按自然唱速与停顿智能律动模拟。
- **双语翻译与罗马音**：保留人工中文译文与罗马音，支持网易云 `LRC → YRC` 译文时间轴桥接，缺失译文时支持自动翻译并永久本地缓存。
- **精准同步与自由微调**：实时补偿 Web Audio 与音频设备硬件输出延迟（`baseLatency + outputLatency`），支持**单曲时间偏移（±0.1s / ±0.5s）**、**全局蓝牙/声卡补偿（±0.05s）**、**字体大小实时调节（16px–44px）**、候选歌词切换与 `.lrc` 导出。
- **独立桌面悬浮歌词栏**：置顶透明悬浮窗，支持逐字流光扫过、双行/单行模式、中文译文与罗马音、6 套高亮配色、自由拖放与边缘缩放、**鼠标穿透锁定**（悬停顶部小标签或快捷键即可解锁），即使主窗口最小化至托盘依然流畅同步。

### 3. 实时 Web Audio 空间声效与 10 段均衡器
- **9 种内置声效预设**：原声直通（无损零染色）、杜比全景声效、360° 空间环绕、3D 流动环绕（8D 环耳）、Live 音乐厅、超重低音、清澈人声、Hi-Fi 透明解析、空灵星穹。
- **真实卷积混响与 Mid/Side 声场**：内置 4 种声学空间脉冲响应（全景影院 / 金色音乐厅 / Livehouse / 星穹大厅），带 25ms 平滑参数过渡与防破音动态限幅器。
- **10 段专业图示均衡器**：覆盖 `32Hz – 16kHz`（±12 dB），播放栏浮窗与设置页均可实时微调。

### 4. 歌单管理与 QQ 音乐歌单导入
- **自定义多歌单**：自由创建、重命名、删除歌单，支持多歌单归类、歌单内搜索、整行拖拽调序与上下微调。
- **QQ 音乐歌单原序导入**：粘贴公开歌单链接或歌单 ID，自动匹配本地曲库并严格保留原歌单曲目顺序。

### 5. 视觉美学、全屏适配与游戏护航性能优化
- **分模块玻璃材质系统**：侧边栏、主内容区、底部播放栏、歌词面板、浮层卡片 **5 大区域独立定制**（亚克力 / 云母 / 液态玻璃 / 柔雾磨砂 / 纯色、透明度、模糊半径、饱和度与流光描边）。
- **专辑色流光 + 视差深空星海**：实时提取当前歌曲封面主色驱动苹果流体光晕（Apple Mesh / Aurora / Prism Halo）与高 DPI 星空流星背景，支持音频律动响应与自定义背景图。
- **游戏级低占用优化**：窗口失去焦点时自动休眠全屏动态画布与 CSS 循环动画（0 GPU/DWM 抢占，不拖累游戏帧率）；提供独立「游戏低占用模式」、画布帧率上限（`24 / 30 / 60 FPS`）与「失焦保留歌词滚动」副屏选项。
- **全屏等比缩放与全局 UI 缩放**：进入沉浸全屏（`F11`）或最大化时自动按屏幕比例等比放大，支持设置页 **75%–150%** 全局缩放与 `Ctrl + +` / `Ctrl + -` / `Ctrl + 0` 快捷键调节。
- **系统托盘与全局快捷键**：支持关闭隐藏至系统托盘后台播放，以及完整自定义全局媒体快捷键。

---

## 技术栈

| 层级 | 技术方案 |
|---|---|
| 桌面容器 | [Electron 36](https://www.electronjs.org/)（自定义 `lumen-media://` 本地流媒体协议、独立透明悬浮歌词窗、单实例锁、原生托盘与全局快捷键） |
| 前端界面 | [React 19](https://react.dev/) + [TypeScript 5.8](https://www.typescriptlang.org/) + [Vite 6](https://vite.dev/) + [Lucide Icons](https://lucide.dev/) |
| 主进程打包 | [esbuild](https://esbuild.github.io/) |
| 音频处理 | Web Audio API（Mid/Side 空间矩阵、卷积混响、3D Panner、10 段 BiquadFilter EQ、动态限幅器） |
| 元数据解析 | [music-metadata](https://github.com/Borewit/music-metadata) + 自研文件头魔数嗅探器 |

---

## 快速开始

### 直接下载安装包（推荐）
前往 [GitHub Releases](https://github.com/xxhhdss/lumen-music/releases/latest) 下载 Windows 成品安装包，无需配置 Node.js 环境：
- **`Lumen-Music-*-win-x64-Setup.exe`**：Windows 安装版（支持自定义安装路径与桌面快捷方式）
- **`Lumen-Music-*-win-x64-portable.zip`**：绿色便携版（解压后直接运行 `Lumen Music.exe`）

### 从源码构建运行

#### 环境要求
- [Node.js](https://nodejs.org/) `>= 20`（含 `npm`）
- Windows 10 / 11（推荐，完整支持窗口材质、托盘与 `.exe` 启动器；Electron 核心亦可在 macOS / Linux 下通过 `npm start` 运行）

#### 安装与运行

```bash
# 1. 克隆仓库
git clone https://github.com/xxhhdss/lumen-music.git
cd lumen-music

# 2. 安装依赖
npm install

# 3. 构建并启动
npm start
```

#### 常用开发命令

```bash
# 开发热重载模式（Vite + Electron）
npm run dev

# TypeScript 类型检查
npm run typecheck

# 仅构建前端与 Electron 主进程产物
npm run build

# 打包 Windows 安装版 (.exe) 与便携版 (.zip) 至 release/ 目录
npm run dist:win

# Windows：编译轻量启动器 Lumen Music.exe（需系统自带 .NET Framework csc.exe）
npm run build:exe
```

Windows 下完成构建后，也可直接双击根目录的 `Lumen Music.exe` 或 `start.bat` 启动播放器。

---

## 默认快捷键

全局快捷键均可在软件内「**外观与设置 → 快捷键与托盘**」中自由重新录制或关闭：

| 功能 | 默认快捷键 |
|---|---|
| 播放 / 暂停 | `Ctrl + Alt + Space` |
| 上一首 | `Ctrl + Alt + Left` |
| 下一首 | `Ctrl + Alt + Right` |
| 音量加 | `Ctrl + Alt + Up` |
| 音量减 | `Ctrl + Alt + Down` |
| 静音切换 | `Ctrl + Alt + S` |
| 显示 / 隐藏主窗口 | `Ctrl + Alt + B` |
| 显示 / 隐藏桌面悬浮歌词 | `Ctrl + Alt + D` |
| 锁定 / 解锁悬浮歌词穿透 | `Ctrl + Alt + L` |
| 沉浸全屏切换（窗口内） | `F11` / `Esc` |
| 界面缩放（窗口内） | `Ctrl + +` / `Ctrl + -` / `Ctrl + 0` |

---

## 项目结构

```text
lumen-music/
├── electron/                    # Electron 主进程与预加载桥接
│   ├── main.ts                  # 窗口生命周期、IPC 路由、缩放与全屏适配
│   ├── preload.ts               # contextBridge 安全 API 暴露
│   └── services/
│       ├── audioSniff.ts           # 音频容器文件头魔数嗅探与原始内嵌歌词提取
│       ├── desktopLyricsWindow.ts  # 独立透明桌面悬浮歌词窗生命周期、拖放缩放与鼠标穿透
│       ├── enrichmentService.ts    # 后台静默补全封面与歌词队列
│       ├── libraryService.ts    # 多目录扫描、元数据缓存与文件夹监听
│       ├── lyricsService.ts     # 多源歌词（YRC/KRC/QQ/LRCLIB）匹配与翻译引擎
│       ├── mediaProtocol.ts     # 自定义 lumen-media:// 音频与封面流协议
│       ├── playlistService.ts   # 多歌单持久化与 QQ 音乐歌单原序导入
│       ├── settingsStore.ts     # 配置读写与默认项合并
│       └── trayAndShortcuts.ts  # 系统托盘菜单与全局快捷键管理
├── src/                         # React 渲染进程
│   ├── components/              # 播放器栏、侧边栏、流光/星空画布、音效与歌词控制浮窗
│   ├── context/                 # AppContext / AudioContext(+Time) / LyricsContext
│   ├── styles/                  # 全局布局样式与分模块玻璃材质样式系统
│   ├── types/                   # 共享 TypeScript 类型定义
│   ├── utils/                   # Web Audio DSP、封面取色、逐字歌词分词、主题预设
│   └── views/                   # 全部歌曲、专辑、歌手、歌单、歌词舞台、外观与设置
├── scripts/                     # 构建脚本、图标生成与 Windows 启动器源码
├── build/                       # 应用图标源文件（.ico / .png / master）
└── public/                      # 渲染进程静态资源
```

---

## 免责声明

- 本软件为**纯本地音乐播放器**，不内置、不存储、不提供任何音频文件下载或盗版资源。
- 在线封面、歌词匹配及公开歌单元信息解析仅作为用户个人本地曲库的辅助整理功能，请遵守各音乐平台的服务条款与版权法规。

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。

## AI 生成声明

> 本软件（包括架构设计、前后端代码、实时音频 DSP 管线、多源歌词解析引擎、界面视觉特效及应用图标等）均由 **AI 生成**，并在人机协作对话中持续迭代打磨。
