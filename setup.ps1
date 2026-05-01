#requires -Version 7.0

[CmdletBinding()]
param(
    [switch]$NonInteractive
)

$ErrorActionPreference = 'Stop'

# Etape 1 - Chemins absolus (independants du terminal courant)
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

$BackendDir       = Join-Path $ProjectRoot "backend"
$FrontendDir      = Join-Path $ProjectRoot "frontend"
$BackendEnvExample  = Join-Path $BackendDir ".env.example"
$BackendEnvFile     = Join-Path $BackendDir ".env"
$FrontendEnvExample = Join-Path $FrontendDir ".env.example"
$FrontendEnvFile    = Join-Path $FrontendDir ".env"
$ComposeFile      = Join-Path $ProjectRoot "docker-compose.yml"

$ContainerName = "covoiturage-postgres"
$DbImage       = "postgres:15"
$RedisContainerName = "covoiturage-redis"
$RedisImage         = "redis:7-alpine"
$RedisHost          = "localhost"
$RedisPort          = 6379
$DbUser        = "postgres"
$DbPassword    = "postgres"
$DbName        = "covoiturage"
$DbHostPort    = 5433
$DatabaseUrl   = "postgresql://postgres:postgres@localhost:5433/covoiturage?schema=public"
$MaskedDbUrl   = $DatabaseUrl -replace "://([^:]+):[^@]+@", "://`$1:***@"
$GoogleDefaultCallbackUrl = "http://localhost:3000/api/v1/auth/google/callback"
$FrontendDefaultUrl = "http://localhost:5173"
$StripeDefaultApiVersion = "2026-03-25.dahlia"
$StripeDefaultCurrency = "cad"

$GoogleCredentialsUrl = "https://console.cloud.google.com/apis/credentials"
$StripeApiKeysUrl = "https://dashboard.stripe.com/test/apikeys"
$StripeWebhooksUrl = "https://dashboard.stripe.com/test/webhooks"
$MapboxTokensUrl = "https://account.mapbox.com/access-tokens/"
$SendGridSenderVerificationUrl = "https://app.sendgrid.com/settings/sender_auth/senders"
$SendGridApiKeysUrl = "https://app.sendgrid.com/settings/api_keys"

$PrismaSucceeded = $false
$AdminSeedConfig = $null
$MissingVars = New-Object System.Collections.Generic.List[string]
$Warnings    = New-Object System.Collections.Generic.List[string]

# ---------- Logging helpers ----------
function Write-Section { param([string]$Title) Write-Host "`n=== $Title ===" -ForegroundColor Cyan }
function Write-Step    { param([string]$Message) Write-Host "[INFO] $Message" }
function Write-Ok      { param([string]$Message) Write-Host "[OK]   $Message" -ForegroundColor Green }
function Write-Warn    { param([string]$Message) Write-Host "[WARN] $Message" -ForegroundColor Yellow; $Warnings.Add($Message) | Out-Null }
function Fail          { param([string]$Message) Write-Host "[ERREUR] $Message" -ForegroundColor Red; exit 1 }

function Mask-Secret {
    param([string]$Value)
    if ([string]::IsNullOrWhiteSpace($Value)) { return "(vide)" }
    if ($Value.Length -le 8) { return ("*" * $Value.Length) }
    return $Value.Substring(0, 4) + ("*" * ($Value.Length - 8)) + $Value.Substring($Value.Length - 4, 4)
}

function Get-DockerContainerName {
    param([Parameter(Mandatory)][string]$Name, [switch]$RunningOnly)
    $args = @("ps")
    if (-not $RunningOnly) { $args += "-a" }
    $args += @("--filter", "name=^/$Name$", "--format", "{{.Names}}")
    $raw = & docker @args 2>$null
    if ($null -eq $raw) { return "" }
    if ($raw -is [System.Array]) { $raw = ($raw -join "`n") }
    $trimmed = ([string]$raw).Trim()
    return $trimmed
}

function Invoke-CheckedCommand {
    param(
        [Parameter(Mandatory)][string]$Command,
        [Parameter(Mandatory)][string[]]$Arguments,
        [Parameter(Mandatory)][string]$FailureMessage,
        [switch]$Quiet
    )
    if ($Quiet) { $null = & $Command @Arguments } else { & $Command @Arguments }
    if ($LASTEXITCODE -ne 0) { throw "$FailureMessage (code $LASTEXITCODE)." }
}

# ---------- .env file helpers ----------
function Read-EnvMap {
    param([string]$Path)
    $map = [ordered]@{}
    if (-not (Test-Path -LiteralPath $Path)) { return $map }
    foreach ($line in Get-Content -LiteralPath $Path) {
        if ($line -match '^\s*#') { continue }
        if ($line -match '^\s*$') { continue }
        if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
            $key = $Matches[1]
            $val = $Matches[2]
            if ($val -match '^"(.*)"$') { $val = $Matches[1] }
            elseif ($val -match "^'(.*)'$") { $val = $Matches[1] }
            $map[$key] = $val
        }
    }
    return $map
}

