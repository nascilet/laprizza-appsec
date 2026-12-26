// LaPrizza on Azure Container Apps.
//
// The self-hosted deployment of the course project (infra/self-hosted, SYS user stories) mapped
// to managed services, with the same security controls:
//   entry proxy (SYS12)           external Container App, TLS at the platform ingress, HTTPS only
//   network allowlist (SYS02)     ingress IP restrictions of the proxy (allowedClientCidrs)
//   SPA, back end, planning        internal Container Apps, not reachable from the Internet
//   secrets (SYS01)               Key Vault, read by a managed identity; none in images or Git
//   images (SYS01)                private registry, pulled by managed identity, pinned by digest
//   database                      MongoDB Atlas M0 on Azure (atlas.sh): TLS, least-privilege users,
//                                 access list of the apps' egress; its URIs live in Key Vault
//   cloud backups (SYS13)         scheduled job, encrypted dump to immutable Blob Storage
//   backup alerts (SYS15)         log alert to the subscription owners
//   logs (A09)                    Log Analytics, 30 days, daily cap
//   cost                          monthly budget with alerts to the subscription owners
//
// Deployed in two phases by infra/azure/deploy.sh: the platform first (deployApps=false), then,
// once the images are in the registry, the applications (deployApps=true).

targetScope = 'resourceGroup'

@description('Azure region. The Azure for Students policy allows a few European regions.')
param location string = resourceGroup().location

@description('Short suffix that makes the global names unique.')
param suffix string = take(uniqueString(resourceGroup().id), 6)

@description('Phase 2: create the Container Apps and the backup job.')
param deployApps bool = false

@description('Object id of the person or pipeline running the deployment (Key Vault and registry access).')
param deployerPrincipalId string

@description('Image references pinned by digest (<registry>/<name>@sha256:...). Required when deployApps is true.')
param images object = {}

@description('Client networks allowed to reach the application (SYS02). Empty: open to the Internet.')
param allowedClientCidrs array = []

@description('Region of the backups storage: must differ from location (see backupStorage).')
param backupLocation string = 'italynorth'

@description('Egress addresses of the Container Apps environment: the only clients of the backups storage.')
param egressIps array = []

@description('GitHub repository (owner/name) allowed to deploy through OpenID Connect. Empty: none.')
param githubRepository string = ''

@description('Replicas kept running. 0 lets the apps scale to zero when idle (first request waits for a cold start).')
@minValue(0)
param minReplicas int = 0

@description('Monthly budget of the resource group, in the currency of the subscription.')
param budgetAmount int = 30

@description('First day of the current month (yyyy-MM-01), required by the budget.')
param budgetStartDate string

@secure()
param jwtSecret string
@secure()
param backendServiceToken string
@secure()
param planningServiceToken string
@secure()
param backupPassphrase string
@secure()
@description('SMTP account for the invitation e-mails (by default an Ethereal test inbox: nothing is delivered).')
param smtpUser string
@secure()
param smtpPassword string
param smtpHost string = 'smtp.ethereal.email'
@secure()
@description('Passwords of the bootstrap accounts: administrator, manager, staff, customer, managerCustomer.')
param bootstrapPasswords object

var tags = { application: 'laprizza', environment: 'production', managedBy: 'bicep' }

// Storage data planes accept only the Container Apps environment's egress addresses (added in
// phase 3 of deploy.sh, once they are known). Management operations (ARM) are not affected.
var storageIpRules = map(egressIps, ip => { value: ip, action: 'Allow' })
var backupContainerName = 'laprizza-backups'

// Built-in role definition ids
var roles = {
  acrPull: '7f951dda-4ed3-4680-a7ca-43fe172d538d'
  acrPush: '8311e382-0749-4cb8-b61a-304f252e45ec'
  keyVaultSecretsUser: '4633458b-17de-408a-b874-0445c86b69e6'
  keyVaultSecretsOfficer: 'b86a8fe4-44ce-4948-aee5-eccb2c155cd7'
  storageBlobDataContributor: 'ba92f5b4-2d11-453d-a403-e96b0029c9fe'
  contributor: 'b24988ac-6180-42a0-ab88-20f7382dd24c'
  reader: 'acdd72a7-3385-48ef-bd42-f606fba81ae7'
  managedIdentityOperator: 'f1a07417-d97a-45cb-824c-7a7467783830'
  logAnalyticsReader: '73c42c96-874c-492b-b04d-ab87d138a893'
}

