# 舒目 VisionHealth — 工位视觉缓解与护眼提醒工具产品与架构设计文档

> **文档状态**：权威生效版（Phase 1 Web 验证期 & Phase 2 桌面端演进架构基线）  
> **目标仓库**：`d:\AIProjects\VisionHealth`  
> **核心定位**：面向日均伏案 7–8 小时桌面办公人群的工位视觉缓解训练与温和定时护眼提醒工具

---

## 核心决策总览

| 维度 | 核心决策 | 关键约束与收益 |
| --- | --- | --- |
| **产品边界** | 聚焦「缓解视疲劳症状与养成用眼习惯」，严守眼科医学诚实边界 | 屏幕动画解决干眼与眼外肌僵硬；睫状肌放松靠工位看远与闭眼暗休；明确声明不可治愈结构性散光 |
| **演进路线** | **Phase 1 Web SPA**（单页应用，Single Page Application）验证 → **Phase 2 Tauri 2** 桌面端封装 | 零后端、零账号；Phase 2 100% 复用前端与六大训练模块，仅替换平台适配层 |
| **训练内容** | 统一六大视觉训练模块库（眨眼、追视、扫视、双焦、裸眼 3D、闭眼暗休） | 覆盖眼表泪膜、眼外肌、睫状肌调节、双眼融像与暗环境休息全链路 |
| **交互与壳层** | 桌面原生优先壳层（左侧 `220px` 边栏 + 三大单屏焦点视图）+ 真全屏沉浸式训练舞台 | 适配 Phase 2 桌面窗口（`1280×800` / `1080×720`）零纵向长页堆叠；训练启动自动全屏 + `2.5 s` 无操作自动隐匿 HUD（悬浮状态条） |
| **多方案与提醒** | **多方案编排（Multi-Plan）**驱动单一倒计时 + 温和缓冲（Gentle-Buffer）提醒 | 每套方案独立配置间隔与有序步骤（支持重复模块/拖拽排序）；到点直显启用方案并可一键切换，绝不强制锁屏 |
| **视觉与动效** | 日间低眩光暖色 + 夜间暖炭灰 + Web Audio API（网页音频接口）低频合成音 + 自然物理动效 | 严禁纯白高眩光与纯黑纯白高对比光晕；全站统一 `ease-in-out` 缓动与 rAF（动画帧）+ DOM Ref（文档对象模型引用）零抖动渲染 |
| **效果验证** | 1 秒非强制轻反馈 + 100% `localStorage`（浏览器本地持久化存储）统计 | 沉淀今日次数、累计时长与分模块有效率排行，用真实体感数据驱动 Phase 2 决策 |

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

| 维度 | Phase 1：Web SPA（单页应用，当前落地） | Phase 2：跨端桌面应用（Windows + macOS） |
| --- | --- | --- |
| **核心目标** | 零门槛开箱即用，通过保持浏览器标签页常驻，验证 6 大训练与温和提醒在真实工位中的缓解效果 | 实现后台无感常驻、系统级智能免打扰与自动唤醒，成为长期生产力护眼底座 |
| **技术栈** | Vite 6 + React 19 + TypeScript 5 + `lucide-react` + 原生 CSS（层叠样式表）变量 | **Tauri 2**（Rust 后端 + 系统原生 WebView，即系统内嵌网页渲染视图）直接打包 Phase 1 前端产物 |
| **前端代码复用率** | 100% 原始基线 | **100% 共享 UI（用户界面）、状态与 6 大训练模块**，仅注入 `TauriPlatformAdapter` |
| **数据存储** | 100% 浏览器 `localStorage`，零后端、零账号 | 沿用 `localStorage` 或通过适配器无缝升级至本地应用数据目录 JSON（轻量数据交换格式）文件 |
| **提醒送达方式** | Web Notification API（网页通知接口）+ Web Audio 提示音 + 标签页标题闪烁 + 页内缓冲弹窗 | 原生系统通知 + 系统托盘图标状态 + 柔和置顶非抢焦轻弹窗 |
| **专属进阶能力** | 无（受浏览器沙箱限制） | 开机自启、系统托盘常驻、**全局键鼠空闲自动重置计时（Idle Reset）**、**全屏/会议/演示勿扰（DND，Do Not Disturb）** |

