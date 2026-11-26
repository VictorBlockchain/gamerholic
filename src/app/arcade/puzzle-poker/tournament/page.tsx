import type { Metadata } from "next";
import PokerTournamentPage from "@/components/arcade/poker-tournament-page";

export const metadata: Metadata = {
  title: "Puzzle Hold’em bracket · Gamerholic Arcade",
  description:
    "Single-elimination heads-up bracket on ICP. Buy-in per player; champion takes the escrow.",
};

export default function Page() {
  return <PokerTournamentPage />;
}
