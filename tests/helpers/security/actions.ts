import * as devForm from "@/app/[locale]/dev/form/actions";
import * as devMedia from "@/app/[locale]/dev/media/actions";
import * as admin from "@/features/admin/account-actions";
import * as auth from "@/features/auth/actions";
import * as cards from "@/features/cards/actions";
import * as artwork from "@/features/cards/artwork-actions";
import * as cardReview from "@/features/cards/review-actions";
import * as checkin from "@/features/checkin/actions";
import * as claims from "@/features/claims/actions";
import * as claimReview from "@/features/claims/review-actions";
import * as event from "@/features/events/actions";
import * as lifecycle from "@/features/events/lifecycle-actions";
import * as moderation from "@/features/events/moderation-actions";
import * as seeded from "@/features/events/seeded-actions";
import * as notifications from "@/features/notifications/actions";
import * as options from "@/features/options/actions";
import * as organizers from "@/features/organizers/actions";
import * as organizerReview from "@/features/organizers/review-actions";
import * as privacy from "@/features/privacy/actions";
import * as privacyAdmin from "@/features/privacy/admin-actions";
import * as profile from "@/features/profile/actions";
import * as email from "@/features/profile/email-actions";
import * as registrations from "@/features/registrations/actions";
import * as reports from "@/features/reports/actions";
import * as scan from "@/features/scan/actions";
import * as staff from "@/features/scan/staff-actions";
import * as sponsors from "@/features/sponsors/actions";
import * as support from "@/features/support/actions";
import * as taxonomy from "@/features/taxonomy/actions";
import * as session from "@/lib/auth/session-actions";
import { DEFAULT_CARD_DESIGN } from "@/features/cards/lib/template";
import { PRIVACY_POLICY_VERSION } from "@/lib/config";
import type { SafeAction } from "@/lib/safe-action";
import type { ErrorCode } from "@/lib/errors/codes";

export const foreignEndpoint = "https://push.example.test/subscription";
export const subscription = {
  subscription: {
    endpoint: "https://push.example.test/new-subscription",
    keys: { p256dh: "A".repeat(87), auth: "B".repeat(22) },
  },
  timeZone: "Africa/Nouakchott",
};

type Rule =
  | { scope: "public"; input: null }
  | {
      scope: "account" | "admin" | "tenant" | "development";
      input: unknown;
      foreignCode?: ErrorCode;
    };
type ActionCase = Rule & { entry: string; action: SafeAction<unknown> };

function actionCases<T extends Record<string, SafeAction<unknown>>>(
  path: string,
  actions: T,
  rules: { [K in keyof T]: Rule },
): ActionCase[] {
  return Object.entries(rules).map(([name, rule]) => {
    const action = actions[name];
    if (!action) throw new Error(`Missing action ${path}#${name}`);
    return { ...rule, entry: `src/${path}.ts#${name}`, action };
  });
}

const account = (input: object = {}): Rule => ({ scope: "account", input });
const tenant = (input: object, foreignCode: ErrorCode = "FORBIDDEN"): Rule => ({
  scope: "tenant",
  input,
  foreignCode,
});
const adminOnly = (input: object): Rule => ({ scope: "admin", input });
const publicAction = { scope: "public", input: null } as const;

