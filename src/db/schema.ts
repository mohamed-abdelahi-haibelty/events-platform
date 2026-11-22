/** Every table, for the Drizzle client. Add each new `schema/*.ts` module here. */
import * as appMeta from "./schema/app-meta";
import * as audit from "./schema/audit";
import * as auth from "./schema/auth";
import * as rateLimits from "./schema/rate-limits";
import * as email from "./schema/email";
import * as taxonomy from "./schema/taxonomy";

import * as interests from "./schema/user-interests";

import * as organizers from "./schema/organizers";
import * as events from "./schema/events";
import * as claims from "./schema/claims";
import * as questions from "./schema/questions";
import * as registrations from "./schema/registrations";
import * as cardArtworkSubmissions from "./schema/card-artwork-submissions";
import * as cardTemplateResends from "./schema/card-template-resends";
import * as cardTemplateReviews from "./schema/card-template-reviews";
import * as cardTemplates from "./schema/card-templates";
import * as checkIns from "./schema/checkins";
import * as eventStaff from "./schema/event-staff";
import * as options from "./schema/options";
import * as sponsorInquiries from "./schema/sponsor-inquiries";
import * as supportRequests from "./schema/support-requests";
import * as dataRequests from "./schema/data-requests";

export const schema = {
  ...organizers,
  ...events,
  ...claims,
  ...questions,
  ...registrations,
  ...cardTemplates,
  ...cardTemplateReviews,
  ...cardArtworkSubmissions,
  ...cardTemplateResends,
  ...checkIns,
  ...options,
  ...eventStaff,
  ...sponsorInquiries,
  ...supportRequests,
  ...dataRequests,
  ...rateLimits,
  ...audit,
  ...appMeta,
  ...auth,
  ...email,
  ...taxonomy,
  ...interests,
};