function Set-EnvVar {
    param(
        [Parameter(Mandatory)][string]$Path,
        [Parameter(Mandatory)][string]$Key,
        [Parameter(Mandatory)][AllowEmptyString()][string]$Value,
        [switch]$Quote
    )
    $rendered = if ($Quote) { "$Key=`"$Value`"" } else { "$Key=$Value" }

    if (-not (Test-Path -LiteralPath $Path)) {
        Set-Content -LiteralPath $Path -Value $rendered -Encoding utf8NoBOM
        return
    }

    $lines = @(Get-Content -LiteralPath $Path)
    $pattern = "^\s*$([regex]::Escape($Key))\s*="
    $found = $false
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match $pattern) {
            if (-not $found) { $lines[$i] = $rendered; $found = $true }
            else { $lines[$i] = $null } # supprime les doublons
        }
    }
    $lines = $lines | Where-Object { $_ -ne $null }
    if (-not $found) {
        if ($lines.Count -gt 0 -and -not [string]::IsNullOrWhiteSpace($lines[-1])) {
            $lines += ""
        }
        $lines += $rendered
    }
    Set-Content -LiteralPath $Path -Value $lines -Encoding utf8NoBOM
}

function Set-EnvValue {
    param(
        [Parameter(Mandatory)][string]$Path,
        [Parameter(Mandatory)][string]$Key,
        [Parameter(Mandatory)][AllowEmptyString()][string]$Value,
        [switch]$Quote
    )
    Set-EnvVar -Path $Path -Key $Key -Value $Value -Quote:$Quote
}

function Ensure-EnvFromExample {
    param([string]$EnvPath, [string]$ExamplePath)
    if (Test-Path -LiteralPath $EnvPath) { return $false }
    if (-not (Test-Path -LiteralPath $ExamplePath)) {
        Set-Content -LiteralPath $EnvPath -Value "" -Encoding utf8NoBOM
        return $true
    }
    Copy-Item -LiteralPath $ExamplePath -Destination $EnvPath -Force
    return $true
}

# ---------- Prompts ----------
function Read-Secret {
    param(
        [Parameter(Mandatory)][string]$Label,
        [string]$Existing,
        [string]$ExpectedPrefix,
        [switch]$AllowEmpty
    )
    if ($NonInteractive) { return $Existing }

    $existingHint = if ([string]::IsNullOrWhiteSpace($Existing) -or $Existing -match 'CHANGE_ME|REPLACE_ME|xxx') {
        "(non defini)"
    } else {
        "actuel: " + (Mask-Secret $Existing)
    }
    Write-Host ""
    Write-Host "  $Label  $existingHint" -ForegroundColor Cyan
    if ($ExpectedPrefix) { Write-Host "    Format attendu: $ExpectedPrefix..." -ForegroundColor DarkGray }
    Write-Host "    [Entree pour conserver la valeur actuelle]" -ForegroundColor DarkGray
    $secure = Read-Host -Prompt "  >" -AsSecureString
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try   { $entered = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
    finally { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }

    if ([string]::IsNullOrWhiteSpace($entered)) { return $Existing }
    if ($ExpectedPrefix -and -not $entered.StartsWith($ExpectedPrefix)) {
        Write-Warn "La valeur saisie ne commence pas par '$ExpectedPrefix'. Elle est conservee telle quelle."
    }
    return $entered
}

function Read-OptionalValue {
    param(
        [Parameter(Mandatory)][string]$Label,
        [string]$Existing,
        [string]$DefaultValue,
        [string]$ExpectedPrefix
    )
    if ($NonInteractive) {
        if (-not [string]::IsNullOrWhiteSpace($Existing)) { return $Existing }
        return $DefaultValue
    }

    $hasExisting = -not [string]::IsNullOrWhiteSpace($Existing)
    $existingHint = if ($hasExisting) { "actuel: $Existing" } else { "(non defini)" }

    Write-Host ""
    Write-Host "  $Label  $existingHint" -ForegroundColor Cyan
    if (-not [string]::IsNullOrWhiteSpace($DefaultValue)) {
        Write-Host "    Valeur par defaut: $DefaultValue" -ForegroundColor DarkGray
    }
    if ($ExpectedPrefix) { Write-Host "    Format attendu: $ExpectedPrefix..." -ForegroundColor DarkGray }
    Write-Host "    [Entree pour conserver la valeur actuelle]" -ForegroundColor DarkGray

    $entered = Read-Host -Prompt "  >"
    if ([string]::IsNullOrWhiteSpace($entered)) {
        if ($hasExisting) { return $Existing }
        return $DefaultValue
    }

    $value = $entered.Trim()
    if ($ExpectedPrefix -and -not $value.StartsWith($ExpectedPrefix)) {
        Write-Warn "La valeur saisie ne commence pas par '$ExpectedPrefix'. Elle est conservee telle quelle."
    }
    return $value
}

function New-JwtSecret {
    $bytes = New-Object byte[] 48
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return [Convert]::ToBase64String($bytes)
}

function Read-AdminPassword {
    if ($NonInteractive) { return "" }

    while ($true) {
        Write-Host "  ADMIN_PASSWORD (saisie masquee, obligatoire)" -ForegroundColor Cyan
        $secure = Read-Host -Prompt "  >" -AsSecureString
        $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        try   { $entered = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
        finally { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }

        if (-not [string]::IsNullOrWhiteSpace($entered)) { return $entered }
        Write-Warn "ADMIN_PASSWORD ne peut pas etre vide."
    }
}

function Configure-AdminAccount {
    Write-Section "7b. Configuration admin de developpement"
    $backendMap = Read-EnvMap -Path $BackendEnvFile

    if ($NonInteractive) {
        $adminPassword = $backendMap["ADMIN_PASSWORD"]
        if ([string]::IsNullOrWhiteSpace($adminPassword)) {
            Write-Warn "Admin non configure. Definissez ADMIN_PASSWORD dans backend/.env."
            return [pscustomobject]@{ ShouldSeed = $false; Reason = "missing_password" }
        }
        return [pscustomobject]@{ ShouldSeed = $true; Reason = "existing_password" }
    }

    $choice = Read-Host -Prompt "Configurer un compte admin de developpement ? (O/N)"
    if ($choice -notmatch '^(?i)\s*o(ui)?\s*$') {
        Write-Step "Configuration admin ignoree."
        $existingPassword = $backendMap["ADMIN_PASSWORD"]
        if (-not [string]::IsNullOrWhiteSpace($existingPassword)) {
            return [pscustomobject]@{ ShouldSeed = $true; Reason = "existing_password" }
        }
        return [pscustomobject]@{ ShouldSeed = $false; Reason = "declined" }
    }

    $defaultEmail = if ([string]::IsNullOrWhiteSpace($backendMap["ADMIN_EMAIL"])) { "super@admin.ca" } else { $backendMap["ADMIN_EMAIL"] }
    $emailInput = Read-Host -Prompt "  ADMIN_EMAIL [defaut: $defaultEmail]"
    $adminEmail = if ([string]::IsNullOrWhiteSpace($emailInput)) { $defaultEmail } else { $emailInput.Trim() }
    $adminPassword = Read-AdminPassword

    Set-EnvValue -Path $BackendEnvFile -Key "ADMIN_EMAIL" -Value $adminEmail
    Set-EnvValue -Path $BackendEnvFile -Key "ADMIN_PASSWORD" -Value $adminPassword
    Write-Ok "ADMIN_EMAIL configure: $adminEmail"
    Write-Ok "ADMIN_PASSWORD configure (valeur masquee)."

    return [pscustomobject]@{ ShouldSeed = $true; Reason = "interactive_configured" }
}

function Invoke-AdminSeed {
    param([Parameter(Mandatory)]$Config)
    if (-not $Config.ShouldSeed) { return }

    Write-Section "10b. Seed admin de developpement"
    Invoke-CheckedCommand -Command "npm" -Arguments @("--prefix", $BackendDir, "run", "seed") `
        -FailureMessage "Echec seed admin"
    Write-Ok "Seed admin execute."
}

# ---------- Steps ----------
function Ensure-ProjectStructure {
    Write-Section "1. Verification des chemins projet"
    foreach ($p in @($BackendDir, $FrontendDir, $BackendEnvExample)) {
        if (-not (Test-Path -LiteralPath $p)) { throw "Chemin manquant: $p" }
    }
    if (-not (Test-Path -LiteralPath $FrontendEnvExample)) {
        Write-Warn "frontend/.env.example introuvable. Un .env minimal sera genere."
    }
    Write-Ok "Chemins projet valides."
}

function Ensure-GitIgnoreEntries {
    Write-Section "2. Verification .gitignore"
    $gi = Join-Path $ProjectRoot ".gitignore"
    if (-not (Test-Path -LiteralPath $gi)) {
        Set-Content -LiteralPath $gi -Value @(".env","backend/.env","frontend/.env") -Encoding utf8NoBOM
        Write-Ok ".gitignore cree."
        return
    }
    $lines = @(Get-Content -LiteralPath $gi)
    $changed = $false
    foreach ($entry in @(".env","backend/.env","frontend/.env")) {
        if (-not ($lines -contains $entry)) { $lines += $entry; $changed = $true }
    }
    if ($changed) {
        Set-Content -LiteralPath $gi -Value $lines -Encoding utf8NoBOM
        Write-Ok ".gitignore mis a jour."
    } else {
        Write-Ok ".gitignore deja conforme."
    }
}

function Test-DockerReady {
    Write-Section "3. Verification Docker"
    try {
        Invoke-CheckedCommand -Command "docker" -Arguments @("--version") -FailureMessage "Docker indisponible" -Quiet
    } catch { throw "Docker non installe ou absent du PATH. Installez Docker Desktop." }
    try {
        Invoke-CheckedCommand -Command "docker" -Arguments @("info") -FailureMessage "Daemon Docker non accessible" -Quiet
    } catch { throw "Docker n'est pas demarre. Lancez Docker Desktop puis relancez le script." }
    Write-Ok "Docker disponible."
}

function Start-PostgresContainer {
    Write-Section "4. PostgreSQL Docker"
    if (Test-Path -LiteralPath $ComposeFile) {
        Write-Step "docker compose up -d postgres"
        Invoke-CheckedCommand -Command "docker" -Arguments @("compose","-f",$ComposeFile,"up","-d","postgres") `
            -FailureMessage "Echec docker compose up postgres"
        Write-Ok "Service postgres lance via docker compose."
        return
    }

    $existing = Get-DockerContainerName -Name $ContainerName
    if ($existing -eq $ContainerName) {
        $running = Get-DockerContainerName -Name $ContainerName -RunningOnly
        if ($running -eq $ContainerName) {
            Write-Ok "Conteneur $ContainerName deja actif."
        } else {
            Invoke-CheckedCommand -Command "docker" -Arguments @("start",$ContainerName) `
                -FailureMessage "Impossible de demarrer $ContainerName"
            Write-Ok "Conteneur $ContainerName demarre."
        }
        return
    }

    Write-Step "Creation du conteneur PostgreSQL."
    Invoke-CheckedCommand -Command "docker" -Arguments @(
        "run","-d","--name",$ContainerName,
        "-e","POSTGRES_USER=$DbUser",
        "-e","POSTGRES_PASSWORD=$DbPassword",
        "-e","POSTGRES_DB=$DbName",
        "-p","$DbHostPort`:5432",
        "-v","postgres_data:/var/lib/postgresql/data",
        $DbImage
    ) -FailureMessage "Creation conteneur PostgreSQL impossible"
    Write-Ok "Conteneur $ContainerName cree."
}

