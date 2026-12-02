import type { Metadata } from "next";
import { DemoSandboxClient } from "@/components/demo/demo-sandbox-client";

export const metadata: Metadata = {
  title: "ProntoPratica | Interactive Product Demo",
  description:
    "Interactive simulation of a Notary & Real Estate Brokerage Closing Dossier check and deed draft on a sample Milan apartment sale.",
};

export default function DemoPage() {
  return <DemoSandboxClient />;
}
