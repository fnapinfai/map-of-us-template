"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ChevronRight,
  Heart,
  Lock,
  MapPin,
  RotateCcw,
  Star,
} from "lucide-react";
import { cities } from "@/data/cities";
import { MemoryPageShell, SubpageHeader } from "@/components/MemoryNav";
import {
  recentTimelineMemories,
  sortMemoriesByTime,
  type Memory,
} from "@/data/memories";
import { loadMemories, useMemories } from "@/lib/client/memoriesStore";
import { LocalPrivacyImage, LocalPrivacyImg } from "@/components/LocalPrivacyImage";

type ArchiveView = "city" | "timeline";
type MemoryItem = {
  memory: Memory;
  city?: (typeof cities)[number];
};

const isBrowserImageUrl = (url: string) => url.startsWith("data:image/") || url.startsWith("https://");

const memoryMonthLabel = (memory: Memory) => {
  const match = /^(\d{4})\.(\d{2})\.\d{2}$/.exec(memory.date);
  if (!match) return "未标日期";

  return `${match[1]}年 ${Number(match[2])}月`;
};

function MemoryImage({ memory }: Readonly<{ memory: Memory }>) {
  const className = "pixelated h-full w-full object-cover transition duration-300 group-hover:scale-105";

  if (isBrowserImageUrl(memory.image)) {
    return (
      <LocalPrivacyImg className={className} src={memory.image} alt={`${memory.city}回忆照片`} />
    );
  }

  return (
    <LocalPrivacyImage
      className="pixelated object-cover transition duration-300 group-hover:scale-105"
      src={memory.image}
      alt={`${memory.city}回忆照片`}
      fill
      sizes="(min-width: 1024px) 180px, 40vw"
    />
  );
}

