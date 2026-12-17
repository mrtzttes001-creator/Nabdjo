import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const allowedOrigins = new Set([
  "https://mrtzttes001-creator.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  Deno.env.get("APP_ORIGIN") ?? "",
].filter(Boolean));

function corsHeadersFor(request: Request): Record<string, string> {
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
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeadersFor(request), "Content-Type": "application/json" },
  });

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins.has(origin)) return json(request, { error: "Origin not allowed" }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeadersFor(request) });
  if (request.method !== "POST") return json(request, { error: "Method not allowed" }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json(request, { error: "Authentication required" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const secretKey = Deno.env.get("SUPABASE_SECRET_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !publishableKey || !secretKey) return json(request, { error: "Server environment is not configured" }, 500);

  const callerClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await callerClient.auth.getUser();
  if (userError || !userData.user) return json(request, { error: "Invalid session" }, 401);

  const { data: profile, error: profileError } = await adminClient
    .from("profiles").select("role").eq("id", userData.user.id).single();
  if (profileError || profile?.role !== "platform_admin") return json(request, { error: "Only the platform administrator can create restaurant accounts" }, 403);

  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return json(request, { error: "Invalid JSON body" }, 400); }

  const restaurantName = String(body.restaurant_name ?? "").trim();
  const restaurantType = String(body.restaurant_type ?? "مطعم عام").trim();
  const ownerName = String(body.owner_name ?? "").trim();
  const ownerEmail = String(body.owner_email ?? "").trim().toLowerCase();
  const ownerPassword = String(body.owner_password ?? "");

  if (restaurantName.length < 2 || restaurantName.length > 90) return json(request, { error: "Restaurant name must be between 2 and 90 characters" }, 400);
  if (restaurantType.length < 2 || restaurantType.length > 60) return json(request, { error: "Restaurant type must be between 2 and 60 characters" }, 400);
  if (ownerName.length < 2 || ownerName.length > 90) return json(request, { error: "Owner name must be between 2 and 90 characters" }, 400);
  if (ownerPassword.length < 12 || ownerPassword.length > 128) return json(request, { error: "Temporary password must be between 12 and 128 characters" }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) return json(request, { error: "A valid owner email is required" }, 400);

  const { data: userResult, error: createUserError } = await adminClient.auth.admin.createUser({
    email: ownerEmail, password: ownerPassword, email_confirm: true,
    user_metadata: { full_name: ownerName },
  });
  if (createUserError || !userResult.user) return json(request, { error: createUserError?.message ?? "Could not create restaurant manager" }, 400);

  const userId = userResult.user.id;
  let restaurantId: string | null = null;
  try {
    const { data: restaurant, error: restaurantError } = await adminClient
      .from("restaurants").insert({ name: restaurantName, restaurant_type: restaurantType })
      .select("id, code, name, status").single();
    if (restaurantError || !restaurant) throw restaurantError ?? new Error("Could not create restaurant");
    restaurantId = restaurant.id;

    const { error: membershipError } = await adminClient.from("restaurant_memberships")
      .insert({ restaurant_id: restaurant.id, user_id: userId, role: "restaurant_admin", is_active: true });
    if (membershipError) throw membershipError;

    const defaultCategories = ["الشاورما", "الدجاج والبروستد", "البرغر", "البيتزا", "المقبلات", "المشروبات"];
    const { error: categoryError } = await adminClient.from("categories")
      .insert(defaultCategories.map((name) => ({ restaurant_id: restaurant.id, name })));
    if (categoryError) throw categoryError;

    return json(request, {
      success: true,
      restaurant: { id: restaurant.id, code: restaurant.code, name: restaurant.name },
      manager: { id: userId, email: ownerEmail },
    });
  } catch (error) {
    if (restaurantId) await adminClient.from("restaurants").delete().eq("id", restaurantId);
    await adminClient.auth.admin.deleteUser(userId);
    return json(request, { error: error instanceof Error ? error.message : "Could not finish restaurant setup" }, 500);
  }
});
