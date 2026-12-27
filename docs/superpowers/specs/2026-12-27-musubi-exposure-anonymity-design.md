# Musubi Exposure, Internal Domain, and Anonymity Design

- Status: Draft for review
- Date: 2026-12-27
- Scope: `nethub`, `webui`, desktop/mobile clients, and Futago host ingress for `futago.dev`

## 1. Intent

Musubi must provide three distinct exposure surfaces for a service (for example, a
service named `kensaku`), plus a private portal and a first-class launcher:

| Surface | Example hostname | Who can reach it | Public DNS |
| --- | --- | --- | --- |
| Control plane | `musubi.futago.dev` | Internet, then Musubi OIDC login | Yes, via Cloudflare Tunnel |
| Private exposure | `kensaku.musubi.futago.dev` | Only peers connected to the Musubi mesh and allowed by access groups | Yes, wildcard resolves to a uniform refusal page |
| Strict internal exposure | `kensaku.musubi.internal` | Only peers connected to the Musubi mesh | No; outside the mesh it is NXDOMAIN |
| Public exposure (when enabled) | `kensaku.zeno.futago.dev` or `kensaku.com` | Internet, gated by per-service auth | Yes, via Cloudflare Tunnel |
| Optional Tor surface | `<56-char-v3>.onion` | Tor clients only | Tor network only |

Success criteria:

1. A service marked private is reachable through a normal browser on a device with an
   active Musubi connection, and a public visitor receives a uniform Musubi refusal page
   without learning whether the private service exists.
2. A strict internal service has no public DNS record at all and is reachable only
   through Musubi MagicDNS and the WireGuard overlay.
3. Enabling public exposure for a service creates a public hostname under
   `*.zeno.futago.dev`, and custom domains routed through Cloudflare Tunnel continue to
   work with Musubi's domain validation.
4. A portal served on the internal domain lists the device's reachable services, and
   the Musubi desktop/mobile applications act as a launcher for them.
5. No origin listening port, DNS record, or TLS metadata exposes the Futago host's
   public IP for Musubi traffic.

## 2. Naming decisions

### 2.1 Internal TLD

`.onion` is reserved by RFC 7686 for Tor hidden services. It cannot be used as a generic
internal DNS TLD: browsers and stub resolvers treat it specially, and real onion
addresses are key-derived 56-character v3 labels rather than chosen names.

The internal mesh-only TLD is therefore `musubi.internal`. `.internal` is reserved by
ICANN for private use and does not collide with public DNS. The desired
`kensaku.musubi.onion` name is mapped to `kensaku.musubi.internal`.

A real Tor hidden service is a separate, optional feature and uses an actual v3 onion
address generated from a key pair, not a vanity `musubi.onion` name.

### 2.2 Surface mapping

- Control plane: `musubi.futago.dev` (unchanged).
- Private exposure: `kensaku.musubi.futago.dev` (for example).
- Strict internal exposure: `kensaku.musubi.internal` (for example).
- Public exposure: `kensaku.zeno.futago.dev` (for example), and optionally a custom
  domain such as `kensaku.com` attached through Cloudflare Tunnel.
- Tor, optional: an actual v3 onion address for a separately selected hidden service.

## 3. Architecture

### 3.1 Proxy clusters

Three proxy clusters are registered with management:

| Cluster | Proxy domain | Placement | Purpose |
| --- | --- | --- | --- |
| Private | `musubi.futago.dev` | Loopback TLS listener; no public Cloudflare route to the proxy for private bindings | Private services resolved through MagicDNS to the proxy overlay IP |
| Internal | `musubi.internal` | Loopback TLS listener; no public DNS or Cloudflare route at all | Strict mesh-only services and the internal portal |
| Public | `zeno.futago.dev` | Loopback TLS listener behind the wildcard Cloudflare Tunnel ingress for `*.zeno.futago.dev` | Public services with per-service authentication and custom domain bindings |

Each cluster runs `musubi-proxy` with `NB_PROXY_PRIVATE=true` so private services can
use `AccessGroups` and per-account WireGuard inbound listeners. Private clusters must
not be routed from the public Cloudflare Tunnel to private service mappings.

The existing proxy implementation supplies the core enforcement:

- A private service requires HTTP mode and at least one `AccessGroups` entry.
- Management injects a non-authoritative MagicDNS zone with an A record mapping the
  service hostname to the connected proxy peer's overlay IP for allowed peer groups.
