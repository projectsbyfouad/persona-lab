import "server-only";

import https from "node:https";

import { getOutboundTlsConnectOptions } from "../../lib/tls-policy.mjs";

const pqHttpsAgent = new https.Agent(getOutboundTlsConnectOptions());

type FetchInitWithAgent = RequestInit & { agent?: https.Agent };

/**
 * HTTPS fetch with TLS 1.3 and hybrid ML-KEM group preference.
 *
 * Why: Provider API keys are sent over TLS; classical-only KEX is not PQ-ready.
 * How: Node fetch honors `https.Agent`, which receives OpenSSL `groups` per connection.
 */
export function pqFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  return fetch(input, {
    ...init,
    agent: pqHttpsAgent,
  } as FetchInitWithAgent);
}