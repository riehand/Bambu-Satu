param([switch]$Replace)

$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Script ini membutuhkan Windows DPAPI.' }
$privateDirectory = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'WellBeingHub'
$tokenPath = Join-Path $privateDirectory 'supabase-management-token.dpapi'
if ((Test-Path -LiteralPath $tokenPath) -and -not $Replace) {
    throw 'Token privat sudah tersedia. File tidak ditimpa; lanjutkan verifikasi akses dengan Codex.'
}
if (-not (Test-Path -LiteralPath $privateDirectory)) {
    New-Item -ItemType Directory -Path $privateDirectory | Out-Null
}
$directory = Get-Item -LiteralPath $privateDirectory
if ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw 'Direktori privat tidak boleh berupa junction atau symbolic link.'
}
$currentSid = [Security.Principal.WindowsIdentity]::GetCurrent().User
$systemSid = [Security.Principal.SecurityIdentifier]::new('S-1-5-18')
function Set-PrivateTokenDacl($item, [bool]$isDirectory) {
    # Persist only Access modifications. Never set Owner/Group or request Audit/SACL.
    if ($isDirectory) {
        $access = [Security.AccessControl.DirectorySecurity]::new()
        $inheritance = [Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit'
    } else {
        $access = [Security.AccessControl.FileSecurity]::new()
        $inheritance = [Security.AccessControl.InheritanceFlags]::None
    }
    $access.SetAccessRuleProtection($true, $false)
    foreach ($sid in @($currentSid, $systemSid)) {
        $access.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
            $sid, [Security.AccessControl.FileSystemRights]::FullControl,
            $inheritance, [Security.AccessControl.PropagationFlags]::None,
            [Security.AccessControl.AccessControlType]::Allow))
    }
    $item.SetAccessControl($access)
    $actual = $item.GetAccessControl([Security.AccessControl.AccessControlSections]::Access)
    $rules = @($actual.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
    if (-not $actual.AreAccessRulesProtected -or $rules.Count -ne 2) { throw 'DACL verification failed.' }
    foreach ($sid in @($currentSid, $systemSid)) {
        $match = @($rules | Where-Object {
            $_.IdentityReference -eq $sid -and -not $_.IsInherited -and
            $_.AccessControlType -eq [Security.AccessControl.AccessControlType]::Allow -and
            $_.FileSystemRights -eq [Security.AccessControl.FileSystemRights]::FullControl -and
            $_.InheritanceFlags -eq $inheritance
        })
        if ($match.Count -ne 1) { throw 'DACL verification failed.' }
    }
}
try {
    Set-PrivateTokenDacl $directory $true
    if (Test-Path -LiteralPath $tokenPath) {
        $existing = Get-Item -LiteralPath $tokenPath
        if ($existing.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Token reparse point.' }
        # Atomic replacement preserves the destination ACL: restrict it before replacing.
        # This changes permissions only, without reading/decrypting the existing token.
        Set-PrivateTokenDacl $existing $false
    }
} catch {
    throw 'DACL privat gagal diterapkan/diverifikasi. Operasi dihentikan sebelum meminta atau menulis token. Gunakan akun Windows pemilik folder; Administrator/SeSecurityPrivilege tidak diperlukan.'
}

$secureToken = Read-Host 'Tempel Supabase access token (input tersembunyi; jangan kirim melalui chat)' -AsSecureString
try {
    if ($secureToken.Length -eq 0) { throw 'Token kosong; tidak disimpan.' }
    # Without -Key, Windows encrypts with DPAPI for the current Windows user.
    $encrypted = ConvertFrom-SecureString -SecureString $secureToken
    if ((Test-Path -LiteralPath $tokenPath) -and ((Get-Item -LiteralPath $tokenPath).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw 'File token tidak boleh berupa symbolic link.'
    }
    $writePath = Join-Path $privateDirectory ('token-' + [Guid]::NewGuid().ToString('N') + '.tmp')
    try {
      $stream = [IO.File]::Open($writePath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
      try {
        $bytes = [Text.Encoding]::UTF8.GetBytes($encrypted)
        $stream.Write($bytes, 0, $bytes.Length)
        $stream.Flush($true)
      } finally { $stream.Dispose() }
        if (Test-Path -LiteralPath $tokenPath) {
            if (-not $Replace) { throw 'Token sudah ada; replacement tidak diizinkan.' }
            # PowerShell 5.1 converts $null to an empty string for this overload.
            [IO.File]::Replace($writePath, $tokenPath, [System.Management.Automation.Language.NullString]::Value)
        } else { [IO.File]::Move($writePath, $tokenPath) }
    } finally {
        if (Test-Path -LiteralPath $writePath) { Remove-Item -LiteralPath $writePath }
    }
    Write-Host 'Token tersimpan terenkripsi di luar repository, untuk pengguna Windows ini saja.'
    Write-Host 'Token belum diverifikasi. Beri tahu Codex: token sudah disiapkan. Jangan kirim nilainya.'
} finally { $secureToken.Dispose() }
