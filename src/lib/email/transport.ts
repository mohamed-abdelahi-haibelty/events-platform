import "server-only";

import { serverEnv } from "../env";
import {
  createResendTransport,
  formatSender,
  selectTransportKind,
  type Transport,
} from "./provider";
import { testMailboxTransport } from "./test-mailbox";

/** The transport for this environment: Resend in preview/production, else the test mailbox. */
export function defaultTransport(): Transport {
  return selectTransportKind(serverEnv) === "resend"
    ? createResendTransport({
        apiKey: serverEnv.RESEND_API_KEY,
        from: serverEnv.EMAIL_FROM && formatSender(serverEnv.EMAIL_FROM),
      })
    : testMailboxTransport;
}
