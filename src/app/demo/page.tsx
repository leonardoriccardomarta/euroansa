import type { Metadata } from "next";
import { DemoSandboxClient } from "@/components/demo/demo-sandbox-client";

export const metadata: Metadata = {
  title: "ProntoPratica — Interactive Sandbox Demo",
  description:
    "Client-side sandbox demonstration of ProntoPratica underwriting automation using synthetic client data.",
};

export default function DemoPage() {
  return <DemoSandboxClient />;
}