// ---------------------------------------------------------------- logs (OWASP A09)

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'log-laprizza-${suffix}'
  location: location
  tags: tags
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
    workspaceCapping: { dailyQuotaGb: json('0.2') }
  }
}

// ---------------------------------------------------------------- identities (least privilege)

// Runtime identity of the applications: pulls images and reads their secrets, nothing else.
resource appsIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'id-laprizza-apps'
  location: location
  tags: tags
}

// Identity of the backup job: reads its two secrets and writes backups. The applications
// cannot touch the backups, and the job cannot pull other secrets.
resource backupIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'id-laprizza-backup'
  location: location
  tags: tags
}

// ---------------------------------------------------------------- container registry

resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: 'crlaprizza${suffix}'
  location: location
  tags: tags
  sku: { name: 'Basic' }
  properties: {
    adminUserEnabled: false // no shared registry password: pulls and pushes use Entra ID
  }
}

resource appsPull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(registry.id, appsIdentity.id, roles.acrPull)
  scope: registry
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.acrPull)
    principalId: appsIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource backupPull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(registry.id, backupIdentity.id, roles.acrPull)
  scope: registry
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.acrPull)
    principalId: backupIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource deployerPush 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(registry.id, deployerPrincipalId, roles.acrPush)
  scope: registry
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.acrPush)
    principalId: deployerPrincipalId
  }
}

// ---------------------------------------------------------------- secrets

resource vault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: 'kv-laprizza-${suffix}'
  location: location
  tags: tags
  properties: {
    tenantId: tenant().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true // access by role, per identity; no access policies
    enableSoftDelete: true
    softDeleteRetentionInDays: 7
    enablePurgeProtection: true // a deleted secret or vault cannot be purged before the retention ends
    publicNetworkAccess: 'Enabled' // Container Apps without a virtual network reach it over its public endpoint
  }
}

var secretValues = {
  'jwt-secret': jwtSecret
  'backend-service-token': backendServiceToken
  'planning-service-token': planningServiceToken
  'backup-passphrase': backupPassphrase
  'smtp-user': smtpUser
  'smtp-password': smtpPassword
  'bootstrap-administrator-password': bootstrapPasswords.administrator
  'bootstrap-manager-password': bootstrapPasswords.manager
  'bootstrap-staff-password': bootstrapPasswords.staff
  'bootstrap-customer-password': bootstrapPasswords.customer
  'bootstrap-manager-customer-password': bootstrapPasswords.managerCustomer
}

resource secrets 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = [for item in items(secretValues): {
  parent: vault
  name: item.key
  properties: { value: item.value, contentType: 'text/plain' }
}]

resource appsSecretsUser 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(vault.id, appsIdentity.id, roles.keyVaultSecretsUser)
  scope: vault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.keyVaultSecretsUser)
    principalId: appsIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// The database URIs are written by atlas.sh (the Atlas users are created there), not by this
// template. The backup job reads only its read-only database URI and the backup passphrase.
resource backupUriSecret 'Microsoft.KeyVault/vaults/secrets@2023-07-01' existing = {
  parent: vault
  name: 'mongodb-backup-uri'
}
resource backupPassphraseSecret 'Microsoft.KeyVault/vaults/secrets@2023-07-01' existing = {
  parent: vault
  name: 'backup-passphrase'
}
resource backupReadsUri 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (deployApps) {
  name: guid(vault.id, backupIdentity.id, 'mongodb-backup-uri')
  scope: backupUriSecret
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.keyVaultSecretsUser)
    principalId: backupIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
  dependsOn: [secrets]
}
resource backupReadsPassphrase 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(vault.id, backupIdentity.id, 'backup-passphrase')
  scope: backupPassphraseSecret
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.keyVaultSecretsUser)
    principalId: backupIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
  dependsOn: [secrets]
}

