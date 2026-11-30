// Issue #19 : protection CSRF des Route Handlers. Next 16 ne protège pas
// les routes userland (block-cross-site-dev ne couvre que /_next/*) :
// chaque route d'écriture appelle assertSameOrigin() avant toute action.
//
// Règle : rejeter si le navigateur déclare « cross-site », ou si l'en-tête
// Origine est présent et ne correspond pas à l'hôte de la requête.
// Absence des deux en-têtes = acceptée (clients non-navigateur : curl,
// tests) — un navigateur cross-site envoie toujours l'un des deux.

export function assertSameOrigin(request: Request): Response | null {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return forbidden();
  }
  const origin = request.headers.get("origin");
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      return forbidden();
    }
    if (originHost !== new URL(request.url).host) {
      return forbidden();
    }
  }
  return null;
}

function forbidden(): Response {
  return new Response("Requête cross-origin rejetée.", { status: 403 });
}
