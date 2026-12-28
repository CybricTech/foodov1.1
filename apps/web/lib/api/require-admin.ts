import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import type { TypedSupabaseClient } from "@foodo/database";
import { adminAccess } from "@/lib/admin-access";
import { createServiceClient } from "@/lib/supabase/server";

type Refused = { error: NextResponse; userId?: never; user?: never; serviceClient?: never };
type Allowed = { error?: never; userId: string; user: User; serviceClient: TypedSupabaseClient };

/**
 * First line of every /api/admin route: a super admin who has entered their
 * authenticator code. Return `error` immediately when it's set.
 */
export async function requireAdmin(): Promise<Refused | Allowed> {
  const access = await adminAccess();
  switch (access.status) {
    case "ok":
      return { userId: access.user.id, user: access.user, serviceClient: createServiceClient() };
    case "signed-out":
      return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    case "needs-code":
      return {
        error: NextResponse.json(
          { error: "Sign in to the admin again with your authenticator code.", code: "needs_code" },
          { status: 403 },
        ),
      };
    default:
      return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
}
