output "public_ip" {
  description = "The VM's public address. Reserve it in the console (Networking > Reserved public IPs) so it survives a stop and start, then point your domain at it."
  value       = oci_core_instance.bleep.public_ip
}

output "ssh_command" {
  description = "How to sign in. The bootstrap script takes a minute or two after the first boot."
  value       = "ssh ubuntu@${oci_core_instance.bleep.public_ip}"
}
