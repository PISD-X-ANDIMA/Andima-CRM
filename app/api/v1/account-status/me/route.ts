import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isRegisterAccountActive } from "@/lib/auth/account-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { success: false, error: "Authentication service unavailable" },
      { status: 503 }
    );
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json(
      { success: false, error: "Please sign in to continue." },
      { status: 401 }
    );
  }

  const isActive = await isRegisterAccountActive(user, supabase);
  return NextResponse.json({
    success: true,
    is_active: isActive,
  });
}
