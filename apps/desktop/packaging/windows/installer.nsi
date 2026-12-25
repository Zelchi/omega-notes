Unicode true
RequestExecutionLevel user
SetCompressor /SOLID zlib

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"

!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef STAGE_DIR
  !define STAGE_DIR "stage"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "Omega.Notes_${VERSION}_x64-setup.exe"
!endif
!ifndef LAUNCHER_REL
  !define LAUNCHER_REL "bin\omega-notes.exe"
!endif

Name "Ômega Notes"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Ômega Notes"
InstallDirRegKey HKCU "Software\Ômega Notes" "InstallDir"
BrandingText "Ômega Notes ${VERSION}"

Var IsPassive
Var ShouldRelaunch
Var WebView2Installed

!macro WaitForProcessProcessName PROCESS_NAME
  StrCpy $R1 0
  ${Do}
    nsExec::Exec `powershell.exe -NoProfile -Command "if (Get-Process -Name '${PROCESS_NAME}' -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"`
    Pop $R2
    ${If} $R2 != 0
      ${ExitDo}
    ${EndIf}
    Sleep 500
    IntOp $R1 $R1 + 1
  ${LoopWhile} $R1 < 20
!macroend

Function .onInit
  StrCpy $IsPassive "0"
  StrCpy $ShouldRelaunch "0"
  ${GetParameters} $R0
  ${GetOptions} $R0 "/P" $R1
  ${IfNot} ${Errors}
    StrCpy $IsPassive "1"
    StrCpy $ShouldRelaunch "1"
  ${EndIf}
  ${GetOptions} $R0 "/R" $R1
  ${IfNot} ${Errors}
    StrCpy $ShouldRelaunch "1"
  ${EndIf}
  ${GetOptions} $R0 "/UPDATE" $R1
  ${IfNot} ${Errors}
    StrCpy $IsPassive "1"
  ${EndIf}
  ; /S é tratado nativamente pelo NSIS; /D=<pasta> também é nativo e define $INSTDIR.
  ${If} $IsPassive == "1"
    SetSilent silent
  ${EndIf}
  StrCpy $R2 "$LOCALAPPDATA\Ômega Notes"
  ${If} $INSTDIR == $R2
    ReadRegStr $R3 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "InstallLocation"
    StrCmp $R3 "" +2
      StrCpy $INSTDIR $R3
    ReadRegStr $R3 HKCU "Software\Ômega Notes" "InstallDir"
    StrCmp $R3 "" +2
      StrCpy $INSTDIR $R3
  ${EndIf}
FunctionEnd

Function CheckWebView2
  StrCpy $WebView2Installed "0"
  ReadRegStr $R0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $R0 "" +3
    StrCpy $WebView2Installed "1"
    Goto done
  ReadRegStr $R0 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $R0 "" +2
    StrCpy $WebView2Installed "1"
  done:
  ${If} $WebView2Installed != "1"
    ${If} $IsPassive == "1"
      nsExec::ExecToLog 'cmd /c start "" "https://go.microsoft.com/fwlink/p/?LinkId=2124703"'
      Pop $0
    ${Else}
      MessageBox MB_OK|MB_ICONINFORMATION "O Microsoft Edge WebView2 Runtime é necessário. Baixe em https://go.microsoft.com/fwlink/p/?LinkId=2124703."
    ${EndIf}
  ${EndIf}
FunctionEnd

!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"

Section "Ômega Notes" SecMain
  Call CheckWebView2
  !insertmacro WaitForProcessProcessName "Ômega Notes"
  !insertmacro WaitForProcessProcessName "omega-notes"
  !insertmacro WaitForProcessProcessName "omega-notes-backend"
  nsExec::ExecToLog 'taskkill /IM "Ômega Notes.exe" /T /F'
  Pop $0
  nsExec::ExecToLog 'taskkill /IM "omega-notes.exe" /T /F'
  Pop $0
  nsExec::ExecToLog 'taskkill /IM "omega-notes-backend.exe" /T /F'
  Pop $0

  SetOutPath "$INSTDIR"
  ; Remove binários/DLLs antigos do Tauri/Electrobun sem tocar em Documentos.
  RMDir /r "$INSTDIR\bin"
  RMDir /r "$INSTDIR\Resources"
  Delete "$INSTDIR\*.exe"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\LICENSES.chromium.html"
  Delete "$INSTDIR\version"
  File /r "${STAGE_DIR}\*.*"

  WriteRegStr HKCU "Software\Ômega Notes" "InstallDir" "$INSTDIR"
  WriteUninstaller "$INSTDIR\uninstall.exe"

  ; Reutiliza exatamente a chave Uninstall criada pelo Tauri para evitar duplicação.
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "DisplayName" "Ômega Notes"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "Publisher" "Ômega Notes"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "DisplayIcon" "$INSTDIR\${LAUNCHER_REL}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "QuietUninstallString" '"$INSTDIR\uninstall.exe" /S'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "NoRepair" 1

  CreateDirectory "$SMPROGRAMS"
  CreateShortCut "$SMPROGRAMS\Ômega Notes.lnk" "$INSTDIR\${LAUNCHER_REL}" "" "$INSTDIR\${LAUNCHER_REL}" 0
  CreateShortCut "$DESKTOP\Ômega Notes.lnk" "$INSTDIR\${LAUNCHER_REL}" "" "$INSTDIR\${LAUNCHER_REL}" 0
SectionEnd

Function .onInstSuccess
  ${If} $ShouldRelaunch == "1"
    ExecShell "" "$INSTDIR\${LAUNCHER_REL}" SW_SHOWNORMAL
  ${EndIf}
FunctionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\Ômega Notes.lnk"
  Delete "$DESKTOP\Ômega Notes.lnk"
  RMDir /r "$INSTDIR\bin"
  RMDir /r "$INSTDIR\Resources"
  Delete "$INSTDIR\*.exe"
  Delete "$INSTDIR\*.dll"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes"
  DeleteRegKey HKCU "Software\Ômega Notes"
SectionEnd
