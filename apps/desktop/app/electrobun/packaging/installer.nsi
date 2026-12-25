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
Var InstallSucceeded
Var StageNew
Var BackupOld

; Normaliza um caminho removendo espaços nas pontas, aspas e barras invertidas finais.
Function NormalizePath
  Exch $R0
  Push $R1
  Push $R2

  ; Remove espaços, tabs, quebras de linha e aspas no início.
  ${Do}
    StrCpy $R1 $R0 1
    ${If} $R1 == ""
      ${ExitDo}
    ${EndIf}
    ${If} $R1 == " "
    ${OrIf} $R1 == "$\t"
    ${OrIf} $R1 == "$\r"
    ${OrIf} $R1 == "$\n"
    ${OrIf} $R1 == '"'
      StrCpy $R0 $R0 "" 1
    ${Else}
      ${ExitDo}
    ${EndIf}
  ${Loop}

  ; Remove espaços, tabs, quebras de linha, aspas e barras finais.
  ${Do}
    StrLen $R2 $R0
    ${If} $R2 == 0
      ${ExitDo}
    ${EndIf}
    StrCpy $R1 $R0 1 -1
    ${If} $R1 == " "
    ${OrIf} $R1 == "$\t"
    ${OrIf} $R1 == "$\r"
    ${OrIf} $R1 == "$\n"
    ${OrIf} $R1 == '"'
    ${OrIf} $R1 == "\"
      IntOp $R2 $R2 - 1
      StrCpy $R0 $R0 $R2
    ${Else}
      ${ExitDo}
    ${EndIf}
  ${Loop}

  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

; Extrai o diretório pai a partir de UninstallString ou DisplayIcon (com aspas, argumentos ou ",0").
Function ExtractDirFromRegValue
  Exch $R0
  Push $R1
  Push $R2
  Push $R3

  ; Trim inicial de espaços.
  ${Do}
    StrCpy $R1 $R0 1
    ${If} $R1 == " "
    ${OrIf} $R1 == "$\t"
      StrCpy $R0 $R0 "" 1
    ${Else}
      ${ExitDo}
    ${EndIf}
  ${Loop}

  StrCpy $R1 $R0 1
  ${If} $R1 == '"'
    ; Pega o trecho entre o primeiro par de aspas.
    StrCpy $R0 $R0 "" 1
    StrCpy $R2 0
    StrLen $R3 $R0
    ${DoWhile} $R2 < $R3
      StrCpy $R1 $R0 1 $R2
      ${If} $R1 == '"'
        StrCpy $R0 $R0 $R2
        ${ExitDo}
      ${EndIf}
      IntOp $R2 $R2 + 1
    ${Loop}
  ${Else}
    ; Remove sufixo de índice de ícone (",0") ou flags (" /S").
    StrCpy $R2 0
    StrLen $R3 $R0
    ${DoWhile} $R2 < $R3
      StrCpy $R1 $R0 1 $R2
      ${If} $R1 == ","
        StrCpy $R0 $R0 $R2
        ${ExitDo}
      ${EndIf}
      StrCpy $R1 $R0 2 $R2
      ${If} $R1 == " /"
        StrCpy $R0 $R0 $R2
        ${ExitDo}
      ${EndIf}
      IntOp $R2 $R2 + 1
    ${Loop}
  ${EndIf}

  Push $R0
  Call NormalizePath
  Pop $R0

  ${If} $R0 != ""
    ${GetParent} $R0 $R0
    Push $R0
    Call NormalizePath
    Pop $R0
  ${EndIf}

  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

