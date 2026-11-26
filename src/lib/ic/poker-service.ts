import type { Identity } from "@dfinity/agent";
import { createBackendActor, icpToE8s, isCanisterConfigured } from "./canisters";

/** On-chain Puzzle Hold'em (gh_backend poker referee). */

export type PokerOffer = { offerId: number; puzzle: string };

export type PokerTableView = {
  id: string;
  seat: number;
  maxPlayers: number;
  players: string[];
  stacks: number[];
  pot: number;
  board: number[];
  holes: number[];
  offer: PokerOffer[];
  phase: string;
  actingSeat: number | null;
  deadlineMs: number;
  currentBet: number;
  committed: number[];
  folded: boolean[];
  winner: number | null;
  handNo: number;
  status: number;
  reveal: number[][];
  entryFee: number;
  smallBlind: number;
  bigBlind: number;
  blindLevel: number;
  nextBlindInMs: number;
  online: boolean[];
  graceUsed: boolean[];
};

export type PokerTableSummary = {
  id: string;
  maxPlayers: number;
  players: string[];
  stacks: number[];
  phase: string;
  status: number;
  winner: number | null;
  handNo: number;
  entryFee: number;
  smallBlind: number;
  bigBlind: number;
  blindLevel: number;
  nextBlindInMs: number;
};

type RawView = {
  id: string;
  seat: number | bigint;
  maxPlayers: bigint;
  players: { toText(): string }[];
  stacks: bigint[];
  pot: bigint;
  board: Uint8Array | number[];
  holes: Uint8Array | number[];
  offer: { offerId: number | bigint; puzzle: string }[];
  phase: string;
  actingSeat: [] | [number | bigint];
  deadline: bigint;
  currentBet: bigint;
  committed: bigint[];
  folded: boolean[];
  winner: [] | [number | bigint];
  handNo: bigint;
  status: bigint;
  reveal: (Uint8Array | number[])[];
  entryFee: bigint;
  smallBlind: bigint;
  bigBlind: bigint;
  blindLevel: bigint;
  nextBlindInMs: bigint;
  online: boolean[];
  graceUsed: boolean[];
};


type RawSummary = {
  id: string;
  maxPlayers: bigint;
  players: { toText(): string }[];
  stacks: bigint[];
  phase: string;
  status: bigint;
  winner: [] | [number | bigint];
  handNo: bigint;
  entryFee: bigint;
  smallBlind: bigint;
  bigBlind: bigint;
  blindLevel: bigint;
  nextBlindInMs: bigint;
  online: boolean[];
  graceUsed: boolean[];
};

export type PokerIssue = {
  id: string;
  tableId: string;
  reporter: string;
  at: number;
  note: string;
  resolved: boolean;
};

type RawIssue = {
  id: string;
  tableId: string;
  reporter: { toText(): string };
  at: bigint;
  note: string;
  resolved: boolean;
};

type PokerActor = {
  createPokerTable: (maxPlayers: bigint, entryFee: bigint) => Promise<string>;
  joinPokerTable: (id: string) => Promise<boolean>;
  startPokerHand: (id: string) => Promise<boolean>;
  submitPokerPick: (id: string, offerId: number) => Promise<boolean>;
  submitPokerBet: (id: string, kind: string, amount: bigint) => Promise<boolean>;
  claimPokerTimeout: (id: string) => Promise<boolean>;
  checkInPokerTable: (id: string) => Promise<boolean>;
  claimPokerTablePrize: (id: string) => Promise<{ ok: boolean; err: string }>;
  cancelPokerTable: (id: string) => Promise<boolean>;
  getPokerTableView: (id: string) => Promise<[] | [RawView]>;
  getPokerTableSummary: (id: string) => Promise<[] | [RawSummary]>;
  reportPokerIssue: (tableId: string, note: string) => Promise<boolean>;
  getPokerIssues: () => Promise<RawIssue[]>;
  resolvePokerIssue: (id: string) => Promise<boolean>;
};

function unwrap<T>(opt: [] | [T]): T | null {
  return Array.isArray(opt) && opt.length ? opt[0] : null;
}

function bytes(xs: Uint8Array | number[]): number[] {
  return Array.from(xs);
}

function num(x: bigint | number): number {
  return Number(x);
}

