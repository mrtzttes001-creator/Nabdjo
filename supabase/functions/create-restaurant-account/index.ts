import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json({ error: "Authentication required" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const secretKey = Deno.env.get("SUPABASE_SECRET_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !publishableKey || !secretKey) {
    return json({ error: "Server environment is not configured" }, 500);
  }

  const callerClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await callerClient.auth.getUser();
  if (userError || !userData.user) return json({ error: "Invalid session" }, 401);

  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .single();

  if (profileError || profile?.role !== "platform_admin") {
    return json({ error: "Only the platform administrator can create restaurant accounts" }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const restaurantName = String(body.restaurant_name ?? "").trim();
  const restaurantType = String(body.restaurant_type ?? "مطعم عام").trim();
  const ownerName = String(body.owner_name ?? "").trim();
  const ownerEmail = String(body.owner_email ?? "").trim().toLowerCase();
  const ownerPassword = String(body.owner_password ?? "");

  if (restaurantName.length < 2 || restaurantName.length > 90) {
    return json({ error: "Restaurant name must be between 2 and 90 characters" }, 400);
  }
  if (ownerName.length < 2 || ownerName.length > 90) {
    return json({ error: "Owner name must be between 2 and 90 characters" }, 400);
  }
  if (ownerPassword.length < 10 || ownerPassword.length > 128) {
    return json({ error: "Temporary password must be between 10 and 128 characters" }, 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
    return json({ error: "A valid owner email is required" }, 400);
  }

  const { data: userResult, error: createUserError } = await adminClient.auth.admin.createUser({
    email: ownerEmail,
    password: ownerPassword,
    email_confirm: true,
    user_metadata: { full_name: ownerName },
  });

  if (createUserError || !userResult.user) {
    return json({ error: createUserError?.message ?? "Could not create restaurant manager" }, 400);
  }

  const userId = userResult.user.id;
  let restaurantId: string | null = null;

  try {
    const { data: restaurant, error: restaurantError } = await adminClient
      .from("restaurants")
      .insert({ name: restaurantName, restaurant_type: restaurantType })
      .select("id, code, name, status")
      .single();

    if (restaurantError || !restaurant) throw restaurantError ?? new Error("Could not create restaurant");
    restaurantId = restaurant.id;

    const { error: membershipError } = await adminClient
      .from("restaurant_memberships")
      .insert({ restaurant_id: restaurant.id, user_id: userId, role: "restaurant_admin", is_active: true });

    if (membershipError) throw membershipError;

    const defaultCategories = ["الشاورما", "الدجاج والبروستد", "البرغر", "البيتزا", "المقبلات", "المشروبات"];
    const { error: categoryError } = await adminClient
      .from("categories")
      .insert(defaultCategories.map((name) => ({ restaurant_id: restaurant.id, name })));

    if (categoryError) throw categoryError;

    return json({
      success: true,
      restaurant: { id: restaurant.id, code: restaurant.code, name: restaurant.name },
      manager: { id: userId, email: ownerEmail },
    });
  } catch (error) {
    if (restaurantId) {
      await adminClient.from("restaurants").delete().eq("id", restaurantId);
    }
    await adminClient.auth.admin.deleteUser(userId);
    const message = error instanceof Error ? error.message : "Could not finish restaurant setup";
    return json({ error: message }, 500);
  }
});