; Valida se um caminho é absoluto, seguro e não aponta para diretórios críticos do sistema.
Function IsValidInstallDir
  Exch $R0
  Push $R1
  Push $R2
  Push $R3
  StrCpy $R3 "0"

  StrLen $R2 $R0
  ${If} $R2 < 4
    Goto done
  ${EndIf}

  ; Exige formato "X:\..."
  StrCpy $R1 $R0 1 1
  ${If} $R1 != ":"
    Goto done
  ${EndIf}
  StrCpy $R1 $R0 1 2
  ${If} $R1 != "\"
    Goto done
  ${EndIf}

  ; Rejeita caracteres inválidos em caminhos Windows após "X:\"
  StrCpy $R2 3
  StrLen $R1 $R0
  ${DoWhile} $R2 < $R1
    Push $R1
    StrCpy $R1 $R0 1 $R2
    ${If} $R1 == '"'
    ${OrIf} $R1 == "*"
    ${OrIf} $R1 == "?"
    ${OrIf} $R1 == "<"
    ${OrIf} $R1 == ">"
    ${OrIf} $R1 == "|"
    ${OrIf} $R1 == ":"
      Pop $R1
      Goto done
    ${EndIf}
    Pop $R1
    IntOp $R2 $R2 + 1
  ${Loop}

  ; Nunca instala diretamente em pastas raízes do usuário ou do sistema.
  StrCmp $R0 "$LOCALAPPDATA" done
  StrCmp $R0 "$APPDATA" done
  StrCmp $R0 "$PROFILE" done
  StrCmp $R0 "$WINDIR" done
  StrCmp $R0 "$SYSDIR" done
  StrCmp $R0 "$PROGRAMFILES" done
  StrCmp $R0 "$PROGRAMFILES64" done
  StrCmp $R0 "$TEMP" done
  StrCmp $R0 "$DESKTOP" done
  StrCmp $R0 "$DOCUMENTS" done

  StrCpy $R3 "1"
done:
  StrCpy $R0 $R3
  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

; Retorna "1" se /D= foi informado explicitamente na linha de comando.
Function HasExplicitDirArg
  Push $R0
  Push $R1
  Push $R2
  Push $R3
  StrCpy $R0 "0"
  StrLen $R1 $CMDLINE
  StrCpy $R2 0
  ${DoWhile} $R2 < $R1
    StrCpy $R3 $CMDLINE 4 $R2
    StrCmp $R3 " /D=" found
    IntOp $R2 $R2 + 1
  ${Loop}
  Goto finish
found:
  StrCpy $R0 "1"
finish:
  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

; Tenta resolver um diretório de instalação válido a partir de uma chave de registro (caminho direto).
!macro TryRegInstallDir ROOT SUBKEY VALUE
  ${If} $R5 == ""
    ReadRegStr $R4 ${ROOT} "${SUBKEY}" "${VALUE}"
    ${If} $R4 != ""
      Push $R4
      Call NormalizePath
      Pop $R4
      Push $R4
      Call IsValidInstallDir
      Pop $R6
      ${If} $R6 == "1"
        StrCpy $R5 $R4
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

; Tenta resolver um diretório de instalação válido a partir de UninstallString ou DisplayIcon.
!macro TryRegExeDir ROOT SUBKEY VALUE
  ${If} $R5 == ""
    ReadRegStr $R4 ${ROOT} "${SUBKEY}" "${VALUE}"
    ${If} $R4 != ""
      Push $R4
      Call ExtractDirFromRegValue
      Pop $R4
      Push $R4
      Call IsValidInstallDir
      Pop $R6
      ${If} $R6 == "1"
        StrCpy $R5 $R4
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend

