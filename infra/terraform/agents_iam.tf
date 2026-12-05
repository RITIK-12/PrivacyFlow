# Agent identities and IAM-protected data tiers.
# IAM decides what each agent identity may READ; PrivacyFlow uses the same decision for what it may RECEIVE.

locals {
  tiers = ["public", "internal", "confidential", "restricted"]
  # identity => tiers it may read (its clearance is the highest one)
  agent_access = {
    restricted   = ["public", "internal", "confidential", "restricted"]
    confidential = ["public", "internal", "confidential"]
    internal     = ["public", "internal"] # log sink, artifact store, shared memory, tools
    public       = ["public"]
    judge        = [] # evaluates delivered output only; no vault access
  }
  tier_grants = flatten([
    for agent, tiers in local.agent_access : [for t in tiers : { agent = agent, tier = t }]
  ])
}

resource "google_project_service" "iamcredentials" {
  service            = "iamcredentials.googleapis.com"
  disable_on_destroy = false
}

resource "google_service_account" "agent" {
  for_each     = local.agent_access
  account_id   = "pf-agent-${each.key}"
  display_name = "PrivacyFlow agent (${each.key})"
  description  = "PrivacyFlow agent identity. Readable data tiers are granted by bucket IAM."
  depends_on   = [google_project_service.svc]
}

resource "google_storage_bucket" "tier" {
  for_each                    = toset(local.tiers)
  name                        = "${var.project_id}-pf-tier-${each.key}"
  location                    = var.region
  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = true
  labels                      = { privacyflow_tier = each.key }
}

resource "google_storage_bucket_iam_member" "tier_read" {
  for_each = { for g in local.tier_grants : "${g.agent}-${g.tier}" => g }
  bucket   = google_storage_bucket.tier[each.value.tier].name
  role     = "roles/storage.objectViewer"
  member   = "serviceAccount:${google_service_account.agent[each.value.agent].email}"
}

# The app may act as each agent identity (to ask IAM what that agent can read), and nothing more.
resource "google_service_account_iam_member" "runtime_can_impersonate" {
  for_each           = local.agent_access
  service_account_id = google_service_account.agent[each.key].name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:${google_service_account.runtime.email}"
}

variable "deployer_email" {
  type        = string
  default     = ""
  description = "CI identity that runs the IAM-backed evaluation (may impersonate agent identities only)"
}

resource "google_service_account_iam_member" "deployer_can_impersonate" {
  for_each           = var.deployer_email == "" ? {} : local.agent_access
  service_account_id = google_service_account.agent[each.key].name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:${var.deployer_email}"
}

output "agent_identities" {
  value = { for k, sa in google_service_account.agent : k => sa.email }
}

output "tier_buckets" {
  value = { for k, b in google_storage_bucket.tier : k => b.name }
}
