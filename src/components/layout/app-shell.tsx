"use client";

import { Suspense, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  Building2,
  CalendarDays,
  CircleDollarSign,
  FilePenLine,
  FolderKanban,
  HardDrive,
  Landmark,
  LogOut,
  Phone,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  logoutAction,
  switchSuperAdminStudioAction,
} from "@/actions/auth";
import { NavLink } from "@/components/layout/nav-link";
import { AppTour } from "@/components/onboarding/app-tour";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  mobileLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  tourId?: string;
};

type StudioBadgeItem = {
  id: string;
  name: string;
  city: string;
};

export function AppShell({
  children,
  userName,
  isAdmin,
  isSuperAdmin = false,
  activeStudio = null,
  allStudios = [],
  tutorialDone = true,
}: {
  children: React.ReactNode;
  userName: string;
  isAdmin: boolean;
  isSuperAdmin?: boolean;
  activeStudio?: StudioBadgeItem | null;
  allStudios?: StudioBadgeItem[];
  tutorialDone?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [switchingStudio, startSwitchTransition] = useTransition();

  /** CRM operativo (leads / appuntamenti / sviluppo) solo broker. */
  const brokerCrm: NavItem[] = isAdmin
    ? []
    : [
        {
          href: "/dashboard/appointments",
          label: "Appuntamenti",
          mobileLabel: "Agenda",
          icon: CalendarDays,
        },
        {
          href: "/dashboard/leads",
          label: "Leads",
          icon: Phone,
        },
        {
          href: "/dashboard/sviluppo",
          label: "Sviluppo",
          icon: Building2,
        },
      ];

  const nav: NavItem[] = [
    ...(isSuperAdmin
      ? [
          {
            href: "/dashboard/centrale",
            label: "Centrale",
            icon: ShieldCheck,
          },
        ]
    : []),
    {
      href: "/dashboard",
      label: "Pratiche",
      icon: FolderKanban,
      tourId: "nav-pratiche",
    },
    {
      href: "/dashboard/rogitate",
      label: "Rogitate",
      icon: CircleDollarSign,
      tourId: "nav-rogitate",
    },
    ...brokerCrm,
    {
      href: "/dashboard/files",
      label: "File",
      icon: HardDrive,
      tourId: "nav-files",
    },
    {
      href: "/dashboard/pdf-compiler",
      label: "Compila documenti",
      mobileLabel: "Compila",
      icon: FilePenLine,
      tourId: "nav-pdf-compiler",
    },
    {
      href: "/dashboard/risorse",
      label: "Risorse",
      icon: BookOpen,
    },
    {
      href: "/dashboard/banche",
      label: "Banche",
      icon: Landmark,
    },
    ...(isAdmin
      ? [
          {
            href: "/dashboard/settings",
            label: "Impostazioni",
            mobileLabel: "Studio",
            icon: Settings,
            tourId: "nav-settings",
          },
          {
            href: "/dashboard/users",
            label: "Utenti",
            icon: Users,
            tourId: "nav-users",
          },
        ]
      : []),
  ];

  function isActive(href: string) {
    if (href === "/dashboard") {
      return (
        pathname === "/dashboard" ||
        pathname.startsWith("/dashboard/applications")
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  function handleStudioSwitch(nextId: string) {
    if (!nextId || nextId === activeStudio?.id) return;
    startSwitchTransition(async () => {
      const res = await switchSuperAdminStudioAction(nextId);
      if ("error" in res && res.error) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `Studio attivo: ${"studioName" in res ? res.studioName : "aggiornato"}`,
      );
      router.refresh();
    });
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-24 md:pb-0">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 md:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 py-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <NavLink
                href={isSuperAdmin ? "/dashboard/centrale" : "/dashboard"}
                aria-label={APP_NAME}
                className="flex shrink-0 items-center gap-2.5 font-bold text-slate-900 active:scale-95"
              >
                <Image
                  src="/icon-192.png"
                  alt=""
                  width={36}
                  height={36}
                  className="h-9 w-9 rounded-xl shadow-sm"
                  priority
                />
                <span className="hidden sm:inline">{APP_NAME}</span>
              </NavLink>

              {isSuperAdmin && allStudios.length > 0 ? (
                <div className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2 py-1">
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                  <select
                    aria-label="Cambia studio attivo"
                    disabled={switchingStudio}
                    value={activeStudio?.id ?? ""}
                    onChange={(e) => handleStudioSwitch(e.target.value)}
                    className="max-w-[190px] truncate bg-transparent text-xs font-bold text-indigo-950 focus:outline-none"
                  >
                    {allStudios.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.city})
                      </option>
                    ))}
                  </select>
                </div>
              ) : activeStudio ? (
                <span className="inline-flex max-w-[180px] items-center gap-1.5 truncate rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 sm:max-w-[220px]">
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-primary-600" />
                  <span className="truncate">{activeStudio.name}</span>
                </span>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <div className="flex flex-col items-end text-xs text-slate-500">
                <span className="font-medium text-slate-900">
                  {isSuperAdmin
                    ? "Super-Admin"
                    : isAdmin
                      ? "Admin Studio"
                      : userName || "Operatore"}
                </span>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <Link
                    className="font-medium text-primary-700 hover:text-primary-800 hover:underline"
                    href={`${pathname}?tour=1`}
                  >
                    Guida
                  </Link>
                  <span>·</span>
                  <Link className="hover:text-slate-800 hover:underline" href="/privacy">
                    Privacy
                  </Link>
                  <span>·</span>
                  <Link className="hover:text-slate-800 hover:underline" href="/terms">
                    Termini
                  </Link>
                </div>
              </div>
              <form action={logoutAction}>
                <button
                  type="submit"
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-slate-700 transition hover:bg-slate-100 active:scale-95"
                  aria-label="Esci"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">Esci</span>
                </button>
              </form>
            </div>
          </div>

          <nav className="hidden border-t border-slate-100 py-2 md:block">
            <ul className="flex flex-wrap items-center gap-x-1 gap-y-1.5">
              {nav.map((item) => {
                const active = isActive(item.href);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <NavLink
                      href={item.href}
                      data-tour={item.tourId}
                      className={cn(
                        "inline-flex min-h-9 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors active:scale-95",
                        active
                          ? "bg-primary-50 text-primary-700"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0 opacity-80" />
                      {item.label}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5 md:px-8 md:py-8">
        {children}
      </main>

      <nav
        aria-label="Navigazione mobile"
        className="fixed bottom-0 left-0 right-0 z-40 flex gap-0.5 overflow-x-auto border-t border-slate-200 bg-white/95 px-1.5 pb-[env(safe-area-inset-bottom)] pt-1 backdrop-blur md:hidden"
      >
        {nav.map((item) => {
          const active = isActive(item.href);
          const Icon = item.icon;
          return (
            <NavLink
              key={item.href}
              href={item.href}
              data-tour={item.tourId}
              className={cn(
                "flex min-h-14 min-w-[4.15rem] shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-1.5 text-[10px] font-semibold active:scale-95",
                active
                  ? "bg-primary-50 text-primary-700"
                  : "text-slate-500",
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="max-w-[4.5rem] truncate leading-none">
                {item.mobileLabel ?? item.label}
              </span>
            </NavLink>
          );
        })}
      </nav>

      {!isSuperAdmin ? (
        <Suspense fallback={null}>
          <AppTour isAdmin={isAdmin} tutorialDone={tutorialDone} />
        </Suspense>
      ) : null}
    </div>
  );
}
