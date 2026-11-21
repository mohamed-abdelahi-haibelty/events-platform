import { SCAN_SYNC } from "@/lib/config";

export function boundScanTime(scannedAt: Date, receivedAt: Date) {
  const ahead = scannedAt.getTime() - receivedAt.getTime();
  if (!Number.isFinite(ahead) || ahead > SCAN_SYNC.maxFutureSkewMs) return null;
  return ahead > 0 ? receivedAt : scannedAt;
}

type ScanOrder = { checkedInAt: Date; clientUuid: string };

export function compareScanOrder(a: ScanOrder, b: ScanOrder) {
  return (
    a.checkedInAt.getTime() - b.checkedInAt.getTime() ||
    (a.clientUuid < b.clientUuid ? -1 : Number(a.clientUuid > b.clientUuid))
  );
}
