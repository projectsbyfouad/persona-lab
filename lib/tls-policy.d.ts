import type { ConnectionOptions } from "node:tls";
import type { PoolConfig } from "pg";

export declare const DEFAULT_TLS_GROUPS_HYBRID_FIRST: string;
export declare const DEFAULT_TLS_GROUPS_WITH_CLASSICAL_FALLBACK: string;

export declare function getTlsGroups(): string;
export declare function shouldVerifyTlsPeers(): boolean;
export declare function getOutboundTlsConnectOptions(): ConnectionOptions;
export declare function resolvePgSsl(
  connectionString: string,
): PoolConfig["ssl"] | undefined;