# CI/CD and shift-left security

GitHub Actions builds, tests, scans and deploys the application, and provisions its Azure infrastructure from
[`infra/main.bicep`](../infra/main.bicep). Nothing is stored as a long-lived secret: the pipeline signs in to Azure with
OpenID Connect, and every third-party tool it runs is pinned to a commit or a checksum.

## The pipelines

| Workflow | Runs on | What it does |
|---|---|---|
| [CI](../.github/workflows/ci.yml) | pull requests, called by Deploy, manual | Types, unit tests and production build on Node 22 and 24; the DocumentDB integration tests (pull requests and manual runs only); Bicep lint, parameter build and formatting. |
| [Security](../.github/workflows/security.yml) | pull requests, **every two hours (:37 UTC, even hours)**, **weekly (Mon 04:17 UTC)**, called by Deploy, manual | Two-hour runs check dependencies and rebuild, boot and scan the container; weekly and non-scheduled runs execute every shift-left gate below. |
| [Deploy](../.github/workflows/cd.yml) | push to `main` (documentation-only pushes are ignored), manual | CI and Security, then build and verify the image, then the AI evaluation and red team, then deploy to Azure. |
| [AI assurance](../.github/workflows/ai-assurance.yml) | pull requests that touch the AI code, **weekly (Mon 05:43 UTC)**, called by Deploy, manual | Attacks and evaluates the AI parts of the assistant; an optional step with the modes `gate`, `report` and `off` ([ai-assurance.md](./ai-assurance.md)). In a release it attacks the image that is about to be deployed. |
| [Infrastructure](../.github/workflows/infrastructure.yml) | manual | `plan` shows what the template would change (nothing is changed); `apply` provisions without releasing an image. |
| [Start database](../.github/workflows/start-database.yml) | manual | Starts the PostgreSQL server after the tenant's nightly stop, then waits until the application reports the database as ok. [start-database.sh](../scripts/ci/start-database.sh) does the work and also runs from a shell. |
| [Dependabot](../.github/dependabot.yml) | daily, including weekends; security fixes on new advisories | Native update jobs in GitHub Actions: npm at 04:07, Docker at 04:27, actions at 04:47 UTC. Version-update PRs have a 7-day cooldown; advisory-driven security PRs do not. |

```text
pull request ──► CI ┐
                    ├─► reviewer merges        (AI assurance also runs when the AI code changed)
                 Security ┘

push to main ──► CI ─┐
                     ├─► build ──► AI evaluation ──► deploy ──► infra (when infra/ changed) ──► push image ──► release ──► smoke test
                 Security ┘   │     and red team        │                                                          │
              image built, booted,  gate | report | off  └ tags the revision                          rollback to the previous image
              scanned, SBOM         attacks that image     ai-assurance=<mode>:<verdict>            if the new revision is unhealthy
```

## Security gates

Every gate fails the run. The same checks run on a developer machine with `npm run security`.

| Gate | Tool (pinned) | Catches | Configuration |
|---|---|---|---|
| Secrets | gitleaks 8.30.1 over the **whole git history** | Credentials and tokens in any commit | defaults |
| SAST | Semgrep 1.186.0, community rules `typescript`, `nodejs`, `react`, `owasp-top-ten`, `security-audit` | Injection, unsafe APIs, weak crypto in `src/` and `scripts/` | [security.yml](../.github/workflows/security.yml) |
| Dependencies | `npm audit` (production dependencies block), Trivy 0.76.2 on the lockfile (HIGH/CRITICAL with a fix) | Known vulnerable packages | `--ignore-unfixed` |
| SBOM | Trivy, CycloneDX | An inventory of the source dependencies and, on deploy, of the shipped image (artifacts, 90 days) | |
| Dockerfile | hadolint 2.15.1, Trivy config | Build-file mistakes, unpinned or root images | [.hadolint.yaml](../.hadolint.yaml), [.trivyignore.yaml](../.trivyignore.yaml) |
| Infrastructure | Bicep 0.49.2 linter with security rules as errors, PSRule for Azure 1.47.0 | Secrets in parameters or outputs, unused or unsafe constructs, Well-Architected findings | [infra/bicepconfig.json](../infra/bicepconfig.json), [ps-rule.yaml](../ps-rule.yaml) |
| Pipelines | actionlint 1.7.12, zizmor 1.33.1, shellcheck | Script injection, excessive token permissions, unpinned actions, shell bugs | [.github/zizmor.yml](../.github/zizmor.yml) |
| Container image | Trivy | Fixable HIGH/CRITICAL CVEs and any secret baked into a layer; the image must also boot, pass the smoke test and report a healthy `HEALTHCHECK` | [scripts/ci/verify-image.sh](../scripts/ci/verify-image.sh) |

