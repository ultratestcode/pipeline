// Règle métier du Lot 3 : qui est « à relancer ». Domaine pur, horloge injectée.
// Interprétation documentée : une étape terminale (gagné/perdu) n'est plus
// « en cours » — sa relance passée ne remonte plus dans le groupe.

import { describe, expect, it } from "vitest";
import {
  civilDay,
  isDueForFollowUp,
  normalizeNewContactInput,
  partitionByFollowUp,
  type Contact,
} from "@/server/domain/contacts";

function seededContact(id: string, followUpAt: string | null, stage: "new" | "won" = "new"): Contact {
  return {
    id,
    name: id,
    email: null,
    company: null,
    stage,
    followUpAt,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const TODAY = "2026-11-21";

describe("isDueForFollowUp — groupe « À relancer »", () => {
  it("relance à aujourd'hui : dans le groupe", () => {
    expect(isDueForFollowUp("2026-11-21", "new", TODAY)).toBe(true);
  });

  it("relance passée : reste dans le groupe (retard visible)", () => {
    expect(isDueForFollowUp("2026-11-19", "contacted", TODAY)).toBe(true);
  });

  it("relance future : hors du groupe", () => {
    expect(isDueForFollowUp("2026-11-25", "contacted", TODAY)).toBe(false);
  });

  it("pas de date : hors du groupe", () => {
    expect(isDueForFollowUp(null, "new", TODAY)).toBe(false);
  });

  it("étape terminale : hors du groupe même en retard", () => {
    expect(isDueForFollowUp("2026-11-01", "won", TODAY)).toBe(false);
    expect(isDueForFollowUp("2026-11-01", "lost", TODAY)).toBe(false);
  });
});

describe("civilDay — le jour « aujourd'hui » du groupe (issue #22)", () => {
  it("retourne le jour CIVIL local en YYYY-MM-DD", () => {
    // Minuit et demi local du 29 nov. 2026 : c'est le 29, pas la veille UTC.
    expect(civilDay(new Date(2026, 10, 29, 0, 30))).toBe("2026-11-29");
  });

  it("à 00:30 local, rend le jour local et non la veille UTC (le bug #22)", () => {
    // Pacific/Kiritimati = UTC+14 : 28 nov. 12:00 UTC y est le 29 nov. 02:00.
    const saved = process.env.TZ;
    process.env.TZ = "Pacific/Kiritimati";
    try {
      const instant = new Date(Date.UTC(2026, 10, 28, 12, 0));
      expect(instant.toISOString().slice(0, 10)).toBe("2026-11-28"); // l'ancien bug
      expect(civilDay(instant)).toBe("2026-11-29"); // le vrai jour civil local
    } finally {
      process.env.TZ = saved;
    }
  });
});

describe("partitionByFollowUp — regroupement de la liste (issue #11)", () => {
  it("groupe les dues dans l'ordre croissant, le reste après", () => {
    const { due, rest } = partitionByFollowUp(
      [
        seededContact("creme", "2026-11-10", "won"), // terminale : repos
        seededContact("retard", "2026-11-19"),
        seededContact("aujourdhui", TODAY),
        seededContact("futur", "2026-11-25"),
        seededContact("sans-date", null),
      ],
      TODAY,
    );
    expect(due.map((c) => c.id)).toEqual(["retard", "aujourdhui"]);
    expect(rest.map((c) => c.id)).toEqual([
      "creme",
      "futur",
      "sans-date",
    ]);
  });

  it("trie le groupe « Autres contacts » par nom alphabétique local", () => {
    // Noms semés dans le désordre, avec accent et majuscule : l'ordre
    // attendu est l'ordre alphabétique local (fr), insensible à la casse.
    const named = (name: string): Contact => ({
      ...seededContact(name, null),
      name,
    });
    const { rest } = partitionByFollowUp(
      [named("Zoë"), named("camille"), named("Émile"), named("bruno")],
      TODAY,
    );
    expect(rest.map((c) => c.name)).toEqual([
      "bruno",
      "camille",
      "Émile",
      "Zoë",
    ]);
  });
});

describe("normalizeNewContactInput — date de relance", () => {
  it("accepte une date ISO valide", () => {
    const result = normalizeNewContactInput({
      name: "Camille",
      followUpAt: "2026-11-25",
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.followUpAt).toBe("2026-11-25");
  });

  it("refuse une date malformée", () => {
    const result = normalizeNewContactInput({
      name: "Camille",
      followUpAt: "25/11/2026",
    });
    expect(result.ok).toBe(false);
  });

  it("absente ou vide : null", () => {
    const result = normalizeNewContactInput({ name: "Camille", followUpAt: " " });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.followUpAt).toBeNull();
  });
});
