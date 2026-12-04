import { LoadingRegion, TextTileSkeleton } from "@/components/shell/skeletons";
export default function Loading() {
  return (
    <LoadingRegion>
      <TextTileSkeleton />
    </LoadingRegion>
  );
}
