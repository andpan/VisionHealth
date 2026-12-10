<div align="center">
  <img src="./src-tauri/icons/app-icon.svg" alt="舒目 VisionHealth Logo" width="88" height="88" />

  <h1>舒目 VisionHealth</h1>

  <p><strong>面向久坐屏幕办公人群的工位视觉缓解与温和定时护眼提醒工具</strong></p>

  <p>
    <a href="./README.md"><strong>简体中文</strong></a> ·
    <a href="./README.en.md">English</a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/version-0.2.0-1F5C4E?style=flat-square" alt="Version 0.2.0" />
    <img src="https://img.shields.io/badge/license-MIT-2E7D6B?style=flat-square" alt="License MIT" />
    <img src="https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white" alt="Tauri 2" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=1F2E28" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Web-4E6159?style=flat-square" alt="Platform Windows | macOS | Web" />
  </p>
</div>

---

## 为什么做舒目 VisionHealth？

传统护眼软件常常有两个极端：要么只弹一条毫无指导的提示，看一眼就关掉；要么直接**强制锁屏**，粗暴打断编码、写作与会议心流，最终难逃被卸载的命运。

**舒目 VisionHealth** 围绕「**科学有效、温和不打扰、本地零隐私外泄**」三个核心原则打造：

- **真正可执行的 6 大视觉缓解训练**：覆盖泪膜重建（眨眼）、眼外肌舒展（追视 / 扫视）、睫状肌调节放松（工位双焦远眺）、双眼聚散放松（裸眼 3D 进阶）与零光刺激闭眼暗休。
- **温和提醒，绝不强制锁屏**：桌面端后台到点仅弹出轻量无边框透明悬浮卡片，**不唤醒主窗口**；支持一键「开始」「推迟 5 分钟」「跳过本次」，并内置全屏/会议/演示自动勿扰与离席自动重置。
- **眼科人因视觉与纯合成柔音**：日间暖象牙（`#F4F2EB`）+ 夜间暖炭灰（`#242725`）+ 闭眼暗休极暗态（`#161816`），规避纯白高眩光与纯黑纯白散光光晕；纯 Web Audio API 低频和声（260–520 Hz）与可选中文语音，支持看远与闭眼全程免看屏。
- **100% 本地运行，零账号零联网**：全部护眼方案、偏好设置与训练效果统计均保存在本地，无任何数据上报。

---

## 核心特性

| 能力模块 | 说明 |
| --- | --- |
| **六大视觉训练模块** | 统一 `(50vw, 50vh)` 中心视觉圆点生命周期与平滑过渡桥，1–10 s 过渡时长可调，静态 SVG + GPU `translate3d` 保障 2K/4K 高刷流畅 |
| **多方案自由编排** | 内置 3 套科学默认方案，支持新建、复制、改名、分钟/小时自定义提醒间隔、同一模块重复添加、跨端指针拖拽排序与单步调时 |
| **真全屏沉浸舞台** | 自动隐匿轻悬浮 HUD（鼠标静止 2.5 s 淡出）、影院级平滑渐暗幕布（规避明暗骤变刺眼），随时暂停、跳过或按 `ESC` 退出 |
| **桌面端原生底座** | 系统托盘常驻、关闭最小化到托盘、开机自启、单实例保护、独立无边框透明悬浮提醒窗、离席空闲自动重置、全屏/演示自动勿扰 |
| **效果验证闭环** | 训练结束后 1 秒非强制轻反馈（`缓解明显 / 一般 / 无感 / 跳过`），沉淀今日次数、累计时长与分模块有效率降序排行 |
| **Web 与桌面双形态** | 通过 `PlatformAdapter` 自动探测运行环境，桌面端与浏览器 Web SPA 100% 共享 UI 与训练模块，Web 端零报错优雅降级 |

---

## 六大视觉训练模块

