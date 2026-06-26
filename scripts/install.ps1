# TPT MCP Server Installer - Fully portable

param(
    [string] = ""
)

$ErrorActionPreference = "Stop"

Write-Host "=== TPT MCP Server Installer ===" -ForegroundColor Cyan

# Auto-detect TPT
Write-Host "
[1/6] Detecting TPT..." -ForegroundColor Yellow
$TPTPath = $null

# Try where.exe
$whereResult = where.exe powder.exe 2>&1
if ($LASTEXITCODE -eq 0 -and $whereResult) {
    $TPTPath = Split-Path ($whereResult | Select-Object -First 1)
}

# Try common locations
if (-not $TPTPath) {
    $locations = @(
        "$env:LOCALAPPDATA\The Powder Toy",
        "C:\Program Files\The Powder Toy",
        "C:\Program Files(X86)\The Powder Toy",
        "C:\The Powder Toy",
        "D:\The Powder Toy"
    )
    foreach ($loc in $locations) {
        if (Test-Path (Join-Path $loc "powder.exe")) {
            $TPTPath = $loc
            break
        }
    }
}

# Prompt if not found
if (-not $TPTPath) {
    Write-Host "  TPT not found automatically" -ForegroundColor Yellow
    $TPTPath = Read-Host "Enter TPT installation path"
    if (-not (Test-Path (Join-Path $TPTPath "powder.exe"))) {
        Write-Host "ERROR: powder.exe not found in $TPTPath" -ForegroundColor Red
        exit 1
    }
}
Write-Host "  Found: $TPTPath" -ForegroundColor Green

# Auto-detect workspace
if (-not $WorkspacePath) {
    $WorkspacePath = (Get-Location).Path
    if (-not (Test-Path (Join-Path $WorkspacePath ".mimocode"))) {
        $WorkspacePath = Read-Host "Enter workspace path"
    }
}
Write-Host "  Workspace: $WorkspacePath" -ForegroundColor Green

# Check Node.js
Write-Host "
[2/6] Checking Node.js..." -ForegroundColor Yellow
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "ERROR: Node.js not found" -ForegroundColor Red
    exit 1
}
Write-Host "  Found: $(node --version)" -ForegroundColor Green

# Create directories
Write-Host "
[3/6] Creating directories..." -ForegroundColor Yellow
$TPTMCP = Join-Path $TPTPath "tpt-mcp"
$MCPBridge = Join-Path $WorkspacePath "mcp-bridge"

@("$TPTMCP\pending", "$TPTMCP\done", "$TPTMCP\screenshots", "$TPTMCP\saves", $MCPBridge) | ForEach-Object {
    mkdir $_.Trim() -Force | Out-Null
}
Write-Host "  Created directories" -ForegroundColor Green

# Install autorun.lua (replace placeholders with actual paths)
Write-Host "
[4/6] Installing autorun.lua..." -ForegroundColor Yellow
$autorunTemplate = Join-Path $PSScriptRoot "autorun.lua"
$autorunDest = Join-Path $env:APPDATA "The Powder Toy\autorun.lua"
$tptMcpPath = $TPTMCP.Replace("\", "/")
$content = Get-Content $autorunTemplate -Raw
$content = $content.Replace("%%TPT_TPTMCP%%", $tptMcpPath)
Set-Content -Path $autorunDest -Value $content -Encoding UTF8
Write-Host "  Installed: $autorunDest" -ForegroundColor Green

# Install npm dependencies
Write-Host "
[5/6] Installing npm dependencies..." -ForegroundColor Yellow
Push-Location $MCPBridge
if (-not (Test-Path "package.json")) {
    @{ dependencies = @{ "@mimo-ai/plugin" = "0.1.1" } } | ConvertTo-Json | Set-Content "package.json"
}
npm install @modelcontextprotocol/sdk --save 2>&1 | Out-Null
Pop-Location
Write-Host "  Installed: @modelcontextprotocol/sdk" -ForegroundColor Green

# Update .mcp.json
Write-Host "
[6/6] Updating .mcp.json..." -ForegroundColor Yellow
$mcpJson = Join-Path $WorkspacePath ".mcp.json"
if (Test-Path $mcpJson) {
    $config = Get-Content $mcpJson -Raw | ConvertFrom-Json
} else {
    $config = @{ mcpServers = @{} }
}
if (-not $config.mcpServers.tpt) {
    $config.mcpServers | Add-Member -NotePropertyName "tpt" -NotePropertyValue @{
        command = "node"
        args = @("mcp-bridge/tpt-server.js")
        cwd = $WorkspacePath
    }
    $config | ConvertTo-Json -Depth 10 | Set-Content $mcpJson
    Write-Host "  Added TPT server" -ForegroundColor Green
} else {
    Write-Host "  Already configured" -ForegroundColor Green
}

Write-Host "
=== Complete ===" -ForegroundColor Cyan
Write-Host "1. Copy mcp-bridge/tpt-server.js and tpt-protocol.js to $MCPBridge" -ForegroundColor Yellow
Write-Host "2. Restart TPT" -ForegroundColor Yellow
Write-Host "3. Restart MiMo Code" -ForegroundColor Yellow

