# Windows PowerShell 5.1+. Only pass arguments to a runtime after checking it.
$ErrorActionPreference = 'Stop'

function Get-SessionProgressNode {
    $pathNodes
    if ($env:ProgramFiles) {
        "$env:ProgramFiles\nodejs\node.exe"
    }
    "$env:USERPROFILE\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
    if ($env:APPDATA) {
        $shim = "$env:APPDATA\Antigravity\bin\agy-node.cmd"
        if ([IO.File]::Exists($shim)) {
            # Use the runtime named by Antigravity's own shim, without cmd re-parsing user arguments.
            $content = Get-Content -LiteralPath $shim -Encoding utf8 -Raw -ErrorAction SilentlyContinue
            if ($content -match '(?im)^set ELECTRON_RUN_AS_NODE=1\s*$' -and
                $content -match '(?im)^"([A-Z]:\\[^"\r\n]+\\Antigravity\.exe)" %\*\s*$') {
                $Matches[1]
            }
        }
    }
    if ($env:LOCALAPPDATA) {
        $tools = "$env:LOCALAPPDATA\OpenAI\Codex\runtimes\cua_node"
        if ([IO.Directory]::Exists($tools)) {
            foreach ($dir in (Get-ChildItem -LiteralPath $tools -Directory -ErrorAction SilentlyContinue)) {
                "$($dir.FullName)\bin\node.exe"
            }
        }
    }
    # A Store install may have no per-user cache yet.
    if ($env:USERPROFILE -eq [Environment]::GetFolderPath('UserProfile') -and (Get-Command Get-AppxPackage -ErrorAction SilentlyContinue)) {
        try {
            foreach ($package in (Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime.*' | Sort-Object Version -Descending)) {
                if ($package.InstallLocation) {
                    "$($package.InstallLocation)\dependencies\node\bin\node.exe"
                }
            }
        } catch {
            # Package enumeration is unavailable in some sandboxes.
        }
    }
}

function Test-SessionProgressNode($File) {
    if ([IO.Path]::GetFileName($File) -eq 'Antigravity.exe') {
        $env:ELECTRON_RUN_AS_NODE = '1'
    }
    try {
        # A GUI-subsystem executable such as Electron needs an explicit output pipeline.
        $level = & $File --no-warnings "$PSScriptRoot\node-runtime.cjs" 2>$null | Select-Object -Last 1
        if ($LASTEXITCODE -eq 0 -and $level -in 'basic','full') {
            return $level
        }
    } catch {
        # A missing DLL or a blocked executable should not hide a usable alternative.
    } finally {
        $env:ELECTRON_RUN_AS_NODE = $originalElectron
    }
}

$originalElectron = $env:ELECTRON_RUN_AS_NODE
$seen = @{}
$basic = $null
$pathNodes = @(foreach ($part in ([string]$env:Path).Split(';')) {
    $folder = $part.Trim('"')
    if ($folder -match '^[A-Za-z]:[\\/]' -and [IO.File]::Exists("$folder\node.exe")) {
        [IO.Path]::Combine($folder, 'node.exe')
    }
})
$selected = Get-SessionProgressNode | ForEach-Object {
    $file = $_
    if (!$seen.ContainsKey($file) -and [IO.File]::Exists($file)) {
        $seen[$file] = $true
        $level = Test-SessionProgressNode $file
        if ($level -eq 'full') {
            $file
        } elseif ($level -eq 'basic' -and !$basic) {
            $basic = $file
        }
    }
} | Select-Object -First 1

if (!$selected) {
    $selected = $basic
}
if (!$selected) {
    [Console]::Error.WriteLine('Session Progress needs Node.js 18.3+ (22.13+ with node:sqlite for Antigravity). Install Node.js 24 from https://nodejs.org/ and retry.')
    exit 1
}
$env:SESSION_PROGRESS_RUNNER = 'launcher'
if ($selected -eq $pathNodes[0]) {
    $env:SESSION_PROGRESS_RUNNER = 'node'
}
if ($args[0] -in 'install','progress') {
    $args[0] = "$PSScriptRoot\$($args[0]).mjs"
} elseif ($args[0] -ne '-e') {
    throw 'Use run.ps1 install or run.ps1 progress.'
}
if ([IO.Path]::GetFileName($selected) -eq 'Antigravity.exe') {
    $env:ELECTRON_RUN_AS_NODE = '1'
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    & $selected @args | Out-Host
} else {
    & $selected @args
}
exit $LASTEXITCODE