### 2.2 阶段切换判定标准

Phase 1 持续真实工位运行 1–2 周后，依据本地统计看板中的「每日完成护眼次数」与「分模块缓解明显率」决定是否启动 Phase 2：若核心模块反馈正向且主要痛点集中在「容易忘记打开标签页 / 切屏看不到提醒 / 离席后计时未自动归零」，则直接启用 `TauriPlatformAdapter` 进入 Phase 2 封装，无需重写任何业务页面。

---

## 3. 统一六大视觉训练模块库

以下六大训练模块严格封装为独立 React 组件（遵循统一 `ExerciseProps` 接口），在 Phase 1 Web 端与 Phase 2 桌面端 **100% 共享**。所有动画优先采用 `requestAnimationFrame` 实现 60+ FPS（每秒帧数，Frames Per Second）顺滑渲染，并在系统开启 `prefers-reduced-motion`（减少动态效果）时自动降低过渡幅度。

### 3.1 训练模块总览表

| 模块 ID | 中文名称 | 默认时长（可调范围） | 核心生理目标 | 交互形态与听觉依赖 | 特殊标注 |
| --- | --- | --- | --- | --- | --- |
| `blink` | **深度完整眨眼** | **30 s**（15–120 s） | 缓解干眼、促进睑板腺脂质分泌 | 柔和呼吸圆环引导节律 + 低频闭/挤/睁提示音 | 全人群推荐，基础必选 |
| `pursuit` | **眼球平滑追视** | **40 s**（20–120 s） | 放松眼外肌僵硬、提升追随平滑度 | 60+ FPS 平滑光点沿 `∞` 字 / 圆形 / 水平垂直轨迹移动 | 支持轨迹切换 |
| `saccade` | **四向/对角快速扫视** | **30 s**（15–90 s） | 打破中心凝视僵滞、激活眼外肌敏捷度 | 柔和视觉锚点在屏幕四角与四边规律交替点亮 + 轻切换音 | 头部固定，仅动眼球 |
| `dual-focus` | **工位双焦切换** | **40 s**（20–180 s） | 工位不离座实现睫状肌收缩—放松循环 | 屏幕中心近点 ↔ 抬头越过屏幕看 3–6 m 远墙/窗外，依赖音频口令 | 需听觉引导看远阶段 |
| `stereogram` | **裸眼 3D / 双点融合** | **45 s**（20–120 s） | 训练平行眼双眼融像与集合舒展 | 双点融合引导图 + 简洁立体图案，含新手分步指南 | **进阶模块**：头晕/不适即停 |
| `closed-rest` | **闭眼暗休收尾** | **30 s**（15–180 s） | 阻断视觉光输入与调节反射、深度舒缓 | 舞台平滑渐暗至极低亮度暖深灰 + 纯音频倒计时与结束音 | **全程闭眼**，免看屏 |

### 3.2 各模块设计要点

1. **深度完整眨眼（`blink`）**
   - **三拍呼吸周期与解剖学眼睑运动**：单轮 `6 s`（缓慢闭眼 `2 s` → 轻柔挤眼 `1 s` → 自然睁开放松 `3 s`），模拟真实人眼上睑主导闭合（约 85% 上睑下移 + 15% 下睑微抬）且闭眼略快于缓睁，首尾帧无缝衔接（`openness = 1` 连续循环，零跳帧）。
   - **统一色板零闪烁**：全周期保持统一鼠尾草/深森绿低眩光配色，彻底杜绝变色硬切闪烁；通过柔和向心微缩波纹与平滑描边加粗表达「轻轻挤眼」，同步触发 `close` / `squeeze` / `open` 和声或语音。
