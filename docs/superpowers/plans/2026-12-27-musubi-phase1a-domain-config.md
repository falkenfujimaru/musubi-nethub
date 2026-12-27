# Musubi Phase 1A: Domain Config, STUN Opt-Out, and Refusal Surface

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the combined server honor an explicit private DNS domain, allow disabling local STUN cleanly, and serve a uniform Musubi refusal page for public requests to `*.musubi.futago.dev`.

**Architecture:** The combined server currently forces `management.dnsDomain` to the exposed address host and has no YAML knob for it. Add `server.dnsDomain` with fallback to the exposed host, fix `server.stunPorts: []` so it actually disables local STUN, and add a loopback Caddy handler for wildcard private hostnames that never reaches the backend. Proxy cluster deployment, exposure API, portal, and launcher are separate plans that consume this foundation.

**Tech Stack:** Go 1.26 combined server (`combined/cmd`), YAML config, Caddy 2, Docker Compose, Linux host `futago`.

**Spec:** `docs/superpowers/specs/2026-12-27-musubi-exposure-anonymity-design.md`

## Global Constraints

- All repository artifacts, comments, tests, and commit messages in English.
- No `NetBird`/`netbird` in user-facing URLs, pages, Docker image/container names, or runtime metadata.
- Preserve existing defaults unless the operator explicitly sets the new value.
- Do not print or commit live secrets from `config.yaml`, `dashboard.env`, or cloudflared credentials.
- Host access is `ssh futago`; live compose/config live under `/home/shiori/musubi-src/infrastructure_files`, Caddy config under `/home/shiori/musubi-src/caddy/Caddyfile`.
- Existing tests for legacy YAML semantics must continue to pass.

## Review Focus

- Explicit `server.dnsDomain` must win; omitted or empty must still fall back to the host parsed from `server.exposedAddress`.
- `server.stunPorts: []` must leave local STUN disabled and not silently restore port 3478.
- Existing omitted `stunPorts` configs must keep the legacy default `[3478]`.
- Public wildcard requests to `*.musubi.futago.dev` must never proxy `/api/*` or `/oauth2/*` to management, and must not reveal whether a private service exists.
- Exact `musubi.futago.dev` control-plane routing must remain unchanged.

---

### Task 1: Honor an explicit management DNS domain in the combined config

**Files:**
- Modify: `combined/cmd/config.go` (`ServerConfig`, `applyManagementDefaults`)
- Test: `combined/cmd/config_test.go`
- Modify: `combined/config.yaml.example`

**Interfaces:**
- Consumes: existing `LoadConfig`, `ApplySimplifiedDefaults`, `parseExposedAddress`.
- Produces: `ServerConfig.DnsDomain string` with YAML tag `dnsDomain`; `Management.DnsDomain` equals the explicit value when non-empty, otherwise the exposed host.

- [ ] **Step 1: Write the failing tests**

Add to `combined/cmd/config_test.go`:

```go
func TestLoadConfigHonorsExplicitManagementDNSDomain(t *testing.T) {
	clearCombinedConfigEnvironment(t)
	cfg, err := LoadConfig(writeCombinedConfig(t, "config.yaml",
		legacyCombinedServerFile+"  dnsDomain: musubi.internal\n"))
	require.NoError(t, err)
	assert.Equal(t, "musubi.internal", cfg.Management.DnsDomain)
}

func TestLoadConfigDefaultsManagementDNSDomainToExposedHost(t *testing.T) {
	clearCombinedConfigEnvironment(t)
	cfg, err := LoadConfig(writeCombinedConfig(t, "config.yaml", legacyCombinedServerFile))
	require.NoError(t, err)
	assert.Equal(t, "netbird.example.com", cfg.Management.DnsDomain)
}
```

- [ ] **Step 2: Run the tests to verify the first fails**

Run: `go test ./combined/cmd -run 'TestLoadConfig(HonorsExplicitManagementDNSDomain|DefaultsManagementDNSDomainToExposedHost)' -count=1`

Expected: `TestLoadConfigHonorsExplicitManagementDNSDomain` fails because `Management.DnsDomain` is `netbird.example.com`; the default test passes.

- [ ] **Step 3: Add the config field and fallback logic**

In `ServerConfig` near `ExposedAddress`, add:

```go
DnsDomain string `yaml:"dnsDomain"` // Private peer DNS domain; defaults to the exposed address host
```

