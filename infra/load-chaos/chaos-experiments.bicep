@description('Azure region for Chaos Studio experiments.')
param location string = resourceGroup().location

@description('Name of the Container App target to fault-inject in staging.')
param containerAppName string

@description('Environment name tag.')
param environmentName string = 'dev'

@description('Short resource name prefix.')
param namePrefix string = 'northstar112'

var uniqueSuffix = uniqueString(resourceGroup().id)

resource containerApp 'Microsoft.App/containerApps@2024-03-01' existing = {
  name: containerAppName
}

resource chaosTarget 'Microsoft.Chaos/targets@2024-01-01' = {
  name: 'Microsoft-ContainerApp'
  scope: containerApp
  properties: {}
}

resource chaosCapability 'Microsoft.Chaos/targets/capabilities@2024-01-01' = {
  name: 'Stop-1.0'
  parent: chaosTarget
}

resource experiment 'Microsoft.Chaos/experiments@2024-01-01' = {
  name: '${namePrefix}-chaos-aca-${uniqueSuffix}'
  location: location
  tags: {
    'azd-env-name': environmentName
    workload: 'resilience-verification'
  }
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    steps: [
      {
        name: 'Verify replica loss tolerance'
        branches: [
          {
            name: 'Stop one replica'
            actions: [
              {
                type: 'continuous'
                name: 'urn:csci:microsoft:containerApp:stop/1.0'
                duration: 'PT2M'
                parameters: []
                selectorId: 'aca-selector'
              }
            ]
          }
        ]
      }
    ]
    selectors: [
      {
        id: 'aca-selector'
        type: 'List'
        targets: [
          {
            id: chaosTarget.id
            type: 'ChaosTarget'
          }
        ]
      }
    ]
  }
  dependsOn: [
    chaosCapability
  ]
}

output experimentId string = experiment.id
