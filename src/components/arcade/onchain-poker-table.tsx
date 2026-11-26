"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Badge,
  Box,
  Flex,
  HStack,
  Heading,
  Input,
  SimpleGrid,
  Spinner,
  Text,
  VStack,
} from "@chakra-ui/react";
import { GhButton, GhSurface } from "@/components/ui";
import { useSession } from "@/components/providers/session-context";
import {
  cancelPokerTable,
  checkInPokerTable,
  claimPokerTablePrize,
  claimPokerTimeout,
  createPokerTable,
  joinPokerTable,
  loadPokerTableSummary,
  loadPokerTableView,
  reportPokerIssue,
  startPokerHand,
  submitPokerBet,
  submitPokerPick,
  type PokerTableView,
  type PokerTableSummary,
} from "@/lib/ic/poker-service";

const SUITS = ["♣", "♦", "♥", "♠"] as const;
const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"] as const;

function cardText(id: number): string {
  return `${RANKS[Math.floor(id / 4)] ?? "?"}${SUITS[id % 4] ?? "?"}`;
}

type Puzzle = { kind: string; suit: string; count: number };

function parsePuzzle(raw: string): Puzzle | null {
  try {
    const p = JSON.parse(raw) as Partial<Puzzle>;
    if (typeof p.count !== "number" || typeof p.suit !== "string") return null;
    return { kind: "tally", suit: p.suit, count: p.count };
  } catch {
    return null;
  }
}

function Pips({ puzzle }: { puzzle: Puzzle }) {
  const glyph = { c: "♣", d: "♦", h: "♥", s: "♠" }[puzzle.suit] ?? "?";
  const red = puzzle.suit === "h" || puzzle.suit === "d";
  return (
    <HStack gap="0.5" wrap="wrap" justify="center" color={red ? "red.300" : "whiteAlpha.900"}>
      {Array.from({ length: puzzle.count }, (_, i) => (
        <Text key={i} fontSize="lg" lineHeight="1">
          {glyph}
        </Text>
      ))}
    </HStack>
  );
}

function phaseLabel(phase: string): string {
  switch (phase) {
    case "pickingHole":
      return "Pick hole cards";
    case "preflop":
      return "Preflop betting";
    case "pickingFlop":
      return "Pick the flop";
    case "flop":
      return "Flop betting";
    case "pickingTurn":
      return "Pick the turn";
    case "turn":
      return "Turn betting";
    case "pickingRiver":
      return "Pick the river";
    case "river":
      return "River betting";
    case "gameOver":
      return "Hand over";
    case "ready":
      return "Ready to start";
    default:
      return phase || "Waiting";
  }
}

function shortPrincipal(p: string): string {
  return p.length > 12 ? `${p.slice(0, 5)}…${p.slice(-4)}` : p;
}

