import { Suspense } from "react";
import { z } from "zod";
import { getLocale, getTranslations } from "next-intl/server";
import { AreaGuard } from "@/components/shell/area-guard";
import { LoadingRegion, TextTileSkeleton } from "@/components/shell/skeletons";
import { FormMessagesProvider } from "@/components/forms/form-messages-provider";
import { Logo } from "@/components/logo";
import { getOwnProfile, listOwnInterests } from "@/features/profile/queries";
import { listCities, listDomains } from "@/features/taxonomy/queries";
import { localizedName } from "@/features/taxonomy/lib/names";
import { ProfileForm } from "@/features/profile/components/profile-form";
import { InterestsForm } from "@/features/profile/components/interests-form";
import { getProfileLabels, getInterestsLabels } from "@/features/profile/components/form-labels";
import { saveProfileAction, saveInterestsAction } from "@/features/profile/actions";
import { getPathname } from "@/lib/i18n/navigation";
import { profileReturnPath } from "@/features/profile/lib/return-path";

export default function WelcomePage(props: PageProps<"/[locale]/welcome">) {
  return (
    <Suspense
      fallback={
        <LoadingRegion>
          <TextTileSkeleton />
        </LoadingRegion>
      }
    >
      <AreaGuard>
        <WelcomeScreen {...props} />
      </AreaGuard>
    </Suspense>
  );
}
async function WelcomeScreen({ searchParams }: PageProps<"/[locale]/welcome">) {
  const locale = await getLocale();
  const query = z
    .object({
      next: z.string().max(2048).optional(),
      step: z.enum(["profile", "interests"]).optional(),
    })
    .safeParse(await searchParams);
  const fallback = getPathname({ locale, href: "/profile" });
  const destination = profileReturnPath(query.success ? query.data.next : undefined, fallback);
  const profile = await getOwnProfile();
  const interests = Boolean(profile?.profileCompletedAt);
  const t = await getTranslations("profile");
  const nextStep = `${getPathname({ locale, href: "/welcome" })}?step=interests&next=${encodeURIComponent(destination)}`;
  return (
    <div className="flex flex-col gap-3 lg:gap-3.5">
      <p className="text-small text-muted-foreground lg:sr-only">
        {interests ? t("stepTwo") : t("stepOne")}
      </p>
      <div aria-hidden className="flex gap-2">
        <span className="h-2 flex-1 rounded-full bg-primary" />
        <span
          className={`h-2 flex-1 rounded-full ${interests ? "bg-primary" : "bg-on-primary-muted"}`}
        />
      </div>
      <div className="flex items-center gap-4 rounded-md bg-accent p-4 lg:gap-6 lg:rounded-xl lg:px-6 lg:py-6">
        <Logo variant="celebrate" size={56} />
        <div>
          <h1 className="font-display text-h1 font-extrabold lg:text-display">
            {interests ? t("interests") : t("welcome")}
          </h1>
          <p className="mt-2 text-small lg:mt-1 lg:text-body lg:font-medium">
            {interests ? t("interestsHint") : t("welcomeHint")}
          </p>
        </div>
      </div>
      <FormMessagesProvider>
        {interests ? (
          <InterestsForm
            domains={(await listDomains()).map((entry) => ({
              id: entry.id,
              label: localizedName(entry, locale),
            }))}
            selected={await listOwnInterests()}
            action={saveInterestsAction}
            destination={destination}
            labels={await getInterestsLabels(true)}
          />
        ) : (
          <ProfileForm
            initial={
              profile ?? {
                firstName: null,
                lastName: null,
                birthDate: null,
                phone: null,
                cityId: null,
                email: "",
              }
            }
            cities={(await listCities()).map((entry) => ({
              id: entry.id,
              label: localizedName(entry, locale),
            }))}
            labels={await getProfileLabels(true)}
            action={saveProfileAction}
            destination={nextStep}
            columns={2}
          />
        )}
      </FormMessagesProvider>
    </div>
  );
}
