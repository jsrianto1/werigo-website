import { NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";
import { CHRISTMAS_PROMO_CODES, CHRISTMAS_RENTAL_TERMS } from "@/lib/promotionRules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!isDatabaseConfigured()) return NextResponse.json({ ok: true, offers: [] });
  try {
    const result = await getPool().query(`select code, title, description, discount_value as percent, ends_at
      from public.promotions where upper(code)=any($1::text[])
      and active and starts_at<=now() and ends_at>now() and discount_type='percent'
      order by discount_value desc`, [CHRISTMAS_PROMO_CODES]);
    const offers = result.rows.map(row => ({
      ...row,
      code: row.code.toUpperCase(),
      description: [row.description, CHRISTMAS_RENTAL_TERMS].filter(Boolean).join(" "),
    }));
    return NextResponse.json({ ok: true, offers }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ ok: true, offers: [] }, { headers: { "Cache-Control": "no-store" } }); }
}
