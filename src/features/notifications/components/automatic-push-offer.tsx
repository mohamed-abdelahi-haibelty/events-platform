import { getPushPromptContext, getPushPublicKey } from "../queries";
import { NotificationMessagesProvider } from "./notification-messages-provider";
import { PushOffer, type PushOfferSource } from "./push-offer";

type Milestone = Exclude<PushOfferSource, "registration" | "settings" | "bell">;

/** A successful registration or role milestone can offer the same optional sheet. */
export async function AutomaticPushOffer(
  props: { source: "registration" } | { source: Milestone; milestoneId: string },
) {
  if (!getPushPublicKey()) return null;
  const context = await getPushPromptContext();
  if (!context?.publicKey) return null;
  return (
    <NotificationMessagesProvider>
      {props.source === "registration" ? (
        <PushOffer source="registration" trigger="registration" context={context} />
      ) : (
        <PushOffer {...props} trigger="milestone" context={context} />
      )}
    </NotificationMessagesProvider>
  );
}
