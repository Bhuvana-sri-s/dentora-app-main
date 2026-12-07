"use client";

import type { Patient, Payment, Visit } from "./types";

export type PaymentReceiptData = {
  patient: Patient;
  visit: Visit;
  payments: Payment[];
  patientBalance?: number;
};

function formatReceiptAmount(amount: number): string {
  return `INR ${Math.abs(amount).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  })}`;
}

function formatReceiptDate(value: string): string {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(date);
}

export async function createPaymentReceiptPdf(
  data: PaymentReceiptData,
): Promise<Blob> {
  if (typeof window === "undefined") {
    throw new TypeError("Payment receipts can only be generated in the app window.");
  }

  const { jsPDF } = await import("jspdf");
  const document = new jsPDF({ format: "a4", unit: "mm" });
  const pageWidth = 210;
  const pageHeight = 297;
  const left = 14;
  const contentWidth = pageWidth - left * 2;
  const right = left + contentWidth;
  const bottom = pageHeight - 16;
  const columnGap = 2;
  const visitTotal = data.visit.treatments.reduce(
    (total, treatment) => total + treatment.price,
    0,
  );
  const amountPaid = data.payments.reduce((total, payment) => total + payment.amount, 0);
  const visitBalance = visitTotal - amountPaid;
  const receiptDate = data.payments[0]?.date || data.visit.date;
  const receiptNumber = `RCP-${data.payments[0]?.id ?? data.visit.id}`;
  let y = 16;

  function drawContinuationHeader() {
    document.setFont("helvetica", "bold");
    document.setFontSize(10);
    document.text("DENTAL SERVICES RECEIPT - continued", left, y);
    y += 4;
    document.setDrawColor(35, 35, 35);
    document.setLineWidth(0.25);
    document.line(left, y, right, y);
    y += 7;
  }

  function ensureRoom(height: number) {
    if (y + height > bottom) {
      document.addPage();
      y = 15;
      drawContinuationHeader();
    }
  }

  function drawSectionHeading(title: string) {
    ensureRoom(9);
    document.setDrawColor(35, 35, 35);
    document.setFillColor(242, 235, 216);
    document.setLineWidth(0.25);
    document.rect(left, y, contentWidth, 8, "FD");
    document.setFont("helvetica", "bold");
    document.setFontSize(9);
    document.setTextColor(32, 32, 32);
    document.text(title.toUpperCase(), left + 3, y + 5.3);
    y += 8;
  }

  function drawServiceTableHeader() {
    document.setDrawColor(35, 35, 35);
    document.setFillColor(242, 235, 216);
    document.setLineWidth(0.25);
    document.rect(left, y, contentWidth, 8, "FD");
    document.line(right - 43, y, right - 43, y + 8);
    document.setFont("helvetica", "bold");
    document.setFontSize(8.5);
    document.text("Description of Services", left + 3, y + 5.3);
    document.text("Total", right - 3, y + 5.3, { align: "right" });
    y += 8;
  }

  document.setDrawColor(35, 35, 35);
  document.setTextColor(32, 32, 32);
  document.setLineWidth(0.3);
  document.circle(left + 8, y + 8, 7);
  document.setFont("helvetica", "bold");
  document.setFontSize(10);
  document.text("D", left + 8, y + 11.5, { align: "center" });
  document.setFontSize(16);
  document.text("DENTAL SERVICES RECEIPT", pageWidth / 2, y + 7, { align: "center" });
  document.setFontSize(12);
  document.text("DENTORA", right, y + 7, { align: "right" });
  y += 20;
  document.setDrawColor(35, 35, 35);
  document.setLineWidth(0.25);
  document.line(left, y, right, y);
  y += 7;

  document.setFont("helvetica", "normal");
  document.setFontSize(9);
  document.text(`Receipt No.: ${receiptNumber}`, left, y);
  document.text(`Date: ${formatReceiptDate(receiptDate)}`, right, y, { align: "right" });
  y += 7;

  drawSectionHeading("Patient Information");
  const patientFields = [
    { label: "Patient Name", value: data.patient.name },
    { label: "Patient Address", value: data.patient.address || "Not provided" },
    { label: "Patient Phone Number", value: data.patient.phone || "Not provided" },
  ];
  const patientColumnWidth = contentWidth / patientFields.length;
  const patientLines = patientFields.map((field) =>
    document.splitTextToSize(field.value, patientColumnWidth - 6) as string[],
  );
  const patientRowHeight = Math.max(16, 11 + Math.max(...patientLines.map((lines) => lines.length)) * 4);
  ensureRoom(patientRowHeight);
  document.setDrawColor(35, 35, 35);
  document.rect(left, y, contentWidth, patientRowHeight);
  patientFields.forEach((field, index) => {
    const x = left + index * patientColumnWidth;
    if (index > 0) {
      document.line(x, y, x, y + patientRowHeight);
    }
    document.setFont("helvetica", "bold");
    document.setFontSize(7);
    document.text(field.label.toUpperCase(), x + 3, y + 4.5);
    document.setFont("helvetica", "normal");
    document.setFontSize(8);
    document.text(patientLines[index], x + 3, y + 9.5, {
      maxWidth: patientColumnWidth - 6,
    });
  });
  y += patientRowHeight;
  y += columnGap;

  drawSectionHeading("Description of Services");
  drawServiceTableHeader();
  for (const treatment of data.visit.treatments) {
    const descriptionLines = document.splitTextToSize(treatment.name, contentWidth - 52) as string[];
    const rowHeight = Math.max(8, descriptionLines.length * 4.5 + 3);
    if (y + rowHeight > bottom) {
      document.addPage();
      y = 15;
      drawContinuationHeader();
      drawSectionHeading("Description of Services - continued");
      drawServiceTableHeader();
    }
    document.setDrawColor(35, 35, 35);
    document.setLineWidth(0.25);
    document.rect(left, y, contentWidth, rowHeight);
    document.line(right - 43, y, right - 43, y + rowHeight);
    document.setFont("helvetica", "normal");
    document.setFontSize(8.5);
    document.text(descriptionLines, left + 3, y + 5.4);
    document.text(formatReceiptAmount(treatment.price), right - 3, y + 5.4, {
      align: "right",
    });
    y += rowHeight;
  }

  y += 5;
  drawSectionHeading("Payment Details");
  const paymentMethods = data.payments.map(
    (payment) =>
      `${payment.method} - ${formatReceiptDate(payment.date)} - ${formatReceiptAmount(payment.amount)}`,
  );
  const remarks = [
    ...(data.visit.notes ? [data.visit.notes] : []),
    ...data.payments.flatMap((payment) =>
      payment.reference ? [`Reference: ${payment.reference}`] : [],
    ),
  ];
  const detailRows = [
    { label: "Payment Method", value: paymentMethods.length ? paymentMethods.join("\n") : "-" },
    { label: "Remarks", value: remarks.length ? remarks.join(" | ") : "-" },
  ];
  for (const row of detailRows) {
    const valueLines = document.splitTextToSize(row.value, contentWidth - 48) as string[];
    const rowHeight = Math.max(8, valueLines.length * 4.5 + 3);
    ensureRoom(rowHeight);
    document.setDrawColor(35, 35, 35);
    document.setLineWidth(0.25);
    document.rect(left, y, contentWidth, rowHeight);
    document.line(left + 43, y, left + 43, y + rowHeight);
    document.setFont("helvetica", "bold");
    document.setFontSize(8.5);
    document.text(row.label, left + 3, y + 5.4);
    document.setFont("helvetica", "normal");
    document.text(valueLines, left + 46, y + 5.4);
    y += rowHeight;
  }

  y += 8;
  const summaryRows = [
    { label: "Subtotal", amount: visitTotal },
    { label: "Discount", amount: 0 },
    { label: "TAX / VAT", amount: 0 },
    { label: "Total Amount Due", amount: visitTotal, emphasis: true },
    { label: "Amount Paid", amount: amountPaid },
    { label: visitBalance < 0 ? "Visit credit" : "Balance due", amount: visitBalance, emphasis: true },
    ...(data.patientBalance !== undefined
      ? [{
          label: data.patientBalance < 0 ? "Patient credit balance" : "Patient outstanding balance",
          amount: data.patientBalance,
        }]
      : []),
  ];
  const summaryWidth = 82;
  const summaryX = right - summaryWidth;
  ensureRoom(summaryRows.length * 7 + 24);
  for (const row of summaryRows) {
    document.setDrawColor(120, 120, 120);
    document.setLineWidth(0.2);
    document.rect(summaryX, y, summaryWidth, 7);
    document.setFont("helvetica", row.emphasis ? "bold" : "normal");
    document.setFontSize(8.5);
    document.text(row.label, summaryX + 3, y + 4.8, {
      maxWidth: summaryWidth - 30,
    });
    document.text(formatReceiptAmount(row.amount), right - 3, y + 4.8, {
      align: "right",
    });
    y += 7;
  }

  y += 13;
  document.setDrawColor(35, 35, 35);
  document.setLineWidth(0.25);
  document.line(left, y, right, y);
  y += 8;
  document.setFont("helvetica", "bold");
  document.setFontSize(11);
  document.text("Have a Nice Day!", pageWidth / 2, y, { align: "center" });
  y += 5;
  document.setFont("helvetica", "normal");
  document.setFontSize(8.5);
  document.text("Thank you for choosing Dentora for your dental care.", pageWidth / 2, y, {
    align: "center",
  });

  return document.output("blob");
}
