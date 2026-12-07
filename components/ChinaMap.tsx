"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Minus, Plus, RotateCcw, X } from "lucide-react";
import { cities } from "@/data/cities";
import { getLitCityIds, getLitProvinceIds } from "@/data/progress";
import { useMemories } from "@/lib/client/memoriesStore";
import { useMapGestures } from "@/lib/client/useMapGestures";
import { provinces } from "@/data/provinces";
import type { MapPath } from "@/lib/mapTypes";
import MapLegendCapsule from "@/components/MapLegendCapsule";

interface ChinaMapProps {
  paths: MapPath[];
  width?: number;
  height?: number;
  className?: string;
  fill?: boolean;
  mobileInsetPath?: string;
}

const colors = {
  cream: "#FAFBF7",
  dim: "#E5E9E6",
  line: "#CFD6D2",
  ink: "#5A6670",
  sakura: "#F5D5DC",
  bloom: "#DE8FA2",
  sky: "#A8C8DC",
};

const provinceById = new Map(provinces.map((province) => [province.id, province]));
const easyTapProvinceIds = new Set(["hongkong", "macau"]);
const maxZoom = 4;
const minZoom = 1;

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

// The South China Sea ten-dash line is precomputed on the server at this size.
// The SVG scales to the requested width/height while keeping the label legible.
export function SouthChinaSeaInset({
  path,
  width = 116,
  height = 162,
}: Readonly<{ path: string; width?: number; height?: number }>) {
  if (!path) return null;

  return (
    <div className="w-fit rounded-[8px] border border-[#D8DDD8]/80 bg-[#FAFBF7]/70 p-1 shadow-[0_10px_28px_rgba(90,102,112,0.08)] backdrop-blur">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="南海诸岛"
      >
        <path
          d={path}
          fill={colors.ink}
          fillOpacity="0.55"
          stroke={colors.ink}
          strokeOpacity="0.5"
          strokeWidth="0.8"
        />
        <text
          x={width / 2}
          y={height - 5}
          textAnchor="middle"
          fontSize="9"
          fontWeight="600"
          fill={colors.ink}
          fillOpacity="0.6"
        >
          南海诸岛
        </text>
      </svg>
    </div>
  );
}