The Bicep gate passes today because the accepted risks of the demonstration are written down: see the
[infrastructure risk register](#infrastructure-risk-register). Anything new fails the run.

### Run the gates before you push

```bash
brew install gitleaks trivy hadolint actionlint zizmor shellcheck semgrep   # once; PowerShell (pwsh) and the Azure CLI are also used
npm run hooks:install      # pre-commit hook: gitleaks on the staged changes, shellcheck, actionlint, hadolint
npm run security           # every gate above except the image scan, about 20 seconds
npm run verify             # typecheck, tests and build
npm run verify:image       # build the image, boot it, smoke-test it, scan it (needs Docker)
```

`npm audit` talks to the registry directly and does not work behind the Microsoft package feed proxy; `npm run security:deps`
uses Trivy instead, and the pipeline runs both. `npm run verify:image` builds for `linux/amd64`, which is what Container Apps
runs: on Apple Silicon that is emulated and slower, and an image built for arm64 cannot be pulled by the service
(`PLATFORM=linux/arm64` gives a quick local-only check; never push that image).

## One-time setup

The pipelines run the gates immediately. Deployment needs an Azure identity, created once by an owner of the subscription:

```bash
az login
gh auth login
scripts/ci/bootstrap-azure.sh --enforce-sha-pinning        # add --dry-run to see every command first
```

It is idempotent and creates:

1. a **user-assigned managed identity** `id-github-<repository>` in its own resource group `<environment resource group>-cicd`.
   The pipeline holds no rights on that group, so it can never edit the identity or its trust;
2. a **federated credential** that trusts only this repository's `production` environment (OpenID Connect, no secret). The
   subject must match the token exactly, and GitHub issues the immutable form `repo:<owner>@<owner id>/<repo>@<repo id>:environment:production`
   for newer repositories (it survives a rename and cannot be claimed by a re-created repository); the script reads the right
   prefix from the repository's OIDC settings, and a wrong subject fails at sign-in with `AADSTS700213`;
3. **Contributor** on the environment's resource group, and **Role Based Access Control Administrator** on it limited by a
   condition to the three role assignments `infra/main.bicep` itself creates (AcrPull, Speech User, Maps Data Reader, to
   service principals only). The pipeline cannot grant itself or anyone else Owner. The condition was tested as the identity
   itself, from a container instance: it can create the template's AcrPull assignment and delete it again, and it is denied
   Owner, User Access Administrator, Contributor, any role for a user, and anything outside the resource group;
4. the GitHub environment `production` (deployments from `main` only) and the repository variables the workflows read;
5. with `--enforce-sha-pinning`, the repository setting that makes GitHub reject any action not pinned to a commit SHA.

| Repository variable | Meaning |
|---|---|
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` | The identity and where it signs in. Not secrets. Deployment is skipped, with a warning, while `AZURE_CLIENT_ID` is unset. |
| `AZURE_RESOURCE_GROUP`, `AZURE_ENV_NAME` | The environment's resource group and its azd environment name (resource tags). |
| `AZURE_LOCATION`, `AZURE_AI_SERVICES_LOCATION` | Regions. They must match the existing resources; a resource cannot move. |
| `PUBLIC_DEMO_INGRESS` | `true` or `false`, **required**. It decides whether the demonstration is reachable from the internet, so an empty value is refused rather than silently making the ingress internal-only. |
| `FABRIC_WORKSPACE_ID`, `FABRIC_REPORT_ID`, `FABRIC_TENANT_ID` | Optional Power BI settings. |
| `AI_ASSURANCE` | Optional: `gate` (the default when unset), `report` or `off`. The standing mode of the AI evaluation and red team ([ai-assurance.md](./ai-assurance.md)). |
| `AI_ASSURANCE_CLIENT_ID`, `AI_ASSURANCE_ENDPOINT`, `AI_ASSURANCE_MODEL` | Optional, set together by `scripts/ci/bootstrap-ai-assurance.sh`: the live-model tier, with its own identity that can call one model and nothing else. |

There is no secret to configure. The database administrator password is read from the Container App's own `database-url` secret
and is only generated when an environment is first created, so it lives in Azure alone. To rotate it, add an
**environment secret** `DATABASE_ADMIN_PASSWORD` to `production` and run the Infrastructure workflow with `apply`; the
template then updates the server and the application secret together. Remove the secret afterwards.

To require a human approval for each deployment, add **required reviewers** to the `production` environment
(Settings, Environments).

## How a deployment works

1. **Gates.** CI and Security must pass. The image is then built from the `Dockerfile`, booted with embedded storage,
   smoke-tested, checked for a healthy `HEALTHCHECK` and scanned. This job holds **no Azure credentials**, so dependency code
   executed during the build can never reach them. The verified image travels to the deploy job as an artifact.
   **AI evaluation and red team.** Next, still without Azure credentials, the AI assurance workflow loads that same image,
   attacks its API, replays the scenario library and compares every score with the committed baseline. Its mode (`gate` by
   default, `report`, or `off` with a reason) decides whether a failure stops the release; the deploy job `needs` it
   ([ai-assurance.md](./ai-assurance.md)).
2. **Infrastructure, only when needed.** `infra/` changed since the last successful deployment (recorded as the
   `deployed-commit` tag on the Container App), no deployment is recorded, or you asked for it. The script
   [provision-infra.sh](../scripts/ci/provision-infra.sh) then:
   - starts the PostgreSQL server if the tenant's governance automation stopped it (a what-if and a deployment both fail
     with `ServerStoppedError` while it is stopped);
   - passes the image the app runs now back to the template, because an empty `containerImage` would reset the app to the
     public bootstrap image;
   - requests the plan as resource IDs only, so no secret-bearing payload is downloaded, and refuses a plan that would create
     a second database, registry or app next to an existing environment (almost always a naming mistake);
   - deploys `infra/main.bicep` with the environment variables mapped by [infra/env.bicepparam](../infra/env.bicepparam).
3. **Push.** The scanned image goes to the environment's registry as `northstar-112-poc/web-<env>:<commit>` and is
   deployed by digest.
4. **Release.** [deploy-app.sh](../scripts/ci/deploy-app.sh) runs `az containerapp update --image` with the revision suffix
   `g<commit>-r<run>-<attempt>`. Only the image changes, so a release neither needs the database to be running nor touches it.
   The revision must become Healthy with 100% of the traffic.
5. **Verify.** [smoke-test.sh](../scripts/ci/smoke-test.sh) checks the page, the bundle, the security headers and the API. A
   stopped database is a supported state: `GET /api/health` may answer `503 degraded` and saved-call routes `503` with
   `Retry-After`; anything else fails.
6. **Roll back.** If the revision is not healthy or the smoke test fails, the previous image is restored and verified, and
   the run still fails so the problem is seen.
7. **Record.** The commit is stored as the `deployed-commit` tag, and the AI assurance mode and verdict as the tag
   `ai-assurance=<mode>:<verdict>:run<id>`, so a revision says whether it was released with, without or despite the step.

A brand-new environment works from nothing: the first run provisions with the bootstrap image, pushes the real image, and
applies the template once more with it (port, probes and environment switch together), then releases. This was rehearsed
end to end against a throwaway environment: all 13 resources created, a generated database password accepted by both the
server and the application (`/api/health` reported the database ok), a release, and the automatic rollback of a deliberately
broken image (the service answered throughout).

### Operate it

| I want to | Do this |
|---|---|
| Deploy | Merge to `main`. |
| Redeploy the current commit | Actions, **Deploy**, Run workflow. |
| Release without the AI evaluation and red team (a hotfix) | Actions, **Deploy**, Run workflow, `ai_assurance: off` and a reason. The reason is recorded in the run, and the revision is tagged `ai-assurance=off:skipped`. |
| Make the AI step report-only, or turn it off for good | `gh variable set AI_ASSURANCE --body report` (or `off`). Unset means `gate`. |
| Release without touching infrastructure | Actions, **Deploy**, Run workflow, `infrastructure: never`. If `infra/` had changed, the `deployed-commit` tag does not advance, so the next run still provisions it. |
| Re-run a failed run | Re-run failed jobs, or all jobs (artifacts are overwritten). The verified image is kept for **one day**; if you add required reviewers, approve within a day or re-run from the start. |
| Preview an infrastructure change | Actions, **Infrastructure**, `plan`. |
| Re-apply a changed repository variable (for example `PUBLIC_DEMO_INGRESS`) | Actions, **Infrastructure**, `apply`. |
| Bring saved calls back after the nightly database stop | `gh workflow run start-database.yml`, then `gh run watch --exit-status` and pick the run (about three minutes from a stopped server), or Actions, **Start database**, Run workflow. It is done when `GET /api/health` reports the database as ok. It runs from `main` only, like every workflow that signs in to Azure, and waits for a deployment that is running. With an Azure session of your own: `AZURE_RESOURCE_GROUP=<rg> scripts/ci/start-database.sh`. The application's **Start database** button does the same from its own screen once the grant below has been made. |
| Let the application start the database (the **Start database** button) | Once, after the version with the button is deployed, by someone with Owner or User Access Administrator on the resource group: `scripts/ci/grant-database-start.sh --dry-run`, then without `--dry-run`. It reads `DATABASE_SERVER_ID` from the running application, creates the custom role *Northstar 112 Database Starter* (read the server, start it) and assigns it to the application's identity on that server only. The pipeline cannot do this: its identity may only assign the roles `infra/main.bicep` names and cannot create roles. Run it again if the Container App is re-created. Until then the button explains that the application is not allowed, and the workflow above works. |
| Roll back by hand | `az containerapp update -g <rg> -n <app> --image <earlier image> --revision-suffix rb1`. Earlier images stay in the registry as `<commit>` tags. |
| Find what runs now | `az containerapp show -g <rg> -n <app> --query "{image:properties.template.containers[0].image, commit:tags.\"deployed-commit\", ai:tags.\"ai-assurance\"}"` |

The Deploy workflow is serialized (one deployment at a time, none cancelled halfway). If a queued run is superseded, the next
run compares against the last recorded `deployed-commit`, so an infrastructure change is never skipped by accident.

## Supply-chain controls

- **Actions** are pinned to full commit SHAs, checked daily by Dependabot (7-day version-update cooldown), and `--enforce-sha-pinning`
  makes GitHub reject an unpinned one. The default token has no permissions; each job declares its own.
- **Scanners** are not installed through third-party actions. [tools.lock](../scripts/ci/tools.lock) pins each release
  artifact to a SHA-256 that [install-tools.sh](../scripts/ci/install-tools.sh) verifies, so a re-tagged or replaced upstream
  release cannot reach a runner. (The March 2026 compromise of the Trivy action and release is why.) To update a tool, bump
  its version, URL and digest together and let Security prove it.
- **Install scripts are off in CI** (`npm ci --ignore-scripts`), the build job has no cloud credentials, and the deploy job
  runs only the scanned image artifact.
- **The container image** pins its base by digest, starts `node` directly, and carries no npm, package cache or logs. Its
  runtime stage runs `apk upgrade`, so an Alpine fix published between two rebuilds of the base image does not hold up a
  release (the scan blocks a fixable HIGH finding).
- **Azure access** uses OpenID Connect with a federated credential scoped to one repository, one environment and one branch,
  and a delegated role-assignment condition. `scripts/ci/bootstrap-azure.sh` is the only place that grants it.

## Scheduled stack maintenance

The application uses TypeScript, React and Vite, an Express server on Node 22/Alpine, Azure identity/Key Vault/Speech/Maps
SDKs, and PostgreSQL, MongoDB, Redis and embedded PGlite clients. The update surface is the npm manifest and lockfile, both
Dockerfile base-image digests, and SHA-pinned GitHub Actions. Azure Container Apps, PostgreSQL and AI services are managed
resources defined in Bicep, not packages an npm update can patch.

The maintenance plan deliberately separates **finding**, **proposing** and **releasing**:

1. **Find:** every two hours Security audits production npm dependencies, reports development advisories, scans the lockfile,
   and rebuilds, boots and scans the image against current vulnerability data. Rebuilding also picks up Alpine fixes through
   `apk upgrade`. Full SAST, secret, infrastructure and workflow checks remain weekly and run on every PR and deployment.
2. **Propose:** native Dependabot checks npm, Docker and actions daily, including weekends. GitHub enforces a 24-hour minimum
   for version checks, even with custom cron; the two-hour cadence belongs to the Security workflow, not Dependabot.
   Security-fix PRs are advisory-driven and do not wait for the daily version check. Dependabot groups npm minor/patch version updates
   separately from security updates and leaves npm major upgrades as individual PRs. Docker updates stay on the current Node
   major; moving to a newer LTS needs a deliberate Dockerfile/CI change. Routine releases wait seven days to reduce
   newly-published-release risk; security fixes bypass that version-update cooldown. Native security updates require
   dependency alerts and automatic security fixes to be enabled in the repository settings.
3. **Validate and release:** Dependabot-authored PRs trigger the existing CI and Security workflows, including the Node 22/24
   test matrix, DocumentDB integration tests and container scan. A reviewer merges passing PRs; merging to `main` invokes the
   normal gated Azure deployment with smoke tests and rollback. Nothing force-installs a breaking dependency, auto-merges,
   or gives scheduled jobs write or Azure permissions. A scheduled rebuild alone does **not** release a new image.

This uses GitHub's built-in updater rather than a custom write-enabled action: no PAT, GitHub App secret or bot approval is
needed, and there is no `GITHUB_TOKEN`-created-PR trigger suppression to work around. The recurring scan retains the existing
SBOM artifact. Failed scans fail the Actions run; enable notifications for failed Actions and Dependabot alerts. GitHub
schedules are best effort, run on the default branch and can be delayed; two hours is a cadence, not a remediation SLA.
The two-hour container builds consume Actions minutes, so monitor usage, especially on the private free plan.
The anonymous Microsoft npm mirror is declared explicitly in Dependabot's registry list: its egress proxy otherwise blocks
the lockfile's host with `private_source_authentication_failure`, even though the feed itself requires no credentials.
Its empty `token` explicitly selects anonymous access while satisfying GitHub's registry configuration schema; no secret is
stored or sent. Check the `.github/dependabot.yml` check on the default-branch commit as well as Actions: a parser error
prevents updater jobs from being scheduled at all.
The test server's transitive MongoDB driver is overridden to the application's patched driver range: its older tilde pin
otherwise retains an advisory-affected 7.5 release. The upstream test-server 12 release fixes that range but is not yet
available from the mirror. Remove the override when upgrading to a test-server release whose driver range includes the
patched version; the DocumentDB integration suite validates both clients against the same driver in the meantime.

### Enable and operate

After merging the configuration to the default branch, enable the native security features once as a repository admin:

```bash
gh api --method PUT repos/mifurm/AzureMasterArchitect/vulnerability-alerts
gh api --method PUT repos/mifurm/AzureMasterArchitect/automated-security-fixes
gh api repos/mifurm/AzureMasterArchitect/automated-security-fixes  # enabled: true, paused: false
gh workflow run security.yml --ref main
gh run list --workflow security.yml --limit 5
gh run list --workflow "Dependabot Updates" --limit 5
```

In Settings, Code security, keep the dependency graph and Dependabot alerts/security updates enabled. In Actions,
**Dependabot Updates** shows each ecosystem's logs and provides **Check for updates** in the dependency graph's Dependabot
view when a run needs retrying. Review both the updater logs and Security: a green scan does not prove that an updater
successfully opened a PR, and no known advisory does not mean every dependency is current.

**Boundaries:** scanner binaries in [tools.lock](../scripts/ci/tools.lock), Semgrep/PSRule pins and Azure CLI extensions
are not automatically rewritten. Update their versions and verified checksums in reviewed PRs; Dependabot cannot maintain
arbitrary shell lockfiles. Review managed database engine support and Azure maintenance settings separately. Advisories
with no fix, incompatible majors, failed updater jobs and rejected PRs need an owner; this automation does not silently
waive them. In particular, an Alpine-only fix found during a scheduled rebuild needs a normal deployment to reach Azure.

## Infrastructure risk register

These are the PSRule findings accepted for the synthetic demonstration, listed in
[.ps-rule/accepted-risks.Rule.yaml](../.ps-rule/accepted-risks.Rule.yaml). They are what a production design changes
(see [Production gaps](../README.md#production-gaps)); a rule not listed here fails the pipeline.

| Rule | Why it is accepted here | Production fix |
|---|---|---|
| `Azure.ContainerApp.PublicAccess`, `RestrictIngress` | The demonstration is public on purpose (`PUBLIC_DEMO_INGRESS`); the app has no client authentication by default. | VNet-integrated environment, internal ingress behind Front Door or Application Gateway, `AUTH_REQUIRE=true` with Entra ID. |
| `Azure.ContainerApp.MinReplicas`, `AvailabilityZone` | One warm replica in a single-zone environment keeps the cost low. | Two or more replicas, zone-redundant environment. |
| `Azure.AI.PublicAccess`, `PrivateEndpoints` | The browser calls Speech with short-lived Entra tokens; local authentication is disabled. | Private endpoint and a network ACL, with a server-side speech relay. |
| `Azure.ACR.MinSku`, `GeoReplica`, `ExportPolicy` | The Basic registry costs least; pulls use a managed identity and the admin user is off. | Premium registry with private link and geo-replication. |
| `Azure.PostgreSQL.AAD`, `AADOnly` | The application connects with a password stored as a Container Apps secret. | Microsoft Entra authentication with the app's managed identity (this is also what the tenant's audit policy asks for). |
| `Azure.PostgreSQL.GeoRedundantBackup`, `ZoneRedundantHA`, `MaintenanceWindow` | A burstable single-zone server with local backups is enough for synthetic data. | General-purpose tier with zone-redundant HA, geo-redundant backup and a defined maintenance window. |
| `Azure.Log.Replication` | Not needed for a demonstration. | Replicate the workspace to a second region. |
| `Azure.Deployment.AdminUsername` (`administratorLogin`) | The administrator login of an existing flexible server cannot be changed. | Create the production server with a parameterised login, then move to Entra-only authentication. |

## Limits of this setup

- **GitHub plan.** The repository is private on a free plan, so code scanning (CodeQL), secret-scanning push protection,
  dependency review, branch protection and rulesets are not available; the gates above replace them in the pipeline.
  Because main cannot be protected, a direct push to `main` is gated only after the fact: deployment still waits for CI and
  Security, but an unreviewed commit can start that run. Move the repository to an organization or a Pro plan to require
  pull requests and these checks before merge.
- **Pull requests have no Azure access.** A what-if on a pull request would run the branch's workflow code with a deployment
  identity; use the Infrastructure workflow `plan` from `main` instead.
- **The lockfile resolves packages from Microsoft's public 1ES npm feed** (`ms-feed-25.pkgs.visualstudio.com`), which serves
  them anonymously and is reachable from Azure. The pipeline depends on it staying so, and `npm audit signatures` cannot verify
  packages from it.
- **Network dependencies at run time:** the Semgrep rule registry, PSGallery (PSRule), the Trivy vulnerability database and
  the npm advisory API. An outage of one fails the matching job; re-run it.
- **New environments need a region where Azure allocates the database SKU.** In the subscription used to build this,
  creating a Burstable `Standard_B1ms` PostgreSQL server failed in `italynorth` (`SkuNotAvailable`) and `swedencentral`
  (`RegionalAllocationFailed`) and worked in `northeurope`. The existing server is unaffected; `AZURE_LOCATION` selects the
  region of a new environment, and `AZURE_AI_SERVICES_LOCATION` the Speech region.
- **The nightly database stop** (see the README) does not affect releases. It does affect the Infrastructure workflow and
  infrastructure changes in Deploy, which start the server first and therefore take about two minutes longer at night.
  The server stays stopped until something starts it: the Start database workflow does that on demand, and so does the
  application's own **Start database** button (README, "When the database is stopped"). Nothing starts it on a
  schedule; a morning start would be an automation of its own (see the README).
- **The AI assurance step adds about five minutes to a release** (the image is loaded and attacked after the build) and its
  weekly run uses one more runner. In `report` or `off` mode it cannot stop a release, not even when a tier crashes (the
  jobs are `continue-on-error` then, and the verdict reads the missing result as an error and only warns). In `gate` mode a
  crashed harness blocks the release on purpose, because a step that cannot run must not read as a pass. A mode that is not
  `gate`, `report` or `off`, or `off` without a reason, fails the run in every mode.
