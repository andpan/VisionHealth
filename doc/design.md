# 舒目 VisionHealth — 工位视觉缓解与护眼提醒工具产品与架构设计文档

> **文档状态**：权威生效版（Phase 1 Web SPA & Phase 2 Tauri 2 Windows 桌面端均已落地）  
> **仓库地址**：`https://github.com/andpan/VisionHealth`  
> **核心定位**：面向日均伏案 7–8 小时桌面办公人群的工位视觉缓解训练与温和定时护眼提醒工具

---

## 核心决策总览

| 维度 | 核心决策 | 关键约束与收益 |
| --- | --- | --- |
| **产品边界** | 聚焦「缓解视疲劳症状与养成用眼习惯」，严守眼科医学诚实边界 | 屏幕动画解决干眼与眼外肌僵硬；睫状肌放松靠工位看远与闭眼暗休；明确声明不可治愈结构性散光 |
| **演进路线** | **Phase 1 Web SPA**（单页应用，Single Page Application）验证 → **Phase 2 Tauri 2** 桌面端正式落地 | 零后端、零账号；100% 复用前端 UI 与六大训练模块，通过 `PlatformAdapter` 自动按运行时切换 Web / Tauri 桌面端 |
| **桌面原生能力** | 系统托盘常驻、开机自启、单实例保护、全局键鼠离席空闲重置、全屏/演示自动勿扰（DND，Do Not Disturb）、**独立无边框透明悬浮提醒窗**与原生真全屏 | 托盘右键直达常用操作；后台到点仅弹出轻量悬浮卡片（窗口 `628×494` 含阴影留白，实体约 `564×426`）不唤醒 `1280×800` 主窗口；全屏/会议自动延后，离席回座自动重置 |
| **训练内容** | 统一六大视觉训练模块库（眨眼、追视、扫视、双焦、裸眼 3D、闭眼暗休） | 覆盖眼表泪膜、眼外肌、睫状肌调节、双眼融像与暗环境休息全链路，全模块精确锚定 `(50vw, 50vh)` |
| **交互与壳层** | 桌面原生优先壳层（左侧 `220px` 边栏 + 三大单屏焦点视图 + 偏好设置弹窗）+ 真全屏沉浸式训练舞台 | 适配桌面窗口（默认 `1280×800`，最小 `960×640`）零纵向长页堆叠；全屏支持**统一中心视觉圆点生命周期**（默认 `5 s` 可调 `1–10 s`）+ `2.5 s` 自动隐匿 HUD（悬浮状态条） |
| **多方案与提醒** | **多方案编排（Multi-Plan）**驱动单一倒计时 + 温和缓冲（Gentle-Buffer）提醒 | 每套方案独立配置间隔与有序步骤（支持重复模块/拖拽排序）；桌面端到点弹独立浮窗，点击开始直入真全屏训练，绝不强制锁屏 |
| **视觉与动效** | 日间低眩光暖色 + 夜间暖炭灰 + Web Audio API（网页音频接口）低频合成音 + GPU（图形处理器）合成零拖影动效 | 严禁纯白高眩光与纯黑纯白高对比光晕；追视/扫视采用静态 SVG 导轨 + GPU `translate3d` 清晰靶点，消除 4K Canvas 重绘掉帧与液晶保持型模糊 |
| **效果验证** | 1 秒非强制轻反馈 + 100% `localStorage`（本地持久化存储）统计 | 沉淀今日次数、累计时长与分模块有效率排行，零隐私外泄 |

---

## 1. 产品目标与眼科医学边界

### 1.1 目标用户与核心痛点

- **目标人群**：每日持续面对电脑屏幕 7–8 小时的研发、设计、文字与通用桌面办公人员。
- **典型场景痛点**：
  1. **干眼与眼表烧灼感**：专注看屏时瞬目（眨眼）频率骤降且多为不完全眨眼，泪膜脂质层分布不足导致蒸发过快。
  2. **眼外肌僵硬与酸胀**：视线长时间固定在显示器中心狭小视角内，眼外肌缺乏多方向舒展。
  3. **调节痉挛（近视加重风险）**：持续 50–70 cm（厘米）近距离用眼使睫状肌长期处于紧张收缩状态，抬头看远时短暂模糊。
  4. **散光眩光敏感**：高对比度纯黑底纯白字或刺眼纯白界面会加剧散光人群的光学光晕（Halation）与重影疲劳。
  5. **强提醒反感**：传统强锁屏护眼软件打断编码、写作与会议心流，导致用户直接卸载。

### 1.2 显式眼科医学边界（诚实科普原则）

VisionHealth 拒绝「看屏幕即可治近视/消散光」的伪科学宣传，严格区分软件有效范围与生理边界：

| 生理机制 / 症状 | 屏幕视觉训练是否有效 | 本产品对应设计 | 医学边界声明 |
| --- | --- | --- | --- |
| **干眼 / 泪膜不稳定** | **明确有效** | 「深度完整眨眼」节奏引导（闭眼→轻挤→睁开），挤压睑板腺排出脂质、重建完整泪膜 | 仅针对用眼相关性蒸发过强型干眼缓解；病理性重度干眼症需遵医嘱使用人工泪液或物理治疗 |
| **眼外肌僵硬 / 视疲劳** | **明确有效** | 「眼球平滑追视」「四向/对角快速扫视」引导眼球在可控幅度内多向运动，缓解肌群僵滞 | 需配合保持头部稳定、避免用力拉扯感 |
| **睫状肌紧张 / 调节痉挛** | **纯看屏幕无效，必须离屏看远或闭眼** | 「工位双焦切换」强制视线越过显示器注视 3–6 m（米）外远景；「闭眼暗休」彻底切断近距调节刺激 | 任何停留在固定屏距的动画都无法让睫状肌彻底放松，因此本产品将**看远与闭眼**纳入核心流程 |
| **双眼融像与集合灵活性** | **辅助有效（存在个体差异）** | 「裸眼 3D / 双点融合」提供可控平行眼融像练习 | 进阶训练，附显眼安全提示：**出现头晕、眼痛、复视不适或高度散光敏感者立即停止** |
| **结构性散光 / 真性近视 / 器质性眼病** | **无效（软件不可治愈）** | 产品内显著标注医学免责与护眼科普说明 | **软件仅用于缓解视疲劳症状、建立间歇休息习惯，不能治愈或逆转角膜/晶状体结构性散光或真性近视**；持续视力下降须前往正规医院眼科验光检查 |

---

## 2. 两阶段演进路线

为避免在尚未验证真实工位护眼体感前过早投入桌面端打包、签名与跨系统权限适配成本，项目采用「Web 验证先行、桌面端零重构成型」的两阶段路线。

### 2.1 演进对比表

| 维度 | Phase 1：Web SPA（单页应用，已落地并持续兼容） | Phase 2：Tauri 2 桌面端（Windows NSIS 安装包已落地，兼容 macOS 扩展） |
| --- | --- | --- |
| **核心目标** | 零门槛开箱即用，通过保持浏览器标签页常驻，验证 6 大训练与温和提醒在真实工位中的缓解效果 | 实现后台无感常驻、系统级智能免打扰与自动唤醒，成为长期生产力护眼底座 |
| **技术栈** | Vite 6 + React 19 + TypeScript 5 + `lucide-react` + 原生 CSS（层叠样式表）变量 | **Tauri 2**（Rust 后端 + Edge WebView2 系统原生渲染视图）直接打包 Phase 1 前端产物 |
| **前端代码复用率** | 100% 原始基线 | **100% 共享 UI（用户界面）、状态与 6 大训练模块**，通过 `src/platform/index.ts` 自动按运行时注入 `TauriPlatformAdapter` |
| **数据存储** | 100% `localStorage`，零后端、零账号 | 沿用 WebView 本地持久化 `localStorage`（旧版配置自动无损迁移至含 `desktop` 字段的新结构） |
| **提醒送达方式** | Web Notification API（网页通知接口）+ Web Audio 提示音 + 标签页标题闪烁 + 页内缓冲弹窗 | `tauri-plugin-notification` 原生系统通知 + 系统托盘动态菜单 + **独立无边框透明置顶浮窗（`reminder`，`580×430`，不唤醒主窗口）** |
| **专属进阶能力** | 支持手动一键勿扰；桌面原生项自动降级灰态提示 | 开机自启、单实例保护、关闭最小化到托盘、**全局键鼠空闲自动重置计时（Idle Reset）**、**全屏/会议/演示自动勿扰（DND）**、无边框原生真全屏 |

