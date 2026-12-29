import { PREPARATION_MS, type Row } from "./domain";
import { openSourceRentals } from "./rental-source";

export function fleetStatus(unit: Row, data: Row, now: number) {
  if (unit.usage === "sold") return "sold";
  const id = unit.id;
  const handovers: Row[] = data.handovers;
  if (openSourceRentals(data, id).length ||
      handovers.some(h => h.unit_id === id && h.kind === "out" &&
        !handovers.some(r => r.unit_id === id && r.booking_id === h.booking_id && r.kind === "in"))) {
    return "active";
  }
  if (unit.usage === "internal") return "internal";
  const bookings = (data.bookings as Row[]).filter(b => JSON.parse(b.unit_ids).includes(id));
  if (bookings.some(b => b.status === "active")) return "review";
  if (unit.state !== "ready" || unit.usage !== "rental") {
    return unit.state === "maintenance" ? "maintenance" : "inactive";
  }
  if (bookings.some(b => (b.status === "confirmed" || b.status === "pending_payment") &&
      b.start_at < now + PREPARATION_MS && b.end_at + PREPARATION_MS > now)) return "confirmed";
  return "ready";
}
