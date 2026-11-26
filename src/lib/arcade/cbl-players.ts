/**
 * CBL player cards from an XFT collection.
 *
 * Admin sets a Dexsta Lead Label name (or numeric id) on `gh_backend`. Every
 * XFT in that collection is a baller: its metadata selects the animated court design and its
 * minted traits become the seven gameplay attributes.
 *
 * No label configured → demo mode: a random set of demo ballers, CPU-only.
 */

import type { Identity } from "@dfinity/agent";
import {
  getLabelNames,
  isDexstaXftConfigured,
  listOwnedMediaXfts,
  toDisplayImageUrl,
  type DexstaOwnedXft,
} from "@/lib/ic/dexsta-xft-service";
import { loadCblXftDetail } from "@/lib/ic/cbl-xft-detail";

export const CBL_ATTRIBUTE_KEYS = [
  "jump",
  "shoot",
  "dunk",
  "block",
  "speed",
  "attack",
  "defense",
] as const;

export type CblAttributeKey = (typeof CBL_ATTRIBUTE_KEYS)[number];
export type CblAttributes = Record<CblAttributeKey, number>;

/** Attribute names collections actually mint, mapped onto the seven keys. */
const ATTRIBUTE_ALIASES: Record<CblAttributeKey, RegExp> = {
  jump: /^(jump|jumping|vertical|leap|hops?)$/i,
  shoot: /^(shoot|shooting|shot|accuracy|3pt|three|outside)$/i,
  dunk: /^(dunk|dunking|finish|finishing|inside)$/i,
  block: /^(block|blocking|rim|rimprotect|protect)$/i,
  speed: /^(speed|velocity|pace|agility|quick|quickness)$/i,
  attack: /^(attack|offense|offence|handle|handles|dribble)$/i,
  defense: /^(defense|defence|steal|steals|perimeter)$/i,
};

export type CblPlayerCard = {
  /** Court id — the XFT token id (or a demo id). */
  id: number;
  tokenId: number;
  characterId?: number;
  contract: string;
  name: string;
  imageUrl: string | null;
  attributes: CblAttributes;
  /** How many traits the card actually carried (0 = generated fallback). */
  traitCount: number;
  source: "xft" | "demo";
};

export type CblCollection = {
  label: string;
  labelId: number | null;
  players: CblPlayerCard[];
  /** True when no collection is configured (or it cannot be read). */
  demo: boolean;
  /** Why the collection is empty / demo. */
  reason?: string;
};

/** Deterministic fallback that matches the court service's legacy formula. */
function fallbackAttribute(seed: number, index: number): number {
  return 1 + ((Math.imul(seed + index * 137, 0x45d9f3b) >>> 9) % 95);
}

function parseTraitNumber(value: string | null | undefined): number | null {
  if (value == null) return null;
  const match = String(value)
    .replace(/,/g, "")
    .match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  let n = Number(match[0]);
  if (!Number.isFinite(n)) return null;
  // Collections sometimes publish 0–1 floats instead of 0–100.
  if (n > 0 && n <= 1) n *= 100;
  return Math.max(1, Math.min(99, Math.round(n)));
}

/**
 * Map minted traits onto the seven gameplay attributes.
 * Unknown names are ignored; missing attributes fall back deterministically
 * from the token id so two different players never share one profile.
 */
export function attributesFromTraits(
  traits: Array<[string, string]>,
  seed = 1,
): { attributes: CblAttributes; traitCount: number } {
  const attributes = {} as CblAttributes;
  let traitCount = 0;
  CBL_ATTRIBUTE_KEYS.forEach((key, index) => {
    let found: number | null = null;
    for (const [name, value] of traits) {
      const normalized = String(name).toLowerCase().replace(/[^a-z0-9]/g, "");
      if (!ATTRIBUTE_ALIASES[key].test(normalized)) continue;
      found = parseTraitNumber(value);
      if (found != null) break;
    }
    if (found != null) {
      attributes[key] = found;
      traitCount += 1;
    } else {
      attributes[key] = fallbackAttribute(seed, index);
    }
  });
  return { attributes, traitCount };
}

function hostedImage(url: string | null | undefined): string | null {
  const display = toDisplayImageUrl(url);
  return display && /^https?:\/\//i.test(display) ? display : null;
}

/** Build a card from one owned XFT plus its resolved metadata. */
export function cardFromXft(
  xft: DexstaOwnedXft,
  detail: { traits: Array<[string, string]>; image?: string | null; name?: string; characterId?: number },
): CblPlayerCard | null {
  if (!Number.isFinite(xft.tokenId) || xft.tokenId <= 0) return null;
  const { attributes, traitCount } = attributesFromTraits(
    detail.traits ?? [],
    xft.tokenId,
  );
  return {
    id: xft.tokenId,
    tokenId: xft.tokenId,
    characterId: detail.characterId,
    contract: xft.contract,
    name: (detail.name || xft.name || `Baller #${xft.tokenId}`).slice(0, 24),
    imageUrl: hostedImage(detail.image) ?? hostedImage(xft.imageUrl),
    attributes,
    traitCount,
    source: "xft",
  };
}

