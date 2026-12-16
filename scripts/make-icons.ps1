# Génère les icônes de l'app (Windows) : « En » : fond encre, n rouge.
Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot '..\app\icons'
New-Item -ItemType Directory -Force $out | Out-Null

function New-Icon([int]$size, [string]$name, [double]$scale) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.Clear([System.Drawing.ColorTranslator]::FromHtml('#10131a'))
  $font = New-Object System.Drawing.Font 'Georgia', ([float]($size * 0.5 * $scale)), ([System.Drawing.FontStyle]::Bold), ([System.Drawing.GraphicsUnit]::Pixel)
  $fmt = [System.Drawing.StringFormat]::GenericTypographic
  $wE = $g.MeasureString('E', $font, 10000, $fmt).Width
  $wn = $g.MeasureString('n', $font, 10000, $fmt).Width
  $h = $font.GetHeight($g)
  $x = ($size - $wE - $wn) / 2; $y = ($size - $h) / 2 - $size * 0.02
  $g.DrawString('E', $font, [System.Drawing.Brushes]::White, [float]$x, [float]$y, $fmt)
  $red = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#ff5a63'))
  $g.DrawString('n', $font, $red, [float]($x + $wE), [float]$y, $fmt)
  $bmp.Save((Join-Path $out $name), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}
New-Icon 192 'icon-192.png' 1
New-Icon 512 'icon-512.png' 1
New-Icon 512 'icon-maskable-512.png' 0.75
New-Icon 180 'apple-touch-icon.png' 1
Write-Output 'Icônes générées.'
