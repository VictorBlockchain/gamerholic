import type { Metadata } from "next";
import OnchainPokerTable from "@/components/arcade/onchain-poker-table";

export const metadata: Metadata = {
  title: "On-chain Puzzle Hold’em · Gamerholic Arcade",
  description:
    "Heads-up Puzzle Hold’em dealt and settled by the canister. Free beta on ICP.",
};

export default function OnchainPokerPage() {
  return <OnchainPokerTable />;
}
