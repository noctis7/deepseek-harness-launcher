# DSH-Launcher

[English](./README.md) · [简体中文](./README.zh-CN.md)

一个「双击即用」的 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）桌面启动器。
打开即启动 `dsh web`，等服务就绪后自动打开浏览器，然后常驻系统托盘。关闭窗口最小化到托盘，
退出时停掉 DSH 并清理整棵进程树，不留孤儿进程。

---

## 下载

点击下方链接即可直接下载（同时也在
[Releases](https://github.com/noctis7/deepseek-harness-launcher/releases/tag/v0.0.1) 页面列出）：

| 产物 | 说明 |
|------|------|
| [下载 `DSH-Launcher-0.0.1-setup.exe`](https://github.com/noctis7/deepseek-harness-launcher/releases/download/v0.0.1/DSH-Launcher-0.0.1-setup.exe) | NSIS 安装包——可选安装路径，创建开始菜单 / 桌面快捷方式 |
| [下载 `DSH-Launcher-0.0.1.zip`](https://github.com/noctis7/deepseek-harness-launcher/releases/download/v0.0.1/DSH-Launcher-0.0.1.zip) | 解包后的应用目录压缩包（手动部署用） |

想快速上手就用便携 `.zip`，想要正式安装就选 `-setup.exe`。

> 启动器本身已内置运行时，但它启动的 DeepSeek Harness 仍需要 Node.js，
> 见[环境要求](#环境要求)。

---

## 功能

- **启动** —— 拉起 DSH（`dsh web`），并把日志实时转发到界面里。
- **自动开网页** —— 轮询探测 `http://127.0.0.1:3080`，就绪后自动打开系统默认浏览器。
- **托盘** —— 关窗/最小化到系统托盘；托盘菜单可 启动 / 停止 / 打开网页 / 退出。
- **干净退出** —— 退出时停掉 DSH 并强杀整棵进程树（Windows 用 `taskkill /T /F`，POSIX 用进程组
  `kill(-pid)`），不会残留子进程。
- **单实例** —— 二次启动只唤醒已有窗口，不会拉起第二个 DSH。
- **首启向导** —— 选择语言、启动模式、DSH 目录和端口，并带环境检测。
- **设置页** —— 语言、启动模式、端口、开机自动启动、关窗行为、退出行为、创建桌面快捷方式、恢复出厂。
- **界面语言** —— 支持中文、英文，向导和设置页里可随时切换。

## 环境要求

- **Node.js** —— `^22.19.0 || >=24.0.0`（与 DeepSeek Harness 一致）。
- **pnpm** —— 推荐 `11.x`（源码模式 / 构建时使用）。
- **DeepSeek Harness** —— 本地 checkout（源码模式）或已发布的 npm 包 `@deepseek-ai/dsh`
  （npm 模式通过 `npx` 使用）。见[官方仓库](https://github.com/deepseek-ai/deepseek-harness)。

## DeepSeek Harness 版本对应

DSH-Launcher 只是驱动 `dsh web` 命令并探测其 HTTP 端口，因此跟随当前 DeepSeek Harness 版本使用。
开发与测试基于以下版本：

| | |
|---|---|
| DeepSeek Harness | `0.1.0-rc.5` |
| 官方仓库 | https://github.com/deepseek-ai/deepseek-harness |
| 启动命令 | `npx @deepseek-ai/dsh web`（npm）或 `pnpm dsh web`（源码） |
| 默认网页地址 | `http://127.0.0.1:3080` |

## 快速开始

> 首次需在联网机器上执行 `pnpm install` 安装 Electron / Vue / electron-vite 等依赖。

```bash
pnpm install        # 安装依赖
pnpm dev            # 开发模式（渲染层 HMR + 主进程热重启）
pnpm build          # 编译到 out/
pnpm build:win      # 编译 + electron-builder 出便携单文件 exe（release/）
pnpm typecheck      # tsc（主/preload）+ vue-tsc（渲染层）
```

首次启动会进入**配置向导**：选择界面语言、启动模式（`source` = 本地 DSH checkout、`npm` = 通过
`npx` 使用发布包、`custom` = 自定义命令），指定 DSH 目录，并选择端口。向导还能做一次**环境检测**
（Node.js / pnpm / npx / DSH 目录）。

### 启动模式

| 模式 | 实际执行 | 适用场景 |
|------|----------|----------|
| `source` | 在 DSH checkout 内执行 `node apps/cli/lib/bin.js web` | 已克隆 `deepseek-harness` 并自行构建 |
| `npm` | `npx @deepseek-ai/dsh web` | 想直接用发布包，按需拉取 |
| `custom` | 你自己填写的命令 | 高级 / 非标准场景 |

## 使用

- **主页** —— 显示当前状态、目标地址，提供 启动 / 停止 按钮和实时日志面板。
- **设置** —— 语言、启动模式、端口、启动即自动开始、关窗行为（`tray` = 最小化到托盘、`exit` = 退出）、
  退出行为（`stop` = 退出时停掉 DSH、`detach` = 退出时保留 DSH）、创建桌面快捷方式、恢复出厂设置。
- **托盘** —— 单击托盘图标显示窗口；右键可 启动 / 停止 / 打开网页 / 退出。

## 配置

配置按用户持久化到 `config.json`：

- Windows：`%APPDATA%\DSH-Launcher\config.json`
- macOS / Linux：`~/.config/dsh-launcher/config.json`

用环境变量 `DSH_LAUNCHER_CONFIG` 指定一个文件路径即可覆盖配置位置（无头冒烟测试用）。启动器会在 DSH
命令后强制追加 `--host <host> --port <port>`，保证就绪探测和服务器实际监听地址一致。

关键字段（见 `src/shared/types/config.ts`）：`launchMode`、`dshPath`、`command`、`cwd`、`host`、
`port`、`url`、`autoOpen`、`readyTimeoutMs`、`shutdownTimeoutMs`、`onClose`、`env`、
`autoStartOnLaunch`、`closeBehavior`、`language`。

## 目录结构

```
src/
├── main/                 # Electron 主进程
│   ├── index.ts          #   窗口 / 托盘 / 关闭行为 / IPC / 生命周期装配
│   ├── cli.ts            #   无头 CLI 入口（复用后端，用于冒烟测试）
│   └── service/          #   生命周期后端（与 GUI 解耦，零运行时依赖）
│       ├── config.ts     #    配置加载 / 校验 / 合并默认值
│       ├── lifecycle.ts  #    状态机：start()/stop()
│       ├── processDriver.ts / probe.ts / killTree.ts / …
│       └── …
├── preload/              # contextBridge 暴露 window.api
├── renderer/             # Vue 3 前端（App.vue + 向导 / 主页 / 设置 三个视图）
└── shared/               # 主进程与渲染进程共享的类型 + i18n
```

生命周期后端（`src/main/service/`）是纯 TypeScript、不 import 任何 Electron/Vue，因此也能被无头 CLI
独立复用来做冒烟测试。

## 开发

```bash
pnpm typecheck      # 类型检查：tsc（主/preload）+ vue-tsc（渲染层）
pnpm cli            # 无头 CLI（复用后端，用于冒烟测试）
```

无头冒烟测试（在 3090 端口启动 DSH、不弹浏览器、4 秒后自动退出）：

```bash
DSH_LAUNCHER_CONFIG=./smoke.config.json DSH_LAUNCHER_AUTO_QUIT_MS=4000 pnpm cli
```

设计与架构说明见 [`docs/`](./docs)。

## License

本项目采用 [MIT 许可证](./LICENSE)。

启动器本身独立于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)，
后者的代码与资源仍遵循其各自的许可证。
