import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // SLP routes only. The child view (/child/...) has no login.
  matcher: ["/slp/:path*", "/auth/:path*"],
};
