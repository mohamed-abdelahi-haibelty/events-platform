import { getPushPromptContext } from "../queries";
import { NotificationMessagesProvider } from "./notification-messages-provider";
import { PushOffer } from "./push-offer";

/**
 * After a successful registration: the notification sheet, when this device may be
 * offered it (never twice within 30 days, three times at most, never after a refusal).
 */
export async function RegistrationPushOffer() {
  const context = await getPushPromptContext();
  if (!context?.publicKey) return null;
  return (
    <NotificationMessagesProvider>
      <PushOffer source="registration" trigger="registration" context={context} />
    </NotificationMessagesProvider>
  );
}
