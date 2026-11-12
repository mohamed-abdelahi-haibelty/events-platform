import { cn } from "@/lib/utils";

import { EmptyState } from "@/components/empty-state";
import { EventCard } from "@/components/event-card";
import { Logo } from "@/components/logo";
import { SectionHeading } from "@/components/section-heading";
import { Stat } from "@/components/stat";
import { type Status, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { ACCENT_TONES } from "@/components/ui/card";

const STATUSES: { status: Status; label: string }[] = [
  { status: "confirmed", label: "Confirmée" },
  { status: "present", label: "Présent" },
  { status: "absent", label: "Absent" },
  { status: "cancelled", label: "Annulée" },
  { status: "pending", label: "En attente" },
  { status: "published", label: "Publié" },
  { status: "rejected", label: "Refusé" },
];

const TILES = [
  { title: "Forum de l'emploi", date: "Sam. 14 nov.", city: "Nouakchott", sponsor: true },
  { title: "Atelier marketing", date: "Mar. 17 nov.", city: "Rosso", sponsor: false },
  { title: "Salon des start-up", date: "Jeu. 19 nov.", city: "Nouadhibou", sponsor: false },
];

/** Decorative cover for the reference page; real covers are next/image from the media CDN. */
function SampleCover({ className }: { className: string }) {
  return (
    <div aria-hidden className={cn("flex size-full items-center justify-center", className)}>
      <Logo size={40} />
    </div>
  );
}

export function Patterns() {
  return (
    <>
      <section aria-label="Événements" className="flex flex-col gap-3">
        <SectionHeading title="Événements" link={{ href: "/dev/ui", label: "Tout voir" }} />
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-4 lg:grid-cols-6">
          <EventCard
            variant="featured"
            href="/dev/ui"
            title="Soirée au grand théâtre"
            summary="Une soirée de networking avec les anciens."
            venue="Palais des congrès"
            day="14"
            month="nov."
            featuredLabel="À la une"
            cover={<SampleCover className="bg-brand-sky" />}
            className="md:col-span-4 lg:col-span-4"
          />
          {TILES.map((tile, index) => (
            <EventCard
              key={tile.title}
              variant="tile"
              href="/dev/ui"
              title={tile.title}
              dateLabel={tile.date}
              city={tile.city}
              tone={ACCENT_TONES[index % ACCENT_TONES.length] ?? "peach"}
              cover={<SampleCover className="bg-card" />}
              {...(tile.sponsor ? { sponsorLabel: "Cherche sponsors" } : {})}
            />
          ))}
          <EventCard
            variant="row"
            href="/dev/ui"
            title="Benchmark Live"
            meta="Ven. 20 nov. · Nouakchott"
            cover={<SampleCover className="bg-brand-peach" />}
            className="md:col-span-4 lg:col-span-6"
          />
        </div>
      </section>

      <section aria-label="Statuts et chiffres" className="flex flex-col gap-3">
        <SectionHeading title="Statuts et chiffres" />
        <div className="flex flex-wrap gap-2">
          {STATUSES.map((item) => (
            <StatusBadge key={item.status} status={item.status} label={item.label} />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          <Stat label="Inscrits" value="248" delta="+32 cette semaine" />
          <Stat label="Taux de présence" value="76 %" tone="lime" delta="Jour 1" />
        </div>
      </section>

      <section aria-label="État vide" className="flex flex-col gap-3">
        <SectionHeading title="État vide" />
        <div className="grid grid-cols-2 gap-2.5">
          <EmptyState
            message="Aucun événement pour ces filtres"
            action={
              <Button size="md" width="full">
                Réinitialiser
              </Button>
            }
          />
        </div>
      </section>
    </>
  );
}
