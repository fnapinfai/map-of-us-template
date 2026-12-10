"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ChevronDown,
  Lock,
  Mountain,
  Route,
  Search,
} from "lucide-react";
import { getAdminCityById } from "@/data/cities";
import { hikingThemeLabels } from "@/data/hiking";
import { provinces } from "@/data/provinces";
import { getLitCityIds } from "@/data/progress";
import {
  CROSS_PROVINCE_GROUP_CITY_ID,
  getProvinceWildernessCities,
  getProvinceWildernessGroups,
  getWildernessStats,
  type ProvinceWildernessCityGroup,
  type WildernessKind,
  type WildernessPlace,
} from "@/data/trails";
import { useMemories } from "@/lib/client/memoriesStore";
import { MemoryPageShell, SubpageHeader } from "@/components/MemoryNav";

type KindFilter = "all" | WildernessKind;
type VisitedFilter = "all" | "todo" | "done";

interface FilteredProvinceSection {
  province: (typeof provinces)[number];
  cityGroups: ProvinceWildernessCityGroup[];
  itemCount: number;
  cityCount: number;
  doneCount: number;
}

const provinceNameById = new Map(provinces.map((province) => [province.id, province.name]));

const matchesQuery = (
  item: WildernessPlace,
  keyword: string,
  sectionProvinceName: string,
  groupCityName: string,
) => {
  if (!keyword) return true;

  const ownCityName = getAdminCityById(item.cityId)?.name ?? "";
  const ownProvinceName = provinceNameById.get(item.provinceId) ?? "";

  if (item.kind === "hike") {
    return [
      item.name,
      item.nameEn,
      item.landmark,
      hikingThemeLabels[item.theme ?? "alpine"],
      ownProvinceName,
      sectionProvinceName,
      ownCityName,
      groupCityName,
    ].some((value) => value.toLowerCase().includes(keyword));
  }

  return [
    item.name,
    item.summary,
    item.difficulty,
    item.season,
    item.crossLabel ?? "",
    ownProvinceName,
    sectionProvinceName,
    ownCityName,
    groupCityName,
  ].some((value) => value.toLowerCase().includes(keyword));
};

