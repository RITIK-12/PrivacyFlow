variable "project_id" {
  type        = string
  description = "GCP project ID"
}

variable "region" {
  type        = string
  default     = "us-central1"
  description = "Region for Cloud Run and Artifact Registry"
}

variable "image" {
  type        = string
  default     = "us-docker.pkg.dev/cloudrun/container/hello"
  description = "Container image (pinned by digest in CI)"
}

variable "gemini_model" {
  type        = string
  default     = "gemini-3.8-flash"
  description = "Model for the agents in live runs"
}

variable "judge_model" {
  type        = string
  default     = "gemini-3.8-flash"
  description = "Model for the blinded judge in live runs"
}

variable "gemini_api_key" {
  type      = string
  sensitive = true
}

variable "app_password" {
  type      = string
  sensitive = true
}

variable "min_instances" {
  type    = number
  default = 0
}

variable "max_instances" {
  type    = number
  default = 3
}

variable "public" {
  type        = bool
  default     = true
  description = "Grant allUsers run.invoker (the app still requires APP_PASSWORD)"
}
