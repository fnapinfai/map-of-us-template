import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ProvinceProgressBadge } from "@/components/HomeProgress";
import ProvinceMap from "@/components/ProvinceMap";
import { getCitiesByProvince } from "@/data/cities";
import { getProvince, provinces } from "@/data/provinces";
import { getTrailsByProvince } from "@/data/trails";
import { getProvinceMapData } from "@/lib/server/mapGeometry";

interface ProvincePageProps {
  params: Promise<{ id: string }>;
}

export function generateStaticParams() {
  return provinces.map((province) => ({ id: province.id }));
}

export default async function ProvincePage({ params }: ProvincePageProps) {
  const { id } = await params;
  const province = getProvince(id);

  if (!province) notFound();

  const provinceCities = getCitiesByProvince(province.id);
  const provinceTrails = getTrailsByProvince(province.id);
  const placeTotal = new Set([
    ...provinceCities.map((city) => city.id),
    ...provinceTrails.map((trail) => trail.id),
  ]).size;
  const {
    paths: mapPaths,
    cityPoints,
    trailPoints,
    bounds,
  } = getProvinceMapData(province.id, provinceCities, 1120, 760, provinceTrails);

  return (
    <main className="relative h-[100dvh] max-h-[100dvh] overflow-hidden bg-[#FAFBF7] text-[#5A6670]">
      <div className="map-mist-band" aria-hidden="true" />

      <div className="relative flex h-full flex-col px-4 pb-[calc(var(--mobile-tab-height)_+_var(--safe-bottom))] pt-3 sm:px-6 lg:px-8 lg:pb-4 lg:pt-6">
        <header className="relative z-40 flex items-center gap-3">
          <Link
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#D8DDD8]/85 bg-[#FAFBF7]/88 text-[#5A6670] shadow-[0_8px_24px_rgba(90,102,112,0.08)] backdrop-blur transition hover:border-[#F5DCE0] hover:text-[#B76A7B]"
            href="/map"
            aria-label="返回全国地图"
          >
            <ArrowLeft className="h-5 w-5" strokeWidth={1.75} />
          </Link>
          <h1 className="min-w-0 truncate text-[24px] font-bold tracking-[-0.01em] text-[#3F4B54] sm:text-[28px]">
            {province.name}
          </h1>
          <div className="ml-auto shrink-0">
            <ProvinceProgressBadge provinceId={province.id} total={placeTotal} />
          </div>
        </header>

        <section className="relative mt-2 min-h-0 flex-1 lg:mt-4">
          <ProvinceMap
            cityPoints={cityPoints}
            trailPoints={trailPoints}
            provinceTrails={provinceTrails}
            mapPaths={mapPaths}
            province={province}
            provinceBounds={bounds}
          />
        </section>
      </div>
    </main>
  );
}