function MemoryCard({ item, compact = false }: Readonly<{ item: MemoryItem; compact?: boolean }>) {
  const { memory, city } = item;

  return (
    <Link
      className="group block rounded-2xl border border-[#5A6670]/10 bg-white/88 p-3 shadow-[0_12px_26px_rgba(90,102,112,0.055)] backdrop-blur transition hover:-translate-y-0.5 hover:border-[#F5D5DC] hover:shadow-[0_16px_34px_rgba(90,102,112,0.10)]"
      href={city ? `/province/${city.provinceId}?city=${memory.cityId}` : "/"}
    >
      <article
        className={
          compact ? "grid grid-cols-[100px_1fr] gap-3" : "grid grid-cols-[124px_1fr] gap-4"
        }
      >
        <div className="rounded-xl border border-[#EFE8DC] bg-white p-2 shadow-sm">
          <div className="relative aspect-square overflow-hidden rounded-lg bg-[#F3F4EF]">
            <MemoryImage memory={memory} />
          </div>
          <p className="mt-2 text-center text-[11px] font-semibold tracking-[0.06em] text-[#9C7A55]">
            {memory.date}
          </p>
        </div>
        <div className="min-w-0 py-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h3 className="truncate text-lg font-semibold text-[#3F4B54]">{memory.city}</h3>
          </div>
          <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#5A6670]">{memory.text}</p>
          <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-[#D9788F] transition group-hover:text-[#BA566F]">
            <MapPin className="h-3.5 w-3.5" />
            回到地图
          </p>
        </div>
      </article>
    </Link>
  );
}

export default function MemoryArchive() {
  const { status, memories: localMemories, error } = useMemories();
  const [view, setView] = useState<ArchiveView>("city");
  const [expandedCities, setExpandedCities] = useState<Set<string>>(new Set());

  const memoryItems = useMemo<MemoryItem[]>(() => {
    const localItems = Object.values(localMemories).flat();
    const byId = new Map<string, Memory>();

    [...recentTimelineMemories, ...localItems].forEach((memory) => {
      if (!memory.draft) byId.set(memory.id, memory);
    });

    return sortMemoriesByTime([...byId.values()]).map((memory) => ({
      memory,
      city: cities.find((city) => city.id === memory.cityId),
    }));
  }, [localMemories]);

  const cityGroups = useMemo(() => {
    const groups = new Map<string, MemoryItem[]>();

    memoryItems.forEach((item) => {
      const key = item.memory.cityId;
      groups.set(key, [...(groups.get(key) ?? []), item]);
    });

    return [...groups.entries()].map(([cityId, items]) => ({
      cityId,
      cityName: items[0]?.memory.city ?? cityId,
      memories: items,
    }));
  }, [memoryItems]);

  const timelineGroups = useMemo(() => {
    const groups = new Map<string, MemoryItem[]>();

    memoryItems.forEach((item) => {
      const label = memoryMonthLabel(item.memory);
      groups.set(label, [...(groups.get(label) ?? []), item]);
    });

    return [...groups.entries()].map(([label, items]) => ({ label, memories: items }));
  }, [memoryItems]);

  const cityCount = cityGroups.length;

  const toggleCity = (cityId: string) => {
    setExpandedCities((current) => {
      const next = new Set(current);
      if (next.has(cityId)) next.delete(cityId);
      else next.add(cityId);

      return next;
    });
  };

  return (
    <MemoryPageShell active="memories">
          <SubpageHeader
            icon={Star}
            title="回忆记录"
            subtitle={view === "city" ? "按地点整理我们的足迹" : "按时间从新到旧排列"}
            tone="rose"
            right={
              <>
                <span className="rounded-full border border-[#E1E5DF] bg-white/70 px-3 py-1.5 text-xs font-semibold text-[#74808A]">
                  {memoryItems.length} 条 · {cityCount} 个地点
                </span>
                <div className="flex rounded-xl bg-[#F3F4EF] p-1">
                  {(["city", "timeline"] as const).map((mode) => (
                    <button
                      key={mode}
                      className={`min-h-11 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        view === mode
                          ? "bg-[#F5D5DC] text-[#BA566F]"
                          : "text-[#74808A] hover:text-[#3F4B54]"
                      }`}
                      type="button"
                      onClick={() => setView(mode)}
                    >
                      {mode === "city" ? "城市" : "时间线"}
                    </button>
                  ))}
                </div>
              </>
            }
          />

          {memoryItems.length === 0 && status === "loading" ? (
            <div className="mt-10 grid gap-4 xl:grid-cols-3" aria-label="正在加载回忆">
              {Array.from({ length: 3 }).map((_, index) => (
                <div
                  key={index}
                  className="animate-pulse rounded-2xl border border-[#E1E5DF] bg-white/70 p-3"
                >
                  <div className="grid grid-cols-[100px_1fr] gap-3">
                    <div className="aspect-square rounded-xl bg-[#E1E5DF]/60" />
                    <div className="space-y-3 py-1">
                      <div className="h-4 w-2/3 rounded bg-[#E1E5DF]/70" />
                      <div className="h-3 w-full rounded bg-[#E1E5DF]/50" />
                      <div className="h-3 w-5/6 rounded bg-[#E1E5DF]/50" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : memoryItems.length === 0 && status === "unauthorized" ? (
            <div className="mt-10 grid min-h-[420px] place-items-center rounded-2xl border border-dashed border-[#E1E5DF] bg-white/55 px-6 py-14 text-center">
              <div className="max-w-[430px]">
                <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-[#D8E8F1] bg-[#EBF3F8]">
                  <Lock className="h-8 w-8 text-[#4E7B96]" />
                </div>
                <h2 className="mt-5 text-2xl font-bold text-[#3F4B54]">登录后查看回忆</h2>
                <p className="mt-3 text-sm leading-relaxed text-[#74808A]">
                  用 4 位进入密码登录后，这里会按城市和时间整理你们的记录。
                </p>
                <Link
                  className="tap-feedback mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl border border-transparent bg-[#D9788F] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#C9647D] active:bg-[#BA566F]"
                  href="/"
                >
                  <Lock className="h-4 w-4" />
                  回到密码页
                </Link>
              </div>
            </div>
          ) : memoryItems.length === 0 && status === "error" ? (
            <div className="mt-10 grid min-h-[420px] place-items-center rounded-2xl border border-dashed border-[#E1E5DF] bg-white/55 px-6 py-14 text-center">
              <div className="max-w-[430px]">
                <h2 className="text-2xl font-bold text-[#3F4B54]">回忆暂时没有加载出来</h2>
                <p className="mt-3 text-sm leading-relaxed text-[#74808A]">{error ?? "请稍后再试。"}</p>
                <button
                  className="tap-feedback mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#E1E5DF] bg-white/70 px-5 py-3 text-sm font-semibold text-[#3F4B54] transition hover:bg-white"
                  type="button"
                  onClick={() => void loadMemories(true)}
                >
                  <RotateCcw className="h-4 w-4" />
                  重新加载
                </button>
              </div>
            </div>
          ) : memoryItems.length === 0 ? (
            <div className="mt-10 grid min-h-[420px] place-items-center rounded-2xl border border-dashed border-[#E1E5DF] bg-white/55 px-6 py-14 text-center">
              <div className="max-w-[430px]">
                <div className="mx-auto grid h-16 w-16 place-items-center rounded-2xl border border-[#F5D5DC] bg-[#F5D5DC]/42">
                  <Heart className="h-8 w-8 fill-[#F5D5DC] text-[#DE8FA2]" />
                </div>
                <h2 className="mt-5 text-2xl font-bold text-[#3F4B54]">还没有回忆记录</h2>
                <p className="mt-3 text-sm leading-relaxed text-[#74808A]">
                  回到地图，点开一座城市，添加日期、照片和一句话回忆。保存后这里会自动按城市和时间整理。
                </p>
                <Link
                  className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl border border-transparent bg-[#D9788F] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#C9647D] active:bg-[#BA566F]"
                  href="/map"
                >
                  <MapPin className="h-4 w-4" />
                  回到地图
                </Link>
              </div>
            </div>
          ) : view === "city" ? (
            <div className="mt-10 space-y-9">
              {cityGroups.map((group) => {
                const expanded = expandedCities.has(group.cityId);
                const visibleMemories = expanded ? group.memories : group.memories.slice(0, 3);

                return (
                  <section key={group.cityId}>
                    <div className="mb-4 flex items-center justify-between gap-4">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <MapPin className="h-5 w-5 fill-[#DE8FA2] text-[#DE8FA2]" />
                        <h2 className="text-2xl font-bold text-[#3F4B54]">{group.cityName}</h2>
                        <span className="text-sm font-medium text-[#74808A]">
                          共 {group.memories.length} 条回忆
                        </span>
                      </div>
                      {group.memories.length > 3 && (
                        <button
                          className="flex min-h-11 items-center gap-1 text-sm font-semibold text-[#74808A] transition hover:text-[#BA566F]"
                          type="button"
                          onClick={() => toggleCity(group.cityId)}
                        >
                          {expanded ? "收起" : "查看全部"}
                          <ChevronRight
                            className={`h-4 w-4 transition ${expanded ? "rotate-90" : ""}`}
                          />
                        </button>
                      )}
                    </div>
                    <div className="grid gap-4 xl:grid-cols-3">
                      {visibleMemories.map((item) => (
                        <MemoryCard key={item.memory.id} item={item} compact />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          ) : (
            <div className="relative mt-10 space-y-8 pl-9">
              <div className="absolute bottom-0 left-3 top-0 w-px bg-[#DE8FA2]/40" aria-hidden="true" />
              {timelineGroups.map((group) => (
                <section key={group.label} className="relative">
                  <span className="absolute -left-[34px] top-1 grid h-6 w-6 place-items-center rounded-full border border-[#F5D5DC] bg-[#FAFBF7]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#DE8FA2]" />
                  </span>
                  <h2 className="mb-4 text-2xl font-bold text-[#3F4B54]">{group.label}</h2>
                  <div className="grid gap-4 xl:grid-cols-2">
                    {group.memories.map((item) => (
                      <MemoryCard key={item.memory.id} item={item} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
    </MemoryPageShell>
  );
}
