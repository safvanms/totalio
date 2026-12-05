import { AdminPageSkeleton } from "@/components/admin/admin-shell";

/** Shown inside the admin header and tabs until a page arrives (e.g. links from within a page). */
export default function AdminLoading() {
  return <AdminPageSkeleton />;
}
