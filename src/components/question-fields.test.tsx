// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";

import fr from "@/messages/fr.json";

import { QuestionFields, type ShownQuestion } from "./question-fields";

const options = [
  { id: "a", label: "Instagram" },
  { id: "b", label: "Un ami" },
  { id: "c", label: "WhatsApp" },
];
const QUESTIONS: ShownQuestion[] = [
  {
    id: "short",
    kind: "short_text",
    label: "Filière",
    helpText: "",
    options: [],
    isRequired: true,
  },
  {
    id: "long",
    kind: "long_text",
    label: "Vos attentes",
    helpText: "En quelques mots",
    options: [],
    isRequired: false,
  },
  { id: "single", kind: "single_choice", label: "Niveau", helpText: "", options, isRequired: true },
  {
    id: "multi",
    kind: "multiple_choice",
    label: "Centres d’intérêt",
    helpText: "",
    options,
    isRequired: true,
  },
];

function renderFields(withErrors = false) {
  return render(
    <NextIntlClientProvider
      locale="fr"
      messages={{ questionFields: fr.questionFields }}
      timeZone="Africa/Nouakchott"
    >
      <form data-testid="form">
        <QuestionFields
          questions={QUESTIONS}
          {...(withErrors
            ? {
                wiring: (id: string) => ({
                  control: {
                    name: `answers.${id}`,
                    id: `answer-${id}`,
                    "data-field": `answers.${id}`,
                    "aria-invalid": true,
                    "aria-describedby": `answer-${id}-error`,
                  },
                  error: "Ce champ est obligatoire.",
                  errorId: `answer-${id}-error`,
                }),
              }
            : {})}
        />
      </form>
    </NextIntlClientProvider>,
  );
}

describe("QuestionFields", () => {
  it("renders each kind under its label", () => {
    renderFields();
    expect(screen.getByRole("textbox", { name: /Filière/ }).tagName).toBe("INPUT");
    expect(screen.getByRole("textbox", { name: /Vos attentes/ }).tagName).toBe("TEXTAREA");
    expect(screen.getByRole("combobox", { name: /Niveau/ })).toBeTruthy();
    const group = screen.getByRole("group", { name: /Centres d’intérêt/ });
    expect(group.querySelectorAll("input[type=checkbox]")).toHaveLength(3);
  });

  it("marks required and optional questions, and links the help text", () => {
    renderFields();
    expect(screen.getByRole("textbox", { name: /Filière.*\(obligatoire\)/ })).toHaveProperty(
      "required",
      true,
    );
    const optional = screen.getByRole("textbox", { name: /Vos attentes.*\(facultatif\)/ });
    expect(optional).toHaveProperty("required", false);
    const help = document.getElementById(optional.getAttribute("aria-describedby") ?? "");
    expect(help?.textContent).toBe("En quelques mots");
  });

  it("submits nothing without a form's wiring (preview)", () => {
    renderFields();
    const form = screen.getByTestId("form");
    expect(
      [...form.querySelectorAll("[name]")].filter((field) => field.getAttribute("name")),
    ).toEqual([]);
  });

  it("shows each error, linked to its field", () => {
    renderFields(true);
    const short = screen.getByRole("textbox", { name: /Filière/ });
    expect(short.getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById("answer-short-error")?.textContent).toBe(
      "Ce champ est obligatoire.",
    );
    expect(short.getAttribute("aria-describedby")).toContain("answer-short-error");
    expect(screen.getAllByText("Ce champ est obligatoire.")).toHaveLength(4);
  });

  it("posts a multiple choice as option ids joined by commas, in option order", () => {
    renderFields(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "WhatsApp" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Instagram" }));
    const hidden = document.querySelector<HTMLInputElement>('input[name="answers.multi"]');
    expect(hidden?.value).toBe("a,c");
    fireEvent.click(screen.getByRole("checkbox", { name: "Instagram" }));
    expect(hidden?.value).toBe("c");
  });
});
