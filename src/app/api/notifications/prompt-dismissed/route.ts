import { connection } from "next/server";

/**
 * "Pas maintenant" on the notification sheet: counted for the 30-day spacing. A plain
 * request rather than a Server Action, so it never touches the page's navigation.
 */
export async function POST(request: Request) {
  await connection();
  const { handlePromptDismissed } = await import("@/features/notifications/worker-requests");
  return handlePromptDismissed(request);
}
