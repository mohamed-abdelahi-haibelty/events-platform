/**
 * The last tile of the admin sidebar from `lg`: the signed-in person’s initials, name and role.
 */
export function WorkspacePersonTile({
  person,
}: {
  person: { fullName: string; initials: string; role: string };
}) {
  return (
    <div className="hidden items-center gap-2.5 rounded-lg bg-card p-3.5 lg:flex">
      <span
        aria-hidden
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-sky text-xs font-bold text-foreground"
      >
        {person.initials}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="truncate text-small font-bold">
          <bdi>{person.fullName}</bdi>
        </span>
        <span className="text-xs font-medium text-muted-foreground">{person.role}</span>
      </span>
    </div>
  );
}
