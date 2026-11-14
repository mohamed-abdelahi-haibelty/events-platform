import {
  ArrowRightIcon,
  BellIcon,
  CircleAlertIcon,
  DownloadIcon,
  EllipsisIcon,
  InfoIcon,
  LightbulbIcon,
  SparklesIcon,
  TriangleAlertIcon,
} from "lucide-react";

import { SectionHeading } from "@/components/section-heading";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldRow,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field";
import { DateField } from "@/components/date-field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

import { ToastDemo } from "./toast-demo";

const CITIES = [
  { value: "nouakchott", label: "Nouakchott" },
  { value: "nouadhibou", label: "Nouadhibou" },
  { value: "rosso", label: "Rosso" },
];

const FILTERS = ["Pour vous", "Cette semaine", "Forums", "Salons", "Conférences", "Ateliers"];
const INTERESTS = ["Finance", "Marketing", "Entrepreneuriat", "Tech", "RH"];

const REGISTRANTS = [
  { name: "Sara Al Harbi", city: "Nouakchott", status: "Présent" },
  { name: "Moussa Ba", city: "Rosso", status: "Confirmé" },
  { name: "Aïcha Sy", city: "Nouadhibou", status: "Absent" },
];

export function Controls() {
  return (
    <>
      <section aria-label="Boutons" className="flex flex-col gap-3">
        <SectionHeading title="Boutons" />
        <Card tone="muted" className="flex-row flex-wrap items-center gap-3">
          <Button>S&apos;inscrire en un clic</Button>
          <Button variant="secondary">
            <DownloadIcon aria-hidden />
            Exporter la liste
          </Button>
          <Button variant="ghost">Annuler</Button>
          <Button variant="destructive">Annuler l&apos;inscription</Button>
          <Button variant="icon" aria-label="Notifications">
            <BellIcon aria-hidden />
          </Button>
          <Button disabled>Indisponible</Button>
          <a href="#formulaires" className={buttonVariants({ variant: "secondary" })}>
            Lien bouton
            <ArrowRightIcon aria-hidden className="rtl:-scale-x-100" />
          </a>
        </Card>
        <Button width="full">Continuer</Button>
      </section>

      <section id="formulaires" aria-label="Formulaires" className="flex flex-col gap-3">
        <SectionHeading title="Formulaires" />
        <Card>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="ui-name">Nom complet</FieldLabel>
              <Input id="ui-name" defaultValue="Sara Al Harbi" autoComplete="name" />
            </Field>
            <Field>
              <FieldLabel htmlFor="ui-email">E-mail</FieldLabel>
              <Input
                id="ui-email"
                type="email"
                defaultValue="sara@exemple"
                aria-invalid
                aria-describedby="ui-email-error"
              />
              <FieldError id="ui-email-error">Saisissez une adresse e-mail valide.</FieldError>
            </Field>
            <FieldRow>
              <Field>
                <FieldLabel htmlFor="ui-start">Début</FieldLabel>
                <DateField
                  id="ui-start"
                  name="start"
                  defaultValue="2026-11-14"
                  locale="fr"
                  placeholder="Choisir une date"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="ui-city">Ville</FieldLabel>
                <Select items={CITIES} defaultValue="nouakchott">
                  <SelectTrigger id="ui-city">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CITIES.map((city) => (
                      <SelectItem key={city.value} value={city.value}>
                        {city.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </FieldRow>
            <Field>
              <FieldLabel htmlFor="ui-message">Message</FieldLabel>
              <Textarea id="ui-message" placeholder="Décrivez votre besoin" />
              <FieldDescription>Réponse sous 48 heures.</FieldDescription>
            </Field>
            <Separator />
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle htmlFor="ui-reminders">Rappels par e-mail</FieldTitle>
                <FieldDescription>À J-3 et J-1</FieldDescription>
              </FieldContent>
              <Switch id="ui-reminders" defaultChecked />
            </Field>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle htmlFor="ui-sponsors">Cherche des sponsors</FieldTitle>
              </FieldContent>
              <Switch id="ui-sponsors" />
            </Field>
            <Field orientation="horizontal">
              <Checkbox id="ui-consent" defaultChecked />
              <FieldLabel htmlFor="ui-consent" className="font-medium">
                J&apos;accepte que mes données soient transmises à l&apos;organisateur de cet
                événement uniquement.
              </FieldLabel>
            </Field>
            <FieldSet>
              <FieldLegend>Type d&apos;entrée</FieldLegend>
              <RadioGroup defaultValue="free" aria-label="Type d'entrée">
                <Field orientation="horizontal">
                  <RadioGroupItem id="ui-free" value="free" />
                  <FieldLabel htmlFor="ui-free" className="font-medium">
                    Gratuite
                  </FieldLabel>
                </Field>
                <Field orientation="horizontal">
                  <RadioGroupItem id="ui-paid" value="paid" />
                  <FieldLabel htmlFor="ui-paid" className="font-medium">
                    Payante
                  </FieldLabel>
                </Field>
              </RadioGroup>
            </FieldSet>
          </FieldGroup>
        </Card>
      </section>

      <section aria-label="Puces et badges" className="flex flex-col gap-3">
        <SectionHeading title="Puces et badges" />
        <ToggleGroup scroll defaultValue={["Pour vous"]} aria-label="Filtres">
          {FILTERS.map((filter) => (
            <ToggleGroupItem key={filter} value={filter}>
              {filter === "Pour vous" ? <SparklesIcon aria-hidden /> : null}
              {filter}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Card>
          <CardTitle>Centres d&apos;intérêt</CardTitle>
          <ToggleGroup
            multiple
            surface="tile"
            defaultValue={["Finance", "Tech"]}
            aria-label="Centres d'intérêt"
          >
            {INTERESTS.map((interest) => (
              <ToggleGroupItem key={interest} value={interest}>
                {interest}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="flex flex-wrap gap-2">
            <Toggle surface="tile">Gratuit</Toggle>
            <Toggle surface="tile" selection="multiple" defaultPressed>
              Avec badge
            </Toggle>
          </div>
        </Card>
        <Card tone="sky" className="flex-row flex-wrap items-center gap-2">
          <Badge>Nouveau</Badge>
          <Badge variant="sponsor">Cherche sponsors</Badge>
          <Badge variant="featured">À la une</Badge>
          <Badge variant="muted">Brouillon</Badge>
          <Badge variant="success">Actif</Badge>
          <Badge variant="warning">Expire bientôt</Badge>
          <Badge variant="destructive">Refusé</Badge>
        </Card>
      </section>

      <section aria-label="Onglets et superpositions" className="flex flex-col gap-3">
        <SectionHeading title="Onglets et superpositions" />
        <Tabs defaultValue="upcoming">
          <TabsList>
            <TabsTrigger value="upcoming">À venir · 2</TabsTrigger>
            <TabsTrigger value="past">Passés · 3</TabsTrigger>
          </TabsList>
          <TabsContent value="upcoming">
            <Card>Deux inscriptions à venir.</Card>
          </TabsContent>
          <TabsContent value="past">
            <Card>Trois événements passés.</Card>
          </TabsContent>
        </Tabs>
        <Card tone="muted" className="flex-row flex-wrap items-center gap-3">
          <Dialog>
            <DialogTrigger render={<Button variant="secondary" />}>Ouvrir une boîte</DialogTrigger>
            <DialogContent closeLabel="Fermer">
              <DialogHeader>
                <DialogTitle>Annuler l&apos;inscription ?</DialogTitle>
                <DialogDescription>
                  Votre place sera libérée et votre carte ne sera plus valable.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="ghost" />}>Garder ma place</DialogClose>
                <DialogClose render={<Button variant="destructive" />}>Confirmer</DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Sheet>
            <SheetTrigger render={<Button variant="secondary" />}>Filtres</SheetTrigger>
            <SheetContent closeLabel="Fermer">
              <SheetHeader>
                <SheetTitle>Filtres</SheetTitle>
                <SheetDescription>Affinez la liste des événements.</SheetDescription>
              </SheetHeader>
              <ToggleGroup surface="tile" defaultValue={["week"]} aria-label="Période">
                <ToggleGroupItem value="today">Aujourd&apos;hui</ToggleGroupItem>
                <ToggleGroupItem value="week">Cette semaine</ToggleGroupItem>
                <ToggleGroupItem value="month">Ce mois-ci</ToggleGroupItem>
              </ToggleGroup>
              <Button width="full">Voir 12 événements</Button>
            </SheetContent>
          </Sheet>
          <Sheet>
            <SheetTrigger render={<Button variant="secondary" />}>Panneau latéral</SheetTrigger>
            <SheetContent side="start" closeLabel="Fermer">
              <SheetHeader>
                <SheetTitle>Espace organisateur</SheetTitle>
              </SheetHeader>
            </SheetContent>
          </Sheet>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="icon" aria-label="Plus d'actions" />}>
              <EllipsisIcon aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem>Modifier</DropdownMenuItem>
              <DropdownMenuItem>Dupliquer</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive">Supprimer</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger render={<Button variant="icon" aria-label="Aide" />}>
                <InfoIcon aria-hidden />
              </TooltipTrigger>
              <TooltipContent>Publier est gratuit.</TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <ToastDemo />
        </Card>
      </section>

      <section aria-label="Messages" className="flex flex-col gap-3">
        <SectionHeading title="Messages" />
        <Alert>
          <InfoIcon aria-hidden />
          <AlertTitle>Disponible hors connexion</AlertTitle>
          <AlertDescription>Rappels à J-3 et J-1.</AlertDescription>
        </Alert>
        <Alert variant="tip">
          <LightbulbIcon aria-hidden />
          <AlertDescription>
            Publier est gratuit. L&apos;équipe HEC vérifie la fiche avant sa mise en ligne.
          </AlertDescription>
        </Alert>
        <Alert variant="success">
          <InfoIcon aria-hidden />
          <AlertTitle>Inscription confirmée</AlertTitle>
        </Alert>
        <Alert variant="warning">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>Plus que 5 places</AlertTitle>
        </Alert>
        <Alert variant="destructive">
          <CircleAlertIcon aria-hidden />
          <AlertTitle>Le code a expiré</AlertTitle>
          <AlertDescription>Demandez un nouveau code.</AlertDescription>
        </Alert>
      </section>

      <section aria-label="Tableaux et chargement" className="flex flex-col gap-3">
        <SectionHeading title="Tableaux et chargement" />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nom</TableHead>
              <TableHead>Ville</TableHead>
              <TableHead>Statut</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {REGISTRANTS.map((row) => (
              <TableRow key={row.name}>
                <TableCell>{row.name}</TableCell>
                <TableCell>{row.city}</TableCell>
                <TableCell>{row.status}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Card className="flex-row items-center gap-3">
          <Avatar>
            <AvatarFallback>SA</AvatarFallback>
          </Avatar>
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-15 w-14" />
        </Card>
      </section>
    </>
  );
}
