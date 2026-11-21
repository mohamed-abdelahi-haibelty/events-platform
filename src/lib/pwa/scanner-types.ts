import type { checkInMethod } from "@/db/schema/checkins";

type CheckInMethod = (typeof checkInMethod.enumValues)[number];

export type ManifestDay = {
  id: string;
  dayDate: string;
  startsAt: string;
  endsAt: string;
};

export type ManifestUse = {
  dayId: string;
  at: string;
  method: CheckInMethod;
};

export type ManifestRegistration = {
  id: string;
  nonce: string;
  name: string;
  status: "confirmed" | "cancelled";
  used: ManifestUse[];
};

export type ManifestPage = {
  eventId: string;
  accountId: string;
  canDiscard: boolean;
  timeZone: string;
  expiresAt: number;
  days: ManifestDay[];
  publicKeys: string;
  cursor: string;
  next: string | null;
  registrations: ManifestRegistration[];
};

export type ScanProof = { method: "qr"; token: string } | { method: "manual" };

export type OfflineAttempt = ScanProof & {
  clientUuid: string;
  registrationId: string;
  eventDayId: string;
  deviceId: string;
  scannedAt: string;
};

export type SyncRejection =
  | "REGISTRATION_CANCELLED"
  | "QR_INVALID"
  | "QR_WRONG_EVENT"
  | "NOT_EVENT_DAY"
  | "VALIDATION_FAILED"
  | "CONFLICT";

export type SyncItem =
  | { clientUuid: string; outcome: "synced" }
  | { clientUuid: string; outcome: "duplicate"; at: string; method: CheckInMethod }
  | { clientUuid: string; outcome: "rejected"; code: SyncRejection }
  | { clientUuid: string; outcome: "retry" };

export type QueuedScan = OfflineAttempt & {
  scope: string;
  eventId: string;
  accountId: string;
  attempts: number;
  state: { kind: "pending" } | { kind: "rejected"; code: SyncRejection };
};

export type ManifestEntry = ManifestRegistration & { key: string; scope: string };

export type LocalUsed = {
  key: string;
  scope: string;
  clientUuid: string;
  registrationId: string;
  dayId: string;
  at: string;
  method: "qr" | "manual";
};

export type ScannerSession = {
  key: "scanner-session";
  kind: "session";
  accountId: string | null;
  generation: string;
};

export type ScannerManifest = Omit<ManifestPage, "registrations" | "next" | "cursor"> & {
  key: string;
  kind: "manifest";
  cursor: string | null;
  lastSync: string | null;
  count: number;
  confirmed: number;
  usedByDay: Record<string, number>;
};

export type OfflineScanMeta =
  ScannerSession | ScannerManifest | { key: "scanner-device"; kind: "device"; id: string };
