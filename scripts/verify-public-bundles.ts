import { checkInitialScripts, getPublicTargets, performanceBaseUrl } from "./performance-targets";

async function main() {
  await checkInitialScripts(await getPublicTargets(performanceBaseUrl()));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Public bundle verification failed.");
  process.exitCode = 1;
});