In `applyManagementDefaults`, replace `c.Management.DnsDomain = exposedHost` with:

```go
if c.Server.DnsDomain != "" {
	c.Management.DnsDomain = c.Server.DnsDomain
} else {
	c.Management.DnsDomain = exposedHost
}
```

Document `dnsDomain` in `combined/config.yaml.example` under the exposed address comment:

```yaml
  # Optional private DNS domain for peer names. Defaults to the exposed address host.
  # dnsDomain: "musubi.internal"
```

- [ ] **Step 4: Run the tests to verify both pass**

Run: `go test ./combined/cmd -run 'TestLoadConfig(HonorsExplicitManagementDNSDomain|DefaultsManagementDNSDomainToExposedHost)' -count=1`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add combined/cmd/config.go combined/cmd/config_test.go combined/config.yaml.example
git commit -m "feat(combined): honor explicit management DNS domain"
```

---

### Task 2: Make empty `server.stunPorts` disable local STUN

**Files:**
- Modify: `combined/cmd/config.go` (`ApplySimplifiedDefaults`)
- Test: `combined/cmd/config_test.go`
- Modify: `combined/config.yaml.example`

**Interfaces:**
- Consumes: `ServerConfig.StunPorts` (`nil` vs non-nil empty slice semantics preserved from loader).
- Produces: explicit `stunPorts: []` leaves `Server.StunPorts` empty, `Relay.Stun.Enabled == false`, and `Management.Stuns` empty; omitted config still defaults to `[3478]`.

- [ ] **Step 1: Write the failing test**

Add to `combined/cmd/config_test.go`:

```go
func TestLoadConfigEmptyStunPortsDisablesLocalSTUN(t *testing.T) {
	clearCombinedConfigEnvironment(t)
	cfg, err := LoadConfig(writeCombinedConfig(t, "config.yaml",
		legacyCombinedServerFile+"  stunPorts: []\n"))
	require.NoError(t, err)
	assert.NotNil(t, cfg.Server.StunPorts)
	assert.Empty(t, cfg.Server.StunPorts)
	assert.False(t, cfg.Relay.Stun.Enabled)
	assert.Empty(t, cfg.Management.Stuns)
}
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `go test ./combined/cmd -run TestLoadConfigEmptyStunPortsDisablesLocalSTUN -count=1`

Expected: FAIL because `ApplySimplifiedDefaults` resets empty ports to `[3478]`.

- [ ] **Step 3: Fix the default condition**

In `ApplySimplifiedDefaults`, change:

```go
if len(c.Server.StunPorts) == 0 && !hasExternalStuns {
```

to:

```go
if c.Server.StunPorts == nil && !hasExternalStuns {
```

Update the comment in `combined/config.yaml.example` from "defaults to [3478] if not specified" to also state that an explicit empty list disables local STUN:

```yaml
  # STUN server ports (omit for [3478]; set [] to disable local STUN)
```

- [ ] **Step 4: Run the combined config tests**

Run: `go test ./combined/cmd -count=1`

Expected: all tests PASS, including legacy default STUN tests.

- [ ] **Step 5: Commit**

```bash
git add combined/cmd/config.go combined/cmd/config_test.go combined/config.yaml.example
git commit -m "fix(combined): allow disabling local STUN with empty stunPorts"
```

---

### Task 3: Serve a uniform Musubi refusal page for `*.musubi.futago.dev`

**Files:**
- Create on host: `/home/shiori/musubi-src/caddy/refusal/index.html`
- Modify on host: `/home/shiori/musubi-src/caddy/Caddyfile`
- Modify on host: `/home/shiori/musubi-src/infrastructure_files/docker-compose.yml`

**Interfaces:**
- Consumes: existing `musubi-caddy` container bound to `127.0.0.1:18090`, existing Caddyfile route to `127.0.0.1:18081` (server) and `127.0.0.1:18080` (dashboard).
- Produces: any request with Host matching `*.musubi.futago.dev` returns the static refusal page from `/srv/refusal/index.html`; exact `musubi.futago.dev` continues to route to server/dashboard.

- [ ] **Step 1: Create the refusal page HTML**

The page must contain Musubi branding, the heading `Musubi Mesh Only`, the message `This service is available only to devices connected to the Musubi mesh.`, and a link to `https://musubi.futago.dev`. Include `<meta name="robots" content="noindex">` and no external scripts.

