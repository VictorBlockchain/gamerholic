import { Actor } from "@dfinity/agent";
import { IDL } from "@dfinity/candid";
import { Principal } from "@dfinity/principal";
import { createAgent } from "./canisters";
import { DEXSTA_XFT_ID, toDisplayImageUrl, type DexstaOwnedXft } from "./dexsta-xft-service";
import { dexstaXftIdl } from "./dexsta-xft-idl";

type Trait = [string, string];
const skills = ["Jump", "Shoot", "Dunk", "Block", "Speed", "Attack", "Defense"];
const ledgerIdl = () => IDL.Service({
  icrc1_decimals: IDL.Func([], [IDL.Nat8], ["query"]),
  icrc1_balance_of: IDL.Func([IDL.Record({owner: IDL.Principal, subaccount: IDL.Opt(IDL.Vec(IDL.Nat8))})], [IDL.Nat], ["query"]),
});

async function walletSkills(x: DexstaOwnedXft): Promise<Trait[]> {
  const config = JSON.parse(process.env.NEXT_PUBLIC_CBL_ATTRIBUTE_LEDGERS || "{}");
  const enabled = skills.filter(name => typeof config[name.toLowerCase()] === "string");
  if (!enabled.length) return [];
  const agent = await createAgent(null);
  const actor = Actor.createActor(() => dexstaXftIdl, {agent, canisterId: DEXSTA_XFT_ID});
  const card = await actor.getCardLight(Principal.fromText(x.contract), BigInt(x.tokenId)) as {bag: Principal[]};
  if (!card.bag[0]) return [];
  return Promise.all(enabled.map(async (name): Promise<Trait> => {
    try {
      const ledger = Actor.createActor(ledgerIdl, {agent, canisterId: config[name.toLowerCase()]});
      const [raw, decimals] = await Promise.all([ledger.icrc1_balance_of({owner: card.bag[0], subaccount: []}), ledger.icrc1_decimals()]);
      const digits = Number(decimals), balance = String(raw).padStart(digits + 1, "0");
      const fractional = digits ? balance.slice(-digits).replace(/0+$/, "") : "";
      return [name, (digits ? balance.slice(0,-digits) : balance) + (fractional ? "." + fractional : "")];
    } catch { return [name, "Unavailable"]; }
  }));
}

async function readTraits(x: DexstaOwnedXft) {
  const uri = x.uri?.trim();
  if (!uri) return { traits: [], status: "No metadata URI on this XFT." };
  const url = toDisplayImageUrl(uri);
  let meta;
  if (uri.startsWith("{")) meta = JSON.parse(uri);
  else {
    if (!url || !/^(https?:\/\/|data:application\/json[,;])/i.test(url)) throw Error();
    const res = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw Error();
    meta = await res.json();
  }
  const attrs = meta.attributes || {};
  const traits: Trait[] = (Array.isArray(attrs) ? attrs.map(a => [a?.trait_type ?? a?.traitType ?? a?.type, a?.value]) : Object.entries(attrs))
    .filter(([k,v]) => typeof k === "string" && ["number","string","boolean"].includes(typeof v))
    .map(([k,v]) => [k,String(v)]);
  let image = typeof meta.image === "string" ? toDisplayImageUrl(meta.image) : null;
  if (image && url && /^https?:/.test(url)) image = new URL(image,url).href;
  const characterId = Number(meta.game_character_id ?? traits.find(([key]) => /^game[ _-]character[ _-]id$/i.test(key))?.[1]);
  return {traits, image, characterId: Number.isInteger(characterId) && characterId >= 1 && characterId <= 10000 ? characterId : undefined, name: typeof meta.name === "string" ? meta.name : x.name, status: traits.length ? "" : "No traits published for this XFT."};
}
export async function loadCblXftDetail(x: DexstaOwnedXft) {
  const [metadata, balances] = await Promise.all([
    readTraits(x).catch(() => ({traits: [],status: "XFT metadata unavailable. Reopen to retry."})),
    walletSkills(x).catch((): Trait[] => []),
  ]);
  return {...metadata, balances};
}
