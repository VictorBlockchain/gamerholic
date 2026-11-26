"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Badge,
  Box,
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
  advancePokerTournament,
  cancelPokerTournament,
  claimPokerTournamentPrize,
  createPokerTournament,
  joinPokerTournament,
  loadPokerTournament,
  startPokerTournament,
  type PokerTournament,
} from "@/lib/ic/poker-tournament-service";
import { loadPokerTableSummary, type PokerTableSummary } from "@/lib/ic/poker-service";

function shortPrincipal(p: string): string {
  return p.length > 14 ? `${p.slice(0, 6)}…${p.slice(-4)}` : p;
}

function statusLabel(status: number): string {
  switch (status) {
    case 0:
      return "Open";
    case 1:
      return "Running";
    case 2:
      return "Complete";
    case 4:
      return "Cancelled";
    default:
      return "Unknown";
  }
}

export default function PokerTournamentPage() {
  const { identity, isLoggedIn, login, principal } = useSession();
  const [tournamentId, setTournamentId] = useState("");
  const [draftId, setDraftId] = useState("");
  const [tournament, setTournament] = useState<PokerTournament | null>(null);
  const [tables, setTables] = useState<Record<string, PokerTableSummary>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [maxPlayers, setMaxPlayers] = useState("4");
  const [buyIn, setBuyIn] = useState("3");

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("tournament");
    if (q) setTournamentId(q.trim());
  }, []);

  const refresh = useCallback(async () => {
    if (!tournamentId) return;
    try {
      const t = await loadPokerTournament(tournamentId, identity);
      setTournament(t);
      if (t) {
        const entries = await Promise.all(
          t.bracket
            .filter((m) => m.tableId)
            .map(async (m) => [m.tableId, await loadPokerTableSummary(m.tableId, identity)] as const),
        );
        const next: Record<string, PokerTableSummary> = {};
        for (const [id, summary] of entries) if (summary) next[id] = summary;
        setTables(next);
      }
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [identity, tournamentId]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 3000);
    return () => window.clearInterval(timer);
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
      const id = await createPokerTournament(Number(maxPlayers) || 4, Number(buyIn) || 0, identity);
      setTournamentId(id);
      window.history.replaceState(null, "", `?tournament=${encodeURIComponent(id)}`);
    }, "Could not create tournament.");

  const join = () => act(() => joinPokerTournament(tournamentId, identity), "Could not join.");
  const start = () => act(() => startPokerTournament(tournamentId, identity), "Could not start.");
  const advance = () => act(() => advancePokerTournament(tournamentId, identity), "No finished match to advance.");
  const claim = () =>
    act(async () => {
      const r = await claimPokerTournamentPrize(tournamentId, identity);
      if (!r.ok) throw new Error(r.err || "Claim failed");
      return true;
    }, "Could not claim the prize.");
  const cancel = () => act(() => cancelPokerTournament(tournamentId, identity), "Could not cancel.");

  const myPrincipal = principal ?? "";
  const seated = tournament?.players.includes(myPrincipal) ?? false;
  const canJoin =
    tournament?.status === 0 && !seated && (tournament?.players.length ?? 0) < (tournament?.maxPlayers ?? 0);
  const canStart =
    tournament?.status === 0 &&
    tournament?.players.length === tournament.maxPlayers &&
    (tournament.creator === myPrincipal || seated);
  const canAdvance =
    tournament?.status === 1 &&
    tournament.bracket.some((m) => {
      const s = tables[m.tableId];
      return m.winner == null && s?.status === 2;
    });
  const canClaim = tournament?.status === 2 && tournament.champion === myPrincipal;
  const canCancel = tournament?.status === 0 && tournament.creator === myPrincipal;

  const rounds = useMemo(() => {
    const byRound = new Map<number, PokerTournament["bracket"]>();
    for (const m of tournament?.bracket ?? []) {
      const list = byRound.get(m.round) ?? [];
      list.push(m);
      byRound.set(m.round, list);
    }
    return Array.from(byRound.entries()).sort((a, b) => a[0] - b[0]);
  }, [tournament]);

  return (
    <Box maxW="1100px" mx="auto" px={{ base: 3, md: 5 }} py={{ base: 4, md: 7 }}>
      <VStack align="stretch" gap="4">
        <HStack justify="space-between" wrap="wrap" gap="3">
          <Box>
            <Heading size="lg">Puzzle Hold’em · bracket</Heading>
            <Text fontSize="sm" color="fg.muted" maxW="72ch">
              Single-elimination heads-up brackets. Each match is its own on-chain
              table; winners advance automatically. Buy-in is per player; the
              champion takes the escrow once.
            </Text>
          </Box>
          <HStack gap="2">
            <Link href="/arcade/puzzle-poker/onchain">
              <GhButton variant="soft" size="sm">
                Single table
              </GhButton>
            </Link>
            <Link href="/arcade/puzzle-poker/">
              <GhButton variant="ghost" size="sm">
                ‹ Cabinet
              </GhButton>
            </Link>
          </HStack>
        </HStack>

        {!isLoggedIn ? (
          <GhSurface variant="glass" p="5">
            <VStack align="start" gap="2">
              <Text fontWeight="bold">Sign in with Internet Identity</Text>
              <GhButton variant="primary" onClick={() => void login()}>
                Sign in
              </GhButton>
            </VStack>
          </GhSurface>
        ) : null}

        {!tournamentId ? (
          <GhSurface variant="glass" p="5">
            <VStack align="stretch" gap="3">
              <Text fontWeight="bold">Create a bracket</Text>
              <HStack wrap="wrap" gap="2">
                <Input
                  maxW="90px"
                  value={maxPlayers}
                  onChange={(e) => setMaxPlayers(e.target.value)}
                  aria-label="Bracket size"
                />
                <Text fontSize="sm" color="fg.muted">
                  players (2, 4, 8, 16)
                </Text>
                <Input
                  maxW="110px"
                  value={buyIn}
                  onChange={(e) => setBuyIn(e.target.value)}
                  aria-label="Buy-in per player"
                />
                <Text fontSize="sm" color="fg.muted">
                  ICP each
                </Text>
                <GhButton variant="prize" onClick={() => void create()} disabled={!isLoggedIn || busy}>
                  Create
                </GhButton>
              </HStack>
              <HStack wrap="wrap" gap="2">
                <Input
                  maxW="340px"
                  placeholder="or paste a bracket id"
                  value={draftId}
                  onChange={(e) => setDraftId(e.target.value.trim())}
                />
                <GhButton
                  variant="soft"
                  disabled={!draftId}
                  onClick={() => {
                    setTournamentId(draftId);
                    window.history.replaceState(null, "", `?tournament=${encodeURIComponent(draftId)}`);
                  }}
                >
                  Open
                </GhButton>
              </HStack>
              <Text fontSize="xs" color="fg.muted">
                A 9-player group game is the single-table FFA, not this bracket.
              </Text>
            </VStack>
          </GhSurface>
        ) : null}

        {tournamentId ? (
          <GhSurface variant="glass" p={{ base: 3, md: 5 }}>
            <VStack align="stretch" gap="3">
              <HStack justify="space-between" wrap="wrap" gap="2">
                <HStack gap="2" wrap="wrap">
                  <Badge variant="outline" fontFamily="mono">
                    {tournamentId}
                  </Badge>
                  <Badge colorPalette="purple">{statusLabel(tournament?.status ?? 0)}</Badge>
                  {tournament ? (
                    <Badge variant="subtle">
                      {tournament.players.length}/{tournament.maxPlayers} players ·{" "}
                      {Number(tournament.entryFee) / 1e8} ICP each
                    </Badge>
                  ) : null}
                </HStack>
                <HStack gap="2">
                  {canJoin ? (
                    <GhButton variant="prize" size="sm" onClick={() => void join()} disabled={busy}>
                      Join · {Number(tournament?.entryFee ?? 0) / 1e8} ICP
                    </GhButton>
                  ) : null}
                  {canStart ? (
                    <GhButton variant="live" size="sm" onClick={() => void start()} disabled={busy}>
                      Start bracket
                    </GhButton>
                  ) : null}
                  {canAdvance ? (
                    <GhButton variant="soft" size="sm" onClick={() => void advance()} disabled={busy}>
                      Advance winners
                    </GhButton>
                  ) : null}
                  {canClaim ? (
                    <GhButton variant="prize" size="sm" onClick={() => void claim()} disabled={busy}>
                      Claim{" "}
                      {(
                        (Number(tournament?.entryFee ?? 0) * (tournament?.players.length ?? 0)) /
                        1e8
                      ).toFixed(2)}{" "}
                      ICP
                    </GhButton>
                  ) : null}
                  {canCancel ? (
                    <GhButton variant="ghost" size="sm" onClick={() => void cancel()} disabled={busy}>
                      Cancel & refund
                    </GhButton>
                  ) : null}
                </HStack>
              </HStack>

              {error ? (
                <Text fontSize="sm" color="red.300">
                  {error}
                </Text>
              ) : null}

              {!tournament ? (
                <HStack gap="2">
                  <Spinner size="sm" />
                  <Text fontSize="sm" color="fg.muted">
                    Loading bracket…
                  </Text>
                </HStack>
              ) : tournament.status === 2 && tournament.champion ? (
                <Text fontWeight="bold">
                  Champion: {tournament.champion === myPrincipal ? "You" : shortPrincipal(tournament.champion)}
                </Text>
              ) : null}

              {rounds.length ? (
                <SimpleGrid columns={{ base: 1, md: rounds.length > 2 ? 3 : rounds.length }} gap="3">
                  {rounds.map(([round, matches]) => (
                    <VStack key={round} align="stretch" gap="2">
                      <Text fontSize="xs" fontWeight="bold" color="fg.muted">
                        ROUND {round}
                      </Text>
                      {matches.map((m) => {
                        const summary = m.tableId ? tables[m.tableId] : null;
                        const done = summary?.status === 2 || !!m.winner;
                        return (
                          <Box
                            key={`${m.round}-${m.slot}`}
                            borderWidth="1px"
                            borderColor={done ? "green.700" : "whiteAlpha.200"}
                            borderRadius="lg"
                            p="2.5"
                            bg="blackAlpha.200"
                          >
                            <VStack align="stretch" gap="1">
                              <HStack justify="space-between" gap="2">
                                <Text fontSize="sm" fontWeight="bold">
                                  {m.a ? (m.a === myPrincipal ? "You" : shortPrincipal(m.a)) : "TBD"}
                                </Text>
                                {m.winner === m.a ? <Badge colorPalette="green">W</Badge> : null}
                              </HStack>
                              <HStack justify="space-between" gap="2">
                                <Text fontSize="sm" fontWeight="bold">
                                  {m.b ? (m.b === myPrincipal ? "You" : shortPrincipal(m.b)) : "TBD"}
                                </Text>
                                {m.winner === m.b ? <Badge colorPalette="green">W</Badge> : null}
                              </HStack>
                              <HStack justify="space-between" mt="1">
                                <Text fontSize="xs" color="fg.muted">
                                  {!m.tableId
                                    ? "Waiting for winners"
                                    : done
                                      ? "Complete"
                                      : summary?.phase === "ready"
                                        ? "Table ready"
                                        : "Live"}
                                </Text>
                                {m.tableId ? (
                                  <Link href={`/arcade/puzzle-poker/onchain?table=${encodeURIComponent(m.tableId)}`}>
                                    <GhButton size="xs" variant="soft">
                                      Open table
                                    </GhButton>
                                  </Link>
                                ) : null}
                              </HStack>
                            </VStack>
                          </Box>
                        );
                      })}
                    </VStack>
                  ))}
                </SimpleGrid>
              ) : (
                <Text fontSize="sm" color="fg.muted">
                  Bracket appears here after {tournament?.maxPlayers ?? 4} players join and the
                  host starts it.
                </Text>
              )}
            </VStack>
          </GhSurface>
        ) : null}
      </VStack>
    </Box>
  );
}
