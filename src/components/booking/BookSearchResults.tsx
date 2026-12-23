"use client";
import { T } from "@/components/i18n/LanguageProvider";


import { useMemo } from "react";
import {useFleetAvailability} from "@/lib/useFleetAvailability";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Gauge, Route, SearchX, Zap } from "lucide-react";
import { SearchWidget } from "@/components/booking/SearchWidget";
import { BookingStepper } from "@/components/booking/BookingStepper";
import { MediaImage } from "@/components/media/MediaImage";
import { estimateRental, formatIdr } from "@/lib/pricing";
import { formatUsdApprox } from "@/lib/currency";
import { useUsdRate } from "@/lib/useUsdRate";
import {
  getListedModels,
  toCustomerEntry,
  sharedSpec,
  specDisclaimer,
} from "@/data/vehicles";
import { getPickupPoint } from "@/data/locations";
import { rentalDays, isValidPeriod, type RentalPeriod } from "@/lib/pricing";

/**
 * Booking steps 1–3: search (if no params), then the listed Wedison
 * rental models, then selection → checkout. No rental prices are
 * shown — rates are always provided on request.
 */
export function BookSearchResults() {
  const usdRate = useUsdRate();
  const params = useSearchParams();
  const router = useRouter();

  const pickup = params.get("pickup") ?? "";
  const ret = params.get("return") ?? pickup;
  const preselect = params.get("vehicle") ?? "";
  // Partner referral code, e.g. from a personal link shared by a
  // hotel or villa partner. Carried through to checkout so it can
  // pre-fill the promo code field the WhatsApp message already reads.
  const ref = params.get("ref") ?? "";
  const period: RentalPeriod = useMemo(
    () => ({
      startDate: params.get("startDate") ?? "",
      startTime: params.get("startTime") ?? "09:00",
      endDate: params.get("endDate") ?? "",
      endTime: params.get("endTime") ?? "09:00",
    }),
    [params]
  );

  const hasSearch =
    Boolean(pickup) &&
    Boolean(period.startDate) &&
    Boolean(period.endDate) &&
    isValidPeriod(period);

  const availability=useFleetAvailability(hasSearch?`${period.startDate}T${period.startTime}:00+08:00`:"",hasSearch?`${period.endDate}T${period.endTime}:00+08:00`:"");

  // ---- Step 1: no search yet — show the widget ----
  if (!hasSearch) {
    return (
      <div className="mx-auto max-w-3xl">
        <BookingStepper current={0} />
        <h2 className="font-display text-3xl text-ink md:text-4xl"><T>{"Where and when do you want to ride?"}</T>{" "}</h2>
        <p className="mt-3 text-ink-soft"><T>{"Tell us your area and dates. We'll show you every Wedison model available by request for your trip."}</T>{" "}{preselect ? <T>{" Your chosen ride will be waiting at the next step."}</T> : ""}
        </p>
        <div className="mt-8">
          <SearchWidget referralCode={ref} vehicle={preselect} monthly={params.get("duration") === "monthly"} />
        </div>
      </div>
    );
  }

  // ---- Step 2: results ----
  const area = getPickupPoint(pickup);
  const returnArea = getPickupPoint(ret);
  const days = rentalDays(period);
  const models = getListedModels();
  // Legacy links or drafts may reference variant ids — normalise to
  // the customer-facing model.
  const preselectedEntry = preselect ? toCustomerEntry(preselect) : undefined;

  const goToCheckout = (entryId: string) => {
    const qs = new URLSearchParams({
      vehicle: entryId,
      pickup,
      return: ret,
      startDate: period.startDate,
      startTime: period.startTime,
      endDate: period.endDate,
      endTime: period.endTime,
      ...(ref ? { ref } : {}),
    }).toString();
    router.push(`/book/checkout?${qs}`);
  };

  return (
    <div>
      <BookingStepper current={1} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl text-ink md:text-4xl"><T>{"Wedison models for"}</T>{" "}{area?.name ?? pickup}
          </h2>
          <p className="tnum mt-2 text-sm text-ink-soft">
            {period.startDate} {period.startTime} → {period.endDate}{" "}
            {period.endTime} · {days}{" "}<T>{"days"}</T>
            {returnArea && ret !== pickup ? ` · return in ${returnArea.name}` : ""}
          </p>
        </div>
        <Link
          href="/book"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary transition-colors hover:text-primary-strong"
        ><T>{"Change search"}</T>{" "}</Link>
      </div>

      {models.length === 0 ? (
        <div className="mt-10 rounded-[14px] border border-dashed border-line-strong bg-card p-10 text-center">
          <SearchX className="mx-auto h-6 w-6 text-ink-faint" aria-hidden="true" />
          <h2 className="mt-3 font-display text-xl text-ink"><T>{"No models listed right now"}</T>{" "}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-soft"><T>{"Message us on WhatsApp and we'll tell you what's possible for your dates."}</T>{" "}</p>
        </div>
      ) : (
        <ul className="mt-8 space-y-5">
          {models.map((model) => {
            const range = sharedSpec(model.modelSlug, "claimedRangeKm");
            const highlighted =
              preselectedEntry?.modelSlug === model.modelSlug;
            return (
              <li
                key={model.modelSlug}
                className={`grid gap-5 rounded-[14px] border bg-card p-4 sm:p-5 md:grid-cols-[260px_1fr_auto] md:items-center ${
                  highlighted
                    ? "border-primary shadow-[0_0_0_1px_var(--brand-primary)]"
                    : "border-line"
                }`}
              >
                <MediaImage
                  id={`fleet-${model.modelSlug}-main`}
                  fallbackLabel={`${model.displayName} photo`}
                  ratio="3/2"
                  fit="contain"
                  sizes="(max-width: 768px) 100vw, 260px"
                />
                <div>
                  {highlighted ? <p className="eyebrow mb-1"><T>{"Your pick"}</T></p> : null}
                  <h2 className="font-display text-2xl text-ink">
                    {model.displayName}
                  </h2>
                  <p className="mt-1 text-sm text-ink-soft"><T>{model.positioning}</T></p>
                  <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-soft">
                    {range !== null ? (
                      <li className="flex items-center gap-1.5">
                        <Route className="h-4 w-4 text-primary" aria-hidden="true" />
                        <span className="tnum"><T>{"up to"}</T>{" "}{range}{" "}<T>{"km"}</T></span>
                      </li>
                    ) : null}
                    <li className="flex items-center gap-1.5">
                      <Gauge className="h-4 w-4 text-primary" aria-hidden="true" />
                      <span className="tnum"><T>{"up to"}</T>{" "}{model.topSpeedKmh}{" "}<T>{"km/h"}</T></span>
                    </li>
                    {model.supercharge ? (
                      <li className="flex items-center gap-1.5">
                        <Zap className="h-4 w-4 text-primary" aria-hidden="true" /><T>{"SuperCharge"}</T>{" "}</li>
                    ) : null}
                  </ul>
                  {(() => {
                    const est = estimateRental(model.modelSlug, period);
                    return est ? (
                      <p className="tnum mt-4 text-sm text-ink-soft">
                        <span className="font-semibold text-ink">
                          <>{formatIdr(est.ratePerDayIdr)}<T>{"/day"}</T>{" "}</></span>
                        {formatUsdApprox(est.ratePerDayIdr, usdRate)
                          ? ` (${formatUsdApprox(est.ratePerDayIdr, usdRate)})`
                          : ""}{" "}
                        · <T>{`${est.tier.label} rate`}</T>{" ("}<T>{est.tier.range}</T><T>{") · estimated"}</T>{" "}
                        <span className="font-semibold text-ink">
                          {formatIdr(est.totalIdr)}
                        </span>
                        {formatUsdApprox(est.totalIdr, usdRate)
                          ? ` (${formatUsdApprox(est.totalIdr, usdRate)})`
                          : ""}{" "}<T>{"for"}</T>{" "}{est.days}{" "}<T>{"days"}</T>{" "}</p>
                    ) : null;
                  })()}
                </div>
                <div className="flex flex-col items-stretch gap-3 md:items-end">
                  <p className="text-sm text-ink-soft md:max-w-[190px] md:text-right">
                    <span className="block font-semibold text-ink">{availability===null?"Checking availability…":availability.enabled?(availability.error?"Please retry availability":(availability.stock[model.modelSlug]??0)===0?"Not available for these dates":"Available for your dates"):<T>{"Available by request"}</T>}</span>{!availability?.enabled&&<T>{"Estimate confirmed with availability on WhatsApp."}</T>}</p>
                  <button
                    onClick={() => goToCheckout(model.id)}
                    disabled={!availability || availability.error || availability.enabled && (availability.stock[model.modelSlug]??0)===0}
                    className="inline-flex min-h-11 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 items-center justify-center gap-2 rounded-[10px] bg-accent px-5 text-sm font-semibold text-white transition-colors hover:bg-accent-strong"
                  ><T>{"Check availability and rates"}</T>{" "}<ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-6 text-xs leading-relaxed text-ink-faint"><T>{specDisclaimer}</T></p>
    </div>
  );
}
