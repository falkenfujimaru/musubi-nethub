# Musubi self-hosted deployment runbook

Musubi is our rebranded NetBird mesh. Target: `musubi.futago.dev` on futago with
wildcard DNS `*.musubi.futago.dev` (dashboard, management API, signal, relay, TURN).

## 1. DNS and TLS

- A/CNAME `musubi.futago.dev`, `*.musubi.futago.dev` (or at least `relay.` and `turn.`) -> futago public IP.
- Use the existing futago nginx + wildcard `futago.dev` TLS certificate; keep
  `NETBIRD_DISABLE_LETSENCRYPT=true` in `setup.env`.

## 2. Generate stack on futago

On futago, in `/home/shiori/musubi`:

```bash
git clone <musubi-nethub private mirror> src
cd src
cp deploy/musubi/setup.env.example deploy/musubi/setup.env   # edit secrets, mode 600
cd infrastructure_files
# generate docker-compose.yml, management.json, turnserver.conf, nginx config
# from deploy/musubi/setup.env per upstream README/getting-started.sh
```

The upstream repo ships `infrastructure_files/configure.sh`,
`docker-compose.yml.tmpl`, and `nginx.tmpl.conf`. Use those instead of a vendored
compose file so upstream upgrades keep working. Behind futago nginx, terminate TLS at
nginx and proxy dashboard/API/relay/signal to the compose ports in `setup.env`.

Start with `docker compose up -d`, then run:

```bash
MUSUBI_API_TOKEN=<PAT> bash deploy/musubi/verify.sh
```

## 3. Management API token for shinobi-hub

Create a Personal Access Token in the Musubi dashboard (or via the management API)
for the hub, with peer read access. Store it in shinobi-hub `.env` as
`MUSUBI_API_TOKEN` and set `MUSUBI_API_URL=https://musubi.futago.dev`.

## 4. Enroll peers

- Create bounded setup keys (expiry <= 24h) and tag/group them `shinobi-node`.
- Install the Musubi agent on every node (`futago`, `vega`, `yanaka`, `ginza`,
  `ebisu`, `oruta`, `shibuya`, `shuriken`) and both phones.
- Node OpenCode listens on the Musubi interface only, custom port `47821`.

Verify with:

```bash
MUSUBI_API_TOKEN=<PAT> MUSUBI_EXPECT_PEERS="futago vega yanaka ginza ebisu oruta shibuya shuriken" \
  bash deploy/musubi/verify.sh
```

## 5. Cutover

Dual-run Tailscale and Musubi until `shinobi-hub` discovery and all nodes answer on
the Musubi overlay; then stop Tailscale agents. See
`docs/runbooks/cutover.md` (created in Task 8).
