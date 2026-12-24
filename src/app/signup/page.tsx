import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { inspectStudioInviteAction } from "@/actions/auth";
import {
  StudioSignupForm,
  type InvitePreviewInfo,
} from "@/components/auth/studio-signup-form";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Attiva Invito Studio",
};

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const session = await getSession();
  if (session) {
    redirect(session.role === "SUPER_ADMIN" ? "/dashboard/centrale" : "/dashboard");
  }

  const params = await searchParams;
  const code = params.code?.trim().toUpperCase() ?? "";
  let initialPreview: InvitePreviewInfo = null;
  if (code) {
    initialPreview = await inspectStudioInviteAction(code);
  }

  return <StudioSignupForm initialCode={code} initialPreview={initialPreview} />;
}
