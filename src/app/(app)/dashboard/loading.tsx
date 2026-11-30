import { PageSkeleton } from "@/components/shared/page-skeleton";

/** Shown instantly while this page loads. */
export default function Loading() {
  return <PageSkeleton kind="dashboard" />;
}
