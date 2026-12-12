/**
 * Probe TLS endpoints using the app's PQ-preferring client policy.
 *
 * Why: Validates negotiated protocol/cipher after deploy without changing app code.
 * Usage: TLS_PROBE_TARGETS=api.openai.com:443,monorail.proxy.rlwy.net:PORT npm run tls:probe
 */
import tls from "node:tls";

import {
  getOutboundTlsConnectOptions,
  getTlsGroups,
} from "../lib/tls-policy.mjs";

function parseTargets() {
  const raw = process.env.TLS_PROBE_TARGETS?.trim();
  if (!raw) {
    console.error(
      "Set TLS_PROBE_TARGETS (comma-separated host:port), e.g. api.openai.com:443",
    );
    process.exit(1);
  }

  return raw.split(",").map((entry) => {
    const trimmed = entry.trim();
    const [host, portStr] = trimmed.split(":");
    const port = Number(portStr ?? "443");
    if (!host || !Number.isFinite(port)) {
      throw new Error(`Invalid TLS_PROBE_TARGETS entry: ${entry}`);
    }
    return { host, port };
  });
}

function probeTarget({ host, port }) {
  return new Promise((resolve, reject) => {
    const options = {
      host,
      port,
      servername: host,
      ...getOutboundTlsConnectOptions(),
    };

    const socket = tls.connect(options, () => {
      const result = {
        host,
        port,
        authorized: socket.authorized,
        protocol: socket.getProtocol(),
        cipher: socket.getCipher(),
        peerCertificate: socket.getPeerCertificate()?.subject?.CN ?? null,
      };
      socket.end();
      resolve(result);
    });

    socket.on("error", reject);
  });
}

async function main() {
  console.log("[tls:probe] OpenSSL", process.versions.openssl);
  console.log("[tls:probe] TLS groups", getTlsGroups());
  console.log(
    "[tls:probe] verify peers",
    getOutboundTlsConnectOptions().rejectUnauthorized,
  );

  const targets = parseTargets();

  for (const target of targets) {
    try {
      const result = await probeTarget(target);
      console.log("[tls:probe] OK", JSON.stringify(result));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error("[tls:probe] FAIL", `${target.host}:${target.port}`, message);
      if (process.env.TLS_ALLOW_CLASSICAL_KEX !== "1") {
        console.error(
          "[tls:probe] Hint: if the peer lacks ML-KEM hybrids, set TLS_ALLOW_CLASSICAL_KEX=1 temporarily.",
        );
      }
      process.exitCode = 1;
    }
  }
}

await main();