function Start-RedisContainer {
    Write-Section "4b. Redis Docker"
    if (-not (Test-Path -LiteralPath $ComposeFile)) {
        throw "docker-compose.yml introuvable. Redis doit etre lance via docker compose."
    }

    Write-Step "docker compose up -d redis"
    Invoke-CheckedCommand -Command "docker" -Arguments @(
        "compose","-f",$ComposeFile,"up","-d","redis"
    ) -FailureMessage "Echec docker compose up redis"
    Write-Ok "Service redis lance via docker compose."

    for ($i = 1; $i -le 30; $i++) {
        $raw = & docker exec $RedisContainerName redis-cli ping 2>$null
        if ($LASTEXITCODE -eq 0 -and $null -ne $raw) {
            if ($raw -is [System.Array]) { $raw = ($raw -join "`n") }
            if (([string]$raw).Trim() -eq "PONG") {
                Write-Ok "Redis pret sur localhost:$RedisPort"
                return
            }
        }
        Write-Step "Redis pas pret (tentative $i/30)..."
        Start-Sleep -Seconds 1
    }
    throw "Redis non pret apres 30 tentatives. docker logs $RedisContainerName"
}

function Wait-ForDatabaseReady {
    Write-Section "5. Attente PostgreSQL (pg_isready)"
    for ($i = 1; $i -le 15; $i++) {
        & docker exec $ContainerName pg_isready -U $DbUser | Out-Null
        if ($LASTEXITCODE -eq 0) { Write-Ok "PostgreSQL pret."; return }
        Write-Step "Tentative $i/15..."
        Start-Sleep -Seconds 2
    }
    throw "PostgreSQL non pret apres 15 tentatives. docker logs $ContainerName"
}