- [ ] **Step 2: Add the Caddy handler before existing handlers**

Add a mount to the `caddy` service in `/home/shiori/musubi-src/infrastructure_files/docker-compose.yml`:

```yaml
      - /home/shiori/musubi-src/caddy/refusal:/srv/refusal:ro
```

In the `http://:18090` site block, add before `@server_routes`:

```caddyfile
    @mesh_only host *.musubi.futago.dev
    handle @mesh_only {
        root * /srv/refusal
        try_files {path} /index.html
        file_server
        header Cache-Control "no-store"
        header X-Robots-Tag "noindex"
    }
```

- [ ] **Step 3: Validate and apply the Caddy configuration**

Run:

```bash
docker exec musubi-caddy caddy validate --config /etc/caddy/Caddyfile
docker compose -f /home/shiori/musubi-src/infrastructure_files/docker-compose.yml up -d --force-recreate caddy
```

Expected: validation succeeds and the container starts.

- [ ] **Step 4: Verify local responses**

Run:

```bash
curl -s -o /tmp/refusal.html -w '%{http_code}\n' -H 'Host: kensaku.musubi.futago.dev' http://127.0.0.1:18090/api/peers
grep -q 'Musubi Mesh Only' /tmp/refusal.html && echo refusal-ok
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: musubi.futago.dev' http://127.0.0.1:18090/api/peers
curl -s -o /dev/null -w '%{http_code}\n' https://musubi.futago.dev/
```

Expected: wildcard Host returns `200` with `refusal-ok`; exact control-plane API returns `401`; public root returns `200`.

- [ ] **Step 5: Commit repository-side changes**

Any repository-tracked changes (for example compose template or docs) are committed in `nethub`; host-only Caddy files stay on the host. If no repository file changed, record the host verification in the PR/commit notes instead of creating an empty commit.

---

### Task 4: Apply the new config on the live combined server

**Files:**
- Modify on host: `/home/shiori/musubi-src/infrastructure_files/config.yaml`

**Interfaces:**
- Consumes: `server.dnsDomain` and `server.stunPorts: []` from Tasks 1 and 2 in the rebuilt `musubi-server` image.
- Produces: live `Management.DnsDomain == "musubi.internal"`, no public UDP 3478 publish, relay still configured on `musubi.futago.dev:443`.

- [ ] **Step 1: Update live config without touching secrets**

Add under the existing `server:` block:

```yaml
  dnsDomain: musubi.internal
  stunPorts: []
```

Do not print the rest of the file.

- [ ] **Step 2: Rebuild and redeploy `musubi-server`**

Build the combined binary in the WSL Go toolchain using the existing `-p 3 -trimpath -ldflags="-s -w"` workflow, build the clean `musubi-server:latest` image (Debian bookworm-slim, binary at `/usr/local/bin/musubi-server`), recreate the container, and remove any published UDP 3478 mapping from the compose file.

- [ ] **Step 3: Verify live behavior**

Run:

```bash
docker ps --format '{{.Names}} | {{.Image}} | {{.Status}}' | grep musubi
sudo ss -ltnup | grep 3478 || echo no-stun-listener
curl -s -o /dev/null -w '%{http_code}\n' https://musubi.futago.dev/
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: kensaku.musubi.futago.dev' http://127.0.0.1:18090/
docker logs --tail 50 musubi-server 2>&1 | grep -iE 'error|fatal|panic' || echo server-ok
```

Expected: containers running, `no-stun-listener`, root `200`, wildcard refusal `200`, no server errors.

- [ ] **Step 4: Confirm DNS domain through management config**

Check management startup logs or a temporary admin/config inspection that `management.dnsDomain` is `musubi.internal` and peer FQDN resolution uses `.musubi.internal`. Do not print `config.yaml` contents.

## Follow-up plans

- Phase 1B: clean `musubi-proxy:latest` image, private/internal proxy tokens and clusters, private expose binding verification.
- Phase 2: wildcard Cloudflare ingress for `*.musubi.futago.dev` and `*.zeno.futago.dev`, ACM wildcard certificates, exposure public toggle, custom domains.
- Phase 3: portal on `portal.musubi.internal`, desktop/mobile launcher, internal CA distribution, optional Tor v3 onion.
