@description('Azure region for the application and supporting infrastructure.')
param location string = resourceGroup().location

@description('Azure region for Azure AI services. Omit or leave empty to use the application region.')
param aiServicesLocation string = location

@description('Azure Developer CLI environment name.')
param environmentName string = 'dev'

@description('Short resource name prefix.')
@minLength(2)
@maxLength(20)
param namePrefix string = 'northstar112'

@description('Application image published by Azure Developer CLI. Leave empty to provision with the public bootstrap image.')
param containerImage string = ''

@description('Set to true to expose the unauthenticated synthetic demo through the environment ingress. Empty or false limits app ingress to this Container Apps environment.')
@allowed([
  ''
  'false'
  'true'
])
param publicDemoIngress string = ''

@description('Minimum number of warm POC replicas.')
@minValue(0)
@maxValue(3)
param minReplicas int = 1

@description('Optional Fabric workspace UUID for authenticated Power BI embedding. Configure together with report and tenant IDs.')
param fabricWorkspaceId string = ''

@description('Optional Power BI report UUID.')
param fabricReportId string = ''

@description('Optional Microsoft Entra tenant UUID for the Power BI report.')
param fabricTenantId string = ''

@description('Unique PostgreSQL administrator password for this synthetic POC. Supply securely through DATABASE_ADMIN_PASSWORD; never commit a real value.')
@secure()
@minLength(16)
param databaseAdminPassword string

var speechLocation = empty(aiServicesLocation) ? location : aiServicesLocation
var bootstrapImage = 'mcr.microsoft.com/azuredocs/containerapps-helloworld:latest'
var isBootstrap = empty(containerImage) || containerImage == bootstrapImage
var containerPort = isBootstrap ? 80 : 3001
// Probes use the dependency-free liveness endpoint: a stopped database must not restart the replica or pull
// it from rotation, because the showcase works without it. GET /api/health is the deep check.
var healthPath = isBootstrap ? '/' : '/api/health/live'
var uniqueSuffix = uniqueString(resourceGroup().id)
var logName = '${namePrefix}-logs-${uniqueSuffix}'
var managedEnvironmentName = '${namePrefix}-env-${uniqueSuffix}'
var appName = '${namePrefix}-app-${uniqueSuffix}'
var speechName = toLower(replace('${namePrefix}speech${uniqueSuffix}', '-', ''))
var registryName = toLower(replace('${namePrefix}acr${uniqueSuffix}', '-', ''))
var databaseServerName = toLower('${namePrefix}-db-${uniqueSuffix}')
var databaseName = 'northstar112'
var databaseAdmin = 'northstaradmin'
var resourceTags = {
  'azd-env-name': environmentName
}
var acrPullRoleDefinitionId = subscriptionResourceId(
  'Microsoft.Authorization/roleDefinitions',
  '7f951dda-4ed3-4680-a7ca-43fe172d538d'
)

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: logName
  location: location
  tags: resourceTags
  properties: {
    retentionInDays: 30
    sku: {
      name: 'PerGB2018'
    }
  }
}

resource environment 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: managedEnvironmentName
  location: location
  tags: resourceTags
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
  }
}

resource speech 'Microsoft.CognitiveServices/accounts@2023-05-01' = {
  name: speechName
  location: speechLocation
  tags: resourceTags
  kind: 'SpeechServices'
  sku: {
    name: 'S0'
  }
  properties: {
    customSubDomainName: speechName
    disableLocalAuth: true
    publicNetworkAccess: 'Enabled'
    networkAcls: {
      defaultAction: 'Allow'
    }
  }
}

resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: registryName
  location: location
  tags: resourceTags
  sku: {
    name: 'Basic'
  }
  properties: {
    adminUserEnabled: false
    publicNetworkAccess: 'Enabled'
  }
}

resource maps 'Microsoft.Maps/accounts@2023-06-01' = {
  name: '${namePrefix}-maps-${uniqueSuffix}'
  location: 'global'
  tags: resourceTags
  sku: {
    name: 'G2'
  }
  properties: {
    disableLocalAuth: true
  }
}

resource registryIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: '${namePrefix}-pull-${uniqueSuffix}'
  location: location
  tags: resourceTags
}

resource registryPull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(registry.id, registryIdentity.id, 'acrpull')
  scope: registry
  properties: {
    principalId: registryIdentity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: acrPullRoleDefinitionId
  }
}

resource databaseServer 'Microsoft.DBforPostgreSQL/flexibleServers@2024-08-01' = {
  name: databaseServerName
  location: location
  tags: resourceTags
  sku: {
    name: 'Standard_B1ms'
    tier: 'Burstable'
  }
  properties: {
    version: '16'
    administratorLogin: databaseAdmin
    administratorLoginPassword: databaseAdminPassword
    storage: {
      storageSizeGB: 32
    }
    backup: {
      backupRetentionDays: 7
      geoRedundantBackup: 'Disabled'
    }
    network: {
      publicNetworkAccess: 'Enabled'
    }
    highAvailability: {
      mode: 'Disabled'
    }
    authConfig: {
      activeDirectoryAuth: 'Disabled'
      passwordAuth: 'Enabled'
    }
  }
}

