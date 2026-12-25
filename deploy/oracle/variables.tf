# Oracle Cloud identifiers and the API key. In the console: your profile menu
# (top right) > My profile > API keys > Add API key. Download the private key
# once; Terraform and the console will not show it again.

variable "tenancy_ocid" {
  description = "Your tenancy OCID (profile menu > Tenancy)."
  type        = string
}

variable "user_ocid" {
  description = "Your user OCID (profile menu > My profile)."
  type        = string
}

variable "fingerprint" {
  description = "The fingerprint shown with the API key you added."
  type        = string
}

variable "private_key_path" {
  description = "Path to the downloaded API private key (oci_api_key.pem). Keep it off GitHub."
  type        = string
  default     = "~/.oci/oci_api_key.pem"
}

variable "compartment_ocid" {
  description = "Compartment for the network and VM. Your tenancy OCID works if you have no compartments."
  type        = string
}

variable "region" {
  description = "The region of your home region, for example uk-london-1 or eu-frankfurt-1. Always Free resources must be in the home region, and the home region is hard to change later, so choose where your users are."
  type        = string
}

variable "availability_domain_number" {
  description = "Which availability domain to use if the first one has no free-tier capacity."
  type        = number
  default     = 1
}

variable "ssh_public_key_path" {
  description = "Path to your SSH public key, for example ~/.ssh/id_ed25519.pub."
  type        = string
}

variable "ssh_allowed_cidr" {
  description = "Your public IP with /32, for example 203.0.113.10/32. SSH is open only to this. Find it with: curl -4 ifconfig.me"
  type        = string
}

variable "instance_shape" {
  description = "A flexible VM shape. VM.Standard.A1.Flex is ARM and within the Always Free allowance at 2 OCPU / 12 GB, but the BLEEP node must then be built for ARM from source. A paid x86 flexible shape (for example VM.Standard.E4.Flex) runs the prebuilt x86-64 node binaries."
  type        = string
  default     = "VM.Standard.A1.Flex"
}

variable "ocpus" {
  description = "vCPUs for a flexible shape."
  type        = number
  default     = 2
}

variable "memory_gb" {
  description = "RAM in GB for a flexible shape."
  type        = number
  default     = 12
}

variable "ubuntu_version" {
  description = "Canonical Ubuntu image version on OCI."
  type        = string
  default     = "22.04"
}
