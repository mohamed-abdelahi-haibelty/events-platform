import type { ReactNode } from "react";
import { Button, Column, Heading, Img, Row, Section, Text } from "react-email";

import { getDirection } from "../../i18n/direction";
import { type EmailChrome, fontFor } from "./layout";
import { emailTheme } from "./theme";

type ContentProps = {
  chrome: EmailChrome;
  title: string;
  intro: string;
  children?: ReactNode;
  /** Deadline, status or other short label for the action-required pattern. */
  label?: string;
  reason?: { label: string; text: string };
};

/** The five catalogue patterns share table geometry and accept translated content. */
function Content({
  chrome,
  title,
  intro,
  children,
  label,
  reason,
  pattern,
}: ContentProps & {
  pattern: "code" | "card" | "good-news" | "action-required" | "bad-news";
}) {
  const dir = getDirection(chrome.locale);
  const dark = pattern === "good-news";
  const background = dark
    ? emailTheme.ink
    : pattern === "bad-news" || pattern === "card"
      ? emailTheme.tile
      : emailTheme.accent;
  const ink = dark ? emailTheme.tile : emailTheme.ink;
  return (
    <Section
      dir={dir}
      style={{
        backgroundColor: background,
        color: ink,
        borderRadius: emailTheme.tileRadius,
        padding: "28px",
        textAlign: dir === "rtl" ? "right" : "left",
      }}
    >
      {label ? (
        <Text style={{ margin: "0 0 12px", fontSize: "12px", fontWeight: 700 }}>
          <span
            style={{
              display: "inline-block",
              borderRadius: "9999px",
              padding: "6px 12px",
              backgroundColor: emailTheme.ink,
              color: emailTheme.tile,
            }}
          >
            {label}
          </span>
        </Text>
      ) : null}
      <Row dir={dir}>
        {pattern === "code" || dark ? (
          <Column style={{ width: "86px", verticalAlign: "top" }}>
            <Img
              src={chrome.celebrateUrl}
              width="64"
              height="72"
              alt=""
              style={{ display: "block" }}
            />
          </Column>
        ) : pattern === "bad-news" ? (
          <Column style={{ width: "68px", verticalAlign: "top" }}>
            <Img
              src={chrome.alertUrl}
              width="24"
              height="24"
              alt=""
              style={{ padding: "14px", backgroundColor: emailTheme.peach, borderRadius: "16px" }}
            />
          </Column>
        ) : null}
        <Column style={{ verticalAlign: "top" }}>
          <Heading
            as="h1"
            style={{
              margin: "0 0 6px",
              fontFamily: fontFor(chrome.locale, true),
              fontWeight: 800,
              fontSize: "30px",
              lineHeight: 1.1,
              letterSpacing: chrome.locale === "ar" ? "normal" : "-0.03em",
              color: ink,
            }}
          >
            {title}
          </Heading>
          <Text
            style={{
              margin: 0,
              fontSize: "15px",
              lineHeight: 1.5,
              color: dark ? emailTheme.onInk : ink,
            }}
          >
            {intro}
          </Text>
        </Column>
      </Row>
      {reason ? (
        <Section
          dir={dir}
          style={{
            marginTop: "20px",
            padding: "18px",
            backgroundColor: emailTheme.surface,
            borderRadius: emailTheme.blockRadius,
            ...(dir === "rtl"
              ? { borderRight: `4px solid ${emailTheme.ink}` }
              : { borderLeft: `4px solid ${emailTheme.ink}` }),
          }}
        >
          <Text
            style={{
              margin: "0 0 8px",
              fontWeight: 700,
              fontSize: "12px",
              color: emailTheme.muted,
            }}
          >
            {reason.label}
          </Text>
          <Text style={{ margin: 0, fontSize: "15px", lineHeight: 1.6 }}>{reason.text}</Text>
        </Section>
      ) : null}
      {children}
    </Section>
  );
}

export const CodeContent = (props: ContentProps) => <Content {...props} pattern="code" />;
export const CardReminderContent = (props: ContentProps) => <Content {...props} pattern="card" />;
export const GoodNewsContent = (props: ContentProps) => <Content {...props} pattern="good-news" />;
export const ActionRequiredContent = (props: ContentProps) => (
  <Content {...props} pattern="action-required" />
);
export const BadNewsContent = (props: ContentProps) => <Content {...props} pattern="bad-news" />;

/** Table-based button: readable with images off and Outlook's rounded corners absent. */
export function EmailAction({
  href,
  children,
  variant = "primary",
}: {
  href: string;
  children: ReactNode;
  variant?: "primary" | "secondary";
}) {
  return (
    <Section style={{ marginTop: "20px", textAlign: "center" }}>
      <Button
        href={href}
        style={{
          boxSizing: "border-box",
          backgroundColor: variant === "primary" ? emailTheme.ink : emailTheme.surface,
          color: variant === "primary" ? emailTheme.tile : emailTheme.ink,
          borderRadius: "9999px",
          padding: "16px 24px",
          fontSize: "15px",
          fontWeight: 700,
          lineHeight: "20px",
          textDecoration: "none",
        }}
      >
        {children}
      </Button>
    </Section>
  );
}
