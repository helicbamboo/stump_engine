param([switch]$SelfTest)

$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

[System.Windows.Forms.Application]::EnableVisualStyles()
[System.Windows.Forms.Application]::SetCompatibleTextRenderingDefault($false)

function Get-Color {
  param([string]$Hex)
  return [System.Drawing.ColorTranslator]::FromHtml($Hex)
}

$script:ProjectRoot = Split-Path -Parent $PSScriptRoot
$script:EntryPath = $null
$script:LastOutput = $null
$script:SelfTestMode = $SelfTest.IsPresent
$script:LastBuildError = $null

$fontUi = [System.Drawing.Font]::new('Microsoft YaHei UI', 9.5)
$fontSmall = [System.Drawing.Font]::new('Microsoft YaHei UI', 8.5)
$fontTitle = [System.Drawing.Font]::new('Microsoft YaHei UI', 19, [System.Drawing.FontStyle]::Bold)
$fontStrong = [System.Drawing.Font]::new('Microsoft YaHei UI', 10.5, [System.Drawing.FontStyle]::Bold)
$fontMono = [System.Drawing.Font]::new('Consolas', 9.5)
$fontGlyph = [System.Drawing.Font]::new('Segoe UI Symbol', 12, [System.Drawing.FontStyle]::Bold)

$form = [System.Windows.Forms.Form]::new()
$form.Text = 'Stump Engine 启动器'
$form.ClientSize = [System.Drawing.Size]::new(576, 374)
$form.StartPosition = [System.Windows.Forms.FormStartPosition]::CenterScreen
$form.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::FixedSingle
$form.MaximizeBox = $false
$form.BackColor = Get-Color '#F2F5F9'
$form.Font = $fontUi

function New-Label {
  param(
    [string]$Text,
    [int]$X,
    [int]$Y,
    [int]$Width,
    [int]$Height,
    [System.Drawing.Font]$Font,
    [string]$Color
  )

  $label = [System.Windows.Forms.Label]::new()
  $label.Text = $Text
  $label.Location = [System.Drawing.Point]::new($X, $Y)
  $label.Size = [System.Drawing.Size]::new($Width, $Height)
  $label.Font = $Font
  $label.ForeColor = Get-Color $Color
  $label.BackColor = [System.Drawing.Color]::Transparent
  $label.TextAlign = [System.Drawing.ContentAlignment]::MiddleLeft
  return $label
}

function Set-ButtonStyle {
  param(
    [System.Windows.Forms.Button]$Button,
    [string]$BackColor,
    [string]$ForeColor,
    [string]$HoverColor,
    [string]$PressedColor,
    [string]$BorderColor = '',
    [int]$BorderSize = 0
  )

  $Button.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
  $Button.UseVisualStyleBackColor = $false
  $Button.BackColor = Get-Color $BackColor
  $Button.ForeColor = Get-Color $ForeColor
  $Button.FlatAppearance.MouseOverBackColor = Get-Color $HoverColor
  $Button.FlatAppearance.MouseDownBackColor = Get-Color $PressedColor
  $Button.FlatAppearance.BorderSize = $BorderSize
  if ($BorderSize -gt 0) {
    $Button.FlatAppearance.BorderColor = Get-Color $BorderColor
  }
  $Button.Cursor = [System.Windows.Forms.Cursors]::Hand
}

$header = [System.Windows.Forms.Panel]::new()
$header.Dock = [System.Windows.Forms.DockStyle]::Top
$header.Height = 88
$header.BackColor = Get-Color '#13243D'
$form.Controls.Add($header)

$headerAccent = [System.Windows.Forms.Panel]::new()
$headerAccent.Dock = [System.Windows.Forms.DockStyle]::Bottom
$headerAccent.Height = 3
$headerAccent.BackColor = Get-Color '#2557D6'
$header.Controls.Add($headerAccent)

$eyebrow = New-Label -Text 'STUMP ENGINE / LOCAL EXPORT' -X 27 -Y 13 -Width 280 -Height 18 -Font $fontSmall -Color '#8FB1FF'
$eyebrow.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 8.5, [System.Drawing.FontStyle]::Bold)
$header.Controls.Add($eyebrow)