### 2.2 双模式运行策略

前端入口通过 `'__TAURI_INTERNALS__' in window` 自动探测运行环境：在浏览器中运行 `WebPlatformAdapter` 保持纯 Web SPA 零报错可用；在 Tauri 2 桌面端自动切换 `TauriPlatformAdapter` 启用全部 6 项系统原生能力。

---

## 3. 统一六大视觉训练模块库

以下六大训练模块严格封装为独立 React 组件（遵循统一 `ExerciseProps` 接口），在 Phase 1 Web 端与 Phase 2 桌面端 **100% 共享**。所有动画优先采用 `requestAnimationFrame` 实现 60+ FPS（每秒帧数，Frames Per Second）顺滑渲染，并在系统开启 `prefers-reduced-motion`（减少动态效果）时自动降低过渡幅度。

### 3.1 训练模块总览表

| 模块 ID | 中文名称 | 默认时长（可调范围） | 核心生理目标 | 交互形态与听觉依赖 | 特殊标注 |
| --- | --- | --- | --- | --- | --- |
| `blink` | **深度完整眨眼** | **40 s**（15–120 s） | 缓解干眼、促进睑板腺脂质分泌 | 10 s 柔和呼吸圆环（闭 3 s / 挤 2.5 s / 睁 4.5 s）+ 首轮完整/次轮极简柔声提示 | 全人群推荐，基础必选 |
| `pursuit` | **眼球平滑追视** | **60 s**（20–120 s） | 放松眼外肌僵硬、提升追随平滑度 | 60+ FPS 平滑光点沿 `∞` 字 / 柔和横椭圆 / 水平垂直轨迹移动（适配 2K/4K 大屏视野） | 支持轨迹切换 |
| `saccade` | **四向/对角快速扫视** | **40 s**（15–90 s） | 打破中心凝视僵滞、激活眼外肌敏捷度 | 柔和视觉锚点在屏幕四角与四边规律交替点亮（2.0 s/步）+ 轻切换音 | 头部固定，仅动眼球 |
| `dual-focus` | **工位双焦切换** | **60 s**（20–180 s） | 工位不离座实现睫状肌收缩—放松循环 | 屏幕中心近点 5 s ↔ 抬头远眺 10 s，依赖柔和音频口令 | 需听觉引导看远阶段 |
| `stereogram` | **裸眼 3D / 双点融合** | **60 s**（20–120 s） | 训练平行眼双眼融像与集合舒展 | 双点融合引导图（最高 480 px 宽间距且持久化记忆）+ 随机点立体图 | **进阶模块**：头晕/不适即停 |
| `closed-rest` | **闭眼暗休收尾** | **50 s**（15–180 s） | 阻断视觉光输入与调节反射、深度舒缓 | 影院渐暗至暖深灰 + 4-6 共振呼吸环与整秒锁相「吸/呼语音 + 渐升/渐降水滴拍」 | **全程闭眼**，免看屏 |

### 3.2 各模块设计要点

1. **深度完整眨眼（`blink`）**
   - **10 s 舒缓三拍周期与解剖学眼睑运动**：单轮 `10.0 s`（轻闭 `3.0 s` → 轻挤 `2.5 s` → 缓睁放松 `4.5 s`，与 `40 s = 4 轮` 整除对齐），模拟真实人眼上睑主导闭合（约 85% 上睑下移 + 15% 下睑微抬），眼睑闭合/睁开曲线与 0 ms 延迟柔声语音严密对齐；第 1 轮轻声播报「轻闭双眼 / 轻轻挤眼 / 缓缓睁眼」，第 2 轮起自动简化为轻柔短词「闭眼 / 挤眼 / 睁眼」，告别密集催促感。
   - **统一色板零闪烁与「点→圆→睁眼」有机变形**：全周期保持统一鼠尾草/深森绿低眩光配色，彻底杜绝变色硬切闪烁；`intro` 阶段由 `(50vw, 50vh)` 标准 `24px` 中心圆点先舒展膨大为呼吸大圆，待闭合眼缝浮现后再由 `openness: 0 → 1` 缓缓睁开并显露瞳孔；`outro` 阶段先将眼睑自然轻闭隐去，再由大圆平滑向心收回 `24px` 标准中心圆点。
2. **眼球平滑追视（`pursuit`）**
   - **GPU 合成零掉帧 + 零运动模糊架构**：将静态虚线导轨与中心十字分离至独立静态 SVG（可缩放矢量图形）层（仅在尺寸变化或切轨时更新，**彻底消除 2K/4K 屏每帧重绘全屏 Canvas 导致的掉帧卡顿**）；运动光球由 GPU 合成 DOM 元素（`will-change: transform; transform: translate3d(...)`）在 rAF 内直接驱动，移除会引发液晶 Sample-and-Hold（保持型显示）残影模糊的半透明拖尾彗尾，仅保留锐利高可读的眼科追视圆点（`24px` 核心 + `6px` 微点）。
   - **大屏黄金视野扩展 + 带鱼屏护栏 + 角速度补偿**：取消像素硬封顶，改为视口比例 `82%` 宽 × `74%` 高并设带鱼屏横纵比上限（`rx ≤ ry × 2.15`），让 27 寸 2K/4K 宽屏落入眼科黄金水平转角（`±15°–±25°`）且防超宽屏扭头；内置「横向 ∞ 字（周期 `13.6 s`，240 采样累计弧长等速巡航）」「柔和圆周（宽屏自适应横椭圆，周期 `11.8 s`）」「横纵往返（周期 `14.2 s`，余弦缓入缓出并在中心零速度停顿切轴）」三种路径，保证舒适角速度（`10°–20°/s`）。
   - **双向绘轨启停与切线减速归心**：`intro` 阶段自中心圆点向左右两翼对称绘出 `∞` 轨迹，随后圆点沿轨道切线 C1 连续平滑加速进入巡航；`outro` 阶段依据当前瞬时速度构造二次贝塞尔减速弧线柔和弯回中心圆点并同步收隐导轨。
3. **四向/对角快速扫视（`saccade`）**
   - **静态导轨分离 + 常驻无闪烁锚点**：将 1 px 虚线参考导轨分离至静态 SVG 层（零逐帧重绘）；8 个柔和圆环按视口比例 `82%` 宽 × `74%` 高（横纵比上限 `2.1`）常驻挂载于屏幕四角与四边，通过 `300 ms cubic-bezier(0.4, 0, 0.2, 1)` 平滑缩放/透明度过渡消除瞬闪硬跳。
   - **放射布阵与无缝靶心接力**：每 `2.0 s` 按非相邻对角/正交顺序切换并触发 `tick` 提示音，伴随 `320 ms` 轻量 GPU 引导光点牵引视线；`intro` 阶段由中心圆点向外放射延展导引线与 8 锚点，随后中心圆点直接滑向首靶并无缝接管为高亮靶心；`outro` 阶段当前激活靶心直接脱离归航中心，其余锚点与导引线向心收隐。
