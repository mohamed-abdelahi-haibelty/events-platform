"use client";

import { toast } from "sonner";

import type { ActionError } from "@/lib/errors/result";

/**
 * Toasts for background actions (success is otherwise confirmed in place). Messages
 * are already translated: a text from the catalogue, or an action error's message.
 */
export const notify = {
  success: (message: string) => toast.success(message),
  error: (message: string) => toast.error(message),
  actionError: (error: ActionError) => toast.error(error.message),
};
