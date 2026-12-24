!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"

Unicode true

!define PRODUCT_NAME "CastDock 有线投屏采集台"
!define PRODUCT_EXE "CastDock.exe"
!define PRODUCT_VERSION "1.0.1"
!define PRODUCT_PUBLISHER "CastDock"
!define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\CastDock"

Name "${PRODUCT_NAME}"
OutFile "../release/CastDock-Setup-1.0.1.exe"
InstallDir "$LOCALAPPDATA\Programs\CastDock"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "CastDock 有线投屏采集台 v1.0.1"
ShowInstDetails nevershow
ShowUninstDetails nevershow

VIProductVersion "1.0.1.0"
VIAddVersionKey /LANG=2052 "ProductName" "${PRODUCT_NAME}"
VIAddVersionKey /LANG=2052 "ProductVersion" "${PRODUCT_VERSION}"
VIAddVersionKey /LANG=2052 "CompanyName" "${PRODUCT_PUBLISHER}"
VIAddVersionKey /LANG=2052 "FileDescription" "CastDock 有线投屏采集台 安装程序"
VIAddVersionKey /LANG=2052 "LegalCopyright" "Copyright (C) 2026 CastDock"
VIAddVersionKey /LANG=2052 "FileVersion" "1.0.1.0"

!define MUI_ICON "../build/icon.ico"
!define MUI_UNICON "../build/icon.ico"
!define MUI_ABORTWARNING

!define MUI_WELCOMEPAGE_TITLE "欢迎安装 CastDock 有线投屏采集台"
!define MUI_WELCOMEPAGE_TEXT "CastDock 是一款面向 Windows 11（64 位）的 USB-C 有线投屏与视频采集软件。$\r$\n$\r$\n【手机投屏】Android / HarmonyOS 4.x 手机通过 Type-C 数据线直连电脑，无需采集卡，支持触控、键盘操作、截图与录制。$\r$\n【采集卡模式】任天堂 Switch（底座 HDMI 或 USB-C DP 输入采集盒）及其他 HDMI 设备通过 UVC 采集卡接入，支持预览、截图与录制。$\r$\n$\r$\n本程序默认安装到当前用户目录（$LOCALAPPDATA\Programs\CastDock），可点击“下一步”自行更改，无需管理员权限。$\r$\n$\r$\n点击“下一步”继续安装。"

!define MUI_FINISHPAGE_TITLE "CastDock 安装完成"
!define MUI_FINISHPAGE_TEXT "CastDock 有线投屏采集台 v1.0.1 已安装完成。$\r$\n$\r$\n使用前请阅读安装目录下的 README.md：$\r$\n• 手机投屏：开启手机“USB 调试”，用支持数据传输的 Type-C 数据线直连电脑；$\r$\n• Switch：放入底座 → HDMI → UVC 采集卡 → 电脑，在“采集卡模式”预览。$\r$\n$\r$\n截图与录像默认保存到“视频\CastDock”文件夹。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${PRODUCT_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "立即运行 CastDock 有线投屏采集台"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "CastDock 仅支持 64 位 Windows 11 系统。"
    Abort
  ${EndIf}

  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\Windows NT\CurrentVersion" "CurrentBuildNumber"
  ${If} $0 != ""
  ${AndIf} $0 < 22000
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "检测到当前 Windows 内部版本为 $0，CastDock 面向 Windows 11（内部版本 22000 及以上）设计。$\r$\n$\r$\n仍要继续安装吗？" IDOK continue_install
    Abort
    continue_install:
  ${EndIf}
FunctionEnd

Section "安装 CastDock 有线投屏采集台" SecMain
  SectionIn RO

  ; 关闭正在运行的旧版本，避免 exe 被占用无法覆盖
  nsExec::Exec 'taskkill /IM CastDock.exe /F'
  Pop $0

  SetOutPath "$INSTDIR"
  File /r "../release/win-unpacked/*"

  WriteUninstaller "$INSTDIR\Uninstall-CastDock.exe"

  ; 快捷方式（当前用户）
  SetShellVarContext current
  CreateDirectory "$SMPROGRAMS\CastDock"
  CreateShortCut "$SMPROGRAMS\CastDock\CastDock 有线投屏采集台.lnk" "$INSTDIR\${PRODUCT_EXE}" "" "$INSTDIR\${PRODUCT_EXE}" 0
  CreateShortCut "$SMPROGRAMS\CastDock\卸载 CastDock.lnk" "$INSTDIR\Uninstall-CastDock.exe"
  CreateShortCut "$DESKTOP\CastDock 有线投屏采集台.lnk" "$INSTDIR\${PRODUCT_EXE}" "" "$INSTDIR\${PRODUCT_EXE}" 0

  ; 安装路径记录 + 控制面板“应用”卸载项
  WriteRegStr HKCU "Software\CastDock" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${PRODUCT_VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "${PRODUCT_PUBLISHER}"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayIcon" "$INSTDIR\${PRODUCT_EXE}"
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall-CastDock.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall-CastDock.exe" /S'
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1

  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINST_KEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /IM CastDock.exe /F'
  Pop $0

  SetShellVarContext current
  Delete "$DESKTOP\CastDock 有线投屏采集台.lnk"
  RMDir /r "$SMPROGRAMS\CastDock"
  RMDir /r "$INSTDIR"

  DeleteRegKey HKCU "${UNINST_KEY}"
  DeleteRegKey HKCU "Software\CastDock"
SectionEnd