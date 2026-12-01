# Security

This application is intended for local hosting or trusted team environments by default. `docker-compose.yml` binds to **127.0.0.1**. The UI is read-only without authorization, but import and feed-refresh operations require a bearer token if `ADMIN_TOKEN` is set.

For internet-facing use, set a long random `ADMIN_TOKEN`, configure a TLS-terminating reverse proxy (Caddy/Traefik/nginx), use authentication for read endpoints if needed, apply rate limits at the proxy, and restrict access to `/docs` and `/openapi.json` if they disclose unnecessary metadata. The frontend stores an admin token only in the current session's input field; avoid entering it on untrusted devices.

The selected observer position is persisted in that browser's localStorage; it is sent to your own server only for pass predictions and is never forwarded by OrbitWatch to CelesTrak. Do not serve this from a shared origin with untrusted apps.

The `GROUP` parameter is a fixed allowlist. User-controlled URLs are not fetched. TLE imports are capped at 1 MB/500 items with checksum verification. The remote CelesTrak response is capped in size. No reverse-proxy authentication, CAPTCHA, CSRF tokens or end-user account system is included.

Report vulnerabilities privately to the maintainers of the repository through a GitHub Security Advisory. Do not post proof-of-concept secrets in public issues.
