import type { Metadata } from "next";
import DominosFivesCabinet from "@/components/arcade/dominos-fives-cabinet";

export const metadata: Metadata = {
  title: "Domino’s Fives · Gamerholic Arcade",
  description: "Play free All Fives dominoes against the CPU or invite up to three friends.",
};

export default function DominosFivesPage() {
  return <DominosFivesCabinet />;
}