; Encerra processos do app/backend por nome Unicode e por caminho dentro de $INSTDIR.
Function StopRunningProcesses
  Push $R0
  System::Call 'Kernel32::SetEnvironmentVariable(t "OMEGA_INSTALL_DIR", t "$INSTDIR")'
  nsExec::Exec `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$$d = ($$env:OMEGA_INSTALL_DIR.TrimEnd([char]92) + [char]92); $$n = @(([char]0x00D4 + 'mega Notes'), 'omega-notes', 'omega-notes-backend'); function Get-Targets { Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $$_.ProcessId -ne $$PID -and (($$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$d, [System.StringComparison]::OrdinalIgnoreCase)) -or ($$_.Name -and ($$n -contains [System.IO.Path]::GetFileNameWithoutExtension($$_.Name)))) } }; for ($$i = 0; $$i -lt 16; $$i++) { $$p = @(Get-Targets); if ($$p.Count -eq 0) { break }; if ($$i -eq 0) { foreach ($$x in $$p) { $$g = Get-Process -Id $$x.ProcessId -ErrorAction SilentlyContinue; if ($$g) { $$null = $$g.CloseMainWindow() } } } elseif ($$i -ge 4) { foreach ($$x in $$p) { Stop-Process -Id $$x.ProcessId -Force -ErrorAction SilentlyContinue } }; Start-Sleep -Milliseconds 500 }"`
  Pop $R0
  nsExec::Exec 'taskkill /IM "omega-notes.exe" /T /F'
  Pop $R0
  nsExec::Exec 'taskkill /IM "omega-notes-backend.exe" /T /F'
  Pop $R0
  Pop $R0
FunctionEnd

; Move arquivo ou diretório com limpeza de atributos somente-leitura e retentativas.
; Stack: Push src ; Push dst ; Call RenameWithRetry ; Pop result ("1" ou "0")
Function RenameWithRetry
  Exch $R0 ; dst
  Exch
  Exch $R1 ; src
  Push $R2
  StrCpy $R2 0
  ${Do}
    SetFileAttributes "$R1" NORMAL
    ClearErrors
    Rename "$R1" "$R0"
    ${IfNot} ${Errors}
      Pop $R2
      Pop $R1
      Pop $R0
      Push "1"
      Return
    ${EndIf}
    Sleep 400
    IntOp $R2 $R2 + 1
  ${LoopWhile} $R2 < 6
  Pop $R2
  Pop $R1
  Pop $R0
  Push "0"
FunctionEnd

; Move todos os arquivos que casam com PATTERN na raiz de SRC_DIR para DST_DIR.
; Pula diretórios e "." / "..". Em erro, salta para FAIL_LABEL.
!macro MoveRootFilesByPattern SRC_DIR PATTERN DST_DIR FAIL_LABEL
  ${Do}
    StrCpy $R7 ""
    FindFirst $R4 $R5 "${SRC_DIR}\${PATTERN}"
    ${DoWhile} $R5 != ""
      ${If} $R5 != "."
      ${AndIf} $R5 != ".."
      ${AndIfNot} ${FileExists} "${SRC_DIR}\$R5\*.*"
        StrCpy $R7 $R5
        ${ExitDo}
      ${EndIf}
      FindNext $R4 $R5
    ${Loop}
    FindClose $R4
    ${If} $R7 == ""
      ${ExitDo}
    ${EndIf}
    Push "${SRC_DIR}\$R7"
    Push "${DST_DIR}\$R7"
    Call RenameWithRetry
    Pop $R6
    ${If} $R6 != "1"
      Goto ${FAIL_LABEL}
    ${EndIf}
  ${Loop}
!macroend

; Restaura todos os arquivos e diretórios movidos para $BackupOld de volta para $INSTDIR.
Function RestoreBackup
  Push $R0
  Push $R1

  ${If} ${FileExists} "$BackupOld\*.*"
    ${If} ${FileExists} "$BackupOld\bin\*.*"
      RMDir /r "$INSTDIR\bin"
      Rename "$BackupOld\bin" "$INSTDIR\bin"
    ${EndIf}
    ${If} ${FileExists} "$BackupOld\Resources\*.*"
      RMDir /r "$INSTDIR\Resources"
      Rename "$BackupOld\Resources" "$INSTDIR\Resources"
    ${EndIf}

    FindFirst $R0 $R1 "$BackupOld\*.*"
    ${DoWhile} $R1 != ""
      ${If} $R1 != "."
      ${AndIf} $R1 != ".."
      ${AndIfNot} ${FileExists} "$BackupOld\$R1\*.*"
        Delete "$INSTDIR\$R1"
        Rename "$BackupOld\$R1" "$INSTDIR\$R1"
      ${EndIf}
      FindNext $R0 $R1
    ${Loop}
    FindClose $R0
  ${EndIf}

  Pop $R1
  Pop $R0
