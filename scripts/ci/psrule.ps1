#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Runs PSRule for Azure (Well-Architected rules) against the Bicep deployment in infra/.

.DESCRIPTION
  Expands infra/env.bicepparam (and the main.bicep it references) offline, evaluates it against
  PSRule.Rules.Azure using ps-rule.yaml, writes a Markdown summary (to $env:GITHUB_STEP_SUMMARY when set)
  and exits non-zero when a rule fails that is not suppressed in ps-rule.yaml. No Azure credentials are used
  and no real secret is read: the expansion runs with placeholder parameter values.

.EXAMPLE
  pwsh scripts/ci/psrule.ps1
#>
[CmdletBinding()]
param(
  [string] $ModuleVersion = '1.47.0',
  [string] $InputPath = 'infra/env.bicepparam',
  [string] $Option = 'ps-rule.yaml'
)

$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '../..')

if (-not (Get-Module -ListAvailable -Name PSRule.Rules.Azure | Where-Object { $_.Version -eq [version] $ModuleVersion })) {
  Write-Host "Installing PSRule.Rules.Azure $ModuleVersion"
  Install-Module -Name PSRule.Rules.Azure -RequiredVersion $ModuleVersion -Scope CurrentUser -Force -AcceptLicense
}
Import-Module PSRule.Rules.Azure -RequiredVersion $ModuleVersion

# The expansion only needs shape-correct values; these never reach Azure.
$placeholders = @{
  AZURE_ENV_NAME             = 'ci'
  AZURE_LOCATION             = 'italynorth'
  AZURE_AI_SERVICES_LOCATION = 'swedencentral'
  PUBLIC_DEMO_INGRESS        = 'true'
  DATABASE_ADMIN_PASSWORD    = 'psrule-expansion-placeholder-not-a-secret'
}
foreach ($name in $placeholders.Keys) {
  if (-not [Environment]::GetEnvironmentVariable($name)) { [Environment]::SetEnvironmentVariable($name, $placeholders[$name]) }
}

# Prefer a bicep binary already on PATH (the pipeline installs a pinned one); fall back to the Azure CLI's copy.
if (-not (Get-Command bicep -ErrorAction SilentlyContinue)) {
  $azBicep = Join-Path $HOME '.azure/bin'
  if (Test-Path (Join-Path $azBicep 'bicep')) { $env:PATH = "$azBicep$([IO.Path]::PathSeparator)$env:PATH" }
}

$results = @(Invoke-PSRule -InputPath $InputPath -Module PSRule.Rules.Azure -Option $Option -Format File -As Detail -WarningAction SilentlyContinue)
if ($results.Count -eq 0) { throw "PSRule evaluated no rules for $InputPath. The Bicep expansion failed or the input path is wrong." }

# Suppression groups match resources by name. Findings about the deployment itself are accepted here, one
# rule and one property at a time, so any other property the rule flags still fails the run.
$acceptedDeploymentFindings = @(
  @{ Rule = 'Azure.Deployment.AdminUsername'; Reason = "'administratorLogin'"; Why = 'The administrator login of an existing PostgreSQL flexible server cannot be changed.' }
)
$accepted = @($results | Where-Object {
    $result = $_
    $result.Outcome -eq 'Fail' -and @($acceptedDeploymentFindings | Where-Object { $_.Rule -eq $result.RuleName -and ($result.Reason -join ' ').Contains($_.Reason) }).Count -gt 0
  })
$failed = @($results | Where-Object { $_.Outcome -eq 'Fail' -and $accepted -notcontains $_ } | Sort-Object RuleName, TargetName)
$passed = @($results | Where-Object { $_.Outcome -eq 'Pass' })

# Suppressed results are not returned, so the accepted risks are listed from the suppression groups themselves.
$groupFile = Join-Path (Get-Location) '.ps-rule/accepted-risks.Rule.yaml'
$acceptedRules = @(Select-String -Path $groupFile -Pattern '^\s+- (Azure\.\S+)\s*$' | ForEach-Object { $_.Matches[0].Groups[1].Value }) +
  @($acceptedDeploymentFindings | ForEach-Object { $_.Rule })
$acceptedRules = @($acceptedRules | Sort-Object -Unique)

$summary = [System.Text.StringBuilder]::new()
[void] $summary.AppendLine('### Infrastructure rules (PSRule for Azure)')
[void] $summary.AppendLine('')
[void] $summary.AppendLine("Evaluated $($results.Count + $acceptedRules.Count) rule checks: **$($passed.Count) passed**, **$($acceptedRules.Count) accepted risks**, **$($failed.Count) failed**.")
if ($failed.Count -gt 0) {
  [void] $summary.AppendLine('')
  [void] $summary.AppendLine('| Rule | Resource | Reason |')
  [void] $summary.AppendLine('|---|---|---|')
  foreach ($result in $failed) {
    $reason = (($result.Reason | Select-Object -First 1) -replace '\|', '\|')
    [void] $summary.AppendLine("| $($result.RuleName) | $($result.TargetType) / $($result.TargetName) | $reason |")
  }
}
if ($acceptedRules.Count -gt 0) {
  [void] $summary.AppendLine('')
  [void] $summary.AppendLine('<details><summary>Accepted risks (see the infrastructure risk register in docs/cicd.md)</summary>')
  [void] $summary.AppendLine('')
  foreach ($rule in $acceptedRules) { [void] $summary.AppendLine("- $rule") }
  [void] $summary.AppendLine('')
  [void] $summary.AppendLine('</details>')
}

Write-Host $summary.ToString()
if ($env:GITHUB_STEP_SUMMARY) { Add-Content -Path $env:GITHUB_STEP_SUMMARY -Value $summary.ToString() }

foreach ($result in $failed) {
  $message = "$($result.RuleName): $($result.TargetType) $($result.TargetName) - $($result.Reason | Select-Object -First 1)"
  if ($env:GITHUB_ACTIONS) { Write-Host "::error file=infra/main.bicep,title=$($result.RuleName)::$message" } else { Write-Host "FAIL $message" }
}
if ($failed.Count -gt 0) { exit 1 }
