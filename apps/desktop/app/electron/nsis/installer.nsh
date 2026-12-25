!include "LogicLib.nsh"
!include "FileFunc.nsh"

; Reaproveita a chave de instalação e a entrada de desinstalação das versões
; anteriores (Tauri/instalações anteriores) para evitar entradas duplicadas em Aplicativos.
!define INSTALL_REGISTRY_KEY "Software\Ômega Notes"
!define UNINSTALL_REGISTRY_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Ômega Notes"

!ifndef APP_FILENAME
  !define APP_FILENAME "omega-notes"
!endif

!macro customUnInstall
  DeleteRegKey HKCU "Software\com.omegastudy.app\Ômega Notes"
  DeleteRegKey /ifempty HKCU "Software\com.omegastudy.app"
  DeleteRegKey HKCU "Software\omegastudy\Ômega Notes"
  DeleteRegKey /ifempty HKCU "Software\omegastudy"
!macroend

!ifndef BUILD_UNINSTALLER
Var /GLOBAL OmegaLegacyTransition

!macro customInit
  Call OmegaResolveLegacyInstall
!macroend

!macro customInstall
  Call OmegaCleanupLegacyFiles
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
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
; Para caminhos sem aspas, remove flags (" /S") e apenas o sufixo final ",<índice>"
; para não truncar nomes de usuário que contenham vírgula (ex.: "Smith, Jane").
Function OmegaExtractDirFromRegValue
  Exch $R0
  Push $R1
  Push $R2
  Push $R3
  Push $R4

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
    ; Remove argumentos (" /...") se presentes.
    StrCpy $R2 0
    StrLen $R3 $R0
    ${DoWhile} $R2 < $R3
      StrCpy $R1 $R0 2 $R2
      ${If} $R1 == " /"
        StrCpy $R0 $R0 $R2
        ${ExitDo}
      ${EndIf}
      IntOp $R2 $R2 + 1
    ${Loop}

    ; Remove sufixo de índice de ícone apenas no final (",0", ",-101").
    StrLen $R3 $R0
    StrCpy $R2 $R3
    StrCpy $R4 "1"
    ${DoWhile} $R2 > 0
      IntOp $R2 $R2 - 1
      StrCpy $R1 $R0 1 $R2
      ${If} $R1 == ","
        ${If} $R4 == "1"
          StrCpy $R0 $R0 $R2
        ${EndIf}
        ${ExitDo}
      ${EndIf}
      ${If} $R1 == "\"
        ${ExitDo}
      ${EndIf}
      ${If} $R1 != "-"
      ${AndIf} $R1 != "0"
      ${AndIf} $R1 != "1"
      ${AndIf} $R1 != "2"
      ${AndIf} $R1 != "3"
      ${AndIf} $R1 != "4"
      ${AndIf} $R1 != "5"
      ${AndIf} $R1 != "6"
      ${AndIf} $R1 != "7"
      ${AndIf} $R1 != "8"
      ${AndIf} $R1 != "9"
        StrCpy $R4 "0"
        ${ExitDo}
      ${EndIf}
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

  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  Exch $R0
FunctionEnd

