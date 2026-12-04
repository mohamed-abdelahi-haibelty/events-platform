import { LoadingRegion } from "@/components/shell/skeletons";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** The About page's ink hero, accent tiles and white agency tile. */
export default function AboutLoading() {
  return (
    <LoadingRegion>
      <div aria-hidden="true" className="grid grid-cols-2 gap-2.5 lg:grid-cols-6 lg:gap-4">
        <Card
          tone="primary"
          className="col-span-2 p-5 lg:col-span-6 lg:min-h-68 lg:flex-row-reverse lg:items-center lg:justify-between lg:rounded-xl lg:p-10"
        >
          <Skeleton tone="ink" className="h-19 w-17 lg:h-47.5 lg:w-42.5" />
          <div className="flex w-full flex-col gap-3 lg:max-w-2xl">
            <Skeleton tone="ink" className="h-[2lh] w-3/4 text-h1 lg:text-hero" />
            <Skeleton tone="ink" className="h-[2lh] w-full text-sm lg:h-[1lh] lg:text-lg" />
          </div>
        </Card>
        <div className="col-span-2 grid grid-cols-2 gap-2.5 lg:col-span-6 lg:grid-cols-4 lg:gap-4">
          {(["lime", "peach", "sky", "card"] as const).map((tone) => (
            <Card key={tone} tone={tone === "card" ? "default" : tone} className="lg:gap-2 lg:p-5">
              <Skeleton tone={tone} className="size-5.5 lg:size-6.5" />
              <Skeleton tone={tone} className="h-[1lh] w-3/4 text-h3 lg:text-lg" />
              <Skeleton tone={tone} className="h-[2lh] w-full text-xs lg:text-sm" />
            </Card>
          ))}
        </div>
        <Card className="col-span-2 lg:col-span-6 lg:flex-row lg:items-center lg:justify-between lg:p-7">
          <div className="flex w-full flex-col gap-2 lg:flex-1">
            <Skeleton className="h-[2lh] w-3/4 text-h3 lg:h-[1lh] lg:text-h2" />
            <Skeleton className="h-[4lh] w-full text-sm lg:h-[1lh]" />
          </div>
          <Skeleton tone="ink" className="h-12 w-full rounded-full lg:h-11 lg:w-56" />
        </Card>
      </div>
    </LoadingRegion>
  );
}
