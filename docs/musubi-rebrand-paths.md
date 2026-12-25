# Musubi rebrand targets

Reconnaissance of the four NetBird mirror repositories before rebranding to
**Musubi** (ムスビ) — tagline `MESH NETWORK`, default management URL
`https://musubi.futago.dev`.

## musubi-nethub (server, agent, CLI, desktop)

- Brand/default URL:
  - `client/internal/profilemanager/config.go:40` — `DefaultManagementURL = "https://api.netbird.io:443"` (historical `api.wiretrustee.com` at line 42).
  - `client/cmd/root.go:442` — CLI help text using `DefaultManagementURL`.
  - `client/android/preferences_test.go`, `client/internal/profilemanager/*_test.go` — tests that pin the default URL.
  - `AGENTS.md`, `README.md`, `SECURITY.md`, `.goreleaser*.yaml`, `funding.json` — brand/doc/release metadata.
- Build/test:
  - `go test ./...`
  - `go build ./client/...`, server components under `management/`, `signal/`, `relay/` in Docker images `netbirdio/management`, `netbirdio/signal`, `netbirdio/relay`.

## musubi-webui (dashboard)

- `package.json` — `"name": "netbird-dashboard"`, scripts: `npm run test:unit` (Vitest), `npm run build` (Next.js), `npm run lint`.
- `config.json` — runtime config placeholders `NETBIRD_MGMT_API_ENDPOINT`, `NETBIRD_AUTH_*`, `NETBIRD_CLOUD`, etc.
- Brand surfaces:
  - `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/not-found.tsx`, `src/app/PublicPages.stories.tsx`
  - `src/assets/netbird.svg`, `src/assets/netbird-full.svg`, `src/assets/netbird-full-light.svg`
  - `src/assets/icons/NetBirdIcon.tsx`, `src/components/NetBirdLogo.tsx`, `src/components/ui/MemoizedNetBirdIcon.tsx`
  - `src/app/favicon.ico`
  - `src/cloud/contexts/NetBirdCloudProvider.tsx`, `src/components/ui/InstallNetBirdButton.tsx` (cloud-only copy to hide for self-hosted)
- Tests: unit tests alongside components (`src/components/**/*.test.tsx`), `npm run test:unit`.

## musubi-android

- `app/build.gradle.kts` — `namespace = "io.netbird.client"`, `applicationId = getPropertyOrEnv("NETBIRD_APPLICATION_ID") ?: "io.netbird.client"`.
- `version.properties` — `versionCode`, `versionName`.
- `app/src/main/res/values/strings.xml` — `app_name` = `NetBird`, `quick_settings_tile_label`, logo content descriptions, first-install copy; localized `values-*/strings.xml` variants.
- `app/src/main/res/mipmap-*` + `drawable*` — launcher/notification icons and splash assets.
- Submodule `netbird/` (Go mobile core) and `gomobile` build via `./build-android-lib.sh`.
- Build/test: `./gradlew :app:assembleDebug`, unit tests under `app/src/test`; requires Android SDK + JDK 17.

## musubi-ios

- `NetBird/Info.plist` — bundle id `io.netbird.app`, display name `netbird`.
- `NetBird.xcodeproj`, `NetBird/Assets.xcassets` — app target, icons, launch assets.
- Submodule `netbird-core/` built with `./build-go-lib.sh`.
- Build/test: `xcodebuild` on macOS with Xcode (not available on the current Windows host); tests in `NetBirdTests/`.

## Local verification notes

- Rebrand changes must replace user-facing NetBird trademarks/logos while preserving
  BSD-3-Clause, AGPL-3.0, and GPL-3.0 license files and copyright notices.
- Keep `upstream` remote pointing at the original repositories for future sync.