- The proxy's per-account inbound listener validates the caller through
  `ValidateTunnelPeer` (tunnel IP plus peer group membership) before forwarding.
- Public listeners do not serve private services; an unknown or private host on a
  public listener returns Musubi's uniform 404 error page and closes the connection.

### 3.2 Exposure model

Introduce an exposure as the user-facing unit that groups bindings for one target:

- `name`: for example `kensaku`
- `owner`: peer or service that owns the target
- `target`: peer service port/protocol (HTTP for private/internal modes)
- `access_groups`: peers allowed to reach private/internal bindings
- `bindings`:
  - `private`: `<name>.musubi.futago.dev` on the private cluster
  - `internal`: `<name>.musubi.internal` on the internal cluster
  - `public`: a toggle; when enabled, `<name>.zeno.futago.dev` on the public cluster,
    plus optional custom domains
- `auth`: PIN, password, OIDC, emailed magic link, or NetBird-only per binding type
- `created_by`: CLI `musubi expose`, dashboard, or portal API

The exposure controller materializes and removes the corresponding proxy services in
each cluster. Stopping an ephemeral exposure removes all of its bindings. Toggling
public exposure off removes the public binding and custom domain routes without
touching private or internal bindings.

Default behavior:

- An exposure starts private (and may also receive an internal binding when the
  operator selects strict internal-only mode).
- Public exposure is opt-in and must be enabled explicitly.
- Generated labels remain random 12-character alphanumeric values, or a prefix plus a
  random 4-character suffix, matching existing `musubi expose` behavior.

### 3.3 DNS and resolution

`musubi.futago.dev` zone:

- Exact `musubi.futago.dev` routes through Cloudflare Tunnel to Caddy on
  `127.0.0.1:18090`.
- Wildcard `*.musubi.futago.dev` resolves publicly only to the Cloudflare Tunnel
  refusal handler. Anonymous Wildcard DNS is required so public visitors receive the
  uniform refusal page instead of NXDOMAIN.
- On a connected Musubi device, MagicDNS holds a non-authoritative local zone for the
  private cluster domain. Exact private service records resolve to the proxy overlay IP
  for authorized peers; unknown names fall through to public DNS.

`musubi.internal` zone:

- Never delegated in public DNS.
- Management `dnsDomain` is set to `musubi.internal` so peer names become
  `<peer>.musubi.internal`.
- Private service records resolve only through MagicDNS on enrolled peers.

`zeno.futago.dev` zone:

- Wildcard `*.zeno.futago.dev` routes through Cloudflare Tunnel to the public proxy.
- Public services use long random labels unless a custom name is explicitly set.
- Proxy 404 and auth pages are Musubi-branded.

Combined server change required:

- `combined/cmd/config.go` currently overwrites `management.dnsDomain` with the
  exposed host. Expose `server.dnsDomain` in the YAML config, map it onto
  `management.dnsDomain`, and fall back to the exposed host only when it is unset.

### 3.4 TLS

- Control plane: existing Cloudflare edge certificate for `musubi.futago.dev`.
- Public refusal handler for `*.musubi.futago.dev`: Cloudflare edge certificate
  covering the wildcard. Advanced Certificate Manager wildcard certificates are
  preferred because per-hostname Total TLS certificates publish hostnames to
  Certificate Transparency logs.
- Private proxy hostname `*.musubi.futago.dev`: a publicly trusted wildcard
  certificate obtained with ACME DNS-01 (for example through the Cloudflare DNS API)
  and installed on the private proxy. Clients connect directly over WireGuard to the
  proxy overlay IP and validate this certificate in the browser.
- Strict internal cluster `*.musubi.internal`: private CA wildcard certificate (for
  example Caddy internal CA or step-ca). The root certificate is distributed to managed
  devices by the Musubi client/MDM and trusted by the operating system.
- Public cluster `*.zeno.futago.dev`: Cloudflare edge certificate for browser traffic;
  cloudflared-to-proxy uses an origin/self-signed certificate with origin verification
  disabled only on the loopback listener, or the same ACME wildcard installed on the
  proxy.
- Custom domains: TLS is handled by the Cloudflare zone/tunnel that owns the hostname,
  or by Cloudflare for SaaS when the domain is not in the Futago zone.