export default function OnchainPokerTable() {
  const { identity, isLoggedIn, login, principal, profile } = useSession();
  const [tableId, setTableId] = useState("");
  const [draftId, setDraftId] = useState("");
  const [view, setView] = useState<PokerTableView | null>(null);
  const [summary, setSummary] = useState<PokerTableSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState("100");
  const [buyIn, setBuyIn] = useState("3");
  const [maxSeats, setMaxSeats] = useState("2");
  const [issueNote, setIssueNote] = useState("");
  const [issueMsg, setIssueMsg] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("table");
    if (q) setTableId(q.trim());
  }, []);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const refresh = useCallback(async () => {
    if (!tableId) return;
    try {
      const table = await loadPokerTableView(tableId, identity);
      setView(table);
      if (!table) setSummary(await loadPokerTableSummary(tableId, identity));
      else setSummary(null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [identity, tableId]);

  useEffect(() => {
    void refresh();
    const t = window.setInterval(() => void refresh(), 1600);
    return () => window.clearInterval(t);
  }, [refresh]);

  const act = useCallback(
    async (fn: () => Promise<unknown>, message: string) => {
      setBusy(true);
      setError(null);
      try {
        const result = await fn();
        if (result === false) setError(message);
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  const create = () =>
    act(async () => {
      const id = await createPokerTable(Number(maxSeats) || 2, Number(buyIn) || 0, identity);
      setTableId(id);
      window.history.replaceState(null, "", `?table=${encodeURIComponent(id)}`);
    }, "Could not create a table.");

  const join = () =>
    act(() => joinPokerTable(tableId, identity), "Could not join — table full or already seated.");

  const start = () =>
    act(() => startPokerHand(tableId, identity), "Could not start a hand.");

  const pick = (offerId: number) =>
    act(() => submitPokerPick(tableId, offerId, identity), "Pick rejected (turn or clock).");

  const bet = (kind: "fold" | "check" | "call" | "bet" | "raise" | "allin") =>
    act(
      () => submitPokerBet(tableId, kind, Number(amount) || 0, identity),
      "Bet rejected (turn, amount or clock).",
    );

  const timeout = () =>
    act(() => claimPokerTimeout(tableId, identity), "No expired turn to claim.");

  const cancelTable = () =>
    act(async () => {
      const ok = await cancelPokerTable(tableId, identity);
      if (!ok) throw new Error("Could not cancel this table");
      return true;
    }, "Could not cancel this table.");

  const reportIssue = () =>
    act(async () => {
      const ok = await reportPokerIssue(tableId, issueNote.trim(), identity);
      setIssueMsg(ok ? "Issue reported — admins can see it in the console." : "Could not report the issue.");
      if (ok) setIssueNote("");
      return ok;
    }, "Could not report the issue.");

  const claimPrize = () =>
    act(async () => {
      const r = await claimPokerTablePrize(tableId, identity);
      if (!r.ok) throw new Error(r.err || "Prize claim failed");
      return true;
    }, "Prize claim failed.");

  const seat = view?.seat ?? null;
  const myTurn = seat != null && view?.actingSeat === seat;

  useEffect(() => {
    if (!tableId || !isLoggedIn || seat == null) return;
    const ping = () => {
      void checkInPokerTable(tableId, identity).catch(() => undefined);
    };
    ping();
    const timer = window.setInterval(ping, 20_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") ping();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [identity, isLoggedIn, seat, tableId]);
  const toCall =
    view && seat != null ? Math.max(0, view.currentBet - (view.committed[seat] ?? 0)) : 0;
  const secondsLeft =
    view && view.deadlineMs > 0 ? Math.max(0, Math.ceil((view.deadlineMs - now) / 1000)) : 0;
  const canStart = view
    ? view.status === 1 &&
      (view.phase === "ready" || view.phase === "gameOver") &&
      view.players.length === view.maxPlayers &&
      view.stacks.filter((s) => s > 0).length > 1
    : summary?.status === 1 &&
      (summary.phase === "ready" || summary.phase === "gameOver") &&
      summary.players.length === summary.maxPlayers &&
      summary.stacks.filter((s) => s > 0).length > 1;
  const canJoin = !view && summary?.status === 0 && summary.players.length < summary.maxPlayers;
  const actorSeat = view?.actingSeat ?? null;
  const actorOffline = view != null && actorSeat != null ? view.online[actorSeat] === false : false;
  const actorGraceUsed = view != null && actorSeat != null ? view.graceUsed[actorSeat] === true : false;

  const seats = useMemo(() => {
    if (view) {
      return view.players.map((p, i) => ({
        principal: p,
        stack: view.stacks[i] ?? 0,
        committed: view.committed[i] ?? 0,
        folded: view.folded[i] ?? false,
        holes: i === view.seat ? view.holes : view.reveal[i] ?? [],
        isYou: i === view.seat,
      }));
    }
    return (summary?.players ?? []).map((p, i) => ({
      principal: p,
      stack: summary?.stacks[i] ?? 0,
      committed: 0,
      folded: false,
      holes: [] as number[],
      isYou: principal === p,
    }));
  }, [principal, summary, view]);

  return (
    <Box maxW="1120px" mx="auto" px={{ base: 3, md: 5 }} py={{ base: 4, md: 7 }}>
      <VStack align="stretch" gap="4">
        <HStack justify="space-between" align="flex-start" wrap="wrap" gap="3">
          <Box>
            <HStack gap="2" mb="1">
              <Heading size="lg">Puzzle Hold’em · on-chain</Heading>
              <Badge colorPalette="green" variant="subtle">
                Free beta
              </Badge>
            </HStack>
            <Text fontSize="sm" color="fg.muted" maxW="70ch">
              2–9 seats, canister-dealt. The deck, offers, action order, side pots,
              turn clock, bet rules and showdown live in the canister. Your hole
              cards and every opponent’s are never both in the same view.
            </Text>
          </Box>
          <HStack gap="2">
            <Link href="/arcade/puzzle-poker/">
              <GhButton variant="soft" size="sm">‹ Cabinet</GhButton>
            </Link>
            <Link href="/arcade/puzzle-poker/tournament">
              <GhButton variant="soft" size="sm">Bracket</GhButton>
            </Link>
            <Link href="/arcade/">
              <GhButton variant="ghost" size="sm">Arcade</GhButton>
            </Link>
          </HStack>
        </HStack>

        {!isLoggedIn ? (
          <GhSurface variant="glass" p="5">
            <VStack align="start" gap="3">
              <Text fontWeight="bold">Sign in with Internet Identity</Text>
              <Text fontSize="sm" color="fg.muted">
                The canister identifies your seat by principal. No session, no seat.
              </Text>
              <GhButton variant="primary" onClick={() => void login()}>
                Sign in
              </GhButton>
            </VStack>
          </GhSurface>
        ) : null}

        {!tableId ? (
          <GhSurface variant="glass" p="5">
            <VStack align="stretch" gap="3">
              <Text fontWeight="bold">Open a table</Text>
              <Text fontSize="sm" color="fg.muted">
                Buy-in per player · 10,000 chips each · 2–9 seat sit-and-go.
                The match ends when one player owns all the chips; the winner
                claims the pot once.
              </Text>
              <HStack wrap="wrap" gap="2">
                <Input
                  maxW="90px"
                  value={maxSeats}
                  onChange={(e) => setMaxSeats(e.target.value)}
                  inputMode="numeric"
                  aria-label="Max players (2-9)"
                />
                <Text fontSize="sm" color="fg.muted" alignSelf="center">
                  seats
                </Text>
                <Input
                  maxW="110px"
                  value={buyIn}
                  onChange={(e) => setBuyIn(e.target.value)}
                  inputMode="decimal"
                  aria-label="Buy-in ICP per player"
                />
                <Text fontSize="sm" color="fg.muted" alignSelf="center">
                  ICP each · {((Number(buyIn) || 0) * (Number(maxSeats) || 2)).toFixed(2)} ICP pot
                </Text>
                <GhButton variant="prize" onClick={() => void create()} disabled={!isLoggedIn || busy}>
                  Create table
                </GhButton>
                <Input
                  maxW="320px"
                  placeholder="or paste a table id"
                  value={draftId}
                  onChange={(e) => setDraftId(e.target.value.trim())}
                />
                <GhButton
                  variant="soft"
                  disabled={!draftId || !isLoggedIn}
                  onClick={() => {
                    setTableId(draftId);
                    window.history.replaceState(null, "", `?table=${encodeURIComponent(draftId)}`);
                  }}
                >
                  Open
                </GhButton>
              </HStack>
            </VStack>
          </GhSurface>
        ) : null}

        {tableId ? (
          <GhSurface variant="glass" p={{ base: 3, md: 5 }}>
            <VStack align="stretch" gap="4">
              <Flex justify="space-between" align="center" wrap="wrap" gap="2">
                <HStack gap="2" wrap="wrap">
                  <Badge variant="outline" fontFamily="mono">
                    Game ID: {tableId}
                  </Badge>
                  <GhButton
                    variant="ghost"
                    size="xs"
                    onClick={() => void navigator.clipboard.writeText(tableId)}
                  >
                    Copy
                  </GhButton>
                  <Badge colorPalette="purple">{phaseLabel(view?.phase ?? summary?.phase ?? "")}</Badge>
                  {view ? (
                    <>
                      <Badge variant="subtle">
                        Hand {view.handNo} · pot {view.pot} chips
                      </Badge>
                      <Badge variant="subtle">
                        {Number(view.entryFee) / 1e8} ICP each · {view.players.length}/{view.maxPlayers} seats
                      </Badge>
                      <Badge variant="subtle">
                        Blinds {view.smallBlind}/{view.bigBlind} · L{view.blindLevel + 1}
                        {view.nextBlindInMs ? ` · next ${Math.max(1, Math.ceil(view.nextBlindInMs / 60000))}m` : ""}
                      </Badge>
                    </>
                  ) : null}
                  {view?.deadlineMs ? (
                    <Badge colorPalette={secondsLeft <= 8 ? "red" : "gray"} variant="subtle">
                      {secondsLeft}s
                    </Badge>
                  ) : null}
                </HStack>
                <HStack gap="2">
                  {canJoin ? (
                    <GhButton variant="prize" size="sm" onClick={() => void join()} disabled={busy || !isLoggedIn}>
                      Join table
                    </GhButton>
                  ) : null}
                  {view && canStart ? (
                    <GhButton variant="live" size="sm" onClick={() => void start()} disabled={busy}>
                      {view.handNo === 0 ? "Deal hand" : "Next hand"}
                    </GhButton>
                  ) : null}
                  {view && secondsLeft === 0 && view.deadlineMs > 0 && view.actingSeat != null ? (
                    <GhButton variant="soft" size="sm" onClick={() => void timeout()} disabled={busy}>
                      {actorOffline && !actorGraceUsed ? "Give reconnect time" : "Claim timeout"}
                    </GhButton>
                  ) : null}
                  {view && view.status === 0 && view.players.length === 1 && view.seat === 0 ? (
                    <GhButton variant="soft" size="sm" onClick={() => void cancelTable()} disabled={busy}>
                      Cancel & refund
                    </GhButton>
                  ) : null}
                  {view && view.status === 2 && view.entryFee > 0 && view.stacks[view.seat] > 0 ? (
                    <GhButton variant="prize" size="sm" onClick={() => void claimPrize()} disabled={busy}>
                      Claim {((view.entryFee * view.players.length) / 1e8).toFixed(2)} ICP pot
                    </GhButton>
                  ) : null}
                </HStack>
              </Flex>

              {error ? (
                <Text fontSize="sm" color="red.300">
                  {error}
                </Text>
              ) : null}

              {!view ? (
                <VStack align="start" gap="2">
                  <HStack gap="2">
                    <Spinner size="sm" />
                    <Text fontSize="sm" color="fg.muted">
                      {canJoin
                        ? "Table open — join to take the second seat."
                        : "You are not seated at this table."}
                    </Text>
                  </HStack>
                  {summary ? (
                    <Text fontSize="xs" fontFamily="mono" color="fg.muted">
                      {summary.players.map(shortPrincipal).join(" vs ")} ·{" "}
                      {summary.status === 2 ? "table over" : summary.phase}
                    </Text>
                  ) : null}
                </VStack>
              ) : (
                <>
                  <SimpleGrid columns={{ base: 1, md: 2 }} gap="3">
                    {seats.map((s, i) => {
                      const active = view.actingSeat === i;
                      return (
                        <Box
                          key={s.principal}
                          borderWidth="1px"
                          borderColor={active ? "brand.400" : "whiteAlpha.200"}
                          bg={active ? "whiteAlpha.100" : "blackAlpha.200"}
                          borderRadius="xl"
                          p="3"
                        >
                          <Flex justify="space-between" align="center" gap="2">
                            <HStack gap="2">
                              <Text fontWeight="bold" fontSize="sm">
                                {s.isYou ? "You" : shortPrincipal(s.principal)}
                              </Text>
                              {active ? <Badge colorPalette="green">to act</Badge> : null}
                              {s.folded ? <Badge variant="subtle">folded</Badge> : null}
                              {view.online[i] === false && !s.folded ? (
                                <Badge colorPalette="orange" variant="subtle">
                                  offline
                                </Badge>
                              ) : null}
                            </HStack>
                            <Text fontFamily="mono" fontSize="sm">
                              {s.stack}
                            </Text>
                          </Flex>
                          <HStack mt="2" gap="2" minH="34px">
                            {s.holes.length ? (
                              s.holes.map((c) => (
                                <Box
                                  key={c}
                                  borderWidth="1px"
                                  borderColor="whiteAlpha.300"
                                  borderRadius="md"
                                  px="2"
                                  py="1"
                                  fontFamily="mono"
                                  fontSize="sm"
                                >
                                  {cardText(c)}
                                </Box>
                              ))
                            ) : (
                              <Text fontSize="sm" color="fg.muted">
                                {s.folded ? "—" : "🂠 🂠"}
                              </Text>
                            )}
                            {s.committed > 0 ? (
                              <Badge variant="subtle">in {s.committed}</Badge>
                            ) : null}
                          </HStack>
                        </Box>
                      );
                    })}
                  </SimpleGrid>

                  <Box>
                    <Text fontSize="xs" fontWeight="bold" color="fg.muted" mb="1">
                      BOARD
                    </Text>
                    <HStack gap="2" minH="38px">
                      {Array.from({ length: 5 }, (_, i) => {
                        const c = view.board[i];
                        return (
                          <Box
                            key={i}
                            borderWidth="1px"
                            borderColor="whiteAlpha.300"
                            borderRadius="md"
                            px="2"
                            py="1"
                            minW="44px"
                            textAlign="center"
                            fontFamily="mono"
                            fontSize="sm"
                            color={c == null ? "whiteAlpha.400" : undefined}
                          >
                            {c == null ? "·" : cardText(c)}
                          </Box>
                        );
                      })}
                    </HStack>
                  </Box>

                  {myTurn && view.phase.startsWith("picking") ? (
                    <Box>
                      <Text fontSize="xs" fontWeight="bold" color="fg.muted" mb="2">
                        YOUR PICK · COUNT THE SUIT
                      </Text>
                      <Box maxH="360px" overflowY="auto" pr="1">
                      <SimpleGrid columns={{ base: 2, sm: 3, md: 4 }} gap="2">
                        {view.offer.map((o) => {
                          const p = parsePuzzle(o.puzzle);
                          return (
                            <GhButton
                              key={o.offerId}
                              variant="soft"
                              height="auto"
                              py="3"
                              onClick={() => void pick(o.offerId)}
                              disabled={busy}
                            >
                              {p ? <Pips puzzle={p} /> : <Text>Card {o.offerId + 1}</Text>}
                            </GhButton>
                          );
                        })}
                      </SimpleGrid>
                      </Box>
                    </Box>
                  ) : null}

                  {myTurn && ["preflop", "flop", "turn", "river"].includes(view.phase) ? (
                    <HStack gap="2" wrap="wrap">
                      <GhButton variant="soft" onClick={() => void bet("fold")} disabled={busy}>
                        Fold
                      </GhButton>
                      <GhButton variant="primary" onClick={() => void bet("call")} disabled={busy}>
                        {toCall > 0 ? `Call ${toCall}` : "Check"}
                      </GhButton>
                      <Input
                        maxW="100px"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        inputMode="numeric"
                      />
                      <GhButton variant="prize" onClick={() => void bet("raise")} disabled={busy}>
                        {view.currentBet > 0 ? "Raise to" : "Bet"}
                      </GhButton>
                      <GhButton variant="soft" onClick={() => void bet("allin")} disabled={busy}>
                        All-in
                      </GhButton>
                    </HStack>
                  ) : null}

                  {actorOffline && view.phase !== "gameOver" ? (
                    <Text fontSize="sm" color="orange.300">
                      {actorGraceUsed
                        ? "Seat is offline and the reconnect grace has been used."
                        : "Seat is offline — waiting for reconnect before the clock is forced."}
                    </Text>
                  ) : null}

                  {!myTurn && view.phase !== "gameOver" ? (
                    <Text fontSize="sm" color="fg.muted">
                      Waiting for{" "}
                      {view.actingSeat != null
                        ? seats[view.actingSeat]?.isYou
                          ? "you"
                          : shortPrincipal(seats[view.actingSeat]?.principal ?? "")
                        : "the table"}
                      …
                    </Text>
                  ) : null}

                  {view.phase === "gameOver" ? (
                    <Box borderTopWidth="1px" borderColor="whiteAlpha.200" pt="3">
                      <Text fontWeight="bold">
                        {view.winner == null
                          ? "Split pot"
                          : `${seats[view.winner]?.isYou ? "You win" : `${shortPrincipal(seats[view.winner]?.principal ?? "")} wins`}`}
                      </Text>
                      <Text fontSize="sm" color="fg.muted">
                        {seats[0]?.stack} / {seats[1]?.stack} chips ·{" "}
                        {view.status === 2 ? "match over — claim the pot once" : "next hand ready"}
                      </Text>
                    </Box>
                  ) : null}

                  {view.entryFee > 0 ? (
                    <Box borderTopWidth="1px" borderColor="whiteAlpha.200" pt="3">
                      <Text fontSize="xs" fontWeight="bold" color="fg.muted" mb="1">
                        REPORT A GAME ISSUE
                      </Text>
                      <HStack gap="2" wrap="wrap">
                        <Input
                          maxW="420px"
                          placeholder="What went wrong? (fees, cards, clock, payout…)"
                          value={issueNote}
                          onChange={(e) => setIssueNote(e.target.value)}
                          maxLength={500}
                        />
                        <GhButton
                          variant="soft"
                          size="sm"
                          disabled={busy || issueNote.trim().length === 0}
                          onClick={() => void reportIssue()}
                        >
                          Report issue
                        </GhButton>
                      </HStack>
                      {issueMsg ? (
                        <Text fontSize="xs" color="fg.muted" mt="1">
                          {issueMsg}
                        </Text>
                      ) : null}
                    </Box>
                  ) : null}
                </>
              )}
            </VStack>
          </GhSurface>
        ) : null}

        <Text fontSize="xs" color="fg.muted">
          The canister is the dealer, clock and winner. Buy-ins sit in a table
          escrow until one player owns all the chips; the winner pays out once,
          not per hand. Node providers can read live canister state, so this
          beta is not for high-stakes hands.
        </Text>
      </VStack>
    </Box>
  );
}
