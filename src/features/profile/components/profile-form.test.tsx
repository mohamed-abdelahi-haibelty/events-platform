// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { expect, test, vi } from "vitest";
import messages from "@/messages/fr.json";
import { ProfileForm, type ProfileFormLabels } from "./profile-form";

const labels: ProfileFormLabels = {
  firstName: "First name",
  lastName: "Last name",
  birthDate: "Date of birth",
  phone: "Phone",
  cityId: "City",
  email: "Email",
  chooseCity: "Choose city",
  chooseDate: "Choose a date",
  submit: "Continue",
  pending: "Saving",
  saved: "Saved",
};
const initial = {
  firstName: "Sara",
  lastName: "Example",
  birthDate: "2000-01-01",
  phone: "22123456",
  cityId: "019a77bc-0800-7000-8000-000000000001",
  email: "fixture@example.test",
};
function form(
  action = vi
    .fn()
    .mockResolvedValue({ ok: false, error: { code: "UNEXPECTED", message: "Try again" } }),
) {
  render(
    <NextIntlClientProvider
      locale="en"
      messages={{ validation: messages.validation, forms: messages.forms }}
    >
      <ProfileForm
        initial={initial}
        cities={[{ id: initial.cityId, label: "City" }]}
        labels={labels}
        action={action}
      />
    </NextIntlClientProvider>,
  );
  return action;
}
test("invalid fields have associated errors, receive focus and preserve entered values", async () => {
  const action = form();
  fireEvent.change(screen.getByLabelText("First name"), { target: { value: "Sara42" } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(action).not.toHaveBeenCalled();
  expect(screen.getByLabelText("First name")).toHaveFocus();
  expect(screen.getByLabelText("First name")).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByLabelText("First name")).toHaveAccessibleDescription();
  expect(screen.getByLabelText("Last name")).toHaveValue("Example");
});
test("server failure keeps all values and announces the error; phone stays LTR", async () => {
  const action = form();
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await waitFor(() => expect(action).toHaveBeenCalled());
  expect(await screen.findByText("Try again")).toBeVisible();
  expect(screen.getByLabelText("First name")).toHaveValue("Sara");
  expect(screen.getByLabelText("Phone")).toHaveValue("22123456");
  expect(screen.getByLabelText("Phone")).toHaveAttribute("dir", "ltr");
  // The birth date is the date picker: it shows the kept date and submits it as ISO.
  expect(screen.getByLabelText("Date of birth")).toHaveTextContent("Jan 1, 2000");
  expect(document.querySelector('input[name="birthDate"]')).toHaveValue("2000-01-01");
  expect(screen.getByLabelText("City")).toHaveTextContent("City");
  expect(document.querySelector('input[name="cityId"]')).toHaveValue(initial.cityId);
  expect(screen.getByLabelText("Email")).toHaveAttribute("readonly");
});
