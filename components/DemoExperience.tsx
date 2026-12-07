"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Camera,
  ChevronUp,
  Heart,
  LockKeyhole,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { cities } from "@/data/cities";
import { getLitCityIds, getLitProvinceIds, type LocalMemoryStore } from "@/data/progress";
import { provinces, TOTAL_PROVINCES } from "@/data/provinces";
import { SouthChinaSeaInset } from "@/components/ChinaMap";
import { useMapGestures } from "@/lib/client/useMapGestures";
import type { MapPath } from "@/lib/mapTypes";

const colors = {
  cream: "#FAFBF7",
  dim: "#E5E9E6",
  line: "#CFD6D2",
  ink: "#5A6670",
  sakura: "#F5D5DC",
  bloom: "#DE8FA2",
  rose: "#D9788F",
  sky: "#A8C8DC",
};

const demoMemories: LocalMemoryStore = {
  zhengzhou: [
    {
      id: "demo-zhengzhou",
      cityId: "zhengzhou",
      city: "郑州",
      cityEn: "Zhengzhou",
      date: "2025.12.23",
      image: "",
      photos: [],
      text: "第一次把这座城点亮，路线从这里开始。",
    },
  ],
  hangzhou: [
    {
      id: "demo-hangzhou",
      cityId: "hangzhou",
      city: "杭州",
      cityEn: "Hangzhou",
      date: "2026.03.18",
      image: "",
      photos: [],
      text: "湖边、晚风和一条可以放进地图的路线。",
    },
  ],
  shanghai: [
    {
      id: "demo-shanghai",
      cityId: "shanghai",
      city: "上海",
      cityEn: "Shanghai",
      date: "2026.04.05",
      image: "",
      photos: [],
      text: "夜景亮起来的时候，地图也多了一枚小小的光。",
    },
  ],
  hongkong: [
    {
      id: "demo-hongkong",
      cityId: "hongkong",
      city: "香港",
      cityEn: "Hong Kong",
      date: "2026.05.02",
      image: "",
      photos: [],
      text: "录屏时可以展示日期和城市回忆如何联动。",
    },
  ],
};

const featuredCityIds = ["zhengzhou", "hangzhou", "shanghai", "hongkong"] as const;
const provinceById = new Map(provinces.map((province) => [province.id, province]));
const easyTapProvinceIds = new Set(["hongkong", "macau"]);
const maxZoom = 4;
const minZoom = 1;

type DemoStats = { provinces: number; cities: number; hikes: number };

const subscribeTouch = (callback: () => void) => {
  if (typeof window === "undefined") return () => {};

  const query = window.matchMedia("(pointer: coarse)");
  query.addEventListener("change", callback);

  return () => query.removeEventListener("change", callback);
};

const getTouchSnapshot = () =>
  typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

const getServerTouchSnapshot = () => false;

const isCompactViewport = () =>
  typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches;

function PixelHeart({ className = "h-10 w-10" }: Readonly<{ className?: string }>) {
  return (
    <svg className={`pixelated ${className}`} viewBox="0 0 22 22" aria-hidden="true">
      <path
        d="M5 3h4v2h2V3h4v2h2v6h-2v2h-2v2h-2v2H9v-2H7v-2H5v-2H3V5h2z"
        fill="#F5D5DC"
      />
      <path
        d="M5 3h4v2H5v6H3V5h2zm10 0v2h2v6h-2V5h-4V3zm0 8v2h-2v2h-2v2H9v-2H7v-2H5v-2h2v2h2v2h2v-2h2v-2z"
        fill="#DE8FA2"
      />
      <path d="M7 5h2v2H7zm8 2h-2V5h2z" fill="#FAFBF7" />
    </svg>
  );
}

function DemoPhotoPlaceholder({ city }: Readonly<{ city?: string }>) {
  return (
    <div className="relative grid h-full w-full place-items-center overflow-hidden bg-[#F3F4EF]">
      <div
        className="absolute inset-0 opacity-60"
        style={{
          backgroundImage:
            "linear-gradient(90deg, rgba(255,255,255,.6) 1px, transparent 1px), linear-gradient(0deg, rgba(255,255,255,.6) 1px, transparent 1px)",
          backgroundSize: "16px 16px",
        }}
        aria-hidden="true"
      />
      <div className="relative grid h-14 w-14 place-items-center rounded-xl border border-[#E1E5DF] bg-white text-[#A8C8DC] shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
        <Camera className="h-6 w-6" strokeWidth={1.75} />
      </div>
      <p className="absolute bottom-2.5 text-[11px] font-medium text-[#8A959E]">
        {city ? `${city} · 演示占位` : "演示占位"}
      </p>
    </div>
  );
}

