"use client";

import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  CalendarDays,
  ChevronDown,
  Download,
  Heart,
  Pencil,
  Plus,
  Settings,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Upload,
} from "lucide-react";
import { cities } from "@/data/cities";
import {
  MemoryPageShell,
  SubpageHeader,
  type MemoryHeaderTone,
  type MemoryNavKey,
} from "@/components/MemoryNav";
import {
  type LocalMemoryStore,
} from "@/data/progress";
import {
  getMemoriesState,
  loadMemories,
  setMemories,
  useMemories,
} from "@/lib/client/memoriesStore";
import {
  readAppSettings,
  writeAppSettings,
  defaultAnniversaryDate,
  defaultAnniversaryLabel,
  defaultCoupleLogo,
  defaultWeatherCityIds,
  maxWeatherCities,
  type AppSettings,
  type LoginPhotoText,
} from "@/data/appSettings";
import {
  deleteLoginPhotoText,
  deleteLoginPhoto,
  loginPhotosUpdatedEvent,
  readLoginPhotoTexts,
  readLoginPhotos,
  writeLoginPhotoText,
  writeLoginPhoto,
} from "@/data/loginPhotoStore";
import {
  adminModeUpdatedEvent,
  readAdminMode,
  writeAdminMode,
} from "@/data/adminMode";
import { LocalPrivacyImage } from "@/components/LocalPrivacyImage";

type StoredItem = {
  id: string;
  title: string;
  date?: string;
  note: string;
  cityId?: string;
};
type CityAssetStore = Record<string, string>;

type ToolConfig = {
  active: MemoryNavKey;
  icon: typeof Heart;
  title: string;
  subtitle: string;
  storageKey: string;
  kind: "favorite" | "anniversary" | "capsule";
  tone: MemoryHeaderTone;
};

const configs = {
  favorite: {
    active: "favorites",
    icon: Heart,
    title: "地点收藏",
    subtitle: "先收好想一起去的地方，不点亮地图。",
    storageKey: "mapofus:favorites",
    kind: "favorite",
    tone: "rose",
  },
  anniversary: {
    active: "anniversaries",
    icon: CalendarDays,
    title: "纪念日",
    subtitle: "把重要的日子放在这里，慢慢倒数。",
    storageKey: "mapofus:anniversaries",
    kind: "anniversary",
    tone: "sky",
  },
  capsule: {
    active: "capsule",
    icon: Archive,
    title: "时光宝盒",
    subtitle: "存放不一定属于某座城市的小秘密。",
    storageKey: "mapofus:capsules",
    kind: "capsule",
    tone: "sage",
  },
} satisfies Record<string, ToolConfig>;

const auxiliaryStorageKeys = ["mapofus:favorites", "mapofus:anniversaries", "mapofus:capsules"] as const;
const loginPhotoVersion = "placeholder-20260601";
const loginPhotoFallback = (fileName: string) => `/photos/login/${fileName}.jpg?v=${loginPhotoVersion}`;

const loginPhotoSlots = [
  { id: "hangzhou", city: "杭州", label: "春日湖畔", fallback: loginPhotoFallback("hangzhou") },
  { id: "shanghai", city: "上海", label: "外滩傍晚", fallback: loginPhotoFallback("shanghai") },
  { id: "macau", city: "澳门", label: "旧城花影", fallback: loginPhotoFallback("macau") },
  { id: "hongkong", city: "香港", label: "夜色亮起", fallback: loginPhotoFallback("hongkong") },
  { id: "qingdao", city: "青岛", label: "海风经过", fallback: loginPhotoFallback("qingdao") },
  { id: "zhengzhou", city: "郑州", label: "见面那天", fallback: loginPhotoFallback("zhengzhou") },
  { id: "zhuhai", city: "珠海", label: "海边散步", fallback: loginPhotoFallback("zhuhai") },
  { id: "guangzhou", city: "广州", label: "旧街热气", fallback: loginPhotoFallback("guangzhou") },
  { id: "jinan", city: "济南", label: "泉边小记", fallback: loginPhotoFallback("jinan") },
] as const;

const readItems = (key: string): StoredItem[] => {
  if (typeof window === "undefined") return [];

  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? "[]") as unknown;

    return Array.isArray(parsed) ? parsed.filter((item): item is StoredItem => typeof item === "object" && item !== null && "id" in item) : [];
  } catch {
    return [];
  }
};

const writeItems = (key: string, items: StoredItem[]) => {
  window.localStorage.setItem(key, JSON.stringify(items));
};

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

const readJsonArray = (key: string) => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? "[]") as unknown;

    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const imageFileToSettingImage = (file: File) =>
  new Promise<string>((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("请选择图片文件"));
      return;
    }

    const url = URL.createObjectURL(file);
    const image = new window.Image();

    image.addEventListener("load", () => {
      const maxSize = 1800;
      const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");

      URL.revokeObjectURL(url);

      if (!context) {
        reject(new Error("浏览器无法处理这张图片"));
        return;
      }

      canvas.width = width;
      canvas.height = height;
      context.drawImage(image, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", 0.88));
    });

    image.addEventListener("error", () => {
      URL.revokeObjectURL(url);
      reject(new Error("图片读取失败，请重新选择"));
    });

    image.src = url;
  });