function mapView(v: RawView): PokerTableView {
  return {
    id: v.id,
    seat: num(v.seat),
    maxPlayers: num(v.maxPlayers),
    players: v.players.map((p) => p.toText()),
    stacks: v.stacks.map(num),
    pot: num(v.pot),
    board: bytes(v.board),
    holes: bytes(v.holes),
    offer: v.offer.map((o) => ({ offerId: num(o.offerId), puzzle: o.puzzle })),
    phase: v.phase,
    actingSeat: v.actingSeat.length ? num(v.actingSeat[0]) : null,
    deadlineMs: Number(v.deadline / BigInt(1_000_000)),
    currentBet: num(v.currentBet),
    committed: v.committed.map(num),
    folded: v.folded,
    winner: v.winner.length ? num(v.winner[0]) : null,
    handNo: num(v.handNo),
    status: num(v.status),
    reveal: v.reveal.map(bytes),
    entryFee: num(v.entryFee),
    smallBlind: num(v.smallBlind),
    bigBlind: num(v.bigBlind),
    blindLevel: num(v.blindLevel),
    nextBlindInMs: num(v.nextBlindInMs),
    online: v.online,
    graceUsed: v.graceUsed,
  };
}

async function actorFor(identity?: Identity | null) {
  if (!isCanisterConfigured()) {
    throw new Error(
      "Canister not configured. Set NEXT_PUBLIC_GH_BACKEND_CANISTER_ID and run dfx deploy.",
    );
  }
  const actor = await createBackendActor(identity);
  if (!actor) throw new Error("Backend actor unavailable");
  return actor;
}

export async function createPokerTable(
  maxPlayers: number,
  entryFeeIcp: number,
  identity?: Identity | null,
): Promise<string> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  const id = (await actor.createPokerTable(BigInt(maxPlayers), icpToE8s(entryFeeIcp))) as string;
  if (String(id).startsWith("Error:")) throw new Error(String(id));
  return id;
}

export async function joinPokerTable(id: string, identity?: Identity | null): Promise<boolean> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  return (await actor.joinPokerTable(id)) as boolean;
}

export async function startPokerHand(id: string, identity?: Identity | null): Promise<boolean> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  return (await actor.startPokerHand(id)) as boolean;
}

export async function submitPokerPick(
  id: string,
  offerId: number,
  identity?: Identity | null,
): Promise<boolean> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  return (await actor.submitPokerPick(id, offerId)) as boolean;
}

export async function submitPokerBet(
  id: string,
  kind: "fold" | "check" | "call" | "bet" | "raise" | "allin",
  amount: number,
  identity?: Identity | null,
): Promise<boolean> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  return (await actor.submitPokerBet(id, kind, BigInt(amount))) as boolean;
}

export async function claimPokerTimeout(
  id: string,
  identity?: Identity | null,
): Promise<boolean> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  return (await actor.claimPokerTimeout(id)) as boolean;
}

export async function checkInPokerTable(
  id: string,
  identity?: Identity | null,
): Promise<boolean> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  return (await actor.checkInPokerTable(id)) as boolean;
}

export async function loadPokerTableView(
  id: string,
  identity?: Identity | null,
): Promise<PokerTableView | null> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  const raw = unwrap(await actor.getPokerTableView(id));
  return raw ? mapView(raw) : null;
}

export async function loadPokerTableSummary(
  id: string,
  identity?: Identity | null,
): Promise<PokerTableSummary | null> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  const raw = unwrap(await actor.getPokerTableSummary(id));
  if (!raw) return null;
  return {
    id: raw.id,
    maxPlayers: num(raw.maxPlayers),
    players: raw.players.map((p) => p.toText()),
    stacks: raw.stacks.map(num),
    phase: raw.phase,
    status: num(raw.status),
    winner: raw.winner.length ? num(raw.winner[0]) : null,
    handNo: num(raw.handNo),
    entryFee: num(raw.entryFee),
    smallBlind: num(raw.smallBlind),
    bigBlind: num(raw.bigBlind),
    blindLevel: num(raw.blindLevel),
    nextBlindInMs: num(raw.nextBlindInMs),
  };
}

export async function claimPokerTablePrize(
  id: string,
  identity?: Identity | null,
): Promise<{ ok: boolean; err: string }> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  return (await actor.claimPokerTablePrize(id)) as { ok: boolean; err: string };
}

export async function cancelPokerTable(
  id: string,
  identity?: Identity | null,
): Promise<boolean> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  return (await actor.cancelPokerTable(id)) as boolean;
}

export async function reportPokerIssue(
  tableId: string,
  note: string,
  identity?: Identity | null,
): Promise<boolean> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  return (await actor.reportPokerIssue(tableId, note)) as boolean;
}

export async function loadPokerIssues(identity?: Identity | null): Promise<PokerIssue[]> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  const rows = (await actor.getPokerIssues()) as RawIssue[];
  return rows.map((r) => ({
    id: r.id,
    tableId: r.tableId,
    reporter: r.reporter.toText(),
    at: Number(r.at / BigInt(1_000_000)),
    note: r.note,
    resolved: r.resolved,
  }));
}

export async function resolvePokerIssue(
  issueId: string,
  identity?: Identity | null,
): Promise<boolean> {
  const actor = (await actorFor(identity)) as unknown as PokerActor;
  return (await actor.resolvePokerIssue(issueId)) as boolean;
}