2. **眼球平滑追视（`pursuit`）**
   - **等速弧长参数化与零速换向**：内置「横向 ∞ 字（默认）」「柔和圆周」「横纵往返」三种路径。其中横 8 字采用 240 采样累计弧长查表实现恒定线速度巡航（消除中心猛加速与拐角急刹）；横纵往返采用余弦缓入缓出并在中心速度归零后停顿 `0.25 s` 再切轴，彻底消除 `90°` 硬拐弯。
   - **全屏无边框连续彗尾**：高分屏 Canvas 铺满 `100vw × 100vh`（全视口宽高），轨迹覆盖约 `84%` 宽 × `72%` 高；采用二次贝塞尔连续渐变尾迹取代珠串圆点，切轨时以 `0.75 s` 立方缓入缓出融合过渡，不重置剩余时间。
3. **四向/对角快速扫视（`saccade`）**
   - **常驻无闪烁全屏锚点**：8 个柔和圆环常驻挂载于真实屏幕四角与四边（距边缘保留约 `72–78 px` 安全内距），通过 `320 ms cubic-bezier(0.4, 0, 0.2, 1)` 平滑缩放/透明度过渡消除 DOM 卸载导致的瞬闪硬跳。
   - **柔和引导光弧**：每 `1.8 s` 按非相邻对角/正交顺序切换并触发 `tick` 提示音，同时发射一道 `280 ms` 极柔半透明引导光流从旧锚点滑向新锚点，让视线自然过渡而非被突兀闪烁惊扰。
4. **工位双焦切换（`dual-focus`）**
   - **核心价值与节律**：单轮 `12 s`，近焦盯屏 `5 s`（屏幕中心微点靶标）↔ 远焦望远 `7 s`（越过显示器注视 3–6 m 外远墙/窗外），靠音高可区分的 `far` / `near` 提示音实现看远阶段全程免看屏。
   - **真实景深拉焦与零重渲染抖动**：阶段切换采用 `850 ms cubic-bezier(0.4, 0, 0.2, 1)` 光学拉焦交叉过渡（`scale` + `filter: blur` + `opacity` 模拟焦平面前后移动），进度条与微呼吸动画直接通过 DOM Ref 在 rAF 内驱动，消除 60 Hz React 重渲染抖动。
5. **裸眼 3D / 双点融合（`stereogram`）**
   - **双视图平滑切换**：支持「双点融合（平行眼，80–160 px 间距滑杆，GPU `280 ms` 平滑位移动画，默认 115 px）」与「随机点立体图（SIRDS，单图随机点立体画，低眩光鼠尾草青绿预渲染 Canvas）」无重置交叉切换，双点带柔和微呼吸柔晕辅助自然平行融像。
   - **强制安全边界**：模块卡片与训练舞台内均展示清晰温和的安全提示「进阶聚散训练：若出现头晕、重影不适或眼胀，请立即跳过或停止」。
6. **闭眼暗休收尾（`closed-rest`）**
   - **极低亮度暗场与非对称双层呼吸**：无缝铺满 `.exercise-stage-dimmed`（`#161816` 极暗暖灰），采用自然人眼/身心放松呼吸节奏（`4.0 s` 轻柔吸气 → `0.6 s` 顶峰微停 → `5.4 s` 缓慢呼气），由三层错相（`0 / 340 / 680 ms`）极低亮度苔绿光环（`#4E665C`）通过 DOM Ref 直接驱动，零抖动。
   - **纯听觉收尾**：启动触发 `close`，时长 ≥ 20 s 提供中段轻柔节拍安抚，结束播放温暖和声 `complete` 引导缓缓睁眼。

---

## 4. 桌面优先壳层、多方案编排与真全屏训练交互

### 4.1 桌面原生优先应用壳层（Desktop-First App Shell）

为确保 Phase 1 Web 验证期与 Phase 2 Tauri 2 桌面端（目标窗口 `1280×800` / `1080×720`）呈现一致的原生桌面客户端体验，界面摒弃传统网页式纵向长页堆叠，采用**固定 `100vh`（视口高度）双栏单焦点布局**，视图切换统一使用 `240 ms ease-in-out`（`vh-view-in`）柔和渐入：

