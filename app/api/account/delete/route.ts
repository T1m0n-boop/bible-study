import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !publishable || !serviceKey)
    return NextResponse.json({ error: "Account deletion is not configured on the server." }, { status: 503 });

  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const actor = createClient(url, publishable, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: identity, error: identityError } = await actor.auth.getUser(token);
  if (identityError || !identity.user)
    return NextResponse.json({ error: "Session expired; sign in again." }, { status: 401 });

  let target: string;
  try {
    const body = await request.json() as { targetUserId?: unknown; confirmation?: unknown };
    if (body.confirmation !== "DELETE") throw new Error("Confirmation required");
    target = typeof body.targetUserId === "string" ? body.targetUserId : identity.user.id;
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(target)) throw new Error("Invalid account id");
  } catch {
    return NextResponse.json({ error: "Enter DELETE to confirm deletion." }, { status: 400 });
  }

  const { data: allowed, error: permissionError } = await actor.rpc(
    "authorize_account_deletion", { p_target_user_id: target });
  if (permissionError || allowed !== true)
    return NextResponse.json({ error: "You are not permitted to delete this account." }, { status: 403 });

  // Never send this secret to the client. GoTrue performs the actual Auth deletion.
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await admin.auth.admin.deleteUser(target);
  if (error) return NextResponse.json({ error: `Account deletion failed: ${error.message}` }, { status: 409 });
  return NextResponse.json({ deleted: true, self: identity.user.id === target });
}
