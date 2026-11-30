// Couche domaine : types et règles métier, sans dépendance à la base ni à l'UI.

export const STAGES = ["new", "contacted", "proposal", "won", "lost"] as const;

export type Stage = (typeof STAGES)[number];

export const FIRST_STAGE: Stage = "new";

export interface Contact {
  id: string;
  name: string;
  email: string | null;
  company: string | null;
  stage: Stage;
  followUpAt: string | null; // date ISO courte YYYY-MM-DD, ou null
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}

export interface NewContactInput {
  name: string;
  email?: string | null;
  company?: string | null;
  followUpAt?: string | null;
}

export type NormalizedContactInput = Required<
  Pick<NewContactInput, "name" | "followUpAt">
> &
  Pick<NewContactInput, "email" | "company">;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FOLLOW_UP_RE = /^\d{4}-\d{2}-\d{2}$/;

// Normalise et valide une saisie ; renvoie une erreur lisible si invalide.
export function normalizeNewContactInput(
  input: NewContactInput,
):
  | { ok: true; value: NormalizedContactInput }
  | { ok: false; error: string } {
  const name = input.name?.trim() ?? "";
  if (!name) {
    return { ok: false, error: "Le nom du contact est obligatoire." };
  }
  const email = input.email?.trim() || null;
  if (email && !EMAIL_RE.test(email)) {
    return { ok: false, error: `Email invalide : ${email}` };
  }
  const company = input.company?.trim() || null;
  const followUpAt = input.followUpAt?.trim() || null;
  if (followUpAt && !FOLLOW_UP_RE.test(followUpAt)) {
    return {
      ok: false,
      error: `Date de relance invalide : ${followUpAt} (format attendu AAAA-MM-JJ).`,
    };
  }
  return { ok: true, value: { name, email, company, followUpAt } };
}

// Lot 6 : normalisation des paramètres d'URL du filtre de liste. Une étape
// inconnue ignore le filtre (un lien périmé affiche la liste, pas une
// erreur) ; le texte est juste nettoyé.
export function normalizeContactFilter(input: {
  stage?: string | null;
  q?: string | null;
}): { stage: Stage | null; q: string } {
  return {
    stage: isStage(input.stage) ? input.stage : null,
    q: input.q?.trim() ?? "",
  };
}

// Lot 3 : « À relancer » = date posée, due aujourd'hui ou en retard, et
// affaire encore en cours — une étape terminale n'est plus à relancer.
// Les dates ISO courtes se comparent lexicographiquement.
export function isDueForFollowUp(
  followUpAt: string | null,
  stage: Stage,
  today: string,
): boolean {
  if (!followUpAt) return false;
  if (NEXT_STAGES[stage].length === 0) return false;
  return followUpAt <= today;
}

// Issue #22 : « aujourd'hui » est le jour CIVIL LOCAL, pas le jour UTC.
// toISOString().slice(0,10) rend la veille entre minuit et 1h-2h locales en
// Europe/Paris — les relances du jour disparaissaient du groupe.
export function civilDay(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// Lot 3 (issue #11) : regroupement de la liste — « À relancer » (dates dues
// ou en retard, la plus proche d'abord), puis « Autres contacts » triés par
// nom alphabétique local (fr), insensible à la casse et aux accents via
// localeCompare. Règle pure appelée par la page sans qu'elle la réécrive,
// donc testable sans écran.
export function partitionByFollowUp(
  contacts: Contact[],
  today: string,
): { due: Contact[]; rest: Contact[] } {
  return {
    due: contacts
      .filter((c) => isDueForFollowUp(c.followUpAt, c.stage, today))
      .sort((a, b) => (a.followUpAt! < b.followUpAt! ? -1 : 1)),
    rest: contacts
      .filter((c) => !isDueForFollowUp(c.followUpAt, c.stage, today))
      .sort((a, b) => a.name.localeCompare(b.name, "fr")),
  };
}

export function isStage(value: unknown): value is Stage {
  return (STAGES as readonly unknown[]).includes(value);
}

// Séquence stricte (Lot 2) : chaque étape n'autorise que ses successeurs.
// « gagné » et « perdu » sont terminaux — la liste vide le dit aussi.
export const NEXT_STAGES: Record<Stage, Stage[]> = {
  new: ["contacted"],
  contacted: ["proposal"],
  proposal: ["won", "lost"],
  won: [],
  lost: [],
};

// Règle métier pure : la transition demandée est-elle dans la séquence ?
export function validateStageTransition(
  from: Stage,
  to: Stage,
): { ok: true } | { ok: false; error: string } {
  if (NEXT_STAGES[from].length === 0) {
    return {
      ok: false,
      error: `L'étape « ${from} » est terminale : le contact ne bouge plus.`,
    };
  }
  if (!NEXT_STAGES[from].includes(to)) {
    return {
      ok: false,
      error: `Transition interdite : ${from} → ${to}.`,
    };
  }
  return { ok: true };
}
