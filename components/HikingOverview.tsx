"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ChevronDown,
  Flame,
  Landmark,
  Lock,
  Mountain,
  Search,
  Snowflake,
  Sprout,
  Sun,
  Trees,
  Waves,
} from "lucide-react";
import { cities } from "@/data/cities";
import { hikingThemeLabels, type HikingThemeKey } from "@/data/hiking";
import { provinces } from "@/data/provinces";
import { getLitCityIds } from "@/data/progress";
import { useMemories } from "@/lib/client/memoriesStore";
import { MemoryPageShell, SubpageHeader } from "@/components/MemoryNav";

const hikes = cities.filter((city) => city.kind === "hike");
const hikeProvinceIds = new Set(hikes.map((spot) => spot.provinceId));
const hikeProvinces = provinces.filter((province) => hikeProvinceIds.has(province.id));
const provinceNameById = new Map(provinces.map((province) => [province.id, province.name]));

type VisitedFilter = "all" | "todo" | "done";

const themeStyles: Record<
  HikingThemeKey,
  { icon: typeof Mountain; badgeClass: string; iconClass: string }
> = {
  alpine: {
    icon: Mountain,
    badgeClass: "bg-[#EAF3E7] text-[#4F7A57]",
    iconClass: "border-[#D9EAD3] bg-[#EAF3E7] text-[#4F7A57]",
  },
  snow: {
    icon: Snowflake,
    badgeClass: "bg-[#EBF3F8] text-[#4E7B96]",
    iconClass: "border-[#D8E8F1] bg-[#EBF3F8] text-[#4E7B96]",
  },
  desert: {
    icon: Sun,
    badgeClass: "bg-[#FBF1E3] text-[#A5742F]",
    iconClass: "border-[#F1E3CE] bg-[#FBF1E3] text-[#A5742F]",
  },
  volcano: {
    icon: Flame,
    badgeClass: "bg-[#FBEAE5] text-[#B45B3E]",
    iconClass: "border-[#F2D8CE] bg-[#FBEAE5] text-[#B45B3E]",
  },
  temple: {
    icon: Landmark,
    badgeClass: "bg-[#F4EDE4] text-[#8A6A4A]",
    iconClass: "border-[#EADFD2] bg-[#F4EDE4] text-[#8A6A4A]",
  },
  forest: {
    icon: Trees,
    badgeClass: "bg-[#EAF3E7] text-[#4F7A57]",
    iconClass: "border-[#D9EAD3] bg-[#EAF3E7] text-[#4F7A57]",
  },
  karst: {
    icon: Mountain,
    badgeClass: "bg-[#EFF0F4] text-[#5F6B7A]",
    iconClass: "border-[#E2E5EA] bg-[#EFF0F4] text-[#5F6B7A]",
  },
  canyon: {
    icon: Mountain,
    badgeClass: "bg-[#F4EEE7] text-[#8A6A4A]",
    iconClass: "border-[#EADFD2] bg-[#F4EEE7] text-[#8A6A4A]",
  },
  lake: {
    icon: Waves,
    badgeClass: "bg-[#E8F1F6] text-[#4E7B96]",
    iconClass: "border-[#D8E8F1] bg-[#E8F1F6] text-[#4E7B96]",
  },
  grassland: {
    icon: Sprout,
    badgeClass: "bg-[#F0F5E8] text-[#5C7A46]",
    iconClass: "border-[#E1EAD5] bg-[#F0F5E8] text-[#5C7A46]",
  },
  glacier: {
    icon: Snowflake,
    badgeClass: "bg-[#E9F2F7] text-[#4E7B96]",
    iconClass: "border-[#D8E8F1] bg-[#E9F2F7] text-[#4E7B96]",
  },
};

