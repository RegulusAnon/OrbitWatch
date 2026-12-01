# Contributing / Contribuindo

1. Open an issue describing the bug or enhancement (or discuss a large change first).
2. Fork the repository and create a descriptive feature branch.
3. Follow the existing modular structure: API in `backend/app`, orbital calculations in `backend/app/orbits.py`, UI in `frontend/src`.
4. Add tests when touching parsers or physics and run `pytest -q tests`, `python -m compileall -q backend/app` and `npm run check` in `frontend`.
5. Never commit `.env`, API credentials, personal observer coordinates, large raw catalogs or copyrighted third-party assets.
6. Submit a pull request with the motivation, tests, and UI screenshots if applicable.
7. Keep PRs manageable. Contributions are offered under the project's MIT license.

Core principles: accessible UX; predictable propagation; truthful timestamps and data-age warnings; independent local deployments; respectful rates/attribution for CelesTrak.

## Code of conduct

Be respectful, assume good faith, do not harass contributors, and focus discussion on technical changes. Maintainers may moderate abusive contributions.

Powered by Pantheon Team.
