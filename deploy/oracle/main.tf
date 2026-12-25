# One Oracle Cloud VM for everything: the BLEEP node, PostgreSQL, the gateway,
# the faucet, both indexers and the HTTPS proxy. See docs/DEPLOYMENT.md.
#
#   cp terraform.tfvars.example terraform.tfvars   # fill it in, keep it private
#   terraform init && terraform apply
#
# The node keeps listening on 127.0.0.1:8545 and is never reachable from the
# internet. Only SSH (from your address), 80 and 443 are open.

terraform {
  required_version = ">= 1.0"

  required_providers {
    oci = {
      source  = "oracle/oci"
      version = ">= 5.0"
    }
  }
}

provider "oci" {
  tenancy_ocid     = var.tenancy_ocid
  user_ocid        = var.user_ocid
  fingerprint      = var.fingerprint
  private_key_path = var.private_key_path
  region           = var.region
}

# The first availability domain in your home region.
data "oci_identity_availability_domain" "ad" {
  compartment_id = var.tenancy_ocid
  ad_number      = var.availability_domain_number
}

# The newest Ubuntu image built for the chosen shape. Filtering by shape is
# what keeps an ARM shape from getting an x86 image, or the other way round.
data "oci_core_images" "ubuntu" {
  compartment_id           = var.compartment_id
  operating_system         = "Canonical Ubuntu"
  operating_system_version = var.ubuntu_version
  shape                    = var.instance_shape
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}

resource "oci_core_virtual_network" "bleep" {
  compartment_id = var.compartment_id
  cidr_block     = "10.20.0.0/16"
  display_name   = "bleep"
  dns_label      = "bleep"
}

resource "oci_core_internet_gateway" "bleep" {
  compartment_id = var.compartment_id
  vcn_id         = oci_core_virtual_network.bleep.id
  display_name   = "bleep"
  enabled        = true
}

resource "oci_core_route_table" "public" {
  compartment_id = var.compartment_id
  vcn_id         = oci_core_virtual_network.bleep.id
  display_name   = "bleep-public"

  route_rules {
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_internet_gateway.bleep.id
  }
}

resource "oci_core_security_list" "public" {
  compartment_id = var.compartment_id
  vcn_id         = oci_core_virtual_network.bleep.id
  display_name   = "bleep-public"

  egress_security_rules {
    protocol    = "all"
    destination = "0.0.0.0/0"
  }

  # SSH only from your own address: put your public IP with /32 here.
  ingress_security_rules {
    protocol = "6"
    source   = var.ssh_allowed_cidr

    tcp_options {
      min = 22
      max = 22
    }
  }

  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"

    tcp_options {
      min = 80
      max = 80
    }
  }

  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"

    tcp_options {
      min = 443
      max = 443
    }
  }
}

resource "oci_core_subnet" "public" {
  compartment_id             = var.compartment_id
  vcn_id                     = oci_core_virtual_network.bleep.id
  cidr_block                 = "10.20.0.0/24"
  display_name               = "bleep-public"
  dns_label                  = "public"
  route_table_id             = oci_core_route_table.public.id
  security_list_ids          = [oci_core_security_list.public.id]
  prohibit_public_ip_on_vnic = false
}

resource "oci_core_instance" "bleep" {
  compartment_id      = var.compartment_id
  availability_domain = data.oci_identity_availability_domain.ad.name
  shape               = var.instance_shape
  display_name        = "bleep-server"

  # Flexible shapes only (A1.Flex, E4.Flex, ...). The free x86 micro shape is
  # fixed at 1 GB of RAM and is too small for the node plus PostgreSQL.
  shape_config {
    ocpus        = var.ocpus
    memory_in_gb = var.memory_gb
  }

  source_details {
    source_type = "image"
    source_id   = data.oci_core_images.ubuntu.images[0].id
  }

  create_vnic_details {
    subnet_id        = oci_core_subnet.public.id
    assign_public_ip = true
    hostname_label   = "bleep"
  }

  metadata = {
    ssh_authorized_keys = file(var.ssh_public_key_path)
    user_data           = base64encode(file("${path.module}/bootstrap.sh"))
  }
}