const normalizeAppSettings = (value: unknown): AppSettings => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {};

  const settings = value as AppSettings & { loginCoverImage?: string };
  const loginPhotos =
    settings.loginPhotos && typeof settings.loginPhotos === "object" && !Array.isArray(settings.loginPhotos)
      ? Object.fromEntries(
          Object.entries(settings.loginPhotos).filter(
            ([key, photo]) =>
              loginPhotoSlots.some((slot) => slot.id === key) &&
              typeof photo === "string" &&
              photo.startsWith("data:image/"),
          ),
        )
      : {};
  const loginPhotoTexts =
    settings.loginPhotoTexts && typeof settings.loginPhotoTexts === "object" && !Array.isArray(settings.loginPhotoTexts)
      ? Object.fromEntries(
          Object.entries(settings.loginPhotoTexts)
            .filter(([key]) => loginPhotoSlots.some((slot) => slot.id === key))
            .map(([key, value]) => {
              if (typeof value !== "object" || value === null || Array.isArray(value)) return [key, {}];
              const item = value as LoginPhotoText;

              return [
                key,
                {
                  city: typeof item.city === "string" ? item.city : undefined,
                  label: typeof item.label === "string" ? item.label : undefined,
                },
              ];
            }),
        )
      : {};

  if (
    Object.keys(loginPhotos).length === 0 &&
    typeof settings.loginCoverImage === "string" &&
    settings.loginCoverImage.startsWith("data:image/")
  ) {
    return { loginPhotos: { hangzhou: settings.loginCoverImage }, loginPhotoTexts };
  }

  return { loginPhotos, loginPhotoTexts };
};

