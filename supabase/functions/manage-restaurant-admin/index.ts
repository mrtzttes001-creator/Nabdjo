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

const validUuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

const cleanText = (value: unknown) => typeof value === "string" ? value.trim() : "";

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
  if (!supabaseUrl || !publishableKey || !secretKey) {
    return json(request, { error: "Server environment is not configured" }, 500);
  }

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
  if (profileError || profile?.role !== "platform_admin") {
    return json(request, { error: "Only the platform administrator can manage restaurants" }, 403);
  }

  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return json(request, { error: "Invalid JSON body" }, 400); }

  const action = cleanText(body.action);

  if (action === "list") {
    const { data: restaurants, error: restaurantsError } = await adminClient
      .from("restaurants")
      .select("id, code, name, restaurant_type, status, owner_name, owner_phone, governorate, logo_url, created_at")
      .order("created_at", { ascending: false });
    if (restaurantsError) return json(request, { error: restaurantsError.message }, 500);

    const { data: memberships, error: membershipsError } = await adminClient
      .from("restaurant_memberships")
      .select("restaurant_id, user_id, is_active, created_at")
      .order("created_at", { ascending: true });
    if (membershipsError) return json(request, { error: membershipsError.message }, 500);

    const userIds = [...new Set((memberships || []).map((row) => row.user_id).filter(Boolean))];
    const profilesById = new Map<string, { full_name: string }>();
    if (userIds.length) {
      const { data: managerProfiles, error: managerProfilesError } = await adminClient
        .from("profiles").select("id, full_name").in("id", userIds);
      if (managerProfilesError) return json(request, { error: managerProfilesError.message }, 500);
      for (const managerProfile of managerProfiles || []) {
        profilesById.set(managerProfile.id, { full_name: managerProfile.full_name || "" });
      }
    }

    const authUsersById = new Map<string, { email: string | null }>();
    await Promise.all(userIds.map(async (userId) => {
      const { data, error } = await adminClient.auth.admin.getUserById(userId);
      if (!error && data.user) authUsersById.set(userId, { email: data.user.email ?? null });
    }));

    const rows = (restaurants || []).map((restaurant) => {
      const owners = (memberships || [])
        .filter((membership) => membership.restaurant_id === restaurant.id)
        .map((membership) => ({
          id: membership.user_id,
          full_name: profilesById.get(membership.user_id)?.full_name || "اسم غير مسجل",
          email: authUsersById.get(membership.user_id)?.email || null,
          is_active: membership.is_active,
        }));
      const owner = owners.find((item) => item.is_active) || owners[0] || null;
      return { ...restaurant, owner, owners, owner_count: owners.length };
    });

    return json(request, { success: true, restaurants: rows });
  }

  if (action === "list_applications") {
    const { data: applications, error: applicationsError } = await adminClient
      .from("restaurant_applications")
      .select("id, owner_name, email, owner_phone, restaurant_name, restaurant_type, governorate, logo_url, status, email_verified_at, created_at, review_note")
      .order("created_at", { ascending: false })
      .limit(200);
    if (applicationsError) return json(request, { error: applicationsError.message }, 500);
    return json(request, { success: true, applications: applications || [] });
  }

  if (action === "review_application") {
    const applicationId = body.application_id;
    const decision = cleanText(body.decision);
    const note = cleanText(body.review_note);
    if (!validUuid(applicationId)) return json(request, { error: "A valid application_id is required" }, 400);
    if (!["approve", "reject"].includes(decision)) return json(request, { error: "Invalid review decision" }, 400);
    if (note.length > 500) return json(request, { error: "Review note is too long" }, 400);

    const { data: reviewResult, error: reviewError } = await adminClient.rpc("approve_restaurant_application", {
      p_application_id: applicationId,
      p_reviewed_by: userData.user.id,
      p_decision: decision,
      p_review_note: note || null,
    });
    if (reviewError) return json(request, { error: reviewError.message }, 400);
    return json(request, { success: true, result: reviewResult });
  }

  const restaurantId = body.restaurant_id;
  if (!validUuid(restaurantId)) return json(request, { error: "A valid restaurant_id is required" }, 400);

  const { data: restaurant, error: restaurantError } = await adminClient
    .from("restaurants").select("id, name").eq("id", restaurantId).single();
  if (restaurantError || !restaurant) return json(request, { error: "Restaurant not found" }, 404);

  const { data: memberships, error: membershipError } = await adminClient
    .from("restaurant_memberships")
    .select("user_id, is_active")
    .eq("restaurant_id", restaurantId)
    .order("created_at", { ascending: true });
  if (membershipError) return json(request, { error: membershipError.message }, 500);

  const managerIds = (memberships || []).map((item) => item.user_id);
  const requestedManagerId = body.manager_user_id;
  if (!validUuid(requestedManagerId) || !managerIds.includes(requestedManagerId)) {
    return json(request, { error: "The selected manager is not assigned to this restaurant" }, 400);
  }

  if (action === "update") {
    const restaurantName = cleanText(body.restaurant_name);
    const restaurantType = cleanText(body.restaurant_type);
    const ownerName = cleanText(body.owner_name);

    if (restaurantName.length < 2 || restaurantName.length > 90) {
      return json(request, { error: "Restaurant name must be between 2 and 90 characters" }, 400);
    }
    if (restaurantType.length < 2 || restaurantType.length > 60) {
      return json(request, { error: "Restaurant type must be between 2 and 60 characters" }, 400);
    }
    if (ownerName.length < 2 || ownerName.length > 90) {
      return json(request, { error: "Owner name must be between 2 and 90 characters" }, 400);
    }

    const { error: updateRestaurantError } = await adminClient.from("restaurants")
      .update({ name: restaurantName, restaurant_type: restaurantType })
      .eq("id", restaurantId);
    if (updateRestaurantError) return json(request, { error: updateRestaurantError.message }, 500);

    const { error: updateProfileError } = await adminClient.from("profiles")
      .update({ full_name: ownerName }).eq("id", requestedManagerId);
    if (updateProfileError) return json(request, { error: updateProfileError.message }, 500);

    const { data: authUser, error: authUserError } = await adminClient.auth.admin.getUserById(requestedManagerId);
    if (authUserError || !authUser.user) return json(request, { error: "The restaurant manager account could not be loaded" }, 500);
    const { error: metadataError } = await adminClient.auth.admin.updateUserById(requestedManagerId, {
      user_metadata: { ...(authUser.user.user_metadata || {}), full_name: ownerName },
    });
    if (metadataError) return json(request, { error: metadataError.message }, 500);

    return json(request, { success: true, message: "Restaurant details updated" });
  }

  if (action === "reset_password") {
    const password = typeof body.new_password === "string" ? body.new_password : "";
    if (password.length < 12 || password.length > 128) {
      return json(request, { error: "New password must be between 12 and 128 characters" }, 400);
    }
    const { error: passwordError } = await adminClient.auth.admin.updateUserById(requestedManagerId, {
      password,
    });
    if (passwordError) return json(request, { error: passwordError.message }, 400);
    return json(request, { success: true, message: "Manager password reset successfully" });
  }

  return json(request, { error: "Unsupported action" }, 400);
});
