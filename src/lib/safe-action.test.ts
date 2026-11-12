import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { AppError } from "./errors/app-error";
import { fail, ok } from "./errors/result";
import { redirect } from "./i18n/navigation";
import { allowAnyone, createSafeAction, type Guard } from "./safe-action";

const schema = z.object({ email: z.email(), seats: z.number().min(1), note: z.string() });
type Input = z.infer<typeof schema>;

/** `note` carries a value that only the "keys, never values" rule keeps out of reports. */
const VALID = { email: "sara@example.com", seats: 2, note: "bring-a-friend" };

/** Every line written to the error log, parsed. */
function captureErrorLog() {
  const lines: string[] = [];
  vi.spyOn(console, "error").mockImplementation((line: unknown) => lines.push(String(line)));
  return lines;
}

describe("createSafeAction", () => {
  it("returns VALIDATION_FAILED with translated field errors, and never runs the handler", async () => {
    const handler = vi.fn(async () => ok("done"));
    const action = createSafeAction({ name: "test", schema, guard: allowAnyone, handler });

    const result = await action({ email: "nope", seats: 0, note: "" }, "fr");

    expect(result).toEqual({
      ok: false,
      error: {
        code: "VALIDATION_FAILED",
        message: "Certains champs sont à corriger.",
        fields: {
          email: "Saisissez une adresse e-mail valide.",
          seats: "La valeur doit être au moins 1.",
        },
      },
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("returns FORBIDDEN when the guard refuses, and never runs the handler", async () => {
    const handler = vi.fn(async () => ok("done"));
    const refuse: Guard<Input> = () => fail("FORBIDDEN");
    const action = createSafeAction({ name: "test", schema, guard: refuse, handler });

    const result = await action(VALID, "en");

    expect(result).toEqual({
      ok: false,
      error: { code: "FORBIDDEN", message: "You do not have access to this action." },
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it("passes the parsed input and the actor to the handler and returns its data", async () => {
    const guard: Guard<Input> = () => ok({ userId: "usr_1" });
    const action = createSafeAction({
      name: "test",
      schema,
      guard,
      handler: async (input, context) => ok({ seats: input.seats, userId: context.userId }),
    });

    expect(await action(VALID, "fr")).toEqual({ ok: true, data: { seats: 2, userId: "usr_1" } });
  });

  it("passes a handler's expected failure through, translated, without reporting it", async () => {
    const log = captureErrorLog();
    const action = createSafeAction({
      name: "test",
      schema,
      guard: allowAnyone,
      handler: async () => fail("EVENT_FULL"),
    });

    expect(await action(VALID, "ar")).toEqual({
      ok: false,
      error: { code: "EVENT_FULL", message: "اكتمل العدد في هذه الفعالية." },
    });
    expect(log).toEqual([]);
  });

  it("turns an AppError thrown deep in the handler into its expected code", async () => {
    const log = captureErrorLog();
    const action = createSafeAction({
      name: "test",
      schema,
      guard: allowAnyone,
      handler: async () => {
        throw new AppError("ALREADY_REGISTERED", { cause: new Error("unique violation") });
      },
    });

    const result = await action(VALID, "fr");

    expect(result).toMatchObject({ ok: false, error: { code: "ALREADY_REGISTERED" } });
    expect(log).toEqual([]);
  });

  it("returns UNEXPECTED for a thrown error and reports it with the input keys, never the values", async () => {
    const log = captureErrorLog();
    const action = createSafeAction({
      name: "registrations.register",
      schema,
      guard: () => ok({ userId: "usr_1" }),
      handler: async () => {
        throw new Error("connection terminated");
      },
    });

    const result = await action(VALID, "fr");

    expect(result).toEqual({
      ok: false,
      error: {
        code: "UNEXPECTED",
        message: "Une erreur inattendue s'est produite. Réessayez dans un instant.",
      },
    });
    expect(JSON.stringify(result)).not.toContain("connection terminated");
    expect(log).toHaveLength(1);
    const report = JSON.parse(log[0] ?? "{}") as Record<string, unknown>;
    expect(report).toMatchObject({
      event: "unexpected_error",
      action: "registrations.register",
      userId: "usr_1",
      inputKeys: ["email", "seats", "note"],
      requestId: expect.any(String),
    });
    expect(report).not.toHaveProperty("input");
    for (const value of ["sara@example.com", "bring-a-friend"]) {
      expect(log[0]).not.toContain(value);
    }
  });

  it("reports an error thrown by the guard as unexpected too", async () => {
    const log = captureErrorLog();
    const action = createSafeAction({
      name: "test",
      schema,
      guard: () => {
        throw new Error("session store down");
      },
      handler: async () => ok("done"),
    });

    expect(await action(VALID, "fr")).toMatchObject({ ok: false, error: { code: "UNEXPECTED" } });
    expect(log).toHaveLength(1);
  });

  it("lets framework navigation (a redirect to sign-in) through instead of catching it", async () => {
    const action = createSafeAction({
      name: "test",
      schema,
      guard: () => redirect({ href: "/profile", locale: "fr" }),
      handler: async () => ok("done"),
    });

    await expect(action(VALID, "fr")).rejects.toThrow("NEXT_REDIRECT");
  });

  it("answers in French when the locale is missing or unknown", async () => {
    const action = createSafeAction({
      name: "test",
      schema,
      guard: allowAnyone,
      handler: async () => fail("EVENT_FULL"),
    });

    for (const locale of [undefined, "de", 42]) {
      expect(await action(VALID, locale)).toMatchObject({
        error: { message: "Cet événement est complet." },
      });
    }
  });
});
