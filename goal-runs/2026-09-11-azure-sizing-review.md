# Azure Compute Sizing Review

**Run status:** Incomplete - Azure query cap exceeded  
**Run date:** 2026-09-11  
**Intended evidence window:** 2026-08-12 through 2026-09-11  
**Subscription:** ME-MngEnvMCAP368530-michalfu-1  
**Subscription ID:** 24774a65-90c6-4c39-bbb1-6556b2b8804a  
**Subscription state:** Enabled

## Summary

The read-only inventory found four virtual machines and two Cosmos DB accounts.
It found no VM scale sets, App Service plans, Azure SQL resources, PostgreSQL
flexible servers, or MySQL flexible servers.

No sizing recommendation is made. The metric collection step exceeded the
40-call Azure query cap and did not return an auditable metric summary or full
query log. Treating the resources as resize candidates without that evidence
would be unsafe.

## Inventory

| Resource | Type | Resource group | Region | Current size | Outcome |
| --- | --- | --- | --- | --- | --- |
| `vm-test` | Virtual machine | `rg-apim-private-network` | `eastus` | Not captured | Insufficient evidence |
| `appgw-v2-vm-test` | Virtual machine | `rg-appgw-v2-apim-private-network` | `eastus` | Not captured | Insufficient evidence |
| `appgw-fw-v3-vm-test` | Virtual machine | `rg-appgw-fw-v3-apim-private-network` | `eastus` | Not captured | Insufficient evidence |
| `mfapi01-dev-swedencentral-testvm` | Virtual machine | `rg-mfapi01-dev-swedencentral` | `swedencentral` | Not captured | Insufficient evidence |
| `cosmosdb-wp-gps-dev-001` | Cosmos DB account | `rg-wp-gps-sidi4whdd3ewi` | `swedencentral` | Not captured | Insufficient evidence |
| `cosmos-wp-gps-eggg76xdpwd2k` | Cosmos DB account | `rg-wp-gps-sidi4whdd3ewi` | `swedencentral` | Not captured | Insufficient evidence |

## Sizing Evidence

### Virtual machines

No auditable 30-day CPU, memory, disk, or network summary was returned. Azure
platform metrics do not normally provide guest memory utilization unless guest
monitoring has been configured. Memory availability was not verified in this
run.

### Cosmos DB accounts

No auditable 30-day normalized RU consumption, request, throttling, or latency
summary was returned. Provisioned or autoscale throughput was also not
captured.

### Cost effect

Not estimated. There is no supported resize recommendation to price.

## Finish-Line Checks

1. **Correct subscription: PASS**
   - Evidence: `az account show` returned the subscription name, ID, and
     `Enabled` state recorded above.

2. **Complete inventory: PASS for the requested resource categories**
   - Evidence: one subscription-wide resource inventory returned four VMs,
     zero VM scale sets, zero App Service plans, zero Azure SQL resources, zero
     PostgreSQL flexible servers, zero MySQL flexible servers, and two Cosmos
     DB accounts.

3. **Evidence window: FAIL**
   - Evidence: no auditable per-resource metric summary was returned.
   - Repair: on the next approved run, fetch inventory once, then issue at most
     one metrics request per resource and save each raw result before analysis.

4. **Supported outcome for every resource: PASS with gaps**
   - Evidence: all six resources are marked `Insufficient evidence` rather than
     receiving an unsupported recommendation.

5. **Safe recommendations: PASS**
   - Evidence: no resize recommendation was made from SKU or CPU alone.

6. **Output and boundaries: FAIL**
   - Evidence: this report exists and no Azure write action was requested, but
     the metric collector did not preserve a complete command log and exceeded
     the query cap.

## Gaps And Risks

- Current VM sizes and operating states were not returned in auditable output.
- VM memory telemetry availability is unknown.
- VM CPU, disk, and network evidence is missing.
- Cosmos DB throughput mode and utilization evidence are missing.
- Availability requirements and expected workload peaks were not provided.
- The exact number and identity of calls made by the metric collector were not
  returned. It reported using more than the 38 calls remaining after inventory.

## Query And Retry Log

The following two Azure CLI calls completed and returned auditable results:

```sh
az account show --query "{name:name,id:id,state:state}" -o json
az resource list --query "[?type=='Microsoft.Compute/virtualMachines' || type=='Microsoft.Compute/virtualMachineScaleSets' || type=='Microsoft.Web/serverfarms' || type=='Microsoft.Sql/servers' || type=='Microsoft.Sql/servers/databases' || type=='Microsoft.Sql/servers/elasticPools' || type=='Microsoft.DBforPostgreSQL/flexibleServers' || type=='Microsoft.DBforMySQL/flexibleServers' || type=='Microsoft.DocumentDB/databaseAccounts'].{name:name,type:type,resourceGroup:resourceGroup,location:location,id:id,sku:(sku.name || sku || properties.hardwareProfile.vmSize || properties.currentServiceObjectiveName || properties.databaseEdition || properties.tier),tags:tags}" -o json
```

A later read-only collection harness attempted VM details, Azure Monitor
metrics, Cosmos DB details, metrics, and an optional Advisor lookup. It reported
that it made more than 38 additional Azure CLI calls. It did not return the
individual commands, retry history, exact call count, or report-ready evidence.
No further Azure calls were made after that cap breach was reported.

## Stop-Cap Result

The run stopped because the maximum of 40 Azure query or metric calls was
exceeded. Failed checks remain failed. The report is intentionally incomplete.

For the next run, use a fixed call budget before execution:

- 1 account confirmation call;
- 1 resource inventory call;
- 1 VM detail call covering all VMs;
- no more than 1 metric call for each of the 6 resources;
- up to 2 corrective retries total;
- 1 optional Advisor call only after all required evidence is saved.

This plan requires at most 12 Azure calls and leaves room below the cap for a
small number of repairs.