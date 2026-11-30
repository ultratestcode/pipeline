// Implémentation libsql/SQLite du port ContactsRepository.

import { randomUUID } from "node:crypto";
import type { Client, Row } from "@libsql/client";
import {
  FIRST_STAGE,
  isStage,
  type Contact,
  type NewContactInput,
  type Stage,
} from "@/server/domain/contacts";
import type {
  ContactFields,
  ContactFilter,
  ContactsRepository,
} from "@/server/services/contacts";

function rowToContact(row: Row): Contact {
  const rawStage = row.stage;
  if (!isStage(rawStage)) {
    throw new Error(`Étape inconnue en base : ${String(rawStage)}`);
  }
  return {
    id: String(row.id),
    name: String(row.name),
    email: row.email == null ? null : String(row.email),
    company: row.company == null ? null : String(row.company),
    stage: rawStage,
    followUpAt: row.follow_up_at == null ? null : String(row.follow_up_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

const SELECT_CONTACT =
  "SELECT id, name, email, company, stage, follow_up_at, created_at, updated_at FROM contacts";

export class LibsqlContactsRepository implements ContactsRepository {
  constructor(private readonly db: Client) {}

  async list(): Promise<Contact[]> {
    const result = await this.db.execute(
      `${SELECT_CONTACT} ORDER BY created_at`,
    );
    return result.rows.map(rowToContact);
  }

  async add(input: NewContactInput): Promise<Contact> {
    const now = new Date().toISOString();
    const contact: Contact = {
      id: randomUUID(),
      name: input.name,
      email: input.email ?? null,
      company: input.company ?? null,
      stage: FIRST_STAGE,
      followUpAt: input.followUpAt ?? null,
      createdAt: now,
      updatedAt: now,
    };
    await this.db.execute({
      sql: "INSERT INTO contacts (id, name, email, company, stage, follow_up_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      args: [
        contact.id,
        contact.name,
        contact.email,
        contact.company,
        contact.stage,
        contact.followUpAt,
        contact.createdAt,
        contact.updatedAt,
      ],
    });
    return contact;
  }

  async getById(id: string): Promise<Contact | null> {
    const result = await this.db.execute({
      sql: `${SELECT_CONTACT} WHERE id = ?`,
      args: [id],
    });
    const row = result.rows[0];
    return row ? rowToContact(row) : null;
  }

  // Issue #21 : l'avance d'étape solde la relance — le service passe null
  // pour effacer la date, dans la même écriture que l'étape. Absent (ex.
  // jeu de données d'un test) = la date est conservée.
  async setStage(
    id: string,
    stage: Stage,
    followUpAt?: string | null,
  ): Promise<void> {
    const clear = followUpAt !== undefined;
    await this.db.execute({
      sql: `UPDATE contacts SET stage = ?${
        clear ? ", follow_up_at = ?" : ""
      }, updated_at = ? WHERE id = ?`,
      args: [
        stage,
        ...(clear ? [followUpAt ?? null] : []),
        new Date().toISOString(),
        id,
      ],
    });
  }

  async update(id: string, fields: ContactFields): Promise<void> {
    // Suivi de relance présent = réécrit (null = effacé) ; absent = conservé.
    const followUpTouched = fields.followUpAt !== undefined;
    await this.db.execute({
      sql: `UPDATE contacts SET name = ?, email = ?, company = ?${
        followUpTouched ? ", follow_up_at = ?" : ""
      }, updated_at = ? WHERE id = ?`,
      args: [
        fields.name,
        fields.email,
        fields.company,
        ...(followUpTouched ? [fields.followUpAt ?? null] : []),
        new Date().toISOString(),
        id,
      ],
    });
  }

  async delete(id: string): Promise<void> {
    await this.db.execute({
      sql: "DELETE FROM contacts WHERE id = ?",
      args: [id],
    });
  }

  async search(filter: ContactFilter): Promise<Contact[]> {
    const where: string[] = [];
    const args: string[] = [];
    if (filter.stage) {
      where.push("stage = ?");
      args.push(filter.stage);
    }
    if (filter.q) {
      // LIKE est insensible à la casse pour l'ASCII ; les métacaractères
      // saisis (% et _) sont échappés pour rester littéraux. L'email est
      // sondé au même titre que le nom et la société.
      where.push(
        "(name LIKE ? ESCAPE '\\' OR company LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\')",
      );
      const like = `%${filter.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      args.push(like, like, like);
    }
    const sql = `${SELECT_CONTACT}${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at`;
    const result = await this.db.execute({ sql, args });
    return result.rows.map(rowToContact);
  }
}