Wildcard certificates should be preferred over per-hostname certificates for random
ephemeral labels to avoid leaking service names and creation times through Certificate
Transparency logs.

Current deployment note: the available Cloudflare tokens on the futago host only carry
DNS permissions, so `*.musubi.futago.dev` and `*.zeno.futago.dev` currently use
DNS-only A records to the futago origin with a Let's Encrypt DNS-01 wildcard
certificate served by nginx (which proxies to Caddy/refusal and the public proxy).
The exact control plane `musubi.futago.dev` remains behind Cloudflare Tunnel. This
fallback exposes the origin IP and should be replaced by Cloudflare Tunnel with edge
wildcard certificates if a token with SSL/ACM permissions becomes available.

### 3.5 Refusal landing page

The refusal page is a single Musubi-rendered page (for example served by Caddy or a
dedicated refusal route, not the backend peer) with:

- Musubi branding and an explanation that the service is available only to Musubi mesh
  devices.
- A link to the control plane to sign in or download the client.
- No reflection of whether the requested hostname exists, no backend contact, and
  `Connection: close` plus `Cache-Control: no-store`.
- Uniform response for unknown, disabled, and private-only hostnames.
- Access logging disabled or anonymized at the origin.

For public cluster misses, the existing proxy `Service Not Found` page remains the
fallback; a custom public refusal page may replace it in a later polish step.

### 3.6 Custom domains through Cloudflare Tunnel

A custom domain such as `kensaku.com` is supported through two steps:

1. Register the custom domain in Musubi. Existing validation expects
   `validation.kensaku.com` to be a CNAME to the public cluster domain
   (`zeno.futago.dev`).
2. Route `kensaku.com` in the Cloudflare Tunnel that belongs to the custom domain to
   the Musubi public proxy listener (for example, the same tunnel rule shape as
   `musubi.yml`).

When Musubi manages the Cloudflare zone itself, the public tunnel and custom hostname
can be provisioned directly. When the customer owns the Cloudflare account, they point
their own tunnel hostname at the Musubi public proxy; Musubi only validates the domain
and creates the public service binding.

## 4. Portal

The portal is a first-class surface served on the internal mesh:

- Default hostname: `portal.musubi.internal` (or `musubi.internal` as alias).
- Only resolvable and reachable while connected to the Musubi mesh.
- Served by a private proxy binding using a direct loopback upstream to the portal
  container or webui portal route.
- Lists exposures and bindings visible to the signed-in device/user, including:
  - private hostname (`kensaku.musubi.futago.dev`)
  - internal hostname (`kensaku.musubi.internal`)
  - public hostname (`kensaku.zeno.futago.dev`) and custom domains when enabled
  - status (online/offline, public enabled/disabled, auth mode)
- Provides open-in-browser actions, copyable URLs, and QR codes for mobile handoff.
- Requires authentication (OIDC PKCE against the control plane or an equivalent
  device-bound session) and never exposes another account's exposures.
- Public exposure toggle is allowed only for authorized owners and writes through the
  exposure API.

## 5. Launcher

The portal and launcher are mandatory deliverables, implemented inside existing clients
rather than as a browser fork:

- Desktop (Wails) and Android/iOS Musubi applications add a Services/Launcher screen
  backed by the portal/management API.
- The launcher shows VPN connection status, MagicDNS status, and the reachable internal
  services for the active account.
- Opening a service uses the system browser by default, or an embedded webview where
  the platform supports it.
- The client installs or makes available the internal CA required for
  `*.musubi.internal` (platform trust/profile where available).
- The launcher checks that MagicDNS is the effective resolver for `.musubi.internal` and
  warns when a browser or OS DoH setting bypasses it.
- Mobile apps can display a QR code generated by the portal to hand off URLs between
  devices.
- Optional Tor mode, if implemented later, opens a real v3 onion address through Tor
  Browser/Orbot rather than pretending `.onion` is a normal internal DNS zone.

A standalone Chromium fork is explicitly out of scope. A lightweight PWA portal and the
native launcher cover the requirement with lower maintenance and security cost.

## 6. Anonymity and hardening

Threat boundaries:

- Private and internal surfaces: traffic stays inside WireGuard; origin IP is not
  advertised; public visitors only reach the refusal handler or NXDOMAIN.
- Public surface: Cloudflare is the trusted TLS edge and sees client IPs, SNI, and
  HTTP metadata. Cloudflare Tunnel is not Tor-grade anonymity.
