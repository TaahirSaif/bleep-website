# Putting it online

The pages can stay on GitHub Pages. Haven, the faucet and BLEEPscan need a server, because they need a BLEEP node.

> The Docker files and the Oracle Cloud Terraform template have not been run against an Oracle Cloud account yet. The same split of processes was tried with PostgreSQL outside Docker. Try them on a test server first, and get the wallet and gateway reviewed before anything of value depends on them.

## The node

Follow BLEEP-v1's own [deployment guide](https://github.com/BleepEcosystem/BLEEP-v1/blob/main/docs/DEPLOYMENT.md). Three things matter here:

- **Before the chain's first start**, run `npm run faucet:key` and give the node the prefund file, as in the [README](../README.md#connecting-to-a-node). Later on, you can only fund the faucet by sending BLEEP to it.
- **Set `BLEEP_GENESIS_ADMIN_PUBKEY`.** Without an admin nobody can register the gateway, and no one can send transactions through it.
- **Keep the RPC private.** On one server use `BLEEP_RPC_LISTEN_ADDR=127.0.0.1:8545`. The node listens on every address if you leave it out.

Nodes forget registered identities when they restart. If you give the gateway only an ID and password, register it again after each restart (`POST /rpc/auth/register/dapp`). Until you do, Haven can read but not send.

## One Linux server

You need Docker, a domain pointing at the server, and ports 80 and 443 open.

```bash
cd deploy
cp .env.example .env && chmod 600 .env     # fill it in
docker compose up -d --build
curl https://your-domain/api/health
```

This starts PostgreSQL, the gateway, two indexers and an HTTPS proxy. The first indexing run took about 15 seconds for 15,000 mostly empty blocks on a small test machine. Busy chains take longer.

## Oracle Cloud

One VM runs everything. The node listens on `127.0.0.1:8545` there, the containers in [the next section](#one-linux-server) do the rest, and the HTTPS proxy in the compose file replaces any load balancer. PostgreSQL runs in a container on the same VM, so its password and data stay in `deploy/.env` and the `db` volume.

**Choose the region first.** Always Free resources have to be in your home region, and the home region is hard to change afterwards. Pick the region nearest your users (for Nigeria, for example, `uk-london-1` or `eu-frankfurt-1`).

**Choose the shape knowing the node's architecture.** The prebuilt node binaries are x86-64 and will not run on ARM:

- `VM.Standard.A1.Flex` (ARM) at 2 OCPU and 12 GB sits inside the Always Free allowance (up to 4 OCPU and 24 GB across your tenancy). The node then has to be built for ARM on the VM itself: install Rust, clone BLEEP-v1, and run `cargo build --release --bin bleep --bin bleep-validator-keygen` as in its [build guide](https://github.com/BleepEcosystem/BLEEP-v1/blob/main/BUILDING.md). Expect the build to take a while; the bootstrap script adds swap for it. Free ARM capacity is often scarce, so `apply` may report a lack of host capacity. Trying another availability domain or region, or waiting, is the usual answer.
- `VM.Standard.E2.1.Micro` is the free x86 shape, but it has only 1 GB of RAM. That is too little for the node, PostgreSQL and Docker together. Do not use it for this.
- A paid x86 flexible shape such as `VM.Standard.E4.Flex` at 2 OCPU and 8 GB runs the prebuilt x86-64 node binaries straight away. Paid shapes are billed by the hour, so check the price for your region before applying, and add a budget alarm under Billing in the console.

Either way you need a flexible shape; the micro shape has no `shape_config` to set.

Two ways to create the VM:

**With Terraform** — [`deploy/oracle`](../deploy/oracle/main.tf) creates the network, a security list and one Ubuntu VM whose first boot runs [`bootstrap.sh`](../deploy/oracle/bootstrap.sh) (Docker, ports 80/443 in the instance firewall, swap, time sync). SSH is open only to `ssh_allowed_cidr`. In the console, add an API key under your profile menu and download its private key once, then:

```bash
cd deploy/oracle
cp terraform.tfvars.example terraform.tfvars && chmod 600 terraform.tfvars   # fill it in
terraform init && terraform apply
```

`terraform.tfvars` and the state files are git-ignored. Keep the API private key off GitHub.

**By hand in the console** — create a virtual cloud network with a public subnet and an internet gateway, a security list allowing inbound TCP 22 from your own public IP only (`curl -4 ifconfig.me` shows it), and TCP 80 and 443 from anywhere. Create an Ubuntu instance on the shape above and give it a public IP, pasting `bootstrap.sh` into the user data (cloud-init) field, or run it over SSH with `sudo bash bootstrap.sh` afterwards. Do not open 8545, 8080 or 5432 anywhere; Oracle's images also reject traffic in the instance's own firewall until `bootstrap.sh` opens 80 and 443 there.

Then reserve the VM's public IP (Networking → Reserved public IPs, assigned to the instance) so the address survives a stop and start, and point your domain's `A` record at it. On the VM, clone this repository into `/opt/bleep`, set the node up as in [the node section](#the-node) above, and follow the next section with a real `DOMAIN` in `deploy/.env` — the HTTPS proxy needs a domain that already resolves to the VM to fetch its certificate.

Keep one gateway. It holds the faucet's cooldowns, and two would each pay out.

## Connect the pages

If the pages stay on GitHub Pages, put the server's address in `js/config.js` and list the pages' address in `BLEEP_ALLOWED_ORIGINS`, for example `https://taahirsaif.github.io`.

## Sepolia

BLEEPscan confirms deliveries itself, by reading the BLEEP Connect contract's events. Set `SEPOLIA_RPC_URL`, `BLEEP_CONNECT_CONTRACT` and `SEPOLIA_START_BLOCK` once the contract is deployed. It checks that the endpoint is on chain 11155111 and that there's a contract at the address. If not, it says so and indexes nothing from Sepolia.

## Looking after it

- `/api/health` answers 503 when the index is empty, stale or stopped. Point your monitoring at it.
- Back up the gateway's data and the faucet phrase. The index can always be rebuilt from the node.
- If the chain is started over, the index stops rather than mixing two chains. Run `npm run explorer -- reset` with the same settings, then start the indexers again.