function LegendSwatches() {
  return (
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
  );
}

function LegendMetrics({ stats }: Readonly<{ stats: DemoStats }>) {
  return (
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
        <span className="text-[11px] text-[#8A959E]">山峰 </span>
        <strong className="text-[13px] font-semibold text-[#3F4B54]">{stats.hikes}</strong>
      </div>
    </div>
  );
}

function DemoLegendCapsule({
  stats,
  hidden,
}: Readonly<{ stats: DemoStats; hidden: boolean }>) {
  const [open, setOpen] = useState(false);

  return (
    <div
      className={`relative flex flex-col items-start transition-opacity duration-200 ${
        hidden ? "pointer-events-none opacity-0" : "opacity-100"
      }`}
    >
      {open && (
        <div
          id="demo-legend-panel"
          className="absolute bottom-full left-0 mb-2 w-[216px] rounded-2xl border border-[#5A6670]/10 bg-white/95 p-4 shadow-[0_16px_40px_rgba(90,102,112,0.16)] backdrop-blur-xl"
        >
          <LegendSwatches />
          <LegendMetrics stats={stats} />
        </div>
      )}
      <button
        className="tap-feedback flex min-h-11 items-center gap-2 rounded-full border border-[#D8DDD8]/80 bg-[#FAFBF7]/90 px-4 py-2.5 text-xs font-semibold text-[#5A6670] shadow-[0_10px_28px_rgba(90,102,112,0.12)] backdrop-blur-xl transition hover:border-[#F5D5DC]"
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls="demo-legend-panel"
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

function DemoLegendCard({ stats }: Readonly<{ stats: DemoStats }>) {
  return (
    <div
      data-demo-legend-card="true"
      className="w-[208px] rounded-2xl border border-[#5A6670]/10 bg-white/92 p-4 shadow-[0_12px_30px_rgba(90,102,112,0.12)] backdrop-blur-xl"
    >
      <LegendSwatches />
      <LegendMetrics stats={stats} />
    </div>
  );
}

function DemoMap({
  mapPaths,
  selectedProvinceId,
  onSelectProvince,
  mobileInsetPath,
  desktopInsetPath,
}: Readonly<{
  mapPaths: MapPath[];
  selectedProvinceId: string;
  onSelectProvince: (provinceId: string) => void;
  mobileInsetPath: string;
  desktopInsetPath: string;
}>) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const isTouch = useSyncExternalStore(subscribeTouch, getTouchSnapshot, getServerTouchSnapshot);
  const lastPointerTypeRef = useRef<string | null>(null);
  const touchBootstrappedRef = useRef(false);
  const width = 1100;
  const height = 860;
  const litCityIds = useMemo(() => getLitCityIds(demoMemories), []);
  const litProvinceIds = useMemo(() => getLitProvinceIds(litCityIds), [litCityIds]);
  const gestures = useMapGestures({
    minScale: minZoom,
    maxScale: maxZoom,
    defaultScale: isTouch ? 1.28 : 1,
    doubleTapScale: 2.1,
    onDoubleTap: () => setPreviewId(null),
  });
  const { transform, isGesturing, canReset, handlers, stageRef, reset } = gestures;

  useEffect(() => {
    if (!isTouch || touchBootstrappedRef.current) return;

    touchBootstrappedRef.current = true;
    reset();
  }, [isTouch, reset]);

  const stats = useMemo<DemoStats>(() => {
    const litCities = cities.filter((city) => litCityIds.has(city.id));

    return {
      provinces: litProvinceIds.size,
      cities: litCities.filter((city) => city.kind !== "hike").length,
      hikes: litCities.filter((city) => city.kind === "hike").length,
    };
  }, [litCityIds, litProvinceIds]);

  const paths = useMemo(
    () =>
      mapPaths.map((path) => ({
        ...path,
        province: provinceById.get(path.id),
        lit: litProvinceIds.has(path.id),
      })),
    [litProvinceIds, mapPaths],
  );

  const hoveredPath = paths.find((path) => path.id === hoveredId);
  const previewProvince = previewId ? provinceById.get(previewId) : null;
  const previewData = useMemo(() => {
    if (!previewId) return null;

    const provinceCities = cities.filter((city) => city.provinceId === previewId);
    const litCities = provinceCities.filter(
      (city) => (demoMemories[city.id]?.length ?? 0) > 0,
    );
    const memories = litCities.flatMap((city) => demoMemories[city.id] ?? []);

    return {
      cities: litCities.filter((city) => city.kind !== "hike").length,
      hikes: litCities.filter((city) => city.kind === "hike").length,
      memories,
    };
  }, [previewId]);

  const handleProvinceClick = (id: string, event: React.MouseEvent) => {
    event.stopPropagation();

    const moved = gestures.consumeMoved();

    if (gestures.suppressTapRef.current || moved) return;

    onSelectProvince(id);

    if (lastPointerTypeRef.current === "touch" && isCompactViewport()) {
      setPreviewId(id);
    }
  };

  const handleStageClick = (event: React.MouseEvent) => {
    const target = event.target as HTMLElement;

    if (target.closest("button, a, input, text")) return;

    setPreviewId(null);
  };

  return (
    <div
      ref={stageRef}
      data-map-stage="demo"
      className="relative h-full w-full touch-none overflow-hidden"
      onPointerDown={(event) => {
        lastPointerTypeRef.current = event.pointerType;
        handlers.onPointerDown(event);
      }}
      onPointerMove={handlers.onPointerMove}
      onPointerUp={handlers.onPointerUp}
      onPointerCancel={handlers.onPointerCancel}
      onClick={handleStageClick}
    >
      <div className="absolute right-3 top-3 z-20 flex flex-col gap-2">
        <button
          className="tap-feedback grid h-11 w-11 place-items-center rounded-full border border-[#D8DDD8]/85 bg-[#FAFBF7]/88 text-[#5A6670] shadow-[0_10px_24px_rgba(90,102,112,0.12)] backdrop-blur transition disabled:opacity-35"
          type="button"
          onClick={() => gestures.zoomIn()}
          disabled={transform.scale >= maxZoom}
          aria-label="放大演示地图"
        >
          <Plus className="h-5 w-5" strokeWidth={1.75} />
        </button>
        <button
          className="tap-feedback grid h-11 w-11 place-items-center rounded-full border border-[#D8DDD8]/85 bg-[#FAFBF7]/88 text-[#5A6670] shadow-[0_10px_24px_rgba(90,102,112,0.12)] backdrop-blur transition disabled:opacity-35"
          type="button"
          onClick={() => gestures.zoomOut()}
          disabled={transform.scale <= minZoom}
          aria-label="缩小演示地图"
        >
          <Minus className="h-5 w-5" strokeWidth={1.75} />
        </button>
        {canReset && (
          <button
            className="tap-feedback grid h-11 w-11 place-items-center rounded-full border border-[#D8DDD8]/85 bg-[#FAFBF7]/88 text-[#5A6670] shadow-[0_10px_24px_rgba(90,102,112,0.12)] backdrop-blur transition"
            type="button"
            onClick={gestures.reset}
            aria-label="重置演示地图缩放"
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
          </button>
        )}
      </div>

      <div className="h-full w-full -translate-y-4 lg:translate-y-0">
        <div
          className={`map-gesture-layer h-full w-full ${
            isGesturing ? "" : "transition-transform duration-300 ease-out"
          }`}
          style={{
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
          }}
        >
          <svg
            className="h-full w-full overflow-visible drop-shadow-[0_6px_18px_rgba(90,102,112,0.10)]"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label="只读演示中国地图"
          >
            <defs>
              <filter id="demoVisitedGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="4" result="blur" />
                <feFlood floodColor={colors.bloom} floodOpacity="0.42" />
                <feComposite in2="blur" operator="in" />
                <feMerge>
                  <feMergeNode />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <pattern id="demoSoftPixelTexture" width="8" height="8" patternUnits="userSpaceOnUse">
                <path d="M0 0h2v2H0z" fill={colors.cream} opacity="0.26" />
                <path d="M5 5h1.5v1.5H5z" fill={colors.sky} opacity="0.08" />
              </pattern>
            </defs>

            <g shapeRendering="geometricPrecision">
              {paths.map((path) => (
                <path
                  key={`${path.id}-glow`}
                  d={path.d}
                  fill="none"
                  stroke={path.lit ? colors.bloom : "transparent"}
                  strokeWidth={path.lit ? 10 : 0}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={path.lit ? 0.18 : 0}
                  filter={path.lit ? "url(#demoVisitedGlow)" : undefined}
                  pointerEvents="none"
                />
              ))}

              {paths.map((path) => {
                const isHovered = hoveredId === path.id;
                const isSelected = selectedProvinceId === path.id;

                return (
                  <path
                    key={path.id}
                    d={path.d}
                    data-province-id={path.id}
                    data-cx={path.x}
                    data-cy={path.y}
                    data-lit={path.lit ? "true" : "false"}
                    data-selected={isSelected ? "true" : "false"}
                    fill={path.lit ? colors.sakura : colors.dim}
                    fillOpacity={1}
                    stroke={isSelected ? colors.rose : path.lit ? colors.bloom : colors.line}
                    strokeOpacity={1}
                    strokeWidth={isSelected ? 3 : path.lit ? 2.2 : 1.25}
                    strokeLinejoin="round"
                    className="cursor-pointer transition-[fill,stroke,stroke-width] duration-300"
                    filter={path.lit || isHovered ? "url(#demoVisitedGlow)" : undefined}
                    onMouseEnter={() => setHoveredId(path.id)}
                    onMouseLeave={() =>
                      setHoveredId((current) => (current === path.id ? null : current))
                    }
                    onClick={(event) => handleProvinceClick(path.id, event)}
                  />
                );
              })}

              {paths
                .filter((path) => easyTapProvinceIds.has(path.id))
                .map((path) => (
                  <g key={`${path.id}-easy-tap`}>
                    <circle
                      cx={path.x}
                      cy={path.y}
                      r={path.id === "macau" ? 18 : 24}
                      fill={colors.sakura}
                      fillOpacity={hoveredId === path.id ? 0.22 : 0.08}
                      stroke={colors.bloom}
                      strokeOpacity={hoveredId === path.id ? 0.5 : 0.18}
                      strokeWidth="1.5"
                      className="cursor-pointer transition-all duration-300"
                      onMouseEnter={() => setHoveredId(path.id)}
                      onMouseLeave={() =>
                        setHoveredId((current) => (current === path.id ? null : current))
                      }
                      onClick={(event) => handleProvinceClick(path.id, event)}
                    />
                    <circle
                      cx={path.x}
                      cy={path.y}
                      r="3.5"
                      fill={colors.bloom}
                      opacity="0.55"
                      pointerEvents="none"
                    />
                  </g>
                ))}

              {isTouch &&
                paths
                  .filter((path) => easyTapProvinceIds.has(path.id))
                  .map((path) => (
                    <circle
                      key={`${path.id}-touch-target`}
                      cx={path.x}
                      cy={path.y}
                      r={path.id === "macau" ? 50 : 56}
                      fill="transparent"
                      pointerEvents="all"
                      className="cursor-pointer"
                      onClick={(event) => handleProvinceClick(path.id, event)}
                    />
                  ))}

              {paths.map((path) =>
                path.lit ? (
                  <path
                    key={`${path.id}-inner`}
                    d={path.d}
                    fill="url(#demoSoftPixelTexture)"
                    stroke={colors.cream}
                    strokeOpacity="0.9"
                    strokeWidth="1"
                    pointerEvents="none"
                  />
                ) : null,
              )}
            </g>
          </svg>

          {hoveredPath?.province && !isTouch && (
            <div
              className="pointer-events-none absolute rounded-[8px] border border-[#D8DDD8]/80 bg-[#FAFBF7]/90 px-3 py-2 text-sm text-[#5A6670] shadow-[0_10px_30px_rgba(90,102,112,0.12)] backdrop-blur transition-opacity"
              style={{
                left: `${(hoveredPath.x / width) * 100}%`,
                top: `${(hoveredPath.y / height) * 100}%`,
                transform: "translate(14px, -50%)",
              }}
            >
              <span className="mr-2 inline-block h-2 w-2 rounded-sm bg-[#DE8FA2]" />
              {hoveredPath.province.name}
            </div>
          )}
        </div>
      </div>

      <div
        className={`absolute bottom-3 right-3 z-10 transition-opacity duration-200 lg:hidden ${
          previewId ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      >
        {mobileInsetPath ? (
          <SouthChinaSeaInset height={118} path={mobileInsetPath} width={84} />
        ) : null}
      </div>

      <div className="absolute bottom-2 left-3 z-20 lg:hidden">
        <DemoLegendCapsule hidden={Boolean(previewId)} stats={stats} />
      </div>

      <div className="absolute bottom-6 left-6 z-20 hidden flex-col items-start gap-3 lg:flex">
        {desktopInsetPath ? <SouthChinaSeaInset path={desktopInsetPath} /> : null}
        <DemoLegendCard stats={stats} />
      </div>

      {previewProvince && previewData && (
        <div
          className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] z-40 lg:hidden"
          role="dialog"
          aria-label={`${previewProvince.name}预览`}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="max-h-[62dvh] overflow-y-auto rounded-2xl border border-[#5A6670]/10 bg-white/95 p-4 shadow-[0_18px_48px_rgba(90,102,112,0.2)] backdrop-blur-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-lg font-semibold text-[#3F4B54]">{previewProvince.name}</p>
                <p className="mt-1 text-xs font-semibold text-[#74808A]">
                  演示数据 · 已点亮 {previewData.cities} 个城市 · {previewData.hikes} 座山峰
                </p>
              </div>
              <button
                className="tap-feedback grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#74808A] transition hover:bg-[#F3F4EF]"
                type="button"
                onClick={() => setPreviewId(null)}
                aria-label="关闭省份预览"
              >
                <X className="h-5 w-5" strokeWidth={1.75} />
              </button>
            </div>

            {previewData.memories.length > 0 ? (
              <div className="mt-3 space-y-2">
                {previewData.memories.map((memory) => (
                  <div
                    className="flex items-center gap-3 rounded-xl border border-[#E1E5DF] bg-[#FAFBF7] p-2.5"
                    key={memory.id}
                  >
                    <div className="grid h-14 w-14 shrink-0 place-items-center rounded-lg border border-[#E1E5DF] bg-[#F3F4EF] text-[#A8C8DC]">
                      <Camera className="h-5 w-5" strokeWidth={1.75} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#3F4B54]">
                        {memory.city}
                        <span className="ml-2 text-xs font-medium text-[#8A959E]">
                          {memory.date}
                        </span>
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-[#5A6670]">
                        {memory.text}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 rounded-xl bg-[#F3F4EF] px-3 py-3 text-xs leading-5 text-[#74808A]">
                这个省份还没有演示回忆，点一点粉色省份看看。
              </p>
            )}

            <button
              className="tap-feedback mt-3 flex min-h-11 w-full items-center justify-center rounded-[10px] bg-[#D9788F] px-4 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(217,120,143,0.28)] transition hover:bg-[#C9647D] active:bg-[#BA566F]"
              type="button"
              onClick={() => setPreviewId(null)}
            >
              收起预览
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function DemoCityPanel({ selectedProvinceId }: Readonly<{ selectedProvinceId: string }>) {
  const selectedProvince = provinceById.get(selectedProvinceId);
  const selectedMemories = useMemo(() => {
    return cities
      .filter(
        (city) =>
          city.provinceId === selectedProvinceId && (demoMemories[city.id]?.length ?? 0) > 0,
      )
      .flatMap((city) => demoMemories[city.id] ?? []);
  }, [selectedProvinceId]);
  const allMemories = useMemo(
    () => featuredCityIds.flatMap((cityId) => demoMemories[cityId] ?? []),
    [],
  );

  return (
    <aside className="z-20 flex h-full w-full max-w-[360px] shrink-0 flex-col border-l border-[#5A6670]/10 bg-[#FAFBF7]/76 px-5 py-6 backdrop-blur-xl max-lg:hidden">
      <div className="rounded-2xl border border-[#5A6670]/10 bg-white/90 p-4 shadow-[0_12px_30px_rgba(90,102,112,0.08)]">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#74808A]">
          <LockKeyhole className="h-4 w-4 text-[#A8C8DC]" strokeWidth={1.75} />
          只读演示
        </div>
        <h2 className="mt-2 text-2xl font-semibold leading-[1.25] text-[#3F4B54]">
          {selectedProvince?.name ?? "演示地图"}
        </h2>
        <p className="mt-2 text-sm leading-6 text-[#5A6670]">
          {selectedMemories.length > 0
            ? "点击地图切换省份，右侧会高亮对应的演示回忆。"
            : "这个省份暂无演示回忆，下面是全部样例。"}
        </p>
      </div>

      <div className="mt-5 grid grid-cols-3 gap-2">
        {[
          [String(allMemories.length), "演示城市"],
          ["0", "真实照片"],
          ["0", "数据写入"],
        ].map(([value, label]) => (
          <div
            className="rounded-2xl border border-[#5A6670]/10 bg-white/90 px-3 py-3 text-center shadow-[0_10px_24px_rgba(90,102,112,0.06)]"
            key={label}
          >
            <p className="text-xl font-semibold text-[#3F4B54]">{value}</p>
            <p className="mt-1 text-[11px] font-medium text-[#74808A]">{label}</p>
          </div>
        ))}
      </div>

      <div className="mt-5 flex items-center justify-between gap-3">
        <p className="text-xs font-semibold text-[#8A959E]">演示回忆</p>
        <p className="text-xs font-medium text-[#8A959E]">{allMemories.length} 条</p>
      </div>

      <div className="mt-2 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        {allMemories.map((memory) => {
          const isHighlighted = selectedMemories.some((item) => item.id === memory.id);

          return (
            <article
              className={`overflow-hidden rounded-2xl border bg-white shadow-[0_10px_24px_rgba(90,102,112,0.07)] transition-colors ${
                isHighlighted ? "border-[#DE8FA2]" : "border-[#5A6670]/10"
              }`}
              key={memory.id}
            >
              <div className="relative aspect-[16/10]">
                <DemoPhotoPlaceholder city={memory.city} />
              </div>
              <div className="p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 truncate text-sm font-semibold text-[#3F4B54]">
                    {memory.city}
                  </p>
                  <span className="shrink-0 text-xs font-medium text-[#8A959E]">
                    {memory.date}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#5A6670]">
                  {memory.text}
                </p>
              </div>
            </article>
          );
        })}
      </div>
    </aside>
  );
}

export default function DemoExperience({
  mapPaths,
  mobileInsetPath,
  desktopInsetPath,
}: Readonly<{
  mapPaths: MapPath[];
  mobileInsetPath: string;
  desktopInsetPath: string;
}>) {
  const [selectedProvinceId, setSelectedProvinceId] = useState("henan");

  return (
    <main className="relative h-[100dvh] max-h-[100dvh] overflow-hidden bg-[#FAFBF7] text-[#5A6670]">
      <div className="map-mist-band" aria-hidden="true" />
      <Image
        className="pointer-events-none absolute left-[12%] top-[10%] w-28 opacity-20 pixelated"
        src="/sprites/decorations/cloud-medium.png"
        alt=""
        width={132}
        height={54}
        priority
        unoptimized
      />
      <Image
        className="pointer-events-none absolute right-[22%] top-[14%] w-32 opacity-20 pixelated"
        src="/sprites/decorations/cloud-large.png"
        alt=""
        width={160}
        height={64}
        priority
        unoptimized
      />

      <div className="relative z-10 flex h-full">
        <section className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden px-4 pb-[calc(var(--safe-bottom)_+_0.75rem)] pt-3 sm:px-9 lg:pb-0 lg:pt-7">
          <header className="relative z-20 flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <PixelHeart />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#74808A]">Map of Us</p>
                <h1 className="text-[24px] font-bold leading-[1.25] tracking-[-0.01em] text-[#3F4B54] sm:text-[28px]">
                  录屏演示
                </h1>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 rounded-full border border-[#D8DDD8]/80 bg-[#FAFBF7]/76 px-3 py-2 text-xs font-semibold text-[#74808A] shadow-[0_10px_26px_rgba(90,102,112,0.08)] backdrop-blur sm:px-4 sm:text-sm">
              <LockKeyhole className="h-4 w-4 text-[#A8C8DC]" strokeWidth={1.75} />
              <span>只读演示</span>
              <span className="hidden sm:inline">· 不保存数据</span>
            </div>
          </header>

          <div className="relative -mx-1 -mt-1 min-h-0 flex-1 sm:mx-0 lg:mt-0">
            <DemoMap
              desktopInsetPath={desktopInsetPath}
              mapPaths={mapPaths}
              mobileInsetPath={mobileInsetPath}
              selectedProvinceId={selectedProvinceId}
              onSelectProvince={setSelectedProvinceId}
            />
          </div>

          <aside className="absolute bottom-7 right-7 z-30 hidden w-[248px] xl:block">
            <div className="rounded-2xl border border-[#5A6670]/10 bg-white/92 p-3 shadow-[0_18px_48px_rgba(90,102,112,0.14)] backdrop-blur-xl">
              <div className="mb-2.5 flex items-center gap-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-[#F5D5DC] bg-[#F5D5DC]/62 text-[#D9788F]">
                  <Camera className="h-4 w-4" strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#3F4B54]">演示相框</p>
                  <p className="truncate text-xs font-medium text-[#74808A]">不连接真实照片</p>
                </div>
              </div>
              <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-[#E1E5DF]">
                <DemoPhotoPlaceholder />
              </div>
            </div>
          </aside>
        </section>

        <DemoCityPanel selectedProvinceId={selectedProvinceId} />
      </div>
    </main>
  );
}
