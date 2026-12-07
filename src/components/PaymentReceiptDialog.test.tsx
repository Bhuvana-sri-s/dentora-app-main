import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PaymentReceiptDialog from "./PaymentReceiptDialog";
import { createPaymentReceiptPdf, type PaymentReceiptData } from "../lib/paymentReceiptPdf";

vi.mock("../lib/paymentReceiptPdf", () => ({
  createPaymentReceiptPdf: vi.fn(),
}));

const data: PaymentReceiptData = {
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
  ],
  patientBalance: 400,
};

describe("PaymentReceiptDialog", () => {
  beforeEach(() => {
    vi.mocked(createPaymentReceiptPdf)
      .mockRejectedValueOnce(new Error("PDF engine unavailable"))
      .mockResolvedValueOnce(new Blob(["pdf"], { type: "application/pdf" }));
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:receipt"),
      revokeObjectURL: vi.fn(),
    });
  });

  it("reports PDF failure and retries generation without invoking payment saving", async () => {
    render(<PaymentReceiptDialog data={data} onClose={vi.fn()} />);

    expect(screen.getByText("DENTAL SERVICES RECEIPT")).toBeTruthy();
    expect(screen.getByText("RCP-payment-1")).toBeTruthy();
    expect(screen.getByText("Patient Address")).toBeTruthy();
    expect(screen.getByText("+91 9876543210")).toBeTruthy();
    expect(screen.getAllByText("Description of Services")).toHaveLength(2);
    expect(screen.getByText("Payment Method")).toBeTruthy();
    expect(screen.getByText("Cash - 18/11/2026 - ₹100")).toBeTruthy();
    expect(screen.getByText("Discount")).toBeTruthy();
    expect(screen.getByText("TAX / VAT")).toBeTruthy();
    expect(screen.getByText("Have a Nice Day!")).toBeTruthy();

    expect(await screen.findByText(/Payment saved, but PDF generation failed/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry PDF" }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Download PDF" }).hasAttribute("disabled")).toBe(false),
    );
    expect(createPaymentReceiptPdf).toHaveBeenCalledTimes(2);
  });
});