; Valida se um caminho é absoluto, seguro (sem travessia ou metacaracteres PowerShell)
; e não aponta para diretórios críticos do usuário ou do sistema.
Function OmegaIsValidInstallDir
  Exch $R0
  Push $R1
  Push $R2
  Push $R3
  Push $R4
  Push $R5
  StrCpy $R3 "0"

  StrLen $R2 $R0
  ${If} $R2 < 4
    Goto omega_valid_done
  ${EndIf}

  ; Exige letra de unidade ASCII [A-Za-z] seguida de ":\" (comparação NSIS é case-insensitive)
  StrCpy $R1 $R0 1 0
  StrCpy $R5 "0"
  ${If} $R1 == "A"
  ${OrIf} $R1 == "B"
  ${OrIf} $R1 == "C"
  ${OrIf} $R1 == "D"
  ${OrIf} $R1 == "E"
  ${OrIf} $R1 == "F"
  ${OrIf} $R1 == "G"
  ${OrIf} $R1 == "H"
  ${OrIf} $R1 == "I"
  ${OrIf} $R1 == "J"
  ${OrIf} $R1 == "K"
  ${OrIf} $R1 == "L"
  ${OrIf} $R1 == "M"
  ${OrIf} $R1 == "N"
  ${OrIf} $R1 == "O"
  ${OrIf} $R1 == "P"
  ${OrIf} $R1 == "Q"
  ${OrIf} $R1 == "R"
  ${OrIf} $R1 == "S"
  ${OrIf} $R1 == "T"
  ${OrIf} $R1 == "U"
  ${OrIf} $R1 == "V"
  ${OrIf} $R1 == "W"
  ${OrIf} $R1 == "X"
  ${OrIf} $R1 == "Y"
  ${OrIf} $R1 == "Z"
    StrCpy $R5 "1"
  ${EndIf}
  ${If} $R5 != "1"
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

  ; Bloqueia metacaracteres inválidos, aspas simples/backticks/$ (injeção PowerShell) e "/".
  StrCpy $R2 3
  StrLen $R1 $R0
  ${DoWhile} $R2 < $R1
    StrCpy $R4 $R0 1 $R2
    ${If} $R4 == "$\""
    ${OrIf} $R4 == "$\'"
    ${OrIf} $R4 == "$\`"
    ${OrIf} $R4 == "$$"
    ${OrIf} $R4 == "/"
    ${OrIf} $R4 == ";"
    ${OrIf} $R4 == "&"
    ${OrIf} $R4 == "*"
    ${OrIf} $R4 == "?"
    ${OrIf} $R4 == "<"
    ${OrIf} $R4 == ">"
    ${OrIf} $R4 == "|"
    ${OrIf} $R4 == ":"
    ${OrIf} $R4 == "$\r"
    ${OrIf} $R4 == "$\n"
    ${OrIf} $R4 == "$\t"
      Goto omega_valid_done
    ${EndIf}

    ; Rejeita barras duplas ("\\") e segmentos de travessia ("\..\", "\..", "\.\", "\.").
    ${If} $R4 == "\"
      IntOp $R5 $R2 + 1
      StrCpy $R4 $R0 1 $R5
      ${If} $R4 == "\"
        Goto omega_valid_done
      ${EndIf}
      StrCpy $R4 $R0 2 $R5
      ${If} $R4 == ".."
        IntOp $R5 $R2 + 3
        ${If} $R5 == $R1
          Goto omega_valid_done
        ${EndIf}
        StrCpy $R4 $R0 1 $R5
        ${If} $R4 == "\"
          Goto omega_valid_done
        ${EndIf}
      ${EndIf}
      StrCpy $R4 $R0 1 $R5
      ${If} $R4 == "."
        IntOp $R5 $R2 + 2
        ${If} $R5 == $R1
          Goto omega_valid_done
        ${EndIf}
        StrCpy $R4 $R0 1 $R5
        ${If} $R4 == "\"
          Goto omega_valid_done
        ${EndIf}
      ${EndIf}
    ${EndIf}

    IntOp $R2 $R2 + 1
  ${Loop}

  ; Rejeita também "C:\..", "C:\..\...", "C:\." e "C:\.\..." começando no índice 3.
  StrCpy $R4 $R0 2 3
  ${If} $R4 == ".."
    ${If} $R1 == 5
      Goto omega_valid_done
    ${EndIf}
    StrCpy $R4 $R0 1 5
    ${If} $R4 == "\"
      Goto omega_valid_done
    ${EndIf}
  ${EndIf}
  StrCpy $R4 $R0 1 3
  ${If} $R4 == "."
    ${If} $R1 == 4
      Goto omega_valid_done
    ${EndIf}
    StrCpy $R4 $R0 1 4
    ${If} $R4 == "\"
      Goto omega_valid_done
    ${EndIf}
  ${EndIf}

  Push $R0
  Call OmegaNormalizePath
  Pop $R4

  StrLen $R2 $R4
  ${If} $R2 < 4
    Goto omega_valid_done
  ${EndIf}

  ${GetParent} "$PROFILE" $R5

  StrCmp $R4 "$LOCALAPPDATA" omega_valid_done
  StrCmp $R4 "$APPDATA" omega_valid_done
  StrCmp $R4 "$PROFILE" omega_valid_done
  StrCmp $R4 "$R5" omega_valid_done
  StrCmp $R4 "$WINDIR" omega_valid_done
  StrCmp $R4 "$SYSDIR" omega_valid_done
  StrCmp $R4 "$PROGRAMFILES" omega_valid_done
  StrCmp $R4 "$PROGRAMFILES64" omega_valid_done
  StrCmp $R4 "$TEMP" omega_valid_done
  StrCmp $R4 "$DESKTOP" omega_valid_done
  StrCmp $R4 "$DOCUMENTS" omega_valid_done

  StrCpy $R3 "1"
omega_valid_done:
  StrCpy $R0 $R3
  Pop $R5
  Pop $R4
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
    StrCmp $R3 " /D=" omega_has_d_found
    IntOp $R2 $R2 + 1
  ${Loop}
  Goto omega_has_d_done
omega_has_d_found:
  StrCpy $R0 "1"
omega_has_d_done:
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
  ; em Software\Ômega Notes; versões antigas (Tauri/Electrobun) não têm KeepShortcuts.
  ReadRegStr $R0 HKCU "${INSTALL_REGISTRY_KEY}" "KeepShortcuts"
  ReadRegStr $R1 HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
  ${If} $R0 != ""
  ${AndIf} $R1 != ""
    Goto omega_resolve_normalize
  ${EndIf}

  ; Se /D= foi passado explicitamente, respeita o destino do usuário e só marca transição
  ; se realmente existirem binários legados na pasta alvo.
  Call OmegaHasExplicitDirArg
  Pop $R2
  ${If} $R2 == "1"
    Goto omega_check_legacy_files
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
    StrCpy $OmegaLegacyTransition "1"
  ${Else}
    ; Instalação limpa: usa o diretório padrão do Ômega Notes sem rodar limpeza legada.
    StrCpy $INSTDIR "$LOCALAPPDATA\Ômega Notes"
  ${EndIf}
  Goto omega_resolve_normalize

omega_check_legacy_files:
  Push $INSTDIR
  Call OmegaNormalizePath
  Pop $R0
  ${If} ${FileExists} "$R0\Ômega Notes.exe"
  ${OrIf} ${FileExists} "$R0\WebView2Loader.dll"
    StrCpy $OmegaLegacyTransition "1"
  ${EndIf}

omega_resolve_normalize:
  Push $INSTDIR
  Call OmegaNormalizePath
  Pop $INSTDIR

  ; Valida $INSTDIR em TODOS os caminhos (evita bypass por registro corrompido).
  Push $INSTDIR
  Call OmegaIsValidInstallDir
  Pop $R1
  ${If} $R1 != "1"
    StrCpy $INSTDIR "$LOCALAPPDATA\Ômega Notes"
  ${EndIf}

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
