// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CustomQuestion } from "@/features/registrations/lib/questions";
import type { SafeAction } from "@/lib/safe-action";
import fr from "@/messages/fr.json";

import { QuestionsSection } from "./questions-step";
import { StepPage } from "./step-page";

const push = vi.fn();
vi.mock("@/lib/i18n/navigation", () => ({ useRouter: () => ({ push }) }));
afterEach(() => vi.clearAllMocks());

const EVENT = "0190c000-0000-7000-8000-000000000001";
const SAVED: CustomQuestion = {
  id: "0190c000-0000-7000-8000-000000000002",
  kind: "short_text",
  label: { fr: "Filière" },
  helpText: {},
  options: [],
  isRequired: false,
  archived: false,
};

function renderStep(
  options: { hasRegistrations?: boolean; questions?: CustomQuestion[]; typeSlug?: string } = {},
) {
  const action = vi.fn<SafeAction<{ eventId: string; savedAt: string }>>(async () => ({
    ok: true,
    data: { eventId: EVENT, savedAt: new Date().toISOString() },
  }));
  render(
    <NextIntlClientProvider
      locale="fr"
      messages={{
        eventEditor: fr.eventEditor,
        questionFields: fr.questionFields,
        validation: fr.validation,
        forms: fr.forms,
      }}
      timeZone="Africa/Nouakchott"
    >
      <StepPage step="registration" eventId={EVENT} autosave={false}>
        <QuestionsSection
          eventId={EVENT}
          action={action}
          eventTypeSlug={options.typeSlug ?? null}
          contentLocale="fr"
          otherLocales={[]}
          languages={{ fr: "Français", ar: "العربية", en: "English" }}
          hasRegistrations={options.hasRegistrations ?? false}
          initial={{ profileFields: [], questions: options.questions ?? [] }}
        />
      </StepPage>
    </NextIntlClientProvider>,
  );
  return action;
}

const list = () => screen.getByRole("list", { name: "Vos questions" });
const cards = () =>
  within(list())
    .getAllByRole("listitem")
    .filter((item) => item.parentElement === list());
const labelInputs = () => within(list()).getAllByRole("textbox", { name: "Intitulé" });
function labelInput(index: number) {
  const input = labelInputs()[index];
  if (!input) throw new Error(`No question ${index}`);
  return input;
}
const save = () =>
  act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer les modifications" })),
  );
async function add(kind: string) {
  fireEvent.click(screen.getByRole("button", { name: "Ajouter une question" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: kind }));
}

describe("QuestionsStep", () => {
  it("adds a question and shows it in the live preview", async () => {
    renderStep();
    expect(screen.getByText(/Aucune question pour l’instant/)).toBeTruthy();
    await add("Texte court");
    fireEvent.change(labelInput(0), { target: { value: "Votre école" } });
    const preview = screen.getByRole("region", { name: "Aperçu participant" });
    expect(within(preview).getByText("Votre école")).toBeTruthy();
    expect(within(preview).getByText(/répond à 1 question/)).toBeTruthy();
  });

  it("reorders with the up and down buttons and saves in the new order", async () => {
    const action = renderStep();
    await add("Texte court");
    await add("Texte long");
    fireEvent.change(labelInput(0), { target: { value: "Première" } });
    fireEvent.change(labelInput(1), { target: { value: "Seconde" } });
    expect(screen.getByRole("button", { name: "Monter la question 1" })).toHaveProperty(
      "disabled",
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "Descendre la question 1" }));
    expect(labelInputs().map((input) => (input as HTMLInputElement).value)).toEqual([
      "Seconde",
      "Première",
    ]);
    await save();
    const input = action.mock.calls[0]?.[0] as { questions: { label: { fr: string } }[] };
    expect(input.questions.map((question) => question.label.fr)).toEqual(["Seconde", "Première"]);
  });

  it("validates choices before saving: labelled, at least two", async () => {
    const action = renderStep();
    await add("Liste");
    fireEvent.change(labelInput(0), { target: { value: "Niveau" } });
    const remove = screen.getByRole("button", { name: "Retirer le choix 1" });
    expect(remove).toHaveProperty("disabled", true);
    await save();
    expect(action).not.toHaveBeenCalled();
    const option = screen.getByRole("textbox", { name: "Choix 1" });
    expect(option.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getAllByText(fr.validation.required).length).toBeGreaterThan(0);
  });

  it("adds the student forum preset with its profile fields", async () => {
    const action = renderStep();
    fireEvent.click(screen.getByRole("button", { name: /Forum étudiant/ }));
    expect(cards()).toHaveLength(3);
    expect(screen.getByRole("checkbox", { name: /Téléphone/ })).toHaveProperty("checked", true);
    expect(screen.getByRole("checkbox", { name: /Ville/ })).toHaveProperty("checked", true);
    await save();
    const input = action.mock.calls[0]?.[0] as {
      profileFields: Record<string, boolean>;
      questions: { kind: string; isRequired: string }[];
    };
    expect(input.profileFields).toMatchObject({ phone: true, city: true, email: false });
    expect(input.questions.map((question) => [question.kind, question.isRequired])).toEqual([
      ["single_choice", "true"],
      ["single_choice", "true"],
      ["multiple_choice", "false"],
    ]);
  });

  it("once people registered: archives instead of deleting, keeps new questions optional", async () => {
    const action = renderStep({ hasRegistrations: true, questions: [SAVED] });
    expect(screen.getByRole("note").textContent).toMatch(/déjà inscrites/);
    expect(screen.getByRole("switch", { name: /Obligatoire/ }).hasAttribute("data-disabled")).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "Actions de la question 1" }));
    expect(screen.queryByRole("menuitem", { name: "Supprimer" })).toBeNull();
    fireEvent.click(await screen.findByRole("menuitem", { name: "Archiver" }));
    // Archived questions are tucked away, still sent with the form.
    const toggle = screen.getByRole("button", { name: "Voir les questions archivées (1)" });
    expect(list().querySelector("li")?.hidden).toBe(true);
    fireEvent.click(toggle);
    expect(screen.getByText(/Archivée : masquée/)).toBeTruthy();
    const preview = screen.getByRole("region", { name: "Aperçu participant" });
    expect(within(preview).queryByText("Filière")).toBeNull();
    await save();
    const input = action.mock.calls[0]?.[0] as { questions: { id: string; archived: string }[] };
    expect(input.questions).toEqual([expect.objectContaining({ id: SAVED.id, archived: "true" })]);
  });

  it("suggests the template that fits the event's type first", () => {
    renderStep({ typeSlug: "atelier-formation" });
    const templates = screen.getByText("Partir d'un modèle").parentElement?.querySelector("ul");
    const first = templates?.querySelector("li button");
    expect(first?.textContent).toMatch(/Atelier ou formation.*Suggéré/);
  });
});
