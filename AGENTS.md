# AGENTS.md

给在本仓库工作的 AI agent 的说明。先读这份，再看 `docs/launcher-v2-design.md` 与 `docs/ARCHITECTURE.md`。

## 1. 这是什么

**DSH-Launcher** —— DeepSeek Harness（DSH）的桌面启动器。双击即用：启动 `dsh web`，
就绪后打开浏览器；窗口关闭最小化到系统托盘；退出时停掉 harness 并清理全部进程，不留孤儿。

- 目标仓库（被启动的 DSH）在 `D:\DeepseekHarness\deepseek-harness`（本机 checkout，**不是本仓库**）。
- DSH 启动命令（源码模式）：`node apps/cli/lib/bin.js web`（cwd = DSH 根），Web 默认端口 3080，
  用 `--host 127.0.0.1 --port <n>` 覆盖。

## 2. 技术栈

- **外壳**：Electron + Vue 3 + **electron-vite**（渲染层 Vite/HMR + 主/preload 打包）+ electron-builder（打包）。
- **后端服务**：纯 TypeScript、零运行时依赖（只用 `node:*`），即 `src/main/service/`。
- **包管理**：pnpm。**全项目 ESM**（`package.json` 有 `"type": "module"`），electron-vite 2.3 +
  `"type": "module"` + Electron ≥28 时：主进程走 Vite lib 模式输出为 **`out/main/index.js`**（ESM 内容、
  `.js` 后缀），preload 被 electron-vite 显式改写为 **`out/preload/index.mjs`**。因此
  `package.json#main` 指向 `./out/main/index.js`，preload 路径用 `../preload/index.mjs`
  （见 `src/main/index.ts`）。主进程用 `import.meta.url` 推导 `__dirname`，preload 需
  `sandbox: false`。`electron.vite.config.ts` 用 `externalizeDepsPlugin()` 外置依赖。

## 沟通语言

- 日常沟通必须使用中文，直奔主题，优先说明结论、改动和验证结果。
- 技术报错、异常名、API 名称、命令输出、库名、配置键、HTTP 状态码等保留英文原文。
- 如果出现错误，不要只翻译或概括；必须保留关键英文错误信息，方便用户复制到搜索引擎查询。
- 解释技术方案时可以中文为主，英文术语保留原名，例如 `ECharts`、`localStorage`、`setInterval`、`DOMContentLoaded`。
- 用户英文基础较弱，避免要求用户用英文补充需求；需要确认时用中文问一个关键问题即可。
- 每次回复的最末尾加上`Ciallo～(∠・ω< )⌒☆`

## 工作方式与用户偏好

- 默认以效率和结果为导向，不频繁确认，不把简单事项拆成多轮询问。
- 需求足够明确时直接执行；只有在继续操作会带来明显风险或产生不可逆影响时才先询问。
- 中间反馈要短，说明正在做什么、发现了什么、下一步是什么。
- 不要为了显得顺利而掩盖问题。无法完成、验证失败、环境缺失、网络失败都要真实说明。
- 不要编造不存在的测试、构建结果、Git 远端、依赖版本或浏览器验证。

## 核心架构约定

### 1. 共享代码 (`src/shared/`)

主进程和渲染进程共用的代码放在 `src/shared/`：

- `src/shared/types/` — TypeScript 类型/接口定义
  - `solution/` — 领域模型（ModuleScriptItem, ModuleAction, FlaskItem, ChemicalsItem, FluidConfig, ValveConfig, LiquidTransferBasics, ConnectionGraphNode, ReagentBottleItem, UserSettings）
  - `ipc/` — IPC 通信接口
- `src/shared/utils/` — 工具函数（basicUtils, tomlUtils, dataHandleUtils, uuidUtils, dateUtils, codeFormatUtils 等）

### 2. 路径别名

在 `tsconfig.json` 和 `electron.vite.config.ts` 中配置：

| 别名        | 实际路径                             |
| ----------- | ------------------------------------ |
| `@renderer` | `src/renderer/src/`                  |
| `@shared`   | `src/shared/`                        |

## 代码规范

### 命名约定

- **ts文件名**：驼峰命名法，如 basicUtils.ts
- **类名**：大驼峰（PascalCase），如 BaseInstrument
- **普通变量**：小写 + 下划线，如 user_name
- **配置项变量**：大写 + 下划线，如 DEFAULT_CONFIG
- **方法**：驼峰命名法（lower camel case），如 getUserList
- **pinia属性**: 大写 + 下划线，如 DEFAULT_CONFIG
- **文件夹命名**：小写 + 横杠（-），如 basic-utils

### 新写的方法

1. 新写的方法一律采用箭头函数

