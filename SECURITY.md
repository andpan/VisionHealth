# 安全与隐私说明（Security Policy）

## 隐私与本地优先承诺

**舒目 VisionHealth** 采用 100% 本地运行架构：

- **零后端、零账号、零遥测**：应用不发起任何外部网络请求，不收集或上传任何用户行为、训练记录或系统信息。
- **纯本地数据存储**：个人护眼方案、偏好设置与训练效果统计全部保存在本地 `localStorage` 中，可随时在应用内一键清空。
- **最小权限原则**：桌面端权限严格收敛在 `src-tauri/capabilities/default.json` 白名单内，仅申请窗口控制、事件通信、本地系统通知与开机自启能力。
- **系统状态只读探测**：Windows 下的空闲检测（`GetLastInputInfo`）与全屏/演示勿扰检测（`SHQueryUserNotificationState`）仅读取系统通知态与上次输入时间戳，绝不记录或捕获任何按键内容、屏幕画面或应用标题。

## 反馈安全漏洞

如果你发现了潜在的安全隐患（例如权限越界、依赖漏洞或 IPC 边界问题）：

- **请勿在公开 Issue 中直接披露可被利用的细节**。
- 请通过 GitHub 仓库的 **Security Advisories（Private Vulnerability Reporting）** 提交私密报告，或联系仓库维护者处理。
- 我们在确认问题后会尽快评估、修复并在发布说明中致谢。
