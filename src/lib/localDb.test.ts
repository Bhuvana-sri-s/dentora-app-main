import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveVisitAndPayments } from "./localDb";
import type { Payment, Visit } from "./types";

const visit: Visit = {
  id: "visit-new",
  patientId: "patient-1",
  date: "2026-11-18",
  type: ["Consultation"],
  status: "Partial",
  treatments: [{ name: "Consultation", price: 500 }],
};
const existingPayment: Payment = {
  id: "payment-existing",
  patientId: "patient-1",
  visitId: "visit-old",
  method: "Cash",
  amount: 50,
  date: "2026-11-01",
};
const payment: Payment = {
  id: "payment-new",
  patientId: "patient-1",
  visitId: visit.id,
  method: "UPI",
  amount: 200,
  date: visit.date,
};
const storageKey = "dentora.local-db.v1";

describe("browser batch persistence", () => {
  beforeEach(() => {
    localStorage.clear();
    window.dentoraDb = undefined;
  });

  it("merges by ID and writes the combined database once", async () => {
    localStorage.setItem(
      storageKey,
      JSON.stringify({
        visits: [{ ...visit, id: "visit-old" }],
        payments: [existingPayment],
        clinicOptions: { unchanged: true },
      }),
    );
    const setItem = vi.spyOn(Storage.prototype, "setItem");

    await saveVisitAndPayments(visit, [payment]);

    expect(setItem).toHaveBeenCalledOnce();
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    expect(stored.visits.map((record: Visit) => record.id)).toEqual(["visit-old", visit.id]);
    expect(stored.payments.map((record: Payment) => record.id)).toEqual([
      existingPayment.id,
      payment.id,
    ]);
    expect(stored.clinicOptions).toEqual({ unchanged: true });
  });

  it("leaves the old database unchanged when the single storage write fails", async () => {
    const original = JSON.stringify({ visits: [], payments: [existingPayment] });
    localStorage.setItem(storageKey, original);
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Storage full", "QuotaExceededError");
    });

    await expect(saveVisitAndPayments(visit, [payment])).rejects.toThrow("Storage full");
    expect(localStorage.getItem(storageKey)).toBe(original);
  });

  it("replays the same batch without duplicating payment IDs", async () => {
    localStorage.setItem(storageKey, JSON.stringify({ visits: [], payments: [existingPayment] }));

    await saveVisitAndPayments(visit, [payment]);
    await saveVisitAndPayments(visit, [payment]);

    const stored = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    expect(stored.visits).toHaveLength(1);
    expect(stored.payments.map((record: Payment) => record.id)).toEqual([
      existingPayment.id,
      payment.id,
    ]);
  });
});