function Configure-BackendEnv {
    Write-Section "6. Configuration backend/.env"

    $created = Ensure-EnvFromExample -EnvPath $BackendEnvFile -ExamplePath $BackendEnvExample
    if ($created) { Write-Step "backend/.env cree depuis .env.example." }
    else          { Write-Step "backend/.env present, mise a jour des variables." }

    $current = Read-EnvMap -Path $BackendEnvFile

    # DATABASE_URL force sur Docker local
    Set-EnvVar -Path $BackendEnvFile -Key "DATABASE_URL" -Value $DatabaseUrl -Quote
    Write-Ok "DATABASE_URL: $MaskedDbUrl"

    # Redis (BullMQ) - aligne sur le conteneur Docker local
    Set-EnvVar -Path $BackendEnvFile -Key "REDIS_HOST" -Value $RedisHost
    Set-EnvVar -Path $BackendEnvFile -Key "REDIS_PORT" -Value "$RedisPort"
    Write-Ok "REDIS_HOST/REDIS_PORT alignes sur ${RedisHost}:${RedisPort}"

    # JWT_SECRET
    $jwt = $current["JWT_SECRET"]
    $needsJwt = [string]::IsNullOrWhiteSpace($jwt) -or $jwt -match 'CHANGE_ME|REPLACE_ME' -or $jwt.Length -lt 32
    if ($needsJwt) {
        if (-not $NonInteractive) {
            Write-Host ""
            Write-Host "  JWT_SECRET non defini ou trop faible." -ForegroundColor Cyan
            Write-Host "    [Entree pour generer automatiquement une cle securisee]" -ForegroundColor DarkGray
            $entered = Read-Host -Prompt "  > JWT_SECRET (laisser vide = auto)"
            if ([string]::IsNullOrWhiteSpace($entered)) { $jwt = New-JwtSecret; Write-Ok "JWT_SECRET genere automatiquement." }
            else { $jwt = $entered }
        } else {
            $jwt = New-JwtSecret
            Write-Ok "JWT_SECRET genere automatiquement (mode non-interactif)."
        }
        Set-EnvVar -Path $BackendEnvFile -Key "JWT_SECRET" -Value $jwt -Quote
    } else {
        Write-Ok "JWT_SECRET conserve."
    }

    $configureExternalServices = $true
    if (-not $NonInteractive) {
        Write-Host ""
        $choice = Read-Host -Prompt "Voulez-vous configurer les services externes ? (Google / Stripe / Mapbox / SendGrid) (o/N)"
        if ($choice -notmatch '^(?i)\s*o(ui)?\s*$') {
            $configureExternalServices = $false
        }
    }

    if (-not $configureExternalServices) {
        Write-Step "Configuration des services externes ignoree. Vous pouvez modifier backend/.env plus tard."
        return
    }

    Write-Host ""
    Write-Host "Configuration des services externes (Entree = conserver la valeur actuelle)." -ForegroundColor Cyan

    # Google OAuth
    Write-Host ""
    Write-Host "Google OAuth" -ForegroundColor Cyan
    Write-Host "  Lien officiel: $GoogleCredentialsUrl" -ForegroundColor DarkGray
    Write-Host "  Variables: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL" -ForegroundColor DarkGray
    Write-Host "  Rappel securite: ne partagez jamais GOOGLE_CLIENT_SECRET." -ForegroundColor DarkGray

    $googleClientId = Read-OptionalValue -Label "GOOGLE_CLIENT_ID (backend)" `
                                         -Existing $current["GOOGLE_CLIENT_ID"]
    $googleClientSecret = Read-Secret -Label "GOOGLE_CLIENT_SECRET (backend)" `
                                      -Existing $current["GOOGLE_CLIENT_SECRET"]
    $googleCallbackUrl = Read-OptionalValue -Label "GOOGLE_CALLBACK_URL (backend)" `
                                            -Existing $current["GOOGLE_CALLBACK_URL"] `
                                            -DefaultValue $GoogleDefaultCallbackUrl `
                                            -ExpectedPrefix "http://localhost:3000/"

    Set-EnvValue -Path $BackendEnvFile -Key "GOOGLE_CLIENT_ID" -Value $googleClientId
    Set-EnvValue -Path $BackendEnvFile -Key "GOOGLE_CLIENT_SECRET" -Value $googleClientSecret
    Set-EnvValue -Path $BackendEnvFile -Key "GOOGLE_CALLBACK_URL" -Value $googleCallbackUrl

    # Stripe
    Write-Host ""
    Write-Host "Stripe" -ForegroundColor Cyan
    Write-Host "  API keys: $StripeApiKeysUrl" -ForegroundColor DarkGray
    Write-Host "  Webhooks: $StripeWebhooksUrl" -ForegroundColor DarkGray
    Write-Host "  Variables: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_API_VERSION, STRIPE_CURRENCY" -ForegroundColor DarkGray
    Write-Host "  Rappel securite: ne partagez jamais les cles sk_/whsec_." -ForegroundColor DarkGray

    $stripeSecret = Read-Secret -Label "STRIPE_SECRET_KEY (backend)" `
                                -Existing $current["STRIPE_SECRET_KEY"] -ExpectedPrefix "sk_"
    $stripeWebhook = Read-Secret -Label "STRIPE_WEBHOOK_SECRET (backend)" `
                                 -Existing $current["STRIPE_WEBHOOK_SECRET"] -ExpectedPrefix "whsec_"
    $stripeApiVersion = Read-OptionalValue -Label "STRIPE_API_VERSION (backend)" `
                                           -Existing $current["STRIPE_API_VERSION"] `
                                           -DefaultValue $StripeDefaultApiVersion
    $stripeCurrency = Read-OptionalValue -Label "STRIPE_CURRENCY (backend)" `
                                         -Existing $current["STRIPE_CURRENCY"] `
                                         -DefaultValue $StripeDefaultCurrency
    $stripeCurrency = $stripeCurrency.ToLowerInvariant()

    Set-EnvValue -Path $BackendEnvFile -Key "STRIPE_SECRET_KEY" -Value $stripeSecret
    Set-EnvValue -Path $BackendEnvFile -Key "STRIPE_WEBHOOK_SECRET" -Value $stripeWebhook
    Set-EnvValue -Path $BackendEnvFile -Key "STRIPE_API_VERSION" -Value $stripeApiVersion
    Set-EnvValue -Path $BackendEnvFile -Key "STRIPE_CURRENCY" -Value $stripeCurrency

    # Mapbox
    Write-Host ""
    Write-Host "Mapbox" -ForegroundColor Cyan
    Write-Host "  Lien officiel: $MapboxTokensUrl" -ForegroundColor DarkGray
    Write-Host "  Variable: MAPBOX_TOKEN (backend uniquement, via proxy /api/v1/geocoding/*)" -ForegroundColor DarkGray
    Write-Host "  Rappel securite: n'exposez jamais MAPBOX_TOKEN cote frontend." -ForegroundColor DarkGray

    $mapbox = Read-Secret -Label "MAPBOX_TOKEN (backend uniquement)" `
                          -Existing $current["MAPBOX_TOKEN"] -ExpectedPrefix "pk."
    Set-EnvValue -Path $BackendEnvFile -Key "MAPBOX_TOKEN" -Value $mapbox

    # SendGrid
    Write-Host ""
    Write-Host "SendGrid" -ForegroundColor Cyan
    Write-Host "  Sender verification: $SendGridSenderVerificationUrl" -ForegroundColor DarkGray
    Write-Host "  API keys: $SendGridApiKeysUrl" -ForegroundColor DarkGray
    Write-Host "  Variables: SENDGRID_API_KEY, EMAIL_FROM, FRONTEND_URL" -ForegroundColor DarkGray
    Write-Host "  Rappel securite: ne partagez jamais SENDGRID_API_KEY." -ForegroundColor DarkGray

    $sendgridApiKey = Read-Secret -Label "SENDGRID_API_KEY (backend)" `
                                  -Existing $current["SENDGRID_API_KEY"] -ExpectedPrefix "SG."
    $emailFrom = Read-OptionalValue -Label "EMAIL_FROM (backend)" `
                                    -Existing $current["EMAIL_FROM"]
    $frontendUrl = Read-OptionalValue -Label "FRONTEND_URL (backend)" `
                                      -Existing $current["FRONTEND_URL"] `
                                      -DefaultValue $FrontendDefaultUrl `
                                      -ExpectedPrefix "http://localhost:"

    Set-EnvValue -Path $BackendEnvFile -Key "SENDGRID_API_KEY" -Value $sendgridApiKey
    Set-EnvValue -Path $BackendEnvFile -Key "EMAIL_FROM" -Value $emailFrom
    Set-EnvValue -Path $BackendEnvFile -Key "FRONTEND_URL" -Value $frontendUrl

    # Refresh map for summaries and validations
    $current = Read-EnvMap -Path $BackendEnvFile

    if ([string]::IsNullOrWhiteSpace($current["MAPBOX_TOKEN"]) -or $current["MAPBOX_TOKEN"] -match 'CHANGE_ME|REPLACE_ME|xxx') {
        Write-Warn "MAPBOX_TOKEN vide. La geolocalisation ne fonctionnera pas tant qu'il ne sera pas defini."
        $MissingVars.Add("backend/.env: MAPBOX_TOKEN") | Out-Null
    } else {
        Write-Ok "MAPBOX_TOKEN: " + (Mask-Secret $current["MAPBOX_TOKEN"])
    }

    if ([string]::IsNullOrWhiteSpace($current["STRIPE_SECRET_KEY"]) -or $current["STRIPE_SECRET_KEY"] -match 'REPLACE_ME') {
        Write-Warn "STRIPE_SECRET_KEY vide. Les paiements seront indisponibles."
        $MissingVars.Add("backend/.env: STRIPE_SECRET_KEY") | Out-Null
    } else {
        Write-Ok "STRIPE_SECRET_KEY: " + (Mask-Secret $current["STRIPE_SECRET_KEY"])
    }

    if ([string]::IsNullOrWhiteSpace($current["STRIPE_WEBHOOK_SECRET"]) -or $current["STRIPE_WEBHOOK_SECRET"] -match 'REPLACE_ME') {
        Write-Warn "STRIPE_WEBHOOK_SECRET vide. Lancez 'stripe listen' pour le recuperer."
        $MissingVars.Add("backend/.env: STRIPE_WEBHOOK_SECRET") | Out-Null
    } else {
        Write-Ok "STRIPE_WEBHOOK_SECRET: " + (Mask-Secret $current["STRIPE_WEBHOOK_SECRET"])
    }

    Write-Ok "STRIPE_API_VERSION: $($current["STRIPE_API_VERSION"])"
    Write-Ok "STRIPE_CURRENCY: $($current["STRIPE_CURRENCY"])"

    $googleOAuthEnabled = (-not [string]::IsNullOrWhiteSpace($current["GOOGLE_CLIENT_ID"])) -or `
                          (-not [string]::IsNullOrWhiteSpace($current["GOOGLE_CLIENT_SECRET"])) -or `
                          (-not [string]::IsNullOrWhiteSpace($current["GOOGLE_CALLBACK_URL"]))

    if ($googleOAuthEnabled) {
        if ([string]::IsNullOrWhiteSpace($current["GOOGLE_CLIENT_ID"])) {
            Write-Warn "GOOGLE_CLIENT_ID vide alors que Google OAuth semble active."
        } else {
            Write-Ok "GOOGLE_CLIENT_ID configure."
        }
        if ([string]::IsNullOrWhiteSpace($current["GOOGLE_CLIENT_SECRET"])) {
            Write-Warn "GOOGLE_CLIENT_SECRET vide alors que Google OAuth semble active."
        } else {
            Write-Ok "GOOGLE_CLIENT_SECRET configure (valeur masquee)."
        }
        if ([string]::IsNullOrWhiteSpace($current["GOOGLE_CALLBACK_URL"])) {
            Write-Warn "GOOGLE_CALLBACK_URL vide alors que Google OAuth semble active."
        } else {
            Write-Ok "GOOGLE_CALLBACK_URL: $($current["GOOGLE_CALLBACK_URL"])"
        }
    } else {
        Write-Step "Google OAuth non configure (variables vides)."
    }

    if ([string]::IsNullOrWhiteSpace($current["SENDGRID_API_KEY"])) {
        Write-Step "SendGrid non configure (SENDGRID_API_KEY vide)."
    } else {
        Write-Ok "SENDGRID_API_KEY configure (valeur masquee)."
        if ([string]::IsNullOrWhiteSpace($current["EMAIL_FROM"])) {
            Write-Warn "EMAIL_FROM vide alors que SENDGRID_API_KEY est defini."
        } else {
            Write-Ok "EMAIL_FROM: $($current["EMAIL_FROM"])"
        }
    }
}

function Configure-FrontendEnv {
    Write-Section "7. Configuration frontend/.env"

    $created = Ensure-EnvFromExample -EnvPath $FrontendEnvFile -ExamplePath $FrontendEnvExample
    if ($created) { Write-Step "frontend/.env cree depuis .env.example." }
    else          { Write-Step "frontend/.env present, mise a jour des variables." }

    $current = Read-EnvMap -Path $FrontendEnvFile

    # VITE_API_BASE_URL (nom reel utilise par frontend/src/lib/config.ts)
    $apiBase = $current["VITE_API_BASE_URL"]
    if ([string]::IsNullOrWhiteSpace($apiBase)) {
        Set-EnvVar -Path $FrontendEnvFile -Key "VITE_API_BASE_URL" -Value "http://localhost:3000/api/v1"
        Write-Ok "VITE_API_BASE_URL initialise."
    } else {
        Write-Ok "VITE_API_BASE_URL conserve."
    }

    # VITE_STRIPE_PUBLISHABLE_KEY (lue par frontend/src/lib/config.ts -> Stripe Elements)
    $stripePub = Read-Secret -Label "VITE_STRIPE_PUBLISHABLE_KEY (frontend - Stripe Elements)" `
                             -Existing $current["VITE_STRIPE_PUBLISHABLE_KEY"] -ExpectedPrefix "pk_"
    if ([string]::IsNullOrWhiteSpace($stripePub) -or $stripePub -match 'pk_test_xxx|REPLACE_ME') {
        Write-Warn "VITE_STRIPE_PUBLISHABLE_KEY vide. Stripe Elements ne s'initialisera pas cote frontend."
        $MissingVars.Add("frontend/.env: VITE_STRIPE_PUBLISHABLE_KEY") | Out-Null
    } else {
        Set-EnvVar -Path $FrontendEnvFile -Key "VITE_STRIPE_PUBLISHABLE_KEY" -Value $stripePub
        Write-Ok "VITE_STRIPE_PUBLISHABLE_KEY: " + (Mask-Secret $stripePub)
    }

    Write-Host ""
    Write-Host "  Mapbox est utilise via le proxy backend (/api/v1/geocoding/*)." -ForegroundColor Yellow
    Write-Host "  Aucun token Mapbox ne doit etre expose cote frontend." -ForegroundColor Yellow
}