4. **工位双焦切换（`dual-focus`）**
   - **核心价值与精确中心光学图形**：单轮 `15 s`，近焦盯屏 `5 s`（精确 1:1 瑞士光学十字准星，锚定 `(50vw, 50vh)`）↔ 远焦望远 `10 s`（中心扩散同心远景环 + 1:1 柔光圆 + 羽化渐隐地平光束，无扁平椭圆或裁切边角），靠音高可区分的 `far` / `near` 提示音与首轮完整/次轮简语（「看近 / 看远」）实现看远阶段全程免看屏。
   - **镜头合焦分层变形与双态兼容退场**：阶段切换采用 `850 ms cubic-bezier(0.4, 0, 0.2, 1)` 光学拉焦交叉过渡（`scale` + `filter: blur` + `opacity`）；`intro` 阶段圆点先凝焦为精密小靶心，再由内而外逐层荡开三层光学环并滑入四向刻度；`outro` 阶段按结束时所处近焦或远焦态分别由外向内逐层向心收束回 `24px` 中心圆点。
5. **裸眼 3D / 双点融合（`stereogram`）**
   - **高分宽屏适配与永久记忆校准**：移除外框遮罩，背景无缝融入全屏画布；「双点融合（平行眼）」采用精确 1:1 精密光学同心校准环，水平间距动态适配高分大屏（`100 px` 至 `min(480 px, 36vw)`，覆盖 2K/4K 屏真实成人瞳距物理宽度），并自动将用户校准好的间距、子模式与图案偏好持久化保存至 `localStorage`（一次调好永久生效）；支持无重置切换至低眩光鼠尾草青绿随机点立体图（SIRDS，单图随机点立体画，顶置周期对齐融合导点）；`intro` 阶段中心圆点先干净一分为二水平滑开、待分离后再各自绽放精密校准环；`outro` 阶段在双点态逆向收环合二为一，在 SIRDS 态原地柔淡画布并由上方两枚导点弧线汇聚归心。
   - **强制安全边界**：模块卡片与训练舞台内均展示清晰温和的安全提示「若感头晕或眼胀请立即停止」。
6. **闭眼暗休收尾（`closed-rest`）**
   - **4-6 共振呼吸音画整秒锁相**：组件自身保持 `background: transparent`，无缝透出底层 `#161816` 影院渐暗幕布；锚定 `(50vw, 50vh)` 的三层错相（`0 / 340 / 680 ms`）极低亮度苔绿光环（`#4E665C`）按 **`4.0 s` 吸气 + `6.0 s` 呼气 = `10.0 s`/轮** 整秒节奏平滑起伏，屏幕倒计时数字、呼吸环相位与音频节拍共用单一单调墙钟整秒拍号（`Math.floor(elapsedMs / 1000)`），即使中途睁眼查看亦 0 ms 错拍。
   - **闭眼专属听觉节奏引导**：入场转场期间先柔声预告「接下来是，闭眼暗休，请轻闭双眼」；进入后吸气第 1 拍柔声「吸气」（柔音模式播温和上行音）+ 第 2–4 拍极轻渐升水滴拍（`284 / 302 / 320 Hz`），呼气第 1 拍柔声「呼气」（柔音模式播温和下行音）+ 第 2–6 拍极轻渐降水滴拍（`308 → 258 Hz`），移除打扰静修的「已过半程」播报；结束时播放温暖大三和弦琶音与柔声「请缓缓睁眼」。

---

## 4. 桌面优先壳层、多方案编排与真全屏训练交互

### 4.1 桌面原生优先应用壳层（Desktop-First App Shell）

为确保 Phase 1 Web 验证期与 Phase 2 Tauri 2 桌面端（目标窗口 `1280×800` / `1080×720`）呈现一致的原生桌面客户端体验，界面摒弃传统网页式纵向长页堆叠，采用**固定 `100vh`（视口高度）双栏单焦点布局**，视图切换统一使用 `240 ms ease-in-out`（`vh-view-in`）柔和渐入：

- **左侧固定边栏（`220px`）**：
  - 顶部精简品牌标识（眼形图标 + `舒目`）；
  - 三项核心主导航（单屏切换，在 `1280×800` 下零外层纵向滚动）：
    1. **`护眼计时`**（默认视图）：顶部方案快捷切换条、居中平滑倒计时环、启用方案步骤预览及一键「立即开始方案 / 开始计时 / 重置 / 试看提醒」；
    2. **`训练方案`**（双栏方案编排器 `PlanStudio`）：左栏「我的方案」列表（新建、选择与「恢复默认预设」），右栏自由编排每套方案的提醒间隔、有序步骤（支持跨端指针拖拽排序/重复添加模块/单步调时）及底部 6 模块单练体验；
    3. **`效果统计`**：今日/累计指标卡片、分模块有效率降序排行与底部折叠式「眼科医学边界说明」。
  - 切离计时页且计时运行/暂停时，边栏分割线上方显示**实时迷你倒计时胶囊**（点击直达 `护眼计时`）及**系统通知状态指示条**；
  - 底部分割线下方工具区集中承载纯交互控件：音频三档（`柔音 / 语音 / 静音`）、日间/夜间主题切换及**「偏好设置」弹窗入口**（开启手动勿扰或命中自动勿扰延后时展示柔和琥珀色「勿扰」徽标，保证 `1280×800` 及 `960×640` 最小窗口下侧栏零溢出）。
- **偏好设置弹窗（`DesktopSettingsModal`）**：
  - **场景切换过渡（全端通用）**：支持配置过渡时长（`transitionDurationSec`，默认 `5 秒`，预设胶囊 `2 秒 / 3 秒 / 5 秒（推荐）/ 8 秒` + `1–10 秒` 精细滑杆），控制模块衔接柔和缓冲；
  - **桌面与勿扰偏好**：集中管理**开机自启**、**关闭时最小化到托盘**（默认开启）、**悬浮提醒卡**（默认开启；关闭后仅以系统通知与托盘提示提醒）、**离席自动重置**与判定阈值（`3 / 5 / 10 / 15` 分钟，默认 `5` 分钟）、**全屏 / 演示自动勿扰**（默认开启）、**手动勿扰**（Web 与桌面端均可用），并在底部以面向用户的自然产品名称（如 `VisionHealth for Windows`）展示版本号与状态。
- **窄屏降级**：视口宽度 `< 840px` 时，左侧边栏平滑折叠为紧凑顶部导航条，保持单焦点浏览。

### 4.2 多方案编排模型（Multi-Plan Orchestration）

系统将「提醒间隔」与「训练组合」统一封装为 **`VisionPlan`（护眼方案）**，由 `AppSettings.activePlanId` 指定当前**唯一启用方案**作为主倒计时的单一事实源（切换启用方案或调整其间隔时，倒计时即时同步）：

- **三套内置科学默认方案（`DEFAULT_PLANS`）**：

| 方案 ID | 默认方案名称 | 提醒间隔 | 默认编排步骤（有序 `PlanStep[]`，全对齐动作周期整数倍） | 预计总时长 | 适用场景 |
| --- | --- | --- | --- | --- | --- |
| `plan-micro` | **日常高频微休**（默认启用） | `20 分钟` | `深度完整眨眼 40s（4 轮）→ 工位双焦切换 45s（3 轮，远眺 30s）` | `85 s` | 贴合 20-20-20 生理阈值，重建泪膜并释放近焦调节紧张 |
| `plan-office` | **深度办公放松** | `45 分钟` | `深度完整眨眼 40s → 眼球平滑追视 60s → 工位双焦切换 60s → 闭眼暗休收尾 50s` | `210 s` | 常规专注段后的全链路舒缓（泪膜 → 眼外肌 → 睫状肌 → 暗休） |
| `plan-full` | **全套眼肌舒展** | `60 分钟` | `深度完整眨眼 40s → 眼球平滑追视 60s → 四向/对角快速扫视 40s → 工位双焦切换 60s → 裸眼 3D 60s → 闭眼暗休收尾 60s` | `320 s` | 重度用眼后的全六模块深度恢复与暗休闭环 |

