/**
 * CBL cabinet configuration on gh_backend (admin-set).
 *
 * The player collection is a Dexsta Lead Label **name** (or its numeric id as
 * text). Its XFTs are the playable ballers. Empty means demo mode: CPU-only
 * play with demo players.
 */

import type { Identity } from "@dfinity/agent";
import { createBackendActor, isCanisterConfigured } from "./canisters";

function asActor(identity?: Identity | null) {
  return createBackendActor(identity) as Promise<any>;
}

/** Public query: configured collection label ("" = demo mode). */
export async function getCblPlayerLabel(
  identity?: Identity | null,
): Promise<string> {
  if (!isCanisterConfigured()) return "";
  try {
    const actor = await asActor(identity);
    if (!actor?.getCblPlayerLabel) return "";
    const raw = await actor.getCblPlayerLabel();
    return String(raw ?? "").trim().slice(0, 64);
  } catch {
    return "";
  }
}

/** Admin: set the collection label ("" = demo mode). */
export async function setCblPlayerLabel(
  caller: string,
  label: string,
  identity?: Identity | null,
): Promise<boolean> {
  const actor = await asActor(identity);
  if (!actor?.setCblPlayerLabel) return false;
  const text = String(label ?? "").trim().slice(0, 64);
  return Boolean(await actor.setCblPlayerLabel(caller, text));
}
