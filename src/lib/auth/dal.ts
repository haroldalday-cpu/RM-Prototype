import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type CurrentSlp = {
  id: string;
  fullName: string;
  licenseNo: string;
  canReviewContent: boolean;
};

/**
 * The signed-in SLP, or a redirect to the login page. Verifies the JWT
 * (getClaims), so it is safe for authorization. Memoised per request.
 * Call it inside a <Suspense> boundary: it reads cookies.
 */
export const getCurrentSlp = cache(async (): Promise<CurrentSlp> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/auth/login");

  const { data: slp, error } = await supabase
    .from("slp")
    .select("id, full_name, license_no, can_review_content")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(`Could not load SLP profile: ${error.message}`);
  if (!slp) redirect("/auth/login");

  return {
    id: slp.id,
    fullName: slp.full_name,
    licenseNo: slp.license_no,
    canReviewContent: slp.can_review_content,
  };
});