$title = New-Label -Text '界面启动器' -X 25 -Y 33 -Width 320 -Height 42 -Font $fontTitle -Color '#FFFFFF'
$header.Controls.Add($title)

$entryLabel = New-Label -Text 'JS 入口' -X 25 -Y 102 -Width 60 -Height 32 -Font $fontSmall -Color '#637083'
$form.Controls.Add($entryLabel)

$entryBox = [System.Windows.Forms.TextBox]::new()
$entryBox.Text = '尚未选择 JS 文件'
$entryBox.ReadOnly = $true
$entryBox.BackColor = [System.Drawing.Color]::White
$entryBox.ForeColor = Get-Color '#8794A6'
$entryBox.BorderStyle = [System.Windows.Forms.BorderStyle]::FixedSingle
$entryBox.Location = [System.Drawing.Point]::new(88, 103)
$entryBox.Size = [System.Drawing.Size]::new(352, 30)
$entryBox.Font = $fontMono
$entryBox.TabIndex = 0
$form.Controls.Add($entryBox)

$chooseButton = [System.Windows.Forms.Button]::new()
$chooseButton.Text = '选择 JS...'
$chooseButton.Location = [System.Drawing.Point]::new(448, 102)
$chooseButton.Size = [System.Drawing.Size]::new(100, 32)
$chooseButton.TabIndex = 1
Set-ButtonStyle -Button $chooseButton -BackColor '#FFFFFF' -ForeColor '#1C2C45' -HoverColor '#EEF3FA' -PressedColor '#E0E9F5' -BorderColor '#C9D5E4' -BorderSize 1
$form.Controls.Add($chooseButton)

$hint = New-Label -Text '选择任意 JS 入口 · 自动输出到 dist · 无需服务器' -X 88 -Y 134 -Width 460 -Height 22 -Font $fontSmall -Color '#8794A6'
$form.Controls.Add($hint)

$statusFrame = [System.Windows.Forms.Panel]::new()
$statusFrame.Location = [System.Drawing.Point]::new(26, 160)
$statusFrame.Size = [System.Drawing.Size]::new(524, 126)
$statusFrame.BackColor = Get-Color '#D7E0EA'
$form.Controls.Add($statusFrame)

$statusPanel = [System.Windows.Forms.Panel]::new()
$statusPanel.Location = [System.Drawing.Point]::new(1, 1)
$statusPanel.Size = [System.Drawing.Size]::new(522, 124)
$statusPanel.BackColor = [System.Drawing.Color]::White
$statusFrame.Controls.Add($statusPanel)

$statusCaption = New-Label -Text '生成状态' -X 16 -Y 12 -Width 100 -Height 20 -Font $fontSmall -Color '#8794A6'
$statusPanel.Controls.Add($statusCaption)

$statusGlyph = New-Label -Text '●' -X 16 -Y 37 -Width 22 -Height 28 -Font $fontGlyph -Color '#94A3B8'
$statusGlyph.TextAlign = [System.Drawing.ContentAlignment]::MiddleCenter
$statusPanel.Controls.Add($statusGlyph)

$statusLabel = New-Label -Text '就绪' -X 40 -Y 36 -Width 458 -Height 30 -Font $fontStrong -Color '#27364B'
$statusPanel.Controls.Add($statusLabel)

$fileCaption = New-Label -Text '文件' -X 16 -Y 79 -Width 42 -Height 26 -Font $fontSmall -Color '#8794A6'
$statusPanel.Controls.Add($fileCaption)

$fileLink = [System.Windows.Forms.LinkLabel]::new()
$fileLink.Text = '尚未生成'
$fileLink.Enabled = $false
$fileLink.Location = [System.Drawing.Point]::new(58, 78)
$fileLink.Size = [System.Drawing.Size]::new(442, 28)
$fileLink.Font = $fontMono
$fileLink.LinkBehavior = [System.Windows.Forms.LinkBehavior]::HoverUnderline
$fileLink.LinkColor = Get-Color '#2557D6'
$fileLink.ActiveLinkColor = Get-Color '#193F9F'
$fileLink.VisitedLinkColor = Get-Color '#2557D6'
$fileLink.DisabledLinkColor = Get-Color '#94A3B8'
$statusPanel.Controls.Add($fileLink)