function Validate-EnvFiles {
    Write-Section "8. Validation des fichiers .env"

    $backendRequired = @("DATABASE_URL","JWT_SECRET","MAPBOX_TOKEN","STRIPE_SECRET_KEY","STRIPE_WEBHOOK_SECRET","REDIS_HOST","REDIS_PORT")
    $backendMap = Read-EnvMap -Path $BackendEnvFile
    foreach ($k in $backendRequired) {
        $v = $backendMap[$k]
        if ([string]::IsNullOrWhiteSpace($v) -or $v -match 'CHANGE_ME|REPLACE_ME|xxx') {
            Write-Warn "backend/.env -> $k manquant ou placeholder."
            $MissingVars.Add("backend/.env: $k") | Out-Null
        } else {
            Write-Ok "backend/.env -> $k OK."
        }
    }

    $stripeApiVersion = $backendMap["STRIPE_API_VERSION"]
    if ([string]::IsNullOrWhiteSpace($stripeApiVersion)) {
        Write-Warn "backend/.env -> STRIPE_API_VERSION manquant. Utilisez une version Stripe explicite."
        $MissingVars.Add("backend/.env: STRIPE_API_VERSION") | Out-Null
    } else {
        Write-Ok "backend/.env -> STRIPE_API_VERSION OK."
    }

    $stripeCurrency = $backendMap["STRIPE_CURRENCY"]
    if ([string]::IsNullOrWhiteSpace($stripeCurrency)) {
        Write-Warn "backend/.env -> STRIPE_CURRENCY manquant."
        $MissingVars.Add("backend/.env: STRIPE_CURRENCY") | Out-Null
    } else {
        Write-Ok "backend/.env -> STRIPE_CURRENCY OK."
    }

    $googleKeys = @("GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","GOOGLE_CALLBACK_URL")
    $googleOAuthEnabled = $false
    foreach ($k in $googleKeys) {
        $v = $backendMap[$k]
        if (-not [string]::IsNullOrWhiteSpace($v) -and $v -notmatch 'CHANGE_ME|REPLACE_ME|xxx') {
            $googleOAuthEnabled = $true
            break
        }
    }
    if ($googleOAuthEnabled) {
        foreach ($k in $googleKeys) {
            $v = $backendMap[$k]
            if ([string]::IsNullOrWhiteSpace($v) -or $v -match 'CHANGE_ME|REPLACE_ME|xxx') {
                Write-Warn "backend/.env -> $k manquant ou placeholder (Google OAuth active)."
                $MissingVars.Add("backend/.env: $k") | Out-Null
            } else {
                Write-Ok "backend/.env -> $k OK (Google OAuth)."
            }
        }
    } else {
        Write-Step "Google OAuth non active (aucune variable GOOGLE_* renseignee)."
    }

    $sendgridApiKey = $backendMap["SENDGRID_API_KEY"]
    if (-not [string]::IsNullOrWhiteSpace($sendgridApiKey)) {
        foreach ($k in @("EMAIL_FROM","FRONTEND_URL")) {
            $v = $backendMap[$k]
            if ([string]::IsNullOrWhiteSpace($v) -or $v -match 'CHANGE_ME|REPLACE_ME|xxx') {
                Write-Warn "backend/.env -> $k manquant ou placeholder (SendGrid active)."
                $MissingVars.Add("backend/.env: $k") | Out-Null
            } else {
                Write-Ok "backend/.env -> $k OK (SendGrid)."
            }
        }
    } else {
        Write-Step "SendGrid non active (SENDGRID_API_KEY vide)."
    }

    $frontendRequired = @("VITE_API_BASE_URL","VITE_STRIPE_PUBLISHABLE_KEY")
    $frontendMap = Read-EnvMap -Path $FrontendEnvFile
    foreach ($k in $frontendRequired) {
        $v = $frontendMap[$k]
        if ([string]::IsNullOrWhiteSpace($v) -or $v -match 'pk_test_xxx|REPLACE_ME') {
            Write-Warn "frontend/.env -> $k manquant ou placeholder."
            $MissingVars.Add("frontend/.env: $k") | Out-Null
        } else {
            Write-Ok "frontend/.env -> $k OK."
        }
    }

    if ($frontendMap.Contains("VITE_MAPBOX_TOKEN") -or $frontendMap.Contains("MAPBOX_TOKEN")) {
        Write-Warn "Token Mapbox detecte dans frontend/.env. Supprimez-le: Mapbox passe par le backend."
    }
}

