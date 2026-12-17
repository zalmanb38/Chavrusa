/**
 * A member's own phone number, read without selecting `phone` from the
 * profiles table.
 *
 * Other members can read other rows of `profiles`, so the number must not
 * be a column the API roles can select (proposed migration 0054b step 2).
 * `my_phone()` (step 1) returns only the caller's own row.
 *
 * Works on both sides of that migration: until `my_phone()` exists the RPC
 * errors and the direct read, which is what the app did before, is used
 * instead. After step 2 the RPC is the only path and the fallback simply
 * returns nothing, so the page degrades to "no number shown" rather than
 * breaking.
 */
export interface OwnPhone {
  phone: string | null;
  phone_verified: boolean;
}

type PhoneRow = { phone?: string | null; phone_verified?: boolean | null };

export interface PhoneReader {
  rpc(name: "my_phone"): PromiseLike<{ data: unknown; error: unknown }>;
  from(table: "profiles"): {
    select(columns: string): {
      eq(column: "id", value: string): {
        maybeSingle(): PromiseLike<{ data: unknown; error: unknown }>;
      };
    };
  };
}

function normalise(row: PhoneRow | null | undefined): OwnPhone | null {
  if (!row) return null;
  return { phone: row.phone ?? null, phone_verified: Boolean(row.phone_verified) };
}

export async function readOwnPhone(
  supabase: PhoneReader,
  userId: string,
): Promise<OwnPhone | null> {
  const viaRpc = await supabase.rpc("my_phone");
  if (!viaRpc.error) {
    const data = viaRpc.data;
    const row = (Array.isArray(data) ? data[0] : data) as PhoneRow | null | undefined;
    return normalise(row);
  }

  const direct = await supabase
    .from("profiles")
    .select("phone, phone_verified")
    .eq("id", userId)
    .maybeSingle();
  return direct.error ? null : normalise(direct.data as PhoneRow | null);
}