- **左侧固定边栏（`220px`）**：
  - 顶部精简品牌标识（眼形图标 + `舒目`）；
  - 三项核心主导航（单屏切换，在 `1280×800` 下零外层纵向滚动）：
    1. **`护眼计时`**（默认视图）：顶部方案快捷切换条、居中平滑倒计时环、启用方案步骤预览及一键「立即开始方案 / 开始计时 / 重置 / 试看提醒」；
    2. **`训练方案`**（双栏方案编排器 `PlanStudio`）：左栏「我的方案」列表（新建与选择），右栏自由编排每套方案的提醒间隔、有序步骤（支持拖拽/上下移/重复添加模块/单步调时）及底部 6 模块单练体验；
    3. **`效果统计`**：今日/累计指标卡片、分模块有效率排行与底部折叠式「眼科医学边界说明」。
  - 切离计时页且计时运行/暂停时，边栏显示**实时迷你倒计时胶囊**（点击直达 `护眼计时`）；
  - 底部紧凑工具区集中承载：日间/夜间主题切换、音频三档（`柔音 / 语音 / 静音`）与系统通知权限状态。
- **窄屏降级**：视口宽度 `< 840px` 时，左侧边栏平滑折叠为紧凑顶部导航条，保持单焦点浏览。

### 4.2 多方案编排模型（Multi-Plan Orchestration）

系统将「提醒间隔」与「训练组合」统一封装为 **`VisionPlan`（护眼方案）**，由 `AppSettings.activePlanId` 指定当前**唯一启用方案**作为主倒计时的单一事实源（切换启用方案或调整其间隔时，倒计时即时同步）：

- **三套内置科学默认方案（`DEFAULT_PLANS`）**：

| 方案 ID | 默认方案名称 | 提醒间隔 | 默认编排步骤（有序 `PlanStep[]`） | 预计总时长 | 适用场景 |
| --- | --- | --- | --- | --- | --- |
| `plan-micro` | **日常高频微休**（默认启用） | `20 分钟` | `深度完整眨眼 25s → 工位双焦切换 30s` | `55 s` | 贴合 20-20-20 节律，高频轻量不打断思路 |
| `plan-office` | **深度办公放松** | `45 分钟` | `深度完整眨眼 30s → 眼球平滑追视 40s → 工位双焦切换 40s → 闭眼暗休收尾 30s` | `140 s` | 常规编码/文档专注段后的均衡全链路放松 |
| `plan-full` | **全套眼肌舒展** | `60 分钟` | `深度完整眨眼 30s → 眼球平滑追视 40s → 四向/对角快速扫视 30s → 裸眼 3D 45s → 闭眼暗休收尾 30s` | `175 s` | 长时间重度盯屏后的深度眼外肌与暗休恢复 |

- **方案编排器能力（`PlanStudio`）**：
  - **独立间隔配置**：每套方案独立支持 `20 / 45 / 60 分钟` 快捷预设或任意自定义 `1–480 分钟`（整数）与 `0.5–8 小时`（保留 `0.5` 小时步进，如 `1.5 小时`）。
  - **自由步骤编排**：每一步携带唯一 `step.id`，**支持同一训练模块在同一方案中重复出现**（如「眨眼 → 追视 → 眨眼 → 暗休」）；支持 HTML5 拖拽排序与无障碍「上移 / 下移」按钮、单步 `±5 s` 时长调节与单步删除。
  - **方案管理与单练直达**：支持新建、改名、复制、删除（至少保留 1 套方案）、设为启用及直接启动；底部 6 模块底座同时提供 `+` 追加至方案与 `▶` 随时单练体验入口。

### 4.3 方案驱动的温和缓冲提醒（Gentle-Buffer）

定时到期时执行非侵入式缓冲流程，告别繁琐的临时勾选墙：