- **方案编排器能力（`PlanStudio`）**：
  - **独立间隔配置**：每套方案独立支持 `20 / 45 / 60 分钟` 快捷预设或任意自定义 `1–480 分钟`（整数）与 `0.5–8 小时`（保留 `0.5` 小时步进，如 `1.5 小时`）。
  - **自由步骤编排**：每一步携带唯一 `step.id`，**支持同一训练模块在同一方案中重复出现**；采用跨端 Pointer Events 指针拖拽排序（兼容 Windows WebView2 与 Web，支持键盘方向键无障碍微调）、单步 `±5 s` 时长调节与单步删除。
  - **方案管理与单练直达**：支持新建、改名、复制、删除（至少保留 1 套方案）、设为启用、直接启动及一键「恢复默认预设」；底部 6 模块底座同时提供 `+` 追加至方案与 `▶` 随时单练体验入口。

### 4.3 方案驱动的温和缓冲提醒（Gentle-Buffer）

定时到期时执行非侵入式缓冲流程，告别繁琐的临时勾选墙：

1. **三通道温和触达（含勿扰拦截与独立悬浮窗）**：
   - **到点勿扰前置判定**：倒计时归零前检查 `manualDnd` 或（桌面端 `dndAutoDeferEnabled` 且 `get_dnd_status().isBusy`）；命中勿扰时**不弹窗、不播音、不唤起窗口**，静默延后 5 分钟并在主界面与系统托盘展示「勿扰延后中（原因）」（手动点击「试看提醒」不受勿扰阻断）；
   - **Phase 2 Tauri 2 独立无边框透明悬浮提醒窗（`label: "reminder"`）**：桌面端开启「悬浮提醒卡」时，通过异步 `show_standalone_reminder` 展示预建的独立小型浮窗（`628×494` 外框含充足透明阴影安全留白，卡片实体约 `564×426`、`decorations: false`、`transparent: true`、`shadow: false`、`always_on_top: true`、`skip_taskbar: true`，加载 `index.html?window=reminder`，标题栏全区域可拖拽）。**后台到点时仅弹出这枚紧凑悬浮卡片，绝不唤醒或显示隐藏/最小化在托盘中的 `1280×800` 主窗口**；卡片展示当前启用方案的步骤流与总时长，并支持 1 键切换其他预编排方案；
   - **Phase 1 Web 优雅降级**：Web 浏览器中 `supportsStandaloneReminder === false`，自动回退至页内轻量 `ReminderModal` + 浏览器通知 + 低频温和提示音 + 标签页标题闪烁。
2. **三选一即时操作与跨窗联动**：
   - **开始**：桌面端经 `emit_reminder_action({ type: 'start', planId, launchOrigin })` 换算显示器逻辑坐标后，主窗**先挂载 100% 不透明全屏护眼底幕并隐藏底层计时主界面（物理杜绝倒计时圆环透底）**再唤起全屏接管，执行三拍丝滑启动编排：① `opening` 共享元素变形（默认 `5 s` 转场下约 `925 ms`，范围 `720–1080 ms`：提醒卡片于纯净不透明画布上平滑扩张铺满全屏、深森绿「开始」按钮沿微弧滑向屏幕正中心收敛为标准 `24px` 中心圆点）；② **`focusing` 中心圆点定焦蓄势阶段**（默认约 `1650 ms`，范围 `1150–1900 ms`：向心合焦细环收拢 + 外散柔和呼吸涟漪 + 中心圆点单次深呼吸 + 外圈准备进度弧 + 「请注视中心圆点 / 即将开始 · 模块名」低噪引导语）；③ 无缝接力首个训练模块既有 `intro` 动画；
   - **推迟 5 分钟**：隐藏独立浮窗（主窗口保持静默在托盘），计时器进入 5 分钟短缓冲倒计时；
   - **跳过本次 / 关闭（`X` / `ESC` / 遮罩）**：真实到期时统一隐藏提醒并开启下一完整间隔周期；手动「试看提醒」预览时仅关闭弹窗，绝不改动当前计时。
3. **全局键鼠离席空闲重置（桌面端）**：
   - 计时运行且开启 `idleResetEnabled` 时，每 `5 s` 轮询 Rust `get_system_idle_seconds()`；空闲时长达到阈值（默认 `5` 分钟）后进入「离席暂挂」态并停止消耗剩余时间；检测到用户回到工位恢复键鼠操作（空闲 `< 3 s`）时，自动重置为完整启用方案周期并弹出 `3.5 s` 渐隐非阻塞轻提示（Toast）。
4. **零劫持红线**：严禁强制全屏锁定、严禁调用 `alert()` 阻塞主线程、严禁弹出整个主应用窗口遮挡用户当前桌面工作区。

### 4.4 真全屏沉浸式训练舞台与统一中心视觉圆点生命周期

点击任意方案或单练进入训练时，`ExercisePlayer` 提供零干扰的全视口视觉环境与连续顺滑的场景衔接：

- **跨端原生全屏联动**：启动、HUD 切换与退出训练时统一调用 `platformAdapter.setFullscreen(true/false)`——桌面端经 Tauri `set_window_fullscreen` 进入原生无边框真全屏，Web 端调用浏览器 Fullscreen API（支持受限环境优雅降级）；训练完成、按 `ESC` 提前退出或组件卸载时自动归还窗口态。
- **统一中心视觉圆点生命周期（`Opening Morph → Focusing Ritual → [Intro → Active → Outro → Bridge Dot]* → Closing Dot`）**：
  - 全 6 大训练模块与场景过渡桥严格共享位于精确 `(50vw, 50vh)` 的标准中心视觉圆点（`24px × 24px` 主色圆核 + `6px × 6px` 中心微点 + `44px × 44px` 柔光晕），所有模块均通过 `useLayoutEffect` 在首帧严格锁死标准圆点，确保任意自定义方案编排（含重复模块或任意位置插入 `closed-rest`）均可无缝循环衔接；
  - 每次模块切换的总过渡时长由用户配置 `transitionDurationSec`（默认 `5 s`，范围 `1–10 s`，预设 `2 / 3 / 5 / 8 s`）动态拆分为三段无缝编排（以默认 `5000 ms` 为例；手动点击「跳过」自动压缩至 `≤ 2400 ms` 保持灵动响应）：
    1. **`outro`（34%，`1700 ms`）**：向当前模块传入 `stageMode="outro"` + `morphDurationMs`，冻结倒计时并抑制音效，由当前几何图形有机收拢/减速归航至 `(50vw, 50vh)` 标准中心圆点；
    2. **`bridging`（24%，`1200 ms`）**：卸载旧模块，在同一坐标由 rAF 驱动单次完整柔和呼吸圆点、外围进度弧与轻文案 `下一项 · {模块名}`（前 24% 柔入、后 24% 柔出，交接首尾帧只剩纯净圆点；明暗模块间自动平滑交叠过渡圆点色温）；
    3. **`intro`（42%，`2100 ms`）**：挂载新模块（按 `step.id` 键隔离重复模块）并传入 `stageMode="intro"` + `morphDurationMs`，从同一颗中心圆点分层有机舒展为新图形后进入 `stageMode="active"`；
  - 首步启动严格遵循「`opening`（共享元素飞入默认 `925 ms` / 无源圆点定神 `450 ms`，全程 100% 不透明底幕零透底）→ `focusing`（中心圆点向心合焦环 + 外散涟漪 + 准备进度弧 + 轻提示默认 `1650 ms`）→ 首模块 `intro`」三拍节奏；末步结束执行 `finishing` 完整归点后再以 `closing`（`~375 ms`）轻柔收息淡出进入反馈页。
