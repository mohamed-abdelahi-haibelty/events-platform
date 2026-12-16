import { AdminListSkeleton } from "@/components/shell/skeletons";

/** Same shape as the templates list: header, five status tabs and the search. */
export default function Loading() {
  return <AdminListSkeleton tabs={5} filters={1} />;
}
