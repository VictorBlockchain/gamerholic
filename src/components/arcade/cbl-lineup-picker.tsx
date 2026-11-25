"use client";

/**
 * Pre-match lineup picker: choose two ballers from the configured XFT
 * collection. Their attributes are what the court simulates, and their XFT art
 * is what appears on court.
 */

import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import {
  CBL_ATTRIBUTE_KEYS,
  type CblAttributeKey,
  type CblCollection,
  type CblPlayerCard,
} from "@/lib/arcade/cbl-players";

const ATTR_LABEL: Record<CblAttributeKey, string> = {
  jump: "JMP",
  shoot: "SHT",
  dunk: "DNK",
  block: "BLK",
  speed: "SPD",
  attack: "ATK",
  defense: "DEF",
};

const INK = "#f4f2ff";
const DIM = "#9b96b8";
const PANEL = "#1b1a2e";
const VOLT = "#d9ff68";

export default function CblLineupPicker({
  open,
  loading,
  collection,
  selected,
  title = "Choose your two players",
  onConfirm,
  onClose,
}: {
  open: boolean;
  loading: boolean;
  collection: CblCollection | null;
  selected: CblPlayerCard[];
  title?: string;
  onConfirm: (cards: CblPlayerCard[]) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<CblPlayerCard[]>(selected);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPicked(selected);
    setHint(null);
  }, [open, selected]);

  if (!open) return null;

  const players = collection?.players ?? [];
  const pickedIds = new Set(picked.map((p) => p.id));

  const toggle = (card: CblPlayerCard) => {
    setHint(null);
    if (pickedIds.has(card.id)) {
      setPicked(picked.filter((p) => p.id !== card.id));
      return;
    }
    if (picked.length >= 2) {
      setPicked([picked[1]!, card]);
      setHint("Two players only — swapped the older pick.");
      return;
    }
    setPicked([...picked, card]);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1002,
        background: "rgba(7,6,18,0.94)",
        backdropFilter: "blur(8px)",
        overflowY: "auto",
        padding: 16,
        color: INK,
      }}
    >
      <div style={{ maxWidth: 860, margin: "0 auto" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>{title}</h2>
            <p style={{ margin: "4px 0 0", fontSize: 12, color: DIM }}>
              {collection?.label
                ? `Collection · ${collection.label}`
                : "Demo players"}
              {" · "}
              {picked.length}/2 selected
            </p>
          </div>
          <button type="button" onClick={onClose} style={ghostBtn}>
            Cancel
          </button>
        </div>

        {loading ? (
          <p style={{ color: DIM, marginTop: 20 }}>Loading your collection…</p>
        ) : players.length === 0 ? (
          <p style={{ color: "#ffb3b3", marginTop: 20 }}>
            {collection?.reason ||
              "No playable players in this collection yet. Mint a player from the collection to play."}
          </p>
        ) : (
          <>
            {collection?.reason ? (
              <p style={{ color: DIM, fontSize: 12, marginTop: 8 }}>{collection.reason}</p>
            ) : null}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(190px, 1fr))",
                gap: 12,
                marginTop: 14,
              }}
            >
              {players.map((card) => {
                const isPicked = pickedIds.has(card.id);
                const order = picked.findIndex((p) => p.id === card.id);
                return (
                  <button
                    key={`${card.contract}:${card.id}`}
                    type="button"
                    onClick={() => toggle(card)}
                    aria-pressed={isPicked}
                    style={{
                      textAlign: "left",
                      background: PANEL,
                      border: `1px solid ${isPicked ? VOLT : "rgba(255,255,255,0.12)"}`,
                      borderRadius: 16,
                      padding: 10,
                      color: INK,
                      cursor: "pointer",
                      position: "relative",
                    }}
                  >
                    {isPicked ? (
                      <span
                        style={{
                          position: "absolute",
                          top: 8,
                          right: 8,
                          background: VOLT,
                          color: "#101223",
                          borderRadius: 999,
                          width: 22,
                          height: 22,
                          display: "grid",
                          placeItems: "center",
                          fontSize: 12,
                          fontWeight: 800,
                        }}
                      >
                        {order + 1}
                      </span>
                    ) : null}
                    <div
                      style={{
                        aspectRatio: "1 / 1",
                        borderRadius: 12,
                        overflow: "hidden",
                        background: "#0e0d1c",
                        display: "grid",
                        placeItems: "center",
                      }}
                    >
                      {card.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={card.imageUrl}
                          alt={card.name}
                          referrerPolicy="no-referrer"
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        <span style={{ color: DIM, fontSize: 12 }}>
                          {card.source === "demo" ? "Demo art" : "No art"}
                        </span>
                      )}
                    </div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 6,
                        marginTop: 8,
                        alignItems: "baseline",
                      }}
                    >
                      <strong style={{ fontSize: 14 }}>{card.name}</strong>
                      <span style={{ fontSize: 10, color: DIM }}>
                        #{card.id}
                      </span>
                    </div>
                    <div style={{ marginTop: 6, display: "grid", gap: 3 }}>
                      {CBL_ATTRIBUTE_KEYS.map((key) => (
                        <div key={key} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ width: 26, fontSize: 9, color: DIM }}>{ATTR_LABEL[key]}</span>
                          <span
                            style={{
                              flex: 1,
                              height: 4,
                              borderRadius: 2,
                              background: "rgba(255,255,255,0.1)",
                              overflow: "hidden",
                            }}
                          >
                            <span
                              style={{
                                display: "block",
                                width: `${card.attributes[key]}%`,
                                height: "100%",
                                background: key === "shoot" || key === "speed" ? VOLT : "#8f7bff",
                              }}
                            />
                          </span>
                          <span style={{ width: 18, fontSize: 9, color: DIM, textAlign: "right" }}>
                            {card.attributes[key]}
                          </span>
                        </div>
                      ))}
                    </div>
                    {card.traitCount === 0 && card.source === "xft" ? (
                      <p style={{ margin: "6px 0 0", fontSize: 9, color: DIM }}>
                        no published traits — attributes generated
                      </p>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </>
        )}

        <div
          style={{
            position: "sticky",
            bottom: 0,
            marginTop: 16,
            padding: "10px 0 max(10px, env(safe-area-inset-bottom))",
            background: "linear-gradient(180deg, rgba(7,6,18,0) 0%, rgba(7,6,18,0.95) 40%)",
            display: "flex",
            gap: 10,
            alignItems: "center",
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            disabled={picked.length !== 2}
            onClick={() => onConfirm(picked)}
            style={{
              ...primaryBtn,
              opacity: picked.length === 2 ? 1 : 0.5,
            }}
          >
            Confirm lineup
          </button>
          <span style={{ color: hint ? VOLT : DIM, fontSize: 12 }}>
            {hint ||
              (picked.length === 2
                ? `${picked[0]!.name} + ${picked[1]!.name}`
                : "Pick exactly two players.")}
          </span>
        </div>
      </div>
    </div>
  );
}

const ghostBtn: CSSProperties = {
  background: "transparent",
  color: INK,
  border: "1px solid rgba(255,255,255,0.18)",
  borderRadius: 10,
  padding: "6px 12px",
  fontSize: 13,
  cursor: "pointer",
};

const primaryBtn: CSSProperties = {
  background: VOLT,
  color: "#101223",
  border: "none",
  borderRadius: 10,
  padding: "9px 16px",
  fontSize: 13,
  fontWeight: 800,
  cursor: "pointer",
};
