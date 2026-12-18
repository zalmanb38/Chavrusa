/**
 * Who the weekly digest may actually be sent to. Fails closed.
 *
 * - NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST: comma/space/semicolon separated
 *   email addresses. When it holds at least one valid address, ONLY those
 *   addresses can ever receive a digest (controlled test). A value with no
 *   valid address counts as set-but-empty and sends to nobody.
 * - NEW_MEMBER_DIGEST_UNRESTRICTED=true: the only way to send to every
 *   eligible member, and only when no allow-list is set at all.
 * - Neither set: "closed". The route does nothing, not even opening an
 *   edition, so NEW_MEMBER_DIGEST_ENABLED alone can never email members.
 */
export type DigestDelivery =
  | { mode: "closed" }
  | { mode: "allowlist"; addresses: ReadonlySet<string> }
  | { mode: "unrestricted" };

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

export function digestDelivery(env: Record<string, string | undefined>): DigestDelivery {
  const raw = env.NEW_MEMBER_DIGEST_RECIPIENT_ALLOWLIST;
  if (raw !== undefined && raw.trim() !== "") {
    const addresses = new Set(
      raw.split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter((s) => EMAIL.test(s)),
    );
    // A malformed list is a closed list, never an open one.
    return addresses.size > 0 ? { mode: "allowlist", addresses } : { mode: "closed" };
  }
  return env.NEW_MEMBER_DIGEST_UNRESTRICTED === "true" ? { mode: "unrestricted" } : { mode: "closed" };
}

export function digestRecipientAllowed(delivery: DigestDelivery, email: string | null | undefined): boolean {
  if (delivery.mode === "unrestricted") return true;
  if (delivery.mode === "closed") return false;
  return !!email && delivery.addresses.has(email.trim().toLowerCase());
}