| 模块 | 默认时长（可调） | 节奏与交互 | 核心生理目标 |
| --- | --- | --- | --- |
| **深度完整眨眼** (`blink`) | 40 s（15–120 s） | 10 s 舒缓三拍（轻闭 3 s → 轻挤 2.5 s → 缓睁 4.5 s），模拟真实上睑主导闭合 | 挤压睑板腺排出脂质、重建泪膜，缓解用眼干涩 |
| **眼球平滑追视** (`pursuit`) | 60 s（20–120 s） | 「横 8 字 / 柔和圆周 / 横纵往返」匀速平滑轨迹，宽屏黄金视角自适应 | 放松六条眼外肌，打破长期固定凝视僵硬 |
| **四向 / 对角快速扫视** (`saccade`) | 40 s（15–90 s） | 8 锚点按 2.0 s 节律交替点亮 + 轻量引导光点 | 激活眼球灵活度，拓展僵化的中心视野 |
| **工位双焦切换** (`dual-focus`) | 60 s（20–180 s） | 15 s 周期（注视屏幕中心 5 s ↔ 抬头远眺 3–6 m 外 10 s），配音频/语音口令 | 引导晶状体调节充分放松，缓解睫状肌持续紧张 |
| **裸眼 3D / 双点融合** (`stereogram`) | 60 s（20–120 s） | 双点平行眼校准（100–480 px 间距自动记忆）+ 低眩光随机点立体图（SIRDS） | 进阶辅助训练：舒缓近距阅读引起的双眼内聚紧张 |
| **闭眼暗休收尾** (`closed-rest`) | 50 s（15–180 s） | 屏幕平滑渐暗至 `#161816`，4-6 共振呼吸（吸 4 s / 呼 6 s）+ 整秒锁相音声 | 全程闭眼隔绝光刺激与调节反射，深度收尾恢复 |

---

## 内置科学默认方案

| 方案名称 | 默认间隔 | 编排步骤（对齐动作周期整数倍） | 总时长 | 适用场景 |
| --- | --- | --- | --- | --- |
| **日常高频微休**（默认） | 20 分钟 | 深度完整眨眼 40 s → 工位双焦切换 45 s | 85 s | 贴合 20-20-20 护眼原则，高频润泽泪膜与远眺松弛 |
| **深度办公放松** | 45 分钟 | 眨眼 40 s → 追视 60 s → 双焦 60 s → 闭眼暗休 50 s | 210 s | 常规专注工作段后的全链路舒缓 |
| **全套眼肌舒展** | 60 分钟 | 眨眼 40 s → 追视 60 s → 扫视 40 s → 双焦 60 s → 裸眼 3D 60 s → 闭眼暗休 60 s | 320 s | 长时间高强度用眼后的深度恢复闭环 |

> 可随时在「训练方案」页面自由修改、复制、新建方案，或一键「恢复默认预设」。

---

## 眼科医学边界与安全声明

> **请务必知悉**：VisionHealth 严守科学诚实边界，拒绝任何「看屏幕即可治近视/消散光」的伪科学宣传。
>
> - **有效范围**：屏幕视觉节奏训练主要用于**缓解干眼、眼外肌僵硬与长时间盯屏带来的视疲劳症状**，并帮助建立规律间歇用眼习惯。
> - **睫状肌放松**：单纯停留在固定屏距的动画无法彻底放松睫状肌，因此本工具将**离屏远眺（工位双焦切换）**与**闭眼暗休**作为核心环节。
> - **不可治愈结构性眼病**：本软件**不能治愈或逆转真性近视、角膜/晶状体结构性散光或器质性眼病**，不能替代正规医院眼科验光与临床诊疗。
> - **进阶模块提示**：进行「裸眼 3D / 双点融合」或「快速扫视」时，如出现头晕、眼胀、重影不散等不适，请立即停止并切换至「闭眼暗休」。

---

## 跨平台支持现状

| 平台 | 运行形态 | 原生通知 | 系统托盘 / 开机自启 | 独立悬浮提醒窗 | 离席自动重置 / 全屏自动勿扰 |
| --- | --- | :---: | :---: | :---: | :---: |
| **Windows 10 / 11 (x64)** | Tauri 2 桌面端（NSIS 安装包） | ✅ | ✅ | ✅ | ✅（Win32 原生 API） |
| **macOS 10.15+ (Apple Silicon / Intel)** | Tauri 2 桌面端（DMG 安装包） | ✅ | ✅（模板图标 + Dock 唤回） | ✅ | ✅（CoreGraphics 免权限检测） |
| **全平台浏览器** | Web SPA（单页应用） | ✅ | 降级 | 页内温和弹窗 | 支持手动勿扰 |
| **Linux** | Tauri 2 源码编译 | ✅ | ✅（需本地打包） | ✅ | 欢迎 PR 补齐原生检测 |

---

## 快速开始

### 方式一：直接下载桌面端（Windows / macOS）

