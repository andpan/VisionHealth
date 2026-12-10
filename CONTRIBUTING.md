# 贡献指南（Contributing to VisionHealth）

感谢你关注 **舒目 VisionHealth**！无论是报告问题、改进视觉训练体验、适配 macOS/Linux 原生能力，还是完善文档，都非常欢迎你的参与。

---

## 1. 开发环境准备

- **Node.js**：`>= 20.0.0`（推荐 Node 22 LTS）
- **pnpm**：`>= 9.0.0`
- **Rust 工具链**（仅构建/调试桌面端时需要）：最新 Stable（Edition 2021），包含 `rustfmt` 与 `clippy`
- **系统依赖**：
  - **Windows**：Edge WebView2 Runtime（Windows 11 默认自带）+ Visual Studio C++ Build Tools
  - **macOS**：Xcode Command Line Tools
  - **Linux**：参考 [Tauri 2 Linux 前置依赖文档](https://v2.tauri.app/start/prerequisites/#linux)

---

## 2. 本地开发与常用命令

```bash
# 安装前端依赖
pnpm install

# 启动 Web SPA 开发模式（http://localhost:5173）
pnpm run dev

# 启动 Tauri 2 桌面端联调（自动拉起前端 + Rust 后端）
pnpm run tauri:dev

# 构建前端静态产物（dist/）
pnpm run build

# 构建桌面端安装包（Windows NSIS）
pnpm run tauri:build
```

### 提交前必跑检查

```bash
# 一键执行前端类型检查 + Rust 格式检查 + Clippy 零警告 + 单元测试
pnpm run check
```

也可分项运行：

```bash
pnpm run typecheck        # TypeScript 类型检查
pnpm run rust:fmt         # 自动格式化 Rust 代码
pnpm run rust:fmt:check   # 检查 Rust 格式
pnpm run rust:clippy      # Clippy 静态检查（-D warnings）
pnpm run rust:test        # 运行 Rust 单元测试
```

---

## 3. 核心设计原则（请务必遵守）

在提交新功能或修改现有交互前，请确认符合以下产品与架构基线：

1. **眼科医学诚实边界**：不得在文案或宣传中暗示本软件可以「治疗近视」「消除散光」或替代医学验光诊疗；任何进阶模块（如裸眼 3D）须保留清晰安全提示。
2. **温和不劫持体验**：严禁引入强制锁屏、不可关闭的强弹窗或刺耳高频蜂鸣提示音；到点提醒须支持推迟与跳过。
3. **眼科人因配色规范**：界面配色统一复用 `src/styles/theme.css` 中的语义变量，避免使用高眩光纯白（`#FFFFFF`）或高光晕纯黑（`#000000`）。
4. **跨端边界清晰**：前端业务代码禁止直接散落调用 Tauri 原生 API，请统一通过 `src/platform/adapter.ts` 抽象接口与 `webAdapter.ts` / `tauriAdapter.ts` 实现，确保纯 Web 模式优雅降级且零报错。
5. **纯本地零隐私外泄**：不引入任何第三方遥测、埋点、账号体系或非必要的外部网络请求。

更多架构与模块设计细节请参阅 [doc/design.md](doc/design.md)。

---

## 4. 提交规范与 Pull Request 流程

1. Fork 本仓库并从 `master` 拉取特性分支（例如 `feat/macos-idle-detection` 或 `fix/pursuit-resize`）。
2. 提交信息推荐使用 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/) 风格：
   - `feat:` 新增功能
   - `fix:` 修复缺陷
   - `docs:` 文档更新
   - `refactor:` 重构（不改变外部行为）
   - `perf:` 性能优化
   - `test:` 测试补充
   - `chore:` 构建/依赖/工具链杂项
3. 提交 PR 前请确保 `pnpm run check` 与 `pnpm run build` 全部通过，并在 PR 描述中说明改动背景、测试环境及（涉及 UI 改动时）截图或录屏。
