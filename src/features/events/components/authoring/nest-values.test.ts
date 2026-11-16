import { expect, test } from "vitest";
import { nestValues } from "./nest-values";

test("dotted names become objects and numbered names become lists", () => {
  expect(
    nestValues({
      step: "programme",
      "translations.fr.targetAudience": "Étudiants",
      "translations.fr.program.0.time": "09:00",
      "translations.fr.program.1.time": "10:00",
      "translations.fr.program.0.title": "Accueil",
      "days.0.label": "J1",
    }),
  ).toEqual({
    step: "programme",
    translations: {
      fr: {
        targetAudience: "Étudiants",
        program: [{ time: "09:00", title: "Accueil" }, { time: "10:00" }],
      },
    },
    days: [{ label: "J1" }],
  });
});