- **影院级平滑渐暗幕布（`.player-dim-veil`）**：常驻于全屏画布底层，过渡时长动态锚定 `max(900 ms, outroMs + bridgeMs)`。当下一项为 `closed-rest` 时自 `outro` 起始同步拉起渐暗幕布至 `#161816`（并在 `bridging` 内同步柔化圆点色温与 HUD 配色），彻底消除明暗骤变引起的瞳孔刺痛；离开 `closed-rest` 或退出训练时平滑回亮。
- **自动隐匿轻悬浮 HUD（Head-Up Display，悬浮状态条）**：顶部仅保留左右两组半透明轻量胶囊（左侧「模块名 + 步数」，右侧「音频 / 暂停 / 跳过 / 全屏 / 退出」）；鼠标静止 **`2.5 s`** 后平滑淡出至 `opacity: 0.14`（`300 ms ease-in-out`），鼠标移动、悬停、聚焦或暂停时即时恢复清晰可见；底部保留 `2px` 极细全宽进度线。

---

## 5. 眼科人因视觉与音频系统设计

### 5.1 眼科人因色彩规范

为同时规避 **纯白高眩光** 与 **纯黑高对比光晕（Astigmatism Halation，散光患者在纯黑底看纯白字时出现的边缘散射重影）**，系统定义三套严格约束的 CSS 变量主题：

| 语义 Token | 日间低眩光暖色（`day`，默认） | 夜间低照度暖炭灰（`night`） | 闭眼暗休极低亮态（`.exercise-stage-dimmed`） | 设计意图 |
| --- | --- | --- | --- | --- |
| 页面主背景 | `#F4F2EB`（暖象牙） | `#242725`（暖炭灰） | `#161816`（极暗暖灰） | 柔化屏幕发射亮度，绝不用 `#FFFFFF` 或 `#000000` |
| 次级表面 | `#E9EFE6`（浅鼠尾草） | `#2E322F`（抬升暖灰） | `#161816` | 营造自然护眼绿意层次 |
| 卡片容器 | `#FAF9F4`（暖米白） | `#333834`（暖炭卡面） | 透明 / 融入暗场 | 轻微对比区分层级，杜绝刺眼色块 |
| 分割边框 | `#D5DDD2`（柔和灰绿） | `#444B46`（低对比灰绿） | `#26312C` | 弱化锐利线条刺激 |
| 主文字 | `#1F2E28`（深林墨绿） | `#D6DDD5`（柔鼠尾草白） | `#4E665C`（微弱苔绿） | 保证清晰可读同时把对比度控制在防光晕舒适区 |
| 次级文字 | `#4E6159`（沉静苔灰） | `#9BA79E`（柔灰绿） | `#3D5149` | 辅助文案退居视觉二线 |
| 主强调/靶点 | `#1F5C4E` / `#2E7D6B`（深森绿/沉静青绿） | `#6BA895`（柔青绿） | `#4E665C` | 追视、扫视、呼吸环视觉焦点，温和不刺眼 |
| 柔和提示色 | `#A66E2E`（温和琥珀） | `#C99A5B`（柔暖琥珀） | — | 温和提醒与安全注意标识，避免刺眼纯红报警感 |

### 5.2 纯合成音频与语音引导系统

由 `src/audio/soundEngine.ts` 独立封装，零外部音频文件下载依赖，支持 `chime`（温和提示音，默认）、`voice`（叠加中文语音口令）、`mute`（完全静音）三档随时切换：

- **纯 Web Audio API 和声合成**：采用正弦波（`sine`）与三角波（`triangle`）叠加，基频严格限定在 **260–520 Hz（赫兹）** 温暖中低频段，配合指数平滑起音/衰减包络（起音 20–40 ms（毫秒）、衰减 180–450 ms），彻底杜绝尖锐方波蜂鸣。
- **语义化提示音映射（`AudioCueType`）**：
  - `close` / `squeeze` / `open`：低沉下行→微凝→轻盈上扬三态音，匹配眨眼呼吸节奏；
  - `far` / `near`：舒展双音五度上行（提示看远）与温和回落音（提示回看屏幕中心）；
  - `move` / `tick`：极轻柔和木鱼/风铃质感短音，用于扫视锚点切换与闭眼节拍提示；
  - `complete`：温暖大三和弦琶音，标志训练完成、提示睁眼。
- **可选中文语音（Web Speech API `zh-CN`）**：当 `audioMode === 'voice'` 时，通过 `window.speechSynthesis` 以舒缓放松语速（`rate = 0.86`、`pitch = 0.96`、`volume = 0.82`）零延迟直接播报（去除机械前导滴声），实现全程入场/转场柔和预告（「接下来是，{模块名}」）、眨眼与双焦「首轮完整引导 + 次轮极简轻语」、以及闭眼暗休 4-6 整秒锁相呼吸语音与温润水滴节拍；若环境不支持 Speech API 自动优雅降级为 `chime`。
- **自动播放策略兼容**：在用户点击按钮等显式交互（User Gesture）时自动 `resume()` 挂起的 `AudioContext`（音频上下文），确保定时触发与训练过程中音频稳定发声。

### 5.3 统一柔和动效与自然视觉物理规范

为杜绝生硬弹跳、频繁闪烁或帧率抖动造成二次视疲劳，全站遵循统一动效体系（`src/styles/theme.css`）：

- **全局缓动 Token**：`--ease-calm: cubic-bezier(0.4, 0, 0.2, 1)`（标准自然缓入缓出）、`--ease-gentle: cubic-bezier(0.45, 0, 0.15, 1)`，配套 `--transition-fast (180ms)` / `--transition-base (280ms)` / `--transition-slow (520ms)`。
- **眼科友好减动效策略**：弹窗遮罩（`vh-backdrop-in`）、对话框（`vh-dialog-in`）与视图切换（`vh-view-in`）在 `prefers-reduced-motion: reduce` 下收敛位移幅度，但**显式保留保护性影院渐暗幕布（`.player-dim-veil`）与柔和明暗过渡**，防止 Windows `MinAnimate: 0` 等系统设置导致闭眼暗休出现 1 帧明暗闪烁。
- **高刷屏 GPU 合成零抖动与零模糊原则**：`PursuitExercise` 与 `SaccadeExercise` 将静态导轨分离至静态 SVG 层，仅以 GPU 合成层 `translate3d` 驱动锐利清晰靶点，彻底避免 2K/4K 屏每帧重绘大尺寸 Canvas 造成的掉帧以及长尾拖影导致的 Sample-and-Hold 运动模糊；其余连续进度线与呼吸环通过 rAF 直接写 DOM Ref，React 状态仅在离散阶段或整秒变化时更新。

---

## 6. 效果验证闭环（纯本地统计分析）

为用客观数据验证「这套工位视觉训练到底对我有没有用」，系统构建零隐私外泄的 1 秒反馈与本地分析闭环：

1. **非强制 1 秒轻反馈**：每次串联或单模块训练结束后，展示简洁反馈卡片：「刚才的训练感觉如何？」
   - **缓解明显（`helpful`）**
   - **一般（`neutral`）**
   - **无感（`none`）**
   - 右上/底部提供「跳过」按钮，不评价也照常计入休息次数与时长，绝不制造打卡负担。