1. **三通道温和触达**：
   - 页内轻量缓冲弹窗：清晰呈现已连续用眼时长与**当前启用方案**的编号步骤流与总时长；若用户配置了多套方案，弹窗内提供一行方案胶囊支持**一键临时切换至其他预编排方案**；
   - 调用 `PlatformAdapter.sendNotification()` 发送浏览器/系统级提醒；
   - 播放一次低频温和提醒音 + 在后台标签页时启用标签页标题前缀提示。
2. **三选一即时操作**：
   - **开始「方案名」（XX 秒）**：立即按已选方案进入真全屏沉浸式训练舞台；
   - **推迟 5 分钟**：立刻关闭提示，计时器进入 5 分钟短缓冲倒计时；
   - **跳过本次**：直接开启下一完整间隔周期并清除窗口提醒态。
3. **零劫持红线**：严禁强制全屏锁定、严禁调用 `alert()` 阻塞主线程、严禁在桌面端粗暴抢占用户输入焦点。

### 4.4 真全屏沉浸式训练舞台（Immersive Fullscreen Player）

点击任意方案或单练进入训练时，`ExercisePlayer` 提供零干扰的全视口视觉环境：

- **浏览器原生全屏联动（Fullscreen API，网页全屏接口）**：在用户点击启动的手势上下文中同步调用 `document.documentElement.requestFullscreen()` 进入全屏（支持受限环境优雅降级）；HUD 内置全屏切换按钮，且在训练完成、提前退出或组件卸载时自动调用 `document.exitFullscreen()` 归还桌面。
- **无边框 Edge-to-Edge 画布与稳定步骤切换**：训练层铺满 `100vw × 100vh`（`overflow: hidden`），带 `260 ms ease-in-out` 柔和入场与步骤切换渐入；以 `step.id` 作为组件 key 确保方案内重复模块独立重置挂载，底部仅保留 `2px` 极细全宽进度线。
- **自动隐匿轻悬浮 HUD（Head-Up Display，悬浮状态条）**：顶部仅保留左右两组半透明轻量胶囊（左侧「模块名 + 步数」，右侧「音频 / 暂停 / 跳过 / 全屏 / 退出」）；鼠标静止 **`2.5 s`** 后平滑淡出至 `opacity: 0.14`（`300 ms ease-in-out`），鼠标移动、悬停、聚焦或暂停时即时恢复清晰可见；进入 `closed-rest` 时整套 HUD 同步切换至极低亮度暗场配色。

---

## 5. 眼科人因视觉与音频系统设计

### 5.1 眼科人因色彩规范

为同时规避 **纯白高眩光** 与 **纯黑高对比光晕（Astigmatism Halation，散光患者在纯黑底看纯白字时出现的边缘散射重影）**，系统定义三套严格约束的 CSS 变量主题：

| 语义 Token | 日间低眩光暖色（`day`，默认） | 夜间低照度暖炭灰（`night`） | 闭眼暗休极低亮态（`.exercise-stage-dimmed`） | 设计意图 |
| --- | --- | --- | --- | --- |
| 页面主背景 | `#F4F2EB`（暖象牙） | `#242725`（暖炭灰） | `#161816`（极暗暖灰） | 柔化屏幕发射亮度，绝不用 `#FFFFFF` 或 `#000000` |
| 次级表面 | `#E9EFE6`（浅鼠尾草） | `#2E322F`（抬升暖灰） | `#161816` | 营造自然护眼绿意层次 |
| 卡片容器 | `#FAF9F4`（暖米白） | `#333834`（暖炭卡面） | 透明 / 融入暗场 | 轻微对比区分层级，杜绝刺眼色块 |
| 分割边框 | `#D5DDD2`（柔和灰绿） | `#444B46`（低对比灰绿） | `#2A332E` | 弱化锐利线条刺激 |
| 主文字 | `#1F2E28`（深林墨绿） | `#D6DDD5`（柔鼠尾草白） | `#4E665C`（微弱苔绿） | 保证清晰可读同时把对比度控制在防光晕舒适区 |
| 次级文字 | `#4E6159`（沉静苔灰） | `#9BA79E`（柔灰绿） | `#3D5048` | 辅助文案退居视觉二线 |
| 主强调/靶点 | `#1F5C4E` / `#2E7D6B`（深森绿/沉静青绿） | `#6BA895`（柔青绿） | `#4E665C` | 追视、扫视、呼吸环视觉焦点，温和不刺眼 |
| 柔和提示色 | `#A66E2E`（温和琥珀） | `#C49352`（柔暖琥珀） | — | 温和提醒与安全注意标识，避免刺眼纯红报警感 |

