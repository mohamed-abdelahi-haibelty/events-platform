import { countUnreadNotifications, getPushPromptContext } from "../queries";
import { NotificationBell } from "./notification-bell";
import { NotificationMessagesProvider } from "./notification-messages-provider";

/** The signed-in top bar's bell: per request, never part of a cached shell. */
export async function AccountBell() {
  const [unread, context] = await Promise.all([countUnreadNotifications(), getPushPromptContext()]);
  if (!context) return null;
  return (
    <NotificationMessagesProvider>
      <NotificationBell unread={unread} context={context} />
    </NotificationMessagesProvider>
  );
}
