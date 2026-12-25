!include "LogicLib.nsh"
!include "FileFunc.nsh"

; Reaproveita a chave de instalação e a entrada de desinstalação das versões
; anteriores (Tauri/instalações anteriores) para evitar entradas duplicadas em Aplicativos.
!define INSTALL_REGISTRY_KEY "Software\Ômega Notes"
!define UNINSTALL_REGISTRY_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes"

!macro customUnInstall
  DeleteRegKey HKCU "Software\com.omegastudy.app\Ômega Notes"
  DeleteRegKey HKCU "Software\omegastudy\Ômega Notes"
!macroend

!ifndef BUILD_UNINSTALLER
Var /GLOBAL OmegaLegacyTransition

!macro customInit
  Call OmegaResolveLegacyInstall
!macroend

!macro customInstall
  Call OmegaCleanupLegacyFiles
!macroend

; Normaliza um caminho removendo espaços nas pontas, aspas e barras invertidas finais.
Function OmegaNormalizePath
  Exch $R0
  Push $R1
  Push $R2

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

; Extrai o diretório pai a partir de UninstallString ou DisplayIcon.
Function OmegaExtractDirFromRegValue
  Exch $R0
  Push $R1
  Push $R2
  Push $R3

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
  Call OmegaNormalizePath
  Pop $R0

  ${If} $R0 != ""
    ${GetParent} $R0 $R0
    Push $R0
    Call OmegaNormalizePath
    Pop $R0
  ${EndIf}

  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

; Valida se um caminho é absoluto, seguro e não aponta para diretórios críticos do sistema.
Function OmegaIsValidInstallDir
  Exch $R0
  Push $R1
  Push $R2
  Push $R3
  StrCpy $R3 "0"

  StrLen $R2 $R0
  ${If} $R2 < 4
    Goto omega_valid_done
  ${EndIf}

  StrCpy $R1 $R0 1 1
  ${If} $R1 != ":"
    Goto omega_valid_done
  ${EndIf}
  StrCpy $R1 $R0 1 2
  ${If} $R1 != "\"
    Goto omega_valid_done
  ${EndIf}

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
      Goto omega_valid_done
    ${EndIf}
    Pop $R1
    IntOp $R2 $R2 + 1
  ${Loop}

  StrCmp $R0 "$LOCALAPPDATA" omega_valid_done
  StrCmp $R0 "$APPDATA" omega_valid_done
  StrCmp $R0 "$PROFILE" omega_valid_done
  StrCmp $R0 "$WINDIR" omega_valid_done
  StrCmp $R0 "$SYSDIR" omega_valid_done
  StrCmp $R0 "$PROGRAMFILES" omega_valid_done
  StrCmp $R0 "$PROGRAMFILES64" omega_valid_done
  StrCmp $R0 "$TEMP" omega_valid_done
  StrCmp $R0 "$DESKTOP" omega_valid_done
  StrCmp $R0 "$DOCUMENTS" omega_valid_done

  StrCpy $R3 "1"
omega_valid_done:
  StrCpy $R0 $R3
  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

; Retorna "1" se /D= foi informado explicitamente na linha de comando.
Function OmegaHasExplicitDirArg
  Push $R0
  Push $R1
  Push $R2
  Push $R3
  StrCpy $R0 "0"
  StrLen $R1 $CMDLINE
  StrCpy $R2 0
  ${DoWhile} $R2 < $R1
    StrCpy $R3 $CMDLINE 4 $R2
    StrCmp $R3 " /D=" omega_found_dir_arg
    IntOp $R2 $R2 + 1
  ${Loop}
  Goto omega_has_dir_done
omega_found_dir_arg:
  StrCpy $R0 "1"
omega_has_dir_done:
  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

!macro OmegaAcceptNormalizedDir
  Push $R0
  Call OmegaNormalizePath
  Pop $R0
  ${If} $R3 == ""
    Push $R0
    Call OmegaIsValidInstallDir
    Pop $R1
    ${If} $R1 == "1"
      StrCpy $R3 $R0
    ${EndIf}
  ${EndIf}
!macroend

!macro OmegaAcceptExtractedDir
  ${If} $R3 == ""
    Push $R0
    Call OmegaIsValidInstallDir
    Pop $R1
    ${If} $R1 == "1"
      StrCpy $R3 $R0
    ${EndIf}
  ${EndIf}
