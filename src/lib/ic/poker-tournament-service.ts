import type { Identity } from "@dfinity/agent";
import { createBackendActor, icpToE8s, isCanisterConfigured } from "./canisters";

export type PokerBracketMatch = {
  round: number;
  slot: number;
  tableId: string;
  a: string | null;
  b: string | null;
  winner: string | null;
};

export type PokerTournament = {
  id: string;
  creator: string;
  maxPlayers: number;
  rounds: number;
  entryFee: number;
  players: string[];
  status: number;
  champion: string | null;
  bracket: PokerBracketMatch[];
};

type RawMatch = {
  round: bigint;
  slot: bigint;
  tableId: string;
  a: [] | [{ toText(): string }];
  b: [] | [{ toText(): string }];
  winner: [] | [{ toText(): string }];
};

type RawTournament = {
  id: string;
  creator: { toText(): string };
  maxPlayers: bigint;
  rounds: bigint;
  entryFee: bigint;
  players: { toText(): string }[];
  status: bigint;
  champion: [] | [{ toText(): string }];
  bracket: RawMatch[];
};

type PokerTournamentActor = {
  createPokerTournament: (maxPlayers: bigint, entryFee: bigint) => Promise<string>;
  joinPokerTournament: (id: string) => Promise<boolean>;
  startPokerTournament: (id: string) => Promise<boolean>;
  advancePokerTournament: (id: string) => Promise<boolean>;
  getPokerTournament: (id: string) => Promise<[] | [RawTournament]>;
  claimPokerTournamentPrize: (id: string) => Promise<{ ok: boolean; err: string }>;
  cancelPokerTournament: (id: string) => Promise<boolean>;
};

function unwrap<T>(opt: [] | [T]): T | null {
  return Array.isArray(opt) && opt.length ? opt[0] : null;
}

async function actorFor(identity?: Identity | null) {
  if (!isCanisterConfigured()) throw new Error("Canister not configured");
  const actor = await createBackendActor(identity);
  if (!actor) throw new Error("Backend actor unavailable");
  return actor as unknown as PokerTournamentActor;
}

function mapMatch(m: RawMatch): PokerBracketMatch {
  return {
    round: Number(m.round),
    slot: Number(m.slot),
    tableId: m.tableId,
    a: m.a.length ? m.a[0].toText() : null,
    b: m.b.length ? m.b[0].toText() : null,
    winner: m.winner.length ? m.winner[0].toText() : null,
  };
}

function mapTournament(t: RawTournament): PokerTournament {
  return {
    id: t.id,
    creator: t.creator.toText(),
    maxPlayers: Number(t.maxPlayers),
    rounds: Number(t.rounds),
    entryFee: Number(t.entryFee),
    players: t.players.map((p) => p.toText()),
    status: Number(t.status),
    champion: t.champion.length ? t.champion[0].toText() : null,
    bracket: t.bracket.map(mapMatch),
  };
}

export async function createPokerTournament(
  maxPlayers: number,
  entryFeeIcp: number,
  identity?: Identity | null,
): Promise<string> {
  const actor = await actorFor(identity);
  const id = await actor.createPokerTournament(BigInt(maxPlayers), icpToE8s(entryFeeIcp));
  if (String(id).startsWith("Error:")) throw new Error(String(id));
  return id;
}

export async function joinPokerTournament(id: string, identity?: Identity | null): Promise<boolean> {
  const actor = await actorFor(identity);
  return actor.joinPokerTournament(id);
}

export async function startPokerTournament(id: string, identity?: Identity | null): Promise<boolean> {
  const actor = await actorFor(identity);
  return actor.startPokerTournament(id);
}

export async function advancePokerTournament(id: string, identity?: Identity | null): Promise<boolean> {
  const actor = await actorFor(identity);
  return actor.advancePokerTournament(id);
}

export async function loadPokerTournament(
  id: string,
  identity?: Identity | null,
): Promise<PokerTournament | null> {
  const actor = await actorFor(identity);
  const raw = unwrap(await actor.getPokerTournament(id));
  return raw ? mapTournament(raw) : null;
}

export async function claimPokerTournamentPrize(
  id: string,
  identity?: Identity | null,
): Promise<{ ok: boolean; err: string }> {
  const actor = await actorFor(identity);
  return actor.claimPokerTournamentPrize(id);
}

export async function cancelPokerTournament(
  id: string,
  identity?: Identity | null,
): Promise<boolean> {
  const actor = await actorFor(identity);
  return actor.cancelPokerTournament(id);
}
