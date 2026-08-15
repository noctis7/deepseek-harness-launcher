# DSH-Launcher v2 设计文档（GUI + 可分发 .exe）

> 本文档把 Phase 1（控制台 MVP，见根目录 `ARCHITECTURE.md`）演进为**带图形界面、可分发、
> 可在其他环境复用**的桌面应用。目标读者是后续实现者；先定方向与关键决策，再动代码。

---

## 0. 结论速览（TL;DR）

1. **外壳**：从「纯 Node 控制台进程」升级为「**GUI 壳 + 生命周期后端服务**」。
   前端只是一层 Web UI，通过 IPC 调后端命令、订阅状态事件；Phase 1 的
   `config / lifecycle / process-driver / probe / kill-tree / single-instance`
   整体保留为「后端服务」，几乎零重写。
2. **技术栈（已确认：Electron + Vue 3 + electron-vite）**：主进程直接复用现有 TypeScript
   生命周期；渲染进程用 Vue 3 + electron-vite（Vite 打包/HMR + 主/preload 构建），
   electron-builder 出便携 `.exe`。体积 ~200MB，未来若要降体积可迁移 Tauri 2。
3. **打包**：单文件/便携 `.exe`（可重定位），应用内提供「创建桌面快捷方式」按钮。
4. **首次启动**：检测无配置 → 进入「配置向导」（选 DSH 目录/命令 + 端口），含
   「还未安装 deepseek-harness ?」安装指引与一键环境检测。
5. **生命周期**：开 `.exe` 若配置完整则**自动启动**；点窗口 × **最小化到系统托盘**（常驻后台、
   harness 继续运行）；托盘菜单「退出」才真正**停止 harness 并清理全部进程**后退出；
   主界面提供「启动 harness / 关闭 harness」两个按钮手动切换。

---

## 1. 需求 → 技术诉求映射

| # | 需求 | 拆解出的技术诉求 |
|---|------|------------------|
| 1 | 最终是 `.exe`，能创建桌面快捷方式入口 | 单文件打包；应用内写 `.lnk` 快捷方式；快捷方式指向 exe 本体 |
| 2 | 要有 UI 界面 | 原生窗口（WebView2 / Chromium）+ 状态徽标 + 按钮 + 表单 + 日志面板 |
| 3 | 可在其他环境复用 | exe 可重定位；配置持久化到用户目录；DSH 路径由用户配置；不硬编码本机路径 |
| 4 | 首次启动配置 DSH 地址 + 「未安装?」安装指引 | 首启向导页：DSH 路径/命令 + 端口 + 环境检测 + 安装教程 |
| 5 | 可配置启动端口的设置项 | `port` 持久化；启动时传 `--port`；就绪探测用同一端口 |
| 6 | 启动/关闭按钮 + 生命周期语义 | 状态机 + 事件驱动；自动启动；关窗最小化到托盘；退出即停并清理；手动切换 |

---

## 2. 总体架构演进

```
Phase 1（现在）                    Phase 2+（目标）
─────────────────────────          ─────────────────────────────────────────
main.ts (控制台 + stdin 按键)        GUI 壳（窗口 / 托盘 / 快捷方式）
        │                                    │ IPC: 命令(↓) + 事件(↑)
Lifecycle (状态机)                  Web UI（向导 / 主页 / 设置 / 日志）
ProcessDriver / Probe / KillTree           │
        │                           后端服务（原 Phase 1 模块整体保留）
DSH 子进程  ───────────────────►    Lifecycle / ProcessDriver / Probe /
                                     KillTree / JobObject / ConfigService
                                    │
                              DSH 子进程 → http://127.0.0.1:<port>
```

**核心不变式**：生命周期逻辑仍然长在「后端」（Electron 主进程 / Tauri Rust core），
前端永远只是把用户操作转成命令、把后端状态渲染出来。这样：

- 前端无进程管理能力 → 「关窗即停」由后端在窗口关闭事件里触发；
- 前端可随时替换（Electron ↔ Tauri）而不动生命周期内核。

---

## 3. 技术选型（关键决策）

### 3.1 GUI 框架对比

