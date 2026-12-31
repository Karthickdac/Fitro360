import { describe, it, expect } from "vitest";
import {
  trialEndDate, daysLeft, freezeExtendedEnd, unfreezeEnd, invoiceBalance,
  invoiceStatusFor, gstSplit, upiPayString, isValidUpiId, isValidIndianMobile,
  normalizeMobile, attendanceStreak, expiryBucket, canConvertLead, memberOwnsRecord,
} from "../server/module-logic";

describe("signup trial", () => {
  it("trial ends 14 days later", () => {
    const from = new Date("2026-12-31T00:00:00Z");
    expect(daysLeft(trialEndDate(from, 14), from)).toBe(14);
  });
  it("validates Indian mobile + normalizes", () => {
    expect(isValidIndianMobile("9876543210")).toBe(true);
    expect(isValidIndianMobile("+91 98765 43210")).toBe(true);
    expect(isValidIndianMobile("12345")).toBe(false);
    expect(normalizeMobile("+91 98765 43210")).toBe("9876543210");
  });
});

describe("lead convert guard", () => {
  it("converted/lost cannot convert again", () => {
    expect(canConvertLead("new")).toBe(true);
    expect(canConvertLead("trial_booked")).toBe(true);
    expect(canConvertLead("converted")).toBe(false);
    expect(canConvertLead("lost")).toBe(false);
  });
});

describe("partial payment balance", () => {
  it("balance reconciles after partial payments", () => {
    const pays = [{ amount: 400, status: "completed" }, { amount: 250, status: "completed" }, { amount: 999, status: "pending" }];
    expect(invoiceBalance(1000, pays)).toBe(350);
    expect(invoiceStatusFor(1000, 650)).toBe("partial");
    expect(invoiceStatusFor(1000, 1000)).toBe("paid");
    expect(invoiceStatusFor(1000, 0)).toBe("pending");
  });
  it("GST split sums back to total", () => {
    const g = gstSplit(1180, 18);
    expect(g.base).toBe(1000); expect(g.cgst).toBe(90); expect(g.sgst).toBe(90);
    expect(g.base + g.cgst + g.sgst).toBe(1180);
  });
  it("UPI string carries exact amount", () => {
    const s = upiPayString({ upiId: "gym@okhdfc", payeeName: "Iron Gym", amount: 750 });
    expect(s).toContain("pa=gym%40okhdfc"); expect(s).toContain("am=750.00"); expect(s).toContain("cu=INR");
    expect(isValidUpiId("gym@okhdfc")).toBe(true);
    expect(isValidUpiId("not-upi")).toBe(false);
  });
});

describe("freeze expiry math", () => {
  it("extends expiry by freeze days", () => {
    const end = new Date("2027-01-31T00:00:00Z");
    expect(freezeExtendedEnd(end, 10).toISOString().slice(0, 10)).toBe("2027-02-10");
    expect(() => freezeExtendedEnd(end, 0)).toThrow();
  });
  it("early unfreeze gives back unused days, never before original", () => {
    const original = new Date("2027-01-31T00:00:00Z");
    const extended = freezeExtendedEnd(original, 30);
    const start = new Date("2027-01-10T00:00:00Z");
    const { end, usedDays } = unfreezeEnd(original, extended, 30, start, new Date("2027-01-20T00:00:00Z"));
    expect(usedDays).toBe(10);
    expect(end.toISOString().slice(0, 10)).toBe("2027-02-10"); // original + 10 used
  });
});

describe("member own-data isolation", () => {
  it("member only owns own record", () => {
    expect(memberOwnsRecord({ role: "member", id: "u1" }, { userId: "u1" })).toBe(true);
    expect(memberOwnsRecord({ role: "member", id: "u1" }, { userId: "u2" })).toBe(false);
    expect(memberOwnsRecord({ role: "member", id: "u1" }, { userId: null })).toBe(false);
    expect(memberOwnsRecord({ role: "gym_owner", id: "u9" }, { userId: "u2" })).toBe(true);
  });
  it("streak + expiry buckets", () => {
    const now = new Date(); now.setHours(12, 0, 0, 0);
    const d = (n: number) => new Date(now.getTime() - n * 86400000);
    expect(attendanceStreak([d(0), d(1), d(2), d(4)], now)).toBe(3);
    expect(attendanceStreak([d(1), d(2)], now)).toBe(2);
    expect(expiryBucket(d(1), now)).toBe("expired");
    expect(expiryBucket(d(-5), now)).toBe("7d");
    expect(expiryBucket(d(-30), now)).toBe("ok");
  });
});
