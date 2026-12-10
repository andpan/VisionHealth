; Localized display name hooks for Windows NSIS installer:
; - Simplified Chinese (2052) / Traditional Chinese (1028): display as "舒目"
; - All other languages: keep default "VisionHealth"

!define ZH_APP_NAME "舒目"

!macro RenameShortcutIfChinese SHORTCUT_DIR
  ${If} $LANGUAGE == 2052
  ${OrIf} $LANGUAGE == 1028
    IfFileExists "${SHORTCUT_DIR}\${PRODUCTNAME}.lnk" 0 +4
      IfFileExists "${SHORTCUT_DIR}\${ZH_APP_NAME}.lnk" 0 +2
        Delete "${SHORTCUT_DIR}\${ZH_APP_NAME}.lnk"
      Rename "${SHORTCUT_DIR}\${PRODUCTNAME}.lnk" "${SHORTCUT_DIR}\${ZH_APP_NAME}.lnk"
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREFINISHPAGE
  !undef MUI_FINISHPAGE_SHOWREADME_FUNCTION
  !define MUI_FINISHPAGE_SHOWREADME_FUNCTION CreateLocalizedDesktopShortcut
  Function CreateLocalizedDesktopShortcut
    Call CreateOrUpdateDesktopShortcut
    !insertmacro RenameShortcutIfChinese "$DESKTOP"
  FunctionEnd
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} $LANGUAGE == 2052
  ${OrIf} $LANGUAGE == 1028
    ; Localize "Installed Apps / Add or Remove Programs" display name
    WriteRegStr SHCTX "${UNINSTKEY}" "DisplayName" "${ZH_APP_NAME}"

    ; Localize Start Menu shortcut (and clean up any legacy English shortcut on upgrade)
    !insertmacro RenameShortcutIfChinese "$SMPROGRAMS"

    ; Localize Desktop shortcut if already created (silent/passive install or upgrade)
    !insertmacro RenameShortcutIfChinese "$DESKTOP"
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    !insertmacro IsShortcutTarget "$SMPROGRAMS\${ZH_APP_NAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $ShortcutTargetMatches
    ${If} $ShortcutTargetMatches = 1
      !insertmacro UnpinShortcut "$SMPROGRAMS\${ZH_APP_NAME}.lnk"
      Delete "$SMPROGRAMS\${ZH_APP_NAME}.lnk"
    ${EndIf}

    !insertmacro IsShortcutTarget "$DESKTOP\${ZH_APP_NAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $ShortcutTargetMatches
    ${If} $ShortcutTargetMatches = 1
      !insertmacro UnpinShortcut "$DESKTOP\${ZH_APP_NAME}.lnk"
      Delete "$DESKTOP\${ZH_APP_NAME}.lnk"
    ${EndIf}
  ${EndIf}
!macroend
