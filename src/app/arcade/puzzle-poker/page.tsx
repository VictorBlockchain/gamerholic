import type { Metadata } from "next";
import PuzzlePokerCabinet from "@/components/arcade/puzzle-poker-cabinet";

export const metadata: Metadata = {
  title: "Puzzle Hold’em · Gamerholic Arcade",
  description:
    "Skill-based Texas Hold’em: grab cards off the puzzle rail, read the board, and outplay the table. Play full screen on mobile.",
};

export default function PuzzlePokerPage() {
  return <PuzzlePokerCabinet />;
}
