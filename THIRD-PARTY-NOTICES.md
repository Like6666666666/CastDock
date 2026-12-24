# CastDock 第三方组件与许可声明

CastDock 有线投屏采集台（以下简称“本软件”）本体以 MIT License 发布，版权归 CastDock 所有，全文见 `LICENSE`。

本软件在安装目录 `resources\bin\win\` 中随附以下第三方可执行文件/数据文件，并在运行或构建时使用其他开源组件。各组件的版权与许可如下；相关许可全文位于安装目录的 `licenses\` 文件夹以及 Electron 附带的 `LICENSE.electron.txt`、`LICENSES.chromium.html`。

## 随应用分发的第三方二进制

| 组件 | 随附文件 | 版本 / 来源 | 许可 | 版权 |
| --- | --- | --- | --- | --- |
| scrcpy server（设备端） | `resources\bin\win\scrcpy-server.jar` | v5.2，未修改的官方 release 文件：https://github.com/Genymobile/scrcpy/releases/tag/v5.2 | Apache License 2.0（全文见 `licenses\scrcpy-LICENSE.txt`、`licenses\Apache-2.0.txt`） | Copyright © 2018 Genymobile（Author: Romain Vimont） |
| Android SDK Platform-Tools（ADB） | `resources\bin\win\adb.exe`、`AdbWinApi.dll`、`AdbWinUsbApi.dll` | 官方 Windows 版：https://dl.google.com/android/repository/platform-tools-latest-windows.zip（2026-11-16 下载） | Apache License 2.0（全文见 `licenses\Apache-2.0.txt`）；使用受 Android SDK 许可条款约束 | Copyright © The Android Open Source Project / Google LLC |

### 说明

- **scrcpy**：本软件在运行时将 `scrcpy-server.jar` 原样推送至 Android / HarmonyOS 设备并在设备端运行，通过官方文档描述的 v5.2 协议（`tunnel_forward`、视频/控制 socket、控制消息格式）与其通信。本软件不是 scrcpy 官方产品，也不代表 Genymobile 的认可。
- **ADB**：`adb.exe` 及其两个 DLL 为 Google 发布的 Android SDK Platform-Tools 原样文件，仅用于与用户自己的设备进行 USB 调试通信。如不希望使用随附版本，可在系统环境变量中设置 `CASTDOCK_ADB_PATH` 指向自有的 `adb.exe`。

## 应用运行时组件

| 组件 | 版本 | 许可 | 版权 / 来源 |
| --- | --- | --- | --- |
| Electron | 45.8.2 | MIT（另含 Chromium 的 BSD 类许可） | Copyright © Electron contributors / GitHub Inc.；声明见 `LICENSE.electron.txt`、`LICENSES.chromium.html` |
| Chromium | 随 Electron 内置 | BSD 3-Clause 等 | Copyright © The Chromium Authors |
| React | 19.x | MIT（见 `licenses\react-LICENSE.txt`） | Copyright © Meta Platforms, Inc. and affiliates |
| React DOM | 19.x | MIT（见 `licenses\react-dom-LICENSE.txt`） | Copyright © Meta Platforms, Inc. and affiliates |
| lucide-react / Lucide | 0.5xx | ISC（见 `licenses\lucide-react-LICENSE.txt`） | Copyright © Lucide Contributors；部分源自 Feather（MIT） |

## 构建与开发期组件（不随应用运行）

| 组件 | 许可 | 用途 |
| --- | --- | --- |
| Vite | MIT | 渲染端构建与开发服务器 |
| TypeScript | Apache-2.0 | 类型检查 |
| electron-builder | MIT | 生成 Windows 解包目录 |
| resedit 3.x / pe-library | MIT | 修补 `CastDock.exe` 图标与版本资源 |
| NSIS（Nullsoft Scriptable Install System） | zlib/libpng 许可 | 编译 Windows 安装程序 `CastDock-Setup-1.0.0.exe` |
| 7-Zip（electron-builder 工具链） | LGPL / BSD 类 | 解包 Electron 预编译包与构建工具 |

## 许可全文索引

| 文件 | 说明 |
| --- | --- |
| `licenses\Apache-2.0.txt` | Apache License 2.0 全文（适用于 scrcpy、ADB 等） |
| `licenses\scrcpy-LICENSE.txt` | scrcpy 项目 LICENSE（Apache-2.0） |
| `licenses\react-LICENSE.txt`、`licenses\react-dom-LICENSE.txt` | React / React DOM MIT 许可 |
| `licenses\lucide-react-LICENSE.txt` | Lucide（lucide-react）许可 |
| `licenses\electron-LICENSE.txt` | Electron MIT 许可 |
| `LICENSE.electron.txt`、`LICENSES.chromium.html`（位于解包目录根） | Electron 与 Chromium 完整第三方声明 |

如需第三方组件的完整源码，请访问上表所列各项目官方仓库或发布页面获取对应版本。

*最后更新：2026-12-24*