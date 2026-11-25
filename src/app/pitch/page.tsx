import type { Metadata } from "next";
import { PitchDeckClient } from "@/components/pitch/pitch-deck-client";

export const metadata: Metadata = {
  title: "ProntoPratica — Investor Pitch Deck",
  description:
    "The AI Operating System for Mortgage & Credit Brokerage. Interactive investor presentation.",
};

export default function PitchPage() {
  return <PitchDeckClient />;
}