resource deployerSecretsOfficer 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(vault.id, deployerPrincipalId, roles.keyVaultSecretsOfficer)
  scope: vault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.keyVaultSecretsOfficer)
    principalId: deployerPrincipalId
  }
}

// ---------------------------------------------------------------- backups storage (SYS13)

// In another region than the application, for two reasons: losing one region does not take
// both the data and its copies, and Azure Storage ignores IP rules for traffic from its own
// region (it arrives over the Azure backbone, not from the public egress addresses), so only
// a cross-region account can be limited to the environment's egress addresses.
resource backupStorage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'stlzoffsite${suffix}'
  location: backupLocation
  tags: tags
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    accessTier: 'Cool'
    allowSharedKeyAccess: false // Entra ID only: no account key or SAS can be leaked
    defaultToOAuthAuthentication: true
    allowBlobPublicAccess: false
    allowCrossTenantReplication: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    publicNetworkAccess: 'Enabled'
    networkAcls: { defaultAction: 'Deny', bypass: 'AzureServices', ipRules: storageIpRules }
    // Double encryption at rest: service and infrastructure keys (can only be set at creation)
    encryption: {
      keySource: 'Microsoft.Storage'
      requireInfrastructureEncryption: true
      services: { blob: { enabled: true, keyType: 'Account' }, file: { enabled: true, keyType: 'Account' } }
    }
  }
}

resource backupBlobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: backupStorage
  name: 'default'
  properties: {
    deleteRetentionPolicy: { enabled: true, days: 7 }
    containerDeleteRetentionPolicy: { enabled: true, days: 7 }
  }
}

resource backupContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: backupBlobService
  name: backupContainerName
  properties: { publicAccess: 'None' }
}

// WORM: a backup cannot be overwritten or deleted for 7 days, whoever asks.
resource backupImmutability 'Microsoft.Storage/storageAccounts/blobServices/containers/immutabilityPolicies@2023-05-01' = {
  parent: backupContainer
  name: 'default'
  properties: {
    immutabilityPeriodSinceCreationInDays: 7
    allowProtectedAppendWrites: false
  }
}

// Retention: copies are removed 30 days after they were written.
resource backupLifecycle 'Microsoft.Storage/storageAccounts/managementPolicies@2023-05-01' = {
  parent: backupStorage
  name: 'default'
  properties: {
    policy: {
      rules: [
        {
          name: 'expire-backups'
          enabled: true
          type: 'Lifecycle'
          definition: {
            filters: { blobTypes: ['blockBlob'], prefixMatch: ['${backupContainerName}/'] }
            actions: { baseBlob: { delete: { daysAfterCreationGreaterThan: 30 } } }
          }
        }
      ]
    }
  }
}

resource backupWrites 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(backupContainer.id, backupIdentity.id, roles.storageBlobDataContributor)
  scope: backupContainer
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.storageBlobDataContributor)
    principalId: backupIdentity.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// ---------------------------------------------------------------- shared resources (SYS04)

// Azure Files share mounted by the back end for the shared documents. Container Apps mounts
// SMB shares with the account key, so this account is separate from the backups one.
resource filesStorage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'stlzfiles${suffix}'
  location: location
  tags: tags
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    allowSharedKeyAccess: true
    allowBlobPublicAccess: false
    allowCrossTenantReplication: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    // Container Apps mounts the share from its platform infrastructure, not from the apps'
    // egress addresses, so a storage firewall blocks the mount (RA-07). The account key and
    // SMB 3 encryption protect it; it holds only the shared documents.
    networkAcls: { defaultAction: 'Allow', bypass: 'AzureServices' }
    // Double encryption at rest: service and infrastructure keys (can only be set at creation)
    encryption: {
      keySource: 'Microsoft.Storage'
      requireInfrastructureEncryption: true
      services: { blob: { enabled: true, keyType: 'Account' }, file: { enabled: true, keyType: 'Account' } }
    }
  }
}

