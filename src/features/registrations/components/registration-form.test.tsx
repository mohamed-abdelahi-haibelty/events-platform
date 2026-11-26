// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PRIVACY_POLICY_VERSION } from "@/lib/config";
import type { ActionResult } from "@/lib/errors/result";
import fr from "@/messages/fr.json";

import type { ConsentField, CustomQuestion } from "../lib/questions";
import { RegisteredCardLink } from "./registered-card-link";
import { RegistrationForm, type RegisterResult } from "./registration-form";

const refresh = vi.hoisted(() => vi.fn());
const tracked = vi.hoisted(() => vi.fn());
vi.mock("@/lib/i18n/navigation", () => ({
  useRouter: () => ({ refresh }),
  Link: ({
    href,
    children,
  }: {
    href: string | { params: { cardToken: string } };
    children: React.ReactNode;
  }) => (
    <a href={typeof href === "string" ? href : `/cards/${href.params.cardToken}`}>{children}</a>
  ),
}));
vi.mock("@/lib/analytics/track", () => ({ track: tracked }));

const EVENT_ID = "019a0000-0000-7000-8000-0000000000aa";
const text = (id: string, label: string, isRequired = false): CustomQuestion => ({
  id,
  kind: "short_text",
  label: { fr: label },
  helpText: {},
  options: [],
  isRequired,
  archived: false,
});
const shownOf = (questions: CustomQuestion[]) =>
  questions.map((question) => ({
    id: question.id,
    kind: question.kind,
    label: question.label.fr ?? "",
    helpText: "",
    options: [],
    isRequired: question.isRequired,
  }));

const LEVEL = text("q-level", "Niveau d’études");
const FIELD = text("q-field", "Filière");
const CITY_TALK = text("q-talk", "Atelier choisi");

const DETAILS = "Vos données";
const ACCEPT = "J’accepte la politique de confidentialité";
const DONE = "C’est fait !";
const BACK = "Retour à l’événement";

type Action = (input: unknown, locale: unknown) => Promise<ActionResult<RegisterResult>>;

function form(
  action: Action,
  questions: CustomQuestion[],
  consentFields: ConsentField[],
  registered = false,
  success: React.ReactNode = <h2>{DONE}</h2>,
) {
  return (
    <NextIntlClientProvider
      locale="fr"
      messages={{ validation: fr.validation, forms: fr.forms, questionFields: fr.questionFields }}
      timeZone="Africa/Nouakchott"
    >
      <RegistrationForm
        eventId={EVENT_ID}
        registered={registered}
        questions={questions}
        shown={shownOf(questions)}
        consentFields={consentFields}
        policyVersion={PRIVACY_POLICY_VERSION}
        action={action}
        details={<p>{DETAILS}</p>}
        acceptLabel={ACCEPT}
        success={success}
        back={<span role="link">{BACK}</span>}
        labels={{
          questionsTitle: "Questions de l’organisateur",
          consentTitle: "Ce que Studio recevra",
          answers: "Vos réponses aux questions ci-dessus",
          fields: fr.registration.fields,
          submit: "S’inscrire",
          pending: "Inscription en cours…",
          retry: "Réessayer",
          offline: fr.registration.offline,
          conflict: fr.registration.conflict,
          emailDelayed: fr.registration.success.emailDelayed,
        }}
      />
    </NextIntlClientProvider>
  );
}

const submit = () => screen.getByRole("button", { name: /S’inscrire|Réessayer/ });
const accept = () => screen.getByRole("checkbox");
const consentList = () =>
  Array.from(document.querySelectorAll<HTMLElement>("[data-consent-field]")).map(
    (item) => item.dataset.consentField,
  );
const ok = (data: Partial<RegisterResult> = {}): ActionResult<RegisterResult> => ({
  ok: true,
  data: {
    registrationId: "r1",
    created: true,
    firstRegistration: true,
    cardToken: "AbCdEfGhIjKlMnOpQrStUv",
    emailDelayed: false,
    ...data,
  },
});
const refused = (code: string, message: string) =>
  ({ ok: false, error: { code, message } }) as ActionResult<RegisterResult>;

beforeEach(() => {
  refresh.mockClear();
  tracked.mockClear();
});
afterEach(() => vi.restoreAllMocks());

