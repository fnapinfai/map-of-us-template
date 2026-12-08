"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "framer-motion";
import { ArrowRight, Camera, Delete, Heart, KeyRound, LockKeyhole, MapPinned } from "lucide-react";
import { LocalPrivacyBadge, LocalPrivacyImage } from "@/components/LocalPrivacyImage";
import {
  appSettingsUpdatedEvent,
  readAppSettings,
  type AppSettings,
} from "@/data/appSettings";
import {
  loginPhotosUpdatedEvent,
  readLoginPhotoTexts,
  readLoginPhotos,
} from "@/data/loginPhotoStore";

const passcodeLength = 4;
const loginPhotoVersion = "placeholder-20260601";
const loginPhotoPath = (fileName: string) => `/photos/login/${fileName}.jpg?v=${loginPhotoVersion}`;

const stamps = [
  {
    id: "hangzhou",
    city: "杭州",
    label: "春日湖畔",
    note: "风从西湖边吹过来，像把那一天重新翻开。",
    photo: loginPhotoPath("hangzhou"),
  },
  {
    id: "shanghai",
    city: "上海",
    label: "外滩傍晚",
    note: "灯亮起来的时候，城市像一张慢慢显影的照片。",
    photo: loginPhotoPath("shanghai"),
  },
  {
    id: "macau",
    city: "澳门",
    label: "旧城花影",
    note: "小巷、坡道和花影，都被收进同一只相框。",
    photo: loginPhotoPath("macau"),
  },
  {
    id: "hongkong",
    city: "香港",
    label: "夜色亮起",
    note: "海面反光的时候，回忆也跟着亮了一下。",
    photo: loginPhotoPath("hongkong"),
  },
  {
    id: "qingdao",
    city: "青岛",
    label: "海风经过",
    note: "海边的风把照片吹得很亮，也把时间吹慢了。",
    photo: loginPhotoPath("qingdao"),
  },
  {
    id: "zhengzhou",
    city: "郑州",
    label: "见面那天",
    note: "有些城市不是风景，是故事真正开始的地方。",
    photo: loginPhotoPath("zhengzhou"),
  },
  {
    id: "zhuhai",
    city: "珠海",
    label: "海边散步",
    note: "浪慢慢退下去，脚步和心跳都变轻了。",
    photo: loginPhotoPath("zhuhai"),
  },
  {
    id: "guangzhou",
    city: "广州",
    label: "旧街热气",
    note: "热气、灯光和街角的声音，拼成一张很近的照片。",
    photo: loginPhotoPath("guangzhou"),
  },
  {
    id: "jinan",
    city: "济南",
    label: "泉边小记",
    note: "水声很轻，像把回忆放进透明的玻璃瓶里。",
    photo: loginPhotoPath("jinan"),
  },
] as const;

const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "delete"] as const;

type Stamp = {
  id: (typeof stamps)[number]["id"];
  city: string;
  label: string;
  note: string;
  photo: string;
};

