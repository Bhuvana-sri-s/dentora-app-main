import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AddVisitModal from "./AddVisitModal";
import type { Patient, Payment, Visit } from "../../../lib/types";
import type { PreparedVisitPaymentBatch } from "../../../lib/visitPaymentBatchRepository";

const mocks = vi.hoisted(() => ({
  getProfileState: vi.fn(),
  recalculatePatientVisitSummary: vi.fn(),
  prepareVisitPaymentBatch: vi.fn(),
  saveVisitPaymentBatch: vi.fn(),
  addVisitType: vi.fn(),
  onCreated: vi.fn(),
}));

vi.mock("../../../lib/profileRepository", () => ({
  getProfileState: mocks.getProfileState,
}));
vi.mock("../../../lib/patientsRepository", () => ({
  recalculatePatientVisitSummary: mocks.recalculatePatientVisitSummary,
}));
vi.mock("../../../lib/visitPaymentBatchRepository", () => ({
  prepareVisitPaymentBatch: mocks.prepareVisitPaymentBatch,
  saveVisitPaymentBatch: mocks.saveVisitPaymentBatch,
}));
vi.mock("../../../components/ClinicOptionsProvider", () => ({
  useClinicOptions: () => ({
    options: { visitTypes: ["Consultation"], paymentMethods: ["Cash", "UPI"] },
    addVisitType: mocks.addVisitType,
  }),
}));

const patient: Patient = {
  id: "patient-1",
  name: "Asha Patel",
  initials: "AP",
  phone: "+91 9876543210",
  email: "",
  balance: 0,
  visits: [],
};

const visit: Visit = {
  id: "visit-batch-1",
  patientId: patient.id,
  date: "2026-11-18",
  type: ["Consultation"],
  status: "Partial",
  treatments: [{ name: "Consultation", price: 500 }],
};

const payments: Payment[] = [
  {
    id: "payment-batch-1-1",
    patientId: patient.id,
    visitId: visit.id,
    method: "Cash",
    amount: 100,
    date: visit.date,
  },
  {
    id: "payment-batch-1-2",
    patientId: patient.id,
    visitId: visit.id,
    method: "UPI",
    amount: 200,
    date: visit.date,
  },
];

const preparedBatch: PreparedVisitPaymentBatch = { visit, payments };

function fillVisitAndTwoPayments() {
  const { container } = render(
    <AddVisitModal patient={patient} onClose={vi.fn()} onCreated={mocks.onCreated} />,
  );
  fireEvent.change(screen.getByPlaceholderText("Treatment name"), {
    target: { value: "Consultation" },
  });
  fireEvent.change(screen.getByPlaceholderText("Price"), { target: { value: "500" } });
  const dates = container.querySelectorAll<HTMLInputElement>('input[type="date"]');
  fireEvent.change(dates[0], { target: { value: visit.date } });
  fireEvent.click(screen.getByRole("button", { name: "Add Payment" }));
  fireEvent.click(screen.getByRole("button", { name: "Add Payment" }));
  const amounts = screen.getAllByPlaceholderText("Amount");
  fireEvent.change(amounts[0], { target: { value: "100" } });
  fireEvent.change(amounts[1], { target: { value: "200" } });
  const methodSelects = screen.getAllByRole("combobox").slice(-2);
  fireEvent.change(methodSelects[0], { target: { value: "Cash" } });
  fireEvent.change(methodSelects[1], { target: { value: "UPI" } });
  return container;
}

describe("AddVisitModal payment batch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getProfileState.mockResolvedValue({ profiles: [], activeId: null });
    mocks.prepareVisitPaymentBatch.mockResolvedValue(preparedBatch);
    mocks.saveVisitPaymentBatch.mockResolvedValue(undefined);
    mocks.recalculatePatientVisitSummary.mockResolvedValue({ ...patient, balance: 200 });
    mocks.onCreated = vi.fn();
  });

  it("saves a visit with all payment rows before handing off the receipt data", async () => {
    fillVisitAndTwoPayments();
    fireEvent.click(screen.getByRole("button", { name: "Save Visit" }));

    await waitFor(() => expect(mocks.onCreated).toHaveBeenCalledOnce());
    expect(mocks.prepareVisitPaymentBatch).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: patient.id, date: visit.date }),
      [
        { method: "Cash", reference: undefined, amount: 100, date: visit.date },
        { method: "UPI", reference: undefined, amount: 200, date: visit.date },
      ],
      expect.any(String),
    );
    expect(mocks.saveVisitPaymentBatch).toHaveBeenCalledWith(preparedBatch);
    expect(mocks.saveVisitPaymentBatch.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.onCreated.mock.invocationCallOrder[0],
    );
    expect(mocks.onCreated).toHaveBeenCalledWith(
      expect.objectContaining({ visits: [visit] }),
      visit,
      payments,
      undefined,
    );
  });

  it("does not hand off a failed save and retries the same prepared IDs", async () => {
    fillVisitAndTwoPayments();
    mocks.saveVisitPaymentBatch
      .mockRejectedValueOnce(new Error("Disk unavailable"))
      .mockResolvedValueOnce(undefined);

    fireEvent.click(screen.getByRole("button", { name: "Save Visit" }));
    expect(await screen.findByText("Disk unavailable")).toBeTruthy();
    expect(mocks.onCreated).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Retry Save" }));
    await waitFor(() => expect(mocks.onCreated).toHaveBeenCalledOnce());
    expect(mocks.prepareVisitPaymentBatch).toHaveBeenCalledOnce();
    expect(mocks.saveVisitPaymentBatch).toHaveBeenCalledTimes(2);
    expect(mocks.saveVisitPaymentBatch.mock.calls[0][0]).toBe(
      mocks.saveVisitPaymentBatch.mock.calls[1][0],
    );
  });
});