2. **本地聚合统计指标（`DailyStats`）**：
   - **今日护眼次数**（`todaySessions`）与 **今日累计休息时长**（`todayDurationSec`）；
   - **历史总护眼次数**（`totalSessions`）与近期训练流水（`recentSessions`）；
   - **分模块有效率排行**（`moduleStats: ModuleEffectiveness[]`）：统计每个模块的累计完成次数（`totalRuns`）、已评价次数（`ratedRuns`）、各档计数及「缓解明显」占比（`helpfulRate = helpfulCount / ratedRuns`），按有效率降序排列，帮助用户快速识别对自己缓解最明显的「黄金护眼模块」。
3. **隐私与数据自主权**：所有配置与记录 100% 存储在浏览器 `localStorage`，不产生任何网络上报；提供一键「清空本地统计记录」功能。

---

## 7. 系统架构与 `PlatformAdapter` 契约

### 7.1 项目目录结构

```text
VisionHealth/
├── README.md / README.en.md        # 中英双语项目说明
├── LICENSE                         # MIT 开源许可证
├── CHANGELOG.md                    # 版本变更记录
├── CONTRIBUTING.md / SECURITY.md   # 贡献指南与安全隐私说明
├── doc/
│   └── design.md                   # 本文档：产品与架构权威设计基线（Phase 1 & Phase 2）
├── .github/                        # CI 检查、Release 自动构建工作流及 Issue/PR 模板
├── index.html                      # 入口 HTML（lang="zh-CN"，标题：舒目 VisionHealth）
├── package.json                    # Vite 6 + React 19 + TypeScript 5 + lucide-react + @tauri-apps/*
├── vite.config.ts                  # clearScreen: false / strictPort: true 适配 Tauri dev
├── tsconfig.json / tsconfig.app.json / tsconfig.node.json
├── src/
│   ├── main.tsx                    # 应用挂载入口
│   ├── App.tsx                     # 顶层状态编排（计时器、空闲重置、DND 延后、托盘联动、训练队列、反馈统计）
│   ├── types/
│   │   └── vision.ts               # 全域共享 TypeScript 领域类型契约（含 DesktopSettings）
│   ├── styles/
│   │   └── theme.css               # 日间/夜间/闭眼暗休三态眼科人因 CSS 变量与基础样式
│   ├── platform/
│   │   ├── index.ts                # 运行时探测（__TAURI_INTERNALS__）并自动导出统一 platformAdapter
│   │   ├── adapter.ts              # PlatformAdapter 平台抽象契约（Web / Tauri 唯一边界）
│   │   ├── webAdapter.ts           # Phase 1 Web SPA 实现与桌面能力优雅降级
│   │   └── tauriAdapter.ts         # Phase 2 Tauri 2 Rust IPC / Plugin / Event 桥接实现
│   ├── audio/
│   │   └── soundEngine.ts          # 纯 Web Audio API 和声合成 + Web Speech zh-CN 引擎
│   ├── store/
│   │   └── storage.ts              # 六大模块目录、默认方案/桌面设置、localStorage 读写迁移与统计计算
│   ├── exercises/                  # 100% 跨端共享的六大视觉训练独立组件
│   │   ├── index.ts                # 导出全部 6 个训练组件与 EXERCISE_COMPONENTS 映射
│   │   ├── exerciseClock.ts        # 单调墙上时钟与后台兜底工具
│   │   ├── morphMath.ts            # 统一中心圆点与几何插值缓动函数库
│   │   ├── BlinkExercise.tsx
│   │   ├── PursuitExercise.tsx
│   │   ├── SaccadeExercise.tsx
│   │   ├── DualFocusExercise.tsx
│   │   ├── StereogramExercise.tsx
│   │   ├── ClosedEyeRest.tsx
│   │   ├── trainersA.css
│   │   └── trainersB.css
│   └── components/                 # 计时面板、多方案编排器、桌面设置、缓冲提醒、全屏舞台、反馈与统计
│       ├── TimerDashboard.tsx
│       ├── PlanStudio.tsx
│       ├── DesktopSettingsModal.tsx
│       ├── ReminderModal.tsx
│       ├── ExercisePlayer.tsx
│       ├── FeedbackModal.tsx
│       ├── StatsPanel.tsx
│       ├── MedicalNotice.tsx
│       └── components.css
└── src-tauri/                      # Phase 2 Tauri 2 Rust 后端与 Windows NSIS 打包工程
    ├── Cargo.toml / Cargo.lock     # Tauri 2 + notification/autostart/single-instance + windows-sys 0.59
    ├── build.rs                    # tauri_build::build()
    ├── tauri.conf.json             # 窗口规格（1280×800 / min 960×640）、品牌图标与 NSIS 中文安装包配置
    ├── capabilities/
    │   └── default.json            # 覆盖 main 与 reminder 双窗口权限白名单（含拖拽/隐藏/事件/通知/自启）
    ├── icons/                      # 舒目原创低眩光深森绿眼形品牌图标（SVG/PNG/多分辨率 ICO/ICNS/托盘图）
    └── src/
        ├── main.rs                 # Windows release 隐藏控制台入口（windows_subsystem = "windows"）
        ├── lib.rs                  # 插件初始化、关闭最小化到托盘、独立提醒浮窗管理、13 个 IPC commands 与单元测试
        ├── system_state.rs         # Win32 GetLastInputInfo（防 49.7 天溢出）与 SHQueryUserNotificationState
        └── tray.rs                 # 系统托盘构建、动态状态/暂停菜单、tray://action 事件发射
```

### 7.2 核心交互与状态流转

```mermaid
flowchart LR
    Studio["训练方案编排器（新建/排序/调间隔/设为启用）"] -->|同步启用方案| Idle["护眼计时运行中（按启用方案间隔倒计时）"]
    Idle -->|倒计时归零且未命中勿扰| Buffer["温和提醒（桌面独立透明浮窗 / Web 页内弹窗）"]
    Idle -->|随时点击立即开始方案 / 单练体验| Stage["真全屏训练舞台（中心圆点收放 + 影院渐暗）"]
    Buffer -->|推迟 5 分钟（主窗留驻托盘）| Snooze["5 分钟短缓冲倒计时"]
    Snooze -->|到期| Buffer
    Buffer -->|跳过本次（主窗留驻托盘）| Idle
    Buffer -->|开始所选方案（唤起主窗直入真全屏）| Stage
    Stage -->|全部步骤完成并退出全屏| Feedback["1 秒非强制轻反馈（缓解明显/一般/无感/跳过）"]
    Feedback -->|写入 localStorage 并更新统计| Idle
```

### 7.3 核心 TypeScript 数据契约（`src/types/vision.ts`）

业务层、多方案编排层、训练模块层与本地存储层通过以下强类型接口严格解耦（`loadSettings()` 自动将旧版配置平滑迁移至含 `plans`、`transitionDurationSec`、`desktop` 的新结构，历史训练记录无损保留）：