function PixelHeart() {
  return (
    <svg className="h-9 w-9 pixelated" viewBox="0 0 22 22" aria-hidden="true">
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

function KeyLabel({ value }: Readonly<{ value: (typeof keys)[number] }>) {
  if (value === "delete") return <Delete className="h-4 w-4" />;
  if (value === "clear") return <span className="text-xs font-semibold">清空</span>;
  return <span>{value}</span>;
}

function LoginPhoto({
  src,
  alt,
  className,
  fill,
  sizes,
  width,
  height,
  priority,
}: Readonly<{
  src: string;
  alt: string;
  className?: string;
  fill?: boolean;
  sizes?: string;
  width?: number;
  height?: number;
  priority?: boolean;
}>) {
  return (
    <LocalPrivacyImage
      className={className}
      src={src}
      alt={alt}
      fill={fill}
      sizes={sizes}
      width={width}
      height={height}
      priority={priority}
    />
  );
}

function MiniPhotoStrip({
  stamps,
  activeId,
  onSelect,
  className,
}: Readonly<{
  stamps: Stamp[];
  activeId: Stamp["id"];
  onSelect: (id: Stamp["id"]) => void;
  className?: string;
}>) {
  return (
    <div className={className}>
      {stamps.map((stamp, index) => (
        <button
          className={stamp.id === activeId ? "login-mini-photo is-active" : "login-mini-photo"}
          key={stamp.id}
          style={{ rotate: `${index % 2 === 0 ? -4 : 4}deg` }}
          type="button"
          onClick={() => onSelect(stamp.id)}
          onMouseEnter={() => onSelect(stamp.id)}
          onFocus={() => onSelect(stamp.id)}
          aria-label={`切换到${stamp.city}`}
        >
          <LoginPhoto
            className="h-full w-full rounded-[5px] object-cover"
            src={stamp.photo}
            alt=""
            width={112}
            height={82}
          />
          <span>{stamp.city}</span>
        </button>
      ))}
    </div>
  );
}

export default function EntryExperience() {
  const router = useRouter();
  const [settings, setSettings] = useState<AppSettings>({});
  const [loginPhotos, setLoginPhotos] = useState<Record<string, string>>({});
  const [loginPhotoTexts, setLoginPhotoTexts] = useState<AppSettings["loginPhotoTexts"]>({});
  const [activeId, setActiveId] = useState<Stamp["id"]>("hangzhou");
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<"idle" | "checking" | "wrong" | "locked" | "open">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothX = useSpring(pointerX, { stiffness: 80, damping: 22 });
  const smoothY = useSpring(pointerY, { stiffness: 80, damping: 22 });
  const driftX = useTransform(smoothX, [-0.5, 0.5], [-16, 16]);
  const driftY = useTransform(smoothY, [-0.5, 0.5], [-12, 12]);
  const reverseX = useTransform(smoothX, [-0.5, 0.5], [12, -12]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSettings(readAppSettings());
      void readLoginPhotos().then(setLoginPhotos).catch(() => setLoginPhotos({}));
      void readLoginPhotoTexts().then(setLoginPhotoTexts).catch(() => setLoginPhotoTexts({}));
    }, 0);

    const handleSettingsUpdate = (event: Event) => {
      const nextSettings = (event as CustomEvent<AppSettings>).detail;
      setSettings(nextSettings);
    };
    const handleLoginPhotosUpdate = () => {
      void readLoginPhotos().then(setLoginPhotos).catch(() => setLoginPhotos({}));
      void readLoginPhotoTexts().then(setLoginPhotoTexts).catch(() => setLoginPhotoTexts({}));
    };

    window.addEventListener(appSettingsUpdatedEvent, handleSettingsUpdate);
    window.addEventListener(loginPhotosUpdatedEvent, handleLoginPhotosUpdate);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(appSettingsUpdatedEvent, handleSettingsUpdate);
      window.removeEventListener(loginPhotosUpdatedEvent, handleLoginPhotosUpdate);
    };
  }, []);

  const loginStamps = useMemo<Stamp[]>(() => {
    return stamps.map((stamp) => ({
      ...stamp,
      city: loginPhotoTexts?.[stamp.id]?.city ?? settings.loginPhotoTexts?.[stamp.id]?.city ?? stamp.city,
      label: loginPhotoTexts?.[stamp.id]?.label ?? settings.loginPhotoTexts?.[stamp.id]?.label ?? stamp.label,
      photo: loginPhotos[stamp.id] ?? settings.loginPhotos?.[stamp.id] ?? stamp.photo,
    }));
  }, [loginPhotoTexts, loginPhotos, settings.loginPhotoTexts, settings.loginPhotos]);

  const activeStamp = loginStamps.find((stamp) => stamp.id === activeId) ?? loginStamps[0];

  const submitCode = async (nextCode: string) => {
    if (nextCode.length < passcodeLength || status === "checking" || status === "open") return;

    setStatus("checking");
    setErrorMessage("");

    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "site", password: nextCode }),
    }).catch(() => null);

    if (response?.ok) {
      setStatus("open");
      window.setTimeout(() => router.push("/map"), 720);
      return;
    }

    if (!response) {
      setStatus("idle");
      setCode("");
      setErrorMessage("网络异常，请稍后重试");
      return;
    }

    const data = (await response.json().catch(() => null)) as { error?: string } | null;

    if (response.status === 429) {
      setStatus("locked");
      setCode("");
      setErrorMessage(data?.error ?? "尝试过于频繁，请稍后再试");
      return;
    }

    setStatus("wrong");
    setErrorMessage(data?.error ?? "");
    window.setTimeout(() => {
      setCode("");
      setStatus("idle");
    }, 560);
  };

  const pressKey = (key: (typeof keys)[number]) => {
    if (status === "checking" || status === "open") return;
    if (key === "clear") {
      setCode("");
      setStatus("idle");
      setErrorMessage("");
      return;
    }
    if (key === "delete") {
      setCode((current) => current.slice(0, -1));
      setStatus("idle");
      setErrorMessage("");
      return;
    }

    setCode((current) => {
      const nextCode = `${current}${key}`.slice(0, passcodeLength);
      void submitCode(nextCode);
      return nextCode;
    });
  };

  return (
    <main
      className="login-stage relative h-[100dvh] overflow-hidden bg-[#F9F6EC] text-[#3F4B54]"
      onPointerMove={(event) => {
        pointerX.set(event.clientX / window.innerWidth - 0.5);
        pointerY.set(event.clientY / window.innerHeight - 0.5);
      }}
    >
      <LocalPrivacyBadge />
      <div className="login-paper absolute inset-0" />
      <motion.div className="login-sun" style={{ x: reverseX }} aria-hidden="true" />
      <motion.div className="login-cloud login-cloud-a" style={{ x: driftX }} aria-hidden="true" />
      <motion.div className="login-cloud login-cloud-b" style={{ x: reverseX }} aria-hidden="true" />
      <div className="login-grid absolute inset-0" aria-hidden="true" />

      <section className="relative z-10 grid h-full min-h-0 w-full grid-cols-1 gap-3 overflow-hidden px-4 py-4 max-sm:pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] max-sm:pt-[calc(env(safe-area-inset-top,0px)+0.75rem)] sm:px-6 lg:grid-cols-[minmax(360px,0.86fr)_minmax(520px,1.14fr)] lg:gap-5 lg:px-8">
        <motion.div
          className="login-panel mx-auto flex min-h-0 w-full min-w-0 max-w-[400px] flex-col justify-between overflow-hidden rounded-[8px] border border-[#E1E5DF]/86 bg-[#FEFCF5]/74 p-4 shadow-[0_28px_80px_rgba(91,71,50,0.12)] backdrop-blur-xl max-sm:p-3.5 sm:p-5 lg:mx-0 lg:max-w-none"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.58 }}
        >
          <div className="min-h-0">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <PixelHeart />
                <div>
                  <p className="text-lg font-semibold leading-tight text-[#3F4B54]">Map of Us</p>
                  <p className="mt-0.5 text-xs font-semibold text-[#74808A]">专属地图</p>
                </div>
              </div>
              <span className="grid h-10 w-10 place-items-center rounded-full border border-[#F5D5DC] bg-[#F5D5DC]/58 text-[#D9788F]">
                {status === "open" ? <Heart className="h-5 w-5 fill-[#D9788F]" /> : <LockKeyhole className="h-5 w-5" />}
              </span>
            </div>

            <div className="mt-5 max-sm:mt-1">
              <p className="text-[clamp(38px,7vw,74px)] font-semibold leading-[1.12] tracking-normal text-[#3F4B54]">
                输入
                <span className="block text-[#D9788F]">纪念日</span>
              </p>
              <p className="mt-4 max-w-[430px] text-sm font-medium leading-7 text-[#5A6670] max-sm:mt-2 max-sm:leading-6 sm:text-base">
                一扇只给我们的地图门，密码藏在开始的那一天。
              </p>
            </div>

            <div className="login-photo-strip mt-3 -mx-1 overflow-x-auto py-2.5 max-sm:mt-1.5 lg:hidden">
              <MiniPhotoStrip
                activeId={activeId}
                className="flex w-max items-end gap-2 px-1"
                onSelect={setActiveId}
                stamps={loginStamps}
              />
            </div>

            <motion.div
              className="mt-5 w-full min-w-0 max-w-full rounded-[8px] border border-[#E1E5DF] bg-white/54 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.74)] max-sm:mt-2.5 max-sm:p-2"
              animate={status === "wrong" ? { x: [-8, 8, -6, 6, 0] } : { x: 0 }}
              transition={{ duration: 0.34 }}
            >
              <div className="mb-3 flex items-center justify-between gap-3 max-sm:mb-2">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#74808A]">
                  <KeyRound className="h-4 w-4 text-[#D9788F]" />
                  纪念日暗号
                </span>
                <span className={status === "wrong" || status === "locked" ? "text-xs font-semibold text-[#BA566F]" : "text-xs font-semibold text-[#8A959E]"}>
                  {status === "open" ? "已解锁" : status === "checking" ? "验证中" : status === "wrong" ? "再想想" : status === "locked" ? "已锁定" : "4 位数字"}
                </span>
              </div>

              <div className="grid grid-cols-[repeat(4,minmax(0,1fr))] gap-2">
                {Array.from({ length: passcodeLength }).map((_, index) => (
                  <span
                    className={index < code.length ? "login-code-dot is-filled" : "login-code-dot"}
                    key={`code-${index}`}
                  />
                ))}
              </div>

              <div className="mt-3 grid grid-cols-[repeat(3,minmax(0,1fr))] gap-2 max-sm:mt-2">
                {keys.map((key) => (
                  <button
                    className="login-key grid h-11 place-items-center rounded-[8px] border border-[#E1E5DF] bg-[#FAFBF7]/76 text-base font-semibold text-[#3F4B54] shadow-[0_8px_18px_rgba(91,71,50,0.05)] transition hover:-translate-y-0.5 hover:border-[#F5D5DC] hover:bg-white disabled:cursor-default disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C]"
                    key={key}
                    type="button"
                    onClick={() => pressKey(key)}
                    disabled={status === "checking" || status === "open"}
                    aria-label={key === "delete" ? "删除一位" : key === "clear" ? "清空密码" : `输入 ${key}`}
                  >
                    <KeyLabel value={key} />
                  </button>
                ))}
              </div>

              {errorMessage && (
                <p className="mt-2 text-xs font-semibold leading-5 text-[#BA566F]" role="alert">
                  {errorMessage}
                </p>
              )}
            </motion.div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3 max-sm:mt-3">
            <Link
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] border border-[#E1E5DF] bg-white/52 px-4 text-sm font-semibold text-[#3F4B54] transition hover:-translate-y-0.5 hover:bg-white"
              href="/memories"
            >
              <Camera className="h-4 w-4 text-[#D9788F]" />
              相册
            </Link>
            <button
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] border border-transparent bg-[#D9788F] px-4 text-sm font-semibold text-white shadow-[0_16px_34px_rgba(217,120,143,0.24)] transition hover:-translate-y-0.5 hover:bg-[#C9647D] active:bg-[#BA566F] disabled:cursor-default disabled:border-[#E1E5DF] disabled:bg-[#EFF1ED] disabled:text-[#8B959C] disabled:shadow-none"
              type="button"
              onClick={() => void submitCode(code)}
              disabled={status === "checking" || status === "open"}
            >
              {status === "checking" ? "验证中" : "解锁"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </motion.div>

        <motion.div
          className="relative hidden min-h-0 overflow-hidden rounded-[8px] border border-[#DCCFC1]/86 bg-[#161F27] shadow-[0_28px_80px_rgba(91,71,50,0.12)] lg:block"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.58, delay: 0.08 }}
        >
          <AnimatePresence mode="wait">
            <motion.div
              className="absolute inset-0 overflow-hidden"
              key={activeStamp.id}
              initial={{ opacity: 0, scale: 1.02 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.42 }}
            >
              <LoginPhoto
                className="h-full w-full object-cover opacity-42 saturate-[1.08]"
                src={activeStamp.photo}
                alt=""
                fill
                sizes="60vw"
                priority
              />
              <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(22,31,39,0.84),rgba(22,31,39,0.24)_50%,rgba(22,31,39,0.72)),radial-gradient(circle_at_72%_22%,rgba(245,220,224,0.24),transparent_34%)]" />
            </motion.div>
          </AnimatePresence>

          <motion.div className="absolute inset-6" style={{ x: driftX, y: driftY }}>
            <div className="absolute left-0 top-0 max-w-[390px]">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-white/14 bg-white/10 px-3 py-2 text-xs font-semibold text-white/76 backdrop-blur">
                  <Camera className="h-4 w-4 text-[#F5D5DC]" />
                  专属相册
                </div>
                <p className="mt-6 max-w-[360px] text-[clamp(48px,5.4vw,82px)] font-semibold leading-[1.12] tracking-normal text-white">
                  旧照片
                  <span className="block text-[#F5D5DC]">新地图</span>
                </p>
                <p className="mt-5 max-w-[320px] text-sm font-medium leading-7 text-white/72">
                  从过去出发，
                  <br />
                  去看我们走过的地方。
                </p>
              </div>
            </div>

            <div className="absolute bottom-[15%] right-[5%] top-[3%] w-[42%] min-w-[330px]">
              <AnimatePresence mode="wait">
                <motion.div
                  className="login-polaroid absolute inset-x-0 top-0 overflow-hidden rounded-[8px] border border-white/72 bg-[#FEFCF5] p-3 shadow-[0_34px_76px_rgba(0,0,0,0.34)]"
                  key={`${activeStamp.id}-polaroid`}
                  initial={{ opacity: 0, rotate: -2, y: 18 }}
                  animate={{ opacity: 1, rotate: 1.5, y: 0 }}
                  exit={{ opacity: 0, rotate: 3, y: -14 }}
                  transition={{ type: "spring", stiffness: 120, damping: 18 }}
                >
                  <div className="relative aspect-[4/5] overflow-hidden rounded-[6px] bg-[#D6E8F0]">
                    <LoginPhoto
                      className="h-full w-full object-cover"
                      src={activeStamp.photo}
                      alt={`${activeStamp.city} 旅行照片`}
                      fill
                      sizes="420px"
                      priority
                    />
                    <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#15212A]/52 to-transparent" />
                  </div>
                  <div className="flex items-end justify-between gap-3 px-1 pb-1 pt-3">
                    <div className="min-w-0">
                      <p className="text-2xl font-semibold leading-none text-[#3F4B54]">{activeStamp.city}</p>
                      <p className="mt-2 text-sm font-medium text-[#5A6670]">{activeStamp.label}</p>
                    </div>
                    <MapPinned className="h-6 w-6 text-[#D9788F]" />
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="absolute bottom-[5%] left-0 right-0 flex items-end justify-center gap-2.5 px-4">
              <MiniPhotoStrip
                activeId={activeId}
                className="flex items-end gap-2.5"
                onSelect={setActiveId}
                stamps={loginStamps}
              />
            </div>
          </motion.div>

          {status === "open" && (
            <motion.div
              className="absolute inset-0 z-20 grid place-items-center bg-[#FEFCF5]/70 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <motion.div
                className="rounded-[8px] border border-[#F5D5DC] bg-white/78 px-5 py-4 text-center shadow-[0_22px_56px_rgba(91,71,50,0.14)]"
                initial={{ scale: 0.92, y: 12 }}
                animate={{ scale: 1, y: 0 }}
              >
                <Heart className="mx-auto h-7 w-7 fill-[#D9788F] text-[#D9788F]" />
                <p className="mt-2 text-sm font-semibold text-[#3F4B54]">正在打开地图</p>
              </motion.div>
            </motion.div>
          )}
        </motion.div>
      </section>
    </main>
  );
}