export default function HikingOverview() {
  const { status, memories: localMemories } = useMemories();
  const [query, setQuery] = useState("");
  const [visitedFilter, setVisitedFilter] = useState<VisitedFilter>("all");
  const [provinceFilter, setProvinceFilter] = useState("all");
  const [provinceOverrides, setProvinceOverrides] = useState<Record<string, boolean>>({});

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
  const filtering = Boolean(query.trim()) || visitedFilter !== "all" || provinceFilter !== "all";
  const defaultOpenIds = useMemo(() => {
    if (filtering) return new Set(groups.map((group) => group.province.id));

    const ids = new Set(
      hikes.filter((spot) => litCityIds.has(spot.id)).map((spot) => spot.provinceId),
    );
    if (hikeProvinces[0]) ids.add(hikeProvinces[0].id);

    return ids;
  }, [filtering, groups, litCityIds]);
  const isProvinceOpen = (provinceId: string) =>
    provinceOverrides[provinceId] ?? defaultOpenIds.has(provinceId);
  const allOpen =
    groups.length > 0 && groups.every((group) => isProvinceOpen(group.province.id));

  const resetProvinceOverrides = () => setProvinceOverrides({});

  const toggleProvince = (provinceId: string) => {
    setProvinceOverrides((current) => ({
      ...current,
      [provinceId]: !isProvinceOpen(provinceId),
    }));
  };

  const toggleAll = () => {
    setProvinceOverrides((current) => ({
      ...current,
      ...Object.fromEntries(groups.map((group) => [group.province.id, !allOpen])),
    }));
  };

  return (
    <MemoryPageShell active="hikes">
      <div className="mx-auto max-w-6xl">
        <SubpageHeader
          icon={Mountain}
          title="爬山清单"
          subtitle="一起走过的山，都记在这张清单里"
          tone="sage"
        />

        <div className="mt-6 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-[#5A6670]/10 bg-white/88 p-4 shadow-[0_12px_28px_rgba(90,102,112,0.06)]">
            <p className="text-xs font-semibold text-[#74808A]">已去过</p>
            <p className="mt-1.5 text-[26px] font-bold leading-none text-[#4F7A57]">
              {doneCount}
              <span className="ml-1 text-xs font-medium text-[#74808A]">/ {hikes.length} 座</span>
            </p>
          </div>
          <div className="rounded-2xl border border-[#5A6670]/10 bg-white/88 p-4 shadow-[0_12px_28px_rgba(90,102,112,0.06)]">
            <p className="text-xs font-semibold text-[#74808A]">走过省份</p>
            <p className="mt-1.5 text-[26px] font-bold leading-none text-[#4E7B96]">
              {coveredProvinceCount}
              <span className="ml-1 text-xs font-medium text-[#74808A]">
                / {hikeProvinces.length}
              </span>
            </p>
          </div>
        </div>

        {status === "unauthorized" && (
          <p className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#E1E5DF] bg-white/70 px-4 py-2.5 text-xs font-medium leading-relaxed text-[#74808A]">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#D9788F]" />
            登录后可以同步“已去过”标记。
            <Link className="font-semibold text-[#D9788F] hover:text-[#BA566F]" href="/">
              回到密码页
            </Link>
          </p>
        )}

        <section className="sticky top-0 z-20 -mx-2 mt-6 px-2 py-2">
          <div className="rounded-2xl border border-[#5A6670]/10 bg-[#FAFBF7]/92 p-3.5 shadow-[0_14px_32px_rgba(90,102,112,0.08)] backdrop-blur-xl sm:p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              <label className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#74808A]" />
                <input
                  className="h-11 w-full rounded-xl border border-[#E1E5DF] bg-white/80 pl-9 pr-3 text-sm text-[#3F4B54] outline-none transition placeholder:text-[#8A959E] focus:border-[#D9788F] focus:bg-white"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    resetProvinceOverrides();
                  }}
                  placeholder="搜索山峰、省份或地标"
                  aria-label="搜索爬山地点"
                />
              </label>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <div className="flex shrink-0 rounded-xl bg-[#F3F4EF] p-1">
                  {([
                    ["all", "全部"],
                    ["todo", "未去过"],
                    ["done", "已去过"],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      className={`min-h-11 min-w-11 rounded-lg px-2 py-1.5 text-xs font-semibold transition sm:px-3 ${
                        visitedFilter === key
                          ? "bg-white text-[#3F4B54] shadow-[0_2px_6px_rgba(90,102,112,0.10)]"
                          : "text-[#74808A] hover:text-[#3F4B54]"
                      }`}
                      type="button"
                      onClick={() => {
                        setVisitedFilter(key);
                        resetProvinceOverrides();
                      }}
                      aria-pressed={visitedFilter === key}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <select
                  className="h-11 min-w-0 max-w-[116px] flex-1 rounded-xl border border-[#E1E5DF] bg-white/80 px-2 text-xs font-medium text-[#3F4B54] outline-none transition focus:border-[#D9788F] focus:bg-white sm:max-w-none sm:flex-none sm:px-3 sm:text-sm"
                  value={provinceFilter}
                  onChange={(event) => {
                    setProvinceFilter(event.target.value);
                    resetProvinceOverrides();
                  }}
                  aria-label="按省份筛选"
                >
                  <option value="all">全部省份</option>
                  {hikeProvinces.map((province) => (
                    <option key={province.id} value={province.id}>
                      {province.name}
                    </option>
                  ))}
                </select>
                <span className="ml-auto shrink-0 whitespace-nowrap text-xs font-semibold text-[#74808A]">
                  {visibleCount} 座
                </span>
              </div>
            </div>
          </div>
        </section>

        {groups.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#E1E5DF] bg-white/55 px-6 py-16 text-center">
            <Mountain className="mx-auto h-8 w-8 text-[#8B959C]" strokeWidth={1.5} />
            <p className="mt-3 text-sm font-semibold text-[#5A6670]">没有匹配的爬山地点</p>
            <p className="mt-1 text-xs font-medium text-[#74808A]">换个关键词或筛选条件试试</p>
          </div>
        ) : (
          <>
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-[#3F4B54]">按省份整理</p>
              <button
                className="min-h-11 rounded-lg px-3 text-xs font-semibold text-[#4E7B96] transition hover:bg-white/70 hover:text-[#3F4B54]"
                type="button"
                onClick={toggleAll}
              >
                {allOpen ? "收起全部" : "展开全部"}
              </button>
            </div>

            <div className="mt-2 space-y-3">
              {groups.map(({ province, spots }) => {
                const open = isProvinceOpen(province.id);
                const provinceDoneCount = spots.filter((spot) => litCityIds.has(spot.id)).length;

                return (
                  <section
                    key={province.id}
                    className="overflow-hidden rounded-2xl border border-[#5A6670]/10 bg-white/82 shadow-[0_10px_26px_rgba(90,102,112,0.045)]"
                  >
                    <button
                      className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-white/70"
                      type="button"
                      onClick={() => toggleProvince(province.id)}
                      aria-expanded={open}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#74808A] transition ${open ? "" : "-rotate-90"}`}
                          strokeWidth={1.75}
                        />
                        <span className="truncate text-base font-semibold text-[#3F4B54]">
                          {province.name}
                        </span>
                        <span className="shrink-0 text-xs font-medium text-[#74808A]">
                          {spots.length} 座
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-[#4F7A57]">
                        已去过 {provinceDoneCount} 座
                      </span>
                    </button>

                    {open && (
                      <div className="grid gap-2 border-t border-[#5A6670]/8 p-3 sm:grid-cols-2 xl:grid-cols-3">
                        {spots.map((spot) => {
                          const lit = litCityIds.has(spot.id);
                          const themeKey = spot.theme ?? "alpine";
                          const theme = themeStyles[themeKey];
                          const ThemeIcon = theme.icon;

                          return (
                            <Link
                              key={spot.id}
                              className={`group flex items-center gap-3 rounded-xl border p-3 transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(90,102,112,0.08)] ${
                                lit
                                  ? "border-[#D9EAD3] bg-[#F7FBF4]"
                                  : "border-[#5A6670]/10 bg-white/78 hover:border-[#E1E5DF]"
                              }`}
                              href={`/province/${spot.provinceId}`}
                            >
                              <span
                                className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border ${theme.iconClass}`}
                              >
                                <ThemeIcon className="h-5 w-5" strokeWidth={1.75} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5">
                                  <span className="truncate text-sm font-semibold text-[#3F4B54]">
                                    {spot.name}
                                  </span>
                                  <span
                                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${theme.badgeClass}`}
                                  >
                                    {hikingThemeLabels[themeKey]}
                                  </span>
                                </span>
                                <span className="mt-1 block truncate text-[11px] font-medium text-[#74808A]">
                                  {spot.elevation
                                    ? `海拔 ${spot.elevation.toLocaleString("zh-CN")} m · `
                                    : ""}
                                  {spot.landmark}
                                </span>
                              </span>
                              <span
                                className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold ${
                                  lit
                                    ? "bg-[#EAF3E7] text-[#4F7A57]"
                                    : "bg-[#F3F4EF] text-[#74808A]"
                                }`}
                              >
                                {lit ? "已去过" : "未去过"}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>
    </MemoryPageShell>
  );
}
