import DemoExperience from "@/components/DemoExperience";
import { getNationalMapPaths } from "@/lib/server/mapGeometry";

export default function DemoPage() {
  return <DemoExperience mapPaths={getNationalMapPaths()} />;
}
