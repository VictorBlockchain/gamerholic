/**
 * Real wallet read model.
 *
 * ICP lives in the gh_backend canister's account at `owner = gh_backend`,
 * `subaccount = principal bytes padded to 32`. The legacy 64-char account id
 * is derived client-side with SHA-224 + CRC32; the canister never fabricates
 * one from principal bytes.
 */

import { Principal } from "@dfinity/principal";
import type { Identity } from "@dfinity/agent";
import { createBackendActor, isCanisterConfigured } from "./canisters";

export type WalletActivity = {
  at: number;
  text: string;
};

export type WalletSnapshot = {
  owner: string;
  subaccount: Uint8Array;
  accountId: string;
  balanceE8s: bigint;
  activity: WalletActivity[];
  updatedAt: number;
};

type WalletActor = {
  getMyDepositAccount: () => Promise<{
    owner: { toText(): string };
    subaccount: number[] | Uint8Array;
  }>;
  getMyICPBalance: () => Promise<bigint>;
  getUserActivity: (
    user: string,
    limit: [] | [bigint],
  ) => Promise<[bigint, string][]>;
};

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}


// SHA-224 (FIPS 180-4). A small local implementation keeps the wallet bundle
// free of a crypto-package resolution dependency while deriving the legacy
// ICP account id.
const SHA224_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const SHA224_IV = new Uint32Array([
  0xc1059ed8, 0x367cd507, 0x3070dd17, 0xf70e5939,
  0xffc00b31, 0x68581511, 0x64f98fa7, 0xbefa4fa4,
]);

function rotr(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

export function sha224(data: Uint8Array): Uint8Array {
  const len = data.length;
  const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  const bitsHi = Math.floor(len / 0x20000000);
  const bitsLo = (len << 3) >>> 0;
  view.setUint32(padded.length - 8, bitsHi, false);
  view.setUint32(padded.length - 4, bitsLo, false);

  const h = new Uint32Array(SHA224_IV);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h[0], b = h[1], c = h[2], d = h[3];
    let e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + SHA224_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  const out = new Uint8Array(28);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 7; i++) outView.setUint32(i * 4, h[i], false);
  return out;
}

/** ICP legacy AccountIdentifier: 4-byte CRC32 + 28-byte SHA-224. */
export function accountIdentifier(owner: Principal, subaccount: Uint8Array): string {
  const domain = new TextEncoder().encode("\x0aaccount-id");
  const data = concat(domain, owner.toUint8Array(), subaccount);
  const hash = sha224(data);
  const checksum = crc32(hash);
  const out = new Uint8Array(32);
  new DataView(out.buffer).setUint32(0, checksum, false);
  out.set(hash, 4);
  return hex(out);
}

function normalizeSubaccount(value: number[] | Uint8Array): Uint8Array {
  const raw = value instanceof Uint8Array ? value : Uint8Array.from(value);
  if (raw.length === 32) return raw;
  const out = new Uint8Array(32);
  out.set(raw.slice(0, 32));
  return out;
}

export async function loadWallet(
  identity?: Identity | null,
): Promise<WalletSnapshot> {
  if (!isCanisterConfigured()) throw new Error("Canister not configured");
  const actor = (await createBackendActor(identity)) as unknown as WalletActor;
  if (!actor) throw new Error("Wallet actor unavailable");

  const [account, balance] = await Promise.all([
    actor.getMyDepositAccount(),
    actor.getMyICPBalance(),
  ]);
  const owner = account.owner.toText();
  const subaccount = normalizeSubaccount(account.subaccount);
  const actorPrincipal = identity?.getPrincipal().toText() ?? owner;
  let activity: [bigint, string][] = [];
  try {
    activity = await actor.getUserActivity(actorPrincipal, [BigInt(20)]);
  } catch {
    /* activity is best-effort */
  }

  return {
    owner,
    subaccount,
    accountId: accountIdentifier(Principal.fromText(owner), subaccount),
    balanceE8s: BigInt(balance),
    activity: activity
      .map(([at, text]) => ({ at: Number(at / BigInt(1_000_000)), text }))
      .sort((a, b) => b.at - a.at),
    updatedAt: Date.now(),
  };
}

export function shortAccount(addr: string, head = 10, tail = 8): string {
  if (!addr || addr.length <= head + tail + 3) return addr;
  return `${addr.slice(0, head)}…${addr.slice(-tail)}`;
}

export function formatWhen(ms: number): string {
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}
