#!/bin/bash
# Prepares a fresh Ubuntu Oracle Cloud VM for BLEEP. Runs once, as cloud-init
# user data (see docs/DEPLOYMENT.md), or by hand over SSH:
#   sudo bash bootstrap.sh
#
# It installs Docker and git, opens ports 80/443 in the instance's own
# firewall, adds swap for building the node, and turns on time sync (the
# gateway and the node must agree on the time to within a few seconds).
# The Oracle Cloud security list still decides who can reach the machine:
# this script does not open SSH, and ports 8545, 8080 and 5432 stay closed.
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

apt-get update
apt-get install -y ca-certificates curl git docker.io docker-compose-v2 docker-buildx-v2 iptables-persistent

systemctl enable --now docker
systemctl enable --now systemd-timesyncd || true

# Oracle's Ubuntu images end their INPUT chain with REJECT, so the security
# list alone is not enough. Put 80/443 at the top and keep them after a reboot.
for port in 80 443; do
  iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null \
    || iptables -I INPUT 1 -p tcp --dport "$port" -j ACCEPT
done
netfilter-persistent save || true

# Building the BLEEP node from source (needed on ARM) can run out of memory.
if [ ! -f /swapfile ]; then
  fallocate -l 4G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=4096
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# The site's checkout lives here. The default OCI user is called ubuntu.
install -d -o ubuntu -g ubuntu /opt/bleep || install -d /opt/bleep
id ubuntu >/dev/null 2>&1 && usermod -aG docker ubuntu || true

echo "[bleep-bootstrap] Docker is installed. Clone this repo into /opt/bleep, then follow docs/DEPLOYMENT.md."
