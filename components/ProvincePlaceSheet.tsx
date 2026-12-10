"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Mountain, Route, Search, X } from "lucide-react";
import type { City } from "@/data/cities";
import type { AncientTrail, ProvinceWildernessCitySummary } from "@/data/trails";

export type PlaceFilter = "all" | "city" | "hike" | "trail";
export type VisitFilter = "all" | "lit" | "unlit";

export type ProvincePlace =
  | (City & { placeKind: "city" | "hike" })
  | (AncientTrail & {
      placeKind: "trail";
      nameEn: string;
      landmark: string;
      sprite: string;
    });

export type PlaceGroup = {
  key: string;
  label: string | null;
  places: ProvincePlace[];
};

export function PlaceRow({
  place,
  lit,
  onSelect,
}: Readonly<{ place: ProvincePlace; lit: boolean; onSelect: () => void }>) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex min-h-12 w-full items-center justify-between gap-3 border-b border-[#E1E5DF]/70 py-2 text-left transition hover:bg-[#F3F4EF]/70"
    >
      <span className="flex min-w-0 items-center gap-2.5">
        {place.placeKind === "trail" ? (
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#E5D2BC] bg-[#F7EFE6] text-[#9A6B42]">
            <Route className="h-4 w-4" strokeWidth={1.75} />
          </span>
        ) : place.placeKind === "hike" ? (
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-[#C5DFC0] bg-[#EAF3E7] text-[#4F7A57]">
            <Mountain className="h-4 w-4" strokeWidth={1.75} />
          </span>
        ) : (
          <span className="grid h-8 w-8 shrink-0 place-items-center">
            <span
              className={`h-2.5 w-2.5 rounded-full border-2 border-[#FAFBF7] ${
                lit ? "bg-[#DE8FA2]" : "bg-[#CFD6D2]"
              }`}
            />
          </span>
        )}
        <span className="min-w-0">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-semibold text-[#3F4B54]">{place.name}</span>
            {place.placeKind === "trail" && place.crossLabel && (
              <span className="shrink-0 rounded-full border border-[#E1E5DF] bg-[#F3F4EF] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#74808A]">
                {place.crossLabel}
              </span>
            )}
          </span>
          {place.placeKind === "trail" ? (
            <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#74808A]">
              <span className="shrink-0 rounded-full border border-[#E5D2BC] bg-[#F7EFE6] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#9A6B42]">
                古道
              </span>
              <span className="truncate">
                约 {place.lengthKm} km · {place.difficulty}
              </span>
            </span>
          ) : (
            <span className="block truncate text-[11px] text-[#8A959E]">{place.landmark}</span>
          )}
        </span>
      </span>
      <span
        className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold ${
          lit
            ? place.placeKind === "city"
              ? "bg-[#F5D5DC] text-[#B76A7B]"
              : "bg-[#EAF3E7] text-[#4F7A57]"
            : "bg-[#F3F4EF] text-[#8A959E]"
        }`}
      >
        {lit ? "已去过" : "未去过"}
      </span>
    </button>
  );
}

export function PlaceFilters({
  filter,
  onFilterChange,
  visitFilter,
  onVisitFilterChange,
  cityFilter,
  onCityFilterChange,
  cityOptions,
  query,
  onQueryChange,
  provinceName,
}: Readonly<{
  filter: PlaceFilter;
  onFilterChange: (next: PlaceFilter) => void;
  visitFilter: VisitFilter;
  onVisitFilterChange: (next: VisitFilter) => void;
  cityFilter: string;
  onCityFilterChange: (next: string) => void;
  cityOptions: readonly ProvinceWildernessCitySummary[];
  query: string;
  onQueryChange: (next: string) => void;
  provinceName: string;
}>) {
  const showCityStrip = cityOptions.length >= 2;

  return (
    <div className="min-w-0">
      <div
        className="grid grid-cols-4 rounded-xl bg-[#F3F4EF] p-1"
        role="group"
        aria-label="按地点类型筛选"
      >
        {(
          [
            ["all", "全部"],
            ["city", "城市"],
            ["hike", "山峰"],
            ["trail", "古道"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            className={`min-h-11 rounded-lg px-1 text-xs font-semibold whitespace-nowrap transition ${
              filter === key
                ? "bg-white text-[#3F4B54] shadow-[0_2px_6px_rgba(90,102,112,0.10)]"
                : "text-[#74808A] hover:text-[#3F4B54]"
            }`}
            type="button"
            onClick={() => onFilterChange(key)}
            aria-pressed={filter === key}
          >
            {label}
          </button>
        ))}
      </div>

      <label className="mt-2.5 flex min-h-11 items-center gap-2 rounded-xl border border-[#E1E5DF] bg-white px-3 transition focus-within:border-[#DE8FA2]">
        <Search className="h-4 w-4 shrink-0 text-[#8A959E]" strokeWidth={1.75} />
        <input
          className="h-11 min-w-0 flex-1 bg-transparent text-sm text-[#3F4B54] placeholder:text-[#8A959E] outline-none"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="搜索城市、山峰或古道"
          aria-label={`搜索${provinceName}地点`}
        />
      </label>

      {showCityStrip && (
        <div
          data-city-filter-strip
          className="no-scrollbar mt-1.5 flex min-w-0 max-w-full items-center gap-1.5 overflow-x-auto overscroll-x-contain"
          role="group"
          aria-label={`按${provinceName}城市筛选`}
        >
          <button
            type="button"
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center"
            onClick={() => onCityFilterChange("all")}
            aria-pressed={cityFilter === "all"}
          >
            <span
              className={`rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                cityFilter === "all"
                  ? "bg-[#3F4B54] text-white"
                  : "bg-[#F3F4EF] text-[#5A6670] hover:text-[#3F4B54]"
              }`}
            >
              全部城市
            </span>
          </button>
          {cityOptions.map((city) => {
            const active = cityFilter === city.cityId;

            return (
              <button
                key={city.cityId}
                type="button"
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center"
                onClick={() => onCityFilterChange(city.cityId)}
                aria-pressed={active}
              >
                <span
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? "bg-[#3F4B54] text-white"
                      : "bg-[#F3F4EF] text-[#5A6670] hover:text-[#3F4B54]"
                  }`}
                >
                  {city.cityName}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-1.5 flex items-center gap-2">
        {(
          [
            ["all", "全部"],
            ["lit", "已去过"],
            ["unlit", "未去过"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            className={`min-h-11 min-w-11 rounded-full px-3.5 text-xs font-semibold whitespace-nowrap transition ${
              visitFilter === key
                ? "bg-[#3F4B54] text-white"
                : "bg-[#F3F4EF] text-[#74808A] hover:text-[#3F4B54]"
            }`}
            type="button"
            onClick={() => onVisitFilterChange(key)}
            aria-pressed={visitFilter === key}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function ProvincePlaceSheet({
  open,
  provinceName,
  total,
  resultCount,
  groups,
  litCityIds,
  filter,
  onFilterChange,
  visitFilter,
  onVisitFilterChange,
  cityFilter,
  onCityFilterChange,
  cityOptions,
  query,
  onQueryChange,
  onClose,
  onSelectPlace,
}: Readonly<{
  open: boolean;
  provinceName: string;
  total: number;
  resultCount: number;
  groups: PlaceGroup[];
  litCityIds: Set<string>;
  filter: PlaceFilter;
  onFilterChange: (next: PlaceFilter) => void;
  visitFilter: VisitFilter;
  onVisitFilterChange: (next: VisitFilter) => void;
  cityFilter: string;
  onCityFilterChange: (next: string) => void;
  cityOptions: readonly ProvinceWildernessCitySummary[];
  query: string;
  onQueryChange: (next: string) => void;
  onClose: () => void;
  onSelectPlace: (placeId: string, lit: boolean) => void;
}>) {
  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`${provinceName}地点列表`}
        >
          <motion.button
            type="button"
            aria-label="关闭地点列表"
            className="absolute inset-0 bg-[#344451]/28 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            className="absolute inset-x-0 bottom-0 flex max-h-[76dvh] min-w-0 flex-col overflow-hidden rounded-t-3xl border-t border-[#D8DDD8] bg-[#FAFBF7] pb-[calc(var(--safe-bottom)_+_0.75rem)] shadow-[0_-18px_48px_rgba(90,102,112,0.18)]"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", stiffness: 320, damping: 34 }}
          >
            <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-[#D8DDD8]" aria-hidden="true" />
            <div className="flex items-center justify-between gap-3 px-5 pt-2">
              <div className="min-w-0">
                <p className="text-base font-semibold text-[#3F4B54]">本省地点</p>
                <p className="mt-0.5 text-xs text-[#8A959E]">
                  {resultCount} / {total} 处 · {provinceName}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭地点列表"
                className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#74808A] transition hover:bg-[#F3F4EF]"
              >
                <X className="h-5 w-5" strokeWidth={1.75} />
              </button>
            </div>
            <div className="min-w-0 px-5 pt-2">
              <PlaceFilters
                filter={filter}
                onFilterChange={onFilterChange}
                visitFilter={visitFilter}
                onVisitFilterChange={onVisitFilterChange}
                cityFilter={cityFilter}
                onCityFilterChange={onCityFilterChange}
                cityOptions={cityOptions}
                query={query}
                onQueryChange={onQueryChange}
                provinceName={provinceName}
              />
            </div>
            <div className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-2">
              {groups.map((group) => (
                <div key={group.key}>
                  {group.label && (
                    <p className="sticky top-0 z-10 bg-[#FAFBF7] py-1.5 text-[11px] font-semibold tracking-wide text-[#8A959E]">
                      {group.label} · {group.places.length}
                    </p>
                  )}
                  {group.places.map((place) => (
                    <PlaceRow
                      key={place.id}
                      place={place}
                      lit={litCityIds.has(place.id)}
                      onSelect={() => onSelectPlace(place.id, litCityIds.has(place.id))}
                    />
                  ))}
                </div>
              ))}
              {resultCount === 0 && (
                <p className="py-8 text-center text-sm text-[#8A959E]">没有匹配的地点</p>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
