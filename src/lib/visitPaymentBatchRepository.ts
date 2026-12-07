"use client";

import { saveVisitAndPayments as persistVisitAndPayments } from "./localDb";
import { getPayments } from "./paymentsRepository";
import { getProfileState } from "./profileRepository";
import { getVisits } from "./visitsRepository";
import type { NewPaymentInput } from "./paymentsRepository";
import type { NewVisitInput } from "./visitsRepository";
import type { Payment, Visit } from "./types";

export type VisitPaymentInput = Omit<NewPaymentInput, "patientId" | "visitId">;

export type PreparedVisitPaymentBatch = {
  visit: Visit;
  payments: Payment[];
};

function createRecordId(prefix: string, batchId: string, suffix = ""): string {
  return `${prefix}-${batchId}${suffix}`;
}

/** Prepare stable record IDs once so a failed batch can be retried idempotently. */
export async function prepareVisitPaymentBatch(
  visitInput: NewVisitInput,
  paymentInputs: VisitPaymentInput[],
  batchId: string,
): Promise<PreparedVisitPaymentBatch> {
  await Promise.all([getVisits(), getPayments()]);
  const { profiles, activeId } = await getProfileState();
  const activeDoctor = profiles.find((profile) => profile.id === activeId);
  const visit: Visit = {
    ...visitInput,
    id: createRecordId("visit", batchId),
    ...(activeDoctor
      ? { doctorId: activeDoctor.id, doctorName: activeDoctor.name }
      : {}),
  };
  const payments = paymentInputs.map((input, index) => ({
    ...input,
    id: createRecordId("payment", batchId, `-${index + 1}`),
    patientId: visit.patientId,
    visitId: visit.id,
    ...(activeDoctor
      ? { doctorId: activeDoctor.id, doctorName: activeDoctor.name }
      : {}),
  }));

  return { visit, payments };
}

export async function saveVisitPaymentBatch(
  batch: PreparedVisitPaymentBatch,
): Promise<void> {
  await persistVisitAndPayments(batch.visit, batch.payments);
}