### 5.2 纯合成音频与语音引导系统

由 `src/audio/soundEngine.ts` 独立封装，零外部音频文件下载依赖，支持 `chime`（温和提示音，默认）、`voice`（叠加中文语音口令）、`mute`（完全静音）三档随时切换：

- **纯 Web Audio API 和声合成**：采用正弦波（`sine`）与三角波（`triangle`）叠加，基频严格限定在 **260–520 Hz（赫兹）** 温暖中低频段，配合指数平滑起音/衰减包络（起音 20–40 ms（毫秒）、衰减 180–450 ms），彻底杜绝尖锐方波蜂鸣。
- **语义化提示音映射（`AudioCueType`）**：
  - `close` / `squeeze` / `open`：低沉下行→微凝→轻盈上扬三态音，匹配眨眼呼吸节奏；
  - `far` / `near`：舒展双音五度上行（提示看远）与温和回落音（提示回看屏幕中心）；
  - `move` / `tick`：极轻柔和木鱼/风铃质感短音，用于扫视锚点切换与闭眼节拍提示；
  - `complete`：温暖大三和弦琶音，标志训练完成、提示睁眼。
- **可选中文语音（Web Speech API `zh-CN`）**：当 `audioMode === 'voice'` 时，通过 `window.speechSynthesis` 以较低语速与柔和音量播报简短口令（如「闭眼」「看远方」「训练完成，请缓缓睁眼」）；若浏览器不支持 Speech API 自动优雅降级为 `chime`。
- **自动播放策略兼容**：在用户点击按钮等显式交互（User Gesture）时自动 `resume()` 挂起的 `AudioContext`（音频上下文），确保定时触发与训练过程中音频稳定发声。

### 5.3 统一柔和动效与自然视觉物理规范

为杜绝生硬弹跳、频繁闪烁或帧率抖动造成二次视疲劳，全站遵循统一动效体系（`src/styles/theme.css`）：

