# DeepseekHarness 启动器 —— 设计实现架构

> 目标：一个「双击即用」的启动器。双击运行后持久化启动 DeepseekHarness（DSH），
> 服务就绪后自动打开 Web 页面；关闭启动器即关闭服务，不留孤儿进程。

---

## 1. 目标与非目标

### 1.1 目标（Must）

| # | 需求 | 拆解出的技术诉求 |
|---|------|------------------|
| 1 | 双击直接运行 | 提供一个 `.exe`（或 `.bat` 包装）双击即用，无需手动敲命令 |
| 2 | 持久化启动 DSH | 启动器作为 DSH 的**父进程**长期存活，托管其生命周期 |
| 3 | 关闭启动器 = 关闭服务 | 启动器退出时，DSH 必须被**确定性终止**（含异常崩溃场景） |
| 4 | 就绪后自动打开网页 | 探测 `http://127.0.0.1:3080` 就绪后，调用系统默认浏览器打开 |

### 1.2 非目标（第一版不做）

- 不做 DSH 本身的插件管理 / 配置编辑（交给 `dsh` 命令与 Web UI）。
- 不做多实例并行、多 profile 切换（第一版固定 `web` profile）。
- 不做开机自启、Windows 服务（可在 Phase 2 加）。

---

## 2. 核心事实（来自 DSH 仓库）

| 事实 | 来源 |
|------|------|
| 启动命令：`npx @deepseek-ai/dsh web`（npm）或 `pnpm dsh web`（源码） | `package.json#scripts.dsh`、`README.md` |
| Web 默认地址：`http://127.0.0.1:3080` | `README.md`、`packages/bundle/web-app/cordis.patch.yml` |
| 端口可被启动参数 / 配置覆盖：`ctx.webStartup.port ?? 3080` | `packages/bundle/web-app/cordis.patch.yml` |
| 运行时：Node `^22.19.0 || >=24`，pnpm `11.21.0` | `package.json#engines/packageManager` |
| CLI 已处理 SIGINT 优雅退出（退出码 130，超时 5s） | `apps/cli/src/process-shutdown.ts` |

**结论**：启动器只需要 `spawn` 出 `dsh web` 并托管它的退出，就绪探测打端口即可，
无需侵入 DSH 内部实现。

---

## 3. 总体架构（分层）

```
┌────────────────────────────────────────────────────────────┐
│                UI / Shell 层（启动器外壳）                   │
│   Phase1: 控制台（状态 + 日志 + 按键 q 退出）                 │
│   Phase2: 系统托盘（启动/停止/打开网页/退出）                 │
└───────────────────────────┬────────────────────────────────┘
                            │ 命令 / 事件
┌───────────────────────────▼────────────────────────────────┐
│                 Lifecycle Manager（生命周期状态机）           │
│   编排：加锁 → 派生 → 附加进程组 → 就绪探测 → 开浏览器 → 保活 │
│         → 关闭时优雅停 → 兜底强杀 → 退出                      │
└───────────────┬──────────────────────────┬─────────────────┘
                │                          │
┌───────────────▼──────────────┐  ┌────────▼──────────────────┐
│  Process Driver（子进程驱动） │  │  Readiness Probe（就绪探测）│
│  spawn / 日志流 / stop()      │  │  轮询 TCP 端口直到监听      │
└───────────────┬──────────────┘  └───────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────┐
│  Process Group / Job Object（进程组 / 作业对象）—— 孤儿防护    │
│  Windows: Job Object + KILL_ON_JOB_CLOSE                     │
│  POSIX  : detached 进程组 + kill(-pid)                        │
└───────────────┬─────────────────────────────────────────────┘
                │ spawn
┌───────────────▼─────────────────────────────────────────────┐
│   DSH 子进程：npx @deepseek-ai/dsh web  →  http://127.0.0.1:3080 │
└─────────────────────────────────────────────────────────────┘

旁路模块（被 Lifecycle 调用）：
  ConfigLoader（配置）  SingleInstance（单实例锁）  BrowserOpener（打开浏览器）  Logger（日志）
```

---

## 4. 模块设计

### 4.1 ConfigLoader —— 配置加载

读取启动器旁的同目录 `launcher.config.json`，所有字段有默认值：

```jsonc
{
  // 源码模式（默认，指向本地 checkout）：
  "command": ["pnpm", "dsh", "web"],
  "cwd": "D:\\DeepseekHarness\\deepseek-harness",  // DSH 工作目录；空 = 启动器自身目录
  // 若改用 npm 发布包，则替换为：
  //   "command": ["npx", "@deepseek-ai/dsh", "web"],  "cwd": ""
  "port": 3080,
  "url": "http://127.0.0.1:3080",
  "autoOpen": true,                              // 就绪后是否自动打开浏览器
  "readyTimeoutMs": 60000,                       // 就绪探测超时
  "shutdownTimeoutMs": 8000,                     // 优雅关闭等待上限（> CLI 的 5s）
  "onClose": "stop",                             // stop=关闭即停；detach=关闭不杀（可选）
  "ensureBuilt": false                           // 源码模式首次是否先 pnpm install && build
}
```