$buildButton = [System.Windows.Forms.Button]::new()
$buildButton.Text = '生成并打开 HTML'
$buildButton.Location = [System.Drawing.Point]::new(26, 306)
$buildButton.Size = [System.Drawing.Size]::new(194, 44)
$buildButton.Font = [System.Drawing.Font]::new('Microsoft YaHei UI', 9.5, [System.Drawing.FontStyle]::Bold)
$buildButton.TabIndex = 2
Set-ButtonStyle -Button $buildButton -BackColor '#2557D6' -ForeColor '#FFFFFF' -HoverColor '#1E4BBD' -PressedColor '#193F9F'
$form.Controls.Add($buildButton)

$openButton = [System.Windows.Forms.Button]::new()
$openButton.Text = '打开 HTML'
$openButton.Enabled = $false
$openButton.Location = [System.Drawing.Point]::new(230, 306)
$openButton.Size = [System.Drawing.Size]::new(112, 44)
$openButton.TabIndex = 3
Set-ButtonStyle -Button $openButton -BackColor '#FFFFFF' -ForeColor '#1C2C45' -HoverColor '#EEF3FA' -PressedColor '#E0E9F5' -BorderColor '#C9D5E4' -BorderSize 1
$form.Controls.Add($openButton)

$folderButton = [System.Windows.Forms.Button]::new()
$folderButton.Text = '打开文件夹'
$folderButton.Enabled = $false
$folderButton.Location = [System.Drawing.Point]::new(352, 306)
$folderButton.Size = [System.Drawing.Size]::new(112, 44)
$folderButton.TabIndex = 4
Set-ButtonStyle -Button $folderButton -BackColor '#FFFFFF' -ForeColor '#1C2C45' -HoverColor '#EEF3FA' -PressedColor '#E0E9F5' -BorderColor '#C9D5E4' -BorderSize 1
$form.Controls.Add($folderButton)

$exitButton = [System.Windows.Forms.Button]::new()
$exitButton.Text = '退出'
$exitButton.Location = [System.Drawing.Point]::new(474, 306)
$exitButton.Size = [System.Drawing.Size]::new(76, 44)
$exitButton.TabIndex = 5
Set-ButtonStyle -Button $exitButton -BackColor '#FFFFFF' -ForeColor '#405066' -HoverColor '#EEF3FA' -PressedColor '#E0E9F5' -BorderColor '#C9D5E4' -BorderSize 1
$form.Controls.Add($exitButton)

$form.AcceptButton = $buildButton
$form.CancelButton = $exitButton

function Get-DisplayPath {
  param([string]$Path)

  $rootPrefix = $script:ProjectRoot.TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar
  if ($Path.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    return $Path.Substring($rootPrefix.Length)
  }
  return $Path
}

function Resolve-EntryPath {
  param([string]$Path)

  if ([string]::IsNullOrWhiteSpace($Path)) {
    return $null
  }
  $candidate = if ([System.IO.Path]::IsPathRooted($Path)) {
    $Path
  } else {
    Join-Path $script:ProjectRoot $Path
  }
  return [System.IO.Path]::GetFullPath($candidate)
}

function Set-IdleUi {
  param(
    [string]$Message = '就绪',
    [string]$Tone = 'idle'
  )

  $hasEntry = -not [string]::IsNullOrWhiteSpace($script:EntryPath)
  $entryBox.Enabled = $true
  $chooseButton.Enabled = $true
  $buildButton.Enabled = $hasEntry
  $openButton.Enabled = $false
  $folderButton.Enabled = $false
  $fileLink.Enabled = $false
  $fileLink.Text = '尚未生成'
  $fileLink.Tag = $null
  $statusLabel.Text = $Message
  $statusLabel.ForeColor = Get-Color '#27364B'
  $statusGlyph.ForeColor = Get-Color $(if ($Tone -eq 'error') { '#D94350' } else { '#94A3B8' })
}