function Install-Dependencies {
    Write-Section "9. Installation des dependances"
    Invoke-CheckedCommand -Command "npm" -Arguments @("install","--prefix",$BackendDir) `
        -FailureMessage "Echec npm install backend"
    Write-Ok "Backend: dependances installees."
    Invoke-CheckedCommand -Command "npm" -Arguments @("install","--prefix",$FrontendDir) `
        -FailureMessage "Echec npm install frontend"
    Write-Ok "Frontend: dependances installees."
}

function Run-Prisma {
    Write-Section "10. Prisma"
    Push-Location $BackendDir
    try {
        Invoke-CheckedCommand -Command "npx" -Arguments @("prisma","generate") `
            -FailureMessage "Echec prisma generate"
        Invoke-CheckedCommand -Command "npx" -Arguments @("prisma","migrate","deploy") `
            -FailureMessage "Echec prisma migrate deploy"
        $script:PrismaSucceeded = $true
    } catch {
        throw "Prisma a echoue. DATABASE_URL: $MaskedDbUrl. Detail: $($_.Exception.Message)"
    } finally { Pop-Location }
    Write-Ok "Prisma: client genere, migrations appliquees."
}

function Build-Apps {
    Write-Section "11. Build backend + frontend"
    Invoke-CheckedCommand -Command "npm" -Arguments @("run","build","--prefix",$BackendDir) `
        -FailureMessage "Echec build backend"
    Write-Ok "Backend build OK."
    Invoke-CheckedCommand -Command "npm" -Arguments @("run","build","--prefix",$FrontendDir) `
        -FailureMessage "Echec build frontend"
    Write-Ok "Frontend build OK."
}

