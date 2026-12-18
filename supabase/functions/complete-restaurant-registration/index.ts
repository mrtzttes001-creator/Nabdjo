import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const allowedOrigins = new Set([
  "https://mrtzttes001-creator.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  Deno.env.get("APP_ORIGIN") ?? "",
].filter(Boolean));
function cors(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "600",
    "Vary": "Origin",
  };
  if (origin && allowedOrigins.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}
const json = (request: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(request), "Content-Type": "application/json" } });

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins.has(origin)) return json(request, { error: "Origin not allowed" }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
  if (request.method !== "POST") return json(request, { error: "Method not allowed" }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json(request, { error: "Authentication required" }, 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const secretKey = Deno.env.get("SUPABASE_SECRET_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !publishableKey || !secretKey) return json(request, { error: "Server environment is not configured" }, 500);

  const caller = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(supabaseUrl, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: result, error: authError } = await caller.auth.getUser();
  const user = result?.user;
  if (authError || !user) return json(request, { error: "جلسة الدخول غير صالحة." }, 401);

  const { data: application, error: applicationError } = await admin.from("restaurant_applications")
    .select("id, owner_name, email, status, email_verified_at, restaurant_name, review_note, approved_restaurant_id")
    .eq("owner_user_id", user.id).eq("email", user.email?.toLowerCase() || "")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (applicationError) return json(request, { error: "تعذر تحميل حالة طلب التسجيل." }, 500);
  if (!application) return json(request, { success: true, status: "no_application" });

  if (!user.email_confirmed_at) {
    return json(request, {
      success: true,
      status: "awaiting_email",
      email: user.email,
    });
  }

  if (!application.email_verified_at && application.status === "awaiting_email") {
    const { error: verifyError } = await admin.from("restaurant_applications")
      .update({ email_verified_at: user.email_confirmed_at, status: "pending_review" })
      .eq("id", application.id).eq("status", "awaiting_email");
    if (verifyError) return json(request, { error: "تعذر تثبيت تأكيد البريد الإلكتروني." }, 500);
    application.status = "pending_review";
  }

  return json(request, {
    success: true,
    status: application.status,
    owner_name: application.owner_name,
    restaurant_name: application.restaurant_name,
    review_note: application.review_note,
    restaurant_id: application.approved_restaurant_id,
  });
});
