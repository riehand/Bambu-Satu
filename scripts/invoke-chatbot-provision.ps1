param([ValidateSet('preflight','provision')][string]$Mode='preflight',[switch]$ProvisionPasswordIfMissing)
$ErrorActionPreference='Stop'
$wrapperStage='PRIVATE_INPUT'
function Write-SafeResult([string]$text) {
 $result=$text.Trim() | ConvertFrom-Json
 if($result.status -notin @('PREFLIGHT_PASS','PREFLIGHT_FAILED','DORMANT_COMMITTED_VERIFIED','COMMIT_UNKNOWN_STOP','COMMITTED_VERIFICATION_BLOCKED','PROVISIONING_STOPPED_BEFORE_COMMIT')){throw 'INVALID_CHILD_OUTPUT'}
 $safe=[ordered]@{status=$result.status;mode=$Mode}
 foreach($field in @('stage','code','action','secretPackage')) {
  $value=$result.$field
  if($null -ne $value){if($value -isnot [string] -or $value -cnotmatch '^[A-Z][A-Z0-9_]{0,63}$'){throw 'INVALID_CHILD_OUTPUT'};$safe[$field]=$value}
 }
 if($result.mutated -is [bool] -or $result.mutated -ceq 'UNKNOWN'){$safe.mutated=$result.mutated}
 if($result.enabled -is [bool]){$safe.enabled=$result.enabled}
 if($result.status -ceq 'PREFLIGHT_FAILED' -and $result.code -ceq 'RLS_POLICY_BASELINE_MISMATCH' -and $null -ne $result.policyDiff){
  $safe.policyDiff=$result.policyDiff
 }
 [Console]::Out.WriteLine(($safe|ConvertTo-Json -Compress -Depth 8))
}

function Read-Private([string]$prompt){
 $secure=Read-Host $prompt -AsSecureString
 $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
 try{return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$secure.Dispose()}
}
try{
 if($env:OS -ne 'Windows_NT'){throw 'WINDOWS_REQUIRED'}
 $inputPlan=@{mode=$Mode;operatorUrl=(Read-Private 'Operator PostgreSQL URL project bofoowyzlnfhwcstlmgp (hidden)')}
 if($Mode -eq 'provision'){
  $inputPlan.authorization=Read-Host 'Type exactly PROVISION DORMANT bofoowyzlnfhwcstlmgp to authorize dormant mutation'
  $inputPlan.approvalReference=Read-Host 'Actual approved institutional reference (not a placeholder)'
  $inputPlan.backupReference=Read-Host 'Verified backup/recovery evidence reference'
  $inputPlan.backupVerified=(Read-Host 'Have you verified access, integrity and restore procedure? Type VERIFIED') -ceq 'VERIFIED'
  $inputPlan.websiteUrl=Read-Host 'Website origin (for local testing http://localhost:3000)'
  $inputPlan.provisionPassword=[bool]$ProvisionPasswordIfMissing
  if($ProvisionPasswordIfMissing){$inputPlan.noExistingCredential=(Read-Host 'No valid chatbot_app credential exists in the approved secret store? Type NO EXISTING CREDENTIAL') -ceq 'NO EXISTING CREDENTIAL'}
  else{$inputPlan.chatbotUrl=Read-Private 'Existing chatbot_app PostgreSQL URL (hidden; tested before mutation)'}
 }
 $start=[Diagnostics.ProcessStartInfo]::new()
 $start.FileName='node.exe';$start.Arguments='"'+(Join-Path $PSScriptRoot 'chatbot-provision.mjs')+'"'
 $start.UseShellExecute=$false;$start.CreateNoWindow=$true;$start.RedirectStandardInput=$true;$start.RedirectStandardOutput=$true;$start.RedirectStandardError=$true
 $utf8NoBom=[Text.UTF8Encoding]::new($false)
 $start.StandardOutputEncoding=$utf8NoBom;$start.StandardErrorEncoding=$utf8NoBom
 $wrapperStage='NODE_START'
 $process=[Diagnostics.Process]::Start($start)
 $output=$process.StandardOutput.ReadToEndAsync();$errors=$process.StandardError.ReadToEndAsync()
 $jsonBytes=$utf8NoBom.GetBytes(($inputPlan|ConvertTo-Json -Compress))
 $process.StandardInput.BaseStream.Write($jsonBytes,0,$jsonBytes.Length)
 $process.StandardInput.BaseStream.Flush();$process.StandardInput.Close();[Array]::Clear($jsonBytes,0,$jsonBytes.Length);$inputPlan=$null
 $wrapperStage='CHILD_WAIT'
 if(-not $process.WaitForExit(120000)){ $process.Kill();throw 'TIMEOUT_UNKNOWN_COMMIT_DO_NOT_RETRY' }
 $wrapperStage='CHILD_OUTPUT'
 if($process.ExitCode -eq 0){Write-SafeResult $output.Result}
 elseif(-not [string]::IsNullOrWhiteSpace($output.Result)){Write-SafeResult $output.Result}
 else{Write-SafeResult $errors.Result}
 if($process.ExitCode -ne 0){exit 1}
}catch{
 $uncertain=$Mode -eq 'provision' -and $wrapperStage -in @('CHILD_WAIT','CHILD_OUTPUT')
 $errCode=if($_.Exception.Message -eq 'INVALID_CHILD_OUTPUT'){'CHILD_OUTPUT_INVALID'}elseif($_.Exception.Message -eq 'TIMEOUT_UNKNOWN_COMMIT_DO_NOT_RETRY'){'CHILD_PROCESS_TIMEOUT'}elseif($wrapperStage -eq 'NODE_START'){'NODE_START_FAILED'}else{'POWERSHELL_WRAPPER_FAILURE'}
 $safe=@{status=if($Mode -eq 'preflight'){'PREFLIGHT_FAILED'}elseif($uncertain){'COMMIT_UNKNOWN_STOP'}else{'PROVISIONING_STOPPED_BEFORE_COMMIT'};mode=$Mode;stage=$wrapperStage;code=$errCode;mutated=if($uncertain){'UNKNOWN'}else{$false};action=if($uncertain){'PRESERVE_PACKAGE_RECONCILE_NO_RETRY'}else{'REVIEW_DIAGNOSTIC_NO_MUTATION'}}
 [Console]::Error.WriteLine(($safe|ConvertTo-Json -Compress));exit 1
}
finally{$inputPlan=$null}