function Set-BuildingUi {
  $entryBox.Enabled = $false
  $chooseButton.Enabled = $false
  $buildButton.Enabled = $false
  $openButton.Enabled = $false
  $folderButton.Enabled = $false
  $fileLink.Enabled = $false
  $fileLink.Text = '正在写入文件...'
  $fileLink.Tag = $null
  $statusLabel.Text = '正在生成 HTML...'
  $statusLabel.ForeColor = Get-Color '#27364B'
  $statusGlyph.ForeColor = Get-Color '#D98A0B'
}

function Set-BuiltUi {
  param(
    [string]$OutputPath,
    [string]$EntryName
  )

  $displayPath = Get-DisplayPath -Path $OutputPath

  $entryBox.Enabled = $true
  $chooseButton.Enabled = $true
  $buildButton.Enabled = $true
  $openButton.Enabled = $true
  $folderButton.Enabled = $true
  $fileLink.Enabled = $true
  $fileLink.Text = $displayPath
  $fileLink.Tag = $OutputPath
  $statusLabel.Text = "已生成 · $EntryName"
  $statusLabel.ForeColor = Get-Color '#17694F'
  $statusGlyph.ForeColor = Get-Color '#0F9F6E'
}

function Open-LocalFile {
  param([string]$Path)

  if ($env:STUMP_ENGINE_NO_OPEN -eq '1') {
    return $true
  }

  try {
    Start-Process -FilePath $Path | Out-Null
    return $true
  } catch {
    return $false
  }
}

function Show-ErrorMessage {
  param(
    [string]$Message,
    [string]$Detail = ''
  )
  if ($script:SelfTestMode) {
    return
  }
  $body = if ($Detail) { "$Message`n`n$Detail" } else { $Message }
  [System.Windows.Forms.MessageBox]::Show(
    $form,
    $body,
    'Stump Engine 启动器',
    [System.Windows.Forms.MessageBoxButtons]::OK,
    [System.Windows.Forms.MessageBoxIcon]::Error
  ) | Out-Null
}

function Set-EntryFile {
  param([string]$Path)

  $resolvedPath = Resolve-EntryPath -Path $Path
  if ([System.IO.Path]::GetExtension($resolvedPath) -ine '.js') {
    throw '入口必须是 .js 文件。'
  }
  if (-not (Test-Path -LiteralPath $resolvedPath -PathType Leaf)) {
    throw "找不到入口文件：$resolvedPath"
  }

  $script:EntryPath = $resolvedPath
  $script:LastOutput = $null
  $entryBox.Text = Get-DisplayPath -Path $resolvedPath
  $entryBox.ForeColor = Get-Color '#27364B'
  $entryBox.SelectionStart = $entryBox.TextLength
  $entryBox.ScrollToCaret()
  Set-IdleUi -Message '已选择入口，点击生成'
}

