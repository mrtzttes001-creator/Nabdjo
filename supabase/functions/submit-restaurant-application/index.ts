import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const BUCKET = "restaurant-branding";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const allowedOrigins = new Set([
  "https://mrtzttes001-creator.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  Deno.env.get("APP_ORIGIN") ?? "",
].filter(Boolean));

function cors(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const h: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "600",
    "Vary": "Origin",
  };
  if (origin && allowedOrigins.has(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}
const json = (request: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(request), "Content-Type": "application/json" },
  });
const text = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v.trim() : "";
};
const hash = async (value: string, pepper: string) => {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature)).map((n) => n.toString(16).padStart(2, "0")).join("");
};

function validImageHeader(bytes: Uint8Array, mime: string): boolean {
  if (mime === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return bytes.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
  if (mime === "image/webp") {
    return new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
      new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
  }
  return false;
}

const governorates = new Set([
  "عمان","إربد","الزرقاء","البلقاء","المفرق","جرش","عجلون",
  "مادبا","الكرك","الطفيلة","معان","العقبة",
]);
const restaurantTypes = new Set([
  "مطعم عام","وجبات سريعة","شاورما","بيتزا ومخبوزات","برغر",
  "دجاج وبروستد","مقهى","حلويات","مأكولات شعبية","مأكولات صحية","أخرى",
]);

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins.has(origin)) return json(request, { error: "Origin not allowed" }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
  if (request.method !== "POST") return json(request, { error: "Method not allowed" }, 405);

  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > MAX_IMAGE_BYTES + 64 * 1024) return json(request, { error: "حجم الطلب أكبر من المسموح." }, 413);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const secretKey = Deno.env.get("SUPABASE_SECRET_KEY") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !publishableKey || !secretKey) {
    return json(request, { error: "Server environment is not configured" }, 500);
  }

  let form: FormData;
  try { form = await request.formData(); }
  catch { return json(request, { error: "تعذر قراءة بيانات الطلب." }, 400); }

  // A hidden honeypot makes basic scripted submissions fail without revealing the check.
  if (text(form, "website")) return json(request, { success: true });
  const ownerUserId = text(form, "owner_user_id");
  const ownerName = text(form, "owner_name");
  const email = text(form, "email").toLowerCase();
  const phone = text(form, "owner_phone");
  const restaurantName = text(form, "restaurant_name");
  const restaurantType = text(form, "restaurant_type");
  const governorate = text(form, "governorate");
  const photo = form.get("logo");

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ownerUserId)) {
    return json(request, { error: "تعذر التحقق من حساب البريد. أعد المحاولة." }, 400);
  }
  if (ownerName.length < 2 || ownerName.length > 90) return json(request, { error: "اكتب اسم صاحب المطعم بشكل صحيح." }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json(request, { error: "البريد الإلكتروني غير صحيح." }, 400);
  if (phone.length < 7 || phone.length > 25 || !/^[+0-9 ()-]+$/.test(phone)) return json(request, { error: "رقم الهاتف غير صحيح." }, 400);
  if (restaurantName.length < 2 || restaurantName.length > 90) return json(request, { error: "اسم المطعم يجب أن يكون بين حرفين و90 حرفاً." }, 400);
  if (!restaurantTypes.has(restaurantType)) return json(request, { error: "اختر نوع مطعم من القائمة." }, 400);
  if (!governorates.has(governorate)) return json(request, { error: "اختر المحافظة." }, 400);
  if (!(photo instanceof File) || photo.size < 1 || photo.size > MAX_IMAGE_BYTES) {
    return json(request, { error: "أرفق صورة للمطعم بحجم لا يتجاوز 5 ميغابايت." }, 400);
  }
  if (!["image/jpeg","image/png","image/webp"].includes(photo.type)) {
    return json(request, { error: "نوع الصورة غير مدعوم. استخدم JPG أو PNG أو WEBP." }, 400);
  }

  const admin = createClient(supabaseUrl, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authResult, error: authError } = await admin.auth.admin.getUserById(ownerUserId);
  const authUser = authResult?.user;
  if (authError || !authUser || authUser.email?.toLowerCase() !== email) {
    return json(request, { error: "لم نتمكن من مطابقة البريد مع حساب التسجيل. ابدأ التسجيل من جديد." }, 403);
  }

  const { data: existingMembership, error: membershipLookupError } = await admin
    .from("restaurant_memberships").select("id")
    .eq("user_id", ownerUserId).eq("is_active", true).limit(1).maybeSingle();
  if (membershipLookupError) return json(request, { error: "تعذر التحقق من حالة حساب المطعم." }, 500);
  if (existingMembership) {
    return json(request, { error: "هذا البريد مرتبط بالفعل بحساب مطعم. سجّل الدخول إلى حسابك الحالي." }, 409);
  }

  const clientIp = request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const rateHash = await hash(clientIp, secretKey);
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error: rateReadError } = await admin.from("restaurant_application_rate_limits")
    .select("id", { count: "exact", head: true }).eq("ip_hash", rateHash).gte("created_at", since);
  if (rateReadError) return json(request, { error: "تعذر التحقق من حد التسجيل. حاول لاحقاً." }, 500);
  if ((count || 0) >= 4) return json(request, { error: "تم تجاوز عدد محاولات التسجيل من هذا الاتصال. حاول بعد ساعة." }, 429);
  const { error: rateInsertError } = await admin.from("restaurant_application_rate_limits").insert({ ip_hash: rateHash });
  if (rateInsertError) return json(request, { error: "تعذر استكمال طلب التسجيل." }, 500);

  const { data: duplicate, error: duplicateError } = await admin.from("restaurant_applications")
    .select("id,status").eq("owner_user_id", ownerUserId)
    .in("status", ["awaiting_email","pending_review","approved"]).maybeSingle();
  if (duplicateError) return json(request, { error: "تعذر التحقق من الطلبات السابقة." }, 500);
  if (duplicate) {
    return json(request, {
      error: duplicate.status === "approved"
        ? "هذا البريد مرتبط بحساب مطعم معتمد. سجّل الدخول بدلاً من تقديم طلب جديد."
        : "يوجد طلب تسجيل سابق لهذا البريد. تحقق من بريدك أو انتظر مراجعة المدير.",
    }, 409);
  }

  const bytes = new Uint8Array(await photo.arrayBuffer());
  if (!validImageHeader(bytes, photo.type)) return json(request, { error: "محتوى الصورة لا يطابق امتدادها." }, 400);
  const extension = photo.type === "image/jpeg" ? "jpg" : photo.type === "image/png" ? "png" : "webp";
  const applicationId = crypto.randomUUID();
  const objectPath = `applications/${applicationId}/restaurant.${extension}`;
  const { error: uploadError } = await admin.storage.from(BUCKET).upload(objectPath, bytes, {
    contentType: photo.type,
    cacheControl: "3600",
    upsert: false,
  });
  if (uploadError) return json(request, { error: "تعذر حفظ صورة المطعم: " + uploadError.message }, 500);
  const { data: publicUrl } = admin.storage.from(BUCKET).getPublicUrl(objectPath);
  const emailVerified = Boolean(authUser.email_confirmed_at);

  const { data: saved, error: insertError } = await admin.from("restaurant_applications").insert({
    id: applicationId,
    owner_user_id: ownerUserId,
    owner_name: ownerName,
    email,
    owner_phone: phone,
    restaurant_name: restaurantName,
    restaurant_type: restaurantType,
    governorate,
    logo_path: objectPath,
    logo_url: publicUrl.publicUrl,
    status: emailVerified ? "pending_review" : "awaiting_email",
    email_verified_at: emailVerified ? authUser.email_confirmed_at : null,
  }).select("id,status").single();

  if (insertError || !saved) {
    await admin.storage.from(BUCKET).remove([objectPath]);
    const message = insertError?.code === "23505"
      ? "يوجد طلب تسجيل سابق لهذا البريد الإلكتروني."
      : "تعذر حفظ طلب التسجيل. حاول مرة أخرى.";
    return json(request, { error: message }, insertError?.code === "23505" ? 409 : 500);
  }

  return json(request, {
    success: true,
    application_id: saved.id,
    status: saved.status,
    email,
    email_verified: emailVerified,
  });
});
