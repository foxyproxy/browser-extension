# Install the FoxyProxy Xray native messaging host on Windows (per user).
#
#   powershell -ExecutionPolicy Bypass -File install.ps1
#   powershell -ExecutionPolicy Bypass -File install.ps1 -Xray C:\xray\xray.exe -ExtensionId <id>
#   powershell -ExecutionPolicy Bypass -File install.ps1 -Uninstall
param(
  [string]$Xray = '',
  [string[]]$ExtensionId = @(),
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$Name = 'foxyproxy.xray'
$Dir = $PSScriptRoot
$Bat = Join-Path $Dir 'foxyproxy_xray.bat'

# Chrome Web Store: FoxyProxy Standard & Basic
$ChromeIds = @('gcknhkkoolaabfmlnjonogaaifnjlfnp', 'dookpfaalaaappcdneeahomimbllocnb') + $ExtensionId
$FirefoxId = 'foxyproxy@eric.h.jung'

$ChromiumKeys = @(
  'HKCU:\Software\Google\Chrome\NativeMessagingHosts',
  'HKCU:\Software\Chromium\NativeMessagingHosts',
  'HKCU:\Software\BraveSoftware\Brave-Browser\NativeMessagingHosts',
  'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts',
  'HKCU:\Software\Vivaldi\NativeMessagingHosts'
)
$FirefoxKey = 'HKCU:\Software\Mozilla\NativeMessagingHosts'

$ChromeManifest = Join-Path $Dir "$Name.chrome.json"
$FirefoxManifest = Join-Path $Dir "$Name.firefox.json"

if ($Uninstall) {
  foreach ($k in $ChromiumKeys + $FirefoxKey) {
    if (Test-Path "$k\$Name") { Remove-Item "$k\$Name" -Force; Write-Host "removed: $k\$Name" }
  }
  Remove-Item $ChromeManifest, $FirefoxManifest, (Join-Path $Dir 'foxyproxy_xray.json') -ErrorAction SilentlyContinue
  exit 0
}

@{
  name = $Name
  description = 'FoxyProxy VLESS/VMess via Xray-core'
  path = $Bat
  type = 'stdio'
  allowed_origins = @($ChromeIds | ForEach-Object { "chrome-extension://$_/" })
} | ConvertTo-Json | ForEach-Object { [IO.File]::WriteAllText($ChromeManifest, $_) }

@{
  name = $Name
  description = 'FoxyProxy VLESS/VMess via Xray-core'
  path = $Bat
  type = 'stdio'
  allowed_extensions = @($FirefoxId)
} | ConvertTo-Json | ForEach-Object { [IO.File]::WriteAllText($FirefoxManifest, $_) }

foreach ($k in $ChromiumKeys) {
  New-Item -Path "$k\$Name" -Force | Out-Null
  Set-ItemProperty -Path "$k\$Name" -Name '(default)' -Value $ChromeManifest
  Write-Host "installed: $k\$Name"
}
New-Item -Path "$FirefoxKey\$Name" -Force | Out-Null
Set-ItemProperty -Path "$FirefoxKey\$Name" -Name '(default)' -Value $FirefoxManifest
Write-Host "installed: $FirefoxKey\$Name"

if (-not $Xray) { $Xray = (Get-Command xray -ErrorAction SilentlyContinue).Source }
if ($Xray) {
  [IO.File]::WriteAllText((Join-Path $Dir 'foxyproxy_xray.json'), (@{ xray = $Xray } | ConvertTo-Json))
  Write-Host "xray: $Xray"
} else {
  Write-Warning 'xray.exe not found; install Xray-core (https://github.com/XTLS/Xray-core) and re-run with -Xray C:\path\to\xray.exe, or put xray.exe next to this script'
}
Write-Host 'done, restart the browser'