```ts
export type ExerciseId =
  | 'blink'
  | 'pursuit'
  | 'saccade'
  | 'dual-focus'
  | 'stereogram'
  | 'closed-rest';

export type ThemeMode = 'day' | 'night';
export type AudioMode = 'chime' | 'voice' | 'mute';
export type AudioCueType =
  | 'close' | 'squeeze' | 'open'
  | 'far' | 'near'
  | 'move' | 'tick' | 'complete';

export type FeedbackRating = 'helpful' | 'neutral' | 'none';
export type IntervalUnit = 'minutes' | 'hours';
export type ExerciseStageMode = 'intro' | 'active' | 'outro';

export interface ExerciseProps {
  durationSec: number;
  isPaused: boolean;
  theme: ThemeMode;
  onCue: (cue: AudioCueType, voiceText?: string) => void;
  onComplete: () => void;
  stageMode?: ExerciseStageMode;   // 统一中心视觉圆点生命周期（intro / active / outro）
  morphDurationMs?: number;        // 过渡收放时长（毫秒）
}

export interface PlanStep {
  id: string;                 // 唯一步骤标识，支持同一方案内重复添加相同模块
  exerciseId: ExerciseId;
  durationSec: number;
}

export interface VisionPlan {
  id: string;
  name: string;
  intervalValue: number;
  intervalUnit: IntervalUnit;
  steps: PlanStep[];
  isPreset?: boolean;
}

export type IdleThresholdMinutes = 3 | 5 | 10 | 15;

export interface DesktopSettings {
  closeToTray: boolean;           // 关闭窗口时隐藏到系统托盘（默认 true）
  idleResetEnabled: boolean;      // 离席空闲自动重置计时（默认 true）
  idleThresholdMinutes: IdleThresholdMinutes; // 空闲判定阈值（默认 5）
  dndAutoDeferEnabled: boolean;   // 全屏/演示自动勿扰延后（默认 true）
  manualDnd: boolean;             // 手动一键勿扰（默认 false）
  gentlePopupOnReminder: boolean; // 到点弹出独立悬浮提醒窗（默认 true）
}

export interface ReminderWindowPayload {
  plans: VisionPlan[];
  activePlanId: string;
  theme: ThemeMode;
}

export type ReminderWindowAction =
  | { type: 'start'; planId: string }
  | { type: 'snooze' }
  | { type: 'skip' }
  | { type: 'dismiss' };

export interface AppSettings {
  activePlanId: string;       // 当前启用方案 ID（主倒计时唯一事实源）
  plans: VisionPlan[];
  theme: ThemeMode;
  audioMode: AudioMode;
  exerciseDurations: Record<ExerciseId, number>;
  transitionDurationSec: number; // 模块间中心圆点过渡总时长（默认 5，范围 1–10 秒）
  desktop: DesktopSettings;
}

export interface SessionRecord {
  id: string;
  timestamp: number;
  dateKey: string;            // YYYY-MM-DD 本地自然日键
  exerciseIds: ExerciseId[];
  totalDurationSec: number;
  rating: FeedbackRating | null;
  planId?: string;
  planName?: string;
}
```

### 7.4 `PlatformAdapter` 契约与 Phase 2 Tauri 2 Rust 桥接落地

前端业务代码严禁直接散落调用 `window.Notification` 或桌面原生 API，统一经由 `src/platform/index.ts` 自动按运行环境导出的 `platformAdapter` 实例交互：

```ts
export interface DndStatus {
  isBusy: boolean;
  state: string;
  reason: string;
}

export interface TrayStatePayload {
  statusText: string;
  tooltip: string;
  isPaused: boolean;
  isRunning: boolean;
}

export type TrayAction = 'start_now' | 'snooze' | 'toggle_pause' | 'show';

export interface PlatformInfo {
  os: string;
  appVersion: string;
  isTauri: boolean;
}

export interface PlatformAdapter {
  readonly kind: 'web' | 'tauri';
  readonly supportsAutoStart: boolean;
  readonly supportsIdleDetection: boolean;
  readonly supportsTray: boolean;
  readonly supportsDndDetection: boolean;
  readonly supportsStandaloneReminder: boolean;
  requestNotificationPermission(): Promise<NotificationPermissionState>;
  getNotificationPermission(): NotificationPermissionState;
  syncNotificationPermission(): Promise<NotificationPermissionState>;
  sendNotification(title: string, body: string, options?: PlatformNotificationOptions): Promise<boolean>;
  setWindowAttention(active: boolean, label?: string): void;
  getCapabilitiesNote(): string;
  getPlatformInfo(): Promise<PlatformInfo>;
  getAutoStart(): Promise<boolean>;
  setAutoStart(enabled: boolean): Promise<boolean>;
  getSystemIdleSeconds(): Promise<number>;
  getDndStatus(): Promise<DndStatus>;
  syncTrayState(payload: TrayStatePayload): Promise<void>;
  onTrayAction(handler: (action: TrayAction) => void): () => void;
  setCloseToTray(enabled: boolean): Promise<void>;
  presentReminderWindow(bringToFront?: boolean): Promise<void>;
  showStandaloneReminder(payload: ReminderWindowPayload): Promise<boolean>;
  hideStandaloneReminder(): Promise<void>;
  getPendingReminderPayload(): Promise<ReminderWindowPayload | null>;
  onReminderPayload(handler: (payload: ReminderWindowPayload) => void): () => void;
  emitReminderAction(action: ReminderWindowAction): Promise<void>;
  onReminderAction(handler: (action: ReminderWindowAction) => void): () => void;
  showMainForTraining(): Promise<void>;
  setFullscreen(fullscreen: boolean): Promise<boolean>;
}
```

#### Phase 2 七项桌面原生能力实现映射表

| 桌面能力 | Phase 1 Web 行为（`WebPlatformAdapter`） | Phase 2 Tauri 2 Rust 实际落地实现（`TauriPlatformAdapter` + `src-tauri/`） |
| --- | --- | --- |
| **1. 原生系统通知与单实例** | 浏览器 `Notification` API | `tauri-plugin-notification` 原生系统通知 + `tauri-plugin-single-instance`（二次启动自动显示并聚焦已有主窗口） |
| **2. 独立无边框透明悬浮提醒窗** | `supportsStandaloneReminder: false`（自动回退页内 `ReminderModal`） | 预建并保活 `label: "reminder"` 独立 WebView 窗口（外框 `628×494` 含透明阴影留白，卡片实体约 `564×426`、`decorations: false`、`transparent: true`、`shadow: false`、`always_on_top: true`、`skip_taskbar: true`、`index.html?window=reminder`）；通过 `pending_reminder_payload` + `reminder://payload` 同步状态，关闭请求拦截为 `hide()` 保持秒开；**后台到点与推迟/跳过全程不唤醒 `1280×800` 主窗口** |
| **3. 温和窗口提醒与原生真全屏** | `document.title` 闪烁 + 浏览器 Fullscreen API | `set_window_attention`（`UserAttentionType::Informational` + 标题前缀）、`show_main_for_training`（隐藏浮窗后直接唤起主窗口并进入无边框真全屏）、`set_window_fullscreen` |
| **4. 开机自动启动** | `supportsAutoStart: false`（设置项灰态提示） | `tauri-plugin-autostart`（Windows 注册表当前用户自启项 / macOS LaunchAgent） |
| **5. 系统托盘常驻与关闭拦截** | 依赖浏览器标签页开启 | `src-tauri/src/tray.rs`：`TrayIconBuilder`（ID `main-tray`），Windows 端使用品牌彩色图标（左键单击/双击唤起主窗口，右键弹菜单），macOS 端使用透明单色模板图标（`tray-icon-macos.png` + `icon_as_template(true)`）并支持左键单击弹菜单；`on_window_event` 拦截主窗关闭隐藏至托盘，macOS 监听 `RunEvent::Reopen` 支持点击 Dock 图标唤回主窗口 |
| **6. 全局键鼠离席空闲重置** | `supportsIdleDetection: false` | `src-tauri/src/system_state.rs`：Windows 使用 Win32 `GetLastInputInfo` + `GetTickCount`（`wrapping_sub` 防 49.7 天 `u32` 溢出），macOS 使用 CoreGraphics `CGEventSourceSecondsSinceLastEventType`（免额外隐私权限）；前端每 5 s 轮询 `get_system_idle_seconds`，离席达阈值暂挂、回座（`< 3 s`）自动重置并轻提示 |
| **7. 全屏/会议/演示智能勿扰** | 仅支持手动一键勿扰 | `src-tauri/src/system_state.rs`：Windows 使用 Win32 `SHQueryUserNotificationState`；macOS 使用 CoreGraphics `CGSessionCopyCurrentDictionary`（锁屏态）+ `CGDisplayIsCaptured`（独占全屏）+ `CGWindowListCopyWindowInfo`（免屏幕录制权限识别覆盖整屏的全屏/演示窗口）；前端到点调用 `get_dnd_status` 命中即静音延后 5 分钟 |

