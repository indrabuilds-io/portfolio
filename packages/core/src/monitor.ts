import { log } from "./log.ts";

/**
 * Next.js calls onRequestError for every uncaught server error (pages, actions, route handlers).
 * It writes one structured line; a hosted error service can be added here at launch.
 */
export function errorReporter(app: string) {
  return async function onRequestError(err: unknown, request: { path: string; method: string }, context: { routerKind: string; routePath: string; routeType: string }) {
    const e = err as Error & { digest?: string };
    log("error", app, "request_error", {
      message: e?.message?.slice(0, 300), digest: e?.digest, method: request.method,
      route: context.routePath, kind: context.routeType, path: request.path.split("?")[0],
    });
  };
}