**职责**：解析 + 校验 + 合并默认值；`command` 允许空 → 用内置默认。

### 4.2 SingleInstance —— 单实例锁

- 启动时在用户临时目录写 `dsh-launcher.lock`（内容为 PID + 端口）。
- 已存在且 PID 存活 → 说明已有启动器：直接 `BrowserOpener.open(url)` 后退出（幂等）。
- 锁文件残留但 PID 已死 → 视为陈旧，抢占。
- 退出时删除锁文件。

**目的**：避免双击两次拉起两个 DSH 抢同一端口。

### 4.3 Process Driver —— 子进程驱动

```ts
interface ProcessDriver {
  pid: number
  onLog: (line: string, stream: 'stdout' | 'stderr') => void
  onExit: (code: number | null, signal: string | null) => void
  start(): void
  stop(kind: 'graceful' | 'force'): Promise<void>
}
```

- `start()`：`child_process.spawn(command[0], command.slice(1), { cwd, stdio: ['ignore','pipe','pipe'] })`，
  逐行转发 stdout/stderr 到 `onLog`。
- `stop('graceful')`：向子进程发 `SIGINT`（等价 Ctrl+C，DSH 已有优雅退出），
  等待 `shutdownTimeoutMs`；超时再 `stop('force')`。
- `stop('force')`：`taskkill /PID <pid> /T /F`（Windows）/ `process.kill(-pid,'SIGKILL')`（POSIX）。

### 4.4 Process Group / Job Object —— 孤儿防护（关键）

**问题**：Windows 上「杀掉父进程」默认**不会**杀掉子进程，`dsh web` 可能连带拉起
更多孙进程（esbuild/vite/worker 等），仅靠 `child.kill()` 无法覆盖所有后代。

**方案（按可靠度）**：

| 层 | 机制 | 覆盖场景 |
|----|------|----------|
| 优雅关闭 | 给子进程发 SIGINT，等待退出 | 用户正常点关闭/按 q |
| 兜底强杀 | `taskkill /T /F`（递归杀进程树） | 优雅关闭超时 |
| 硬崩溃兜底 | Windows **Job Object**，`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` | 启动器被任务管理器强杀、进程崩溃 |

> Job Object 是「关闭启动器必杀 DSH」这一硬需求的**确定性保证**：只要启动器进程消亡，
> 内核即回收整个 Job 内的所有进程。这是与「仅靠脚本 try/finally」的本质区别。
> Windows 下可用 `windows-kill` / `@vscode/windows-process-tree`，或一个约 50 行的
> `ffi-napi`/原生 addon 封装 `AssignProcessToJobObject`。POSIX 用 `detached:true` +
> `process.kill(-pid)` 达到等价效果。

### 4.5 Readiness Probe —— 就绪探测

- 每 250ms 用 `net.connect(port, '127.0.0.1')` 探测，成功即 `ready`。
- 并发监听 `onExit`：若 DSH 在就绪前退出 → 判定启动失败，把完整日志打印给用户。
- 超过 `readyTimeoutMs` 未就绪 → 报错退出。

### 4.6 BrowserOpener —— 打开默认浏览器

| 平台 | 命令 |
|------|------|
| Windows | `cmd /c start "" "<url>"` |
| macOS | `open "<url>"` |
| Linux | `xdg-open "<url>"` |

### 4.7 Lifecycle Manager —— 生命周期状态机

```
IDLE ──▶ LOCKING ──▶ SPAWNING ──▶ ATTACH_JOB ──▶ WAITING_READY
                                                      │ 就绪
                                                      ▼
   EXITED ◀── STOPPING ◀── RUNNING ◀── OPENING_BROWSER
      ▲            │
      │            └─ 正常关闭：SIGINT → 等待 → 超时强杀
      └─ 任意时刻启动器被强杀：Job Object 兜底回收 DSH

分支：
  WAITING_READY ──(子进程提前退出)──▶ FAILED（输出日志后退出）
  LOCKING      ──(已有存活实例)──────▶ 直接开浏览器并退出
```

---

## 5. 技术选型

| 层 | 方案 | 理由 |
|----|------|------|
| 语言/运行时 | **Node.js 22+（TypeScript）** | DSH 本身就要求 Node，零额外运行时，与仓库生态一致 |
| 进程派生 | `node:child_process` spawn | 标准、跨平台、可流式读日志 |
| 孤儿防护(Win) | Job Object（`KILL_ON_JOB_CLOSE`） | 父进程异常死亡时内核兜底杀后代，唯一确定性方案 |
| 孤儿防护(POSIX) | 进程组 + `kill(-pid)` | 标准做法 |
| 就绪探测 | `net.connect` 轮询端口 | 无额外依赖，不依赖健康端点 |
| 打开浏览器 | 平台命令（见 4.6） | 零依赖 |
| 单实例 | 锁文件 + PID 校验 | 简单够用 |
| UI（Phase1） | 控制台（彩色状态 + q 退出） | 满足「双击 + 关闭即停」最小闭环 |
| UI（Phase2） | 系统托盘（`systray`/`tray`） | 常驻体验更好，可 Start/Stop/Open |
| 打包 | esbuild 打包 + `@yao-pkg/pkg` → 单文件 `.exe` | 双击即用，不暴露 Node 依赖 |

