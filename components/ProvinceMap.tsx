"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronUp,
  ImagePlus,
  MapPin,
  Maximize2,
  Minimize2,
  Minus,
  Mountain,
  Pencil,
  Plus,
  RotateCcw,
  Route,
  Trash2,
  X,
} from "lucide-react";
import { cityFallbackSprite, getAdminCityById, getCitiesByProvince } from "@/data/cities";
import type { CityPoint, ProvinceMapBounds, ProvinceMapPath } from "@/lib/mapTypes";
import { hikingThemeLabels } from "@/data/hiking";
import { getLatestMemory, sortMemoriesByTime, type Memory } from "@/data/memories";
import { getLitCityIds, type LocalMemoryStore } from "@/data/progress";
import { setMemories, useMemories } from "@/lib/client/memoriesStore";
import { useMapGestures } from "@/lib/client/useMapGestures";
import { adminModeUpdatedEvent, readAdminMode } from "@/data/adminMode";
import { getProvince, type Province } from "@/data/provinces";
import {
  findMemoryPlaceById,
  getProvinceWildernessCities,
  trailFallbackSprite,
  type AncientTrail,
} from "@/data/trails";
import { LocalPrivacyImage, LocalPrivacyImg } from "@/components/LocalPrivacyImage";
import ProvincePlaceSheet, {
  PlaceFilters,
  PlaceRow,
  type PlaceFilter,
  type PlaceGroup,
  type ProvincePlace,
  type VisitFilter,
} from "@/components/ProvincePlaceSheet";

interface ProvinceMapProps {
  province: Province;
  mapPaths: ProvinceMapPath[];
  cityPoints: Record<string, CityPoint>;
  trailPoints?: Record<string, CityPoint>;
  provinceTrails?: readonly AncientTrail[];
  provinceBounds: ProvinceMapBounds;
  width?: number;
  height?: number;
}

const readApiError = async (response: Response, fallback: string) => {
  const data = (await response.json().catch(() => null)) as { error?: unknown } | null;

  return typeof data?.error === "string" ? data.error : fallback;
};

type BrowserTimeout = ReturnType<Window["setTimeout"]>;
type PhotoDraft = {
  previewUrl: string;
  dataUrl: string | null;
  name: string;
};
type CardAnchor = {
  x: number;
  y: number;
  side: "left" | "right";
};
type MemoryPanelTab = "memory" | "gallery" | "history";
type CityAssetStore = Record<string, string>;

const spring = { type: "spring" as const, stiffness: 100, damping: 20 };
const memoryTextMaxLength = 80;
const maxPhotosPerMemory = 24;
const memoryPhotoMaxDimension = 900;
const memoryPhotoQuality = 0.52;
const landmarkPhotoMaxDimension = 1280;
const landmarkPhotoQuality = 0.76;
const hikingDifficulty = (elevation: number) => {
  if (elevation >= 3500) return "高海拔";
  if (elevation >= 2000) return "进阶";
  if (elevation >= 1000) return "中等";
  return "休闲";
};

const isObjectUrl = (url?: string | null): url is string =>
  typeof url === "string" && url.startsWith("blob:");

const revokeObjectUrl = (url?: string | null) => {
  if (isObjectUrl(url)) URL.revokeObjectURL(url);
};

const isDataImageUrl = (url?: string | null): url is string =>
  typeof url === "string" && url.startsWith("data:image/");

const isBrowserImageUrl = (url?: string | null): url is string =>
  typeof url === "string" && (url.startsWith("data:image/") || url.startsWith("https://"));

const useAdminMode = () => {
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setIsAdmin(readAdminMode()), 0);
    const handleAdminMode = (event: Event) => {
      setIsAdmin(Boolean((event as CustomEvent<boolean>).detail));
    };

    window.addEventListener(adminModeUpdatedEvent, handleAdminMode);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(adminModeUpdatedEvent, handleAdminMode);
    };
  }, []);

  return isAdmin;
};

const normalizeMemoryDate = (value: string) => {
  const match = value.match(/^(\d{4})\.(\d{1,2})\.(\d{1,2})$/);
  if (!match) return null;

  const [, rawYear, rawMonth, rawDay] = match;
  const year = Number(rawYear);
  const month = Number(rawMonth);
  const day = Number(rawDay);
  const date = new Date(Date.UTC(year, month - 1, day));

  const isValid =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;

  if (!isValid) return null;

  return `${rawYear}.${String(month).padStart(2, "0")}.${String(day).padStart(2, "0")}`;
};

const readBlobAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Image read failed"));
    });
    reader.addEventListener("error", () => reject(reader.error ?? new Error("Image read failed")));
    reader.readAsDataURL(blob);
  });

const readFileAsDataUrl = (file: File) => readBlobAsDataUrl(file);

const loadImageFile = (file: File) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const imageUrl = URL.createObjectURL(file);
    const image = new window.Image();

    image.addEventListener(
      "load",
      () => {
        URL.revokeObjectURL(imageUrl);
        resolve(image);
      },
      { once: true },
    );
    image.addEventListener(
      "error",
      () => {
        URL.revokeObjectURL(imageUrl);
        reject(new Error("Image load failed"));
      },
      { once: true },
    );
    image.src = imageUrl;
  });

async function readCompressedImageDataUrl(
  file: File,
  {
    maxDimension,
    quality,
  }: Readonly<{
    maxDimension: number;
    quality: number;
  }>,
) {
  if (file.type === "image/svg+xml") return readFileAsDataUrl(file);

  const image = await loadImageFile(file);
  const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  if (!context) return readFileAsDataUrl(file);

  context.fillStyle = "#FAFBF7";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/jpeg", quality);
  });

  if (!blob) return readFileAsDataUrl(file);

  return readBlobAsDataUrl(blob);
}

const revokePhotoDrafts = (photos: PhotoDraft[]) => {
  photos.forEach((photo) => revokeObjectUrl(photo.previewUrl));
};

const photosOfMemory = (memory?: Memory) => {
  if (!memory) return [];

  return memory.photos?.length ? memory.photos : [memory.image];
};

