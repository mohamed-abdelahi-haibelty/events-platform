import { beforeSend } from "./privacy";

export const sentryOptions = {
  sampleRate: 1,
  // Error-only monitoring avoids collecting SQL, URLs and span attributes.
  tracesSampleRate: 0,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,
  sendDefaultPii: false,
  enableLogs: false,
  maxBreadcrumbs: 0,
  defaultIntegrations: false,
  beforeSend,
  beforeSendTransaction: () => null,
} as const;
