# Starts a lightweight local web server so you can open the TOCFL app on your phone over Wi-Fi.
# Zero external dependencies required (uses built-in .NET TcpListener on Windows PowerShell).
param(
  [int]$Port = 8080
)

$root = [System.IO.Path]::GetFullPath($PSScriptRoot)

# Keep bundled lessons synced before starting
$syncScript = Join-Path $root "scripts\sync-lessons.ps1"
if (Test-Path $syncScript) {
  & $syncScript
}

# Detect LAN IPv4 address to show the phone URL
$lanIp = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object {
    $_.IPAddress -notlike "127.*" -and
    $_.IPAddress -notlike "169.254.*" -and
    $_.InterfaceAlias -notmatch "vEthernet|Loopback|WSL"
  } |
  Select-Object -First 1 -ExpandProperty IPAddress)

$mimeTypes = @{
  ".html"        = "text/html; charset=utf-8"
  ".css"         = "text/css; charset=utf-8"
  ".js"          = "application/javascript; charset=utf-8"
  ".json"        = "application/json; charset=utf-8"
  ".webmanifest" = "application/manifest+json; charset=utf-8"
  ".md"          = "text/markdown; charset=utf-8"
  ".txt"         = "text/plain; charset=utf-8"
  ".svg"         = "image/svg+xml"
  ".png"         = "image/png"
  ".ico"         = "image/x-icon"
}

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $Port)
$listener.Start()

Write-Host ""
Write-Host "TOCFL Reading Practice Server" -ForegroundColor Cyan
Write-Host "-----------------------------"
Write-Host ("Desktop URL : http://localhost:" + $Port)
if ($lanIp) {
  Write-Host ("Phone URL   : http://" + $lanIp + ":" + $Port) -ForegroundColor Green
} else {
  Write-Host "Phone URL   : http://<your-PC-WiFi-IP>:$Port" -ForegroundColor Yellow
}
Write-Host "Make sure your phone and PC are on the same Wi-Fi network."
Write-Host "Note: If Windows Firewall prompts, allow Private Networks so your phone can connect."
Write-Host "Press Ctrl+C to stop."
Write-Host ""

try {
  while ($true) {
    if (-not $listener.Pending()) {
      Start-Sleep -Milliseconds 30
      continue
    }

    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 5000
      $client.SendTimeout = 5000
      $stream = $client.GetStream()
      $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 4096, $true)
      $requestLine = $reader.ReadLine()
      if ([string]::IsNullOrWhiteSpace($requestLine)) { continue }

      # Drain remaining request headers
      while ($true) {
        $hdr = $reader.ReadLine()
        if ($null -eq $hdr -or $hdr -eq "") { break }
      }

      $parts = $requestLine.Split(" ")
      $method = if ($parts.Length -ge 1) { $parts[0] } else { "GET" }
      $rawTarget = if ($parts.Length -ge 2) { $parts[1] } else { "/" }
      $urlPath = ($rawTarget.Split("?")[0]).TrimStart("/")
      $urlPath = [System.Uri]::UnescapeDataString($urlPath)
      if ([string]::IsNullOrWhiteSpace($urlPath)) { $urlPath = "index.html" }

      $relPath = $urlPath.Replace("/", [System.IO.Path]::DirectorySeparatorChar)
      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $relPath))

      $status = "200 OK"
      $contentType = "application/octet-stream"
      [byte[]]$body = @()

      if (-not $fullPath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
        $status = "403 Forbidden"
        $contentType = "text/plain; charset=utf-8"
        $body = [System.Text.Encoding]::UTF8.GetBytes("Forbidden")
      } elseif (Test-Path -LiteralPath $fullPath -PathType Leaf) {
        $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
        if ($mimeTypes.ContainsKey($ext)) { $contentType = $mimeTypes[$ext] }
        $body = [System.IO.File]::ReadAllBytes($fullPath)
      } else {
        $status = "404 Not Found"
        $contentType = "text/plain; charset=utf-8"
        $body = [System.Text.Encoding]::UTF8.GetBytes("Not Found")
      }

      $headers = "HTTP/1.1 $status`r`n" +
                 "Content-Type: $contentType`r`n" +
                 "Content-Length: $($body.Length)`r`n" +
                 "Cache-Control: no-cache`r`n" +
                 "Connection: close`r`n`r`n"
      $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headers)
      $stream.Write($headerBytes, 0, $headerBytes.Length)
      if ($method -ne "HEAD" -and $body.Length -gt 0) {
        $stream.Write($body, 0, $body.Length)
      }
      $stream.Flush()
    } catch {
      # Ignore aborted client connections
    } finally {
      $client.Close()
    }
  }
} finally {
  $listener.Stop()
}
