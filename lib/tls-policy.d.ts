import type { ConnectionOptions } from "node:tls";

/** TLS 1.3 connect options including OpenSSL `groups` ordering (not yet on ConnectionOptions in @types/node). */
export type OutboundTlsConnectOptions = ConnectionOptions & {
  groups: string;
};

export declare const DEFAULT_TLS_GROUPS_HYBRID_FIRST: string;
export declare const DEFAULT_TLS_GROUPS_WITH_CLASSICAL_FALLBACK: string;

export declare function getTlsGroups(): string;
export declare function shouldVerifyTlsPeers(): boolean;
export declare function getOutboundTlsConnectOptions(): OutboundTlsConnectOptions;
export declare function resolvePgSsl(
  connectionString: string,
): OutboundTlsConnectOptions | undefined;