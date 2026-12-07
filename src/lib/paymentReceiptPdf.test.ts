import { describe, expect, it } from "vitest";
import { createPaymentReceiptPdf } from "./paymentReceiptPdf";
import type { PaymentReceiptData } from "./paymentReceiptPdf";

const receipt: PaymentReceiptData = {
  patient: {
    id: "patient-1",
    name: "Asha Patel",
    initials: "AP",
    phone: "+91 9876543210",
    email: "",
    balance: 200,
  },
  visit: {
    id: "visit-1",
    patientId: "patient-1",
    date: "2026-11-18",
    type: ["Consultation"],
    status: "Partial",
    treatments: [{ name: "Consultation", price: 500 }],
  },
  payments: [
    {
      id: "payment-1",
      patientId: "patient-1",
      visitId: "visit-1",
      method: "Cash",
      amount: 100,
      date: "2026-11-18",
    },
    {
      id: "payment-2",
      patientId: "patient-1",
      visitId: "visit-1",
      method: "UPI",
      amount: 200,
      date: "2026-11-18",
    },
  ],
  patientBalance: 200,
};

describe("payment receipt PDF", () => {
  it("generates a non-empty PDF for a payment batch", async () => {
    const blob = await createPaymentReceiptPdf(receipt);
    const pdfText = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });

    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBeGreaterThan(0);
    expect(pdfText).toContain("DENTAL SERVICES RECEIPT");
    expect(pdfText).toContain("PATIENT ADDRESS");
    expect(pdfText).toContain("UPI - 18 Nov 2026 - INR 200");
    expect(pdfText).toContain("Total Amount Due");
    expect(pdfText).toContain("Have a Nice Day!");
  });
});
