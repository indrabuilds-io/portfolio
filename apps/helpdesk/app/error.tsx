"use client";

import { ErrorView } from "@p10/core/ui/errors.tsx";

/** Friendly error page (shown inside the app's layout). */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView reset={reset} digest={error.digest} />;
}
