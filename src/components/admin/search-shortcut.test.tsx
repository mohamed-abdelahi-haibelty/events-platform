// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import { SearchShortcut } from "./search-shortcut";

test("slash focuses the search, but is typed normally in a field", () => {
  render(
    <>
      <input id="search" data-testid="field" />
      <textarea data-testid="reason" />
      <SearchShortcut target="search" />
    </>,
  );
  const reason = screen.getByTestId("reason");
  reason.focus();
  fireEvent.keyDown(reason, { key: "/" });
  expect(document.activeElement).toBe(reason);
  reason.blur();
  fireEvent.keyDown(document.body, { key: "/", ctrlKey: true });
  expect(document.activeElement).not.toBe(screen.getByTestId("field"));
  fireEvent.keyDown(document.body, { key: "/" });
  expect(document.activeElement).toBe(screen.getByTestId("field"));
});