resource filesBlobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: filesStorage
  name: 'default'
  properties: {
    deleteRetentionPolicy: { enabled: true, days: 7 }
    containerDeleteRetentionPolicy: { enabled: true, days: 7 }
  }
}

resource filesService 'Microsoft.Storage/storageAccounts/fileServices@2023-05-01' = {
  parent: filesStorage
  name: 'default'
  properties: {
    shareDeleteRetentionPolicy: { enabled: true, days: 7 }
  }
}

resource sharedShare 'Microsoft.Storage/storageAccounts/fileServices/shares@2023-05-01' = {
  parent: filesService
  name: 'shared'
  properties: { shareQuota: 1, enabledProtocols: 'SMB' }
}

// ---------------------------------------------------------------- Container Apps environment

resource containerEnv 'Microsoft.App/managedEnvironments@2026-07-01' = {
  name: 'cae-laprizza-${suffix}'
  location: location
  tags: tags
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
    // Standard mode, set explicitly: new environments may default to "Express", which has no
    // jobs, Key Vault references, volumes or internal service discovery
    environmentMode: 'WorkloadProfiles'
    workloadProfiles: [{ name: 'Consumption', workloadProfileType: 'Consumption' }]
    // Traffic between the apps (proxy -> SPA, proxy -> back end -> planning) is encrypted too
    peerTrafficConfiguration: { encryption: { enabled: true } }
    zoneRedundant: false
  }
}

resource sharedStorage 'Microsoft.App/managedEnvironments/storages@2026-07-01' = {
  parent: containerEnv
  name: 'shared'
  properties: {
    azureFile: {
      accountName: filesStorage.name
      accountKey: filesStorage.listKeys().keys[0].value
      shareName: sharedShare.name
      accessMode: 'ReadWrite'
    }
  }
}

var publicHost = 'laprizza.${containerEnv.properties.defaultDomain}'
var vaultUri = 'https://${vault.name}${environment().suffixes.keyvaultDns}/'
var appSecrets = [for name in [
  'mongodb-uri'
  'jwt-secret'
  'backend-service-token'
  'planning-service-token'
  'smtp-user'
  'smtp-password'
  'bootstrap-administrator-password'
  'bootstrap-manager-password'
  'bootstrap-staff-password'
  'bootstrap-customer-password'
  'bootstrap-manager-customer-password'
]: {
  name: name
  keyVaultUrl: '${vaultUri}secrets/${name}'
  identity: appsIdentity.id
}]
var registries = [{ server: registry.properties.loginServer, identity: appsIdentity.id }]
var smallContainer = { cpu: json('0.25'), memory: '0.5Gi' }
var httpScale = { minReplicas: minReplicas, maxReplicas: 2, rules: [{ name: 'http', http: { metadata: { concurrentRequests: '50' } } }] }

// Internal apps: reachable only from inside the environment. Plain HTTP between them is
// carried by the encrypted peer network, so the platform does not redirect it.
var internalIngress = { external: false, transport: 'http', allowInsecure: true }

