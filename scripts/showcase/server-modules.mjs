// The showcase seed is a server-side command: it may import modules marked
// `server-only`, exactly as Next.js server code does. Resolve that guard to a no-op.
import { registerHooks } from "node:module";

const noop = new URL("./server-only-noop.mjs", import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: noop, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
