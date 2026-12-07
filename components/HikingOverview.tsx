"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, Mountain, Search } from "lucide-react";
import { cities } from "@/data/cities";
import { hikingThemeLabels } from "@/data/hiking";
import { provinces } from "@/data/provinces";
import {
  getLitCityIds,
  memoryStoreUpdatedEvent,
  type LocalMemoryStore,
} from "@/data/progress";
import { MemoryPageShell } from "@/components/MemoryNav";

const hikes = cities.filter((city) => city.kind === "hike");
const hikeProvinceIds = new Set(hikes.map((spot) => spot.provinceId));
const hikeProvinces = provinces.filter((province) => hikeProvinceIds.has(province.id));
const provinceNameById = new Map(provinces.map((province) => [province.id, province.name]));

type VisitedFilter = "all" | "todo" | "done";

export default function HikingOverview() {
  const [localMemories, setLocalMemories] = useState<LocalMemoryStore>({});
  const [query, setQuery] = useState("");
  const [visitedFilter, setVisitedFilter] = useState<VisitedFilter>("all");
  const [provinceFilter, setProvinceFilter] = useState("all");

  useEffect(() => {
    let cancelled = false;
    const handleMemoryUpdate = (event: Event) => {
      const detail = (event as CustomEvent<LocalMemoryStore>).detail;
      if (detail) setLocalMemories(detail);
    };

    async function loadLocalMemories() {
      const response = await fetch("/api/memories", { cache: "no-store" }).catch(() => null);
      if (!response?.ok) return;

      const data = (await response.json().catch(() => null)) as
        | { memories?: LocalMemoryStore }
        | null;

      if (!cancelled && data?.memories) setLocalMemories(data.memories);
    }

    window.addEventListener(memoryStoreUpdatedEvent, handleMemoryUpdate);
    loadLocalMemories();

    return () => {
      cancelled = true;
      window.removeEventListener(memoryStoreUpdatedEvent, handleMemoryUpdate);
    };
  }, []);

  const litCityIds = useMemo(() => getLitCityIds(localMemories), [localMemories]);
  const doneCount = hikes.filter((spot) => litCityIds.has(spot.id)).length;
  const coveredProvinceCount = new Set(
    hikes.filter((spot) => litCityIds.has(spot.id)).map((spot) => spot.provinceId),
  ).size;

  const groups = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const filtered = hikes.filter((spot) => {
      const lit = litCityIds.has(spot.id);
      if (visitedFilter === "todo" && lit) return false;
      if (visitedFilter === "done" && !lit) return false;
      if (provinceFilter !== "all" && spot.provinceId !== provinceFilter) return false;
      if (!keyword) return true;

      return [
        spot.name,
        spot.nameEn,
        spot.landmark,
        provinceNameById.get(spot.provinceId) ?? "",
      ].some((value) => value.toLowerCase().includes(keyword));
    });

    return hikeProvinces
      .map((province) => ({
        province,
        spots: filtered.filter((spot) => spot.provinceId === province.id),
      }))
      .filter((group) => group.spots.length > 0);
  }, [litCityIds, provinceFilter, query, visitedFilter]);

  const visibleCount = groups.reduce((total, group) => total + group.spots.length, 0);

  return (
    <MemoryPageShell active="hikes">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 place-items-center rounded-[10px] border border-[#D8DDD8]/70 bg-[#D4E8D0]/42 text-[#6E9168]">
                <Mountain className="h-6 w-6" />
              </span>
              <div>
                <h1 className="text-[32px] font-semibold leading-tight text-[#5A6670]">
                  爬山清单
                </h1>
                <p className="mt-1 text-sm font-medium text-[#5A6670]/56">
                  一起走过的山，都记在这张清单里
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="rounded-[8px] border border-[#D8DDD8]/78 bg-[#FAFBF7]/76 px-4 py-2 shadow-[0_8px_22px_rgba(90,102,112,0.06)]">
              <p className="text-[11px] font-semibold text-[#5A6670]/48">已去过</p>
              <p className="mt-0.5 text-lg font-semibold leading-none text-[#6E9168]">
                {doneCount}
                <span className="ml-1 text-xs font-medium text-[#5A6670]/46">/ {hikes.length} 座</span>
              </p>
            </div>
            <div className="rounded-[8px] border border-[#D8DDD8]/78 bg-[#FAFBF7]/76 px-4 py-2 shadow-[0_8px_22px_rgba(90,102,112,0.06)]">
              <p className="text-[11px] font-semibold text-[#5A6670]/48">走过省份</p>
              <p className="mt-0.5 text-lg font-semibold leading-none text-[#A8C8DC]">
                {coveredProvinceCount}
                <span className="ml-1 text-xs font-medium text-[#5A6670]/46">/ {hikeProvinces.length}</span>
              </p>
            </div>
          </div>
        </header>

        <section className="mt-8 rounded-[8px] border border-[#D8DDD8]/78 bg-[#FAFBF7]/76 p-4 shadow-[0_12px_28px_rgba(90,102,112,0.05)]">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A6670]/38" />
              <input
                className="h-10 w-full rounded-[7px] border border-[#D8DDD8]/80 bg-[#FAFBF7]/80 pl-9 pr-3 text-sm text-[#5A6670] placeholder:text-[#5A6670]/38 outline-none transition focus:border-[#A8C8DC] focus:bg-white"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索山峰、省份或地标"
                aria-label="搜索爬山地点"
              />
            </label>
            <div className="flex rounded-[7px] border border-[#D8DDD8]/80 bg-[#D6E8F0]/20 p-0.5">
              {([
                ["all", "全部"],
                ["todo", "未去过"],
                ["done", "已去过"],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  className={`rounded-[6px] px-3 py-1.5 text-xs font-semibold transition ${
                    visitedFilter === key
                      ? "bg-[#FAFBF7] text-[#5A6670] shadow-[0_2px_6px_rgba(90,102,112,0.10)]"
                      : "text-[#5A6670]/52 hover:text-[#5A6670]"
                  }`}
                  type="button"
                  onClick={() => setVisitedFilter(key)}
                  aria-pressed={visitedFilter === key}
                >
                  {label}
                </button>
              ))}
            </div>
            <select
              className="h-10 rounded-[7px] border border-[#D8DDD8]/80 bg-[#FAFBF7]/80 px-3 text-sm text-[#5A6670] outline-none transition focus:border-[#A8C8DC] focus:bg-white"
              value={provinceFilter}
              onChange={(event) => setProvinceFilter(event.target.value)}
              aria-label="按省份筛选"
            >
              <option value="all">全部省份</option>
              {hikeProvinces.map((province) => (
                <option key={province.id} value={province.id}>
                  {province.name}
                </option>
              ))}
            </select>
            <span className="ml-auto text-xs font-medium text-[#5A6670]/46">
              {visibleCount} 座
            </span>
          </div>
        </section>

        {groups.length === 0 ? (
          <div className="mt-10 rounded-[8px] border border-dashed border-[#D8DDD8] bg-[#FAFBF7]/60 px-6 py-16 text-center">
            <Mountain className="mx-auto h-8 w-8 text-[#5A6670]/24" />
            <p className="mt-3 text-sm font-medium text-[#5A6670]/56">没有匹配的爬山地点</p>
            <p className="mt-1 text-xs text-[#5A6670]/40">换个关键词或筛选条件试试</p>
          </div>
        ) : (
          <div className="mt-6 space-y-8">
            {groups.map(({ province, spots }) => (
              <section key={province.id}>
                <div className="flex items-baseline justify-between gap-3 border-b border-[#D8DDD8]/60 pb-2">
                  <h2 className="flex items-baseline gap-2 text-lg font-semibold text-[#5A6670]">
                    {province.name}
                    <span className="text-xs font-medium text-[#5A6670]/42">
                      {province.nameEn}
                    </span>
                  </h2>
                  <span className="text-xs font-medium text-[#5A6670]/46">{spots.length} 座</span>
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {spots.map((spot) => {
                    const lit = litCityIds.has(spot.id);

                    return (
                      <Link
                        key={spot.id}
                        className={`group flex items-center gap-3 rounded-[8px] border p-3 transition hover:-translate-y-0.5 hover:border-[#D4E8D0] hover:bg-white/80 hover:shadow-[0_10px_24px_rgba(90,102,112,0.08)] ${
                          lit
                            ? "border-[#D4E8D0] bg-[#F7FBF4]"
                            : "border-[#D8DDD8]/72 bg-[#FAFBF7]/72"
                        }`}
                        href={`/province/${spot.provinceId}`}
                      >
                        <span
                          className={`grid h-12 w-12 shrink-0 place-items-center rounded-[7px] border ${
                            lit
                              ? "border-[#D4E8D0] bg-[#D4E8D0]/40"
                              : "border-[#D8DDD8]/70 bg-[#D6E8F0]/24"
                          }`}
                        >
                          <Image
                            className={`h-10 w-10 pixelated ${lit ? "" : "opacity-75"}`}
                            src={spot.sprite}
                            alt=""
                            width={40}
                            height={40}
                            unoptimized
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-[#5A6670]">
                              {spot.name}
                            </span>
                            {lit && (
                              <Check className="h-3.5 w-3.5 shrink-0 text-[#6E9168]" strokeWidth={3} />
                            )}
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] font-medium text-[#5A6670]/52">
                            {hikingThemeLabels[spot.theme ?? "alpine"]}
                            {spot.elevation ? ` · 海拔 ${spot.elevation.toLocaleString("zh-CN")} m` : ""}
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-[#5A6670]/38">
                            {spot.landmark}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 text-[10px] font-semibold ${
                            lit ? "text-[#6E9168]" : "text-[#5A6670]/34"
                          }`}
                        >
                          {lit ? "已去过" : "未去过"}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </MemoryPageShell>
  );
}