FunctionEnd

Function .onInit
  StrCpy $IsPassive "0"
  StrCpy $ShouldRelaunch "0"
  StrCpy $InstallSucceeded "0"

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
  ; /S é tratado nativamente pelo NSIS; /P mantém a janela de progresso visível com auto-close.
  ; /D=<pasta> também é nativo e define $INSTDIR.

  ; Normaliza $INSTDIR atual (pode vir de /D= ou InstallDirRegKey com aspas/barras).
  Push $INSTDIR
  Call NormalizePath
  Pop $INSTDIR

  Call HasExplicitDirArg
  Pop $R7

  ${If} $R7 == "1"
    Push $INSTDIR
    Call IsValidInstallDir
    Pop $R6
    ${If} $R6 != "1"
      StrCpy $INSTDIR "$LOCALAPPDATA\Ômega Notes"
    ${EndIf}
  ${Else}
    StrCpy $R2 "$LOCALAPPDATA\Ômega Notes"
    StrCpy $R5 ""

    ; Se InstallDirRegKey já retornou um diretório personalizado válido, mantém.
    Push $INSTDIR
    Call IsValidInstallDir
    Pop $R6
    ${If} $R6 == "1"
    ${AndIf} $INSTDIR != $R2
      StrCpy $R5 $INSTDIR
    ${EndIf}

    ; Procura instalação anterior do Electrobun ou do Tauri normalizando aspas.
    !insertmacro TryRegInstallDir HKCU "Software\Ômega Notes" "InstallDir"
    !insertmacro TryRegInstallDir HKCU "Software\Ômega Notes" ""
    !insertmacro TryRegInstallDir HKCU "Software\com.omegastudy.app\Ômega Notes" ""
    !insertmacro TryRegInstallDir HKCU "Software\omegastudy\Ômega Notes" ""
    !insertmacro TryRegInstallDir HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "InstallLocation"
    !insertmacro TryRegExeDir HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "UninstallString"
    !insertmacro TryRegExeDir HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes" "DisplayIcon"

    ${If} $R5 != ""
      StrCpy $INSTDIR $R5
    ${Else}
      StrCpy $INSTDIR $R2
    ${EndIf}
  ${EndIf}
FunctionEnd

Function CheckWebView2
  StrCpy $WebView2Installed "0"
  ReadRegStr $R0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $R0 != ""
    StrCpy $WebView2Installed "1"
  ${Else}
    ReadRegStr $R0 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
    ${If} $R0 != ""
      StrCpy $WebView2Installed "1"
    ${EndIf}
  ${EndIf}
  ${If} $WebView2Installed != "1"
    ${If} $IsPassive == "1"
      nsExec::Exec 'cmd /c start "" "https://go.microsoft.com/fwlink/p/?LinkId=2124703"'
      Pop $0
    ${ElseIfNot} ${Silent}
      MessageBox MB_OK|MB_ICONINFORMATION "O Microsoft Edge WebView2 Runtime é necessário. Baixe em https://go.microsoft.com/fwlink/p/?LinkId=2124703."
    ${EndIf}
  ${EndIf}
FunctionEnd

!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"

