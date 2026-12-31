// Pure business logic for the growth modules — unit-tested in tests/modules.test.ts

export const DAY_MS = 24 * 60 * 60 * 1000;

export function trialEndDate(from: Date, days = 14): Date {
  return new Date(from.getTime() + days * DAY_MS);
}

export function daysLeft(until: Date | string | null | undefined, now = new Date()): number | null {
  if (!until) return null;
  const t = new Date(until).getTime();
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - now.getTime()) / DAY_MS);
}

/** Expiry after freezing `days` starting now: extends current end by days. */
export function freezeExtendedEnd(currentEnd: Date, days: number): Date {
  if (!Number.isInteger(days) || days <= 0) throw new Error("Freeze days must be a positive whole number");
  return new Date(currentEnd.getTime() + days * DAY_MS);
}

/**
 * Early unfreeze: member used `usedDays` of the freeze (ceil, min 0, max planned).
 * New end = extendedEnd - (planned - used) days. Never earlier than original end.
 */
export function unfreezeEnd(originalEnd: Date, extendedEnd: Date, plannedDays: number, freezeStart: Date, now = new Date()): { end: Date; usedDays: number } {
  const usedRaw = Math.ceil((now.getTime() - freezeStart.getTime()) / DAY_MS);
  const usedDays = Math.min(plannedDays, Math.max(0, usedRaw));
  const giveBack = plannedDays - usedDays;
  const end = new Date(extendedEnd.getTime() - giveBack * DAY_MS);
  return { end: end < originalEnd ? originalEnd : end, usedDays };
}

export function invoiceBalance(total: number, payments: { amount: number | string; status?: string }[]): number {
  const paid = payments
    .filter((p) => !p.status || p.status === "completed")
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  return Math.round((Number(total || 0) - paid) * 100) / 100;
}

export function invoiceStatusFor(total: number, paid: number): "pending" | "partial" | "paid" {
  if (paid <= 0) return "pending";
  if (paid + 0.009 >= total) return "paid";
  return "partial";
}

/** Split a GST-inclusive amount into base + CGST + SGST (intra-state). */
export function gstSplit(inclusiveAmount: number, gstRatePct: number) {
  const rate = Math.max(0, Number(gstRatePct) || 0);
  const base = Math.round((inclusiveAmount / (1 + rate / 100)) * 100) / 100;
  const tax = Math.round((inclusiveAmount - base) * 100) / 100;
  const cgst = Math.round((tax / 2) * 100) / 100;
  const sgst = Math.round((tax - cgst) * 100) / 100;
  return { base, cgst, sgst, tax, total: inclusiveAmount, rate };
}

export function upiPayString(opts: { upiId: string; payeeName: string; amount: number; note?: string }): string {
  const params = new URLSearchParams({
    pa: opts.upiId.trim(),
    pn: opts.payeeName || "Fitro360 Gym",
    am: Number(opts.amount).toFixed(2),
    cu: "INR",
  });
  if (opts.note) params.set("tn", opts.note.slice(0, 80));
  return `upi://pay?${params.toString()}`;
}

export function isValidUpiId(v: string): boolean {
  return /^[\w.\-]{2,}@[a-zA-Z]{2,}/.test(String(v || "").trim());
}

export function isValidIndianMobile(v: string): boolean {
  const digits = String(v || "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits);
}

export function normalizeMobile(v: string): string {
  const digits = String(v || "").replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/** Attendance streak: consecutive days (ending today or yesterday) with a check-in. */
export function attendanceStreak(checkInTimes: (Date | string)[], now = new Date()): number {
  const days = new Set(checkInTimes.map((t) => {
    const d = new Date(t);
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  }));
  let streak = 0;
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // Allow streak to count if last visit was yesterday (not yet visited today).
  if (!days.has(`${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (days.has(`${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`)) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function expiryBucket(end: Date | string | null | undefined, now = new Date()): "expired" | "1d" | "3d" | "7d" | "ok" | "none" {
  const d = daysLeft(end, now);
  if (d === null) return "none";
  if (d < 0) return "expired";
  if (d <= 1) return "1d";
  if (d <= 3) return "3d";
  if (d <= 7) return "7d";
  return "ok";
}

export const LEAD_STATUSES = ["new", "contacted", "trial_booked", "converted", "lost"] as const;
export const LEAD_SOURCES = ["walk_in", "instagram", "referral", "website", "other"] as const;

export function canConvertLead(status: string): boolean {
  return status !== "converted" && status !== "lost";
}

/** Member may only access own record; staff roles are tenant-scoped elsewhere. */
export function memberOwnsRecord(user: { role: string; id: string }, member: { userId?: string | null } | null | undefined): boolean {
  if (!member) return false;
  if (user.role !== "member") return true;
  return !!member.userId && member.userId === user.id;
}