resource backend 'Microsoft.App/containerApps@2025-07-01' = if (deployApps) {
  name: 'laprizza-backend'
  location: location
  tags: tags
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${appsIdentity.id}': {} } }
  properties: {
    environmentId: containerEnv.id
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: union(internalIngress, { targetPort: 3000 })
      registries: registries
      secrets: appSecrets
    }
    template: {
      containers: [
        {
          name: 'backend'
          image: images.backend
          resources: smallContainer
          env: [
            { name: 'NODE_ENV', value: 'production' }
            { name: 'PORT', value: '3000' }
            // Two proxies: the entry proxy, which replaces X-Forwarded-For with the client's address only,
            // and the internal ingress, which appends the entry proxy's (smoke-local.sh checks it)
            { name: 'TRUST_PROXY', value: '2' }
            { name: 'API_DOCS_ENABLED', value: 'false' }
            { name: 'FRONTEND_URL', value: 'https://${publicHost}' }
            { name: 'MONGODB_URI', secretRef: 'mongodb-uri' }
            { name: 'JWT_SECRET', secretRef: 'jwt-secret' }
            { name: 'PLANNING_SERVICE_URL', value: 'http://laprizza-planning' }
            { name: 'PLANNING_SERVICE_TOKEN', secretRef: 'planning-service-token' }
            { name: 'BACKEND_SERVICE_TOKEN', secretRef: 'backend-service-token' }
            { name: 'PLANNING_DEMO_ENABLED', value: 'true' }
            { name: 'SHARED_RESOURCES_ROOT', value: '/app/shared' }
            // Invitation e-mails over SMTP with STARTTLS (port 587)
            { name: 'SMTP_HOST', value: smtpHost }
            { name: 'SMTP_PORT', value: '587' }
            { name: 'SMTP_SECURE', value: 'false' }
            { name: 'SMTP_USER', secretRef: 'smtp-user' }
            { name: 'SMTP_PASS', secretRef: 'smtp-password' }
            { name: 'EMAIL_FROM', value: 'LaPrizza <no-reply@laprizza.com>' }
            { name: 'BOOTSTRAP_ADMINISTRATOR_NAME', value: 'Administrator' }
            { name: 'BOOTSTRAP_ADMINISTRATOR_EMAIL', value: 'administrator@laprizza.com' }
            { name: 'BOOTSTRAP_ADMINISTRATOR_PASSWORD', secretRef: 'bootstrap-administrator-password' }
            { name: 'BOOTSTRAP_MANAGER_NAME', value: 'Manager' }
            { name: 'BOOTSTRAP_MANAGER_EMAIL', value: 'manager@laprizza.com' }
            { name: 'BOOTSTRAP_MANAGER_PASSWORD', secretRef: 'bootstrap-manager-password' }
            { name: 'BOOTSTRAP_STAFF_NAME', value: 'Staff' }
            { name: 'BOOTSTRAP_STAFF_EMAIL', value: 'staff@laprizza.com' }
            { name: 'BOOTSTRAP_STAFF_PASSWORD', secretRef: 'bootstrap-staff-password' }
            { name: 'BOOTSTRAP_CUSTOMER_NAME', value: 'Customer' }
            { name: 'BOOTSTRAP_CUSTOMER_EMAIL', value: 'customer@laprizza.com' }
            { name: 'BOOTSTRAP_CUSTOMER_PASSWORD', secretRef: 'bootstrap-customer-password' }
            { name: 'BOOTSTRAP_CUSTOMER_PHONE_NUMBER', value: '+351912345678' }
            { name: 'BOOTSTRAP_MANAGER_CUSTOMER_NAME', value: 'Manager Customer' }
            { name: 'BOOTSTRAP_MANAGER_CUSTOMER_EMAIL', value: 'manager.customer@laprizza.com' }
            { name: 'BOOTSTRAP_MANAGER_CUSTOMER_PASSWORD', secretRef: 'bootstrap-manager-customer-password' }
            { name: 'BOOTSTRAP_MANAGER_CUSTOMER_PHONE_NUMBER', value: '+351912345679' }
          ]
          volumeMounts: [{ volumeName: 'shared', mountPath: '/app/shared' }]
          probes: [
            { type: 'Startup', httpGet: { path: '/api/health', port: 3000 }, periodSeconds: 5, failureThreshold: 30 }
            { type: 'Liveness', httpGet: { path: '/api/health', port: 3000 }, periodSeconds: 30, failureThreshold: 3 }
            { type: 'Readiness', httpGet: { path: '/api/health', port: 3000 }, periodSeconds: 10, failureThreshold: 3 }
          ]
        }
      ]
      volumes: [
        {
          name: 'shared'
          storageType: 'AzureFile'
          storageName: sharedStorage.name
          // The back end runs as the image's "node" user (uid/gid 1000)
          mountOptions: 'uid=1000,gid=1000,dir_mode=0750,file_mode=0640,nobrl'
        }
      ]
      // One replica at most: login lockout and rate limits are kept in memory (SYS12 docs)
      scale: union(httpScale, { maxReplicas: 1 })
    }
  }
  dependsOn: [appsPull, appsSecretsUser, secrets]
}

