"use client";

import { useEffect, useState } from "react";
import { Download, Printer, RotateCw, X } from "lucide-react";
import { formatCurrency, formatDate } from "../lib/format";
import { createPaymentReceiptPdf, type PaymentReceiptData } from "../lib/paymentReceiptPdf";
import styles from "./PaymentReceiptDialog.module.css";

export default function PaymentReceiptDialog({
  data,
  saveWarning,
  onClose,
}: {
  data: PaymentReceiptData;
  saveWarning?: string;
  onClose: () => void;
}) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfError, setPdfError] = useState("");
  const [isGenerating, setIsGenerating] = useState(true);
  const [retryNumber, setRetryNumber] = useState(0);
  const visitTotal = data.visit.treatments.reduce(
    (total, treatment) => total + treatment.price,
    0,
  );
  const amountPaid = data.payments.reduce((total, payment) => total + payment.amount, 0);
  const visitBalance = visitTotal - amountPaid;
  const balanceLabel = visitBalance < 0 ? "Visit credit" : "Balance due";
  const receiptDate = data.payments[0]?.date || data.visit.date;
  const receiptNumber = `RCP-${data.payments[0]?.id ?? data.visit.id}`;
  const remarks = [
    ...(data.visit.notes ? [data.visit.notes] : []),
    ...data.payments.flatMap((payment) =>
      payment.reference ? [`Reference: ${payment.reference}`] : [],
    ),
  ];

  useEffect(() => {
    let active = true;
    let generatedUrl: string | null = null;

    createPaymentReceiptPdf(data)
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        if (active) {
          generatedUrl = url;
          setPdfUrl(url);
        } else {
          URL.revokeObjectURL(url);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setPdfError(
            cause instanceof Error ? cause.message : "The receipt PDF could not be generated.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setIsGenerating(false);
        }
      });

    return () => {
      active = false;
      if (generatedUrl) {
        URL.revokeObjectURL(generatedUrl);
      }
    };
  }, [data, retryNumber]);

  function downloadPdf() {
    if (!pdfUrl) {
      return;
    }
    const anchor = document.createElement("a");
    anchor.href = pdfUrl;
    anchor.download = `dentora-receipt-${data.visit.id}.pdf`;
    anchor.click();
  }

  function retryPdfGeneration() {
    setIsGenerating(true);
    setPdfUrl(null);
    setPdfError("");
    setRetryNumber((value) => value + 1);
  }

  return (
    <div
      className={styles.overlay}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="receipt-title">
        <header className={styles.header}>
          <div>
            <h2 id="receipt-title">Payment receipt</h2>
            <p>Saved successfully for {data.patient.name}</p>
          </div>
          <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Close receipt">
            <X size={18} />
          </button>
        </header>

        <article className={styles.receipt}>
          <header className={styles.receiptHeader}>
            <div className={styles.logo} aria-label="Dental clinic logo">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2.8c-3.7 0-6.1 2-6.1 5.2 0 2.2 1.1 3.8 2 6.1.8 2.2 1.1 6.1 2.6 6.1 1.1 0 1.2-4.1 2.7-4.1s1.6 4.1 2.7 4.1c1.5 0 1.8-3.9 2.6-6.1.9-2.3 2-3.9 2-6.1 0-3.2-2.4-5.2-6.1-5.2-1 0-1.6.3-2.2.3s-1.2-.3-2.2-.3Z" />
                <path d="M12 6.2v5.2M9.4 8.8h5.2" />
              </svg>
            </div>
            <div className={styles.receiptTitle}>
              <h1>DENTAL SERVICES RECEIPT</h1>
              <p>Receipt No. <strong>{receiptNumber}</strong></p>
              <p>Date: <strong>{formatDate(receiptDate)}</strong></p>
            </div>
            <div className={styles.clinicDetails}>
              <strong>Dentora</strong>
            </div>
          </header>

          <section className={styles.receiptSection} aria-labelledby="patient-heading">
            <h2 id="patient-heading" className={styles.sectionHeading}>Patient Information</h2>
            <div className={styles.patientGrid}>
              <div>
                <span>Patient Name</span>
                <strong>{data.patient.name}</strong>
              </div>
              <div>
                <span>Patient Address</span>
                <strong>{data.patient.address || "Not provided"}</strong>
              </div>
              <div>
                <span>Patient Phone Number</span>
                <strong>{data.patient.phone || "Not provided"}</strong>
              </div>
            </div>
          </section>

          <section className={styles.receiptSection} aria-labelledby="services-heading">
            <h2 id="services-heading" className={styles.sectionHeading}>Description of Services</h2>
            <table className={styles.servicesTable}>
              <thead>
                <tr>
                  <th scope="col">Description of Services</th>
                  <th scope="col">Total</th>
                </tr>
              </thead>
              <tbody>
                {data.visit.treatments.map((treatment, index) => (
                  <tr key={`${treatment.name}-${index}`}>
                    <td>{treatment.name}</td>
                    <td>{formatCurrency(treatment.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className={styles.receiptSection} aria-labelledby="payment-heading">
            <h2 id="payment-heading" className={styles.sectionHeading}>Payment Details</h2>
            <div className={styles.paymentDetails}>
              <div className={styles.paymentDetail}>
                <strong>Payment Method</strong>
                <div className={styles.paymentMethodList}>
                  {data.payments.length > 0
                    ? data.payments.map((payment) => (
                        <span key={payment.id}>
                          {payment.method} - {formatDate(payment.date)} - {formatCurrency(payment.amount)}
                        </span>
                      ))
                    : <span>—</span>}
                </div>
              </div>
              <div className={styles.paymentDetail}>
                <strong>Remarks</strong>
                <span>{remarks.length > 0 ? remarks.join(" | ") : "—"}</span>
              </div>
            </div>
          </section>

          <div className={styles.summaryWrap}>
            <table className={styles.summaryTable}>
              <tbody>
                <tr><th scope="row">Subtotal</th><td>{formatCurrency(visitTotal)}</td></tr>
                <tr><th scope="row">Discount</th><td>{formatCurrency(0)}</td></tr>
                <tr><th scope="row">TAX / VAT</th><td>{formatCurrency(0)}</td></tr>
                <tr className={styles.summaryTotal}>
                  <th scope="row">Total Amount Due</th>
                  <td>{formatCurrency(visitTotal)}</td>
                </tr>
                <tr><th scope="row">Amount Paid</th><td>{formatCurrency(amountPaid)}</td></tr>
                <tr className={styles.balanceRow}>
                  <th scope="row">{balanceLabel}</th>
                  <td>{formatCurrency(visitBalance)}</td>
                </tr>
                {data.patientBalance !== undefined ? (
                  <tr>
                    <th scope="row">
                      {data.patientBalance < 0 ? "Patient credit balance" : "Patient outstanding balance"}
                    </th>
                    <td>{formatCurrency(data.patientBalance)}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <footer className={styles.receiptFooter}>
            <strong>Have a Nice Day!</strong>
            <span>Thank you for choosing Dentora for your dental care.</span>
          </footer>
        </article>

        {saveWarning ? <p className={styles.warning} role="status">{saveWarning}</p> : null}
        {pdfError ? (
          <div className={styles.error} role="alert">
            <span>Payment saved, but PDF generation failed: {pdfError}</span>
            <button type="button" className={styles.retryButton} onClick={retryPdfGeneration}>
              <RotateCw size={15} /> Retry PDF
            </button>
          </div>
        ) : null}

        <footer className={styles.actions}>
          <button type="button" className={styles.secondaryButton} onClick={() => window.print()}>
            <Printer size={16} /> Print
          </button>
          <button type="button" className={styles.primaryButton} onClick={downloadPdf} disabled={!pdfUrl || isGenerating}>
            <Download size={16} /> {isGenerating ? "Preparing PDF..." : "Download PDF"}
          </button>
        </footer>
      </section>
    </div>
  );
}
