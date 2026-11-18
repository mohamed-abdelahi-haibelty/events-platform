import { connection } from "next/server";

/** The service worker reports a clicked notification: it is marked read. */
export async function POST(request: Request) {
  await connection();
  const { handleOpened } = await import("@/features/notifications/worker-requests");
  return handleOpened(request);
}