### 为什么不首选 Electron / Tauri？

| 方案 | 结论 |
|------|------|
| Electron | 体积 ~200MB、启动慢；对「进程托管」而言过重 |
| Tauri | 长期体验最佳（原生托盘 + Rust 原生 Job Object），但需 Rust 工具链、开发周期长 |
| **Node 单文件** | 与 DSH 同栈、最快落地、体积小；满足全部硬需求 |

**建议路线**：先做 Node MVP（Phase 1），验证 UX 后若需要常驻托盘 / 图形化再演进到 Tauri（Phase 3），
核心的「生命周期 + 孤儿防护」逻辑可原样迁移（Tauri 后端用 Rust 重写 Job Object 部分）。

---

## 6. 项目目录结构（建议）

```
harness-launcher/
├── package.json
├── launcher.config.json          # 用户可编辑的启动配置
├── ARCHITECTURE.md               # 本文档
├── src/
│   ├── main.ts                   # 入口：装配 + UI/Shell 编排
│   ├── config.ts                 # 4.1 配置加载
│   ├── lifecycle.ts              # 4.7 状态机
│   ├── process-driver.ts         # 4.3 子进程驱动
│   ├── job-object.ts             # 4.4 进程组/Job Object
│   ├── probe.ts                  # 4.5 就绪探测
│   ├── browser.ts                # 4.6 打开浏览器
│   ├── single-instance.ts        # 4.2 单实例锁
│   └── log.ts                    # 日志格式化（时间戳/颜色/级别）
├── scripts/
│   ├── build.ts                  # esbuild 打包为单文件
│   └── package-exe.ts            # @yao-pkg/pkg 生成 DSH-Launcher.exe
└── README.md                     # 使用说明
```

---

## 7. 关键边界情况与错误处理

| 场景 | 处理 |
|------|------|
| 端口已被占用（已有 DSH 在跑） | 探测端口已就绪 → 视为「已在运行」，仅打开浏览器后退出 |
| Node / pnpm 缺失 | 明确报错 + 给出安装指引（Node ≥ 22.19，pnpm 用 corepack） |
| 源码模式首次未构建 | `ensureBuilt=true` 时先 `pnpm install && pnpm run build` |
| DSH 就绪前崩溃 | 停止探测，回放捕获的日志，非零码退出 |
| 优雅关闭超时 | 升级为 `taskkill /T /F` 强杀 |
| 启动器被任务管理器强杀 | Job Object 兜底，DSH 被内核回收 |
| 浏览器打开失败 | 不阻塞启动器，降级为打印 URL 提示手动访问 |

---

## 8. 实施路线图

- **Phase 1（MVP，推荐先做）**：Node + TS 实现 4.1–4.7，控制台 UI，
  `esbuild` 打包 + `.bat` 双击包装；先不做 Job Object，用 `taskkill /T /F` 覆盖「优雅+超时」。
- **Phase 2**：补上 Windows Job Object（`KILL_ON_JOB_CLOSE`）补齐硬崩溃兜底；
  增加系统托盘 UI；`@yao-pkg/pkg` 产出单文件 `DSH-Launcher.exe` + 图标。
- **Phase 3（可选）**：Tauri 重写壳（原生托盘/设置界面/日志面板），
  复用同一生命周期模型，Rust 原生 Job Object。

---

## 9. 最小可运行核心（伪代码骨架）

```ts
// main.ts 核心流程（省略日志/错误分支）
const cfg = loadConfig()
if (await alreadyRunning(cfg)) { await openBrowser(cfg.url); process.exit(0) }
acquireLock()

const child = spawn(cfg.command[0], cfg.command.slice(1), { cwd: cfg.cwd, stdio: ['ignore','pipe','pipe'] })
attachToJobObject(child.pid)                      // Phase2 启用
streamLogs(child)

await waitUntilReady(cfg.port, cfg.readyTimeoutMs, child)
if (cfg.autoOpen) await openBrowser(cfg.url)

const shutdown = async () => {
  await gracefulStop(child, cfg.shutdownTimeoutMs) // SIGINT → 等待 → 强杀
  releaseLock()
}
process.on('SIGINT', shutdown)                     // 控制台 Ctrl+C / 关闭
process.on('SIGTERM', shutdown)
if (process.platform === 'win32') enableConsoleCloseHandler(shutdown)
```
