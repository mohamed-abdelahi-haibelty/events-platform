// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CustomQuestion } from "@/features/registrations/lib/questions";
import type { SafeAction } from "@/lib/safe-action";
import fr from "@/messages/fr.json";

import { QuestionsStep } from "./questions-step";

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

function renderStep(options: { hasRegistrations?: boolean; questions?: CustomQuestion[] } = {}) {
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
      <QuestionsStep
        eventId={EVENT}
        autosave={false}
        action={action}
        contentLocale="fr"
        otherLocales={[]}
        languages={{ fr: "Français", ar: "العربية", en: "English" }}
        hasRegistrations={options.hasRegistrations ?? false}
        initial={{ profileFields: [], questions: options.questions ?? [] }}
      />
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
  act(async () => fireEvent.click(screen.getByRole("button", { name: /Enregistrer/ })));
const add = (kind: string) => fireEvent.click(screen.getByRole("button", { name: kind }));

describe("QuestionsStep", () => {
  it("adds a question and shows it in the live preview", () => {
    renderStep();
    expect(screen.getByText(/Aucune question pour l’instant/)).toBeTruthy();
    add("Texte court");
    fireEvent.change(labelInput(0), { target: { value: "Votre école" } });
    const preview = screen.getByRole("region", { name: "Aperçu participant" });
    expect(within(preview).getByText("Votre école")).toBeTruthy();
    expect(within(preview).getByText(/répond à 1 question/)).toBeTruthy();
  });

  it("reorders with the up and down buttons and saves in the new order", async () => {
    const action = renderStep();
    add("Texte court");
    add("Texte long");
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
    add("Liste");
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
    expect(screen.getByText(/Archivée : masquée/)).toBeTruthy();
    const preview = screen.getByRole("region", { name: "Aperçu participant" });
    expect(within(preview).queryByText("Filière")).toBeNull();
    await save();
    const input = action.mock.calls[0]?.[0] as { questions: { id: string; archived: string }[] };
    expect(input.questions).toEqual([expect.objectContaining({ id: SAVED.id, archived: "true" })]);
  });
});
