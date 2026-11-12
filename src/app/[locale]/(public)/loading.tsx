import { LoadingRegion, PageHeaderSkeleton, TextTileSkeleton } from "@/components/shell/skeletons";

export default function PublicLoading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton />
      <TextTileSkeleton />
    </LoadingRegion>
  );
}
