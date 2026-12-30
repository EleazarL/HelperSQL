; HelperSQL NSIS Installer Hardening
; Protects the active file-extraction phase (MUI_PAGE_INSTFILES) from accidental
; cancellation, window closing ([X] / Alt+F4), or premature OS shutdown so users
; cannot leave a half-written/corrupted installation on disk.

!macro customPageAfterChangeDir
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW HelperSqlLockInstFiles
  Function HelperSqlLockInstFiles
    !define /ifndef SYSTYPE_PTR p
    ; Disable the Cancel button (control ID 2) while files are being installed
    GetDlgItem $0 $HWNDPARENT 2
    EnableWindow $0 0

    ; Disable window Close [X] & Alt+F4 (SC_CLOSE = 0xF060, MF_BYCOMMAND|MF_GRAYED = 0x00000001)
    StrCpy $1 $HWNDPARENT
    System::Call 'user32::GetSystemMenu(${SYSTYPE_PTR}r1, i 0) ${SYSTYPE_PTR}.r0'
    System::Call 'user32::EnableMenuItem(${SYSTYPE_PTR}r0, i 0xF060, i 0x00000001) i.r2'

    ; Inform Windows not to shut down mid-install
    System::Call 'user32::ShutdownBlockReasonCreate(${SYSTYPE_PTR}r1, w "Instalando HelperSQL — espera unos segundos para evitar archivos corruptos.")'
  FunctionEnd
!macroend

!macro customInstall
  ; Restore window Close [X] and clear Windows shutdown block once files are safely written
  ${IfNot} ${Silent}
    !define /ifndef SYSTYPE_PTR p
    StrCpy $1 $HWNDPARENT
    System::Call 'user32::GetSystemMenu(${SYSTYPE_PTR}r1, i 0) ${SYSTYPE_PTR}.r0'
    System::Call 'user32::EnableMenuItem(${SYSTYPE_PTR}r0, i 0xF060, i 0x00000000) i.r2'
    System::Call 'user32::ShutdownBlockReasonDestroy(${SYSTYPE_PTR}r1)'
  ${EndIf}
!macroend
