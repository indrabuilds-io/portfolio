import { NotFoundView } from "@p10/core/ui/errors.tsx";
import { brand } from "@/lib/brand.ts";

/** Friendly "page not found". */
export default function NotFound() {
  return <NotFoundView name={brand.name} />;
}