#### Tauri 2 IPC（进程间通信，Inter-Process Communication）契约与权限清单

- **13 个导出 Commands**（所有结构体统一 `#[serde(rename_all = "camelCase")]`）：
  - 原生状态与托盘（8 个）：`get_system_idle_seconds`、`get_dnd_status`、`update_tray_state`、`set_close_to_tray`、`set_window_attention`、`show_gentle_reminder_window`、`set_window_fullscreen`、`get_platform_info`；
  - 独立悬浮提醒窗（5 个）：`show_standalone_reminder`、`hide_standalone_reminder`、`get_pending_reminder_payload`、`emit_reminder_action`、`show_main_for_training`。
- **3 个跨端/跨窗事件**：
  - `tray://action`（Rust → `main`）：`{ action: "start_now" | "snooze" | "toggle_pause" | "show" }`；
  - `reminder://payload`（Rust → `reminder`）：下发 `ReminderWindowPayload`（方案列表、启用方案 ID 与日夜间主题）；
  - `reminder://action`（Rust → `main`）：回传 `ReminderWindowAction`（`start` / `snooze` / `skip` / `dismiss`）。
- **能力权限白名单**（`src-tauri/capabilities/default.json`）：覆盖 `main` 与 `reminder` 双窗口，按最小权限授予 `core:default`、`core:event:default`、`core:window:allow-start-dragging`、`core:window:allow-hide`、`core:window:allow-set-focus`、`notification:default`、`autostart:default`。

### 7.5 本地开发、测试与双平台（Windows / macOS）安装包构建指南

前置要求：Node.js `>= 20.0.0`、`pnpm >= 9.0.0`、Rust Stable 工具链（Windows 桌面端打包另需 Edge WebView2 Runtime 与 Visual Studio C++ Build Tools；macOS 打包需 Xcode Command Line Tools 或通过 GitHub Actions `macos-latest` 自动构建）。

**应用名称多语言本地化策略**：
- **macOS**：通过 `src-tauri/macos/Info.plist`（`LSHasLocalizedDisplayName = true`）与 `Resources/{zh-Hans,zh-Hant,en}.lproj/InfoPlist.strings`，简体/繁体中文系统下访达、启动台、程序坞与菜单栏自动显示「**舒目**」，其他语言显示「**VisionHealth**」。
- **Windows**：通过 NSIS 钩子 `src-tauri/windows/hooks.nsh`，简体/繁体中文系统安装后开始菜单快捷方式、桌面快捷方式及「已安装的应用」显示名自动本地化为「**舒目**」（卸载时同步清理），其他语言保持「**VisionHealth**」。

| 场景 | 执行命令 | 说明与产物 |
| --- | --- | --- |
| **前端类型检查与构建** | `pnpm run typecheck` / `pnpm run build` | 验证 TypeScript 零错误并输出 `dist/` |
| **Rust 格式 / Clippy / 单测** | `pnpm run rust:fmt:check` / `pnpm run rust:clippy` / `pnpm run rust:test` | 覆盖 49.7 天溢出、QUNS 映射、macOS 全屏边界/空闲清理、原生实测、camelCase 序列化、独立浮窗关闭/载荷策略与托盘标签 |
| **一键全量质量检查** | `pnpm run check` | 串行执行前端类型检查与 Rust 格式/Clippy/单测 |
| **桌面端联调启动** | `pnpm run tauri:dev` | 自动拉起 Vite `5173` 并启动 Tauri 桌面窗口 |
| **构建 Windows NSIS 安装包** | `pnpm tauri build --bundles nsis` | 启用 Release LTO + `opt-level = "s"` + `strip`，生成当前用户安装包（免管理员权限） |
| **构建 macOS DMG 安装包** | `pnpm tauri build --target aarch64-apple-darwin --bundles dmg`（或 `x86_64-apple-darwin`） | 生成 Apple Silicon 或 Intel `.dmg` 安装包（亦由 `.github/workflows/release.yml` 自动产出） |

**默认发布产物（v0.2.0）**：
- **Windows x64 NSIS 安装包**：`VisionHealth_0.2.0_x64-setup.exe`
- **macOS Apple Silicon DMG 安装包**：`VisionHealth_0.2.0_aarch64.dmg`
- **macOS Intel x64 DMG 安装包**：`VisionHealth_0.2.0_x64.dmg`

---

## 8. 质量与人因验收基线

| 验收层级 | 验收项 | 合格标准 |
| --- | --- | --- |
| **阻塞级** | 前后端类型检查、构建与 Rust 单测 | `pnpm run typecheck`、`pnpm run build` 与 `cargo test --manifest-path src-tauri/Cargo.toml` 零报错零警告通过 |
| **阻塞级** | IPC 契约与双窗口权限一致性 | 13 个 Tauri IPC commands（camelCase 参数与返回值）、3 个事件（`tray://action` / `reminder://payload` / `reminder://action`）与 `capabilities/default.json`（`main` + `reminder`）100% 匹配，Web SPA 优雅降级无报错 |
| **阻塞级** | 独立无边框悬浮提醒窗行为 | 桌面端隐藏至托盘时到点仅弹出轻量透明无边框置顶浮窗（`628×494` 含阴影留白），**绝不唤醒 `1280×800` 主窗口**；推迟/跳过仅隐藏浮窗，点击开始后隐藏浮窗并直入原生真全屏训练 |
| **阻塞级** | Windows NSIS 安装包构建与冒烟启动 | `pnpm tauri build --bundles nsis` 生成可分发 `.exe` 安装包；主程序嵌入专属品牌图标、启动稳定存活且单实例保护生效 |
| **阻塞级** | 多方案编排与核心主链路 | 3 套默认方案与自定义新建/排序/重复模块/改间隔、`transitionDurationSec` 及 `DesktopSettings` 均可持久化与旧版无损迁移；启用方案驱动倒计时、弹窗与全屏串联训练并正确记录反馈统计 |
| **严重级** | 眼科人因色彩与影院渐暗防眩光 | 日间暖色（`#F4F2EB`）、夜间暖炭灰（`#242725`），全站严禁硬编码 `#FFFFFF` / `#000000`；进入 `closed-rest` 时 `.player-dim-veil` 平滑渐暗无 1 帧闪烁（含 Windows `MinAnimate: 0` 场景） |
| **严重级** | 音频与免看屏体验 | 无需外部音频资源即可播放 260–520 Hz 温和提示音；`dual-focus` 看远与 `closed-rest` 全程可闭眼/离屏仅凭声音完成 |
| **严重级** | 温和缓冲、勿扰与医学诚实性 | 倒计时归零绝不强制锁屏；命中手动/全屏/演示勿扰时静音延后 5 分钟；应用内清晰标注眼科医学边界与裸眼 3D 安全提示 |
| **轻微级** | 统一圆点过渡与 GPU 高刷流畅度 | 6 大训练模块与过渡桥精确锚定 `(50vw, 50vh)`；`transitionDurationSec`（`1–10 s`）控制 `outro/bridge/intro` 流畅收放；追视/扫视静态 SVG + GPU `translate3d` 在 2K/4K 屏无掉帧与拖影模糊；`1280×800` 视图零外层纵向滚动 |