| 维度 | Electron（主推） | Tauri 2（备选/长期） | 纯 Node + 托盘 + 开浏览器 |
|------|------------------|----------------------|---------------------------|
| 二进制体积 | ~200MB | ~5–15MB | ~50MB（`@yao-pkg/pkg`） |
| 复用 Phase 1 TS 生命周期 | ✅ 直接复用 | ❌ 需重写为 Rust | ✅ 直接复用 |
| Job Object（硬崩溃兜底） | 需 FFI（`koffi`，免编译） | ✅ Rust 原生 | 需 FFI |
| 系统托盘 | ✅ | ✅ | ✅（`systray`） |
| 单实例 | ✅ `requestSingleInstanceLock` | ✅ 官方插件 | 锁文件（已有） |
| 桌面快捷方式 | ✅ `shell.writeShortcutLink` | ✅ Rust `IShellLink` | 需原生/脚本 |
| 「关窗口 = 停进程」语义 | ✅ 清晰 | ✅ 清晰 | ❌ 浏览器标签不成立 |
| 开发速度 | 快 | 中（需 Rust 工具链） | 中 |

**推荐路线**：

- **Phase 2：Electron**（已确认）—— 后端直接 `import` 现有 TS 模块，先交付可用 GUI。
- **Phase 3（可选）：Tauri 2** —— 若体积/内存成为痛点，把后端重写为 Rust，前端复用。

> 已确认决策：Electron + Vue 3 + **electron-vite**（Vue3 渲染层）+ electron-builder 出便携 `.exe`；
> 系统托盘；窗口 × 行为可配置为「退出」或「最小化到托盘」，首次关闭弹窗让用户选择并记住。

