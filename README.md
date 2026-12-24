# CastDock 有线投屏采集台

**把手机和游戏机画面，用一根线稳稳接到 Windows 11。**

[![Platform](https://img.shields.io/badge/platform-Windows%2011%20x64-0078D4?logo=windows11&logoColor=white)](#系统要求)
[![Version](https://img.shields.io/badge/version-v1.0.1-14b8a6)](https://github.com/Like6666666666/CastDock/releases/tag/v1.0.1)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)](package.json)
[![scrcpy](https://img.shields.io/badge/scrcpy-5.2-0ea5a4)](https://github.com/Genymobile/scrcpy)

CastDock 是一款面向 **Windows 11 (x64)** 的本地有线投屏与视频采集软件：全程本地运行、不依赖网络、无需登录，**仅采集视频，不含音频**。

- **手机投屏**：Android / HarmonyOS 4.x 手机通过 **Type-C ↔ Type-C 数据线**直连电脑，内置 ADB 与 scrcpy 5.2，基于 WebCodecs 低延迟解码，支持完整触控、键盘、文本输入。
- **采集卡模式**：任天堂 Switch 或其他 HDMI 设备通过 **UVC 采集卡/采集盒**接入，支持 1080p 预览、截图、录制、全屏与窗口置顶。

> **关于 Switch 的连接方式**：Switch 的 USB-C 口输出的是 **DisplayPort Alt Mode（DP Alt Mode）** 视频信号，而普通 Windows 电脑的 USB-C 口通常只能输出视频，不能作为视频输入直接接收。因此任天堂 Switch 需通过“**Switch 底座/扩展坞 → HDMI → UVC 采集卡 → 电脑**”，或“**Switch → 支持 USB-C DP 输入的 UVC 采集盒 → 电脑**”接入；只有 Android / HarmonyOS 手机才支持一根 Type-C 双头数据线直连。本软件不包含 sysDVR 等破解/自制系统方案。

## 界面预览

| 手机投屏模式 | 采集卡 / Switch 模式 |
| --- | --- |
| ![手机投屏界面](docs/preview-phone.png) | ![采集卡模式界面](docs/preview-uvc.png) |
| Android / HarmonyOS 手机经 USB-C 直连，支持触控、键盘与快捷工具栏 | 自动发现 UVC 采集卡，支持截图、录制、全屏与置顶 |

> 界面截图用于展示布局与交互，手机画面为测试图样。

## 下载与安装

| 文件 | 说明 | 下载 |
| --- | --- | --- |
| `CastDock-Setup-1.0.1.exe` | **推荐**：Windows x64 安装版，按当前用户安装，无需管理员权限 | [下载安装包](https://github.com/Like6666666666/CastDock/releases/download/v1.0.1/CastDock-Setup-1.0.1.exe) |
| `CastDock-1.0.1-win-x64-portable.zip` | 免安装便携版，完整解压后运行 `CastDock.exe` | [下载便携版](https://github.com/Like6666666666/CastDock/releases/download/v1.0.1/CastDock-1.0.1-win-x64-portable.zip) |
| `CastDock-1.0.1-source.zip` | 源码快照（也可以直接 `git clone` 本仓库） | [下载源码包](https://github.com/Like6666666666/CastDock/releases/download/v1.0.1/CastDock-1.0.1-source.zip) |

- 版本说明、修复记录与全部附件：[Releases · v1.0.1](https://github.com/Like6666666666/CastDock/releases/tag/v1.0.1)
- 安装步骤、卸载方式、SmartScreen 与杀毒软件提示：见 [安装与卸载](#安装与卸载)。

## 三步上手

1. **下载并启动**：安装 `CastDock-Setup-1.0.1.exe`，或解压便携版后运行 `CastDock.exe`。未购买代码签名证书，SmartScreen 提示时点“更多信息 → 仍要运行”。
2. **手机投屏（Android / HarmonyOS 4.x）**：用支持数据传输的 Type-C 双头线连接电脑 → 手机开启“USB 调试”并在弹窗中勾选“始终允许”→ 在 CastDock 选择设备 → 点击“开始投屏”。详细步骤见 [手机投屏（Android / HarmonyOS 4.x）](#手机投屏android--harmonyos-4x)。
3. **Switch / HDMI 采集**：将 Switch 底座 HDMI 或 HDMI 设备接入 UVC 采集卡，采集卡连接电脑 → 在 CastDock 切换到“采集卡模式”→ 选择采集设备与分辨率 → 点击“开始预览”。详细步骤见 [采集卡模式（任天堂 Switch / HDMI 设备）](#采集卡模式任天堂-switch--hdmi-设备)。

## 支持设备一览

| 设备 | 连接方式 | 使用模式 | 触控/按键注入 | 采集卡 |
| --- | --- | --- | --- | --- |
| Android 手机 | Type-C ↔ Type-C 数据线直连电脑 | 手机投屏 | 支持 | 不需要 |
| HarmonyOS 4.x 手机 | Type-C ↔ Type-C 数据线直连电脑 | 手机投屏 | 支持 | 不需要 |
| 任天堂 Switch（底座 HDMI 或 USB-C DP 采集盒） | 底座 HDMI → UVC 采集卡 → 电脑；或 Switch USB-C → 兼容的 USB-C DP 输入 UVC 采集盒 → 电脑 | 采集卡模式 | 不支持（仅预览/截图/录制） | 需要 UVC 采集卡/采集盒 |
| 其他 HDMI 设备（相机、主机、机顶盒等） | HDMI → UVC 采集卡 → 电脑 | 采集卡模式 | 不支持 | 需要 UVC 采集卡 |

### v1.0.1 更新日志（2026-12-24）

- 修复真实手机连接时提示“读取超时”的问题：scrcpy 5.2 设备端必须先接受控制通道，才会发送设备名与编码参数；原实现先读参数再连控制通道，形成握手死锁。现已调整为先建立控制通道再读取画面参数，并新增回归测试。
- 修复点击“全屏”按钮或按 F11 无反应的问题：Electron 权限处理原先只放行 `media`，拦截了 HTML 全屏 API 所需的 `fullscreen` 权限。
- 录制改为按约 1 秒分片追加写入临时文件，停止录制后再另存到目标位置，避免长时录制在内存中堆积。
- 安装器新增“选择安装目录”页面；修正 Switch USB-C 视频输出说明。
- 已在真实 Windows 11 电脑 + 华为 MRR-W29（HarmonyOS 4.2.0）上验证 1920×1200 有线投屏预览正常。

---

## 功能一览

- **手机投屏（Android / HarmonyOS 4.x）**：内置 ADB（Windows 平台工具）与 scrcpy 5.2 设备端服务器，USB-C 数据线直连，无需采集卡。
- **低延迟解码**：基于 Chromium WebCodecs 硬/软解 H.264 码流并绘制到画布，优先使用硬件解码，无硬件解码器时自动使用内置软件解码器。
- **完整操作**：鼠标左键点击/拖动触控、右键返回、滚轮滑动；键盘按键、组合键（Ctrl+A/C/V/X/Z/S）、方向键与文本输入。
- **快捷工具栏**：返回、主页、多任务、电源、音量−、音量+、旋转、文本、截图、录制、全屏、窗口置顶。
- **文本发送**：打开“文本”弹窗输入中文、Emoji 或长文本，一键发送到手机并自动粘贴。
- **采集卡模式（Switch / HDMI）**：自动发现 UVC 采集卡，支持期望分辨率/帧率设置、自动回退设备默认值，提供截图、录制、全屏、置顶。
- **截图与录制**：截图保存 PNG；录制优先保存 MP4（H.264），不支持时回退 WebM；录制过程中按秒写入临时文件，长时录制不占满内存。
- **本地运行**：界面与资源全部内置于应用，不依赖联网；通过 `app://` 安全协议加载界面。

---

## 系统要求

| 项目 | 要求 |
| --- | --- |
| 操作系统 | Windows 11，64 位（x64，Intel/AMD） |
| 处理器/内存 | 任意支持 Windows 11 的 x64 处理器；建议 8 GB 及以上内存 |
| 可用磁盘 | 安装约 400 MB，便携版解压约 400 MB；录制文件另计 |
| 手机连接线 | 支持数据传输的 USB-C 转 USB-C 线（或 USB-A 转 USB-C 数据线），**纯充电线不可用** |
| 手机系统 | Android 5.0（API 21）及以上；HarmonyOS 4.x（需可开启 USB 调试） |
| Switch 采集 | 方案 A：Switch 底座 + 官方电源 + HDMI 线 + HDMI 转 USB-C（或 USB-A）UVC 免驱采集卡（如 MS2109 / MS2130 方案）；方案 B：Switch USB-C → 兼容 Switch 的 USB-C DP 输入 UVC 采集盒 → 电脑（购买前需确认采集盒支持 DP Alt Mode 输入与 PD 供电） |
| 显示 | 建议 1440×900 及以上分辨率；窗口默认 1440×920，可缩放 |

> 不支持 Windows 10/8/7、32 位 Windows 与 Windows ARM64（本安装包为 x64）。

---

## 安装与卸载

### 安装版（推荐）

1. 双击 `CastDock-Setup-1.0.1.exe`。
2. 本版本安装包**未购买代码签名证书**，Windows SmartScreen 可能提示“Windows 已保护你的电脑”。点击 **更多信息 → 仍要运行** 即可继续。
3. 选择安装目录（默认 `%LOCALAPPDATA%\Programs\CastDock`，按当前用户安装，**无需管理员权限**）。
4. 安装完成后勾选“立即运行 CastDock 有线投屏采集台”或从桌面/开始菜单快捷方式 **CastDock 有线投屏采集台** 启动。
5. 安装器会自动关闭正在运行的旧版 CastDock（升级时请直接运行新版安装包覆盖安装）。

### 便携版（免安装）

1. 将 `CastDock-1.0.1-win-x64-portable.zip` 完整解压到任意目录（不要在压缩包预览窗口内直接双击运行）。
2. 运行解压目录中的 `CastDock.exe`。
3. 升级时：解压新版到新目录运行确认后，关闭程序，**删除旧版目录及旧版快捷方式**，避免同时保留多个版本。

### 卸载

- 设置 → 应用 → 安装的应用 → **CastDock 有线投屏采集台** → 卸载；或运行安装目录下的 `Uninstall-CastDock.exe`；或开始菜单 `CastDock` 文件夹中的“卸载 CastDock”。
- 卸载只移除程序本体（`%LOCALAPPDATA%\Programs\CastDock`）、快捷方式与注册表项；**不会删除** `视频\CastDock` 中已保存的截图/录像。

### 杀毒软件 / Defender 提示

安装包与 `CastDock.exe` 未做数字签名，个别安全软件可能对“ADB 调试工具 + 注入控制”行为给出启发式告警。请确认文件来自你信任的来源并加入信任；如仍不放心，可只使用便携版并自行用 `CASTDOCK_ADB_PATH` 指向系统中已有的 `adb.exe`。

---

## 手机投屏（Android / HarmonyOS 4.x）

> 适用：Android 5.0+、HarmonyOS 4.x 手机/平板。**不需要购买采集卡或投屏线**，使用支持数据传输的 Type-C 数据线直连电脑即可。

### 首次使用：五步完成连接

#### 第 1 步：用数据线连接手机与电脑

- 使用 **Type-C ↔ Type-C 数据线**（两端都是 Type-C）连接电脑的 Type-C 接口与手机；若电脑只有 USB-A 口，使用 USB-A ↔ Type-C 的**数据线**。
- 连接后解锁手机，在通知栏将 USB 用途从“仅充电”改为 **传输文件 / MTP**。

#### 第 2 步：开启开发者选项与 USB 调试

| 系统 | 开启开发者选项 | 打开 USB 调试 |
| --- | --- | --- |
| Android（原生/Pixel/一加等） | 设置 → 关于手机 → 连续点击“版本号”7 次 | 设置 → 系统 → 开发者选项 → 打开 **USB 调试** |
| 小米 / Redmi（MIUI / HyperOS） | 设置 → 我的设备 → 全部参数与信息 → 连续点击“OS 版本”7 次 | 设置 → 更多设置 → 开发者选项 → 打开 **USB 调试**，并打开 **USB 调试（安全设置）** 与 **USB 安装** |
| OPPO / 一加 / realme（ColorOS） | 设置 → 关于本机 → 版本信息 → 连续点击“版本号”7 次 | 设置 → 系统设置 → 开发者选项 → 打开 **USB 调试**，并打开 **禁止权限监控**（如存在） |
| vivo / iQOO（OriginOS） | 设置 → 系统管理 → 关于手机 → 版本信息 → 连续点击“软件版本号”7 次 | 设置 → 系统管理 → 开发者选项 → 打开 **USB 调试**，并打开 **USB 调试（安全设置）** |
| 华为 / 荣耀（HarmonyOS 4.x / EMUI） | 设置 → 关于手机 → 连续点击“版本号”7 次（部分机型在“设置 → 关于手机 → 版本号”长按或连点） | 设置 → 系统和更新 → 开发人员选项 → 打开 **USB 调试**，并打开 **“仅充电”模式下允许 ADB 调试** |

> 说明：不同厂商系统菜单名称可能略有差异，可在设置顶部搜索“开发者选项”或“USB 调试”。
> “USB 调试（安全设置）”用于允许电脑模拟点击和按键；未开启时通常仍能看到画面，但鼠标/键盘注入可能无效。

#### 第 3 步：授权电脑调试

- 手机弹出 **“允许 USB 调试吗？”**（显示电脑 RSA 指纹）→ 勾选 **始终允许使用这台计算机进行调试** → 点击 **允许**。
- 如果没有弹窗：拔掉数据线重新插入；或到开发者选项点击 **撤销 USB 调试授权** 后再插一次；确保手机已解锁。
- 华为/荣耀机型若已开启“仅充电模式下允许 ADB 调试”，可尝试切换 USB 用途重新触发授权。

#### 第 4 步：在 CastDock 中选择设备

1. 启动 CastDock，默认进入 **手机投屏** 模式。
2. 左侧 **USB 设备** 列表会自动刷新；显示设备名称、系统版本与序列号，例如 `Pixel 8 Pro / Android 14 / MOCK123456`。
3. 状态说明：`device` 为已授权可用；`等待授权` 表示尚未在手机上点“允许”；`离线` 请重新插拔；`无权限` 请检查数据线与 USB 用途。若未出现设备，点击列表右上角刷新按钮（↻）。
4. 在 **投屏参数** 中按需调整（详见下方“参数说明”），参数在**下次连接时生效**。
5. 点击 **开始投屏**。状态栏会依次经历：准备组件 → 推送 scrcpy-server → 配置端口转发 → 启动设备端服务 → 建立视频/控制通道 → 接收画面。首次连接通常 2–5 秒出现画面；期间显示“正在接收手机画面…”，成功后顶部显示分辨率、实时 FPS 与码率。

#### 第 5 步：开始操作

| 你的操作 | 手机上的效果 |
| --- | --- |
| 鼠标左键单击 | 点击对应位置 |
| 鼠标左键按住并拖动 | 手指按住并滑动（拖动页面、滑动桌面） |
| 鼠标右键 | 返回键 |
| 鼠标滚轮 | 上下滑动 |
| 键入普通字符（英文/数字/符号） | 直接发送文本到手机输入框（支持中文输入法组合后的最终字符；建议中文用“文本”按钮） |
| Ctrl + A / C / V / X / Z / S | 分别转发为安卓的 全选 / 复制 / 粘贴 / 剪切 / 撤销 / 保存 |
| Backspace / Delete / Enter / Tab / 方向键 / Home / End / PageUp / PageDown / 空格 | 转发为对应 Android 按键（Tab+Shift 为反向切换焦点） |
| Esc | 返回（全屏状态下先退出全屏） |
| F11 | 切换全屏 |

> 键盘按键仅在手机画面区域聚焦且未在输入框中打字时转发；鼠标点击画面后自动聚焦。

### 工具栏按钮

| 按钮 | 作用 |
| --- | --- |
| 返回 / 主页 / 多任务 | 注入 Android 返回键（4）、主页键（3）、最近任务键（187） |
| 电源 / 音量− / 音量+ | 注入电源键（26）、音量减（25）、音量加（24） |
| 旋转 | 请求设备旋转并重置视频流（scrcpy `rotate device`） |
| 文本 | 打开文本发送弹窗：输入文字 → 点击“发送到手机”，通过 scrcpy 剪贴板注入并自动粘贴（单条上限约 256 KB UTF-8，超出自动截断；建议分多次发送超长文本） |
| 截图 | 将当前画面保存为 PNG（默认 `视频\CastDock\CastDock-投屏-时间戳.png`） |
| 录制 / 停止录制 | 录制当前投屏画面；停止后选择保存位置，优先 MP4(H.264)，否则 WebM |
| 全屏 | 切换全屏（快捷键 F11）；全屏时画面自适应窗口 |
| 置顶 | 窗口保持在最前（适合对照操作） |

### 手机投屏参数说明

| 参数 | 可选值（默认加粗） | 说明 |
| --- | --- | --- |
| 画质上限 | 原画（设备原生分辨率）/ **1920（推荐）** / 1600 / 1280（省带宽） / 960 | 设备端编码的**最长边**像素；数值越小越省资源；原画即不缩放 |
| 帧率 | **60 FPS（推荐）** / 30 FPS（省电） | 设备端编码上限帧率，实际帧率受设备与画面变化影响 |
| 视频码率 | 16 Mbps（超清）/ **8 Mbps（推荐）** / 4 Mbps（流畅省带宽） | H.264 码率；Wi-Fi/无线投屏无关，这里是 USB 通道码率 |

> 修改参数后需断开并重新点击“开始投屏”才会生效（连接中/投屏中下拉框会被锁定）。

---

## 采集卡模式（任天堂 Switch / HDMI 设备）

### 硬件连接

**方案 A：底座 HDMI + UVC 采集卡（通用、推荐）**

1. 将 Switch 放入底座（或支持 HDMI 输出的便携扩展坞），连接 **官方电源适配器** 与 **HDMI 线**。
2. HDMI 线另一端插入 **HDMI 转 USB-C（或 USB-A）视频采集卡** 的 HDMI IN 接口。
3. 采集卡的 USB-C/USB-A 接口用 **Type-C ↔ Type-C 线**（或对应数据线）连接电脑。
4. Switch 屏幕会熄灭，底座指示灯亮起即表示已进入 TV 输出模式。

**方案 B：USB-C DP 输入 UVC 采集盒（少一根 HDMI 线，需确认兼容性）**

1. 使用支持 **USB-C DP Alt Mode 输入** 的 UVC 采集盒（部分采集盒标注“Type-C DP 输入 / UVC 免驱”，并支持为 Switch 供电）。
2. 用 **Type-C ↔ Type-C 数据线** 将 Switch 接到采集盒的 DP IN 口，再用另一根 Type-C 数据线将采集盒接到电脑。
3. 采集盒需能给 Switch 提供足够 PD 供电，并正确协商 DP Alt Mode；若 Switch 无画面，请改用方案 A。
4. 采集盒在 Windows 中应枚举为 UVC 视频设备（照相机/图像设备），CastDock 会按普通采集卡列出。

> 提示：Switch 系统设置 → 主机 → 电视输出 → 电视分辨率可选择 480p / 720p / 1080p；“电视输出画面比例”建议保持“默认/100%”，否则预览边缘可能被裁切或缩放。

### 软件操作

1. 在 CastDock 左侧点击 **采集卡模式**（Switch / HDMI 设备）。
2. 左侧 **采集设备（UVC）** 会自动列出系统识别到的采集卡（插拔采集卡或点击刷新按钮也可重新扫描）；设备名称通常为 `USB Video`、`USB3.0 Capture Video`、`MS2109`、`MS2130` 等。
3. 选择 **期望分辨率**（1920 × 1080 / 1280 × 720 / 设备默认）与 **期望帧率**（60 FPS / 30 FPS / 设备默认）。采集卡不支持所选组合时会自动回退到设备默认值。
4. 点击 **开始预览**，画面出现在中间区域；状态栏显示 UVC 设备名、分辨率与实时 FPS。
5. 底部工具栏提供 **截图、录制、全屏、置顶**（UVC 为视频输入，不支持触控/键盘注入）。
6. 点击 **停止采集** 关闭摄像头流，释放设备（关闭后 OBS 等其他软件才能占用该采集卡）。

### 采集卡常见问题

| 现象 | 处理方式 |
| --- | --- |
| 设备列表为空 | 重新插拔采集卡并点击刷新；打开设备管理器确认“照相机/图像设备”下出现 UVC 设备；换一个 USB 口（优先 USB 3.0 及以上，直连电脑而非劣质 Hub）；确认线缆支持数据传输 |
| 提示没有相机/采集卡访问权限 | Windows 设置 → 隐私和安全性 → 相机 → 打开“相机访问”和“允许桌面应用访问相机” |
| 提示采集卡被其他程序占用 | 关闭 OBS、Windows 相机、腾讯会议、其他投屏/直播软件后重试；或拔插采集卡 |
| 提示不支持所选分辨率/帧率 | 将期望分辨率与帧率改为“设备默认”后重试 |
| 画面黑屏但设备已打开 | 检查 Switch 是否在底座且电源适配器已通电、HDMI 线插在采集卡的 HDMI IN 而非 HDMI OUT/环出接口、电视输出分辨率与采集卡能力匹配（部分廉价卡仅支持 1080p30/720p60）；方案 B 请确认采集盒支持 Switch 的 DP Alt Mode 输入并已提供足够 PD 供电 |
| 画面花屏/闪黑 | 更换质量更好的 HDMI 线与 USB 数据线；避免使用延长线/USB 2.0 Hub |

---

## 截图、录制与文件保存

| 项目 | 说明 |
| --- | --- |
| 默认保存目录 | `%USERPROFILE%\Videos\CastDock`（资源管理器“视频 → CastDock”）；首次保存时会自动创建 |
| 截图格式 | PNG，文件名 `CastDock-投屏-YYYYMMDD-HHmmss.png` 或 `CastDock-采集-YYYYMMDD-HHmmss.png` |
| 录制格式 | 优先 `video/mp4;codecs=avc1.640028`（H.264 MP4），依次回退 `video/mp4` → WebM(H.264) → VP9 → VP8 → WebM；实际扩展名随所选编码器 |
| 录制码率 | 手机投屏：跟随“视频码率”设置（默认 8 Mbps）；采集卡模式：12 Mbps |
| 录制帧率 | 手机投屏：跟随“帧率”设置；采集卡模式：跟随“期望帧率”（设备默认时为 30） |
| 保存流程 | 录制时按约 1 秒分片追加写入系统临时目录（`%TEMP%\CastDock`），停止录制后弹出系统“另存为”对话框并移动到目标位置；截图保存同样弹出“另存为”。取消保存会自动清理临时文件；保存成功后可点击提示中的“打开位置” |
| 音频 | **本版本不采集音频**，截图与录制文件均为无声画面 |

> 录制基于 Chromium 的 MediaRecorder 与 `canvas.captureStream()`，分片实时落盘，适合长时间录制；录制时长主要受磁盘空间限制。停止录制后会等待最后一片写入并弹出保存对话框，请在提示“已保存”后再关闭程序。若程序异常退出，未完成的临时文件会在后续启动时（超过 24 小时后）自动清理。

---

## 常见问题（FAQ）

### 手机投屏

| 问题 | 可能原因与解决方法 |
| --- | --- |
| USB 设备列表为空 | ① 数据线是纯充电线（更换支持数据传输的线）；② 未开启 USB 调试；③ 手机 USB 用途为“仅充电”；④ 驱动异常（Windows 更新或手机厂商助手安装驱动）；⑤ 点击刷新或重新插拔 |
| 列表显示“等待授权” | 解锁手机，在“允许 USB 调试吗？”弹窗勾选“始终允许”并点“允许”；若无弹窗，到开发者选项“撤销 USB 调试授权”后重新插拔 |
| 点击开始投屏后提示“未找到 ADB 组件” | `adb.exe` 被杀毒软件隔离或安装损坏；重新安装 CastDock，或将 `CASTDOCK_ADB_PATH` 环境变量指向可用的 `adb.exe` |
| 提示“设备未授权 USB 调试” | 同“等待授权”；部分机型需开启“仅充电模式下允许 ADB 调试” |
| 提示“设备端服务启动失败”/停留在“正在启动设备端服务” | 手机厂商限制了后台启动或 `/data/local/tmp` 执行权限；尝试开启“USB 调试（安全设置）”；解锁屏幕重试；断开后重新开始投屏；部分定制系统（如纯血鸿蒙 NEXT、部分支付/安全类系统）不支持 ADB 调试或 scrcpy |
| 一直显示“正在接收手机画面…”或黑屏 | 等待 5–10 秒；若仍无画面，断开重连；检查是否打开了“隐私空间/多用户/应用分身”导致编码受限；部分设备 H.264 编码器异常可尝试降低画质上限到 1280 或 960；查看弹出的错误提示 |
| 有画面但鼠标点击无效 | 打开开发者选项中的“USB 调试（安全设置）”/“USB 安装”（允许模拟输入）；确认未停留在锁屏界面，先点击“主页”并解锁 |
| 中文输入不生效 | 使用底部“文本”按钮发送整段中文（内部走剪贴板粘贴）；或在手机输入法中正常输入，CastDock 仅转发按键/字符 |
| 键盘快捷键不生效 | 先点击一次手机画面使其聚焦；Ctrl 组合键仅支持 A/C/V/X/Z/S；关闭文本弹窗后再试 |
| 画面旋转后窗口黑屏 | 点击工具栏“旋转”后等待重新接收关键帧；若仍黑屏，断开并重连 |
| HarmonyOS 4.x 能识别设备但无法投屏 | 确认系统为 HarmonyOS 4.x（非 HarmonyOS NEXT）；在开发者选项打开 USB 调试与“仅充电模式下允许 ADB 调试”；部分华为机型需在电脑安装华为手机助手/Hisuite 驱动后再连接 |
| 录制提示“当前环境不支持录制” | 显卡/驱动缺少可用编码器；更新显卡驱动，或改用 WebM 录制（软件会自动回退） |
| 录制文件无声 | 本版本仅采集视频不采集音频（设计如此） |

### 采集卡 / Switch

| 问题 | 可能原因与解决方法 |
| --- | --- |
| Switch 用 Type-C 线直接连电脑无反应 | 正常现象：普通电脑的 USB-C 口不能接收 Switch 的 DP Alt Mode 视频输入。请使用“底座/扩展坞 HDMI → UVC 采集卡 → 电脑”，或使用兼容 Switch 的 USB-C DP 输入 UVC 采集盒，并在“采集卡模式”使用 |
| 预览延迟偏高 | 采集卡本身为 UVC 免驱方案（通常 100–200 ms）；关闭其他占用 GPU/采集卡的程序；分辨率降到 1280×720、帧率降到 30 或选择设备默认 |
| 采集卡模式无法触控 | 该模式只接收采集卡的视频画面，Switch 画面没有反向控制通道；请使用 Switch 手柄/机身操作 |

### 安装与系统

| 问题 | 可能原因与解决方法 |
| --- | --- |
| 安装/启动时 SmartScreen 蓝色提示 | 安装包未签名。点击“更多信息 → 仍要运行” |
| 安装时提示正在使用/无法覆盖 | 安装器会自动结束旧的 `CastDock.exe`；若仍失败，手动退出托盘中的 CastDock 后重试 |
| 安装后桌面图标是默认 Electron 图标 | 安装包内的 `CastDock.exe` 与快捷方式图标已替换为 CastDock 图标；若 Windows 图标缓存未刷新，切换一下主题或重启资源管理器 |
| 程序打开后白屏 | 显卡驱动/硬件加速异常；更新显卡驱动，或删除 `%APPDATA%\CastDock` 缓存后重启；32 位或 ARM64 系统不支持 |
| 同时只能开一个窗口/二次启动无反应 | CastDock 为单实例应用，再次双击会唤起已有窗口 |

---

## 参数、设置与文件位置速查

| 项目 | 路径 / 取值 |
| --- | --- |
| 安装目录（安装版） | `%LOCALAPPDATA%\Programs\CastDock` |
| 程序配置/缓存 | `%APPDATA%\CastDock`（Chromium/Electron 自动生成） |
| 截图/录像默认目录 | `%USERPROFILE%\Videos\CastDock` |
| 内置 ADB | `<安装目录>\resources\bin\win\adb.exe` |
| 内置 scrcpy 服务器 | `<安装目录>\resources\bin\win\scrcpy-server.jar`（scrcpy v5.2） |
| 自定义 ADB 路径（可选） | 设置用户环境变量 `CASTDOCK_ADB_PATH` 指向任意 `adb.exe` 完整路径 |
| 默认投屏参数 | 画质上限 1920 / 60 FPS / 8 Mbps |
| 默认采集参数 | 期望分辨率 1920×1080 / 期望帧率 60 FPS / 设备默认（采集设备） |

---

## 技术说明

### 手机投屏工作原理

1. CastDock 在主进程调用内置 `adb.exe` 枚举已授权设备并读取系统属性，判定 Android / HarmonyOS 及版本。
2. 点击“开始投屏”后：
   - 向设备推送 `scrcpy-server.jar` 到 `/data/local/tmp/scrcpy-server.jar`；
   - 选择一个本机空闲端口，执行 `adb forward tcp:<port> localabstract:scrcpy_<scid>`；
   - 启动设备端服务：`CLASSPATH=/data/local/tmp/scrcpy-server.jar app_process / com.genymobile.scrcpy.Server 5.2 scid=<scid> … video=true audio=false control=true tunnel_forward=true video_codec=h264 …`；
   - 主进程先连接视频 socket 并读取 1 字节占位，随后**立即连接控制 socket**（scrcpy 5.2 设备端必须先接受控制连接，才会发送设备名与编码参数），再从视频 socket 读取 64 字节设备名与 4 字节编码标识（`h264`），之后按 scrcpy 5.2 协议解析 12 字节帧头（session 包 / config 包 / 关键帧 / 普通帧）；
   - 控制 socket 建立后，主进程将渲染端的触控、按键、文本、剪贴板、旋转等消息编码后发送给设备。
3. 渲染端（React + WebCodecs）将 config 包（SPS/PPS）与后续第一个关键帧合并为 `EncodedVideoChunk({type:'key'})` 送入 `VideoDecoder`，以 `avc1.PPCCLL` 配置并开启 `optimizeForLatency`，解码帧绘制到 2D Canvas。

### 采集卡模式工作原理

通过 Chromium `navigator.mediaDevices.getUserMedia({ video: { deviceId, width, height, frameRate } })` 打开 UVC 采集卡（自动回退到设备默认约束），使用 `requestVideoFrameCallback`（不支持时回退 `requestAnimationFrame`）把最新一帧绘制到 Canvas，监听 `devicechange` 自动刷新设备列表。

### 验证状态与已知限制

| 项目 | 状态 |
| --- | --- |
| scrcpy 5.2 协议解析、控制编码、握手时序、录制分片落盘单元测试 | 20 项全部通过（`npm test`） |
| TypeScript 类型检查、Vite 生产构建 | 通过 |
| 模拟 scrcpy 5.2 设备端端到端（Linux 虚拟显示） | 通过：真实 H.264 流经 ADB 桩 → 主进程 → WebCodecs 解码 540×960@30 显示；鼠标左键/拖动/右键/滚轮/键盘/主页/音量/文本剪贴板控制消息全部到达模拟设备端 |
| 采集卡模式（Chromium 虚拟摄像头） | 通过：1920×1080 预览、录制 H.264 MP4、停止后另存成功；未接真实 UVC 采集卡与 Switch |
| 录制分片写入 | 通过：录制中临时文件按秒增长，停止后正确合并/移动为可播放 MP4 |
| 全屏按钮 / F11（Linux 虚拟显示） | 通过：点击“全屏”后侧栏隐藏、按钮变为“退出全屏”；Windows 实机以打包版复测 |
| **真实 Windows 11 + 华为 MRR-W29（HarmonyOS 4.2.0 / Android 12）** | **v1.0.1 实测通过**：Windows 11 x64 通过 USB-C 数据线直连，ADB 授权后成功实时预览 1920×1200 手机画面；触控/键盘/文本/录制等交互项尚未逐项回归 |
| 其他 Android 机型、真实 Switch + UVC 采集卡 | 尚未实测；首次使用如遇兼容问题请记录现象与日志反馈 |
| 音频采集 | 未实现（仅视频） |
| 多设备同时投屏 | 未实现（同一时间一个手机投屏会话或一个 UVC 预览） |
| 自动更新 / 代码签名 | 未实现；后续版本可通过 GitHub Release 手动下载升级 |
| 手机文件拖拽/APK 安装/摄像头反向推流 | 未实现 |

---

## 从源码构建

### 环境准备

- Node.js 20 及以上（开发使用 Node 22）、npm 10+
- Windows 11 上打包可直接运行 `npm run dist:win`（electron-builder 生成 NSIS 安装包与便携版）；本仓库同时提供在 Linux 上无 wine 构建 Windows 安装包的脚本（只做文件打包，不执行 wine/rcedit）。

### 常用命令

```bash
npm install                # 安装依赖
npm run dev:renderer       # 启动 Vite 开发服务器（仅调试界面）
npm run build              # 构建渲染端到 dist/
npm start                  # 构建渲染端并用 Electron 启动
npm test                   # 运行 20 项单元测试（协议 + 握手时序 + 录制落盘，node:test）
npm run pack:win           # 构建并生成 release/win-unpacked（Windows x64 解包目录）
npm run dist:win           # Windows 上构建 NSIS 安装包 + 便携版 exe
bash tools/build-win.sh    # Linux/macOS 交叉打包：win-unpacked + exe 图标/版本修补 + NSIS 安装包 + 便携 zip
```

> 说明：Linux 上运行 `npm run dist:win` 时 electron-builder 会因缺少 wine 在生成 NSIS 安装器阶段失败（可正常产出 `win-unpacked`）。`tools/build-win.sh` 会先用 `electron-builder --win dir` 生成解包目录，再使用纯 JS 的 `resedit` 给 `CastDock.exe` 写入图标与版本信息，并调用 Linux 版 `makensis` 编译 `build/installer.nsi` 生成安装包，最后打包便携 zip。需预先安装 `zip` 以及 NSIS 3.04+（或让脚本使用 electron-builder 缓存里的 makensis）。

### 项目结构

| 路径 | 说明 |
| --- | --- |
| `electron/main.js` | Electron 主进程：单实例、`app://` 协议、窗口、IPC、保存对话框、权限 |
| `electron/preload.js` | 通过 `contextBridge` 暴露 `window.castdock` API |
| `electron/adb.js` | ADB 调用、设备枚举与属性读取、友好错误映射 |
| `electron/scrcpy-protocol.js` | scrcpy 5.2 视频流解析器、控制消息编码器、设备 OS 判定 |
| `electron/cast-session.js` | 手机投屏会话：推送 server、端口转发、启动服务、握手、控制通道、清理 |
| `electron/recording-store.js` | 录制临时文件管理：分片追加、提交/另存、取消清理、过期临时文件回收 |
| `src/App.tsx` | 全部界面与交互：模式切换、连接状态机、触控/键盘注入、UVC、录制/截图等 |
| `src/lib/phoneDecoder.ts` | WebCodecs H.264 解码与 Canvas 绘制 |
| `src/lib/control.ts` | 渲染端控制消息编码（与主进程协议一致） |
| `src/styles.css` | 深色青绿渐变 UI 样式 |
| `tests/scrcpy-protocol.test.cjs` | 协议单元测试（16 项） |
| `tests/recording-store.test.cjs` | 录制分片落盘/提交/清理单元测试（3 项） |
| `tests/cast-session-handshake.test.cjs` | 真实 scrcpy 握手时序回归测试：先建立控制通道再读取设备名/编码（1 项） |
| `resources/bin/win/` | 随应用分发的 Windows 平台工具：`adb.exe`、`AdbWinApi.dll`、`AdbWinUsbApi.dll`、`scrcpy-server.jar` |
| `build/icon.ico` / `build/icon.png` | 应用与安装器图标 |
| `build/installer.nsi` | NSIS 安装包脚本（中文界面、按用户安装、无需管理员） |
| `tools/patch-exe.cjs` | 纯 JS 给 `CastDock.exe` 写入图标与版本信息 |
| `tools/build-win.sh` | Linux 下生成 Windows 安装包与便携 zip 的脚本 |
| `licenses/` | 第三方许可全文（Apache-2.0、scrcpy LICENSE） |
| `README.md` / `THIRD-PARTY-NOTICES.md` / `LICENSE` | 使用文档、第三方声明、MIT 许可 |

### 关键依赖版本

| 组件 | 版本 | 用途 |
| --- | --- | --- |
| Electron | 45.8.2 | 桌面运行时（Chromium + Node.js） |
| React / React DOM | 19.x | 渲染端界面 |
| Vite | 8.x | 渲染端构建 |
| TypeScript | 5.9 | 类型检查 |
| lucide-react | 0.544.x | 界面图标 |
| scrcpy server | 5.2 | 设备端画面采集与输入注入 |
| Android SDK Platform-Tools | latest-windows（2026-11-16 版） | ADB 设备通信 |
| electron-builder | 26.x | Windows 解包目录打包 |
| resedit | 3.x | Linux 下修补 exe 图标/版本资源 |

---

## 问题反馈与贡献

- **提交问题 / 功能建议**：请前往 [GitHub Issues](https://github.com/Like6666666666/CastDock/issues)。
- **反馈时请尽量附上**：Windows 版本、设备型号与系统版本（如 `HUAWEI MRR-W29 / HarmonyOS 4.2.0`）、连接方式与采集卡型号、复现步骤、界面错误提示或截图。请勿上传包含个人隐私的画面。
- **参与开发**：欢迎 Fork 后提交 Pull Request。提交前请确保 `npm test` 与 `npx tsc --noEmit` 通过，并在 PR 中说明改动内容与验证方式。
- **更新日志**：各版本变更见 [Releases](https://github.com/Like6666666666/CastDock/releases)。

---

## 第三方组件与许可

CastDock 本身以 **MIT License** 发布（见 `LICENSE`）。随应用分发或构建期使用的第三方组件见 `THIRD-PARTY-NOTICES.md` 与 `licenses/` 目录：

- **scrcpy**（设备端 `scrcpy-server.jar`，v5.2）：Copyright © 2018 Genymobile，Apache License 2.0。
- **Android SDK Platform-Tools**（`adb.exe`、`AdbWinApi.dll`、`AdbWinUsbApi.dll`）：Copyright © Google LLC，Apache License 2.0。
- **Electron / Chromium**：MIT / BSD 类许可，完整声明见安装目录下 `LICENSE.electron.txt` 与 `LICENSES.chromium.html`。
- **React、React DOM、lucide-react、Vite、TypeScript、electron-builder、resedit** 等：MIT / ISC / Apache-2.0。

---

*文档版本：v1.0.1 · 2026-12-24 · [GitHub 仓库](https://github.com/Like6666666666/CastDock) · [问题反馈](https://github.com/Like6666666666/CastDock/issues)*