resource database 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2024-08-01' = {
  parent: databaseServer
  name: databaseName
  properties: {
    charset: 'UTF8'
    collation: 'en_US.utf8'
  }
}

resource databaseAzureAccess 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2024-08-01' = {
  parent: databaseServer
  name: 'AllowAzureServices'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
}

resource app 'Microsoft.App/containerApps@2024-03-01' = {
  name: appName
  location: location
  tags: union(resourceTags, {
    'azd-service-name': 'web'
  })
  identity: {
    type: 'SystemAssigned, UserAssigned'
    userAssignedIdentities: {
      '${registryIdentity.id}': {}
    }
  }
  dependsOn: [
    registryPull
    database
    databaseAzureAccess
  ]
  properties: {
    managedEnvironmentId: environment.id
    configuration: {
      activeRevisionsMode: 'Single'
      secrets: [
        {
          name: 'database-url'
          value: 'postgresql://${databaseAdmin}:${uriComponent(databaseAdminPassword)}@${databaseServer.properties.fullyQualifiedDomainName}:5432/${databaseName}?sslmode=verify-full'
        }
      ]
      registries: [
        {
          server: registry.properties.loginServer
          identity: registryIdentity.id
        }
      ]
      ingress: {
        external: publicDemoIngress == 'true'
        targetPort: containerPort
        transport: 'auto'
        allowInsecure: false
        traffic: [
          {
            latestRevision: true
            weight: 100
          }
        ]
      }
    }
    template: {
      containers: [
        {
          name: 'northstar-112-poc'
          image: isBootstrap ? bootstrapImage : containerImage
          env: [
            {
              name: 'DATABASE_URL'
              secretRef: 'database-url'
            }
            {
              // Which server the application may start when the nightly stop has taken it down. It is a resource ID, not a secret;
              // starting it needs the role that scripts/ci/grant-database-start.sh gives the application's identity.
              name: 'DATABASE_SERVER_ID'
              value: databaseServer.id
            }
            {
              name: 'NODE_ENV'
              value: 'production'
            }
            {
              name: 'PORT'
              value: string(containerPort)
            }
            {
              name: 'POC_DATA_MODE'
              value: 'synthetic-only'
            }
            {
              name: 'AZURE_MAPS_CLIENT_ID'
              value: maps.properties.uniqueId
            }
            {
              name: 'FABRIC_WORKSPACE_ID'
              value: fabricWorkspaceId
            }
            {
              name: 'FABRIC_REPORT_ID'
              value: fabricReportId
            }
            {
              name: 'FABRIC_TENANT_ID'
              value: fabricTenantId
            }
            {
              name: 'SPEECH_REGION'
              value: speechLocation
            }
            {
              name: 'SPEECH_ENDPOINT'
              value: 'https://${speech.properties.customSubDomainName}.cognitiveservices.azure.com/'
            }
          ]
          probes: [
            {
              type: 'Liveness'
              httpGet: {
                path: healthPath
                port: containerPort
                scheme: 'HTTP'
              }
              initialDelaySeconds: 10
              periodSeconds: 20
            }
            {
              type: 'Readiness'
              httpGet: {
                path: healthPath
                port: containerPort
                scheme: 'HTTP'
              }
              initialDelaySeconds: 3
              periodSeconds: 10
            }
          ]
          resources: {
            cpu: json('0.5')
            memory: '1Gi'
          }
        }
      ]
      scale: {
        minReplicas: minReplicas
        maxReplicas: 3
        rules: [
          {
            name: 'http-concurrency'
            http: {
              metadata: {
                concurrentRequests: '40'
              }
            }
          }
        ]
      }
    }
  }
}

resource speechUser 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(speech.id, app.id, 'speech-user')
  scope: speech
  properties: {
    principalId: app.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      'f2dc8367-1007-4938-bd23-fe263f013447'
    )
  }
}

resource mapsReader 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(maps.id, app.id, 'azure-maps-data-reader')
  scope: maps
  properties: {
    principalId: app.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId(
      'Microsoft.Authorization/roleDefinitions',
      '423170ca-a8f6-4b0f-8487-9e4eb8f49bfa'
    )
  }
}

output applicationName string = app.name
output applicationUrl string = 'https://${app.properties.configuration.ingress.fqdn}'
output principalId string = app.identity.principalId
output speechAccountName string = speech.name
output speechAccountLocation string = speech.location
output mapsAccountName string = maps.name
output mapsClientId string = maps.properties.uniqueId
output AZURE_CONTAINER_REGISTRY_ENDPOINT string = registry.properties.loginServer
output AZURE_CONTAINER_REGISTRY_NAME string = registry.name
output SERVICE_WEB_NAME string = app.name
output SERVICE_WEB_URI string = 'https://${app.properties.configuration.ingress.fqdn}'