resource planning 'Microsoft.App/containerApps@2025-07-01' = if (deployApps) {
  name: 'laprizza-planning'
  location: location
  tags: tags
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${appsIdentity.id}': {} } }
  properties: {
    environmentId: containerEnv.id
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: union(internalIngress, { targetPort: 8000 })
      registries: registries
      secrets: filter(appSecrets, s => contains(['backend-service-token', 'planning-service-token'], s.name))
    }
    template: {
      containers: [
        {
          name: 'planning'
          image: images.planning
          resources: smallContainer
          env: [
            { name: 'BACKEND_BASE_URL', value: 'http://laprizza-backend' }
            { name: 'BACKEND_SERVICE_TOKEN', secretRef: 'backend-service-token' }
            { name: 'PLANNING_SERVICE_TOKEN', secretRef: 'planning-service-token' }
          ]
          probes: [
            { type: 'Liveness', tcpSocket: { port: 8000 }, periodSeconds: 30 }
            { type: 'Readiness', tcpSocket: { port: 8000 }, periodSeconds: 10 }
          ]
        }
      ]
      scale: httpScale
    }
  }
  dependsOn: [appsPull, appsSecretsUser, secrets]
}

resource frontend 'Microsoft.App/containerApps@2025-07-01' = if (deployApps) {
  name: 'laprizza-frontend'
  location: location
  tags: tags
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${appsIdentity.id}': {} } }
  properties: {
    environmentId: containerEnv.id
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: union(internalIngress, { targetPort: 8080 })
      registries: registries
    }
    template: {
      containers: [
        {
          name: 'frontend'
          image: images.frontend
          resources: smallContainer
          probes: [
            { type: 'Liveness', httpGet: { path: '/', port: 8080 }, periodSeconds: 30 }
            { type: 'Readiness', httpGet: { path: '/', port: 8080 }, periodSeconds: 10 }
          ]
        }
      ]
      scale: httpScale
    }
  }
  dependsOn: [appsPull]
}

resource proxy 'Microsoft.App/containerApps@2025-07-01' = if (deployApps) {
  name: 'laprizza'
  location: location
  tags: tags
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${appsIdentity.id}': {} } }
  properties: {
    environmentId: containerEnv.id
    workloadProfileName: 'Consumption'
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: {
        external: true
        targetPort: 8080
        transport: 'auto'
        allowInsecure: false // plain HTTP is redirected to HTTPS by the platform
        ipSecurityRestrictions: [for (cidr, i) in allowedClientCidrs: {
          name: 'allowed-${i}'
          description: 'SYS02 allowlist'
          ipAddressRange: cidr
          action: 'Allow'
        }]
      }
      registries: registries
    }
    template: {
      containers: [
        {
          name: 'proxy'
          image: images.proxy
          resources: smallContainer
          probes: [
            { type: 'Liveness', httpGet: { path: '/health', port: 8081 }, periodSeconds: 30 }
            { type: 'Readiness', httpGet: { path: '/health', port: 8081 }, periodSeconds: 10 }
          ]
        }
      ]
      scale: httpScale
    }
  }
  dependsOn: [appsPull, backend, frontend]
}

// ---------------------------------------------------------------- backup job (SYS13)

