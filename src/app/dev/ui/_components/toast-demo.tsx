"use client";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";

export function ToastDemo() {
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" onClick={() => toast.success("Inscription confirmée")}>
        Toast succès
      </Button>
      <Button variant="secondary" onClick={() => toast.error("Le code a expiré")}>
        Toast erreur
      </Button>
    </div>
  );
}