!macroend

Function OmegaResolveLegacyInstall
  Push $R0
  Push $R1
  Push $R2
  Push $R3

  StrCpy $OmegaLegacyTransition "0"

  ; Uma instalação já feita pelo electron-builder grava KeepShortcuts e InstallLocation
  ; em Software\Ômega Notes; versões antigas podem ter apenas InstallDir/InstallLocation.
  ReadRegStr $R0 HKCU "${INSTALL_REGISTRY_KEY}" "KeepShortcuts"
  ReadRegStr $R1 HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
  ${If} $R0 != ""
  ${AndIf} $R1 != ""
    Goto omega_resolve_normalize
  ${EndIf}

  StrCpy $OmegaLegacyTransition "1"

  Call OmegaHasExplicitDirArg
  Pop $R0
  ${If} $R0 == "1"
    Goto omega_resolve_normalize
  ${EndIf}

  StrCpy $R3 ""

  ReadRegStr $R0 HKCU "Software\Ômega Notes" "InstallDir"
  !insertmacro OmegaAcceptNormalizedDir

  ${If} $R3 == ""
    ReadRegStr $R0 HKCU "Software\Ômega Notes" "InstallLocation"
    !insertmacro OmegaAcceptNormalizedDir
  ${EndIf}
  ${If} $R3 == ""
    ReadRegStr $R0 HKCU "Software\Ômega Notes" ""
    !insertmacro OmegaAcceptNormalizedDir
  ${EndIf}
  ${If} $R3 == ""
    ReadRegStr $R0 HKCU "Software\com.omegastudy.app\Ômega Notes" ""
    !insertmacro OmegaAcceptNormalizedDir
  ${EndIf}
  ${If} $R3 == ""
    ReadRegStr $R0 HKCU "Software\omegastudy\Ômega Notes" ""
    !insertmacro OmegaAcceptNormalizedDir
  ${EndIf}
  ${If} $R3 == ""
    ReadRegStr $R0 HKCU "${UNINSTALL_REGISTRY_KEY}" "InstallLocation"
    !insertmacro OmegaAcceptNormalizedDir
  ${EndIf}
  ${If} $R3 == ""
    ReadRegStr $R0 HKCU "${UNINSTALL_REGISTRY_KEY}" "UninstallString"
    Push $R0
    Call OmegaExtractDirFromRegValue
    Pop $R0
    !insertmacro OmegaAcceptExtractedDir
  ${EndIf}
  ${If} $R3 == ""
    ReadRegStr $R0 HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayIcon"
    Push $R0
    Call OmegaExtractDirFromRegValue
    Pop $R0
    !insertmacro OmegaAcceptExtractedDir
  ${EndIf}

  ${If} $R3 != ""
    StrCpy $INSTDIR $R3
  ${Else}
    StrCpy $INSTDIR "$LOCALAPPDATA\Ômega Notes"
  ${EndIf}

omega_resolve_normalize:
  Push $INSTDIR
  Call OmegaNormalizePath
  Pop $INSTDIR

  ${If} $OmegaLegacyTransition == "1"
    ; Não executa o desinstalador antigo (Tauri/instalações anteriores): os arquivos legados
    ; são limpos após a cópia e esta entrada passa a apontar para o Electron.
    DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"
  ${EndIf}

  Pop $R3
  Pop $R2
  Pop $R1
  Pop $R0
FunctionEnd

Function OmegaCleanupLegacyFiles
  ${If} $OmegaLegacyTransition != "1"
    Return
  ${EndIf}
  RMDir /r "$INSTDIR\bin"
  RMDir /r "$INSTDIR\Resources\app"
  RMDir /r "$INSTDIR\extracted"
  RMDir /r "$INSTDIR\.staging-new"
  RMDir /r "$INSTDIR\.backup-old"
  SetFileAttributes "$INSTDIR\uninstall.exe" NORMAL
  SetFileAttributes "$INSTDIR\Ômega Notes.exe" NORMAL
  SetFileAttributes "$INSTDIR\WebView2Loader.dll" NORMAL
  SetFileAttributes "$INSTDIR\Resources\app.ico" NORMAL
  ClearErrors
  Delete "$INSTDIR\uninstall.exe"
  Delete "$INSTDIR\Ômega Notes.exe"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\Resources\app.ico"
FunctionEnd
!endif