## 安全与红线

- 如果需要引入添加第三方库必须让用户进行确认，没有确认前不进行操作的推进
- 禁止在代码中硬编码个人密码、账号凭据、API Key、Access Token、Refresh Token、Cookie、私钥或真实业务密钥。
- 禁止提交 `.env`、`.env.local`、`.env.*`、密钥文件、导出的浏览器 Cookie、真实用户数据或本地机器敏感路径。
- 如果需要示例配置，只能提交 `.env.example`，并使用占位符，例如 `YOUR_API_KEY_HERE`。
- 不要把用户个人信息、真实订单、真实客户名单或内部业务数据写入演示页面。需要数据时使用模拟数据。
- 引入外部 CDN 或第三方资源前，要考虑可用性和隐私影响；不要加入未知来源脚本。
- 不执行破坏性命令，例如 `git reset --hard`、批量删除、清空目录，除非用户明确要求并确认目标路径。



## 命令

```bash
pnpm install       # 联网机器上执行一次
pnpm dev           # 开发模式（渲染层 HMR + 主进程热重启）
pnpm build         # electron-vite 编译到 out/
pnpm build:win     # 编译 + electron-builder 出便携单文件 exe → release/
pnpm typecheck     # = typecheck:node (tsc) + typecheck:web (vue-tsc)
pnpm cli           # 无头 CLI：tsx src/main/cli.ts（复用后端服务，用于冒烟测试）
```

> `pnpm-workspace.yaml` 里的 `allowBuilds` 已放行 `electron`/`esbuild` 的构建脚本（pnpm 11 起
> 该设置从 `package.json#pnpm` 迁移到 `pnpm-workspace.yaml`）；若升级依赖后再报
> `ERR_PNPM_IGNORED_BUILDS`，运行 `pnpm approve-builds` 重新放行。

## 目录结构

```
src/shared/              主进程与渲染进程共享的代码（@shared 别名指向这里）
  types/
    config.ts            LauncherConfig 类型
    lifecycle.ts         LifecycleState 类型
    ipc/index.ts         StateSummary / LogEntry / LauncherApi
    index.ts             barrel
  utils/
    format.ts            formatStateLabel()（状态→中文标签）
    index.ts             barrel
  index.ts               barrel
src/main/index.ts        Electron 主进程：窗口/托盘/关闭行为/IPC/生命周期装配
src/main/cli.ts          无头 CLI 入口（复用 service，冒烟测试用）
src/main/service/        生命周期后端（与 GUI 解耦）
  config.ts              配置加载/校验；loadConfig(configDir?)；isConfigured()；DEFAULT_CONFIG
  lifecycle.ts           状态机：start()/stop() 幂等；run() 供 CLI 一次性用
  processDriver.ts       spawn DSH + 逐行转发日志
  probe.ts               net.connect 轮询端口就绪
  killTree.ts            Windows taskkill /T /F；POSIX kill(-pid)
  jobObject.ts           Phase 2 占位（Windows Job Object 硬崩溃兜底）
  singleInstance.ts      锁文件 + PID 校验
  browser.ts / log.ts / run.ts
src/preload/index.ts     contextBridge 暴露 window.api（类型来自 @shared）
src/preload/index.d.ts   声明全局 window.api 类型
src/renderer/            Vue 3 前端（index.html + src/App.vue + main.ts）
```

## 文档存放位置

- 新文档类文件默认放在`\docs`

## 架构与关键约定

- **「GUI 壳 + 生命周期后端」**：前端只通过 IPC 调命令、订阅状态事件；进程管理逻辑全在后端。
  后端不 import 任何 electron/vue，因此可被 `cli.ts` 独立复用。
- **import 两种风格**（约定，别混用）：
  - `src/main/service/*`（原生 node 可跑）：用**相对路径 + `.ts` 后缀**，如 `import type { LauncherConfig } from '../../shared/types/config.ts'`；
  - 主进程/preload/渲染层（electron-vite/Vite 打包）：用 **`@shared` 别名 + `.ts` 后缀**，如 `import type { StateSummary } from '@shared/types/ipc/index.ts'`。
- **ts 文件名驼峰**（`processDriver.ts` / `killTree.ts` / `singleInstance.ts` / `jobObject.ts`），
  文件夹 kebab-case；配置常量大写（`DEFAULT_CONFIG`）；新方法用箭头函数。
- **状态机**：`idle → starting → waiting-ready → running`；`stop()` 回 `idle`；异常进 `failed`；
  端口被占用/已有实例进 `already-running`。`Lifecycle.start()/stop()` 幂等，GUI 直接调这两个方法。
