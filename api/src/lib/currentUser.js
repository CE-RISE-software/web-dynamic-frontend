/**
 * Who is calling, from the Keycloak bearer token the client already sends.
 *
 * ponytail: the signature is NOT verified — this reads the `sub` claim and trusts it. That is
 * enough to keep one user's products out of another's list, which is what was asked for, but it
 * is isolation, not security: anyone can hand-craft a token and see another user's products.
 * Consistent with the rest of this API, which validates nothing (see CLAUDE.md, Auth). When the
 * API gains real auth, verify against the realm's JWKS here and every caller is covered.
 */
export function currentUser(c) {
  const header = c.req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const payload = token.split(".")[1];
  if (!payload) return null;

  try {
    const json = Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    return JSON.parse(json).sub ?? null;
  } catch {
    return null;
  }
}
