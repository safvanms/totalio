import { PageSkeleton } from "@/components/shared/page-skeleton";

/** Fallback for any page in the app without its own loading screen. */
export default function Loading() {
  return <PageSkeleton kind="list" />;
}