Section "Ômega Notes" SecMain
  ${If} $IsPassive == "1"
    SetAutoClose true
  ${EndIf}

  Call CheckWebView2

  DetailPrint "Encerrando instâncias em execução do Ômega Notes..."
  Call StopRunningProcesses

  StrCpy $StageNew "$INSTDIR\.staging-new"
  StrCpy $BackupOld "$INSTDIR\.backup-old"

  ; Garante o diretório alvo e limpa restos de tentativas anteriores antes de extrair.
  CreateDirectory "$INSTDIR"
  RMDir /r "$StageNew"
  RMDir /r "$BackupOld"

  ; 1. Extrai todos os arquivos novos em uma pasta temporária de staging sem tocar na versão atual.
  DetailPrint "Extraindo novos arquivos..."
  ClearErrors
  SetOutPath "$StageNew"
  IfErrors stage_extract_failed
  SetOverwrite on
  File /r "${STAGE_DIR}\*.*"
  IfErrors stage_extract_failed
  ; Libera o handle de diretório atual em $StageNew antes de renomear/remover.
  SetOutPath "$INSTDIR"

  ; 2. Valida o payload extraído (launcher e backend) antes de remover ou mover arquivos antigos.
  DetailPrint "Validando arquivos extraídos..."
  ${IfNot} ${FileExists} "$StageNew\${LAUNCHER_REL}"
    Goto stage_validate_failed
  ${EndIf}
  ${IfNot} ${FileExists} "$StageNew\Resources\app\bin\omega-notes-backend.exe"
    Goto stage_validate_failed
  ${EndIf}
  ${IfNot} ${FileExists} "$StageNew\Resources\app\bin\VCRUNTIME140.dll"
    Goto stage_validate_failed
  ${EndIf}

  ; 3. Move arquivos antigos do Tauri/Electrobun para backup (sem tocar em Documentos nem WebView2).
  DetailPrint "Preparando substituição segura da instalação anterior..."
  CreateDirectory "$BackupOld"
  ${If} ${FileExists} "$INSTDIR\bin\*.*"
    Push "$INSTDIR\bin"
    Push "$BackupOld\bin"
    Call RenameWithRetry
    Pop $R6
    ${If} $R6 != "1"
      Goto rollback_install
    ${EndIf}
  ${EndIf}
  ${If} ${FileExists} "$INSTDIR\Resources\*.*"
    Push "$INSTDIR\Resources"
    Push "$BackupOld\Resources"
    Call RenameWithRetry
    Pop $R6
    ${If} $R6 != "1"
      Goto rollback_install
    ${EndIf}
  ${EndIf}
  RMDir /r "$INSTDIR\extracted"

  !insertmacro MoveRootFilesByPattern "$INSTDIR" "*.exe" "$BackupOld" rollback_install
  !insertmacro MoveRootFilesByPattern "$INSTDIR" "*.dll" "$BackupOld" rollback_install
  !insertmacro MoveRootFilesByPattern "$INSTDIR" "*.pak" "$BackupOld" rollback_install
  !insertmacro MoveRootFilesByPattern "$INSTDIR" "*.bin" "$BackupOld" rollback_install
  !insertmacro MoveRootFilesByPattern "$INSTDIR" "LICENSE" "$BackupOld" rollback_install
  !insertmacro MoveRootFilesByPattern "$INSTDIR" "LICENSES.chromium.html" "$BackupOld" rollback_install
  !insertmacro MoveRootFilesByPattern "$INSTDIR" "version" "$BackupOld" rollback_install

  ; 4. Promove o payload validado do staging para $INSTDIR.
  DetailPrint "Aplicando novos arquivos..."
  ${If} ${FileExists} "$StageNew\bin\*.*"
    Push "$StageNew\bin"
    Push "$INSTDIR\bin"
    Call RenameWithRetry
    Pop $R6
    ${If} $R6 != "1"
      Goto rollback_install
    ${EndIf}
  ${EndIf}
  ${If} ${FileExists} "$StageNew\Resources\*.*"
    Push "$StageNew\Resources"
    Push "$INSTDIR\Resources"
    Call RenameWithRetry
    Pop $R6
    ${If} $R6 != "1"
      Goto rollback_install
    ${EndIf}
  ${EndIf}
  !insertmacro MoveRootFilesByPattern "$StageNew" "*.*" "$INSTDIR" rollback_install

  ; 5. Confirma que launcher e backend estão no destino final antes de atualizar registro e atalhos.
  ${IfNot} ${FileExists} "$INSTDIR\${LAUNCHER_REL}"
    Goto rollback_install
  ${EndIf}
  ${IfNot} ${FileExists} "$INSTDIR\Resources\app\bin\omega-notes-backend.exe"
    Goto rollback_install
  ${EndIf}
  ${IfNot} ${FileExists} "$INSTDIR\Resources\app\bin\VCRUNTIME140.dll"
    Goto rollback_install
  ${EndIf}

  ; 6. Remove temporários e grava desinstalador, registro e atalhos.
  SetOutPath "$INSTDIR"
  RMDir /r "$StageNew"
  System::Call 'Kernel32::SetEnvironmentVariable(t "OMEGA_BACKUP_DIR", t "$BackupOld")'
  nsExec::Exec `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "if (Test-Path -LiteralPath $$env:OMEGA_BACKUP_DIR) { Get-ChildItem -LiteralPath $$env:OMEGA_BACKUP_DIR -Recurse -Force -ErrorAction SilentlyContinue | ForEach-Object { $$_.Attributes = 'Normal' }; Remove-Item -LiteralPath $$env:OMEGA_BACKUP_DIR -Recurse -Force -ErrorAction SilentlyContinue }"`
  Pop $0
  RMDir /r "$BackupOld"

  WriteRegStr HKCU "Software\Ômega Notes" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Ômega Notes" "" "$INSTDIR"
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

  StrCpy $InstallSucceeded "1"
  Goto install_done