const DEMO_NAMES = [
  "Volt",
  "Ember",
  "Frost",
  "Sable",
  "Nova",
  "Rook",
  "Jett",
  "Onyx",
  "Cinder",
  "Wren",
];

/** Random demo ballers for demo mode. */
export function demoPlayerCards(count = 6): CblPlayerCard[] {
  const out: CblPlayerCard[] = [];
  const used = new Set<number>();
  while (out.length < count) {
    const id = 1 + Math.floor(Math.random() * 10000);
    if (used.has(id)) continue;
    used.add(id);
    const { attributes } = attributesFromTraits([], id);
    out.push({
      id,
      tokenId: id,
      contract: "",
      name: DEMO_NAMES[out.length % DEMO_NAMES.length]!,
      imageUrl: null,
      attributes,
      traitCount: 0,
      source: "demo",
    });
  }
  return out;
}

function demoCollection(reason: string): CblCollection {
  return { label: "", labelId: null, players: demoPlayerCards(6), demo: true, reason };
}

async function mapPool<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: Array<R> = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      out[index] = await fn(items[index]!, index);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Load the playable collection for a wallet.
 *
 * `label` is what the admin stored: a Lead Label name, or its numeric id.
 * Returns demo cards (never throws) when no label is set or the collection
 * cannot be read, so the cabinet always has something to show.
 */
export async function loadCblCollection(opts: {
  owner: string;
  label: string;
  identity?: Identity | null;
}): Promise<CblCollection> {
  const label = (opts.label || "").trim();
  if (!label) return demoCollection("No collection configured — demo mode.");
  if (!opts.owner) {
    return { label, labelId: null, players: [], demo: false, reason: "Sign in to load your players." };
  }
  if (!isDexstaXftConfigured()) {
    return demoCollection("Afta/Dexsta is not configured on this deployment — demo mode.");
  }

  let owned: DexstaOwnedXft[] = [];
  try {
    owned = await listOwnedMediaXfts(opts.owner, opts.identity, 48, true);
  } catch {
    owned = [];
  }
  if (owned.length === 0) {
    return {
      label,
      labelId: null,
      players: [],
      demo: false,
      reason: "No XFTs in this wallet yet. Mint a player from the collection to play.",
    };
  }

  const numeric = /^\d+$/.test(label) ? Number(label) : null;
  let labelId: number | null = numeric;
  if (labelId == null) {
    const ids = [...new Set(owned.map((x) => x.linkedLabelId).filter((n) => n > 0))];
    const names = await getLabelNames(ids, opts.identity);
    const wanted = label.toLowerCase();
    labelId = ids.find((id) => (names[id] || "").trim().toLowerCase() === wanted) ?? null;
  }
  if (labelId == null) {
    return {
      label,
      labelId: null,
      players: [],
      demo: false,
      reason: `No XFTs from “${label}” are in this wallet.`,
    };
  }

  const inCollection = owned
    .filter((x) => x.linkedLabelId === labelId)
    .slice(0, 12);
  if (inCollection.length === 0) {
    return {
      label,
      labelId,
      players: [],
      demo: false,
      reason: `No XFTs from “${label}” are in this wallet.`,
    };
  }

  const cards = await mapPool(inCollection, 4, async (xft) => {
    let detail: { traits: Array<[string, string]>; image?: string | null; name?: string; characterId?: number } = {
      traits: [],
    };
    try {
      detail = await loadCblXftDetail(xft);
    } catch {
      /* fall back to generated attributes + the XFT image */
    }
    return cardFromXft(xft, detail);
  });

  const players = cards.filter((c): c is CblPlayerCard => c != null);
  return {
    label,
    labelId,
    players,
    demo: false,
    reason: players.length ? undefined : "No playable players in this collection.",
  };
}

/** Shape the court service accepts (two cards, no extra fields). */
export type CourtLineupCard = {
  id: number;
  name: string;
  characterId?: number;
  attrs: CblAttributes;
};

export function toCourtLineup(cards: CblPlayerCard[]): CourtLineupCard[] | null {
  if (cards.length !== 2) return null;
  if (cards[0]!.id === cards[1]!.id) return null;
  return cards.map((card) => ({
    id: card.id,
    name: card.name.slice(0, 24),
    characterId: card.characterId,
    attrs: { ...card.attributes },
  }));
}

/** Compact attribute summary for the lineup strip. */
export function lineupSummary(cards: CblPlayerCard[]): string {
  return cards
    .map((c) => `${c.name} · SHT ${c.attributes.shoot} · SPD ${c.attributes.speed}`)
    .join("  |  ");
}
