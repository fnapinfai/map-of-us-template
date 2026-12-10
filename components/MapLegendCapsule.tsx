"use client";

import { useMemo, useState } from "react";
import { ChevronUp, Heart } from "lucide-react";
import { cities } from "@/data/cities";
import { getLitCityIds, getLitProvinceIds } from "@/data/progress";
import { TOTAL_PROVINCES } from "@/data/provinces";
import { getWildernessStats } from "@/data/trails";
import { useMemories } from "@/lib/client/memoriesStore";

export default function MapLegendCapsule() {
  const { memories } = useMemories();
  const [open, setOpen] = useState(false);

  const stats = useMemo(() => {
    const litCityIds = getLitCityIds(memories);
    const litProvinceIds = getLitProvinceIds(litCityIds);
    const wilderness = getWildernessStats(litCityIds);
    const litAdminCities = cities.filter(
      (city) => city.kind !== "hike" && litCityIds.has(city.id),
    ).length;

    return {
      provinces: litProvinceIds.size,
      cities: litAdminCities,
      wilderness: wilderness.visitedTotalCount,
    };
  }, [memories]);

  return (
    <div className="relative flex flex-col items-start">
      {open && (
        <div
          id="map-legend-panel"
          className="absolute bottom-full left-0 mb-2 w-[216px] rounded-2xl border border-[#5A6670]/10 bg-white/95 p-4 shadow-[0_16px_40px_rgba(90,102,112,0.16)] backdrop-blur-xl"
        >
          <div className="space-y-2.5 text-[13px] text-[#5A6670]">
            <div className="flex items-center gap-3">
              <span className="h-3.5 w-3.5 rounded-[3px] border border-[#DE8FA2] bg-[#F5D5DC]" />
              <span>已点亮</span>
            </div>
            <div className="flex items-center gap-3">
              <span className="h-3.5 w-3.5 rounded-[3px] border border-[#CFD6D2] bg-[#E5E9E6]" />
              <span>未点亮</span>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-[1.3fr_1fr_1fr] divide-x divide-[#CFD6D2]/60 border-t border-[#CFD6D2]/60 pt-3 text-center">
            <div className="whitespace-nowrap px-1">
              <span className="text-[11px] text-[#8A959E]">省份 </span>
              <strong className="text-[13px] font-semibold text-[#3F4B54]">
                {stats.provinces}/{TOTAL_PROVINCES}
              </strong>
            </div>
            <div className="whitespace-nowrap px-1">
              <span className="text-[11px] text-[#8A959E]">城市 </span>
              <strong className="text-[13px] font-semibold text-[#3F4B54]">{stats.cities}</strong>
            </div>
            <div className="whitespace-nowrap px-1">
              <span className="text-[11px] text-[#8A959E]">山野 </span>
              <strong className="text-[13px] font-semibold text-[#3F4B54]">
                {stats.wilderness}
              </strong>
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls="map-legend-panel"
        className="tap-feedback flex min-h-11 items-center gap-2 rounded-full border border-[#D8DDD8]/80 bg-[#FAFBF7]/90 px-4 py-2.5 text-xs font-semibold text-[#5A6670] shadow-[0_10px_28px_rgba(90,102,112,0.12)] backdrop-blur-xl transition hover:border-[#F5DCE0]"
      >
        <Heart className="h-3.5 w-3.5 fill-[#F5D5DC] text-[#DE8FA2]" />
        已点亮 {stats.provinces} / {TOTAL_PROVINCES} 省份
        <ChevronUp
          className={`h-3.5 w-3.5 text-[#8A959E] transition-transform ${
            open ? "" : "rotate-180"
          }`}
        />
      </button>
    </div>
  );
}
