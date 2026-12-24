# Putting it online

The pages can stay on GitHub Pages. Haven, the faucet and BLEEPscan need a server, because they need a BLEEP node.

> The Docker files and the AWS template have not been run yet. The AWS template passes `cfn-lint`, and the same split of processes was tried with PostgreSQL outside Docker. Try them on a test server first, and get the wallet and gateway reviewed before anything of value depends on them.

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

## AWS

`deploy/aws.yaml` creates a network, a private EC2 machine for the node, RDS PostgreSQL, Fargate services for the gateway and indexers, a load balancer with HTTPS, logs, and email alarms. These cost money for as long as they run. The NAT gateway, load balancer, database and node machine are the main ones.

1. Build the image and push it to ECR: `docker build -f deploy/Dockerfile -t <repository>:<tag> .`
2. Request an ACM certificate for your domain in the same region.
3. Make a Secrets Manager secret with the JSON keys `gateway_id`, `gateway_password` and `faucet_phrase`. For Sepolia, make a second one with `rpc_url`.
4. Create the stack:
   ```bash
   aws cloudformation deploy --stack-name bleep --template-file deploy/aws.yaml --capabilities CAPABILITY_IAM \
     --parameter-overrides ImageUri=... CertificateArn=... AlarmEmail=... GatewaySecretArn=...
   ```
5. Open a shell on the node machine (`NodeInstance` in the outputs) and install the node. Here it has to listen on the machine's private address, not only 127.0.0.1. The security group lets in the gateway and indexers and nobody else.
6. Point your domain at `PointYourDomainHere`.

Keep one gateway task. It holds the faucet's cooldowns, and two would each pay out.

## Connect the pages

If the pages stay on GitHub Pages, put the server's address in `js/config.js` and list the pages' address in `BLEEP_ALLOWED_ORIGINS`, for example `https://taahirsaif.github.io`.

## Sepolia

BLEEPscan confirms deliveries itself, by reading the BLEEP Connect contract's events. Set `SEPOLIA_RPC_URL`, `BLEEP_CONNECT_CONTRACT` and `SEPOLIA_START_BLOCK` once the contract is deployed. It checks that the endpoint is on chain 11155111 and that there's a contract at the address. If not, it says so and indexes nothing from Sepolia.

## Looking after it

- `/api/health` answers 503 when the index is empty, stale or stopped. Point your monitoring at it.
- Back up the gateway's data and the faucet phrase. The index can always be rebuilt from the node.
- If the chain is started over, the index stops rather than mixing two chains. Run `npm run explorer -- reset` with the same settings, then start the indexers again.
