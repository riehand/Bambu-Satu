param([switch]$SelfTest)
$ErrorActionPreference='Stop'
try {
 if ($env:OS -ne 'Windows_NT') { throw 'WINDOWS_REQUIRED' }
 $root=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'WellBeingHub-ChatbotProvisioning'
 $check=[IO.DirectoryInfo]::new($root)
 while($null -ne $check) { if($check.Exists -and ($check.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'REPARSE_POINT'}; $check=$check.Parent }
 if(-not(Test-Path -LiteralPath $root)){ New-Item -ItemType Directory -Path $root | Out-Null }
 $sid=[Security.Principal.WindowsIdentity]::GetCurrent().User
 $acl=[Security.AccessControl.DirectorySecurity]::new()
 $acl.SetAccessRuleProtection($true,$false)
 foreach($identity in @($sid,[Security.Principal.SecurityIdentifier]::new('S-1-5-18'))) {
  $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($identity,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))
 }
 $dir=Get-Item -LiteralPath $root
 $dir.SetAccessControl($acl)
 $actual=$dir.GetAccessControl([Security.AccessControl.AccessControlSections]::Access)
 $rules=@($actual.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]))
 if(-not $actual.AreAccessRulesProtected -or $rules.Count -ne 2){throw 'ACL'}
 foreach($rule in $rules){if($rule.IdentityReference -notin @($sid.Value,'S-1-5-18') -or $rule.AccessControlType -ne 'Allow' -or $rule.FileSystemRights -ne 'FullControl' -or $rule.IsInherited){throw 'ACL'}}
 $plain=if($SelfTest){'{"synthetic":"NONSECRET-LOCAL-SELFTEST"}'}else{[Console]::In.ReadToEnd()}
 if([string]::IsNullOrWhiteSpace($plain)){throw 'EMPTY'}
 $sha=[Security.Cryptography.SHA256]::Create()
 $expected=[Convert]::ToBase64String($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($plain)))
 $secure=ConvertTo-SecureString $plain -AsPlainText -Force
 try{$encrypted=ConvertFrom-SecureString $secure}finally{$secure.Dispose();$plain=$null}
 $name=if($SelfTest){'selftest-'+[Guid]::NewGuid().ToString('N')}else{'pending-'+[Guid]::NewGuid().ToString('N')}
 $temp=Join-Path $root ($name+'.tmp');$dest=Join-Path $root ($name+'.dpapi')
 try{
  $stream=[IO.File]::Open($temp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
  try{$bytes=[Text.Encoding]::UTF8.GetBytes($encrypted);$stream.Write($bytes,0,$bytes.Length);$stream.Flush($true)}finally{$stream.Dispose()}
  [IO.File]::Move($temp,$dest)
  # Round-trip DPAPI without exposing the plaintext or secret.
  $probe=ConvertTo-SecureString ([IO.File]::ReadAllText($dest))
  $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($probe)
  try{
   $restored=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
   $observed=[Convert]::ToBase64String($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($restored)))
   if($observed -cne $expected){throw 'DPAPI'}
  }finally{$restored=$null;[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$probe.Dispose();$sha.Dispose()}

  if($SelfTest){Remove-Item -LiteralPath $dest}
 }finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp}}
 [Console]::Out.WriteLine('SEALED')
}catch{[Console]::Error.WriteLine('PRIVATE_STORE_FAILED');exit 1}