export default function ProvinceMap({
  province,
  mapPaths,
  cityPoints,
  trailPoints = {},
  provinceTrails = [],
  provinceBounds,
  width = 1120,
  height = 760,
}: ProvinceMapProps) {
  const isAdmin = useAdminMode();
  const nudgeTimeoutRef = useRef<BrowserTimeout | null>(null);
  const localMemoriesRef = useRef<LocalMemoryStore>({});
  const fitAppliedRef = useRef(false);
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null);
  const [placeFilter, setPlaceFilter] = useState<PlaceFilter>("all");
  const [visitFilter, setVisitFilter] = useState<VisitFilter>("all");
  const [cityFilter, setCityFilter] = useState("all");
  const [placeQuery, setPlaceQuery] = useState("");
  const [nudgedCityId, setNudgedCityId] = useState<string | null>(null);
  const [hoveredCityId, setHoveredCityId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const { memories: localMemories } = useMemories();
  const [cityAssets, setCityAssets] = useState<CityAssetStore>({});
  const provinceCities = useMemo(() => getCitiesByProvince(province.id), [province.id]);
  const wildernessCities = useMemo(() => getProvinceWildernessCities(province.id), [province.id]);
  const provincePlaces = useMemo<ProvincePlace[]>(() => {
    const cityItems: ProvincePlace[] = provinceCities.map((city) => ({
      ...city,
      placeKind: city.kind === "hike" ? "hike" : "city",
    }));
    const trailItems: ProvincePlace[] = provinceTrails.map((trail) => ({
      ...trail,
      placeKind: "trail",
      nameEn: findMemoryPlaceById(trail.id)?.nameEn ?? trail.id,
      landmark: `约 ${trail.lengthKm} km · ${trail.difficulty}`,
      sprite: trailFallbackSprite,
    }));

    return [...cityItems, ...trailItems];
  }, [provinceCities, provinceTrails]);
  const litCityIds = useMemo(() => getLitCityIds(localMemories), [localMemories]);
  const provinceLit = useMemo(
    () => provincePlaces.some((place) => litCityIds.has(place.id)),
    [litCityIds, provincePlaces],
  );
  const selectedPlace = provincePlaces.find((place) => place.id === selectedCityId) ?? null;
  const placeList = useMemo(
    () =>
      [...provincePlaces].sort((a, b) => {
        const aLit = litCityIds.has(a.id);
        const bLit = litCityIds.has(b.id);
        if (aLit !== bLit) return aLit ? -1 : 1;

        return a.name.localeCompare(b.name, "zh-Hans-CN");
      }),
    [litCityIds, provincePlaces],
  );
  const filteredPlaceList = useMemo(() => {
    const query = placeQuery.trim().toLowerCase();

    return placeList.filter((place) => {
      if (placeFilter !== "all" && place.placeKind !== placeFilter) return false;
      if (cityFilter !== "all") {
        if (place.placeKind === "city" && place.id !== cityFilter) return false;
        if (place.placeKind === "hike" && place.cityId !== cityFilter) return false;
        if (
          place.placeKind === "trail" &&
          (place.provinceId !== province.id || place.cityId !== cityFilter)
        ) {
          return false;
        }
      }
      if (visitFilter === "lit" && !litCityIds.has(place.id)) return false;
      if (visitFilter === "unlit" && litCityIds.has(place.id)) return false;
      if (!query) return true;

      const adminCityName =
        place.placeKind === "city"
          ? place.name
          : getAdminCityById(place.cityId ?? "")?.name ?? "";

      const haystack =
        place.placeKind === "trail"
          ? [
              place.name,
              place.nameEn,
              place.landmark,
              place.summary,
              place.difficulty,
              place.season,
              place.crossLabel ?? "",
              adminCityName,
            ]
          : [place.name, place.nameEn, place.landmark, adminCityName];

      return haystack.some((value) => value.toLowerCase().includes(query));
    });
  }, [cityFilter, litCityIds, placeFilter, placeList, placeQuery, province.id, visitFilter]);
  const listGroups = useMemo<PlaceGroup[]>(() => {
    if (placeFilter !== "all") {
      return [{ key: placeFilter, label: null, places: filteredPlaceList }];
    }

    return [
      {
        key: "city",
        label: "城市",
        places: filteredPlaceList.filter((place) => place.placeKind === "city"),
      },
      {
        key: "hike",
        label: "山峰",
        places: filteredPlaceList.filter((place) => place.placeKind === "hike"),
      },
      {
        key: "trail",
        label: "古道",
        places: filteredPlaceList.filter((place) => place.placeKind === "trail"),
      },
    ].filter((group) => group.places.length > 0);
  }, [filteredPlaceList, placeFilter]);

  const fitReady = stageSize.width >= 80 && stageSize.height >= 80;
  const fitScale = useMemo(() => {
    if (!fitReady) return 1;

    const fit = Math.min(stageSize.width / width, stageSize.height / height);
    const provinceWidth = Math.max(1, provinceBounds.width * fit);
    const provinceHeight = Math.max(1, provinceBounds.height * fit);
    const compact = stageSize.width < 640;
    const targetWidth = stageSize.width * (compact ? 0.8 : 0.68);
    const targetHeight = stageSize.height * (compact ? 0.66 : 0.74);
    const nextScale = Math.min(targetWidth / provinceWidth, targetHeight / provinceHeight);

    return Math.min(Math.max(nextScale, 0.55), 3.2);
  }, [
    fitReady,
    height,
    provinceBounds.height,
    provinceBounds.width,
    stageSize.height,
    stageSize.width,
    width,
  ]);


  const gestures = useMapGestures({
    minScale: fitScale,
    maxScale: 4,
    defaultScale: fitScale,
    doubleTapScale: Math.max(2.1, fitScale * 1.5),
    onDoubleTap: () => setSelectedCityId(null),
  });
  const { transform, isGesturing, canReset, handlers, stageRef, reset, zoomIn, zoomOut, setTransform } =
    gestures;
  const overlayOpen = Boolean(selectedCityId) || sheetOpen;

  useEffect(() => {
    return () => {
      if (nudgeTimeoutRef.current) window.clearTimeout(nudgeTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    localMemoriesRef.current = localMemories;
  }, [localMemories]);

  useEffect(() => {
    return () => {
      Object.values(localMemoriesRef.current).forEach((memories) => {
        memories.forEach((memory) => revokeObjectUrl(memory.image));
      });
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadLocalState() {
      const assetResponse = await fetch("/api/city-assets", { cache: "no-store" }).catch(() => null);
      const assetData = (await assetResponse?.json().catch(() => null)) as
        | { assets?: CityAssetStore }
        | null;

      if (cancelled) return;
      if (assetData?.assets) setCityAssets(assetData.assets);
    }

    loadLocalState();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;

    const updateSize = () => {
      const rect = element.getBoundingClientRect();
      setStageSize({ width: rect.width, height: rect.height });
    };

    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    window.addEventListener("resize", updateSize);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateSize);
    };
  }, [stageRef]);


  useEffect(() => {
    if (!fitReady || fitAppliedRef.current) return;

    fitAppliedRef.current = true;
    reset();
    // Fit exactly once after the stage is measured; later resizes keep the user view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitReady]);

  const mapData = useMemo(() => {
    const placePoint = (place: Pick<ProvincePlace, "id" | "placeKind">) =>
      place.placeKind === "trail"
        ? (trailPoints[place.id] ?? cityPoints[place.id] ?? [width / 2, height / 2])
        : (cityPoints[place.id] ?? [width / 2, height / 2]);

    return {
      paths: mapPaths,
      places: provincePlaces.map((place) => {
        const [x, y] = placePoint(place);
        const localMemory = localMemories[place.id]?.[0];
        const lit = litCityIds.has(place.id);
        const customSprite = cityAssets[place.id];

        return {
          ...place,
          sprite: customSprite ?? place.sprite,
          customSprite,
          x,
          y,
          lit,
          memory: localMemory ?? (lit ? getLatestMemory(place.id) : undefined),
        };
      }),
    };
  }, [
    cityAssets,
    cityPoints,
    height,
    litCityIds,
    localMemories,
    mapPaths,
    provincePlaces,
    trailPoints,
    width,
  ]);

  const markers = useMemo(() => {
    if (!stageSize.width || !stageSize.height) return [];

    const fit = Math.min(stageSize.width / width, stageSize.height / height);
    const positioned = mapData.places.map((place) => ({
      ...place,
      sx: stageSize.width / 2 + (place.x - width / 2) * fit * transform.scale + transform.x,
      sy: stageSize.height / 2 + (place.y - height / 2) * fit * transform.scale + transform.y,
    }));

    // Dense provinces (e.g. Sichuan, Zhejiang) cannot show every landmark at fit zoom
    // without unreadable overlap. Keep the highest-priority points per screen
    // cell; the rest appear as the user zooms in or via the place list.
    const priorityOf = (place: (typeof positioned)[number]) => {
      if (place.id === selectedCityId || place.id === hoveredCityId) return 3;
      if (place.lit) return 2;
      if (place.placeKind === "trail") return 1.25;
      if (place.placeKind === "hike") return 1;

      return 1.5;
    };
    const ordered = [...positioned].sort(
      (a, b) => priorityOf(b) - priorityOf(a) || a.sy - b.sy || a.sx - b.sx,
    );
    const kept: typeof positioned = [];
    const minGap = 40;

    for (const place of ordered) {
      const pinned = place.id === selectedCityId || place.id === hoveredCityId;
      const collides = kept.some(
        (item) => Math.hypot(item.sx - place.sx, item.sy - place.sy) < minGap,
      );

      if (pinned || !collides) kept.push(place);
    }

    return kept.sort((a, b) => a.sy - b.sy || a.sx - b.sx);
  }, [
    height,
    hoveredCityId,
    mapData.places,
    selectedCityId,
    stageSize.height,
    stageSize.width,
    transform.scale,
    transform.x,
    transform.y,
    width,
  ]);

  const labelPlacements = useMemo(() => {
    const priorityOf = (place: (typeof markers)[number]) => {
      if (place.id === selectedCityId || place.id === hoveredCityId) return 3;
      if (place.lit) return 2;
      if (place.placeKind === "trail") return 1.25;
      if (place.placeKind === "hike") return 1;

      return 1.5;
    };
    const ordered = [...markers].sort(
      (a, b) => priorityOf(b) - priorityOf(a) || a.sy - b.sy || a.sx - b.sx,
    );
    const placed: { left: number; right: number; top: number; bottom: number }[] = [];
    const markerBoxes = markers.map((place) => ({
      id: place.id,
      left: place.sx - 20,
      right: place.sx + 20,
      top: place.sy - 20,
      bottom: place.sy + 20,
    }));
    const overlaps = (
      a: { left: number; right: number; top: number; bottom: number },
      b: { left: number; right: number; top: number; bottom: number },
    ) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const placements = new Map<string, "below" | "above" | "right" | "left">();

    for (const place of ordered) {
      const labelWidth = Math.min(116, place.name.length * 13 + 20);
      const labelHeight = 22;
      const candidates = [
        {
          key: "below" as const,
          left: place.sx - labelWidth / 2,
          right: place.sx + labelWidth / 2,
          top: place.sy + 22,
          bottom: place.sy + 22 + labelHeight,
        },
        {
          key: "above" as const,
          left: place.sx - labelWidth / 2,
          right: place.sx + labelWidth / 2,
          top: place.sy - 22 - labelHeight,
          bottom: place.sy - 22,
        },
        {
          key: "right" as const,
          left: place.sx + 22,
          right: place.sx + 22 + labelWidth,
          top: place.sy - labelHeight / 2,
          bottom: place.sy + labelHeight / 2,
        },
        {
          key: "left" as const,
          left: place.sx - 22 - labelWidth,
          right: place.sx - 22,
          top: place.sy - labelHeight / 2,
          bottom: place.sy + labelHeight / 2,
        },
      ];

      for (const box of candidates) {
        if (
          box.left < 2 ||
          box.right > stageSize.width - 2 ||
          box.top < 2 ||
          box.bottom > stageSize.height - 2
        ) {
          continue;
        }
        if (markerBoxes.some((marker) => marker.id !== place.id && overlaps(box, marker))) {
          continue;
        }
        if (placed.some((item) => overlaps(box, item))) {
          continue;
        }

        placed.push(box);
        placements.set(place.id, box.key);
        break;
      }
    }

    return placements;
  }, [hoveredCityId, markers, selectedCityId, stageSize.height, stageSize.width]);

  const selectedMarker = markers.find((place) => place.id === selectedCityId) ?? null;
  const cardAnchor = selectedMarker
    ? (() => {
        const cardWidth = 340;
        const gap = 26;
        const side =
          selectedMarker.sx + gap + cardWidth > stageSize.width - 12 ? "left" : "right";
        const rawX =
          side === "right"
            ? selectedMarker.sx + gap
            : selectedMarker.sx - gap - cardWidth;
        const x = Math.max(12, Math.min(rawX, Math.max(12, stageSize.width - cardWidth - 12)));
        const y = Math.min(
          Math.max(selectedMarker.sy - 170, 16),
          Math.max(16, stageSize.height - 480),
        );

        return { x, y, side } satisfies CardAnchor;
      })()
    : null;

  const focusPlace = (place: Pick<ProvincePlace, "id">) => {
    const point = mapData.places.find((candidate) => candidate.id === place.id);
    if (!point || !stageSize.width || !stageSize.height) return;

    const compact = stageSize.width < 640;
    const fit = Math.min(stageSize.width / width, stageSize.height / height);
    const targetScale = Math.min(4, Math.max(fitScale * 1.45, compact ? 1.7 : 1.5));
    const baseX = (point.x - width / 2) * fit;
    const baseY = (point.y - height / 2) * fit;
    const screenX = stageSize.width * (compact ? 0.5 : 0.46);
    const screenY = stageSize.height * (compact ? 0.28 : 0.44);

    setTransform({
      scale: targetScale,
      x: screenX - stageSize.width / 2 - baseX * targetScale,
      y: screenY - stageSize.height / 2 - baseY * targetScale,
    });
  };

  const handleSelectPlace = (placeId: string, lit: boolean) => {
    const place = provincePlaces.find((candidate) => candidate.id === placeId);
    setSelectedCityId(placeId);
    setSheetOpen(false);
    if (place) focusPlace(place);
    if (!lit) {
      setNudgedCityId(placeId);
      if (nudgeTimeoutRef.current) window.clearTimeout(nudgeTimeoutRef.current);
      nudgeTimeoutRef.current = window.setTimeout(() => setNudgedCityId(null), 520);
    }
  };

  const resetCamera = () => {
    setSelectedCityId(null);
    reset();
  };

  useEffect(() => {
    if (!fitReady) return;

    const placeId = new URLSearchParams(window.location.search).get("city");
    const place = provincePlaces.find((candidate) => candidate.id === placeId);
    if (!place) return;

    const timer = window.setTimeout(() => {
      handleSelectPlace(place.id, litCityIds.has(place.id));
    }, 0);

    return () => window.clearTimeout(timer);
    // Deep links focus once after the initial fit is applied.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitReady, provincePlaces]);

  const handleSaveMemory = async (cityId: string, memory: Memory) => {
    if (!isAdmin) throw new Error("Admin mode required");

    const response = await fetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memory }),
    });

    if (!response.ok) throw new Error(await readApiError(response, "保存失败，请稍后再试"));

    const data = (await response.json()) as { memory: Memory; memories: LocalMemoryStore };

    localMemoriesRef.current = data.memories;
    setMemories(data.memories);
  };

  const handleSetMemoryCover = async (cityId: string, memoryId: string, coverImage: string) => {
    if (!isAdmin) throw new Error("Admin mode required");

    const response = await fetch("/api/memories", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cityId, memoryId, coverImage }),
    });

    if (!response.ok) throw new Error(await readApiError(response, "封面保存失败，请稍后再试"));

    const data = (await response.json()) as { memory: Memory; memories: LocalMemoryStore };

    localMemoriesRef.current = data.memories;
    setMemories(data.memories);
  };

  const handleUpdateMemory = async (cityId: string, memoryId: string, memory: Memory) => {
    if (!isAdmin) throw new Error("Admin mode required");

    const response = await fetch("/api/memories", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cityId, memoryId, memory }),
    });

    if (!response.ok) throw new Error(await readApiError(response, "保存失败，请稍后再试"));

    const data = (await response.json()) as { memory: Memory; memories: LocalMemoryStore };

    localMemoriesRef.current = data.memories;
    setMemories(data.memories);
  };

  const handleDeleteMemory = async (cityId: string, memoryId: string) => {
    if (!isAdmin) throw new Error("Admin mode required");

    const response = await fetch("/api/memories", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cityId, memoryId }),
    });

    if (!response.ok) throw new Error(await readApiError(response, "删除失败，请稍后再试"));

    const data = (await response.json()) as { memories: LocalMemoryStore };

    localMemoriesRef.current = data.memories;
    setMemories(data.memories);
  };

  const handleSaveCityAsset = async (cityId: string, image: string) => {
    if (!isAdmin) throw new Error("Admin mode required");

    const response = await fetch("/api/city-assets", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cityId, image }),
    });

    if (!response.ok) throw new Error(await readApiError(response, "地标图片保存失败，请重新选择"));

    const data = (await response.json()) as { assets: CityAssetStore };
    setCityAssets(data.assets);
  };

  const handleDeleteCityAsset = async (cityId: string) => {
    if (!isAdmin) throw new Error("Admin mode required");

    const response = await fetch("/api/city-assets", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cityId }),
    });

    if (!response.ok) throw new Error(await readApiError(response, "地标图片删除失败，请稍后再试"));

    const data = (await response.json()) as { assets: CityAssetStore };
    setCityAssets(data.assets);
  };

  return (
    <div className="relative flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <div
          ref={stageRef}
          data-map-stage
          className={`relative min-h-0 flex-1 touch-none select-none overflow-hidden ${
            isGesturing ? "cursor-grabbing" : "cursor-grab"
          }`}
          onPointerDown={handlers.onPointerDown}
          onPointerMove={handlers.onPointerMove}
          onPointerUp={handlers.onPointerUp}
          onPointerCancel={handlers.onPointerCancel}
          onClick={(event) => {
            if (gestures.consumeMoved()) return;
            const target = event.target as HTMLElement;
            if (!target.closest("button, a, input")) setSelectedCityId(null);
          }}
        >
          <div
            className={`map-gesture-layer absolute inset-0 ${
              isGesturing ? "" : "transition-transform duration-300 ease-out"
            }`}
            style={{
              transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
            }}
          >
            <svg
              className="h-full w-full overflow-visible drop-shadow-[0_6px_18px_rgba(90,102,112,0.10)]"
              viewBox={`0 0 ${width} ${height}`}
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label={`${province.name}省地图`}
            >
              <defs>
                <filter id="provinceGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feFlood floodColor="#DE8FA2" floodOpacity="0.34" />
                  <feComposite in2="blur" operator="in" />
                  <feMerge>
                    <feMergeNode />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {mapData.paths.map((path) => {
                const activeLit = path.active && provinceLit;

                return (
                  <path
                    key={path.id}
                    d={path.d}
                    data-province-active={path.active ? "true" : undefined}
                    fill={activeLit ? "#F5D5DC" : path.active ? "#F2F4F0" : "#E5E9E6"}
                    fillOpacity={path.active ? 1 : 0.34}
                    stroke={activeLit ? "#DE8FA2" : "#CFD6D2"}
                    strokeOpacity={path.active ? 1 : 0.34}
                    strokeWidth={path.active ? 2 : 1}
                    strokeLinejoin="round"
                    filter={activeLit ? "url(#provinceGlow)" : undefined}
                  />
                );
              })}
            </svg>
          </div>

          <div className="pointer-events-none absolute inset-0 z-10">
            {markers.map((place) => {
              const selected = place.id === selectedCityId;
              const faded = Boolean(selectedCityId) && !selected;
              const nudged = nudgedCityId === place.id;
              const labelPlacement = labelPlacements.get(place.id);
              const showLabel =
                selected || hoveredCityId === place.id || Boolean(labelPlacement);
              const labelPositionClass =
                labelPlacement === "above"
                  ? "left-1/2 bottom-[50px] -translate-x-1/2"
                  : labelPlacement === "right"
                    ? "left-[50px] top-1/2 -translate-y-1/2"
                    : labelPlacement === "left"
                      ? "right-[50px] top-1/2 -translate-y-1/2"
                      : "left-1/2 top-[50px] -translate-x-1/2";

              return (
                <motion.button
                  key={place.id}
                  className="group pointer-events-auto absolute grid h-14 w-14 place-items-center rounded-full text-left transition-opacity duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D9788F]/45"
                  initial={false}
                  animate={{ x: nudged ? [0, -3, 3, -2, 0] : 0 }}
                  transition={{ duration: nudged ? 0.42 : 0.24 }}
                  style={{
                    left: place.sx - 28,
                    top: place.sy - 28,
                    zIndex: selected ? 30 : place.placeKind === "trail" ? 12 : 10,
                    opacity: faded ? 0.3 : 1,
                  }}
                  data-city-marker
                  data-city-id={place.id}
                  data-city-lit={place.lit ? "true" : "false"}
                  data-place-kind={place.placeKind}
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (gestures.consumeMoved()) return;
                    handleSelectPlace(place.id, place.lit);
                  }}
                  onMouseEnter={() => setHoveredCityId(place.id)}
                  onMouseLeave={() =>
                    setHoveredCityId((current) => (current === place.id ? null : current))
                  }
                  aria-label={`${place.lit ? "查看" : "添加"}${place.name}回忆`}
                >
                  {place.placeKind === "trail" && !place.customSprite ? (
                    <span
                      className={`relative grid place-items-center rounded-full border-[1.5px] transition-all duration-200 ${
                        selected ? "h-10 w-10" : "h-9 w-9"
                      } ${
                        place.lit
                          ? "border-[#C89B6C] bg-[#F7EFE6] text-[#9A6B42] shadow-[0_8px_18px_rgba(154,107,66,0.24)] ring-2 ring-[#DE8FA2]/60"
                          : "border-[#E5D2BC] bg-[#F7EFE6]/96 text-[#9A6B42] shadow-[0_6px_14px_rgba(154,107,66,0.18)]"
                      } ${selected ? "ring-2 ring-[#D9788F]/70" : ""}`}
                    >
                      <Route className="h-[18px] w-[18px]" strokeWidth={1.75} />
                    </span>
                  ) : (
                    <span className="relative grid h-11 w-11 place-items-center">
                      {place.placeKind === "hike" && (
                        <span
                          className="absolute inset-0 rounded-full border border-[#C5DFC0]/80 bg-[#EAF3E7]/92 shadow-[0_4px_12px_rgba(79,122,87,0.18)]"
                          aria-hidden="true"
                        />
                      )}
                      {place.placeKind === "trail" && (
                        <span
                          className="absolute inset-0 rounded-full border border-[#E5D2BC] bg-[#F7EFE6]/92 shadow-[0_4px_12px_rgba(154,107,66,0.18)]"
                          aria-hidden="true"
                        />
                      )}
                      {selected && (
                        <span
                          className="absolute inset-0 rounded-full ring-2 ring-[#D9788F]/50"
                          aria-hidden="true"
                        />
                      )}
                      {place.sprite === cityFallbackSprite ? (
                        <span
                          className={`relative block h-[18px] w-[18px] rounded-full border-2 border-white shadow-[0_2px_8px_rgba(90,102,112,0.22)] ${
                            place.lit ? "bg-[#DE8FA2]" : "bg-[#C9D2CD]"
                          }`}
                        />
                      ) : (
                        <span
                          className={`relative block ${
                            selected ? "h-11 w-11" : "h-9 w-9"
                          } transition-all duration-200`}
                        >
                          <LandmarkSprite place={place} lit={place.lit} />
                        </span>
                      )}
                    </span>
                  )}
                  {showLabel && (
                    <span
                      className={`pointer-events-none absolute ${labelPositionClass} whitespace-nowrap rounded-full border bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[#3F4B54] shadow-[0_6px_16px_rgba(90,102,112,0.12)] backdrop-blur ${
                        place.placeKind === "trail" ? "border-[#E5D2BC]/85" : "border-[#5A6670]/8"
                      } ${selected ? "ring-1 ring-[#D9788F]/35" : ""}`}
                    >
                      {place.name}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </div>

          <div
            data-map-controls
            className={`absolute right-3 top-3 z-20 flex flex-col gap-2 transition-opacity duration-200 ${
              overlayOpen ? "pointer-events-none opacity-0" : "opacity-100"
            }`}
          >
            <button
              className="tap-feedback grid h-11 w-11 place-items-center rounded-full border border-[#D8DDD8]/85 bg-[#FAFBF7]/88 text-[#5A6670] shadow-[0_10px_24px_rgba(90,102,112,0.12)] backdrop-blur transition disabled:opacity-35"
              type="button"
              onClick={() => zoomIn()}
              disabled={transform.scale >= 4}
              aria-label="放大地图"
            >
              <Plus className="h-5 w-5" strokeWidth={1.75} />
            </button>
            <button
              className="tap-feedback grid h-11 w-11 place-items-center rounded-full border border-[#D8DDD8]/85 bg-[#FAFBF7]/88 text-[#5A6670] shadow-[0_10px_24px_rgba(90,102,112,0.12)] backdrop-blur transition disabled:opacity-35"
              type="button"
              onClick={() => zoomOut()}
              disabled={transform.scale <= fitScale + 0.001}
              aria-label="缩小地图"
            >
              <Minus className="h-5 w-5" strokeWidth={1.75} />
            </button>
            {canReset && (
              <button
                className="tap-feedback grid h-11 w-11 place-items-center rounded-full border border-[#D8DDD8]/85 bg-[#FAFBF7]/88 text-[#5A6670] shadow-[0_10px_24px_rgba(90,102,112,0.12)] backdrop-blur transition"
                type="button"
                onClick={resetCamera}
                aria-label="重置地图视角"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
              </button>
            )}
          </div>

          <div
            data-map-legend
            className={`absolute bottom-3 left-3 z-20 flex items-center gap-4 rounded-full border border-[#D8DDD8]/80 bg-[#FAFBF7]/88 px-4 py-2 text-xs font-medium text-[#5A6670] shadow-[0_8px_22px_rgba(90,102,112,0.08)] backdrop-blur transition-opacity duration-200 ${
              overlayOpen ? "pointer-events-none opacity-0" : "opacity-100"
            }`}
          >
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[2px] border border-[#DE8FA2] bg-[#F5D5DC]" />
              已探索
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-[2px] border border-[#CFD6D2] bg-[#F2F4F0]" />
              未探索
            </span>
          </div>

        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedCityId(null);
            setSheetOpen(true);
          }}
          data-place-entry
          aria-expanded={sheetOpen}
          aria-haspopup="dialog"
          className={`mt-2 flex min-h-12 w-full shrink-0 items-center justify-between rounded-2xl border border-[#E1E5DF] bg-white px-4 text-sm font-semibold text-[#3F4B54] shadow-[0_8px_24px_rgba(90,102,112,0.08)] transition-opacity duration-200 lg:hidden ${
            overlayOpen ? "pointer-events-none opacity-0" : "opacity-100"
          }`}
        >
          <span className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-[#B76A7B]" strokeWidth={1.75} />
            查看本省地点 · {provincePlaces.length} 处
          </span>
          <ChevronUp className="h-4 w-4 text-[#8A959E]" strokeWidth={1.75} />
        </button>
      </div>

      {selectedPlace && (
        <button
          type="button"
          aria-label="关闭回忆卡片遮罩"
          className="fixed inset-0 z-[45] bg-[#344451]/24 backdrop-blur-[2px] lg:hidden"
          onClick={() => setSelectedCityId(null)}
        />
      )}

      {selectedPlace && (
        <MemoryCard
          key={selectedPlace.id}
          place={selectedPlace}
          localMemories={localMemories[selectedPlace.id] ?? []}
          isLit={litCityIds.has(selectedPlace.id)}
          anchor={cardAnchor}
          isAdmin={isAdmin}
          onClose={() => setSelectedCityId(null)}
          onSave={handleSaveMemory}
          onSetCover={handleSetMemoryCover}
          onUpdate={handleUpdateMemory}
          onDelete={handleDeleteMemory}
          landmarkImage={cityAssets[selectedPlace.id] ?? selectedPlace.sprite}
          hasCustomLandmark={Boolean(cityAssets[selectedPlace.id])}
          onSaveLandmark={handleSaveCityAsset}
          onDeleteLandmark={handleDeleteCityAsset}
        />
      )}
      <aside className="hidden h-full w-[340px] shrink-0 pl-5 lg:flex">
        <div className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-[#5A6670]/10 bg-white/90 p-4 shadow-[0_10px_30px_rgba(90,102,112,0.08)]">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[17px] font-semibold text-[#3F4B54]">本省地点</h2>
            <span className="text-xs font-medium text-[#8A959E]">
              {filteredPlaceList.length} / {provincePlaces.length} 处
            </span>
          </div>
          <div className="mt-3 min-w-0">
            <PlaceFilters
              filter={placeFilter}
              onFilterChange={setPlaceFilter}
              visitFilter={visitFilter}
              onVisitFilterChange={setVisitFilter}
              cityFilter={cityFilter}
              onCityFilterChange={setCityFilter}
              cityOptions={wildernessCities}
              query={placeQuery}
              onQueryChange={setPlaceQuery}
              provinceName={province.name}
            />
          </div>
          <div className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
            {listGroups.map((group) => (
              <div key={group.key}>
                {group.label && (
                  <p className="py-1.5 text-[11px] font-semibold tracking-wide text-[#8A959E]">
                    {group.label} · {group.places.length}
                  </p>
                )}
                {group.places.map((place) => (
                  <PlaceRow
                    key={place.id}
                    place={place}
                    lit={litCityIds.has(place.id)}
                    onSelect={() => handleSelectPlace(place.id, litCityIds.has(place.id))}
                  />
                ))}
              </div>
            ))}
            {filteredPlaceList.length === 0 && (
              <p className="py-8 text-center text-sm text-[#8A959E]">没有匹配的地点</p>
            )}
          </div>
        </div>
      </aside>

      <ProvincePlaceSheet
        open={sheetOpen}
        provinceName={province.name}
        total={provincePlaces.length}
        resultCount={filteredPlaceList.length}
        groups={listGroups}
        litCityIds={litCityIds}
        filter={placeFilter}
        onFilterChange={setPlaceFilter}
        visitFilter={visitFilter}
        onVisitFilterChange={setVisitFilter}
        cityFilter={cityFilter}
        onCityFilterChange={setCityFilter}
        cityOptions={wildernessCities}
        query={placeQuery}
        onQueryChange={setPlaceQuery}
        onClose={() => setSheetOpen(false)}
        onSelectPlace={handleSelectPlace}
      />
    </div>
  );
}

function MemoryCard({
  place,
  localMemories,
  isLit,
  anchor,
  isAdmin,
  onClose,
  onSave,
  onSetCover,
  onUpdate,
  onDelete,
  landmarkImage,
  hasCustomLandmark,
  onSaveLandmark,
  onDeleteLandmark,
}: Readonly<{
  place: ProvincePlace;
  localMemories: Memory[];
  isLit: boolean;
  anchor: CardAnchor | null;
  isAdmin: boolean;
  onClose: () => void;
  onSave: (cityId: string, memory: Memory) => Promise<void>;
  onSetCover: (cityId: string, memoryId: string, coverImage: string) => Promise<void>;
  onUpdate: (cityId: string, memoryId: string, memory: Memory) => Promise<void>;
  onDelete: (cityId: string, memoryId: string) => Promise<void>;
  landmarkImage: string;
  hasCustomLandmark: boolean;
  onSaveLandmark: (cityId: string, image: string) => Promise<void>;
  onDeleteLandmark: (cityId: string) => Promise<void>;
}>) {
  const city = place;
  const originProvinceName = getProvince(place.provinceId)?.name ?? "";
  const originCityName =
    place.placeKind === "city" ? "" : getAdminCityById(place.cityId ?? "")?.name ?? "";
  const originLocationLabel =
    originCityName && originCityName !== originProvinceName
      ? `${originProvinceName} · ${originCityName}`
      : originProvinceName || originCityName;
  const defaultMemory = isLit ? getLatestMemory(city.id) : undefined;
  const memories = sortMemoriesByTime(
    [
      ...localMemories,
      ...(defaultMemory && !localMemories.some((item) => item.id === defaultMemory.id)
        ? [defaultMemory]
        : []),
    ],
  );
  const memory = memories[0];
  const memoryPhotos = photosOfMemory(memory);
  const galleryPhotos = Array.from(new Set(memories.flatMap((item) => photosOfMemory(item))));
  const localMemoryIds = useMemo(
    () => new Set(localMemories.map((item) => item.id)),
    [localMemories],
  );
  const [formOpen, setFormOpen] = useState(!isLit && isAdmin);
  const [date, setDate] = useState("");
  const [text, setText] = useState("");
  const [photoDrafts, setPhotoDrafts] = useState<PhotoDraft[]>([]);
  const [photoError, setPhotoError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [coverError, setCoverError] = useState("");
  const [settingCover, setSettingCover] = useState("");
  const [editingMemory, setEditingMemory] = useState<Memory | null>(null);
  const [deletingMemoryId, setDeletingMemoryId] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [landmarkError, setLandmarkError] = useState("");
  const [landmarkSaving, setLandmarkSaving] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<MemoryPanelTab>("memory");
  const [isReadingPhoto, setIsReadingPhoto] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const photoDraftsRef = useRef<PhotoDraft[]>([]);
  const photoReadTokenRef = useRef(0);
  const mountedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const landmarkInputRef = useRef<HTMLInputElement>(null);

  const trimmedDate = date.trim();
  const trimmedText = text.trim();
  const normalizedDate = normalizeMemoryDate(trimmedDate);
  const dateInvalid = trimmedDate.length > 0 && !normalizedDate;
  const canSave =
    isAdmin &&
    Boolean(normalizedDate) &&
    trimmedText.length > 0 &&
    !isReadingPhoto &&
    !photoError &&
    !isSaving;
  const isEditing = Boolean(editingMemory);
  const showMemory = !expanded || activeTab === "memory";
  const showGallery = expanded && activeTab === "gallery";
  const showHistory = (!expanded || activeTab === "history") && memories.length > 0;

  const resetForm = (revokePhoto: boolean) => {
    photoReadTokenRef.current += 1;
    setDate("");
    setText("");
    setPhotoError("");
    setSaveError("");
    setCoverError("");
    setDeleteError("");
    setIsReadingPhoto(false);
    setEditingMemory(null);
    if (revokePhoto) revokePhotoDrafts(photoDraftsRef.current);
    photoDraftsRef.current = [];
    setPhotoDrafts([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const startEdit = (record: Memory) => {
    if (!isAdmin) return;

    photoReadTokenRef.current += 1;
    revokePhotoDrafts(photoDraftsRef.current);
    photoDraftsRef.current = [];
    setPhotoDrafts([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setDate(record.date);
    setText(record.text);
    setPhotoError("");
    setSaveError("");
    setCoverError("");
    setDeleteError("");
    setEditingMemory(record);
    setFormOpen(true);
    setActiveTab("memory");
  };

  const handleDelete = async (record: Memory) => {
    if (!isAdmin) {
      setDeleteError("请先进入管理员模式");
      return;
    }

    if (deletingMemoryId) return;
    const confirmed = window.confirm(`确定删除 ${record.city} ${record.date} 的这条回忆吗？`);
    if (!confirmed) return;

    setDeletingMemoryId(record.id);
    setDeleteError("");

    try {
      await onDelete(city.id, record.id);
      if (editingMemory?.id === record.id) resetForm(true);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "删除失败，请稍后再试");
    } finally {
      if (mountedRef.current) setDeletingMemoryId("");
    }
  };

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      photoReadTokenRef.current += 1;
      revokePhotoDrafts(photoDraftsRef.current);
    };
  }, []);

  const handlePickFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!isAdmin) {
      event.target.value = "";
      setPhotoError("请先进入管理员模式");
      return;
    }

    const files = Array.from(event.target.files ?? [])
      .filter((file) => file.type.startsWith("image/"))
      .slice(0, maxPhotosPerMemory);
    if (files.length === 0) return;

    const readToken = photoReadTokenRef.current + 1;
    photoReadTokenRef.current = readToken;
    revokePhotoDrafts(photoDraftsRef.current);
    const nextPhotoDrafts = files.map((file) => ({
      previewUrl: URL.createObjectURL(file),
      dataUrl: null,
      name: file.name,
    }));

    photoDraftsRef.current = nextPhotoDrafts;
    setPhotoDrafts(nextPhotoDrafts);
    setPhotoError("");
    setSaveError("");
    setIsReadingPhoto(true);

    try {
      const dataUrls = await Promise.all(
        files.map((file) =>
          readCompressedImageDataUrl(file, {
            maxDimension: memoryPhotoMaxDimension,
            quality: memoryPhotoQuality,
          }),
        ),
      );
      if (!mountedRef.current || photoReadTokenRef.current !== readToken) return;
      const nextReadyDrafts = nextPhotoDrafts.map((photo, index) => ({
        ...photo,
        dataUrl: dataUrls[index],
      }));
      photoDraftsRef.current = nextReadyDrafts;
      setPhotoDrafts(nextReadyDrafts);
    } catch {
      if (!mountedRef.current || photoReadTokenRef.current !== readToken) return;
      setPhotoError("图片读取失败，请重新选择");
    } finally {
      if (mountedRef.current && photoReadTokenRef.current === readToken) setIsReadingPhoto(false);
    }
  };

  const handlePickLandmark = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!isAdmin) {
      if (landmarkInputRef.current) landmarkInputRef.current.value = "";
      setLandmarkError("请先进入管理员模式");
      return;
    }
    if (!file || !file.type.startsWith("image/") || landmarkSaving) return;

    setLandmarkSaving(true);
    setLandmarkError("");

    try {
      await onSaveLandmark(
        city.id,
        await readCompressedImageDataUrl(file, {
          maxDimension: landmarkPhotoMaxDimension,
          quality: landmarkPhotoQuality,
        }),
      );
    } catch (error) {
      setLandmarkError(error instanceof Error ? error.message : "地标图片保存失败，请重新选择");
    } finally {
      if (mountedRef.current) setLandmarkSaving(false);
      if (landmarkInputRef.current) landmarkInputRef.current.value = "";
    }
  };

  const handleDeleteLandmark = async () => {
    if (!isAdmin) {
      setLandmarkError("请先进入管理员模式");
      return;
    }

    if (!hasCustomLandmark || landmarkSaving) return;
    const confirmed = window.confirm(`确定删除 ${city.name} 的自定义地标图吗？`);
    if (!confirmed) return;

    setLandmarkSaving(true);
    setLandmarkError("");

    try {
      await onDeleteLandmark(city.id);
    } catch (error) {
      setLandmarkError(error instanceof Error ? error.message : "地标图片删除失败，请稍后再试");
    } finally {
      if (mountedRef.current) setLandmarkSaving(false);
    }
  };

  const handleSave = async () => {
    if (!isAdmin) {
      setSaveError("请先进入管理员模式");
      return;
    }
    if (!canSave) return;
    if (!normalizedDate) return;
    setIsSaving(true);
    setSaveError("");

    try {
      const photos = photoDrafts.map((photo) => photo.dataUrl).filter((photo): photo is string => Boolean(photo));

      const nextPhotos = photos.length > 0 ? photos : editingMemory?.photos ?? [editingMemory?.image ?? landmarkImage];
      const nextMemory = {
        id: editingMemory?.id ?? `${city.id}-local`,
        cityId: city.id,
        city: city.name,
        cityEn: city.nameEn,
        date: normalizedDate,
        image: editingMemory && photos.length === 0 ? editingMemory.image : nextPhotos[0],
        photos: nextPhotos,
        text: trimmedText,
        createdAt: editingMemory?.createdAt,
      };

      if (editingMemory) await onUpdate(city.id, editingMemory.id, nextMemory);
      else await onSave(city.id, {
        id: `${city.id}-local`,
        cityId: city.id,
        city: city.name,
        cityEn: city.nameEn,
        date: normalizedDate,
        image: photos[0] ?? landmarkImage,
        photos: photos.length > 0 ? photos : [landmarkImage],
        text: trimmedText,
      });
      resetForm(true);
      setFormOpen(false);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "保存失败，请稍后再试");
    } finally {
      if (mountedRef.current) setIsSaving(false);
    }
  };

  const handleSetCover = async (photo: string) => {
    if (!isAdmin) {
      setCoverError("请先进入管理员模式");
      return;
    }

    if (!memory || memory.image === photo || settingCover) return;
    setSettingCover(photo);
    setCoverError("");

    try {
      await onSetCover(city.id, memory.id, photo);
    } catch (error) {
      setCoverError(error instanceof Error ? error.message : "封面保存失败，请稍后再试");
    } finally {
      if (mountedRef.current) setSettingCover("");
    }
  };

  return (
    <motion.article
      className={`province-memory-card z-50 overflow-y-auto text-[#5A6670] ${
        expanded ? "is-expanded" : ""
      }`}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={spring}
      style={
        expanded
          ? {
              "--memory-card-right": "0px",
              "--memory-card-top": "12px",
            } as CSSProperties
          : {
              "--memory-card-left": `${anchor ? anchor.x : 24}px`,
              "--memory-card-top": anchor ? `${anchor.y}px` : "50%",
            } as CSSProperties
      }
    >
      <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#D8DDD8] lg:hidden" aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-xl font-semibold text-[#3F4B54]">
            <span
              className={`h-3 w-3 shrink-0 rounded-sm ${
                isLit
                  ? "bg-[#DE8FA2]"
                  : place.placeKind === "trail"
                    ? "bg-[#9A6B42]"
                    : "bg-[#E1E5DF]"
              }`}
            />
            <span className="truncate">{place.name}</span>
          </h2>
          {place.placeKind === "hike" && place.landmark !== place.name && (
            <p className="mt-1.5 text-xs text-[#74808A]">{place.landmark}</p>
          )}
          {place.placeKind === "trail" ? (
            <>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full border border-[#E5D2BC] bg-[#F7EFE6] px-2 py-0.5 text-[11px] font-semibold text-[#9A6B42]">
                  <Route className="h-3 w-3" strokeWidth={1.75} />
                  古道
                </span>
                {place.crossLabel && (
                  <span className="rounded-full border border-[#E1E5DF] bg-[#F3F4EF] px-2 py-0.5 text-[11px] font-semibold text-[#74808A]">
                    {place.crossLabel}
                  </span>
                )}
                {originLocationLabel && (
                  <span className="text-xs font-medium text-[#74808A]">{originLocationLabel}</span>
                )}
              </div>
              <p className="mt-2 text-xs font-medium text-[#74808A]">
                约 {place.lengthKm} km · {place.difficulty} · 适宜 {place.season}
              </p>
              <p className="mt-1.5 text-xs text-[#8A959E]">
                {memory?.date ?? "添加回忆后点亮"}
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#74808A]">
                {memory?.date ?? "添加回忆后点亮"}
                {place.placeKind === "hike" && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#C5DFC0] bg-[#EAF3E7] px-2 py-0.5 text-[11px] font-semibold text-[#4F7A57]">
                    <Mountain className="h-3 w-3" strokeWidth={1.75} />
                    山峰 · {hikingThemeLabels[place.theme ?? "alpine"]}
                  </span>
                )}
              </p>
              {place.placeKind === "hike" && (place.elevation || originCityName) ? (
                <p className="mt-1.5 text-xs font-medium text-[#8A959E]">
                  {originCityName ? `${originCityName} · ` : ""}
                  {place.elevation
                    ? `海拔 ${place.elevation.toLocaleString("zh-CN")} m · ${hikingDifficulty(place.elevation)}`
                    : ""}
                </p>
              ) : null}
            </>
          )}
          {!isAdmin && (
            <p className="mt-2 text-xs font-medium text-[#8A959E]">管理员锁定，无法修改回忆</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            className="hidden h-11 w-11 place-items-center rounded-full text-[#74808A] transition hover:bg-[#F3F4EF] lg:grid"
            onClick={() => setExpanded((value) => !value)}
            aria-label={expanded ? "收起地点记录面板" : "展开地点记录面板"}
            type="button"
          >
            {expanded ? <Minimize2 className="h-4 w-4" strokeWidth={1.75} /> : <Maximize2 className="h-4 w-4" strokeWidth={1.75} />}
          </button>
          <button
            className="grid h-11 w-11 place-items-center rounded-full text-[#74808A] transition hover:bg-[#F3F4EF]"
            onClick={onClose}
            aria-label="关闭回忆卡片"
            type="button"
          >
            <X className="h-5 w-5" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="mt-4 flex rounded-xl bg-[#F3F4EF] p-1 text-xs font-semibold">
          {([
            ["memory", "回忆"],
            ["gallery", "相册"],
            ["history", "历史"],
          ] as const).map(([tab, label]) => (
            <button
              key={tab}
              className={`min-h-11 flex-1 rounded-lg px-3 text-center transition ${
                activeTab === tab
                  ? "bg-white text-[#3F4B54] shadow-[0_2px_6px_rgba(90,102,112,0.10)]"
                  : "text-[#74808A] hover:text-[#3F4B54]"
              }`}
              type="button"
              onClick={() => setActiveTab(tab)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {showMemory && (
        <>
          {isAdmin && (
            <div className="mt-4 rounded-xl bg-[#F3F4EF] p-3">
              <div className="flex items-center gap-3">
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-[#E1E5DF] bg-white">
                  <MemoryImage src={landmarkImage} alt={`${city.name} 地标图`} dim={!isLit} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-[#5A6670]">地图地标图</p>
                  <p className="mt-1 text-[11px] leading-4 text-[#8A959E]">
                    上传后会显示在省份地图里，不需要先点亮地点。
                  </p>
                </div>
              </div>
              <input
                ref={landmarkInputRef}
                className="hidden"
                type="file"
                accept="image/*"
                onChange={handlePickLandmark}
                disabled={!isAdmin}
              />
              <div className="mt-3 flex gap-2">
                <button
                  className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E1E5DF] bg-white px-3 text-xs font-semibold text-[#5A6670] transition hover:bg-[#FAFBF7] disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                  type="button"
                  onClick={() => landmarkInputRef.current?.click()}
                  disabled={landmarkSaving || !isAdmin}
                >
                  <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {hasCustomLandmark ? "替换地标" : "上传地标"}
                </button>
                {hasCustomLandmark && (
                  <button
                    className="grid h-11 w-11 place-items-center rounded-lg border border-[#F5D5DC] text-[#BA566F] transition hover:bg-[#F5D5DC]/40 disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                    type="button"
                    onClick={handleDeleteLandmark}
                    disabled={landmarkSaving || !isAdmin}
                    aria-label="删除自定义地标图"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </div>
              {landmarkError && <p className="mt-2 text-xs text-[#BA566F]">{landmarkError}</p>}
            </div>
          )}

          {place.placeKind === "trail" && (
            <p className="mt-3 rounded-xl border border-[#E5D2BC]/75 bg-[#F7EFE6]/60 px-3 py-2 text-xs leading-5 text-[#5A6670]">
              {place.summary}
            </p>
          )}

          <div className="mt-4 rounded-xl bg-white p-2 shadow-sm">
            <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-[#F3F4EF]">
              {place.placeKind === "trail" && !memory && !hasCustomLandmark ? (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#F7EFE6] via-[#FAFBF7] to-[#EFE5D8] px-4 text-center">
                  <span className="grid h-14 w-14 place-items-center rounded-full border border-[#E5D2BC] bg-white/85 text-[#9A6B42] shadow-[0_8px_20px_rgba(154,107,66,0.14)]">
                    <Route className="h-7 w-7" strokeWidth={1.75} />
                  </span>
                  <p className="text-xs font-semibold text-[#9A6B42]">
                    约 {place.lengthKm} km · {place.difficulty}
                  </p>
                </div>
              ) : (
                <MemoryImage
                  src={memory?.image ?? landmarkImage}
                  alt={`${city.name} 回忆照片`}
                  dim={!isLit}
                  fit={memory ? "cover" : "contain"}
                />
              )}
              <span className="absolute bottom-2 left-2 rounded-md bg-white/90 px-2 py-1 text-[11px] font-semibold text-[#8A959E] shadow-sm">
                {memory?.date ?? "等待第一段回忆"}
              </span>
              {memoryPhotos.length > 1 && (
                <span className="absolute bottom-2 right-2 rounded-md bg-white/90 px-2 py-1 text-[11px] font-medium text-[#74808A] shadow-sm">
                  {memoryPhotos.length} 张照片
                </span>
              )}
            </div>
          </div>

          {memoryPhotos.length > 1 && (
            <div className={`mt-3 grid gap-2 ${expanded ? "grid-cols-5" : "grid-cols-4"}`}>
              {memoryPhotos.map((photo, index) => {
                const isCover = memory?.image === photo;

                return (
                  <button
                    key={`${memory?.id ?? city.id}-photo-${index}`}
                    className={`group relative aspect-square overflow-hidden rounded-lg border bg-[#F3F4EF] transition ${
                      isCover
                        ? "border-[#DE8FA2] shadow-[0_0_0_2px_rgba(245,213,220,0.8)]"
                        : "border-[#E1E5DF] hover:border-[#DE8FA2]"
                    }`}
                    type="button"
                    onClick={() => handleSetCover(photo)}
                    aria-label={isCover ? "当前封面" : `将第 ${index + 1} 张照片设为封面`}
                    disabled={!isAdmin || isCover || Boolean(settingCover)}
                  >
                    <MemoryImage src={photo} alt={`${city.name} 回忆照片 ${index + 1}`} fit="cover" />
                    <span
                      className={`absolute inset-x-1 bottom-1 rounded-md bg-white/92 px-1.5 py-1 text-[10px] font-medium shadow-sm transition ${
                        isCover
                          ? "text-[#B76A7B] opacity-100"
                          : "text-[#74808A] opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      {isCover ? "封面" : settingCover === photo ? "保存中" : "设封面"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {coverError && <p className="mt-2 text-xs text-[#BA566F]">{coverError}</p>}

          <p className="mt-4 text-sm leading-6 text-[#5A6670]">
            {memory?.text ??
              (place.placeKind === "trail"
                ? "写下第一段回忆后，这条古道会被点亮。"
                : place.placeKind === "hike"
                  ? "写下第一段回忆后，这座山会被点亮。"
                  : "写下第一段回忆后，这座城市会被点亮。")}
          </p>
          {memory && localMemoryIds.has(memory.id) && (
            <div className="mt-4 flex gap-2">
              <button
                className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#E1E5DF] bg-white px-3 text-xs font-semibold text-[#5A6670] transition hover:bg-[#F3F4EF] disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                type="button"
                onClick={() => startEdit(memory)}
                disabled={!isAdmin}
              >
                <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                编辑
              </button>
              <button
                className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#F5D5DC] bg-white px-3 text-xs font-semibold text-[#BA566F] transition hover:bg-[#F5D5DC]/40 disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                type="button"
                onClick={() => handleDelete(memory)}
                disabled={!isAdmin || deletingMemoryId === memory.id}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                {deletingMemoryId === memory.id ? "删除中" : "删除"}
              </button>
            </div>
          )}
          {deleteError && <p className="mt-2 text-xs text-[#BA566F]">{deleteError}</p>}
        </>
      )}

      {showGallery && (
        <div className="mt-4">
          {galleryPhotos.length > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {galleryPhotos.map((photo, index) => (
                <span
                  key={`${city.id}-gallery-photo-${index}`}
                  className="relative aspect-square overflow-hidden rounded-lg border border-[#E1E5DF] bg-[#F3F4EF]"
                >
                  <MemoryImage src={photo} alt={`${city.name} 相册照片 ${index + 1}`} fit="cover" />
                </span>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-[#E1E5DF] px-4 py-6 text-center text-sm text-[#74808A]">
              还没有照片，添加第一段回忆后会出现在这里。
            </p>
          )}
        </div>
      )}

      {showHistory && (
        <div className="mt-4 border-t border-dashed border-[#E1E5DF] pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-xs font-semibold text-[#8A959E]">历史记录</p>
            <span className="text-[11px] text-[#8A959E]">{memories.length} 条</span>
          </div>
          <div className={`mt-3 ${expanded ? "space-y-4" : "space-y-3"}`}>
            {memories.map((record, recordIndex) => {
              const recordPhotos = photosOfMemory(record);
              const editable = localMemoryIds.has(record.id);

              return (
                <article
                  key={record.id}
                  className="rounded-xl border border-[#E1E5DF] bg-white p-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-semibold text-[#74808A]">{record.date}</p>
                    <div className="flex items-center gap-1.5">
                      {recordIndex === 0 && (
                        <span className="rounded-full bg-[#F5D5DC] px-2 py-0.5 text-[10px] font-medium text-[#B76A7B]">
                          最新
                        </span>
                      )}
                      {editable ? (
                        <>
                          <button
                            className="grid h-11 w-11 place-items-center rounded-full text-[#74808A] transition hover:bg-[#F3F4EF]"
                            type="button"
                            onClick={() => startEdit(record)}
                            disabled={!isAdmin}
                            aria-label={`编辑 ${record.city} ${record.date} 回忆`}
                          >
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                          <button
                            className="grid h-11 w-11 place-items-center rounded-full text-[#74808A] transition hover:bg-[#F5D5DC]/40 hover:text-[#BA566F] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                            type="button"
                            onClick={() => handleDelete(record)}
                            disabled={!isAdmin || deletingMemoryId === record.id}
                            aria-label={`删除 ${record.city} ${record.date} 回忆`}
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        </>
                      ) : (
                        <span className="text-[10px] text-[#8A959E]">示例</span>
                      )}
                    </div>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-[#74808A]">{record.text}</p>
                  {recordPhotos.length > 0 && (
                    <div className={`mt-3 grid gap-1.5 ${expanded ? "grid-cols-6" : "grid-cols-5"}`}>
                      {recordPhotos.slice(0, expanded ? 12 : 10).map((photo, photoIndex) => (
                        <span
                          key={`${record.id}-timeline-photo-${photoIndex}`}
                          className="relative aspect-square overflow-hidden rounded-md border border-[#E1E5DF] bg-[#F3F4EF]"
                        >
                          <MemoryImage
                            src={photo}
                            alt={`${city.name} 历史照片 ${photoIndex + 1}`}
                            fit="cover"
                          />
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {showMemory && !formOpen && isAdmin && (
        <button
          className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#D9788F] px-4 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(217,120,143,0.24)] transition hover:bg-[#C9647D] active:bg-[#BA566F]"
          type="button"
          onClick={() => setFormOpen(true)}
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} />
          {isLit ? "添加回忆" : "添加回忆并点亮"}
        </button>
      )}

      {showMemory && !formOpen && !isAdmin && (
        <Link
          className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#D9788F] px-4 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(217,120,143,0.24)] transition hover:bg-[#C9647D] active:bg-[#BA566F]"
          href="/settings"
        >
          <Plus className="h-4 w-4" strokeWidth={1.75} />
          开启管理员模式，添加回忆
        </Link>
      )}

      <AnimatePresence initial={false}>
        {formOpen && (
          <motion.div
            key="memory-form"
            className="overflow-hidden"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={spring}
          >
            <div className="mt-4 space-y-3 border-t border-dashed border-[#E1E5DF] pt-4">
              <label className="block">
                <span className="text-xs font-medium text-[#74808A]">日期</span>
                <input
                  className="mt-1.5 min-h-11 w-full rounded-xl border border-[#E1E5DF] bg-white px-3 text-sm text-[#3F4B54] placeholder:text-[#8A959E] outline-none transition focus:border-[#DE8FA2]"
                  type="text"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  placeholder="2024.05.20"
                  inputMode="numeric"
                  maxLength={10}
                  aria-invalid={dateInvalid}
                  disabled={!isAdmin}
                />
                {dateInvalid && (
                  <span className="mt-1.5 block text-xs text-[#BA566F]">
                    请使用 2024.05.20 或 2024.5.20 格式
                  </span>
                )}
              </label>

              <label className="block">
                <span className="flex items-center justify-between gap-3 text-xs font-medium text-[#74808A]">
                  一句话回忆
                  <span className="font-normal text-[#8A959E]">
                    {text.length}/{memoryTextMaxLength}
                  </span>
                </span>
                <textarea
                  className="mt-1.5 w-full resize-none rounded-xl border border-[#E1E5DF] bg-white px-3 py-2.5 text-sm leading-6 text-[#3F4B54] placeholder:text-[#8A959E] outline-none transition focus:border-[#DE8FA2]"
                  rows={3}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder="写下这一刻……"
                  maxLength={memoryTextMaxLength}
                  disabled={!isAdmin}
                />
              </label>

              <div>
                <span className="text-xs font-medium text-[#74808A]">照片</span>
                <input
                  ref={fileInputRef}
                  className="hidden"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handlePickFile}
                  disabled={!isAdmin}
                />
                <button
                  className="mt-1.5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#E1E5DF] bg-white px-3 py-3 text-sm text-[#74808A] transition hover:border-[#DE8FA2] hover:text-[#B76A7B] disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={!isAdmin}
                >
                  {photoDrafts.length > 0 ? (
                    <span className="relative w-full">
                      <span className="grid grid-cols-4 gap-2">
                        {photoDrafts.slice(0, 8).map((photo, index) => (
                          <span
                            key={`${photo.previewUrl}-${index}`}
                            className="relative aspect-square overflow-hidden rounded-lg bg-[#F3F4EF]"
                          >
                            <LocalPrivacyImg
                              className="pixelated h-full w-full object-cover"
                              src={photo.previewUrl}
                              alt={photo.name || `照片预览 ${index + 1}`}
                            />
                          </span>
                        ))}
                      </span>
                      <span className="mt-2 block text-xs text-[#8A959E]">
                        已选择 {photoDrafts.length} 张
                      </span>
                      {isReadingPhoto && (
                        <span className="absolute inset-0 grid place-items-center bg-white/72 text-xs text-[#74808A]">
                          读取中
                        </span>
                      )}
                    </span>
                  ) : (
                    <>
                      <ImagePlus className="h-4 w-4" strokeWidth={1.75} />
                      选择本地图片，可多选
                    </>
                  )}
                </button>
                {photoError && (
                  <span className="mt-1.5 block text-xs text-[#BA566F]">{photoError}</span>
                )}
              </div>

              <div className="sticky bottom-0 -mx-5 flex items-center gap-2 border-t border-[#E1E5DF] bg-[#FAFBF7]/96 px-5 pb-1 pt-3 backdrop-blur lg:-mx-6 lg:px-6">
                <button
                  className="min-h-11 flex-1 rounded-xl bg-[#D9788F] px-3 text-sm font-semibold text-white transition hover:bg-[#C9647D] active:bg-[#BA566F] disabled:cursor-not-allowed disabled:border disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                  type="button"
                  onClick={handleSave}
                  disabled={!canSave}
                >
                  {isSaving ? "保存中" : isEditing ? "保存修改" : "保存回忆"}
                </button>
                <button
                  className="min-h-11 rounded-xl px-4 text-sm font-medium text-[#74808A] transition hover:bg-[#F3F4EF]"
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    resetForm(true);
                    setFormOpen(false);
                  }}
                >
                  取消
                </button>
              </div>
              {saveError && <p className="text-xs text-[#BA566F]">{saveError}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}

function MemoryImage({
  src,
  alt,
  dim = false,
  fit = "contain",
}: Readonly<{ src: string; alt: string; dim?: boolean; fit?: "contain" | "cover" }>) {
  const objectClass = fit === "cover" ? "object-cover" : "object-contain";
  const className = `pixelated h-full w-full ${objectClass} ${dim ? "opacity-50 grayscale" : ""}`;

  if (isBrowserImageUrl(src)) {
    return (
      <LocalPrivacyImg className={className} src={src} alt={alt} />
    );
  }

  return (
    <LocalPrivacyImage
      className={`pixelated ${objectClass} ${dim ? "opacity-50 grayscale" : ""}`}
      src={src}
      alt={alt}
      fill
      sizes="292px"
    />
  );
}

function LandmarkSprite({
  place,
  lit,
}: Readonly<{ place: Pick<ProvincePlace, "sprite" | "landmark">; lit: boolean }>) {
  const className = `pixelated h-full w-full object-contain transition duration-500 ${
    lit
      ? "drop-shadow-[0_10px_18px_rgba(90,102,112,0.14)]"
      : "opacity-50 grayscale drop-shadow-[0_8px_14px_rgba(90,102,112,0.08)]"
  }`;

  if (isDataImageUrl(place.sprite)) {
    return (
      <LocalPrivacyImg className={className} src={place.sprite} alt={place.landmark} />
    );
  }

  return (
    <Image
      className={className}
      src={place.sprite}
      alt={place.landmark}
      fill
      loading="eager"
      sizes="112px"
      unoptimized
    />
  );
}
