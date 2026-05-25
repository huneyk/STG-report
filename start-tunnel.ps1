# 로컬 uvicorn(8000)을 임시 공개 URL로 노출 (PC 켜져 있을 때만 동작)
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$cf = Join-Path $here "cloudflared.exe"
if (-not (Test-Path $cf)) {
  Write-Host "cloudflared 다운로드 중..."
  Invoke-WebRequest -Uri "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe" -OutFile $cf -UseBasicParsing
}
Write-Host "임시 공개 URL 생성 중... (종료: Ctrl+C)"
& $cf tunnel --url http://127.0.0.1:8000
