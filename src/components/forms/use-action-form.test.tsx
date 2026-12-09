// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { ActionResult } from "@/lib/errors/result";
import { canReloadNow } from "@/lib/pwa/reload-guard";
import type { SafeAction } from "@/lib/safe-action";
import fr from "@/messages/fr.json";

import { FormAlert } from "./form-alert";
import { useActionForm } from "./use-action-form";

const schema = z.object({
  name: z.string().min(1),
  email: z.email(),
  consent: z.literal(true, { error: "mustAccept" }),
});

const SUBMIT = "Envoyer";

function TestForm({ action }: { action: SafeAction<string> }) {
  const form = useActionForm({ schema, action });
  const field = (name: string, label: string, type = "text") => (
    <div>
      <label {...form.labelProps(name)}>{label}</label>
      <input type={type} {...form.controlProps(name)} />
      <p {...form.errorProps(name)}>{form.fieldError(name)}</p>
    </div>
  );
  return (
    <form {...form.formProps} onChange={() => form.clearFixedErrors()}>
      {field("name", "Nom")}
      {field("email", "E-mail")}
      {field("consent", "J'accepte", "checkbox")}
      <FormAlert message={form.formError} />
      <button {...form.submitProps}>{SUBMIT}</button>
    </form>
  );
}

function renderForm(action: SafeAction<string>) {
  render(
    <NextIntlClientProvider
      locale="fr"
      messages={{ validation: fr.validation, forms: fr.forms }}
      timeZone="Africa/Nouakchott"
    >
      <TestForm action={action} />
    </NextIntlClientProvider>,
  );
}

function fillValidForm() {
  fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Sara" } });
  fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "sara@example.com" } });
  fireEvent.click(screen.getByLabelText("J'accepte"));
}

/** An action whose answer the test releases when it wants. */
function deferredAction() {
  let resolve: (result: ActionResult<string>) => void = () => undefined;
  const action = vi.fn<SafeAction<string>>(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  return { action, resolve: (result: ActionResult<string>) => resolve(result) };
}

describe("useActionForm", () => {
  it("shows translated field errors, links them to their fields and focuses the first invalid field", () => {
    const action = vi.fn<SafeAction<string>>();
    renderForm(action);
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "nope" } });

    fireEvent.click(screen.getByRole("button", { name: SUBMIT }));

    const name = screen.getByLabelText("Nom");
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription("Ce champ est obligatoire.");
    expect(screen.getByLabelText("E-mail")).toHaveAccessibleDescription(
      "Saisissez une adresse e-mail valide.",
    );
    expect(screen.getByLabelText("J'accepte")).toHaveAccessibleDescription(
      "Vous devez accepter pour continuer.",
    );
    // Client-side validation stops the request.
    expect(action).not.toHaveBeenCalled();
  });

  it("drops an error once its field is fixed, without adding new ones while typing", () => {
    renderForm(vi.fn<SafeAction<string>>());
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "sara@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: SUBMIT }));
    expect(screen.getByLabelText("Nom")).toHaveAttribute("aria-invalid", "true");

    fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Sara" } });

    expect(screen.getByLabelText("Nom")).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText("Ce champ est obligatoire.")).toBeNull();
    // Still wrong: still said.
    expect(screen.getByLabelText("J'accepte")).toHaveAccessibleDescription(
      "Vous devez accepter pour continuer.",
    );
    // A field that had no error gets none until the next submit.
    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "nope" } });
    expect(screen.getByLabelText("E-mail")).not.toHaveAttribute("aria-invalid");
  });

  it("sends the values with the page's locale and disables submit while pending", async () => {
    const { action, resolve } = deferredAction();
    renderForm(action);
    fillValidForm();

    fireEvent.click(screen.getByRole("button", { name: SUBMIT }));

    expect(action).toHaveBeenCalledWith(
      { name: "Sara", email: "sara@example.com", consent: true },
      "fr",
    );
    expect(screen.getByRole("button", { name: SUBMIT })).toBeDisabled();
    // A new app version cannot reload the page while the submission is pending.
    expect(canReloadNow()).toBe(false);

    await act(async () => resolve({ ok: true, data: "done" }));
    expect(screen.getByRole("button", { name: SUBMIT })).toBeEnabled();
    expect(canReloadNow()).toBe(true);
  });

  it("shows the server's field errors and form-level message, keeping the entered data", async () => {
    const { action, resolve } = deferredAction();
    renderForm(action);
    fillValidForm();
    fireEvent.click(screen.getByRole("button", { name: SUBMIT }));

    await act(async () =>
      resolve({
        ok: false,
        error: {
          code: "VALIDATION_FAILED",
          message: "Certains champs sont à corriger.",
          fields: { email: "Cette adresse est déjà utilisée." },
        },
      }),
    );

    const email = screen.getByLabelText("E-mail");
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription("Cette adresse est déjà utilisée.");
    expect(email).toHaveValue("sara@example.com");
    expect(screen.getByRole("alert")).toHaveTextContent("Certains champs sont à corriger.");
  });

  it("says the network is down instead of showing a generic error", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const action = vi.fn<SafeAction<string>>().mockRejectedValue(new TypeError("Failed to fetch"));
    renderForm(action);
    fillValidForm();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: SUBMIT }));
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Vous êtes hors connexion.");
    expect(screen.getByLabelText("Nom")).toHaveValue("Sara");
  });
});

const STEP_LABELS = { name: "Nom", email: "E-mail", next: "Suivant" };

function StepForm({ onInvalid }: { onInvalid: (fields: string[]) => void }) {
  const form = useActionForm({ schema, action: vi.fn<SafeAction<string>>(), onInvalid });
  return (
    <form {...form.formProps}>
      <label {...form.labelProps("name")}>{STEP_LABELS.name}</label>
      <input {...form.controlProps("name")} />
      <p {...form.errorProps("name")}>{form.fieldError("name")}</p>
      <label {...form.labelProps("email")}>{STEP_LABELS.email}</label>
      <input {...form.controlProps("email")} />
      <p {...form.errorProps("email")}>{form.fieldError("email")}</p>
      <button type="button" onClick={() => form.validateFields(["name"]) && onInvalid([])}>
        {STEP_LABELS.next}
      </button>
    </form>
  );
}

describe("multi-step forms", () => {
  it("validates one step's fields only and reports the invalid ones", () => {
    const onInvalid = vi.fn();
    render(
      <NextIntlClientProvider
        locale="fr"
        messages={{ validation: fr.validation, forms: fr.forms }}
        timeZone="Africa/Nouakchott"
      >
        <StepForm onInvalid={onInvalid} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(onInvalid).toHaveBeenLastCalledWith(["name"]);
    expect(screen.getByLabelText("Nom")).toHaveFocus();
    expect(screen.getByLabelText("E-mail")).not.toHaveAttribute("aria-invalid");
    fireEvent.change(screen.getByLabelText("Nom"), { target: { value: "Sara" } });
    fireEvent.click(screen.getByRole("button", { name: "Suivant" }));
    expect(onInvalid).toHaveBeenLastCalledWith([]);
    expect(screen.getByLabelText("Nom")).not.toHaveAttribute("aria-invalid");
  });
});