**electron-vite 推荐吗？—— 推荐。** 它是 Electron + Vite 生态里最主流、Vue3 模板最成熟的方案：
`create-electron-vite` 脚手架自带 Vue/React 模板，渲染进程 HMR、主进程/preload 热重启、
内置 electron-builder 集成，与 Vue 3 组合久经考验（参见 [electron-vite 官方](https://electron-vite.org)、
[Best Electron Boilerplates 2026](https://starterpick.com/guides/best-electron-boilerplates-2026)）。
唯一的「官方」替代是 **Electron Forge + `@electron-forge/plugin-vite`**（Electron 团队维护，
但 Vite 插件较新、Vue 模板生态少于 electron-vite）。两者都够用，这里按「生态成熟度 + Vue 模板丰富度」
选 electron-vite；打包统一走 electron-builder。

> 不选「纯 Node + 打开浏览器」的原因：需求 6 要求「exe 关闭（退出）后 harness 也随之关闭」，
> 浏览器标签页与「exe 进程是否退出」没有可靠对应关系；原生窗口/托盘的退出语义才满足这条。

### 3.2 打包与安装形态

- **首选**：便携单文件 `.exe`（可放任意目录），首次运行在 `%APPDATA%` 建立配置，
  应用内「创建桌面快捷方式」指向该 exe。不依赖安装器，便于复用/分发。
- **可选**：后续用安装器（electron-builder NSIS / Tauri bundler）自动创建
  开始菜单 + 桌面快捷方式 + 卸载项。
- **单实例**：第二次双击 → 唤醒已有窗口（不重复启动第二个 DSH）。

### 3.3 孤儿防护（Job Object，补硬崩溃兜底）

Phase 1 已覆盖「正常关停」路径（Windows `taskkill /T /F`，POSIX `kill(-pid)`）。
v2 补齐「硬崩溃兜底」以满足「关 exe 必停」的确定性：

- Electron：用 `koffi`（纯 JS FFI，免编译原生 addon）调 `AssignProcessToJobObject` +
  `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`。
- Tauri：Rust 直接用 `windows` crate，原生实现。

---

## 4. 模块设计变化

### 4.1 ConfigService（持久化 + 迁移）

- 存储位置（可写、可复用）：
  - Windows：`%APPDATA%\DSH-Launcher\config.json`
  - macOS / Linux：`~/.config/dsh-launcher/config.json`
- 兼容：若检测到 Phase 1 的同目录 `launcher.config.json`，首次读取其值作为初始配置。
- 可选 portable 模式：`config.json` 放 exe 旁（便于 U 盘/便携分发）。

**配置 schema（v2 草案）**

```jsonc
{
  "dshPath": "D:\\DeepseekHarness\\deepseek-harness",  // DSH 目录（源码模式）；空=未配置
  "launchMode": "source",          // source | npm | custom
  "command": ["node", "apps/cli/lib/bin.js", "web"],   // custom 模式；source 模式自动派生
  "cwd": "",                       // 空=由 dshPath 派生
  "shell": false,
  "port": 3080,
  "host": "127.0.0.1",
  "url": "",                       // 空=由 host/port 派生
  "autoStartOnLaunch": true,       // 开 exe 且配置完整 → 自动启动
  "closeBehavior": "tray",         // exit=点窗口×退出；tray=最小化到托盘；缺省=首次关闭弹窗询问
  "onClose": "stop",               // stop=退出即停；detach=退出留 DSH 运行
  "readyTimeoutMs": 60000,
  "shutdownTimeoutMs": 8000,
  "stdio": "pipe",                 // UI 内日志走 pipe 转发到日志面板
  "env": {},
  "ensureBuilt": false
}
```

### 4.2 LifecycleManager（事件驱动状态机）

状态机扩展，新增「未配置」与「错误」态，并把状态变更推给 UI：

```
NOT_CONFIGURED ──configure──▶ IDLE ──start──▶ STARTING ──ready──▶ RUNNING
        ▲                         ▲                                  │
        │                         │◀──stop/exit──────────────────────┘
        └─────────────────────────┘ (stop 完成回到 IDLE)
                                  任何阶段子进程异常退出 ──▶ ERROR（可重试）
```

事件（后端 → UI）：`state-changed`、`log`（stdout/stderr）、`config-changed`。
命令（UI → 后端）：`get-state`、`get-config`、`save-config`、`start`、`stop`、
`detect-env`、`create-shortcut`、`open-url`。

### 4.3 前端（Web UI，Electron/Tauri 共用）

| 页面 | 内容 |
|------|------|
| **首启向导** | ① 选 DSH 目录（源码）/ 命令（npm/custom）；② 端口；③ 校验；④「未安装?」安装指引折叠；⑤ 环境检测按钮；⑥ 保存后提示「创建桌面快捷方式」 |
| **主页** | 状态徽标（未配置/已停止/启动中/运行中/出错）+ `启动 harness` / `关闭 harness` 按钮 + 端口与 URL 显示 + 「打开网页」 + 日志面板 |
| **设置** | DSH 路径 / 端口 / 自动启动开关 / 关闭行为(exit\|tray) / onClose(stop\|detach) / 创建快捷方式 / 重置配置 |

前端框架已确认为 **Vue 3**（经 electron-vite 打包/HMR）。UI 组件库可选 Element Plus 或 Naive UI，
配合一个极简布局（首启向导 / 主页 / 设置三个视图 + 托盘）。

### 4.4 DesktopShortcut（快捷方式）

- 命令 `create-shortcut` → 写 `%USERPROFILE%\Desktop\DSH-Launcher.lnk`，target 为当前 exe。
- 首启向导保存成功后可一键创建；设置页也提供该按钮。
- macOS/Linux 分别用 `.app` 别名 / `.desktop` 文件（Phase 2 先聚焦 Windows）。

### 4.5 「还未安装 deepseek-harness ?」安装指引

在首启向导内折叠展示，内容随环境检测动态提示：

- **方式 A（npm 发布包）**：`npm i -g @deepseek-ai/dsh`（或 `npx @deepseek-ai/dsh web`），launchMode=npm。
- **方式 B（源码）**：`git clone … && pnpm install && pnpm run build:web`，launchMode=source，选该 checkout 目录。
- **前置检测**：Node ≥ 22.19、pnpm 11、`dsh`/`npx` 命令是否可用；缺失时给出对应安装链接与指引。

### 4.6 SystemTray（系统托盘）

- 窗口 × 行为由 `closeBehavior` 决定：`tray`=隐藏到托盘（`Tray`）常驻后台；`exit`=直接退出。
- 托盘菜单：`打开主界面` / `启动 harness` / `关闭 harness` / `退出`。
- 「退出」是真正的退出路径：停 harness → 清理全部进程 → `app.quit()`。
- 托盘气泡提示状态变化（启动中 / 已就绪 / 已停止 / 出错）。

---

## 5. 关键流程

### 5.1 首次启动（无配置）
```
启动 → 读 config → 空 → NOT_CONFIGURED → 显示首启向导
用户：选 DSH 目录/命令 + 端口 → 点击「校验并保存」
校验：dsh 可启动（或路径存在/命令可解析）+ 端口可用 → 保存到 %APPDATA%
（可选）创建桌面快捷方式
→ 进入主页 → 按 autoStartOnLaunch 自动启动 harness
```

### 5.2 常规启动（已有配置）
```
启动 → 读 config → 配置完整 → 直接自动启动 → RUNNING → 主页展示状态与 URL
```

### 5.3 启动/关闭逻辑（需求 6）

| 触发 | 行为 |
|------|------|
| 打开 exe（配置完整） | 自动启动 harness |
| 打开 exe（无配置） | 进首启向导，不启动 |
| 点 `启动 harness` | STARTING → RUNNING |
| 点 `关闭 harness` | 只停 harness，**窗口保持打开**，状态回到 IDLE |
| 点窗口 ×（closeBehavior=tray） | **最小化到系统托盘**，应用与 harness 继续运行 |
| 点窗口 ×（closeBehavior=exit） | 等同退出：停 harness → 清理全部进程 → 应用退出 |
| 首次点窗口 ×（closeBehavior 未设置） | 弹窗询问「退出程序 / 最小化到托盘」→ 记住选择并按其执行 |
| 托盘菜单 `退出` | 停 harness → 清理全部相关进程（`taskkill /T /F` + Job Object 兜底）→ 应用退出，不留孤儿 |
| 子进程意外退出 | 状态→ERROR，日志面板回放，按钮可重试 |

**关闭行为选择弹窗（首次交互）**：`closeBehavior` 未设置时，用户第一次点窗口 × 弹出原生对话框，
两个选项「退出程序（同时停止 harness）」「最小化到系统托盘（继续后台运行）」，附「记住我的选择」；
选择后写入配置，此后按配置执行，且可在「设置」页随时修改。

### 5.4 端口占用 / 已有实例

- 启动前探测端口：已占用 → 提示「harness 已在运行」，提供「打开网页」或「停止它并重启」。
- 若锁定文件/单实例表明本应用已在运行 → 唤醒已有窗口。

---

## 6. 复用与可移植性设计

- **单文件 exe 可重定位**：不依赖安装路径；快捷方式用 `process.execPath` 动态解析。
- **用户态数据与程序分离**：配置/日志全部在 `%APPDATA%\DSH-Launcher`（或 `~/.config/dsh-launcher`），升级/移动 exe 不丢配置。
- **DSH 地址用户可配**：源码目录 / npm 命令 / 自定义命令三选一，适配不同环境。
- **日志本地滚动**：`%APPDATA%\DSH-Launcher\logs\launcher.log`，便于排查。

---

## 7. 实施路线

- **Phase 2a（先出可用 GUI）**：Electron 壳 + 复用 TS 后端 + 首启向导 + 主页
  （启动/关闭/状态/日志）+ 设置（路径/端口）+ 系统托盘（窗口 × 最小化到托盘、托盘菜单退出）。—— 满足需求 2/4/5/6。
- **Phase 2b（可分发）**：electron-builder 出单文件 `.exe` + 「创建桌面快捷方式」+
  单实例唤醒已有窗口。—— 满足需求 1/3。
- **Phase 2c（加固）**：Job Object 硬崩溃兜底（koffi）+ 环境检测完善 + 安装指引增强 +
  onClose=detach 选项。
- **Phase 3（可选）**：Tauri 2 重写后端（Rust 原生 JobObject/托盘/快捷方式），前端复用。

---

## 8. 风险与边界

| 项 | 说明 |
|----|------|
| Electron 体积 | ~200MB；在意体积 → 提前走 Tauri，或在 Phase 3 迁移 |
| Windows 优雅关闭 | 仍无真正 Ctrl+C 投递，用 `taskkill /T /F`；硬崩溃靠 Job Object |
| DSH 路径失效 | 每次启动校验 `dshPath` 有效性；失效 → 引导重进向导 |
| 端口冲突 | 探测 + 明确提示，不静默失败 |
| 多实例 | 单实例锁 + 唤醒窗口，避免两个 DSH 抢端口 |
| 跨平台 | 快捷方式/JobObject/托盘 API 平台差异大；Phase 2 先聚焦 Windows，macOS/Linux 后补 |

---

## 9. 已确认决策 / 待确认项

已确认：

1. **技术栈**：Electron + Vue 3 + electron-vite（渲染层），electron-builder 出便携 `.exe`。
2. **安装形态**：便携单文件 exe + 应用内「创建桌面快捷方式」。
3. **关闭行为（可配置）**：`closeBehavior = exit | tray`；首次点窗口 × 弹窗让用户选择并记住，
   后续按设置走；设置页可改；托盘「退出」= 停止 harness 并清理全部进程。
4. **onClose**：默认「退出即停」（stop）；是否保留 `detach`（退出留 harness 运行）作为设置项，可在实现时再定。

待确认（实现阶段再定，不阻塞）：

- 主页是否需要常驻滚动日志面板，还是仅状态徽标 + 出错时展开。
- 托盘「关闭 harness」按钮是否与主页按钮语义完全一致（只停不退出）。
