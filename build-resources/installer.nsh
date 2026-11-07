!macro customInstall
  # Per-user silent upgrades can relaunch directly even when Explorer is unavailable.
  # Machine-wide installs keep the standard shell launch to drop elevation.
  ${if} ${Silent}
  ${andIf} ${isUpdated}
  ${andIf} ${isForceRun}
  ${andIf} $installMode == "CurrentUser"
    Exec '"$appExe" --updated'
  ${endif}
!macroend