resource backupJob 'Microsoft.App/jobs@2025-07-01' = if (deployApps) {
  name: 'laprizza-backup'
  location: location
  tags: tags
  identity: { type: 'UserAssigned', userAssignedIdentities: { '${backupIdentity.id}': {} } }
  properties: {
    environmentId: containerEnv.id
    workloadProfileName: 'Consumption'
    configuration: {
      triggerType: 'Schedule'
      scheduleTriggerConfig: { cronExpression: '30 2 * * *', parallelism: 1, replicaCompletionCount: 1 }
      replicaTimeout: 1800
      replicaRetryLimit: 1
      registries: [{ server: registry.properties.loginServer, identity: backupIdentity.id }]
      secrets: [
        { name: 'mongodb-uri', keyVaultUrl: '${vaultUri}secrets/mongodb-backup-uri', identity: backupIdentity.id }
        { name: 'backup-passphrase', keyVaultUrl: '${vaultUri}secrets/backup-passphrase', identity: backupIdentity.id }
      ]
    }
    template: {
      containers: [
        {
          name: 'backup'
          image: images.backup
          resources: smallContainer
          env: [
            { name: 'MONGODB_URI', secretRef: 'mongodb-uri' }
            { name: 'BACKUP_PASSPHRASE', secretRef: 'backup-passphrase' }
            { name: 'STORAGE_ACCOUNT', value: backupStorage.name }
            { name: 'BACKUP_CONTAINER', value: backupContainerName }
            { name: 'AZURE_CLIENT_ID', value: backupIdentity.properties.clientId }
          ]
        }
      ]
    }
  }
  dependsOn: [backupPull, backupReadsUri, backupReadsPassphrase, backupWrites]
}

// ---------------------------------------------------------------- alerts (SYS15, A09)

resource owners 'Microsoft.Insights/actionGroups@2023-01-01' = {
  name: 'ag-laprizza-owners'
  location: 'global'
  tags: tags
  properties: {
    groupShortName: 'laprizza'
    enabled: true
    // E-mails the subscription owners: no address is kept in the code
    armRoleReceivers: [
      {
        name: 'owners'
        roleId: '8e3af657-a8ff-443c-a75c-2fe8c4bcb635' // Owner
        useCommonAlertSchema: true
      }
    ]
  }
}

resource backupFailed 'Microsoft.Insights/scheduledQueryRules@2023-03-15-preview' = if (deployApps) {
  name: 'alert-laprizza-backup'
  location: location
  tags: tags
  // Its own identity, allowed only to read the workspace: the query does not run with the
  // permissions of whoever created the rule
  identity: { type: 'SystemAssigned' }
  properties: {
    displayName: 'LaPrizza backup failed or missing'
    description: 'SYS15: the daily backup job reported END FAILED, or no END SUCCESS/SKIPPED in the last 26 hours.'
    severity: 1
    enabled: true
    scopes: [logs.id]
    evaluationFrequency: 'PT1H'
    windowSize: 'P1D'
    criteria: {
      allOf: [
        {
          query: '''
let runs = ContainerAppConsoleLogs_CL
  | where TimeGenerated > ago(26h) and ContainerJobName_s == "laprizza-backup";
let failed = toscalar(runs | where Log_s has "END FAILED" | count);
let ok = toscalar(runs | where Log_s has "END SUCCESS" or Log_s has "END SKIPPED" | count);
print problems = iif(failed > 0 or ok == 0, 1, 0)
| where problems > 0
'''
          timeAggregation: 'Count'
          operator: 'GreaterThan'
          threshold: 0
          failingPeriods: { numberOfEvaluationPeriods: 1, minFailingPeriodsToAlert: 1 }
        }
      ]
    }
    autoMitigate: true // cleared after a validated backup, like SYS15
    skipQueryValidation: true // the log table appears with the first log line
    actions: { actionGroups: [owners.id] }
  }
  dependsOn: [backupJob]
}

resource alertReadsLogs 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (deployApps) {
  name: guid(logs.id, 'alert-laprizza-backup', 'log-analytics-reader')
  scope: logs
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.logAnalyticsReader)
    principalId: backupFailed!.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

// ---------------------------------------------------------------- cost

