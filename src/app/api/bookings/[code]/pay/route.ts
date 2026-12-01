import {syncOpsBooking} from "@/lib/opsInventory";
import { NextRequest, NextResponse } from "next/server";
import { getBookingStore, StockUnavailableError } from "@/lib/bookingStore";
import { getSessionUser } from "@/lib/session";
import { latestPayment } from "@/lib/paymentStore";
import { definitivePaymentRejection, openPayment, paymentDeadline, refreshPendingPayment } from "@/lib/payments";
import { isMidtransConfigured } from "@/lib/midtrans";
import { toPublicBooking, toPublicPayment } from "@/lib/bookingView";
import { logStorageError, storageErrorFromThrown } from "@/lib/storageErrors";
import { WHATSAPP_FIRST_BOOKING } from "@/lib/bookingMode";
import { hasIdentity } from "@/lib/identity";
import { resolveTier } from "@/lib/pricing";
import { periodFromIso } from "@/lib/quote";
import { christmasRentalBlockReason, isChristmasPromotion } from "@/lib/promotionRules";

export const runtime = "nodejs";

/**
 * "Pay now" from the account or confirmation page. Returns the open
 * Snap token while the window is still open; after an expiry or a
 * failed attempt it re-checks stock and opens a new transaction.
 */
interface Ctx {
  params: Promise<{ code: string }>;
}

export async function POST(_req: NextRequest, ctx: Ctx) {
  if (WHATSAPP_FIRST_BOOKING) {
    return NextResponse.json({ ok: false, error: "storage_disabled" }, { status: 503 });
  }
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: "auth_required" }, { status: 401 });
  }
  if (!isMidtransConfigured()) {
    return NextResponse.json({ ok: false, error: "payment_unavailable" }, { status: 503 });
  }
  const { code } = await ctx.params;
  const store = getBookingStore();
  try {
    if (!(await hasIdentity(user.id))) {
      return NextResponse.json({ ok: false, error: "identity_required" }, { status: 403 });
    }
    let booking = await store.getByCode(code.toUpperCase());
    if (!booking || booking.user_id !== user.id) {
      return NextResponse.json({ ok: false, error: "not_found" }, { status: 404 });
    }
    booking = await refreshPendingPayment(booking);
    if (booking.payment_status === "paid" || booking.payment_status === "refunded") {
      return NextResponse.json({ ok: false, error: "already_paid" }, { status: 409 });
    }
    if (booking.status === "cancelled" || new Date(booking.start_at).getTime() < Date.now()) {
      return NextResponse.json({ ok: false, error: "not_payable" }, { status: 409 });
    }

    const windowOpen =
      booking.payment_status === "pending" &&
      booking.payment_expires_at !== null &&
      new Date(booking.payment_expires_at).getTime() > Date.now() + 60_000;
    const previousPayment = await latestPayment(booking.id);
    if (!windowOpen && previousPayment && booking.payment_status === "pending") {
      return NextResponse.json({ok:false,error:"payment_pending_verification",message:"The previous payment is still being verified. Your motorcycle remains reserved; do not start another payment yet."},{status:409});
    }
    // Keep already-open payment sessions intact, but don't renew old ineligible Christmas quotes.
    if (!windowOpen && booking.discount_kind === "promotion" && isChristmasPromotion(booking.discount_code)) {
      const tierId = resolveTier(periodFromIso(booking.start_at, booking.end_at))?.id;
      const reason = christmasRentalBlockReason(booking.discount_code, booking.vehicle_model, tierId);
      if (reason) {
        return NextResponse.json({ ok: false, error: "discount_changed", message: `${reason} Please start a new booking.` }, { status: 409 });
      }
    }
    let payment = windowOpen ? previousPayment : null;

    if (!payment || !payment.snap_token) {
      try {
        if (!windowOpen) booking = (await store.reopenPayment(booking.id, paymentDeadline())) ?? booking;
      } catch (err) {
        if (err instanceof StockUnavailableError) {
          return NextResponse.json(
            { ok: false, error: "sold_out", available: err.available, message: "This model is no longer available for these dates." },
            { status: 409 }
          );
        }
        throw err;
      }
      try {
        payment = await openPayment(booking, user.email);
      } catch (err) {
        console.error(`[payments] snap reopen failed for ${booking.booking_code}: ${err instanceof Error ? err.message.slice(0, 200) : String(err)}`);
        if (!definitivePaymentRejection(err)) {
          return NextResponse.json({ok:false,error:"payment_pending_verification",message:"The payment session could not be confirmed yet. Your motorcycle remains reserved. Retry or contact Werigo."},{status:503});
        }
        await store.setPaymentState(booking.id, { payment_status: "failed", status: "expired" }, "system", "payment provider unavailable").catch(() => null);
        await syncOpsBooking(booking.id).catch(()=>undefined);
        return NextResponse.json({ ok: false, error: "payment_unavailable" }, { status: 503 });
      }
    }

    booking = (await store.get(booking.id))?.booking ?? booking;

    return NextResponse.json({
      ok: true,
      booking: toPublicBooking(booking),
      payment: toPublicPayment(booking, payment),
    });
  } catch (err) {
    if (storageErrorFromThrown("reopen_payment", err).detail.code === "P0001") {
      return NextResponse.json({ ok: false, error: "points_changed", message: "The points for this booking are no longer available. Please make a new booking with your current balance." }, { status: 409 });
    }
    logStorageError(storageErrorFromThrown("reopen_payment", err));
    return NextResponse.json({ ok: false, error: "storage_failed" }, { status: 503 });
  }
}
