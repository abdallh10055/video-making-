import { timingSafeEqual } from "node:crypto";

export function isAuthorized(request) {
  const expected = process.env.APP_PASSWORD;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  if (!expected || !supplied) return false;
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  return expectedBuffer.length === suppliedBuffer.length && timingSafeEqual(expectedBuffer, suppliedBuffer);
}

export function unauthorized() {
  return Response.json({ error: "كلمة المرور غير صحيحة أو لم يتم إعداد APP_PASSWORD." }, { status: 401 });
}