- **IPC 契约**（`src/main/index.ts` + `src/preload/index.ts`）：
  - invoke：`launcher:get-state`、`launcher:get-config`、`launcher:save-config`、`launcher:start`、`launcher:stop`
  - 事件：`launcher:state`（`{state,running,configured,port,url}`）、`launcher:log`（`{line,stream,at}`）
- **单实例**：主进程 `app.requestSingleInstanceLock()`；二次启动唤醒已有窗口。
- **关闭行为**：`config.closeBehavior = exit | tray`，未设置时首次关窗弹窗询问并记住（`src/main/index.ts#handleWindowClose`）。
  真正的退出统一走 `quitApp()`：先 `lifecycle.stop()` 再 `app.quit()`。

## 6. 配置

- 持久化位置：Electron 传 `app.getPath('userData')`，无头 CLI 用 `defaultConfigDir()`：
  - Windows `%APPDATA%\DSH-Launcher\config.json`
  - 其他 `~/.config/dsh-launcher/config.json`
- 环境变量 `DSH_LAUNCHER_CONFIG` 可指定一个**确切文件路径**覆盖（冒烟测试用 `./smoke.config.json`）。
- schema 见 `src/main/service/config.ts` 的 `LauncherConfig`（含 `command/cwd/port/host/url/autoOpen/autoStartOnLaunch/closeBehavior/onClose/…`）。
- `loadConfig` 会**强制追加** `--host`/`--port`（先剥离命令里已有的同名参数），保证探测与 DSH 实际监听一致。
- 空 `cwd` = 「未配置」，`isConfigured()` 据此判断是否要显示首启向导。

## 7. 平台行为与已知坑

- **Windows 无法向子进程投递真正的 Ctrl+C**：关停用 `taskkill /T /F` 杀整棵树，失败则 `child.kill()` 兜底
  （见 `lifecycle.ts#stop`）。DSH 的会话 JSONL 是 write-through，强杀损失小。
- **Job Object（`KILL_ON_JOB_CLOSE`）尚未实现**（`job-object.ts` 是空实现）：任务管理器强杀本应用时，
  DSH 可能残留。Phase 2c 用 `koffi` FFI 补上。这是「退出必停、不留孤儿」的最终确定性保证。
- **本仓库的沙箱环境无 npm 网络**：`pnpm install` 在这里跑不通（electron/vue 装不了）。
  因此在本环境**只能**做：后端 service 模块的 tsc 类型检查 + 用原生 `node` 跑 CLI 冒烟测试（见 §8）；
  主进程/preload/渲染层需要联网机器 `pnpm install && pnpm dev` 才能验证。
- 主进程/preload/渲染层类型检查依赖 electron/vue 的类型，未安装时 `pnpm typecheck` 会报找不到模块——属预期。

## 8. 冒烟测试（后端，本环境可跑）

用 DSH 的 tsc 单独检查后端（避免 electron/vue 缺类型）：

```bash
# 类型检查 service + cli（借用 DSH checkout 的 tsc 和 @types/node）
& "D:\DeepseekHarness\deepseek-harness\node_modules\.bin\tsc.cmd" --ignoreConfig --noEmit \
  --target ES2022 --module ESNext --moduleResolution Bundler --lib ES2022 --strict \
  --skipLibCheck --allowImportingTsExtensions --verbatimModuleSyntax --noUncheckedIndexedAccess \
  --types node --typeRoots "D:\DeepseekHarness\deepseek-harness\node_modules\@types" \
  (Get-ChildItem src/main/service/*.ts | % FullName) src/main/cli.ts

# 运行时冒烟（用 smoke.config.json：端口 3090、独立 DSH_HOME、autoOpen=false、stdio=inherit）
# 原生 node 直接跑（type:module 使 .ts 走 type-stripping，沙箱可跑）；联网机器也可用 pnpm cli（tsx）
DSH_LAUNCHER_CONFIG=./smoke.config.json DSH_LAUNCHER_AUTO_QUIT_MS=4000 node src/main/cli.ts
```

> 冒烟用端口 3090，避免和当前 3080 上运行的 DSH Web 冲突；`smoke.config.json` 里 `env.DSH_HOME`
> 指向仓库内 `.tmp-dsh-home`，隔离会话状态。

## 9. 当前进度 / 下一步

- 已完成：Phase 1 后端 + electron-vite/Vue3 基础框架（主进程+preload+渲染层+打包配置+AGENTS）。
- Phase 2a 待做（见 `docs/launcher-v2-design.md` §7）：首启配置向导（DSH 路径/端口 + 安装指引 + 环境检测）、
  设置页、托盘图标、`detect-env`/`create-shortcut`/`open-url` IPC、Job Object（koffi）。