export default function ChinaMap({
  paths,
  width = 1100,
  height = 860,
  className,
  fill = false,
  mobileInsetPath,
}: ChinaMapProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const isTouch = useSyncExternalStore(subscribeTouch, getTouchSnapshot, getServerTouchSnapshot);
  const { memories: localMemories } = useMemories();
  const router = useRouter();
  const lastPointerTypeRef = useRef<string | null>(null);
  const touchBootstrappedRef = useRef(false);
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

  const litCityIds = useMemo(() => getLitCityIds(localMemories), [localMemories]);
  const litProvinceIds = useMemo(() => getLitProvinceIds(litCityIds), [litCityIds]);

  const mapPaths = useMemo(
    () =>
      paths.map((path) => ({
        ...path,
        province: provinceById.get(path.id),
        lit: litProvinceIds.has(path.id),
      })),
    [litProvinceIds, paths],
  );

  const hoveredPath = mapPaths.find((path) => path.id === hoveredId);
  const previewProvince = previewId ? provinceById.get(previewId) : null;
  const previewStats = useMemo(() => {
    if (!previewId) return null;

    const provinceCities = cities.filter((city) => city.provinceId === previewId);
    const litCities = provinceCities.filter((city) => litCityIds.has(city.id));

    return {
      cities: litCities.filter((city) => city.kind !== "hike").length,
      hikes: litCities.filter((city) => city.kind === "hike").length,
    };
  }, [litCityIds, previewId]);

  const goProvince = (id: string) => {
    router.push(`/province/${id}`);
  };

  const handleProvinceClick = (id: string, event: React.MouseEvent) => {
    event.stopPropagation();

    const moved = gestures.consumeMoved();

    if (gestures.suppressTapRef.current || moved) {
      return;
    }

    if (lastPointerTypeRef.current === "touch" && isCompactViewport()) {
      if (previewId === id) {
        goProvince(id);

        return;
      }

      setPreviewId(id);

      return;
    }

    goProvince(id);
  };

  const handleStageClick = (event: React.MouseEvent) => {
    const target = event.target as HTMLElement;

    if (target.closest("button, a, input, text")) return;

    setPreviewId(null);
  };

  return (
    <div
      ref={stageRef}
      className={`relative touch-none overflow-hidden ${fill ? "h-full w-full" : ""} ${className ?? ""}`}
      style={fill ? undefined : { aspectRatio: `${width} / ${height}` }}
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
          aria-label="放大中国地图"
        >
          <Plus className="h-5 w-5" />
        </button>
        <button
          className="tap-feedback grid h-11 w-11 place-items-center rounded-full border border-[#D8DDD8]/85 bg-[#FAFBF7]/88 text-[#5A6670] shadow-[0_10px_24px_rgba(90,102,112,0.12)] backdrop-blur transition disabled:opacity-35"
          type="button"
          onClick={() => gestures.zoomOut()}
          disabled={transform.scale <= minZoom}
          aria-label="缩小中国地图"
        >
          <Minus className="h-5 w-5" />
        </button>
        {canReset && (
          <button
            className="tap-feedback grid h-11 w-11 place-items-center rounded-full border border-[#D8DDD8]/85 bg-[#FAFBF7]/88 text-[#5A6670] shadow-[0_10px_24px_rgba(90,102,112,0.12)] backdrop-blur transition"
            type="button"
            onClick={gestures.reset}
            aria-label="重置中国地图缩放"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="h-full w-full -translate-y-5 lg:translate-y-0">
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
          aria-label="China map with visited provinces highlighted"
        >
          <defs>
            <filter id="visitedGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feFlood floodColor={colors.bloom} floodOpacity="0.42" />
              <feComposite in2="blur" operator="in" />
              <feMerge>
                <feMergeNode />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <pattern id="softPixelTexture" width="8" height="8" patternUnits="userSpaceOnUse">
              <path d="M0 0h2v2H0z" fill={colors.cream} opacity="0.26" />
              <path d="M5 5h1.5v1.5H5z" fill={colors.sky} opacity="0.08" />
            </pattern>
          </defs>

          <g shapeRendering="geometricPrecision">
            {mapPaths.map((path) => (
              <path
                key={`${path.id}-glow`}
                d={path.d}
                fill="none"
                stroke={path.lit ? colors.bloom : "transparent"}
                strokeWidth={path.lit ? 10 : 0}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={path.lit ? 0.18 : 0}
                filter={path.lit ? "url(#visitedGlow)" : undefined}
                pointerEvents="none"
              />
            ))}

            {mapPaths.map((path) => {
              const isHovered = hoveredId === path.id;
              const isPreview = previewId === path.id;

              return (
                <path
                  key={path.id}
                  d={path.d}
                  data-province-id={path.id}
                  data-cx={path.x}
                  data-cy={path.y}
                  fill={path.lit || isPreview ? colors.sakura : colors.dim}
                  fillOpacity={1}
                  stroke={
                    isPreview ? colors.bloom : path.lit ? colors.bloom : colors.line
                  }
                  strokeOpacity={1}
                  strokeWidth={isPreview ? 3 : path.lit ? 2.2 : 1.25}
                  strokeLinejoin="round"
                  className="cursor-pointer transition-[fill,fill-opacity,stroke,stroke-width] duration-300"
                  filter={path.lit || isHovered ? "url(#visitedGlow)" : undefined}
                  onMouseEnter={() => setHoveredId(path.id)}
                  onMouseLeave={() =>
                    setHoveredId((current) => (current === path.id ? null : current))
                  }
                  onClick={(event) => handleProvinceClick(path.id, event)}
                />
              );
            })}

            {mapPaths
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
              mapPaths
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

            {mapPaths.map((path) =>
              path.lit ? (
                <path
                  key={`${path.id}-inner`}
                  d={path.d}
                  fill="url(#softPixelTexture)"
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

      <div
        className={`absolute bottom-2 left-3 z-20 transition-opacity duration-200 lg:hidden ${
          previewId ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      >
        <MapLegendCapsule key={previewId ? "preview" : "idle"} />
      </div>

      {previewProvince && previewStats && (
        <div
          className="fixed inset-x-3 bottom-[calc(var(--mobile-tab-height)_+_var(--safe-bottom)_+_0.75rem)] z-30 lg:hidden"
          role="dialog"
          aria-label={`${previewProvince.name}预览`}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="rounded-2xl border border-[#5A6670]/10 bg-white/95 p-4 shadow-[0_18px_48px_rgba(90,102,112,0.2)] backdrop-blur-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-lg font-semibold text-[#3F4B54]">
                  {previewProvince.name}
                </p>
                <p className="mt-1 text-xs font-semibold text-[#74808A]">
                  已点亮 {previewStats.cities} 个城市 · {previewStats.hikes} 座山峰
                </p>
              </div>
              <button
                className="tap-feedback grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#74808A] transition hover:bg-[#D6E8F0]/40"
                type="button"
                onClick={() => setPreviewId(null)}
                aria-label="关闭省份预览"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <button
              className="tap-feedback mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-[10px] bg-[#D9788F] px-4 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(217,120,143,0.28)] transition hover:bg-[#C9647D] active:bg-[#BA566F]"
              type="button"
              onClick={() => goProvince(previewProvince.id)}
            >
              进入查看
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
