'use strict';
/**
 * CBL player cards.
 *
 * A card is one baller in a lineup: a stable numeric id, display name, an
 * optional image URL (the XFT's art) and the seven collection attributes.
 *
 * Attributes arrive from the platform (XFT metadata) but are re-clamped and
 * re-shaped here so the simulation never trusts a client-supplied value:
 *   jump, shoot, dunk, block, speed, attack, defense — integers 1..99.
 *
 * Cards may also be legacy roster ids (numbers). Those get the deterministic
 * demo attributes the cabinet has always used, so old rooms keep replaying
 * identically.
 */

const ATTRS = ['jump', 'shoot', 'dunk', 'block', 'speed', 'attack', 'defense'];
const MAX_NAME = 24;
const MAX_IMAGE = 400;
const IMAGE_PATTERN = /^https?:\/\//i;

/** 1..99 integer; non-numeric or missing → fallback. */
function clampAttr(value, fallback = 50) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(99, Math.round(n)));
}

/** Legacy roster-id attributes (same formula the cabinet's bot() draws). */
function demoAttrs(id) {
  const base = Number(id) || 1;
  const out = {};
  ATTRS.forEach((key, i) => {
    out[key] = 1 + ((Math.imul(base + i * 137, 0x45d9f3b) >>> 9) % 95);
  });
  return out;
}

function demoCard(id, index = 0) {
  const numeric = Number(id);
  const safe = Number.isSafeInteger(numeric) && numeric > 0 ? numeric : index + 1;
  return {
    id: safe,
    name: `Baller ${safe}`,
    image: null,
    attrs: demoAttrs(safe),
  };
}

/** Random demo lineup (demo mode when no collection is configured). */
function randomDemoLineup(size = 2) {
  const out = [];
  for (let i = 0; i < size; i++) {
    const id = 1 + Math.floor(Math.random() * 10000);
    out.push({ ...demoCard(id, i), name: `Demo ${String.fromCharCode(65 + i)}` });
  }
  return out;
}

/** Sanitize one client-supplied card. Returns null when unusable. */
function normalizeCard(raw, index = 0) {
  if (raw == null) return null;
  if (typeof raw === 'number' || typeof raw === 'string') {
    return demoCard(raw, index);
  }
  if (typeof raw !== 'object') return null;
  const numeric = Number(raw.id);
  const base = Number.isSafeInteger(numeric) && numeric > 0 ? numeric : index + 1;
  const fallback = demoAttrs(base);
  const attrs = {};
  for (const key of ATTRS) {
    const source = raw.attrs && typeof raw.attrs === 'object' ? raw.attrs[key] : raw[key];
    attrs[key] = clampAttr(source, fallback[key]);
  }
  const name = String(raw.name || '').trim().slice(0, MAX_NAME);
  const imageRaw = typeof raw.image === 'string' ? raw.image.trim() : '';
  const image = imageRaw && imageRaw.length <= MAX_IMAGE && IMAGE_PATTERN.test(imageRaw) ? imageRaw : null;
  const characterId = Number(raw.characterId);
  return { id: base, ...(Number.isInteger(characterId) && characterId >= 1 && characterId <= 10000 ? { characterId } : {}), name: name || `Player ${index + 1}`, image, attrs };
}

/**
 * Validate a two-player lineup. Returns null unless exactly two cards are
 * supplied and both normalize, so a bad payload can never alter a match.
 */
function normalizeLineup(raw, fallbackId) {
  if (!Array.isArray(raw) || raw.length !== 2) {
    return fallbackId == null ? null : [demoCard(fallbackId, 0), demoCard(Number(fallbackId) + 1, 1)];
  }
  const cards = raw.map((card, i) => normalizeCard(card, i));
  if (cards.some((c) => c == null)) return null;
  // Two identical players in one lineup would be two copies of the same card.
  if (cards[0].id === cards[1].id) return null;
  return cards;
}

/** Card view sent to the cabinet (no client-supplied extras). */
function publicCard(card) {
  if (!card) return null;
  return {
    id: card.id,
    ...(card.characterId != null ? { characterId: card.characterId } : {}),
    name: card.name || '',
    image: card.image || null,
    attrs: { ...card.attrs },
  };
}

module.exports = {
  ATTRS,
  MAX_NAME,
  MAX_IMAGE,
  clampAttr,
  demoAttrs,
  demoCard,
  randomDemoLineup,
  normalizeCard,
  normalizeLineup,
  publicCard,
};
