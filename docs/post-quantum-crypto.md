# Post-quantum cryptography — Persona Lab

Persona Lab enforces a **shared TLS policy** in `lib/tls-policy.mjs` for:

- **PostgreSQL** (`pg`) on public `DATABASE_URL` hosts
- **Outbound HTTPS** to LLM providers (`pqFetch` with `https.Agent`, plus `OPENSSL_CONF` bootstrap for `@google/genai` native fetch)

## In-application controls

| Control | Default | Purpose |
|---------|---------|---------|
| TLS version | 1.3 only | Drop TLS 1.2 classical handshakes |
| Key exchange groups | `X25519MLKEM768:P-384` | Hybrid ML-KEM first; **P-384** ECDHE stopgap |
| Classical X25519 | Off | Set `TLS_ALLOW_CLASSICAL_KEX=1` only if a peer cannot do ML-KEM |
| Certificate verification | On | System trust store + optional `DATABASE_SSL_CA` / `TLS_EXTRA_CA` |
| Skip verify | Off | `TLS_INSECURE_SKIP_VERIFY=1` — **local debugging only** |

Session cookies remain **HMAC-SHA-256** (symmetric). They are not replaced by ML-DSA; rotate `AUTH_SECRET` on schedule.

## Railway deployment

1. **Prefer** `postgres.railway.internal` for `DATABASE_URL` inside the same Railway project (no TLS; private network).
2. If you must use the **public Postgres proxy**, keep verification enabled. Railway’s endpoint typically chains to a public CA; add `DATABASE_SSL_CA` only if Railway documents a custom root.
3. Set **no** `TLS_INSECURE_SKIP_VERIFY` in production.
4. After deploy, run `TLS_PROBE_TARGETS=… npm run tls:probe` from a machine with network access to your DB/API hosts.

## Platform items (outside this repo)

Track separately on your infrastructure checklist:

| Item | Target |
|------|--------|
| User-facing HTTPS (Railway edge) | TLS 1.3 + hybrid KEX when Railway supports it |
| TLS certificates (edge / CDN) | **ML-DSA** roots and leaves when your CA offers them; **RSA-3072** or **P-384** stopgap |
| SSH (admin / Git) | Kex `mlkem768x25519-sha256`; host/user keys **ML-DSA** when OpenSSH build supports them |
| Artifact / image signing | ML-DSA or hybrid policies when CI/registry supports them |
| Google Vertex / service accounts | Prefer **`GEMINI_API_KEY`** over JWT service-account flows to avoid transitive **ES256/RS256** from `jwa` |

See `docs/ssh-client-pq.example` and `config/openssl-pq.example.cnf` for operator templates.

## Verifying handshakes

```bash
TLS_PROBE_TARGETS=api.openai.com:443,api.anthropic.com:443 npm run tls:probe
```

If a target fails with hybrid-only groups, temporarily set `TLS_ALLOW_CLASSICAL_KEX=1`, probe again, and open a ticket with the provider to enable **X25519MLKEM768**.