const daysUntil = (value?: string) => {
  if (!value || !/^\d{4}\.\d{2}\.\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split(".").map(Number);
  const target = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return Math.ceil((target.getTime() - today.getTime()) / 86_400_000);
};

function MemoryToolPage({ config }: Readonly<{ config: ToolConfig }>) {
  const Icon = config.icon;
  const isAdmin = useAdminMode();
  const [items, setItems] = useState<StoredItem[]>([]);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [cityId, setCityId] = useState(cities[0]?.id ?? "");
  const [editingId, setEditingId] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setItems(readItems(config.storageKey));
    }, 0);

    return () => window.clearTimeout(timer);
  }, [config.storageKey]);

  const cityOptions = useMemo(
    () =>
      cities
        .filter((city) => city.kind !== "hike")
        .sort((a, b) => a.name.localeCompare(b.name, "zh-Hans-CN")),
    [],
  );
  const hikeOptions = useMemo(
    () =>
      cities
        .filter((city) => city.kind === "hike")
        .sort((a, b) => a.name.localeCompare(b.name, "zh-Hans-CN")),
    [],
  );
  const canSave = title.trim().length > 0;

  const resetForm = () => {
    setTitle("");
    setDate("");
    setNote("");
    setEditingId("");
  };

  const save = () => {
    if (!isAdmin) return;
    if (!canSave) return;

    const item = {
      id: editingId || `${config.kind}-${Date.now()}`,
      title: title.trim(),
      date: date.trim(),
      note: note.trim(),
      cityId: config.kind === "favorite" ? cityId : undefined,
    };
    const nextItems = editingId
      ? items.map((current) => (current.id === editingId ? item : current))
      : [item, ...items];

    setItems(nextItems);
    writeItems(config.storageKey, nextItems);
    resetForm();
  };

  const startEdit = (item: StoredItem) => {
    if (!isAdmin) return;
    setEditingId(item.id);
    setTitle(item.title);
    setDate(item.date ?? "");
    setNote(item.note);
    if (item.cityId) setCityId(item.cityId);
  };

  const remove = (id: string) => {
    if (!isAdmin) return;
    const nextItems = items.filter((item) => item.id !== id);
    setItems(nextItems);
    writeItems(config.storageKey, nextItems);
    if (editingId === id) resetForm();
  };

  return (
    <MemoryPageShell active={config.active}>
      <div className="mx-auto max-w-5xl">
        <SubpageHeader
          icon={Icon}
          title={config.title}
          subtitle={config.subtitle}
          tone={config.tone}
          right={
            <span className="rounded-full border border-[#E1E5DF] bg-white/70 px-3 py-1.5 text-xs font-semibold text-[#74808A]">
              {items.length} 条
            </span>
          }
        />

        <section className="mt-8 grid gap-5 lg:grid-cols-[340px_1fr]">
          <div className="h-fit rounded-2xl border border-[#5A6670]/10 bg-white/82 p-5 shadow-[0_14px_32px_rgba(90,102,112,0.06)] backdrop-blur">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-[#3F4B54]">{editingId ? "编辑" : "新增"}</p>
              {!isAdmin && <span className="text-xs font-semibold text-[#8A959E]">管理员锁定</span>}
            </div>
            <input
              className="mt-4 min-h-11 w-full rounded-xl border border-[#E1E5DF] bg-[#FAFBF7]/80 px-3 py-2 text-sm text-[#3F4B54] outline-none transition placeholder:text-[#8A959E] focus:border-[#D9788F] focus:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={config.kind === "favorite" ? "想去的地方" : "标题"}
              disabled={!isAdmin}
            />
            {config.kind === "favorite" && (
              <select
                className="mt-3 min-h-11 w-full rounded-xl border border-[#E1E5DF] bg-[#FAFBF7]/80 px-3 py-2 text-sm text-[#3F4B54] outline-none transition focus:border-[#D9788F] focus:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                value={cityId}
                onChange={(event) => setCityId(event.target.value)}
                disabled={!isAdmin}
              >
                <optgroup label="城市">
                  {cityOptions.map((city) => (
                    <option key={city.id} value={city.id}>
                      {city.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="爬山">
                  {hikeOptions.map((city) => (
                    <option key={city.id} value={city.id}>
                      {city.name}
                    </option>
                  ))}
                </optgroup>
              </select>
            )}
            {config.kind !== "favorite" && (
              <input
                className="mt-3 min-h-11 w-full rounded-xl border border-[#E1E5DF] bg-[#FAFBF7]/80 px-3 py-2 text-sm text-[#3F4B54] outline-none transition placeholder:text-[#8A959E] focus:border-[#D9788F] focus:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                placeholder="2026.05.20"
                maxLength={10}
                disabled={!isAdmin}
              />
            )}
            <textarea
              className="mt-3 w-full resize-none rounded-xl border border-[#E1E5DF] bg-[#FAFBF7]/80 px-3 py-2 text-sm leading-relaxed text-[#3F4B54] outline-none transition placeholder:text-[#8A959E] focus:border-[#D9788F] focus:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
              rows={4}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="写一点备注……"
              disabled={!isAdmin}
            />
            <button
              className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-transparent bg-[#D9788F] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#C9647D] active:bg-[#BA566F] disabled:cursor-default disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
              type="button"
              onClick={save}
              disabled={!isAdmin || !canSave}
            >
              <Plus className="h-4 w-4" />
              {editingId ? "保存修改" : "保存"}
            </button>
            {editingId && (
              <button
                className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-[#74808A] transition hover:bg-[#F3F4EF] hover:text-[#3F4B54]"
                type="button"
                onClick={resetForm}
              >
                取消编辑
              </button>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {items.map((item) => {
              const city = cities.find((candidate) => candidate.id === item.cityId);
              const leftDays = daysUntil(item.date);

              return (
                <article
                  key={item.id}
                  className="rounded-2xl border border-[#5A6670]/10 bg-white/82 p-5 shadow-[0_14px_32px_rgba(90,102,112,0.06)] backdrop-blur"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-semibold text-[#3F4B54]">{item.title}</h2>
                      {city && <p className="mt-1 text-sm font-medium text-[#4E7B96]">{city.name}</p>}
                      {item.date && <p className="mt-1 text-sm text-[#74808A]">{item.date}</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        className="grid h-11 w-11 place-items-center rounded-xl text-[#74808A] transition hover:bg-[#F3F4EF] hover:text-[#3F4B54] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                        type="button"
                        onClick={() => startEdit(item)}
                        aria-label="编辑"
                        disabled={!isAdmin}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        className="grid h-11 w-11 place-items-center rounded-xl text-[#74808A] transition hover:bg-[#F5D5DC]/45 hover:text-[#BA566F] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                        type="button"
                        onClick={() => remove(item.id)}
                        aria-label="删除"
                        disabled={!isAdmin}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  {leftDays !== null && (
                    <p className="mt-3 text-sm font-semibold text-[#D9788F]">
                      {leftDays >= 0 ? `还有 ${leftDays} 天` : `已经过去 ${Math.abs(leftDays)} 天`}
                    </p>
                  )}
                  {item.note && (
                    <p className="mt-3 text-sm leading-relaxed text-[#5A6670]">{item.note}</p>
                  )}
                </article>
              );
            })}
            {items.length === 0 && (
              <div className="rounded-2xl border border-dashed border-[#E1E5DF] px-6 py-12 text-center text-sm font-medium text-[#74808A] md:col-span-2">
                这里还空着，先放下第一条吧。
              </div>
            )}
          </div>
        </section>
      </div>
    </MemoryPageShell>
  );
}

export function FavoritesPage() {
  return <MemoryToolPage config={configs.favorite} />;
}

export function AnniversariesPage() {
  return <MemoryToolPage config={configs.anniversary} />;
}

export function TimeCapsulePage() {
  return <MemoryToolPage config={configs.capsule} />;
}

export function SettingsPage() {
  const isAdmin = useAdminMode();
  const { memories: sharedMemories } = useMemories();
  const memoryCount = useMemo(
    () => Object.values(sharedMemories).flat().length,
    [sharedMemories],
  );
  const [appSettings, setAppSettings] = useState<AppSettings>({});
  const [loginPhotos, setLoginPhotos] = useState<Record<string, string>>({});
  const [adminCode, setAdminCode] = useState("");
  const [adminError, setAdminError] = useState("");
  const [status, setStatus] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [newEntryPassword, setNewEntryPassword] = useState("");
  const [newAdminPassword, setNewAdminPassword] = useState("");
  const [canPersistPassword, setCanPersistPassword] = useState<boolean | null>(null);
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(["security"]));
  const importInputRef = useRef<HTMLInputElement>(null);
  const cityOptions = useMemo(
    () =>
      cities
        .filter((city) => city.kind !== "hike")
        .sort((a, b) => a.name.localeCompare(b.name, "zh-Hans-CN")),
    [],
  );
  const hikeOptions = useMemo(
    () =>
      cities
        .filter((city) => city.kind === "hike")
        .sort((a, b) => a.name.localeCompare(b.name, "zh-Hans-CN")),
    [],
  );

  const loadMemoryCount = async () => {
    const memories = (await loadMemories(true)) ?? getMemoriesState().memories;

    return memories;
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const settings = readAppSettings();
      const legacyPhotos = settings.loginPhotos ?? {};
      const nextSettings = { ...settings, loginPhotos: undefined };

      setAppSettings(nextSettings);
      void Promise.all(Object.entries(legacyPhotos).map(([slotId, image]) => writeLoginPhoto(slotId, image)))
        .then(async () => {
          if (Object.keys(legacyPhotos).length > 0) writeAppSettings(nextSettings);
          setLoginPhotos(await readLoginPhotos());
          const loginPhotoTexts = await readLoginPhotoTexts();
          setAppSettings((current) => ({ ...current, loginPhotoTexts }));
        })
        .catch(() => {
          setLoginPhotos(legacyPhotos);
        });
    }, 0);

    const handleLoginPhotosUpdate = () => {
      void readLoginPhotos().then(setLoginPhotos).catch(() => setLoginPhotos({}));
      void readLoginPhotoTexts()
        .then((texts) => setAppSettings((current) => ({ ...current, loginPhotoTexts: texts })))
        .catch(() => {});
    };

    window.addEventListener(loginPhotosUpdatedEvent, handleLoginPhotosUpdate);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(loginPhotosUpdatedEvent, handleLoginPhotosUpdate);
    };
  }, []);

  useEffect(() => {
    if (!isAdmin) return;

    let cancelled = false;

    void fetch("/api/auth/password", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        const data = (await response.json().catch(() => null)) as { canPersist?: unknown } | null;

        return typeof data?.canPersist === "boolean" ? data.canPersist : null;
      })
      .then((value) => {
        if (!cancelled) setCanPersistPassword(value);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const updateLoginPhoto = async (slotId: string, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!isAdmin) {
      setStatus("请先进入管理员模式");
      event.target.value = "";
      return;
    }
    if (!file || isWorking) return;

    setIsWorking(true);
    setStatus("");

    try {
      const image = await imageFileToSettingImage(file);
      await writeLoginPhoto(slotId, image);
      setLoginPhotos(await readLoginPhotos());
      setStatus("登录照片已更新");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "登录照片更新失败，请选择一张图片");
    } finally {
      setIsWorking(false);
      event.target.value = "";
    }
  };

  const resetLoginPhoto = (slotId: string) => {
    if (!isAdmin) {
      setStatus("请先进入管理员模式");
      return;
    }

    void deleteLoginPhoto(slotId)
      .then(async () => {
        setLoginPhotos(await readLoginPhotos());
        setStatus("登录照片已恢复默认");
      })
      .catch((error) => setStatus(error instanceof Error ? error.message : "登录照片恢复失败，请稍后再试"));
  };

  const updateLoginPhotoText = (slotId: string, field: keyof LoginPhotoText, value: string) => {
    if (!isAdmin) {
      setStatus("请先进入管理员模式");
      return;
    }

    const nextText = {
      ...(appSettings.loginPhotoTexts?.[slotId] ?? {}),
      [field]: value,
    };
    const nextSettings = {
      ...appSettings,
      loginPhotoTexts: {
        ...(appSettings.loginPhotoTexts ?? {}),
        [slotId]: nextText,
      },
    };

    setAppSettings(nextSettings);
    void writeLoginPhotoText(slotId, nextText)
      .then(() => setStatus("登录文字已更新"))
      .catch((error) => setStatus(error instanceof Error ? error.message : "登录文字更新失败，请稍后再试"));
  };

  const resetLoginPhotoText = (slotId: string) => {
    if (!isAdmin) {
      setStatus("请先进入管理员模式");
      return;
    }

    const nextTexts = { ...(appSettings.loginPhotoTexts ?? {}) };
    delete nextTexts[slotId];

    setAppSettings({ ...appSettings, loginPhotoTexts: nextTexts });
    void deleteLoginPhotoText(slotId)
      .then(() => setStatus("登录文字已恢复默认"))
      .catch((error) => setStatus(error instanceof Error ? error.message : "登录文字恢复失败，请稍后再试"));
  };

  const anniversaryDate = appSettings.anniversaryDate ?? "";
  const anniversaryLabel = appSettings.anniversaryLabel ?? "";
  const weatherCityIds = appSettings.weatherCityIds ?? defaultWeatherCityIds;

  const updateBasicSetting = (patch: Partial<AppSettings>) => {
    if (!isAdmin) {
      setStatus("请先进入管理员模式");
      return;
    }

    const next = { ...appSettings, ...patch };
    setAppSettings(next);
    writeAppSettings(next);
    setStatus("基础设置已更新");
  };

  const updateWeatherCity = (index: number, cityId: string) => {
    const nextIds = Array.from({ length: maxWeatherCities }, (_, i) =>
      i === index ? cityId : weatherCityIds[i] ?? defaultWeatherCityIds[i],
    );
    updateBasicSetting({ weatherCityIds: nextIds });
  };

  const coupleLogo = appSettings.coupleLogo ?? defaultCoupleLogo;

  const updateCoupleLogo = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!isAdmin) {
      setStatus("请先进入管理员模式");
      event.target.value = "";
      return;
    }
    if (!file || isWorking) return;

    setIsWorking(true);
    setStatus("");

    try {
      const image = await imageFileToSettingImage(file);
      updateBasicSetting({ coupleLogo: image });
      setStatus("头像图标已更新");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "头像图标更新失败，请选择一张图片");
    } finally {
      setIsWorking(false);
      event.target.value = "";
    }
  };

  const resetCoupleLogo = () => {
    if (!isAdmin) {
      setStatus("请先进入管理员模式");
      return;
    }
    updateBasicSetting({ coupleLogo: undefined });
    setStatus("头像图标已恢复默认");
  };

  const savePassword = async (target: "site" | "admin", value: string) => {
    if (!isAdmin) {
      setStatus("请先进入管理员模式");
      return;
    }

    const trimmed = value.trim();
    if (!trimmed) {
      setStatus("请输入新密码");
      return;
    }
    if (target === "site" && !/^\d{4}$/.test(trimmed)) {
      setStatus("进入密码必须是 4 位数字（例如 1223）");
      return;
    }
    if (target === "admin" && (trimmed.length < 6 || trimmed.length > 64 || /\s/.test(trimmed))) {
      setStatus("管理员密码需为 6-64 位，且不能包含空格");
      return;
    }

    setIsWorking(true);
    const response = await fetch("/api/auth/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target, newPassword: trimmed }),
    }).catch(() => null);
    setIsWorking(false);

    if (!response) {
      setStatus("网络异常，请稍后重试");
      return;
    }

    const data = (await response.json().catch(() => null)) as { error?: string } | null;

    if (response.ok) {
      setStatus(target === "site" ? "进入密码已修改" : "管理员密码已修改");
      if (target === "site") setNewEntryPassword("");
      else setNewAdminPassword("");
      return;
    }

    if (response.status === 403) {
      setStatus("管理员会话已过期，请重新开启管理员模式");
      return;
    }

    setStatus(data?.error ?? "密码修改失败，请重试");
  };

  const exportLocalData = async () => {
    if (!isAdmin) {
      setStatus("请先进入管理员模式");
      return;
    }

    setIsWorking(true);
    setStatus("");

    const memories = await loadMemoryCount();
    const assetResponse = await fetch("/api/city-assets", { cache: "no-store" }).catch(() => null);
    const assetData = (await assetResponse?.json().catch(() => null)) as { assets?: CityAssetStore } | null;
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      memories,
      cityAssets: assetData?.assets ?? {},
      auxiliary: Object.fromEntries(auxiliaryStorageKeys.map((key) => [key, readJsonArray(key)])),
      settings: {
        ...readAppSettings(),
        loginPhotos: await readLoginPhotos(),
        loginPhotoTexts: await readLoginPhotoTexts(),
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement("a");
    link.href = url;
    link.download = `map-of-us-backup-${stamp}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setStatus("已导出完整备份");
    setIsWorking(false);
  };

  const importLocalData = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!isAdmin) {
      setStatus("请先进入管理员模式");
      if (importInputRef.current) importInputRef.current.value = "";
      return;
    }
    if (!file || isWorking) return;

    setIsWorking(true);
    setStatus("");

    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("Invalid backup");
      }

      const payload = parsed as {
        memories?: unknown;
        cityAssets?: unknown;
        auxiliary?: Record<string, unknown>;
        settings?: unknown;
      };
      const [memoryResponse, assetResponse] = await Promise.all([
        fetch("/api/memories", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ memories: payload.memories ?? {} }),
        }),
        fetch("/api/city-assets", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ assets: payload.cityAssets ?? {} }),
        }),
      ]);

      if (!memoryResponse.ok || !assetResponse.ok) throw new Error("Import failed");

      const data = (await memoryResponse.json()) as { memories: LocalMemoryStore };
      auxiliaryStorageKeys.forEach((key) => {
        const value = payload.auxiliary?.[key];
        if (Array.isArray(value)) window.localStorage.setItem(key, JSON.stringify(value));
      });
      if (payload.settings) {
        const nextSettings = normalizeAppSettings(payload.settings);
        await Promise.all(
          Object.entries(nextSettings.loginPhotos ?? {}).map(([slotId, image]) => writeLoginPhoto(slotId, image)),
        );
        await Promise.all(
          Object.entries(nextSettings.loginPhotoTexts ?? {}).map(([slotId, text]) => writeLoginPhotoText(slotId, text)),
        );
        const settingsWithoutPhotos = { ...nextSettings, loginPhotos: undefined };
        writeAppSettings(settingsWithoutPhotos);
        setAppSettings(settingsWithoutPhotos);
        setLoginPhotos(await readLoginPhotos());
      }
      setMemories(data.memories);
      setStatus("导入完成，地图和回忆记录已刷新");
    } catch {
      setStatus("导入失败，请确认选择的是 Map of Us 备份文件");
    } finally {
      setIsWorking(false);
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  const unlockAdmin = async () => {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "admin", password: adminCode }),
    }).catch(() => null);

    if (response?.ok) {
      writeAdminMode(true);
      setAdminCode("");
      setAdminError("");
      setStatus("管理员模式已开启");
      return;
    }

    setAdminError(response?.status === 503 ? "管理员认证未配置" : "密码不对");
  };

  const lockAdmin = () => {
    void fetch("/api/auth/login", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "admin" }),
    }).catch(() => null);
    writeAdminMode(false);
    setAdminCode("");
    setAdminError("");
    setStatus("管理员模式已关闭");
  };

  const toggleGroup = (groupId: string) => {
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);

      return next;
    });
  };

  const groupHeader = (
    id: string,
    title: string,
    subtitle: string,
    GroupIcon: typeof Settings,
  ) => {
    const open = openGroups.has(id);

    return (
      <button
        className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-4 text-left transition hover:bg-white/55"
        type="button"
        onClick={() => toggleGroup(id)}
        aria-expanded={open}
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#D8E8F1] bg-[#EBF3F8] text-[#4E7B96]">
            <GroupIcon className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <span className="min-w-0">
            <span className="block text-base font-semibold text-[#3F4B54]">{title}</span>
            <span className="mt-0.5 block truncate text-xs font-medium text-[#74808A]">
              {subtitle}
            </span>
          </span>
        </span>
        <ChevronDown
          className={`h-5 w-5 shrink-0 text-[#74808A] transition ${open ? "" : "-rotate-90"}`}
          strokeWidth={1.75}
        />
      </button>
    );
  };

  return (
    <MemoryPageShell active="settings">
      <div className="mx-auto max-w-5xl">
        <SubpageHeader
          icon={Settings}
          title="设置"
          subtitle="管理密码、站点内容和本地数据备份。"
          tone="sky"
        />

        <div className="mt-8 space-y-4">
          <section className="overflow-hidden rounded-2xl border border-[#5A6670]/10 bg-white/82 shadow-[0_14px_32px_rgba(90,102,112,0.06)] backdrop-blur">
            {groupHeader(
              "security",
              "管理员与密码安全",
              "开启管理员模式，修改进入密码与管理员密码。",
              ShieldCheck,
            )}
            {openGroups.has("security") && (
              <div className="space-y-6 border-t border-[#5A6670]/8 px-5 py-5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${
                        isAdmin
                          ? "border-[#D9EAD3] bg-[#EAF3E7] text-[#4F7A57]"
                          : "border-[#F5D5DC] bg-[#F5D5DC]/55 text-[#D9788F]"
                      }`}
                    >
                      {isAdmin ? (
                        <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
                      ) : (
                        <ShieldOff className="h-5 w-5" strokeWidth={1.75} />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#3F4B54]">管理员模式</p>
                      <p className="mt-1 text-xs font-medium leading-relaxed text-[#74808A]">
                        {isAdmin
                          ? "已开启，可以编辑和导入数据。"
                          : "未开启，设置改动和删除操作已锁定。"}
                      </p>
                    </div>
                  </div>

                  {isAdmin ? (
                    <button
                      className="min-h-11 rounded-xl border border-[#E1E5DF] bg-white/70 px-4 py-2 text-sm font-semibold text-[#3F4B54] transition hover:bg-white"
                      type="button"
                      onClick={lockAdmin}
                    >
                      退出管理员
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        className="min-h-11 w-40 rounded-xl border border-[#E1E5DF] bg-[#FAFBF7]/80 px-3 text-sm text-[#3F4B54] outline-none transition placeholder:text-[#8A959E] focus:border-[#D9788F] focus:bg-white"
                        value={adminCode}
                        onChange={(event) => {
                          setAdminCode(event.target.value);
                          setAdminError("");
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && adminCode.trim()) void unlockAdmin();
                        }}
                        placeholder="管理员密码"
                        type="password"
                      />
                      <button
                        className="min-h-11 rounded-xl border border-transparent bg-[#D9788F] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#C9647D] active:bg-[#BA566F] disabled:cursor-default disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                        type="button"
                        onClick={() => void unlockAdmin()}
                        disabled={!adminCode.trim()}
                      >
                        开启
                      </button>
                      {adminError && (
                        <span className="text-xs font-semibold text-[#BA566F]">{adminError}</span>
                      )}
                    </div>
                  )}
                </div>

                <div className="border-t border-[#5A6670]/8 pt-6">
                  <p className="text-sm font-semibold text-[#3F4B54]">密码设置</p>
                  <p className="mt-2 text-sm leading-relaxed text-[#74808A]">
                    修改打开应用的进入密码和管理员密码。修改后立即生效，下次打开也用新密码。需要先开启管理员模式。
                  </p>
                  {canPersistPassword === false && (
                    <p className="mt-3 rounded-xl border border-[#F5D5DC] bg-[#F5D5DC]/35 px-3 py-2 text-xs font-semibold leading-relaxed text-[#8A5A64]">
                      当前为云端部署，密码由 Vercel 环境变量管理。请前往 Vercel 后台修改
                      SITE_PASSWORD / ADMIN_PASSWORD 后重新部署。
                    </p>
                  )}

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div className="grid gap-1.5">
                      <span className="text-xs font-semibold text-[#74808A]">
                        进入密码（你们在一起的日期，如 1223）
                      </span>
                      <div className="flex gap-2">
                        <input
                          className="min-h-11 w-full rounded-xl border border-[#E1E5DF] bg-[#FAFBF7]/80 px-3 text-sm text-[#3F4B54] outline-none transition placeholder:text-[#8A959E] focus:border-[#D9788F] focus:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                          value={newEntryPassword}
                          onChange={(event) =>
                            setNewEntryPassword(event.target.value.replace(/\D/g, "").slice(0, 4))
                          }
                          inputMode="numeric"
                          placeholder="如 1223"
                          maxLength={4}
                          disabled={!isAdmin}
                        />
                        <button
                          type="button"
                          className="shrink-0 rounded-xl border border-transparent bg-[#D9788F] min-h-11 px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#C9647D] active:bg-[#BA566F] disabled:cursor-default disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                          onClick={() => void savePassword("site", newEntryPassword)}
                          disabled={!isAdmin || isWorking || canPersistPassword === false}
                        >
                          保存
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-1.5">
                      <span className="text-xs font-semibold text-[#74808A]">
                        管理员密码（自己设置）
                      </span>
                      <div className="flex gap-2">
                        <input
                          className="min-h-11 w-full rounded-xl border border-[#E1E5DF] bg-[#FAFBF7]/80 px-3 text-sm text-[#3F4B54] outline-none transition placeholder:text-[#8A959E] focus:border-[#D9788F] focus:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                          value={newAdminPassword}
                          onChange={(event) => setNewAdminPassword(event.target.value)}
                          type="password"
                          placeholder="新的管理员密码"
                          disabled={!isAdmin}
                        />
                        <button
                          type="button"
                          className="shrink-0 rounded-xl border border-transparent bg-[#D9788F] min-h-11 px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#C9647D] active:bg-[#BA566F] disabled:cursor-default disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                          onClick={() => void savePassword("admin", newAdminPassword)}
                          disabled={!isAdmin || isWorking || canPersistPassword === false}
                        >
                          保存
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-2xl border border-[#5A6670]/10 bg-white/82 shadow-[0_14px_32px_rgba(90,102,112,0.06)] backdrop-blur">
            {groupHeader(
              "site",
              "站点与天气基础设置",
              "纪念日、天气城市、头像图标与登录照片。",
              Settings,
            )}
            {openGroups.has("site") && (
              <div className="space-y-6 border-t border-[#5A6670]/8 px-5 py-5 sm:px-6">
                <div>
                  <p className="text-sm font-semibold text-[#3F4B54]">基础设置</p>
                  <p className="mt-2 text-sm leading-relaxed text-[#74808A]">
                    标题、纪念日，以及首页“沿途天气”显示的城市，都可以在这里改成你自己的。
                  </p>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <label className="grid gap-1">
                      <span className="text-xs font-semibold text-[#74808A]">纪念日名称</span>
                      <input
                        className="min-h-11 rounded-xl border border-[#E1E5DF] bg-[#FAFBF7]/80 px-3 text-sm text-[#3F4B54] outline-none transition placeholder:text-[#8A959E] focus:border-[#D9788F] focus:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                        value={anniversaryLabel}
                        placeholder={defaultAnniversaryLabel}
                        onChange={(event) =>
                          updateBasicSetting({ anniversaryLabel: event.target.value })
                        }
                        disabled={!isAdmin}
                      />
                    </label>
                    <label className="grid gap-1">
                      <span className="text-xs font-semibold text-[#74808A]">
                        纪念日开始日期（如 2025.12.23）
                      </span>
                      <input
                        className="min-h-11 rounded-xl border border-[#E1E5DF] bg-[#FAFBF7]/80 px-3 text-sm text-[#3F4B54] outline-none transition placeholder:text-[#8A959E] focus:border-[#D9788F] focus:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                        value={anniversaryDate}
                        placeholder={defaultAnniversaryDate}
                        onChange={(event) =>
                          updateBasicSetting({ anniversaryDate: event.target.value })
                        }
                        disabled={!isAdmin}
                      />
                    </label>
                  </div>

                  <div className="mt-4">
                    <p className="text-xs font-semibold text-[#74808A]">
                      沿途天气城市（最多 {maxWeatherCities} 个）
                    </p>
                    <div className="mt-2 grid gap-2 sm:grid-cols-3">
                      {Array.from({ length: maxWeatherCities }).map((_, index) => (
                        <select
                          key={`weather-slot-${index}`}
                          className="min-h-11 rounded-xl border border-[#E1E5DF] bg-[#FAFBF7]/80 px-3 text-sm text-[#3F4B54] outline-none transition focus:border-[#D9788F] focus:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                          value={weatherCityIds[index] ?? ""}
                          onChange={(event) => updateWeatherCity(index, event.target.value)}
                          disabled={!isAdmin}
                        >
                          <optgroup label="城市">
                            {cityOptions.map((city) => (
                              <option key={city.id} value={city.id}>
                                {city.name}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="爬山">
                            {hikeOptions.map((city) => (
                              <option key={city.id} value={city.id}>
                                {city.name}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4">
                    <p className="text-xs font-semibold text-[#74808A]">右下角头像图标</p>
                    <div className="mt-2 flex items-center gap-4">
                      <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-[#E1E5DF] bg-white/60">
                        <LocalPrivacyImage
                          src={coupleLogo}
                          alt="头像图标预览"
                          fill
                          sizes="80px"
                          className="object-contain"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          className={`inline-flex min-h-11 cursor-pointer items-center rounded-xl border px-4 py-2 text-sm font-semibold transition ${
                            isAdmin
                              ? "border-[#E1E5DF] bg-white/70 text-[#3F4B54] hover:bg-white"
                              : "pointer-events-none border-[#E1E5DF] bg-[#EFF1ED] text-[#8B959C]"
                          }`}
                        >
                          上传图片
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={updateCoupleLogo}
                            disabled={!isAdmin}
                          />
                        </label>
                        <button
                          type="button"
                          className="rounded-xl border border-[#E1E5DF] bg-white/70 min-h-11 px-4 py-2 text-sm font-semibold text-[#3F4B54] transition hover:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                          onClick={resetCoupleLogo}
                          disabled={!isAdmin}
                        >
                          恢复默认
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="border-t border-[#5A6670]/8 pt-6">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#3F4B54]">登录照片</p>
                      <p className="mt-2 text-sm leading-relaxed text-[#74808A]">
                        对应登录界面底部的 9 张照片。替换某一格后，大背景、相框和缩略图都会同步使用这一张。
                      </p>
                    </div>
                    <p className="text-xs font-semibold text-[#74808A]">
                      已自定义 {Object.keys(loginPhotos).length} / {loginPhotoSlots.length}
                    </p>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {loginPhotoSlots.map((slot) => {
                      const customPhoto = loginPhotos[slot.id];
                      const customText = appSettings.loginPhotoTexts?.[slot.id];
                      const src = customPhoto ?? slot.fallback;
                      const titleValue = customText?.city ?? slot.city;
                      const labelValue = customText?.label ?? slot.label;

                      return (
                        <div className="rounded-xl bg-[#F7F8F4] p-3" key={slot.id}>
                          <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-[#E8F1F6]">
                            <LocalPrivacyImage
                              className="h-full w-full object-cover"
                              src={src}
                              alt={`${slot.city} 登录照片预览`}
                              fill
                              sizes="(max-width: 768px) 50vw, 260px"
                            />
                          </div>
                          <div className="mt-3 grid gap-2">
                            <label className="grid gap-1">
                              <span className="text-xs font-semibold text-[#74808A]">标题</span>
                              <input
                                className="min-h-11 rounded-xl border border-[#E1E5DF] bg-white/80 px-3 text-sm font-semibold text-[#3F4B54] outline-none transition focus:border-[#D9788F] focus:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                                value={titleValue}
                                onChange={(event) =>
                                  updateLoginPhotoText(slot.id, "city", event.target.value)
                                }
                                disabled={!isAdmin}
                              />
                            </label>
                            <label className="grid gap-1">
                              <span className="text-xs font-semibold text-[#74808A]">副标题</span>
                              <input
                                className="min-h-11 rounded-xl border border-[#E1E5DF] bg-white/80 px-3 text-sm text-[#3F4B54] outline-none transition focus:border-[#D9788F] focus:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                                value={labelValue}
                                onChange={(event) =>
                                  updateLoginPhotoText(slot.id, "label", event.target.value)
                                }
                                disabled={!isAdmin}
                              />
                            </label>
                          </div>
                          <div className="mt-3 flex items-center justify-between gap-3">
                            <p className="text-xs font-medium text-[#74808A]">
                              {customPhoto || customText ? "已自定义" : "默认内容"}
                            </p>
                            <div className="flex shrink-0 gap-2">
                              <label
                                className={`grid h-11 w-11 place-items-center rounded-xl border transition ${
                                  isWorking || !isAdmin
                                    ? "pointer-events-none border-[#E1E5DF] bg-[#EFF1ED] text-[#8B959C]"
                                    : "border-[#E1E5DF] bg-white/80 text-[#3F4B54] hover:bg-white"
                                }`}
                                title={`更换${slot.city}登录照片`}
                              >
                                <Upload className="h-4 w-4" />
                                <input
                                  className="hidden"
                                  type="file"
                                  accept="image/*"
                                  onChange={(event) => updateLoginPhoto(slot.id, event)}
                                  disabled={isWorking || !isAdmin}
                                />
                              </label>
                              <button
                                className="grid h-11 w-11 place-items-center rounded-xl border border-[#E1E5DF] bg-white/80 text-[#74808A] transition hover:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                                type="button"
                                onClick={() => resetLoginPhoto(slot.id)}
                                disabled={isWorking || !isAdmin || !customPhoto}
                                title={`恢复${slot.city}默认照片`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                              <button
                                className="min-h-11 rounded-xl border border-[#E1E5DF] bg-white/80 px-3 text-xs font-semibold text-[#3F4B54] transition hover:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                                type="button"
                                onClick={() => resetLoginPhotoText(slot.id)}
                                disabled={isWorking || !isAdmin || !customText}
                              >
                                文字
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-2xl border border-[#5A6670]/10 bg-white/82 shadow-[0_14px_32px_rgba(90,102,112,0.06)] backdrop-blur">
            {groupHeader(
              "data",
              "数据管理与项目状态",
              "查看本地回忆，导出或导入完整备份。",
              Archive,
            )}
            {openGroups.has("data") && (
              <div className="border-t border-[#5A6670]/8 px-5 py-5 sm:px-6">
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="rounded-xl bg-[#F7F8F4] p-4">
                    <p className="text-sm font-semibold text-[#3F4B54]">本地回忆</p>
                    <p className="mt-2 text-3xl font-bold text-[#D9788F]">{memoryCount}</p>
                    <p className="mt-1 text-xs font-medium leading-relaxed text-[#74808A]">
                      网页里新增的城市回忆数量。
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#F7F8F4] p-4">
                    <p className="text-sm font-semibold text-[#3F4B54]">完整备份</p>
                    <p className="mt-2 text-xs font-medium leading-relaxed text-[#74808A]">
                      导出城市回忆、城市地标图、地点收藏、纪念日和时光宝盒。换电脑前先备份一下。
                    </p>
                    <button
                      className="mt-4 flex min-h-11 items-center gap-2 rounded-xl border border-transparent bg-[#D9788F] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#C9647D] active:bg-[#BA566F] disabled:cursor-default disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                      type="button"
                      onClick={exportLocalData}
                      disabled={isWorking || !isAdmin}
                    >
                      <Download className="h-4 w-4" />
                      导出备份
                    </button>
                  </div>
                  <div className="rounded-xl bg-[#F7F8F4] p-4">
                    <p className="text-sm font-semibold text-[#3F4B54]">导入恢复</p>
                    <p className="mt-2 text-xs font-medium leading-relaxed text-[#74808A]">
                      选择之前导出的备份文件，会覆盖当前城市回忆，并恢复辅助页面数据。
                    </p>
                    <input
                      ref={importInputRef}
                      className="hidden"
                      type="file"
                      accept="application/json,.json"
                      onChange={importLocalData}
                      disabled={!isAdmin}
                    />
                    <button
                      className="mt-4 flex min-h-11 items-center gap-2 rounded-xl border border-[#E1E5DF] bg-white/80 px-4 py-2 text-sm font-semibold text-[#3F4B54] transition hover:bg-white disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                      type="button"
                      onClick={() => importInputRef.current?.click()}
                      disabled={isWorking || !isAdmin}
                    >
                      <Upload className="h-4 w-4" />
                      导入备份
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {status && (
          <p className="mt-5 rounded-xl border border-[#E1E5DF] bg-white/70 px-4 py-3 text-sm leading-relaxed text-[#5A6670]">
            {status}
          </p>
        )}
      </div>
    </MemoryPageShell>
  );
}
