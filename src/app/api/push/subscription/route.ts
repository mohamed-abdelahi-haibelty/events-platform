import { connection } from "next/server";

/** The service worker saves a renewed push subscription (`pushsubscriptionchange`). */
export async function PUT(request: Request) {
  await connection();
  const { handleResubscribe } = await import("@/features/notifications/worker-requests");
  return handleResubscribe(request);
}
