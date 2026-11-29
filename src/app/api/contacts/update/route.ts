// Correction d'un contact : POST /api/contacts/update (formulaire
// d'édition), mêmes règles qu'à la création, puis redirection.

import { redirect } from "next/navigation";
import { getContactsService } from "@/server/data/contacts-service";
import { assertSameOrigin } from "@/app/api/same-origin";

export async function POST(request: Request): Promise<Response> {
  const crossOrigin = assertSameOrigin(request);
  if (crossOrigin) return crossOrigin;

  const form = await request.formData();
  const id = String(form.get("id") ?? "");
  const name = String(form.get("name") ?? "");
  const email = form.get("email") ? String(form.get("email")) : null;
  const company = form.get("company") ? String(form.get("company")) : null;
  // Issue #21 : la relance est reprogramvable (ou effacée) à l'édition.
  const followup = form.get("followup") ? String(form.get("followup")) : null;

  if (!id) {
    redirect("/admin/contacts?error=Contact%20introuvable.");
  }

  try {
    await (await getContactsService()).updateContact(id, {
      name,
      email,
      company,
      followUpAt: followup,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Erreur inconnue.";
    redirect(`/admin/contacts?error=${encodeURIComponent(message)}`);
  }

  redirect("/admin/contacts?updated=1");
}
