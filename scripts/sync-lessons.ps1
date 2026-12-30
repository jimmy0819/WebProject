# Sync all lessons/*.md files into lessons/manifest.json and app/default-lesson.js
$root = Split-Path -Parent $PSScriptRoot
$lessonsDir = Join-Path $root "lessons"
$files = Get-ChildItem -Path $lessonsDir -Filter "*.md" | Sort-Object Name

$manifest = $files | ForEach-Object { $_.Name }
$manifestJson = ConvertTo-Json -InputObject @($manifest) -Depth 2
[System.IO.File]::WriteAllText((Join-Path $lessonsDir "manifest.json"), $manifestJson + "`n", (New-Object System.Text.UTF8Encoding $false))

$entries = @()
foreach ($f in $files) {
  $raw = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)
  $entries += [ordered]@{
    fileName = $f.Name
    content  = $raw
  }
}

$jsBody = "window.TOCFL_DEFAULT_LESSONS = " + (ConvertTo-Json -InputObject @($entries) -Depth 4) + ";`n"
[System.IO.File]::WriteAllText((Join-Path $root "app\default-lesson.js"), $jsBody, (New-Object System.Text.UTF8Encoding $false))

Write-Host ("Synced " + $files.Count + " lesson(s): " + ($manifest -join ", "))
