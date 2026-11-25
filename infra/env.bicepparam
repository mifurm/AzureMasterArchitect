using './main.bicep'

// Environment-driven parameters for command-line and pipeline deployments (az deployment group ...,
// scripts/ci/provision-infra.sh). The variable names match the ones azd already maps in
// main.parameters.json, so both deployment paths read the same configuration.

param environmentName = readEnvironmentVariable('AZURE_ENV_NAME', 'dev')
param location = readEnvironmentVariable('AZURE_LOCATION')
param aiServicesLocation = readEnvironmentVariable('AZURE_AI_SERVICES_LOCATION', '')
param containerImage = readEnvironmentVariable('SERVICE_WEB_IMAGE_NAME', '')
param publicDemoIngress = readEnvironmentVariable('PUBLIC_DEMO_INGRESS', '')
param fabricWorkspaceId = readEnvironmentVariable('FABRIC_WORKSPACE_ID', '')
param fabricReportId = readEnvironmentVariable('FABRIC_REPORT_ID', '')
param fabricTenantId = readEnvironmentVariable('FABRIC_TENANT_ID', '')
param databaseAdminPassword = readEnvironmentVariable('DATABASE_ADMIN_PASSWORD')