function ConvertTo-ProcessArgument {
  param([string]$Value)

  if ($Value -notmatch '[\s"]') {
    return $Value
  }

  $result = [System.Text.StringBuilder]::new()
  [void]$result.Append('"')
  $backslashes = 0
  foreach ($character in $Value.ToCharArray()) {
    if ($character -eq [char]'\') {
      $backslashes += 1
      continue
    }
    if ($character -eq [char]'"') {
      [void]$result.Append([char]'\', $backslashes * 2 + 1)
      [void]$result.Append([char]'"')
      $backslashes = 0
      continue
    }
    if ($backslashes -gt 0) {
      [void]$result.Append([char]'\', $backslashes)
      $backslashes = 0
    }
    [void]$result.Append($character)
  }
  if ($backslashes -gt 0) {
    [void]$result.Append([char]'\', $backslashes * 2)
  }
  [void]$result.Append('"')
  return $result.ToString()
}

function Build-EntryHtml {
  param(
    [string]$EntryPath,
    [bool]$OpenAfterBuild = $true
  )

  $script:LastBuildError = $null
  try {
    $resolvedEntryPath = Resolve-EntryPath -Path $EntryPath
  } catch {
    $script:LastBuildError = "入口路径无效：$($_.Exception.Message)"
    Set-IdleUi -Message '入口无效' -Tone 'error'
    Show-ErrorMessage -Message $script:LastBuildError
    return $false
  }

  if ([System.IO.Path]::GetExtension($resolvedEntryPath) -ine '.js') {
    $script:LastBuildError = '入口必须是 .js 文件。'
    Set-IdleUi -Message '入口无效' -Tone 'error'
    Show-ErrorMessage -Message $script:LastBuildError
    return $false
  }
  if (-not (Test-Path -LiteralPath $resolvedEntryPath -PathType Leaf)) {
    $script:LastBuildError = "找不到入口文件：$resolvedEntryPath"
    Set-IdleUi -Message '入口不存在' -Tone 'error'
    Show-ErrorMessage -Message $script:LastBuildError
    return $false
  }

  $entryName = [System.IO.Path]::GetFileNameWithoutExtension($resolvedEntryPath)
  if ([string]::IsNullOrWhiteSpace($entryName)) {
    $script:LastBuildError = '入口文件名不能为空。'
    Set-IdleUi -Message '入口无效' -Tone 'error'
    Show-ErrorMessage -Message $script:LastBuildError
    return $false
  }

  Set-BuildingUi

  $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
  if ($null -eq $nodeCommand) {
    $script:LastBuildError = '没有找到 node。请先安装 Node.js，并确认 node 已加入 PATH。'
    Set-IdleUi -Message '未找到 Node.js' -Tone 'error'
    Show-ErrorMessage -Message $script:LastBuildError
    return $false
  }

  $outputPath = Join-Path $script:ProjectRoot "dist\$entryName.html"
  $nodePath = if ($nodeCommand.Path) { $nodeCommand.Path } else { $nodeCommand.Source }
  $toolPath = Join-Path $script:ProjectRoot 'tools\build-html.mjs'
  $arguments = @($toolPath, $resolvedEntryPath, '--out-dir', 'dist')
  $startInfo = [System.Diagnostics.ProcessStartInfo]::new()
  $startInfo.FileName = $nodePath
  $startInfo.WorkingDirectory = $script:ProjectRoot
  $startInfo.UseShellExecute = $false
  $startInfo.CreateNoWindow = $true
  $startInfo.RedirectStandardOutput = $true
  $startInfo.RedirectStandardError = $true
  $startInfo.StandardOutputEncoding = [System.Text.Encoding]::UTF8
  $startInfo.StandardErrorEncoding = [System.Text.Encoding]::UTF8
  if ($null -ne $startInfo.PSObject.Properties['ArgumentList']) {
    foreach ($argument in $arguments) {
      $startInfo.ArgumentList.Add($argument)
    }
  } else {
    $startInfo.Arguments = (
      $arguments | ForEach-Object { ConvertTo-ProcessArgument -Value $_ }
    ) -join ' '
  }

  try {
    $process = [System.Diagnostics.Process]::new()
    $process.StartInfo = $startInfo
    if (-not $process.Start()) {
      throw 'Node process did not start.'
    }
    $stdoutTask = $process.StandardOutput.ReadToEndAsync()
    $stderrTask = $process.StandardError.ReadToEndAsync()
    $process.WaitForExit()
    $stdout = $stdoutTask.GetAwaiter().GetResult()
    $stderr = $stderrTask.GetAwaiter().GetResult()
    $exitCode = $process.ExitCode
    $process.Dispose()
  } catch {
    $script:LastBuildError = "无法运行打包工具：$($_.Exception.Message)"
    Set-IdleUi -Message '生成失败' -Tone 'error'
    Show-ErrorMessage -Message $script:LastBuildError
    return $false
  }

  if ($exitCode -ne 0) {
    $detail = ($stderr + "`n" + $stdout).Trim()
    $script:LastBuildError = "生成失败，退出码 $exitCode。"
    Set-IdleUi -Message '生成失败' -Tone 'error'
    Show-ErrorMessage -Message $script:LastBuildError -Detail $detail
    return $false
  }

  if (-not (Test-Path -LiteralPath $outputPath -PathType Leaf)) {
    $script:LastBuildError = "构建工具没有生成预期文件：$outputPath"
    Set-IdleUi -Message '生成失败' -Tone 'error'
    Show-ErrorMessage -Message $script:LastBuildError
    return $false
  }

  $script:LastOutput = $outputPath
  Set-BuiltUi -OutputPath $outputPath -EntryName $entryName

  if ($OpenAfterBuild -and -not (Open-LocalFile -Path $outputPath)) {
    $statusLabel.Text = 'HTML 已生成，但浏览器未能自动打开'
    $statusLabel.ForeColor = Get-Color '#9A5A06'
    $statusGlyph.ForeColor = Get-Color '#D98A0B'
  }
  return $true
}

$chooseButton.Add_Click({
  $dialog = [System.Windows.Forms.OpenFileDialog]::new()
  $dialog.Title = '选择 Stump Engine 的 JS 入口'
  $dialog.Filter = 'JavaScript 入口 (*.js)|*.js'
  $dialog.CheckFileExists = $true
  $dialog.Multiselect = $false
  if ($script:EntryPath) {
    $dialog.InitialDirectory = [System.IO.Path]::GetDirectoryName($script:EntryPath)
  } else {
    $examplesDirectory = Join-Path $script:ProjectRoot 'examples'
    $dialog.InitialDirectory = if (Test-Path -LiteralPath $examplesDirectory -PathType Container) {
      $examplesDirectory
    } else {
      $script:ProjectRoot
    }
  }

  try {
    if ($dialog.ShowDialog($form) -eq [System.Windows.Forms.DialogResult]::OK) {
      try {
        Set-EntryFile -Path $dialog.FileName
      } catch {
        $script:LastBuildError = $_.Exception.Message
        Set-IdleUi -Message '入口无效' -Tone 'error'
        Show-ErrorMessage -Message $script:LastBuildError
      }
    }
  } finally {
    $dialog.Dispose()
  }
})

$buildButton.Add_Click({
  if ($script:EntryPath) {
    [void](Build-EntryHtml -EntryPath $script:EntryPath -OpenAfterBuild $true)
  }
})

$openButton.Add_Click({
  if ($script:LastOutput -and (Test-Path -LiteralPath $script:LastOutput -PathType Leaf)) {
    if (-not (Open-LocalFile -Path $script:LastOutput)) {
      $statusLabel.Text = '浏览器未能打开，请点击文件路径'
      $statusLabel.ForeColor = Get-Color '#9A5A06'
    }
  }
})

$folderButton.Add_Click({
  if ($script:LastOutput -and (Test-Path -LiteralPath $script:LastOutput -PathType Leaf)) {
    try {
      Start-Process -FilePath 'explorer.exe' -ArgumentList "/select,`"$($script:LastOutput)`"" | Out-Null
    } catch {
      $statusLabel.Text = '无法打开输出文件夹'
      $statusLabel.ForeColor = Get-Color '#9A5A06'
    }
  }
})

$fileLink.Add_LinkClicked({
  if ($script:LastOutput -and (Test-Path -LiteralPath $script:LastOutput -PathType Leaf)) {
    [void](Open-LocalFile -Path $script:LastOutput)
  }
})

$exitButton.Add_Click({
  $form.Close()
})

$form.Add_Shown({
  [void]$buildButton.Focus()
})

Set-IdleUi -Message '请选择一个 JS 入口'

if ($SelfTest) {
  $testEntry = if ($env:STUMP_LAUNCHER_TEST_ENTRY) {
    $env:STUMP_LAUNCHER_TEST_ENTRY
  } else {
    Join-Path $script:ProjectRoot 'examples\base64-toolkit.js'
  }
  $ok = Build-EntryHtml -EntryPath $testEntry -OpenAfterBuild $false
  if (-not $ok) {
    [Console]::Error.WriteLine($script:LastBuildError)
    exit 1
  }
  Write-Output "LAUNCHER_SELFTEST_OK OUTPUT=$($script:LastOutput) BYTES=$((Get-Item -LiteralPath $script:LastOutput).Length)"
  exit 0
}

[void]$form.ShowDialog()