前往 [GitHub Releases](https://github.com/andpan/VisionHealth/releases) 下载对应平台安装包（中文系统安装后自动显示为「**舒目**」，其他语言系统显示为「**VisionHealth**」）：

- **Windows 10 / 11 (x64)**：下载 `VisionHealth_x.y.z_x64-setup.exe`（当前用户安装包，免管理员权限），双击安装即用。
- **macOS Apple Silicon（M1 / M2 / M3 / M4）**：下载 `VisionHealth_x.y.z_aarch64.dmg`，拖入「应用程序（Applications）」即可。
- **macOS Intel (x64)**：下载 `VisionHealth_x.y.z_x64.dmg`，拖入「应用程序（Applications）」即可。

> **macOS 首次启动提示**：由于个人开源项目暂未进行 Apple 付费公证，首次启动若提示「无法验证开发者」或「已损坏」，请在拖入「应用程序」后于终端执行一次放行命令：
> ```bash
> xattr -cr /Applications/VisionHealth.app
> ```

### 方式二：从源码运行与构建

#### 前置环境

- **Node.js** `>= 20.0.0`（推荐 Node 22 LTS）
- **pnpm** `>= 9.0.0`
- **Rust** Stable 工具链（仅运行或构建 Tauri 桌面端时需要；Windows 另需 Edge WebView2 与 Visual Studio C++ Build Tools）

#### 安装与启动

```bash
# 1. 克隆仓库
git clone https://github.com/andpan/VisionHealth.git
cd VisionHealth

# 2. 安装依赖
pnpm install

# 3. 仅运行 Web 版（浏览器访问 http://localhost:5173）
pnpm run dev

# 4. 运行 Tauri 2 桌面端开发联调
pnpm run tauri:dev
```

#### 构建与检查

```bash
# 构建 Web 静态产物（输出至 dist/）
pnpm run build

# 构建桌面端发布安装包（Windows NSIS / macOS DMG）
pnpm run tauri:build

# 一键运行全量质量检查（TS 类型检查 + Rust 格式/Clippy/单元测试）
pnpm run check
```

---

## 技术栈与项目结构

- **前端**：React 19 + TypeScript 5 + Vite 6 + `lucide-react` + 原生 CSS 语义变量
- **桌面壳层**：Tauri 2（Rust 2021）+ `tauri-plugin-notification` + `tauri-plugin-autostart` + `tauri-plugin-single-instance` + `windows-sys`
- **音频引擎**：纯 Web Audio API 低频和声合成 + Web Speech API (`zh-CN`)

```text
VisionHealth/
├── doc/
│   └── design.md               # 产品与架构权威设计文档
├── src/
│   ├── App.tsx                 # 顶层状态编排（计时、空闲重置、勿扰、托盘联动、训练队列）
│   ├── audio/soundEngine.ts    # 纯 Web Audio 和声合成与语音引导引擎
│   ├── components/             # 计时面板、多方案编排器、偏好设置、提醒弹窗、全屏舞台与统计
│   ├── exercises/              # 六大跨端共享视觉训练组件 + 墙钟/几何插值工具
│   ├── platform/               # PlatformAdapter 平台抽象层（Web / Tauri 自动切换）
│   ├── store/storage.ts        # 模块目录、科学默认方案、localStorage 迁移与本地统计
│   ├── styles/theme.css        # 日间/夜间/闭眼暗休三态眼科人因视觉 Token
│   └── types/vision.ts         # 全局 TypeScript 领域类型契约
└── src-tauri/                  # Tauri 2 Rust 后端、权限白名单、品牌图标与安装包配置
    ├── capabilities/default.json
    ├── icons/
    └── src/
        ├── lib.rs              # 窗口生命周期、独立悬浮提醒窗与 13 个 IPC Commands
        ├── system_state.rs     # Windows Win32 与 macOS CoreGraphics 空闲/全屏勿扰原生状态查询
        └── tray.rs             # 系统托盘 / macOS 菜单栏模板图标与动态菜单
```

更详细的产品设计、视觉 Token、状态流转与 IPC 契约请阅读 [产品与架构设计文档 (doc/design.md)](./doc/design.md)。

---

## 参与贡献与开源协议

- 欢迎提交 Issue 与 Pull Request，参与前请阅读 [贡献指南 (CONTRIBUTING.md)](./CONTRIBUTING.md)。
- 隐私承诺与安全反馈方式请查阅 [安全与隐私说明 (SECURITY.md)](./SECURITY.md)。
- 版本变更记录详见 [更新日志 (CHANGELOG.md)](./CHANGELOG.md)。
- 本项目基于 [MIT License](./LICENSE) 开源。