export function matrixActions(ids: {
  eventId: string;
  organizerId: string;
  eventDayId: string;
  registrationId: string;
  inquiryId: string;
  staffId: string;
  ownerId: string;
  pushDeviceId: string;
  otherId: string;
}) {
  const {
    eventId,
    organizerId,
    eventDayId,
    registrationId,
    inquiryId,
    staffId,
    ownerId,
    pushDeviceId,
    otherId,
  } = ids;
  const eventInput = { eventId };
  const request = { requestId: otherId };
  const day = { eventId, eventDayId, clientUuid: otherId, override: false };
  const contact = "fixture@example.test";
  const reason = "Review the synthetic record for the access matrix";
  return [
    ...actionCases("app/[locale]/dev/form/actions", devForm, {
      submitDemoAction: {
        scope: "development",
        input: { name: "Fixture", email: contact, consent: true },
      },
    }),
    ...actionCases("app/[locale]/dev/media/actions", devMedia, {
      verifyDemoUploadAction: {
        scope: "development",
        input: { kind: "event_cover", publicId: "example" },
      },
    }),
    ...actionCases("features/admin/account-actions", admin, {
      decideAccountAction: adminOnly({ userId: ownerId, decision: "suspend", reason }),
    }),
    ...actionCases("features/auth/actions", auth, {
      requestCodeAction: publicAction,
      verifyCodeAction: publicAction,
    }),
    ...actionCases("features/cards/actions", cards, {
      saveCardTemplateAction: adminOnly({
        id: null,
        organizerId,
        name: "Fixture",
        config: DEFAULT_CARD_DESIGN,
      }),
      duplicateCardTemplateAction: adminOnly({ templateId: otherId }),
      restoreStandardCardAction: adminOnly({}),
    }),
    ...actionCases("features/cards/artwork-actions", artwork, {
      submitCardArtworkAction: tenant({
        kind: "brief",
        eventId,
        logoPublicId: null,
        colors: ["ffffff", "000000"],
        note: "",
      }),
      withdrawCardArtworkAction: tenant(eventInput),
      createTemplateFromArtworkAction: adminOnly({ submissionId: otherId }),
    }),
    ...actionCases("features/cards/review-actions", cardReview, {
      sendCardTemplateForReviewAction: adminOnly({ eventId, templateId: otherId }),
      decideCardTemplateAction: tenant({ eventId, reviewId: otherId, decision: "approve" }),
      assignCardTemplateAction: adminOnly({ eventId, templateId: otherId }),
      assignCardTemplateToEventsAction: adminOnly({ eventIds: [eventId], templateId: otherId }),
      unassignCardTemplateAction: adminOnly({ eventId, templateId: otherId }),
      withdrawCardTemplateReviewAction: adminOnly({ templateId: otherId }),
      resendCardsAction: tenant(eventInput),
    }),
    ...actionCases("features/checkin/actions", checkin, {
      checkInAction: tenant({ ...day, registrationId }),
      removeCheckInAction: tenant({ eventId, checkInId: otherId, reason: null }),
      walkInAction: tenant({ ...day, firstName: "Fixture", lastName: "Participant" }),
    }),
    ...actionCases("features/claims/actions", claims, {
      submitClaimAction: tenant({ eventId, message: reason }, "EVENT_NOT_CLAIMABLE"),
    }),
    ...actionCases("features/claims/review-actions", claimReview, {
      decideClaimAction: adminOnly({ claimId: otherId, decision: "approve" }),
    }),
    ...actionCases("features/events/actions", event, {
      saveEventDraftAction: tenant({ step: "programme", eventId, translations: {} }),
    }),
    ...actionCases("features/events/lifecycle-actions", lifecycle, {
      submitEventAction: tenant(eventInput),
      withdrawSubmissionAction: tenant(eventInput),
      cancelEventAction: tenant({ eventId, reason, confirm: true }),
      deleteDraftAction: tenant(eventInput),
      duplicateEventAction: tenant(eventInput),
    }),
    ...actionCases("features/events/moderation-actions", moderation, {
      decideEventAction: adminOnly({ eventId, decision: "confirm" }),
    }),
    ...actionCases("features/events/seeded-actions", seeded, {
      saveSeededDetailsAction: adminOnly({ eventId, sourceLabel: "Fixture" }),
      publishSeededEventAction: adminOnly(eventInput),
      setEventButtonAction: adminOnly({ eventId, ctaMode: "none" }),
    }),
    ...actionCases("features/notifications/actions", notifications, {
      subscribePushAction: tenant({
        ...subscription,
        subscription: { ...subscription.subscription, endpoint: foreignEndpoint },
      }),
      unsubscribePushAction: account({ endpoint: foreignEndpoint }),
      removePushDeviceAction: tenant({ deviceId: pushDeviceId }, "NOT_FOUND"),
      savePushPreferencesAction: account({
        eventDay: true,
        eventUpdates: true,
        cardUpdated: true,
        forYou: false,
        quietStart: "22:00",
        quietEnd: "08:00",
      }),
      markAllNotificationsReadAction: account(),
      listRecentNotificationsAction: account(),
    }),
    ...actionCases("features/options/actions", options, {
      requestOptionsAction: tenant({ eventId, options: ["qr_scan"] }),
      organizerOptionDecisionAction: tenant({ eventId, ...request, decision: "cancel" }),
      activateOptionAction: adminOnly({ ...request }),
      updateOptionDealAction: adminOnly({ ...request }),
      logOptionCallAction: adminOnly({ ...request, outcome: "no_answer" }),
      adminOptionDecisionAction: adminOnly({
        ...request,
        decision: "cancel",
        reason: "Pas de suite",
      }),
    }),
    ...actionCases("features/organizers/actions", organizers, {
      submitOrganizerApplicationAction: account({
        name: "Fixture",
        organizationType: "company",
        description: reason,
        contactEmail: contact,
        contactPhone: "+22236998877",
        cityId: otherId,
        documents: ["example"],
        declaration: true,
        turnstileToken: "test",
      }),
      updateOrganizerProfileAction: tenant({
        organizerId,
        organizationType: "company",
        description: reason,
        contactEmail: contact,
        contactPhone: "+22236998877",
        cityId: otherId,
      }),
      requestOrganizerNameChangeAction: tenant({
        organizerId,
        name: "Fixture Renamed",
        reason,
      }),
    }),
    ...actionCases("features/organizers/review-actions", organizerReview, {
      decideOrganizerAction: adminOnly({ organizerId, decision: "approve" }),
      decideOrganizerNameAction: adminOnly({ requestId: otherId, decision: "approve" }),
    }),
    ...actionCases("features/privacy/actions", privacy, {
      requestPrivacyCodeAction: account(),
      confirmDataDownloadAction: account({ code: "123456" }),
      requestAccountDeletionAction: account({ confirm: true, code: "123456" }),
      requestRectificationAction: account({ details: reason }),
    }),
    ...actionCases("features/privacy/admin-actions", privacyAdmin, {
      createDataRequestForUserAction: adminOnly({
        email: contact,
        kind: "access",
        channel: "email",
      }),
      startDataRequestAction: adminOnly(request),
      closeDataRequestAction: adminOnly({ ...request, note: reason }),
      correctSnapshotAction: adminOnly({
        ...request,
        registrationId,
        field: "first_name",
        value: "Fixture",
      }),
    }),
    ...actionCases("features/profile/actions", profile, {
      saveProfileAction: account({
        firstName: "Example",
        lastName: "Participant",
        birthDate: "1990-01-01",
        phone: "+22236998877",
        cityId: otherId,
      }),
      saveInterestsAction: account({ domainIds: [otherId] }),
      savePreferencesAction: account({ locale: "fr", remindersEnabled: false }),
    }),
    ...actionCases("features/profile/email-actions", email, {
      requestEmailChangeAction: account({ newEmail: contact }),
      confirmEmailChangeAction: account({ newEmail: contact, code: "123456" }),
    }),
    ...actionCases("features/registrations/actions", registrations, {
      registerAction: account({
        eventId,
        consent: { policyVersion: PRIVACY_POLICY_VERSION, fields: ["first_name", "last_name"] },
      }),
      cancelRegistrationAction: tenant({ registrationId }, "NOT_FOUND"),
    }),
    ...actionCases("features/reports/actions", reports, {
      logReportPrintAction: tenant(eventInput),
    }),
    ...actionCases("features/scan/actions", scan, {
      scanCheckInAction: tenant({ ...day, token: "fixture", scannedAt: "2026-11-24T08:00:00Z" }),
    }),
    ...actionCases("features/scan/staff-actions", staff, {
      inviteScanAgentAction: tenant({ eventId, email: contact }),
      revokeScanAgentAction: tenant({ eventId, staffId }),
      resendScanAgentInviteAction: tenant({ eventId, staffId }),
    }),
    ...actionCases("features/sponsors/actions", sponsors, {
      submitSponsorInquiryAction: publicAction,
      updateSponsorInquiryStatusAction: tenant({ inquiryId, status: "read" }),
    }),
    ...actionCases("features/support/actions", support, {
      createSupportRequestAction: tenant({
        organizerId,
        eventId,
        kind: "communication",
        message: reason,
        contactMethod: "email",
        contactValue: contact,
      }),
      withdrawSupportRequestAction: tenant(request, "NOT_FOUND"),
      changeSupportStatusAction: adminOnly({ ...request, status: "contacted" }),
      assignSupportRequestAction: adminOnly({ ...request, assigneeId: "" }),
      saveSupportNotesAction: adminOnly(request),
    }),
    ...actionCases("features/taxonomy/actions", taxonomy, {
      saveTaxonomyAction: adminOnly({
        kind: "city",
        nameFr: "Fixture",
        nameAr: "Fixture",
        nameEn: "Fixture",
        slug: "fixture",
        position: 1,
        isActive: true,
      }),
      deleteTaxonomyAction: adminOnly({ kind: "city", id: otherId }),
      mergeTaxonomyAction: adminOnly({ kind: "city", sourceId: otherId, targetId: organizerId }),
    }),
    ...actionCases("lib/auth/session-actions", session, {
      signOutAction: account({}),
    }),
  ];
}