stage_extract_failed:
  SetOutPath "$TEMP"
  RMDir /r "$StageNew"
  Abort "Não foi possível extrair os arquivos da atualização em $INSTDIR. A instalação anterior foi preservada."

stage_validate_failed:
  SetOutPath "$TEMP"
  RMDir /r "$StageNew"
  Abort "Os arquivos extraídos estão incompletos. A instalação anterior foi preservada."

rollback_install:
  DetailPrint "Falha ao substituir arquivos. Restaurando versão anterior..."
  SetOutPath "$TEMP"
  Call RestoreBackup
  RMDir /r "$StageNew"
  RMDir /r "$BackupOld"
  Abort "Não foi possível substituir os arquivos em $INSTDIR. A versão anterior foi restaurada."

install_done:
SectionEnd

Function .onInstSuccess
  ${If} $ShouldRelaunch == "1"
  ${AndIf} $InstallSucceeded == "1"
  ${AndIf} ${FileExists} "$INSTDIR\${LAUNCHER_REL}"
    ExecShell "" "$INSTDIR\${LAUNCHER_REL}" SW_SHOWNORMAL
  ${EndIf}
FunctionEnd

Section "Uninstall"
  System::Call 'Kernel32::SetEnvironmentVariable(t "OMEGA_INSTALL_DIR", t "$INSTDIR")'
  nsExec::Exec `powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command "$$d = ($$env:OMEGA_INSTALL_DIR.TrimEnd([char]92) + [char]92); Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $$_.ProcessId -ne $$PID -and $$_.ExecutablePath -and $$_.ExecutablePath.StartsWith($$d, [System.StringComparison]::OrdinalIgnoreCase) } | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force -ErrorAction SilentlyContinue }"`
  Pop $0
  Delete "$SMPROGRAMS\Ômega Notes.lnk"
  Delete "$DESKTOP\Ômega Notes.lnk"
  SetOutPath "$TEMP"
  RMDir /r "$INSTDIR\bin"
  RMDir /r "$INSTDIR\Resources"
  RMDir /r "$INSTDIR\extracted"
  RMDir /r "$INSTDIR\.staging-new"
  RMDir /r "$INSTDIR\.backup-old"
  Delete "$INSTDIR\*.exe"
  Delete "$INSTDIR\*.dll"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes"
  DeleteRegKey HKCU "Software\Ômega Notes"
  DeleteRegKey HKCU "Software\com.omegastudy.app\Ômega Notes"
  DeleteRegKey HKCU "Software\omegastudy\Ômega Notes"
SectionEnd