- **全局缓动 Token**：`--ease-calm: cubic-bezier(0.4, 0, 0.2, 1)`（标准自然缓入缓出）、`--ease-gentle: cubic-bezier(0.45, 0, 0.15, 1)`，配套 `--transition-fast (180ms)` / `--transition-base (280ms)` / `--transition-slow (520ms)`。
- **柔和入场关键帧**：弹窗遮罩（`vh-backdrop-in`）、对话框（`vh-dialog-in`）与侧栏视图切换（`vh-view-in`）统一平滑渐入，并在 `prefers-reduced-motion: reduce` 下自动降级。
- **高频训练零抖动原则**：所有 60+ FPS 连续动画（进度线、呼吸光环、追视轨迹、扫视光流）均通过 `requestAnimationFrame` 直接操作 Canvas 或 DOM Ref，React 状态仅在离散阶段或整秒变化时更新。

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
d:\AIProjects\VisionHealth\
├── doc/
│   └── design.md                   # 本文档：产品与架构权威设计基线
├── index.html                      # 入口 HTML（lang="zh-CN"，标题：舒目 VisionHealth）
├── package.json                    # Vite 6 + React 19 + TypeScript 5 + lucide-react
├── vite.config.ts
├── tsconfig.json / tsconfig.app.json / tsconfig.node.json
└── src/
    ├── main.tsx                    # 应用挂载入口
    ├── App.tsx                     # 顶层状态编排（计时器、缓冲提醒、训练队列、反馈与统计）
    ├── types/
    │   └── vision.ts               # 全域共享 TypeScript 领域类型契约
    ├── styles/
    │   └── theme.css               # 日间/夜间/闭眼暗休三态眼科人因 CSS 变量与基础样式
    ├── platform/
    │   ├── adapter.ts              # PlatformAdapter 平台抽象契约（Web / Tauri 唯一边界）
    │   └── webAdapter.ts           # Phase 1 Web 浏览器实现（Notification API + 标题闪烁）
    │   └── (tauriAdapter.ts)       # [Phase 2 新增] Tauri 2 Rust IPC 桥接实现
    ├── audio/
    │   └── soundEngine.ts          # 纯 Web Audio API 和声合成 + Web Speech zh-CN 引擎
    ├── store/
    │   └── storage.ts              # 六大模块元数据目录、默认配置、localStorage 读写与统计计算
    ├── exercises/                  # 100% 跨端共享的六大视觉训练独立组件
    │   ├── index.ts                # 导出全部 6 个训练组件与 EXERCISE_COMPONENTS 映射
    │   ├── BlinkExercise.tsx
    │   ├── PursuitExercise.tsx
    │   ├── SaccadeExercise.tsx
    │   ├── DualFocusExercise.tsx
    │   ├── StereogramExercise.tsx
    │   ├── ClosedEyeRest.tsx
    │   ├── trainersA.css
    │   └── trainersB.css
    └── components/                 # 计时面板、多方案编排器、缓冲提醒、全屏舞台、反馈与统计
        ├── TimerDashboard.tsx
        ├── PlanStudio.tsx
        ├── ReminderModal.tsx
        ├── ExercisePlayer.tsx
        ├── FeedbackModal.tsx
        ├── StatsPanel.tsx
        ├── MedicalNotice.tsx
        └── components.css
```

### 7.2 核心交互与状态流转

```mermaid
flowchart LR
    Studio["训练方案编排器（新建/排序/调间隔/设为启用）"] -->|同步启用方案| Idle["护眼计时运行中（按启用方案间隔倒计时）"]
    Idle -->|倒计时归零| Buffer["温和缓冲提醒（展示启用方案 + 一键切换预编排方案）"]
    Idle -->|随时点击立即开始方案 / 单练体验| Stage["真全屏沉浸式训练舞台（按 PlanStep[] 顺序执行）"]
    Buffer -->|推迟 5 分钟| Snooze["5 分钟短缓冲倒计时"]
    Snooze -->|到期| Buffer
    Buffer -->|跳过本次| Idle
    Buffer -->|开始所选方案| Stage
    Stage -->|全部步骤完成并退出全屏| Feedback["1 秒非强制轻反馈（缓解明显/一般/无感/跳过）"]
    Feedback -->|写入 localStorage 并更新统计| Idle
```

### 7.3 核心 TypeScript 数据契约（`src/types/vision.ts`）

业务层、多方案编排层、训练模块层与本地存储层通过以下强类型接口严格解耦（`loadSettings()` 自动将旧版 v1 单间隔配置平滑迁移至多方案结构，历史训练记录无损保留）：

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

export interface ExerciseProps {
  durationSec: number;
  isPaused: boolean;
  theme: ThemeMode;
  onCue: (cue: AudioCueType, voiceText?: string) => void;
  onComplete: () => void;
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

export interface AppSettings {
  activePlanId: string;       // 当前启用方案 ID（主倒计时唯一事实源）
  plans: VisionPlan[];
  theme: ThemeMode;
  audioMode: AudioMode;
  exerciseDurations: Record<ExerciseId, number>;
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

### 7.4 `PlatformAdapter` 契约与 Phase 2 Tauri 2 Rust 桥接规划

前端业务代码严禁直接散落调用 `window.Notification` 或桌面原生 API，统一经由 `src/platform/adapter.ts` 暴露的 `PlatformAdapter` 实例交互：

```ts
export type NotificationPermissionState =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported';

