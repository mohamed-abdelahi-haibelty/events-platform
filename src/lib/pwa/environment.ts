/**
 * The worker runs on deployed builds and on the production build the browser tests
 * use (`test`); never under `next dev`, where a cached page would hide code changes.
 */
export function isServiceWorkerEnabled(appEnv: string | undefined): boolean {
  return appEnv === "production" || appEnv === "preview" || appEnv === "test";
}