resource budget 'Microsoft.Consumption/budgets@2023-11-01' = {
  name: 'budget-laprizza'
  properties: {
    category: 'Cost'
    amount: budgetAmount
    timeGrain: 'Monthly'
    timePeriod: { startDate: budgetStartDate }
    notifications: {
      actual80: { enabled: true, operator: 'GreaterThan', threshold: 80, thresholdType: 'Actual', contactRoles: ['Owner'], contactEmails: [] }
      forecast100: { enabled: true, operator: 'GreaterThan', threshold: 100, thresholdType: 'Forecasted', contactRoles: ['Owner'], contactEmails: [] }
    }
  }
}

// ---------------------------------------------------------------- CI/CD identity (OIDC)

// GitHub Actions signs in with a short-lived OpenID Connect token issued for this repository's
// "azure" environment: there is no client secret to store or rotate.
resource githubIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = if (!empty(githubRepository)) {
  name: 'id-laprizza-github'
  location: location
  tags: tags
}

resource githubFederation 'Microsoft.ManagedIdentity/userAssignedIdentities/federatedIdentityCredentials@2023-01-31' = if (!empty(githubRepository)) {
  parent: githubIdentity
  name: 'github-environment-azure'
  properties: {
    issuer: 'https://token.actions.githubusercontent.com'
    subject: 'repo:${githubRepository}:environment:azure'
    audiences: ['api://AzureADTokenExchange']
  }
}

resource githubPush 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!empty(githubRepository)) {
  name: guid(registry.id, 'github', roles.acrPush)
  scope: registry
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.acrPush)
    principalId: githubIdentity!.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// Rolling out a new image needs the apps (Contributor on each, not on the group), assigning
// their runtime identity, and reading the group. It cannot read secrets or touch the database.
resource githubReader 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!empty(githubRepository)) {
  name: guid(resourceGroup().id, 'github', roles.reader)
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.reader)
    principalId: githubIdentity!.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource githubAssignsAppsIdentity 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!empty(githubRepository)) {
  name: guid(appsIdentity.id, 'github', roles.managedIdentityOperator)
  scope: appsIdentity
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.managedIdentityOperator)
    principalId: githubIdentity!.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource githubAssignsBackupIdentity 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!empty(githubRepository)) {
  name: guid(backupIdentity.id, 'github', roles.managedIdentityOperator)
  scope: backupIdentity
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.managedIdentityOperator)
    principalId: githubIdentity!.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

resource githubBackend 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!empty(githubRepository) && deployApps) {
  name: guid(resourceGroup().id, 'github', 'laprizza-backend')
  scope: backend
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.contributor)
    principalId: githubIdentity!.properties.principalId
    principalType: 'ServicePrincipal'
  }
}
resource githubFrontend 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!empty(githubRepository) && deployApps) {
  name: guid(resourceGroup().id, 'github', 'laprizza-frontend')
  scope: frontend
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.contributor)
    principalId: githubIdentity!.properties.principalId
    principalType: 'ServicePrincipal'
  }
}
resource githubPlanning 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!empty(githubRepository) && deployApps) {
  name: guid(resourceGroup().id, 'github', 'laprizza-planning')
  scope: planning
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.contributor)
    principalId: githubIdentity!.properties.principalId
    principalType: 'ServicePrincipal'
  }
}
resource githubProxy 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!empty(githubRepository) && deployApps) {
  name: guid(resourceGroup().id, 'github', 'laprizza')
  scope: proxy
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.contributor)
    principalId: githubIdentity!.properties.principalId
    principalType: 'ServicePrincipal'
  }
}
resource githubBackupJob 'Microsoft.Authorization/roleAssignments@2022-04-01' = if (!empty(githubRepository) && deployApps) {
  name: guid(resourceGroup().id, 'github', 'laprizza-backup')
  scope: backupJob
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.contributor)
    principalId: githubIdentity!.properties.principalId
    principalType: 'ServicePrincipal'
  }
}

// ---------------------------------------------------------------- outputs (no secrets)

output registryLoginServer string = registry.properties.loginServer
output vaultName string = vault.name
output environmentName string = containerEnv.name
output publicUrl string = 'https://${publicHost}'
output backupStorageAccount string = backupStorage.name
output githubClientId string = !empty(githubRepository) ? githubIdentity!.properties.clientId : ''
