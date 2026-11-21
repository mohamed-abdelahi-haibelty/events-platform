import { beforeSend } from "./privacy";
import { scanSyncBreadcrumb } from "./scan-breadcrumb";

export const sentryOptions = {
  sampleRate: 1,
  // Error-only monitoring avoids collecting SQL, URLs and span attributes.
  tracesSampleRate: 0,
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,
  sendDefaultPii: false,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [] as [],
    urlQueryParams: false,
    databaseQueryData: false,
    stackFrameVariables: false,
    frameContextLines: 0,
  },
  enableLogs: false,
  maxBreadcrumbs: 5,
  beforeBreadcrumb: scanSyncBreadcrumb,
  defaultIntegrations: false,
  beforeSend,
} as const;
