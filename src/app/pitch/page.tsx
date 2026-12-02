import type { Metadata } from "next";
import { PitchDeckClient } from "@/components/pitch/pitch-deck-client";

export const metadata: Metadata = {
  title: "ProntoPratica | Investor Pitch Deck",
  description:
    "Automatic Document Check & Deed Drafting for Notaries and Real Estate Brokers.",
};

export default function PitchPage() {
  return <PitchDeckClient />;
}
