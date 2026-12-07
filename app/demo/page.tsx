import DemoExperience from "@/components/DemoExperience";
import { getDashLinePath, getNationalMapPaths } from "@/lib/server/mapGeometry";

export default function DemoPage() {
  return (
    <DemoExperience
      desktopInsetPath={getDashLinePath(116, 162, 12)}
      mapPaths={getNationalMapPaths()}
      mobileInsetPath={getDashLinePath(84, 118, 10)}
    />
  );
}
