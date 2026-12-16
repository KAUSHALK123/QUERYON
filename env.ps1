# env.ps1 - Strict D: Drive Storage Configuration
# Run this script before any install, build, or run command:
#   . .\env.ps1

$ProjectRoot = if ($PSScriptRoot) { $PSScriptRoot } else { "D:\PROJECTS\DIGI-BACK-assignment" }

# Ensure required local directories exist inside the project root
$DirsToEnsure = @(
    "$ProjectRoot\.cache",
    "$ProjectRoot\.cache\pip",
    "$ProjectRoot\.cache\npm",
    "$ProjectRoot\.cache\npm-global",
    "$ProjectRoot\.cache\huggingface",
    "$ProjectRoot\.cache\torch",
    "$ProjectRoot\.tmp",
    "$ProjectRoot\data",
    "$ProjectRoot\data\uploads",
    "$ProjectRoot\data\db",
    "$ProjectRoot\data\logs"
)

foreach ($dir in $DirsToEnsure) {
    if (-not (Test-Path $dir)) {
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
    }
}

# Python / Virtualenv / Pip
$env:VIRTUAL_ENV = "$ProjectRoot\.venv"
$env:PIP_CACHE_DIR = "$ProjectRoot\.cache\pip"
$env:PYTHONPYCACHEPREFIX = "$ProjectRoot\.cache\pycache"

# Node / npm
$env:npm_config_cache = "$ProjectRoot\.cache\npm"
$env:npm_config_prefix = "$ProjectRoot\.cache\npm-global"

# Temp directories
$env:TEMP = "$ProjectRoot\.tmp"
$env:TMP = "$ProjectRoot\.tmp"
$env:TMPDIR = "$ProjectRoot\.tmp"

# Model & general caches
$env:HF_HOME = "$ProjectRoot\.cache\huggingface"
$env:TORCH_HOME = "$ProjectRoot\.cache\torch"
$env:XDG_CACHE_HOME = "$ProjectRoot\.cache"

# Application data directories
$env:DATA_DIR = "$ProjectRoot\data"
$env:UPLOAD_DIR = "$ProjectRoot\data\uploads"
$env:DB_DIR = "$ProjectRoot\data\db"
$env:LOG_DIR = "$ProjectRoot\data\logs"

# Prepend local venv and npm global bin to PATH if not already present
$VenvScripts = "$ProjectRoot\.venv\Scripts"
$NpmGlobal = "$ProjectRoot\.cache\npm-global"
if ($env:PATH -notlike "*$VenvScripts*") {
    $env:PATH = "$VenvScripts;$env:PATH"
}
if ($env:PATH -notlike "*$NpmGlobal*") {
    $env:PATH = "$NpmGlobal;$env:PATH"
}

Write-Host "Environment configured for D: drive isolation at $ProjectRoot" -ForegroundColor Green
