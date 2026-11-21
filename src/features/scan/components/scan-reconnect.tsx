"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export function ScanReconnect({ message, retry }: { message: string; retry: string }) {
  useEffect(() => {
    const reconnect = () => window.location.reload();
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, []);
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="status">{message}</p>
      <Button type="button" onClick={() => window.location.reload()}>
        {retry}
      </Button>
    </div>
  );
}