describe("RegistrationForm", () => {
  it("lists exactly the fields the server gives, and sends that list once accepted", async () => {
    const action = vi.fn<Action>(async () => ok());
    render(form(action, [LEVEL], ["first_name", "last_name", "phone", "city"]));
    expect(consentList()).toEqual(["first_name", "last_name", "phone", "city"]);
    const consent = document.querySelector<HTMLElement>("[data-consent]");
    expect(consent && within(consent).getByText("Téléphone")).toBeTruthy();
    expect(consent && within(consent).queryByText("Date de naissance")).toBeNull();
    // The answers are part of what the organizer receives.
    expect(screen.getByText("Vos réponses aux questions ci-dessus")).toBeTruthy();
    expect(tracked).toHaveBeenCalledWith("registration_started", {});

    // Impossible without accepting the privacy policy.
    expect(submit()).toHaveProperty("disabled", true);
    fireEvent.click(accept());
    expect(submit()).toHaveProperty("disabled", false);
    fireEvent.click(accept());
    expect(submit()).toHaveProperty("disabled", true);
    fireEvent.click(accept());

    fireEvent.change(screen.getByLabelText(/Niveau d’études/), { target: { value: "Licence" } });
    fireEvent.click(submit());
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(action.mock.calls[0]?.[0]).toEqual({
      eventId: EVENT_ID,
      answers: { "q-level": "Licence" },
      consent: {
        policyVersion: PRIVACY_POLICY_VERSION,
        fields: ["first_name", "last_name", "phone", "city"],
      },
    });
    expect(tracked).toHaveBeenCalledWith("registration_submitted", {});
    await screen.findByRole("heading", { name: "C’est fait !" });
  });

  it("keeps the confirmation when the page re-renders after the submit", async () => {
    const action = vi.fn<Action>(async () => ok({ emailDelayed: true }));
    const view = render(form(action, [], ["first_name", "last_name"]));
    fireEvent.click(accept());
    fireEvent.click(submit());
    await screen.findByRole("heading", { name: DONE });
    // The server now knows the registration: same component, confirmation kept.
    act(() => view.rerender(form(action, [], ["first_name", "last_name"], true)));
    expect(screen.getByRole("heading", { name: DONE })).toBeTruthy();
    expect(screen.getByText(fr.registration.success.emailDelayed)).toBeTruthy();
  });

  it("links the confirmation to the card the action returned, without a page refresh", async () => {
    const action = vi.fn<Action>(async () => ok());
    render(
      form(
        action,
        [],
        ["first_name", "last_name"],
        false,
        <RegisteredCardLink cardToken={null} className="">
          {DONE}
        </RegisteredCardLink>,
      ),
    );
    fireEvent.click(accept());
    fireEvent.click(submit());
    const link = await screen.findByRole("link", { name: DONE });
    expect(link.getAttribute("href")).toBe("/cards/AbCdEfGhIjKlMnOpQrStUv");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("opened again right after registering, shows the confirmation", () => {
    render(form(vi.fn<Action>(), [], ["first_name", "last_name"], true));
    expect(screen.getByRole("heading", { name: DONE })).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("hides the questions block when the event has none", () => {
    render(form(vi.fn<Action>(), [], ["first_name", "last_name"]));
    expect(screen.queryByText("Questions de l’organisateur")).toBeNull();
    expect(screen.queryByText("Vos réponses aux questions ci-dessus")).toBeNull();
  });

  it("on CONFLICT reloads the questions and the list, keeps the answers that still apply, asks again", async () => {
    const action = vi.fn<Action>(async () => refused("CONFLICT", "Ces informations ont changé."));
    const view = render(form(action, [LEVEL, FIELD], ["first_name", "last_name"]));
    fireEvent.change(screen.getByLabelText(/Niveau d’études/), { target: { value: "Master" } });
    fireEvent.change(screen.getByLabelText(/Filière/), { target: { value: "Droit" } });
    fireEvent.click(accept());
    fireEvent.click(submit());
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(fr.registration.conflict)).toBeTruthy();

    // The refreshed page: one question removed, one added, a profile field now shared.
    act(() => {
      view.rerender(form(action, [FIELD, CITY_TALK], ["first_name", "last_name", "phone"]));
    });
    // The submission runs in an async transition that may still be settling: wait until
    // the refreshed questions are shown before reading the rest of the form.
    await waitFor(() => expect(screen.queryByLabelText(/Niveau d’études/)).toBeNull());
    expect((await screen.findByLabelText<HTMLInputElement>(/Atelier choisi/)).value).toBe("");
    expect(screen.getByLabelText<HTMLInputElement>(/Filière/).value).toBe("Droit");
    expect(consentList()).toEqual(["first_name", "last_name", "phone"]);
    // The new list has to be accepted again.
    expect(accept().getAttribute("aria-checked")).toBe("false");
    expect(submit()).toHaveProperty("disabled", true);

    action.mockImplementation(async () => ok());
    fireEvent.click(accept());
    fireEvent.click(submit());
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(action.mock.calls[1]?.[0]).toMatchObject({
      answers: { "q-field": "Droit", "q-talk": "" },
      consent: { fields: ["first_name", "last_name", "phone"] },
    });
  });

  it("a refusal that ends the attempt says what happened and leads back to the event", async () => {
    const action = vi.fn<Action>(async () => refused("EVENT_FULL", "Cet événement est complet."));
    render(form(action, [], ["first_name", "last_name"]));
    fireEvent.click(accept());
    fireEvent.click(submit());
    expect((await screen.findByText("Cet événement est complet.")).getAttribute("role")).toBe(
      "alert",
    );
    expect(screen.getByRole("link", { name: "Retour à l’événement" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "S’inscrire" })).toBeNull();
  });

  it("offline: explains that registering needs a connection and offers to retry, nothing queued", async () => {
    const action = vi.fn<Action>(async () => {
      throw new TypeError("Failed to fetch");
    });
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(form(action, [LEVEL], ["first_name", "last_name"]));
    fireEvent.change(screen.getByLabelText(/Niveau d’études/), { target: { value: "Licence" } });
    fireEvent.click(accept());
    fireEvent.click(submit());
    expect(await screen.findByText(fr.registration.offline)).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Réessayer" })).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/Niveau d’études/).value).toBe("Licence");

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    action.mockImplementation(async () => ok({ emailDelayed: true }));
    fireEvent.click(submit());
    await screen.findByRole("heading", { name: "C’est fait !" });
    expect(action).toHaveBeenCalledTimes(2);
    // The card email waits for the budget: the card is already available here.
    expect(screen.getByText(fr.registration.success.emailDelayed)).toBeTruthy();
  });
});