export interface PlatformNotificationOptions {
  tag?: string;
  silent?: boolean;
  onClick?: () => void;
}

export interface PlatformAdapter {
  readonly kind: 'web' | 'tauri';
  readonly supportsAutoStart: boolean;
  readonly supportsIdleDetection: boolean;
  requestNotificationPermission(): Promise<NotificationPermissionState>;
  getNotificationPermission(): NotificationPermissionState;
  sendNotification(
    title: string,
    body: string,
    options?: PlatformNotificationOptions,
  ): Promise<boolean>;
  setWindowAttention(active: boolean, label?: string): void;
  getCapabilitiesNote(): string;
}
```

#### Phase 2 Tauri 2 Rust 桥接映射表

当进入 Phase 2 时，在仓库根新增 `src-tauri/` 目录与 `src/platform/tauriAdapter.ts`，通过 Tauri IPC（进程间通信，Inter-Process Communication）实现以下桌面原生能力，上层业务与六大训练模块**零修改**：

| 桌面能力 | Phase 1 Web 行为（`WebPlatformAdapter`） | Phase 2 Tauri 2 Rust 实现路径（`TauriPlatformAdapter`） |
| --- | --- | --- |
| **系统通知** | 浏览器 `Notification` API | `tauri-plugin-notification` 原生系统通知中心 |
| **窗口提醒与置顶** | 切换 `document.title` 闪烁前缀 | `window.request_user_attention()` + 可选非抢焦轻浮窗（`set_always_on_top` 且不夺取键盘焦点） |
| **开机自启** | `supportsAutoStart: false` | `tauri-plugin-autostart`（Windows 注册表 / macOS Login Items） |
| **系统托盘常驻** | 依赖浏览器标签页保持打开 | Tauri `TrayIconBuilder`：托盘显示剩余倒计时、快捷触发「立即训练 / 推迟 5 分钟 / 暂停」 |
| **全局键鼠空闲重置** | `supportsIdleDetection: false` | Rust 轮询 OS（操作系统）空闲 API（Windows `GetLastInputInfo` / macOS `CGEventSourceSecondsSinceLastEventType`），离席超阈值自动重置用眼计时 |
| **全屏/会议勿扰（DND）** | 暂不支持，需用户手动暂停 | Rust 检测前台全屏窗口状态（Windows `SHQueryUserNotificationState` / macOS 前台应用与屏幕共享状态），演示/会议期间自动延后弹窗提醒 |

---

## 8. 质量与人因验收基线

| 验收层级 | 验收项 | 合格标准 |
| --- | --- | --- |
| **阻塞级** | TypeScript 类型检查与构建 | `pnpm run typecheck` 与 `pnpm run build` 零报错通过 |
| **阻塞级** | 多方案编排与核心主链路 | 3 套默认方案与自定义新建/排序/重复模块/改间隔均可持久化；启用方案驱动倒计时、弹窗与全屏串联训练并正确记录反馈统计 |
| **严重级** | 眼科人因色彩与防眩光 | 日间背景为低眩光暖色、夜间严禁纯黑纯白高对比；闭眼暗休自动平滑切入极暗低亮态 |
| **严重级** | 音频与免看屏体验 | 无需外部音频资源即可播放 260–520 Hz 温和提示音；`dual-focus` 看远与 `closed-rest` 全程可闭眼/离屏仅凭声音完成 |
| **严重级** | 温和缓冲与医学诚实性 | 倒计时归零绝不强制锁屏；应用内清晰标注眼科医学边界与裸眼 3D 安全提示 |
| **轻微级** | 桌面壳层与自然物理动效 | `1280×800` 下三大导航视图均无需外层纵向滚动；全屏训练无外框/闪烁/卡顿，HUD 2.5 s 自动淡隐，眨眼/追视/扫视/拉焦与 UI 切换自然顺滑 |
