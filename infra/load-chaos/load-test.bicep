@description('Azure region for Azure Load Testing.')
param location string = resourceGroup().location

@description('Environment name tag.')
param environmentName string = 'dev'

@description('Short resource name prefix.')
param namePrefix string = 'northstar112'

var uniqueSuffix = uniqueString(resourceGroup().id)
var loadTestName = '${namePrefix}-load-${uniqueSuffix}'

resource loadTest 'Microsoft.LoadTestService/loadTests@2022-12-01' = {
  name: loadTestName
  location: location
  tags: {
    'azd-env-name': environmentName
    workload: 'rogue-call-flood-verification'
  }
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    description: 'Distributed multi-origin HTTP load verification for Northstar 112 (synthetic workload only).'
  }
}

output loadTestId string = loadTest.id
output loadTestName string = loadTest.name
