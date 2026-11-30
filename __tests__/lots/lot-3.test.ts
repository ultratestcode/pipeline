// Suite d'acceptation du Lot 3 « Savoir qui relancer aujourd'hui »
// (docs/lots.md). Un test par critère, sur vraie base SQLite temporaire.
// TDD réel : tests écrits avant le code, rouge gardé avant implémentation.
//
// Issue #11 : les critères portent désormais sur le HTML RENDU par
// page.tsx (composant appelé directement), plus sur une réimplémentation
// locale de la logique — un bug de câblage dans la page rougit le test.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { civilDay } from "@/server/domain/contacts";

// La page déclare « connection() » (Cache Components) : hors runtime Next,
// on la remplace par un noyau sans effet — tout le reste est le vrai code.
vi.mock("next/server", () => ({ connection: async () => {} }));

const dir = mkdtempSync(path.join(tmpdir(), "pipeline-lot3-"));
const dbPath = path.join(dir, "lot3.db");

// Issue #22 : le helper du test doit employer le jour civil LOCAL, comme
// l'écran — copier toISOString() rendait le test auto-coherent avec le bug.
function isoDay(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return civilDay(d);
}
const TODAY = isoDay(0);
const PAST = isoDay(-2);
const FUTURE = isoDay(3);

beforeAll(() => {
  process.env.PIPELINE_DB_PATH = dbPath;
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

async function openDb() {
  const { openLocalDb, initSchema } = await import("@/server/data/db");
  const db = openLocalDb(dbPath);
  await initSchema(db);
  return db;
}

async function listContacts() {
  const { getContactsService } = await import("@/server/data/contacts-service");
  return (await getContactsService()).listContacts();
}

function addRequest(fields: Record<string, string>): Request {
  return new Request("http://localhost/api/contacts", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields),
  });
}

async function addContact(name: string, followup?: string): Promise<void> {
  const { POST } = await import("@/app/api/contacts/route");
  const fields: Record<string, string> = { name };
  if (followup) fields.followup = followup;
  await expect(POST(addRequest(fields))).rejects.toThrow(/NEXT_REDIRECT/);
}

// Le HTML que l'écran rend vraiment pour la liste complète.
async function renderList(): Promise<string> {
  const { default: AdminContactsPage } = await import(
    "@/app/admin/contacts/page"
  );
  const element = await AdminContactsPage({
    searchParams: Promise.resolve({}),
  });
  return renderToStaticMarkup(element);
}

// Le contenu du groupe « À relancer » : entre son titre et celui du reste.
function dueSection(html: string): string {
  const start = html.indexOf("À relancer");
  const end = html.indexOf("Autres contacts");
  expect(start, "le titre du groupe « À relancer » est rendu").toBeGreaterThanOrEqual(0);
  return html.slice(start, end > start ? end : undefined);
}

describe("Lot 3 · Savoir qui relancer aujourd'hui", () => {
  it("critère 1 — relance à aujourd'hui : dans le groupe « À relancer »", async () => {
    await addContact("Relance aujourdhui", TODAY);
    expect(dueSection(await renderList())).toContain("Relance aujourdhui");
  });

  it("critère 2 — relance passée non traitée : reste dans le groupe", async () => {
    await addContact("Relance en retard", PAST);
    const section = dueSection(await renderList());
    expect(section).toContain("Relance en retard");
    expect(section).toContain("en retard"); // le badge est rendu aussi
  });

  it("critère 3 — relance future : hors du groupe", async () => {
    await addContact("Relance trop tôt", FUTURE);
    const section = dueSection(await renderList());
    expect(section).not.toContain("Relance trop tôt");
  });

  it("critère 4 — date saisie : persistée après fermeture et réouverture", async () => {
    const db = await openDb();
    db.close();

    const check = await openDb();
    const { LibsqlContactsRepository } = await import(
      "@/server/data/contacts-repo"
    );
    const stored = await new LibsqlContactsRepository(check).list();
    check.close();

    const withDate = stored.find((c) => c.name === "Relance aujourdhui");
    expect(withDate?.followUpAt).toBe(TODAY);
  });

  it("critère 5 — relance traitée par « Progresser » : sort du groupe (issue #21)", async () => {
    await addContact("Relance soldee", TODAY);
    const seeded = (await listContacts()).find(
      (c) => c.name === "Relance soldee",
    );
    expect(seeded).toBeDefined();

    const { POST } = await import("@/app/api/contacts/advance/route");
    await POST(
      new Request("http://localhost/api/contacts/advance", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          id: seeded!.id,
          target: "contacted",
        }),
      }),
    ).catch(() => null);

    // Avancer = traiter la relance : la date est soldée, plus de groupe.
    expect(dueSection(await renderList())).not.toContain("Relance soldee");
    const after = (await listContacts()).find(
      (c) => c.name === "Relance soldee",
    );
    expect(after?.followUpAt).toBeNull();
  });
});
