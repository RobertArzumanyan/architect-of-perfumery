# Deployment

1. Server with Docker. Put a TLS reverse proxy in front (Caddy, Traefik or nginx with Let's Encrypt) that forwards to `web:80`. Set `COOKIE_SECURE=true` and `TRUST_PROXY=1`.
2. Copy `.env.example` to `.env` and `backend/.env.example` to `backend/.env`, then fill them in. Secrets are only ever stored in these files or the host's secret manager.
3. `docker compose up -d --build`, then `npm run migrate`, `npm run seed` and `create-admin` inside the `api` container.
4. Payments: set the Idram (`IDRAM_*`) and card gateway (`CARD_GATEWAY_*`) variables, then enable each method in admin A8. `PAYMENT_SANDBOX_ENABLED` must stay `false` in production (the API refuses to start the sandbox there). The Idram checksum format must be verified against Idram's merchant documentation before going live.
5. E-mail: set `SMTP_*` and `MAIL_FROM`. Until these are set, the outbox keeps messages pending and sends nothing.
6. Launch checklist: replace the placeholder content (see `docs/design/CONTENT-REGISTER.md`), approve D01–D39, switch on Launch mode in A7, and set up the backups described in `docs/database/MIGRATIONS-AND-BACKUP.md`.
