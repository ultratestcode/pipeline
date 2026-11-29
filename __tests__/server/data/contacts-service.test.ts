// Issue #24 : le singleton getContactsService ne doit pas empoisonner le
// process à vie si la toute première initialisation échoue (blip réseau
// Turso, fichier verrouillé…). Un échec se rembarre, il ne se cache pas.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "pipeline-singleton-"));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  delete process.env.TURSO_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  delete process.env.PIPELINE_DB_PATH;
});

describe("getContactsService — résilience de l'initialisation", () => {
  it("un échec d'init n'enterre pas le service pour les requêtes suivantes", async () => {
    // Première tentative : base injoignable (port fermé) → rejet.
    process.env.TURSO_URL = "http://127.0.0.1:9";
    process.env.TURSO_AUTH_TOKEN = "invalide";
    const { getContactsService } = await import(
      "@/server/data/contacts-service"
    );
    await expect(getContactsService()).rejects.toThrow();

    // Seconde tentative, après réparation : doit RÉUSSIR (et non resservir
    // la promesse rejetée mise en cache par le bug #24).
    delete process.env.TURSO_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    process.env.PIPELINE_DB_PATH = path.join(dir, "retry.db");
    const service = await getContactsService();
    expect(await service.listContacts()).toEqual([]);
  });
});
