import Image from "next/image";
import ChinaMap, { SouthChinaSeaInset } from "@/components/ChinaMap";
import BackToLoginButton from "@/components/BackToLoginButton";
import { MapInfoCapsule, ProgressBadge, StatsPanel } from "@/components/HomeProgress";
import RandomPhotoCard from "@/components/RandomPhotoCard";
import { getDashLinePath, getNationalMapPaths } from "@/lib/server/mapGeometry";

function BrandMark() {
  return (
    <svg className="h-11 w-11 pixelated" viewBox="0 0 22 22" aria-hidden="true">
      <path
        d="M5 3h4v2h2V3h4v2h2v6h-2v2h-2v2h-2v2H9v-2H7v-2H5v-2H3V5h2z"
        fill="#F5DCE0"
      />
      <path
        d="M5 3h4v2H5v6H3V5h2zm10 0v2h2v6h-2V5h-4V3zm0 8v2h-2v2h-2v2H9v-2H7v-2H5v-2h2v2h2v2h2v-2h2v-2z"
        fill="#E8B8C2"
      />
      <path d="M7 5h2v2H7zm8 2h-2V5h2z" fill="#FAFBF7" />
    </svg>
  );
}

function Cloud({
  src,
  className,
}: Readonly<{
  src: string;
  className: string;
}>) {
  return (
    <Image
      className={`pointer-events-none absolute pixelated opacity-20 ${className}`}
      src={src}
      alt=""
      width={132}
      height={54}
      priority
      unoptimized
    />
  );
}

function Legend() {
  return (
    <div className="w-fit rounded-[8px] border border-[#D8DDD8]/80 bg-[#FAFBF7]/70 px-5 py-4 text-sm text-[#5A6670] shadow-[0_10px_28px_rgba(90,102,112,0.08)] backdrop-blur">
      <div className="flex items-center gap-3">
        <span className="h-4 w-4 rounded-[2px] border border-[#DE8FA2] bg-[#F5D5DC] shadow-[0_0_10px_rgba(222,143,162,0.42)]" />
        <span>已点亮</span>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <span className="h-4 w-4 rounded-[2px] border border-[#CFD6D2] bg-[#E5E9E6]" />
        <span>未点亮</span>
      </div>
    </div>
  );
}

export default function MapPage() {
  const mapPaths = getNationalMapPaths();
  const dashLinePath = getDashLinePath(116, 162, 12);
  const dashLinePathCompact = getDashLinePath(84, 118, 10);

  return (
    <main className="relative h-[100dvh] max-h-[100dvh] overflow-hidden bg-[#FAFBF7] text-[#5A6670]">
      <div className="map-mist-band" aria-hidden="true" />
      <Cloud src="/sprites/decorations/cloud-medium.png" className="left-[8%] top-[13%] w-28" />
      <Cloud src="/sprites/decorations/cloud-large.png" className="right-[26%] top-[13%] w-32" />

      <div className="relative z-10 flex h-full">
        <section className="relative flex h-full min-w-0 flex-1 flex-col overflow-hidden px-4 pb-[calc(var(--mobile-tab-height)_+_var(--safe-bottom))] pt-3 sm:px-9 lg:pb-0 lg:pt-7">
          <header className="relative z-20 flex items-start justify-between gap-3 lg:gap-5">
            <div className="flex min-w-0 flex-1 items-start gap-2.5 lg:gap-4">
              <BrandMark />
              <div className="min-w-0">
                <h1 className="whitespace-nowrap text-[24px] font-bold leading-[1.25] tracking-[-0.01em] text-[#3F4B54] sm:text-[28px]">
                  Map of Us
                </h1>
                <p className="mt-0.5 text-[13px] font-medium text-[#74808A] sm:text-base">我们的地图</p>
                <MapInfoCapsule />
              </div>
              <ProgressBadge />
            </div>
            <div className="hidden lg:block">
              <BackToLoginButton />
            </div>
          </header>

          <div className="relative -mx-1 -mt-1 min-h-0 flex-1 sm:mx-0 lg:mt-0">
            <ChinaMap
              className="h-full w-full"
              fill
              mobileInsetPath={dashLinePathCompact}
              paths={mapPaths}
            />
          </div>

          <RandomPhotoCard />

          <div className="absolute bottom-7 left-9 z-20 hidden flex-col items-start gap-4 lg:flex">
            <SouthChinaSeaInset path={dashLinePath} />
            <Legend />
          </div>
        </section>
        <StatsPanel>{null}</StatsPanel>
      </div>
    </main>
  );
}
