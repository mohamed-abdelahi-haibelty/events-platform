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

export type EmailChrome = {
  locale: Locale;
  appName: string;
  logoUrl: string;
  celebrateUrl: string;
  securityUrl: string;
  alertUrl: string;
  headerLabel: string;
  preview: string;
  credit: string;
  reason: string;
  accountLabel: string;
  accountUrl: string;
  remindersLabel: string;
  remindersUrl: string;
  privacyLabel: string;
  privacyUrl: string;
  languages: Record<Locale, string>;
};

export function fontFor(locale: Locale, display = false): string {
  if (locale === "ar") return emailTheme.fontArabic;
  return display ? emailTheme.fontLatinDisplay : emailTheme.fontLatin;
}

/** Shared table shell; individual patterns supply their own coloured content tiles. */
export function EmailLayout({ chrome, children }: { chrome: EmailChrome; children: ReactNode }) {
  const dir = getDirection(chrome.locale);
  const start = dir === "rtl" ? "right" : "left";
  const end = dir === "rtl" ? "left" : "right";
  const linkStyle = { color: emailTheme.ink, textDecoration: "underline", fontWeight: 700 };
  return (
    <Html lang={chrome.locale} dir={dir}>
      <Head>
        <meta name="color-scheme" content="light" />
        <meta name="supported-color-schemes" content="light" />
      </Head>
      <Preview>{chrome.preview}</Preview>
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
        <Container dir={dir} style={{ maxWidth: "600px", width: "100%", padding: "0 20px" }}>
          <Section dir={dir} style={{ padding: "0 4px 16px" }}>
            <Row dir={dir}>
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
                <span
                  style={{
                    display: "inline-block",
                    padding: "6px 12px",
                    backgroundColor: emailTheme.tile,
                    borderRadius: "9999px",
                    fontSize: "12px",
                    fontWeight: 700,
                  }}
                >
                  {chrome.headerLabel}
                </span>
              </Column>
            </Row>
          </Section>
          {children}
          <Section dir={dir} style={{ padding: "32px 12px 0", textAlign: "center" }}>
            <Img
              src={chrome.logoUrl}
              width="30"
              height="34"
              alt=""
              style={{ display: "block", margin: "0 auto 12px" }}
            />
            <Text
              style={{
                margin: "0 0 8px",
                fontSize: "12px",
                lineHeight: 1.5,
                color: emailTheme.muted,
              }}
            >
              {chrome.reason}
            </Text>
            <Text style={{ margin: "0 0 8px", fontSize: "12px", lineHeight: 1.6 }}>
              <Link href={chrome.accountUrl} style={linkStyle}>
                {chrome.accountLabel}
              </Link>
              {" · "}
              <Link href={chrome.remindersUrl} style={linkStyle}>
                {chrome.remindersLabel}
              </Link>
              {" · "}
              <Link href={chrome.privacyUrl} style={linkStyle}>
                {chrome.privacyLabel}
              </Link>
            </Text>
            <Text style={{ margin: "0 0 8px", fontSize: "12px", color: emailTheme.muted }}>
              <Link href={chrome.languages.fr} style={{ color: emailTheme.muted }}>
                FR
              </Link>
              {" · "}
              <Link href={chrome.languages.ar} style={{ color: emailTheme.muted }}>
                العربية
              </Link>
              {" · "}
              <Link href={chrome.languages.en} style={{ color: emailTheme.muted }}>
                EN
              </Link>
            </Text>
            <Text style={{ margin: 0, fontSize: "11px", lineHeight: 1.5, color: emailTheme.muted }}>
              {chrome.credit}
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}