function Show-FinalSummary {
    Write-Section "12. Resume final"

    $running = Get-DockerContainerName -Name $ContainerName -RunningOnly
    if ($running -ne $ContainerName) { throw "Conteneur $ContainerName non actif." }

    $rawPort = & docker port $ContainerName "5432/tcp" 2>$null
    if ($null -eq $rawPort) { $portBinding = "" }
    else {
        if ($rawPort -is [System.Array]) { $rawPort = ($rawPort -join "`n") }
        $portBinding = ([string]$rawPort).Trim()
    }
    if ([string]::IsNullOrWhiteSpace($portBinding)) { $portBinding = "localhost:$DbHostPort" }

    $redisRunning = Get-DockerContainerName -Name $RedisContainerName -RunningOnly
    if ($redisRunning -ne $RedisContainerName) { throw "Conteneur $RedisContainerName non actif." }

    Write-Host ""
    Write-Host "  Conteneur Postgres : $running"
    Write-Host "  Port               : $portBinding"
    Write-Host "  Database URL       : $MaskedDbUrl"
    Write-Host "  Conteneur Redis    : $redisRunning (localhost:$RedisPort)"
    Write-Host ("  Prisma             : " + ($(if ($PrismaSucceeded) { "succes" } else { "echec" })))

    if ($MissingVars.Count -gt 0) {
        Write-Host ""
        Write-Host "Variables manquantes ou placeholders detectes :" -ForegroundColor Yellow
        $MissingVars | Sort-Object -Unique | ForEach-Object { Write-Host "  - $_" -ForegroundColor Yellow }
        Write-Host "Relancez setup.ps1 pour les renseigner, ou editez les .env manuellement." -ForegroundColor Yellow
    }

    Write-Host ""
    Write-Host "Pour lancer le projet :" -ForegroundColor Cyan
    Write-Host "  Backend  : npm run start:dev --prefix backend"
    Write-Host "  Frontend : npm run dev --prefix frontend"
    Write-Host ""
    Write-Host "Pour les webhooks Stripe en local :" -ForegroundColor Cyan
    Write-Host "  1) Installer Stripe CLI : https://stripe.com/docs/stripe-cli"
    Write-Host "  2) stripe login"
    Write-Host "  3) stripe listen --forward-to localhost:3000/api/v1/payment/webhook"
    Write-Host "  4) Copier le whsec_... affiche dans backend/.env (STRIPE_WEBHOOK_SECRET) puis relancer setup.ps1"
    Write-Host ""
    Write-Host "Setup termine avec succes. Backend pret." -ForegroundColor Green
}

# ---------- Pipeline ----------
try {
    Write-Host "Setup covoiturage-06" -ForegroundColor Cyan
    if ($NonInteractive) { Write-Host "Mode: NON-INTERACTIF (aucune saisie demandee)." -ForegroundColor DarkGray }
    else                 { Write-Host "Mode: INTERACTIF (configuration Google/Stripe/Mapbox/SendGrid)." -ForegroundColor DarkGray }

    Ensure-ProjectStructure
    Ensure-GitIgnoreEntries
    Test-DockerReady
    Start-PostgresContainer
    Start-RedisContainer
    Wait-ForDatabaseReady
    Configure-BackendEnv
    $AdminSeedConfig = Configure-AdminAccount
    Configure-FrontendEnv
    Validate-EnvFiles
    Install-Dependencies
    Run-Prisma
    Invoke-AdminSeed -Config $AdminSeedConfig
    Build-Apps
    Show-FinalSummary
} catch {
    Fail $_.Exception.Message
}