- Strict surface: `.musubi.internal` over the mesh; optional Tor v3 hidden service for
  a deliberately separate, onion-only entry point.

Required hardening:

- Remove public UDP 3478/STUN publishing from the Musubi compose configuration and
  stop advertising local STUN through the combined server.
- Force relay mode for clients and the embedded proxy peers
  (`--force-relay`, `NB_FORCE_RELAY=true`, or MDM policy) so relay traffic uses
  `rels://musubi.futago.dev:443` through Cloudflare Tunnel.
- Keep dashboard, server, Caddy, and all proxy listeners bound to loopback or the
  private Docker network.
- Do not trust `X-Forwarded-For` or `CF-Connecting-IP` for identity or logging on
  internal paths; strip forwarded headers before private backends.
- Keep anonymous metrics and GeoIP updates disabled.
- Use random subdomain labels by default; do not place peer hostnames or user identity
  in public DNS.
- Keep session cookies host-only; never scope them to `musubi.futago.dev` across all
  service subdomains.
- Maintain UFW default-deny inbound; audit the host-wide nginx listeners on ports 80
  and 443 so they do not provide an unintended public origin path unrelated to Musubi.
- Cloudflare edge logs are outside Musubi's control; document this limitation for users
  of public exposures.

## 7. Implementation phases

### Phase 1 - Internal and private naming

- Patch combined configuration to honor explicit `server.dnsDomain` when mapping
  onto `management.dnsDomain`.
- Set `dnsDomain: musubi.internal`.
- Run internal and private proxy clusters with `NB_PROXY_PRIVATE=true`.
- Implement private exposure binding and split-horizon resolution for
  `<name>.musubi.futago.dev` and `<name>.musubi.internal`.
- Add uniform refusal handler for public `*.musubi.futago.dev`.
- Remove STUN/UDP publishing and enforce relay-only testing.
- Verify with a connected peer and an unconnected client.

### Phase 2 - Public exposure and custom domains

- Provision wildcard `*.zeno.futago.dev` Cloudflare Tunnel ingress and edge/wildcard
  certificates for the public cluster.
- Add public toggle to the exposure model and CLI/dashboard APIs.
- Implement custom-domain validation and Cloudflare Tunnel hostname routing.
- Configure public proxy auth defaults and refusal behavior.
- In case ACM wildcard certificates are not purchased yet, keep public exposure
  disabled while Phase 1 is active.

### Phase 3 - Portal and launcher

- Build the portal page/container on `portal.musubi.internal`.
- Build the Services/Launcher surface in desktop and mobile clients.
- Distribute internal CA trust and add MagicDNS/DoH warnings.
- Verify end-to-end browser access from desktop and mobile.

### Phase 4 - Optional Tor and polish

- Add a Tor v3 hidden service for the control plane or portal behind a separate opt-in
  configuration.
- Add polished refusal page copy, QR sharing, and logging minimization checks.

## 8. Verification

- Connected peer opens `https://kensaku.musubi.futago.dev` in a normal browser and
  reaches the backend; a peer outside the access group gets a refusal; a public client
  reaches the uniform refusal page and never touches the backend.
- `https://kensaku.musubi.internal` resolves only on connected peers; public DNS
  returns NXDOMAIN.
- Enabling public exposure makes `https://kensaku.zeno.futago.dev` reachable with
  configured auth; disabling it removes the public route.
- A custom domain such as `kensaku.com` routes through its Cloudflare Tunnel and
  validates via `validation.kensaku.com`.
- Portal and launcher list bindings and open services; internal CA is trusted; DoH
  bypass warning works.
- No UDP 3478 or inbound Musubi port is exposed; relay-only connectivity succeeds.
- No `netbird` string appears in user-facing URLs, pages, Docker image names, or
  runtime metadata touched by this work.

## 9. Open decisions before implementation

- Confirm Advanced Certificate Manager budget for wildcard certificates under
  `futago.dev`, or choose a dedicated registrable domain for public/private surfaces.
- Confirm whether both private and strict internal hostnames are auto-created for every
  exposure, or strict internal is an explicit per-exposure mode.
- Confirm custom-domain provisioning flow: Musubi-managed Cloudflare zone versus
  customer-managed Cloudflare Tunnel/zone.
- Confirm whether the optional Tor v3 hidden service is in scope now or deferred to
  Phase 4.
