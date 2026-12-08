"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  Archive,
  BookOpen,
  CalendarDays,
  Heart,
  Map as MapIcon,
  Mountain,
  Settings,
} from "lucide-react";

export type MemoryNavKey =
  | "map"
  | "hikes"
  | "memories"
  | "favorites"
  | "anniversaries"
  | "capsule"
  | "settings";

const navItems = [
  { key: "map", label: "地图", icon: MapIcon, href: "/map" },
  { key: "hikes", label: "爬山", icon: Mountain, href: "/hikes" },
  { key: "memories", label: "回忆记录", icon: BookOpen, href: "/memories" },
  { key: "favorites", label: "地点收藏", icon: Heart, href: "/favorites" },
  { key: "anniversaries", label: "纪念日", icon: CalendarDays, href: "/anniversaries" },
  { key: "capsule", label: "时光宝盒", icon: Archive, href: "/time-capsule" },
  { key: "settings", label: "设置", icon: Settings, href: "/settings" },
] satisfies Array<{
  key: MemoryNavKey;
  label: string;
  icon: typeof MapIcon;
  href: string;
}>;

const headerTones = {
  rose: "border-[#F5D5DC] bg-[#F5D5DC]/62 text-[#D9788F]",
  sage: "border-[#D9EAD3] bg-[#EAF3E7] text-[#4F7A57]",
  sky: "border-[#D8E8F1] bg-[#EBF3F8] text-[#4E7B96]",
} as const;

export type MemoryHeaderTone = keyof typeof headerTones;

export function SubpageHeader({
  icon: Icon,
  title,
  subtitle,
  tone = "rose",
  right,
}: Readonly<{
  icon: typeof MapIcon;
  title: string;
  subtitle: string;
  tone?: MemoryHeaderTone;
  right?: ReactNode;
}>) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${headerTones[tone]}`}
        >
          <Icon className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-[1.25] text-[#3F4B54] sm:text-[28px]">
            {title}
          </h1>
          <p className="mt-1 truncate text-sm font-medium leading-5 text-[#74808A]">{subtitle}</p>
        </div>
      </div>
      {right ? <div className="flex shrink-0 flex-wrap items-center gap-2">{right}</div> : null}
    </header>
  );
}

export function MemorySidebar({ active }: Readonly<{ active: MemoryNavKey }>) {
  return (
    <aside className="hidden min-h-screen w-[260px] shrink-0 border-r border-[#E1E5DF]/82 bg-[#FAFBF7]/82 px-5 py-8 shadow-[12px_0_34px_rgba(90,102,112,0.04)] backdrop-blur lg:block">
      <div className="text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center">
          <Heart className="h-10 w-10 fill-[#F5D5DC] text-[#DE8FA2]" />
        </div>
        <p className="mt-2 text-lg font-semibold text-[#3F4B54]">我们的地图</p>
        <p className="mt-1 text-xs font-medium text-[#74808A]">只属于两个人的回忆</p>
      </div>

      <nav className="mt-10 space-y-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          const selected = item.key === active;

          return (
            <Link
              key={item.key}
              className={`flex min-h-11 w-full items-center gap-3 rounded-xl border px-4 py-3 text-sm font-semibold transition ${
                selected
                  ? "border-[#F5D5DC] bg-[#F5D5DC]/52 text-[#BA566F]"
                  : "border-transparent text-[#5A6670] hover:border-[#E1E5DF] hover:bg-white/70"
              }`}
              href={item.href}
            >
              <Icon className="h-4 w-4" strokeWidth={1.75} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-10 rounded-2xl border border-[#E1E5DF]/82 bg-white/55 p-4 text-sm leading-relaxed text-[#5A6670] shadow-[0_12px_26px_rgba(90,102,112,0.05)]">
        在地图的每个角落，都有我们一起走过的故事
        <Heart className="ml-1 inline h-3.5 w-3.5 fill-[#F5D5DC] text-[#DE8FA2]" />
      </div>
    </aside>
  );
}

export function MemoryPageShell({
  active,
  children,
}: Readonly<{
  active: MemoryNavKey;
  children: ReactNode;
}>) {
  return (
    <main className="relative min-h-screen overflow-x-clip bg-[#FAFBF7] text-[#3F4B54]">
      <div className="map-mist-band" aria-hidden="true" />
      <div className="relative z-10 flex min-h-screen">
        <MemorySidebar active={active} />
        <section className="min-w-0 flex-1 px-6 py-8 pb-[calc(var(--mobile-tab-height)_+_var(--safe-bottom)_+_2rem)] sm:px-10 lg:pb-8">
          {children}
        </section>
      </div>
    </main>
  );
}
