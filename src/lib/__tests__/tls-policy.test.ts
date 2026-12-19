import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { register } from "@/instrumentation";
import {
  DEFAULT_TLS_GROUPS_HYBRID_FIRST,
  DEFAULT_TLS_GROUPS_WITH_CLASSICAL_FALLBACK,
  getOutboundTlsConnectOptions,
  getTlsGroups,
  resolvePgSsl,
} from "../../../lib/tls-policy.mjs";

const ENV_KEYS = [
  "TLS_GROUPS",
  "TLS_ALLOW_CLASSICAL_KEX",
  "TLS_INSECURE_SKIP_VERIFY",
  "DATABASE_SSL_CA",
] as const;

function resetTlsEnv() {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
}

describe("tls-policy", () => {
  afterEach(() => {
    resetTlsEnv();
  });

  it("prefers hybrid ML-KEM groups without classical X25519 by default", () => {
    assert.equal(getTlsGroups(), DEFAULT_TLS_GROUPS_HYBRID_FIRST);
    assert.equal(
      getTlsGroups().startsWith("X25519MLKEM768"),
      true,
      "hybrid group must be first",
    );
  });

  it("appends X25519 only when TLS_ALLOW_CLASSICAL_KEX=1", () => {
    process.env.TLS_ALLOW_CLASSICAL_KEX = "1";
    assert.equal(getTlsGroups(), DEFAULT_TLS_GROUPS_WITH_CLASSICAL_FALLBACK);
  });

  it("uses TLS 1.3 with verification enabled by default for remote Postgres", () => {
    const ssl = resolvePgSsl("postgresql://u:p@monorail.proxy.rlwy.net:12345/railway");
    assert.ok(ssl);
    assert.equal(ssl?.minVersion, "TLSv1.3");
    assert.equal(ssl?.maxVersion, "TLSv1.3");
    assert.equal(ssl?.rejectUnauthorized, true);
    assert.equal(ssl?.groups, DEFAULT_TLS_GROUPS_HYBRID_FIRST);
  });

  it("disables SSL for internal and local database hosts", () => {
    assert.equal(resolvePgSsl("postgresql://u:p@localhost:5432/db"), undefined);
    assert.equal(
      resolvePgSsl("postgresql://u:p@postgres.railway.internal:5432/railway"),
      undefined,
    );
  });

  it("allows TLS_INSECURE_SKIP_VERIFY=1 for broken local proxies only", () => {
    process.env.TLS_INSECURE_SKIP_VERIFY = "1";
    const options = getOutboundTlsConnectOptions();
    assert.equal(options.rejectUnauthorized, false);
  });

  it("loads lib/bootstrap-openssl.mjs from Next.js instrumentation register()", async () => {
    const prevRuntime = process.env.NEXT_RUNTIME;
    const prevConf = process.env.OPENSSL_CONF;
    try {
      process.env.NEXT_RUNTIME = "nodejs";
      delete process.env.OPENSSL_CONF;
      await register();
      assert.match(
        process.env.OPENSSL_CONF ?? "",
        /lib[\\/]openssl-pq-groups\.cnf$/,
      );
    } finally {
      if (prevRuntime === undefined) delete process.env.NEXT_RUNTIME;
      else process.env.NEXT_RUNTIME = prevRuntime;
      if (prevConf === undefined) delete process.env.OPENSSL_CONF;
      else process.env.OPENSSL_CONF = prevConf;
    }
  });
});