import { NotFoundView } from "@p10/core/ui/errors.tsx";
import { profile } from "@/lib/profile.ts";

/** Friendly "page not found". */
export default function NotFound() {
  return <NotFoundView name={profile.name} />;
}
