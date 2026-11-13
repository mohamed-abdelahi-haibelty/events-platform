import type { ReactNode } from "react";
import {
  Body,
  Column,
  Container,
  Head,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "react-email";

import type { Locale } from "../../config";
import { getDirection } from "../../i18n/direction";
import { emailTheme } from "./theme";

/** Shared text of every email's header and footer, already translated. */
export type EmailChrome = {
  locale: Locale;
  appName: string;
  logoUrl: string;
  /** Short label at the end of the header row ("Code de connexion"). */
  headerLabel: string;
  /** Inbox preview line, shown next to the subject. */
  preview: string;
  credit: string;
  remindersLabel: string;
  remindersUrl: string;
  privacyLabel: string;
  privacyUrl: string;
};

export function fontFor(locale: Locale, display = false): string {
  if (locale === "ar") return emailTheme.fontArabic;
  return display ? emailTheme.fontLatinDisplay : emailTheme.fontLatin;
}

/**
 * Shared email shell (design `email-01-code`): logo row, one white tile for the content,
 * a centred footer. Table-based through React Email so Gmail, Outlook and Apple Mail
 * agree; `dir` and `lang` make Arabic read right to left.
 */
export function EmailLayout({ chrome, children }: { chrome: EmailChrome; children: ReactNode }) {
  const dir = getDirection(chrome.locale);
  const start = dir === "rtl" ? "right" : "left";
  const end = dir === "rtl" ? "left" : "right";
  return (
    <Html lang={chrome.locale} dir={dir}>
      <Head />
      <Preview>{chrome.preview}</Preview>
      {/* Body sets its own dir and lang (ltr/en by default): they must repeat the locale's. */}
      <Body
        dir={dir}
        lang={chrome.locale}
        style={{
          margin: 0,
          padding: "24px 0",
          backgroundColor: emailTheme.canvas,
          color: emailTheme.ink,
          fontFamily: fontFor(chrome.locale),
        }}
      >
        <Container style={{ maxWidth: "560px", width: "100%", padding: "0 8px" }}>
          <Section style={{ padding: "0 4px 12px" }}>
            <Row>
              <Column style={{ width: "42px", verticalAlign: "middle" }}>
                <Img
                  src={chrome.logoUrl}
                  width="30"
                  height="34"
                  alt=""
                  style={{ display: "block" }}
                />
              </Column>
              <Column style={{ verticalAlign: "middle", textAlign: start }}>
                <Text
                  style={{
                    margin: 0,
                    fontFamily: fontFor(chrome.locale, true),
                    fontWeight: 800,
                    fontSize: "20px",
                    letterSpacing: chrome.locale === "ar" ? "normal" : "-0.02em",
                  }}
                >
                  {chrome.appName}
                </Text>
              </Column>
              <Column style={{ verticalAlign: "middle", textAlign: end }}>
                <Text
                  style={{ margin: 0, fontSize: "12px", fontWeight: 500, color: emailTheme.muted }}
                >
                  {chrome.headerLabel}
                </Text>
              </Column>
            </Row>
          </Section>
          <Section
            style={{
              backgroundColor: emailTheme.tile,
              borderRadius: emailTheme.tileRadius,
              padding: "32px",
              textAlign: start,
            }}
          >
            {children}
          </Section>
          <Text
            style={{
              margin: "20px 0 0",
              padding: "0 8px",
              fontSize: "12px",
              lineHeight: 1.5,
              color: emailTheme.muted,
              textAlign: "center",
            }}
          >
            {chrome.credit}
            <br />
            <Link
              href={chrome.remindersUrl}
              style={{ color: emailTheme.muted, textDecoration: "underline" }}
            >
              {chrome.remindersLabel}
            </Link>
            {" · "}
            <Link
              href={chrome.privacyUrl}
              style={{ color: emailTheme.muted, textDecoration: "underline" }}
            >
              {chrome.privacyLabel}
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
