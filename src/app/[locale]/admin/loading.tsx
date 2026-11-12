import {
  LoadingRegion,
  PageHeaderSkeleton,
  SignInRequiredSkeleton,
} from "@/components/shell/skeletons";

export default function AreaLoading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton />
      <SignInRequiredSkeleton />
    </LoadingRegion>
  );
}