export default function HikingOverview() {
  const { status, memories: localMemories } = useMemories();
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [query, setQuery] = useState("");
  const [visitedFilter, setVisitedFilter] = useState<VisitedFilter>("all");
  const [provinceFilter, setProvinceFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("all");
  const [provinceOverrides, setProvinceOverrides] = useState<Record<string, boolean>>({});

  const litCityIds = useMemo(() => getLitCityIds(localMemories), [localMemories]);
  const stats = useMemo(() => getWildernessStats(litCityIds), [litCityIds]);

  const cityOptions = useMemo(() => {
    if (provinceFilter === "all") return [];

    const ownCities = getProvinceWildernessCities(provinceFilter, kindFilter);
    const groups = getProvinceWildernessGroups(provinceFilter, kindFilter);
    const hasCrossGroup = groups.some((group) => group.isCrossProvinceGroup);

    return [
      ...ownCities.map((city) => ({ id: city.cityId, name: city.cityName })),
      ...(hasCrossGroup ? [{ id: CROSS_PROVINCE_GROUP_CITY_ID, name: "跨省古道" }] : []),
    ];
  }, [kindFilter, provinceFilter]);

  const effectiveCityFilter =
    provinceFilter !== "all" && cityOptions.some((option) => option.id === cityFilter)
      ? cityFilter
      : "all";

  const { sections, visibleUniqueCount } = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const targetProvinces =
      provinceFilter === "all"
        ? provinces
        : provinces.filter((province) => province.id === provinceFilter);

    const uniqueVisibleIds = new Set<string>();
    const nextSections: FilteredProvinceSection[] = [];

    for (const province of targetProvinces) {
      const rawGroups = getProvinceWildernessGroups(province.id, kindFilter);
      const filteredCityGroups: ProvinceWildernessCityGroup[] = [];

      for (const group of rawGroups) {
        if (effectiveCityFilter !== "all" && group.cityId !== effectiveCityFilter) continue;

        const filteredItems = group.items.filter((item) => {
          const lit = litCityIds.has(item.id);
          if (visitedFilter === "todo" && lit) return false;
          if (visitedFilter === "done" && !lit) return false;

          return matchesQuery(item, keyword, province.name, group.cityName);
        });

        if (filteredItems.length === 0) continue;

        for (const item of filteredItems) {
          uniqueVisibleIds.add(item.id);
        }

        const hikeCount = filteredItems.filter((item) => item.kind === "hike").length;
        const trailCount = filteredItems.length - hikeCount;

        filteredCityGroups.push({
          ...group,
          hikeCount,
          trailCount,
          totalCount: filteredItems.length,
          items: filteredItems,
        });
      }

      if (filteredCityGroups.length === 0) continue;

      const itemCount = filteredCityGroups.reduce((sum, group) => sum + group.items.length, 0);
      const cityCount = filteredCityGroups.filter((group) => !group.isCrossProvinceGroup).length;
      const doneCount = filteredCityGroups.reduce(
        (sum, group) => sum + group.items.filter((item) => litCityIds.has(item.id)).length,
        0,
      );

      nextSections.push({
        province,
        cityGroups: filteredCityGroups,
        itemCount,
        cityCount,
        doneCount,
      });
    }

    return {
      sections: nextSections,
      visibleUniqueCount: uniqueVisibleIds.size,
    };
  }, [effectiveCityFilter, kindFilter, litCityIds, provinceFilter, query, visitedFilter]);

  const autoExpandAll =
    Boolean(query.trim()) ||
    visitedFilter !== "all" ||
    provinceFilter !== "all" ||
    effectiveCityFilter !== "all" ||
    kindFilter === "trail";

  const defaultOpenIds = useMemo(() => {
    if (autoExpandAll) return new Set(sections.map((section) => section.province.id));

    const ids = new Set<string>();
    for (const section of sections) {
      if (section.doneCount > 0) ids.add(section.province.id);
    }
    if (sections[0]) ids.add(sections[0].province.id);

    return ids;
  }, [autoExpandAll, sections]);

  const isProvinceOpen = (provinceId: string) =>
    provinceOverrides[provinceId] ?? defaultOpenIds.has(provinceId);
  const allOpen =
    sections.length > 0 && sections.every((section) => isProvinceOpen(section.province.id));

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
      ...Object.fromEntries(sections.map((section) => [section.province.id, !allOpen])),
    }));
  };

  return (
    <MemoryPageShell active="hikes">
      <div className="mx-auto max-w-6xl">
        <SubpageHeader
          icon={Mountain}
          title="山野徒步"
          subtitle="一起走过的山峰与古道，都记在这张清单里"
          tone="sage"
        />

        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-[#5A6670]/10 bg-white/90 p-3.5 shadow-[0_12px_28px_rgba(90,102,112,0.06)] sm:p-4">
            <p className="text-xs font-semibold text-[#74808A]">已走山野</p>
            <p className="mt-1.5 text-[24px] font-bold leading-none text-[#4F7A57] sm:text-[26px]">
              {stats.visitedTotalCount}
              <span className="ml-1 text-xs font-medium text-[#74808A]">
                / {stats.totalCount} 处
              </span>
            </p>
            <p className="mt-2 truncate text-[11px] font-medium text-[#8A959E]">
              山峰 {stats.visitedHikeCount}/{stats.hikeCount} · 古道 {stats.visitedTrailCount}/
              {stats.trailCount}
            </p>
          </div>
          <div className="rounded-2xl border border-[#5A6670]/10 bg-white/90 p-3.5 shadow-[0_12px_28px_rgba(90,102,112,0.06)] sm:p-4">
            <p className="text-xs font-semibold text-[#74808A]">走过省市</p>
            <p className="mt-1.5 text-[24px] font-bold leading-none text-[#4E7B96] sm:text-[26px]">
              {stats.visitedProvinceCount}
              <span className="ml-1 text-xs font-medium text-[#74808A]">
                / {stats.totalProvinceCount} 省
              </span>
            </p>
            <p className="mt-2 truncate text-[11px] font-medium text-[#8A959E]">
              已覆盖 {stats.visitedCityCount} / {stats.totalWildernessCityCount} 个城市
            </p>
          </div>
        </div>

        {status === "unauthorized" && (
          <p className="mt-4 flex flex-wrap items-center gap-x-2 rounded-xl border border-[#E1E5DF] bg-white/75 px-4 py-0.5 text-xs font-medium leading-relaxed text-[#74808A]">
            <span className="inline-flex min-h-11 items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#D9788F]" strokeWidth={1.75} />
              登录后可以同步“已去过”标记。
            </span>
            <Link
              className="inline-flex min-h-11 items-center font-semibold text-[#D9788F] hover:text-[#BA566F]"
              href="/"
            >
              回到密码页
            </Link>
          </p>
        )}

        <section
          aria-label="筛选山野徒步地点"
          className="sticky top-0 z-20 mt-5 rounded-2xl border border-[#5A6670]/10 bg-[#FAFBF7]/94 p-3 shadow-[0_14px_32px_rgba(90,102,112,0.08)] backdrop-blur-xl sm:p-4"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5">
            <div
              className="grid shrink-0 grid-cols-3 rounded-xl bg-[#F3F4EF] p-0.5 sm:w-[228px]"
              role="group"
              aria-label="按类型筛选"
            >
              {(
                [
                  ["all", "全部"],
                  ["hike", "山峰"],
                  ["trail", "古道"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  className={`min-h-11 rounded-[10px] px-2 text-xs font-semibold whitespace-nowrap transition ${
                    kindFilter === key
                      ? "bg-white text-[#3F4B54] shadow-[0_2px_6px_rgba(90,102,112,0.10)]"
                      : "text-[#74808A] hover:text-[#3F4B54]"
                  }`}
                  type="button"
                  onClick={() => {
                    setKindFilter(key);
                    resetProvinceOverrides();
                  }}
                  aria-pressed={kindFilter === key}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#74808A]"
                strokeWidth={1.75}
              />
              <input
                className="h-11 w-full rounded-xl border border-[#E1E5DF] bg-white/85 pl-9 pr-3 text-sm text-[#3F4B54] outline-none transition placeholder:text-[#8A959E] focus:border-[#D9788F] focus:bg-white"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  resetProvinceOverrides();
                }}
                placeholder="搜索山峰、古道、省份或城市"
                aria-label="搜索山野徒步地点"
              />
            </label>
          </div>

          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5">
            <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center sm:gap-2">
              <select
                className="h-11 min-w-0 w-full rounded-xl border border-[#E1E5DF] bg-white/85 px-2.5 text-xs font-medium text-[#3F4B54] outline-none transition focus:border-[#D9788F] focus:bg-white sm:w-[132px] sm:px-3 sm:text-sm"
                value={provinceFilter}
                onChange={(event) => {
                  setProvinceFilter(event.target.value);
                  setCityFilter("all");
                  resetProvinceOverrides();
                }}
                aria-label="按省份筛选"
              >
                <option value="all">全部省份</option>
                {provinces.map((province) => (
                  <option key={province.id} value={province.id}>
                    {province.name}
                  </option>
                ))}
              </select>

              <select
                className="h-11 min-w-0 w-full rounded-xl border border-[#E1E5DF] bg-white/85 px-2.5 text-xs font-medium text-[#3F4B54] outline-none transition focus:border-[#D9788F] focus:bg-white disabled:cursor-not-allowed disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C] sm:w-[132px] sm:px-3 sm:text-sm"
                value={effectiveCityFilter}
                disabled={provinceFilter === "all"}
                onChange={(event) => {
                  setCityFilter(event.target.value);
                  resetProvinceOverrides();
                }}
                aria-label="按城市筛选"
              >
                {provinceFilter === "all" ? (
                  <option value="all">先选省份</option>
                ) : (
                  <>
                    <option value="all">全部城市</option>
                    {cityOptions.map((city) => (
                      <option key={city.id} value={city.id}>
                        {city.name}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>

            <div className="flex min-w-0 flex-1 items-center gap-2">
              <div
                className="flex shrink-0 rounded-xl bg-[#F3F4EF] p-0.5"
                role="group"
                aria-label="按打卡状态筛选"
              >
                {(
                  [
                    ["all", "全部"],
                    ["todo", "未去过"],
                    ["done", "已去过"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    className={`min-h-11 min-w-11 rounded-[10px] px-2.5 text-xs font-semibold whitespace-nowrap transition sm:px-3 ${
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

              <span
                data-wilderness-count
                className="ml-auto shrink-0 whitespace-nowrap text-xs font-semibold text-[#74808A]"
              >
                {visibleUniqueCount} 处
              </span>
            </div>
          </div>
        </section>

        {sections.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#E1E5DF] bg-white/60 px-6 py-16 text-center">
            <Mountain className="mx-auto h-8 w-8 text-[#8B959C]" strokeWidth={1.5} />
            <p className="mt-3 text-sm font-semibold text-[#5A6670]">没有匹配的山野地点</p>
            <p className="mt-1 text-xs font-medium text-[#74808A]">换个关键词或筛选条件试试</p>
          </div>
        ) : (
          <>
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-[#3F4B54]">按省市整理</p>
              <button
                className="min-h-11 rounded-lg px-3 text-xs font-semibold text-[#4E7B96] transition hover:bg-white/75 hover:text-[#3F4B54]"
                type="button"
                onClick={toggleAll}
              >
                {allOpen ? "收起全部" : "展开全部"}
              </button>
            </div>

            <div className="mt-2 space-y-3">
              {sections.map(({ province, cityGroups, itemCount, cityCount, doneCount }) => {
                const open = isProvinceOpen(province.id);

                return (
                  <section
                    key={province.id}
                    data-province-section={province.id}
                    className="overflow-hidden rounded-2xl border border-[#5A6670]/10 bg-white/90 shadow-[0_10px_26px_rgba(90,102,112,0.045)]"
                  >
                    <button
                      className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-[#FAFBF7]/80"
                      type="button"
                      onClick={() => toggleProvince(province.id)}
                      aria-expanded={open}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-base font-semibold text-[#3F4B54]">
                          {province.name}
                        </span>
                        {doneCount > 0 && (
                          <span className="shrink-0 rounded-full border border-[#C5DFC0] bg-[#EAF3E7] px-2 py-0.5 text-[10px] font-semibold text-[#4F7A57]">
                            已走 {doneCount}
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-xs font-medium text-[#74808A]">
                        <span className="whitespace-nowrap">
                          {itemCount} 处{cityCount > 0 ? ` · ${cityCount} 市` : ""}
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#8A959E] transition-transform ${
                            open ? "" : "-rotate-90"
                          }`}
                          strokeWidth={1.75}
                        />
                      </span>
                    </button>

                    {open && (
                      <div className="space-y-4 border-t border-[#5A6670]/8 px-3.5 py-3.5 sm:px-4">
                        {cityGroups.map((cityGroup) => (
                          <div key={`${province.id}-${cityGroup.cityId}`}>
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                  cityGroup.isCrossProvinceGroup ? "bg-[#9A6B42]" : "bg-[#4F7A57]/75"
                                }`}
                                aria-hidden="true"
                              />
                              <h3 className="shrink-0 text-[13px] font-bold text-[#3F4B54]">
                                {cityGroup.cityName}
                              </h3>
                              <span className="shrink-0 text-[11px] font-medium text-[#8A959E]">
                                {cityGroup.items.length} 处
                              </span>
                              <span
                                className="h-px flex-1 bg-[#E1E5DF]/85"
                                aria-hidden="true"
                              />
                            </div>

                            <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                              {cityGroup.items.map((item) => {
                                const lit = litCityIds.has(item.id);
                                const href = `/province/${province.id}?city=${encodeURIComponent(item.id)}`;

                                if (item.kind === "trail") {
                                  return (
                                    <Link
                                      key={`${province.id}-${item.id}`}
                                      href={href}
                                      className={`group flex min-h-[68px] items-center gap-3 rounded-xl border p-3 transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(90,102,112,0.08)] ${
                                        lit
                                          ? "border-[#E5D2BC] bg-[#FBF6F0]"
                                          : "border-[#5A6670]/10 bg-white/85 hover:border-[#E5D2BC]"
                                      }`}
                                    >
                                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#E5D2BC] bg-[#F7EFE6] text-[#9A6B42]">
                                        <Route className="h-5 w-5" strokeWidth={1.75} />
                                      </span>
                                      <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-semibold text-[#3F4B54]">
                                          {item.name}
                                        </span>
                                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                                          <span className="shrink-0 rounded-full border border-[#E5D2BC] bg-[#F7EFE6] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#9A6B42]">
                                            古道
                                          </span>
                                          {item.crossLabel && (
                                            <span className="shrink-0 rounded-full border border-[#E1E5DF] bg-[#F3F4EF] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#74808A]">
                                              {item.crossLabel}
                                            </span>
                                          )}
                                          <span className="truncate text-[11px] font-medium text-[#74808A]">
                                            约 {item.lengthKm} km · {item.difficulty}
                                          </span>
                                        </span>
                                      </span>
                                      <span
                                        className={`shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-semibold ${
                                          lit
                                            ? "bg-[#EAF3E7] text-[#4F7A57]"
                                            : "bg-[#F3F4EF] text-[#74808A]"
                                        }`}
                                      >
                                        {lit ? "已去过" : "未去过"}
                                      </span>
                                    </Link>
                                  );
                                }

                                const themeKey = item.theme ?? "alpine";

                                return (
                                  <Link
                                    key={`${province.id}-${item.id}`}
                                    href={href}
                                    className={`group flex min-h-[68px] items-center gap-3 rounded-xl border p-3 transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(90,102,112,0.08)] ${
                                      lit
                                        ? "border-[#C5DFC0] bg-[#F7FBF4]"
                                        : "border-[#5A6670]/10 bg-white/85 hover:border-[#C5DFC0]"
                                    }`}
                                  >
                                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-[#C5DFC0] bg-[#EAF3E7] text-[#4F7A57]">
                                      <Mountain className="h-5 w-5" strokeWidth={1.75} />
                                    </span>
                                    <span className="min-w-0 flex-1">
                                      <span className="flex items-center gap-1.5">
                                        <span className="truncate text-sm font-semibold text-[#3F4B54]">
                                          {item.name}
                                        </span>
                                        <span className="shrink-0 rounded-full border border-[#C5DFC0]/80 bg-[#EAF3E7] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#4F7A57]">
                                          {hikingThemeLabels[themeKey]}
                                        </span>
                                      </span>
                                      <span className="mt-1 block truncate text-[11px] font-medium text-[#74808A]">
                                        {item.elevation
                                          ? `海拔 ${item.elevation.toLocaleString("zh-CN")} m · `
                                          : ""}
                                        {item.landmark}
                                      </span>
                                    </span>
                                    <span
                                      className={`shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-[11px] font-semibold ${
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
                          </div>
                        ))}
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
