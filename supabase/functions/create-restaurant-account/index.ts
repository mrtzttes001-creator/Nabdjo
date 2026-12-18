const allowedOrigins = new Set([
  "https://mrtzttes001-creator.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  Deno.env.get("APP_ORIGIN") ?? "",
].filter(Boolean));

function headers(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  const result: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (origin && allowedOrigins.has(origin)) result["Access-Control-Allow-Origin"] = origin;
  return result;
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins.has(origin)) {
    return new Response(JSON.stringify({ error: "Origin not allowed" }), {
      status: 403, headers: { ...headers(request), "Content-Type": "application/json" },
    });
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(request) });
  return new Response(JSON.stringify({
    error: "تم إيقاف إنشاء حسابات المطاعم بالطريقة اليدوية. استخدم نموذج طلب الانضمام؛ يجب على صاحب المطعم تأكيد البريد ثم اعتماد مدير المنصة.",
    code: "VERIFIED_REGISTRATION_REQUIRED",
  }), {
    status: 410,
    headers: { ...headers(request), "Content-Type": "application/json" },
  });
});
