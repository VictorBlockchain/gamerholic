/**
 * Local-replica identity.
 *
 * Mainnet login uses Internet Identity. A local dfx replica cannot verify
 * mainnet II delegations, so Connect on a local network uses a stable
 * browser Ed25519 key instead.
 */

import type { Identity } from "@dfinity/agent";
import { Ed25519KeyIdentity } from "@dfinity/identity";
import { useMainnetIc } from "./canisters";
import { formatCanisterError } from "./canister-errors";

const STORAGE_KEY = "gh_local_ed25519_identity_v1";

/** True when canister calls should use the local replica, not mainnet II. */
export function isLocalIcNetwork(): boolean {
  return !useMainnetIc();
}

/** Stable Ed25519 identity for local Connect. Not used on mainnet. */
export function getOrCreateLocalIdentity(): Identity {
  if (typeof window === "undefined") {
    return Ed25519KeyIdentity.generate();
  }
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) return Ed25519KeyIdentity.fromJSON(stored);
  } catch {
    /* mint a fresh key below */
  }
  const fresh = Ed25519KeyIdentity.generate();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh.toJSON()));
  } catch {
    /* private mode — identity lives for this page load only */
  }
  return fresh;
}

/** Short, user-facing text for a thrown agent or canister error. */
export function friendlyIcError(
  e: unknown,
  fallback = "Something went wrong",
): string {
  const raw =
    e instanceof Error ? e.message : typeof e === "string" ? e : "";
  if (
    isLocalIcNetwork() &&
    /ECONNREFUSED|Failed to fetch|NetworkError|load failed|fetch failed/i.test(
      raw,
    )
  ) {
    return "Can't reach the local replica. Start dfx and try again.";
  }
  return formatCanisterError(e, fallback);
}
