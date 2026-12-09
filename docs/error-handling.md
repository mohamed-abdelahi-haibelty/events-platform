# Error handling

A user always knows what happened and what to do next, in their language; an operator
can always find out why; nothing technical reaches the browser.

## Two kinds of failure

- **Expected failures** are part of the product: the event is full, a code expired, the
  user is not allowed. They are **values** with a code, returned, translated and shown
  next to what the user did. They are never reported as bugs.
- **Unexpected failures** are bugs and outages. They are thrown, caught at a boundary,
  reported once with context, and shown as a calm generic message with a retry.

## The catalogue (Built)

`src/lib/errors/codes.ts` lists every expected failure as a code (`VALIDATION_FAILED`,
`UNAUTHENTICATED`, `FORBIDDEN`, `EVENT_FULL`, `QR_ALREADY_USED`, `CONFLICT`,
`FILE_TOO_LARGE`…) plus `UNEXPECTED`. Each code has:

- a translation `errors.<CODE>` in `fr.json`, `ar.json` and `en.json`;
- an HTTP status in `src/lib/errors/http.ts` (`HTTP_STATUS`).

`src/lib/errors/codes.test.ts` fails if either is missing, or if a catalogue translates
a code that does not exist. To add an expected failure: add the code, its status, its
three translations, and a test that triggers it. Never reuse a code for another meaning.

## Results (Built)

`src/lib/errors/result.ts`:

```ts
// Business rules and action handlers
type Result<T> = { ok: true; value: T } | { ok: false; code: ExpectedErrorCode };
ok(value);
fail("EVENT_FULL");

// What a Server Action returns to the client
type ActionResult<T> = { ok: true; data: T } | { ok: false; error: { code; message; fields? } }; // message already translated
```

`AppError` (`src/lib/errors/app-error.ts`) carries an expected code up from deep in a
call, for example a unique-constraint violation translated to `ALREADY_REGISTERED`:
`throw new AppError("ALREADY_REGISTERED", { cause })`. Boundaries turn it back into a
result and do not report it. Anything else thrown is unexpected.

## Server Actions (Built)

Every Server Action is built with `createSafeAction` from `src/lib/safe-action.ts`:

```ts
"use server";

export const registerAction = createSafeAction({
  name: "registrations.register", // appears in logs and reports
  schema: registerSchema, // the same schema the form uses
  guard: requireUserGuard, // from src/lib/authz (allowAnyone for public actions)
  handler: async (input, { userId, locale, log }) => {
    // expected failures are returned, never thrown
    if (isFull) return fail("EVENT_FULL");
    return ok({ registrationId });
  },
});
```

The client calls `registerAction(values, locale)`: Server Actions have no locale route
parameter, so the locale travels with the call (unknown values fall back to French).
The wrapper:

1. parses the input → `VALIDATION_FAILED` with a translated message per field;
2. runs the guard → its refusal (`UNAUTHENTICATED`, `FORBIDDEN`, `ACCOUNT_SUSPENDED`);
   the handler never runs;
3. runs the handler → its data, or its expected failure translated;
4. catches anything thrown: an `AppError` becomes its code; anything else is reported
   with the action name, coarse role and a request id, and
   answered as `UNEXPECTED`;
5. rethrows Next.js control flow (`redirect`, `notFound`) untouched.

Guards return `ok({ userId })` or `fail(code)` and receive the parsed input, so they
can check access to the event or organizer it names. Real guards arrive with
authentication; `allowAnyone` is for public actions, which must be rate limited.

## Forms (Built)

`useActionForm` (`src/components/forms/use-action-form.ts`) binds a schema and a safe
action. Wrap the form in `FormMessagesProvider` (a Server Component that gives the form
the `validation` and `forms` messages only):

```tsx
const form = useActionForm({ schema, action: registerAction, onSuccess });

<form {...form.formProps}>
  <Field>
    <FieldLabel {...form.labelProps("email")}>{labels.email}</FieldLabel>
    <Input type="email" {...form.controlProps("email")} />
    <FieldError {...form.errorProps("email")}>{form.fieldError("email")}</FieldError>
  </Field>
  <FormAlert message={form.formError} />
  <Button {...form.submitProps}>{labels.submit}</Button>
</form>;
```

- The schema runs first for instant feedback; the server's answer is the authority.
- Field errors appear under the field, linked by `aria-describedby`, and focus moves to
  the first invalid field in page order. Form-level errors go to `FormAlert`, above the
  submit button.
- `clearFixedErrors()`, called from the form's `onChange`, drops the errors of fields
  that are now valid without adding any (new errors wait for the next submit). The
  create-event form uses it; time and date pickers call it after their hidden input
  updates.
- The submit button is disabled while pending; inputs are uncontrolled, so entered data
  is never lost.
- If the request itself fails: offline → "You are offline, your answers are kept";
  online → "The server is not responding" (and the failure is reported).
- Checkboxes are read as booleans; require one with
  `z.literal(true, { error: "mustAccept" })`. A schema may name any message of the
  `validation` namespace this way; otherwise the issue kind picks it
  (`src/lib/errors/validation.ts`).

`/fr/dev/form` demonstrates every outcome (`full@example.com` → expected failure,
`crash@example.com` → unexpected).

## Route handlers (Built)

```ts
const { code, status, expected } = toHttpError(error); // AppError keeps its code
if (!expected) reportError(error, { boundary: "route" });
return errorResponse(code, t(`errors.${code}`)); // { error: { code, message } }
```

`errorResponse` sets the status, `Cache-Control: no-store`, and `Retry-After` when given
`retryAfterSeconds`. Cron and sync endpoints answer per item so one bad item never
fails a batch.

## Logging and reporting (Built)

`src/lib/logger.ts` writes one JSON line per entry (`level`, `time`, `event`, fields) to
stdout/stderr, which Vercel collects. Use `logger.child({ requestId })` to bind fields.
Log ids only. Keys that look like personal data or secrets are replaced by
`[redacted]` at any depth (`email`, `phone`, `firstName`, `password`, `token`, `otp`,
`cookie`, `authorization`, `body`, `answers`, and exactly `name`, `code`, `input`,
`values`, `ip`). Redaction sees keys, not free text: never put personal data in an
error message. Use `errorCode` rather than `code` for an error code field.

`reportError(error, context)` (`src/lib/errors/report.ts`) is the single place
unexpected errors are reported. It logs operational context without the error message
or stack, deduplicates error objects, and sends to Sentry when its runtime adapter is
configured. Early browser reports wait in a bounded queue while the SDK loads. Server
render digests are reported by the server hook, rather than again by the client
boundary. See [observability](observability.md) for the outbound privacy policy.

## Offline (Built)

`OfflineBanner` shows a warning strip while the browser reports no network
(`navigator.onLine` and the `online`/`offline` events). Forms say the network is down
instead of showing a generic error. Offline queues (scanner) are planned.
