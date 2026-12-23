import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import { config } from '../config.js';
import { formatCurrency, formatDate, safeParseJson } from '../utils/format.js';

const COLORS = {
  navy: '#0B1F3A',
  slate900: '#0F172A',
  slate600: '#475569',
  slate400: '#94A3B8',
  border: '#E2E8F0',
  surface: '#F8FAFC',
  emerald: '#059669',
  emeraldBg: '#ECFDF5',
  amber: '#B45309',
  amberBg: '#FFFBEB',
  brass: '#B89146',
};

function drawNexusLogo(doc, x, y) {
  // Outer shield badge
  doc.save();
  doc.roundedRect(x, y, 42, 42, 8).fill(COLORS.navy);
  // Subtle geometric N / vault mark in brass & white
  doc.lineWidth(2.6).lineCap('round').lineJoin('round');
  doc.strokeColor('#FFFFFF');
  doc.moveTo(x + 12, y + 30).lineTo(x + 12, y + 12).lineTo(x + 30, y + 30).lineTo(x + 30, y + 12).stroke();
  doc.strokeColor(COLORS.brass).lineWidth(1.4);
  doc.moveTo(x + 7, y + 36).lineTo(x + 35, y + 36).stroke();
  doc.restore();
}

function drawPaidStamp(doc, paidAt, paymentIntentId) {
  doc.save();
  doc.translate(455, 215);
  doc.rotate(-14);

  // Double-border authentic institutional PAID stamp
  doc.roundedRect(-78, -32, 156, 64, 6).lineWidth(2.8).strokeColor(COLORS.emerald).stroke();
  doc.roundedRect(-73, -27, 146, 54, 4).lineWidth(0.9).strokeColor(COLORS.emerald).stroke();

  doc
    .font('Helvetica-Bold')
    .fontSize(26)
    .fillColor(COLORS.emerald)
    .text('PAID', -70, -19, { width: 140, align: 'center', characterSpacing: 4 });

  const stampDate = paidAt ? formatDate(paidAt).toUpperCase() : 'VERIFIED';
  doc
    .font('Helvetica-Bold')
    .fontSize(7)
    .fillColor(COLORS.emerald)
    .text(`VERIFIED • ${stampDate}`, -70, 12, { width: 140, align: 'center' });

  if (paymentIntentId) {
    const shortRef = paymentIntentId.slice(0, 18);
    doc
      .font('Courier')
      .fontSize(6)
      .fillColor(COLORS.emerald)
      .text(shortRef, -70, 20, { width: 140, align: 'center' });
  }

  doc.restore();
}

function drawStatusBadge(doc, status, x, y) {
  const isPaid = status === 'Paid';
  const bg = isPaid ? COLORS.emeraldBg : COLORS.amberBg;
  const fg = isPaid ? COLORS.emerald : COLORS.amber;
  const label = isPaid ? 'SETTLED / PAID' : status.toUpperCase();

  doc.save();
  doc.roundedRect(x, y, 106, 22, 4).fill(bg);
  doc.roundedRect(x, y, 106, 22, 4).lineWidth(0.7).strokeColor(fg).stroke();
  doc
    .font('Helvetica-Bold')
    .fontSize(7.5)
    .fillColor(fg)
    .text(label, x, y + 7, { width: 106, align: 'center', characterSpacing: 0.7 });
  doc.restore();
}

/**
 * Dynamically generates a PDF buffer for an invoice or paid receipt.
 * Uses PDFKit pure vector rendering for crisp typography at any zoom level.
 */
export function generateInvoicePdfBuffer(invoice) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      margin: 48,
      info: {
        Title: `Nexus Corporate Services - ${invoice.status === 'Paid' ? 'Receipt' : 'Invoice'} ${invoice.invoice_number}`,
        Author: 'Nexus Corporate Services — VaultPay Financial Core',
        Subject: invoice.title,
        Creator: 'VaultPay Financial Core PDF Engine',
      },
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => {
      const buffer = Buffer.concat(chunks);
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      resolve({ buffer, sha256 });
    });

    const pageWidth = doc.page.width - 96; // 612 - 96 = 516
    const leftX = 48;
    const rightX = 48 + pageWidth;
    const isPaid = invoice.status === 'Paid';

    // Top accent bar
    doc.rect(0, 0, doc.page.width, 6).fill(COLORS.navy);
    doc.rect(0, 6, doc.page.width, 2).fill(COLORS.brass);

    // Header: Nexus logo + company info
    drawNexusLogo(doc, leftX, 46);
    doc
      .font('Helvetica-Bold')
      .fontSize(16)
      .fillColor(COLORS.navy)
      .text('NEXUS', leftX + 52, 48, { continued: true })
      .font('Helvetica')
      .fillColor(COLORS.slate600)
      .text(' CORPORATE SERVICES');

    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor(COLORS.slate600)
      .text('VaultPay Financial Core • B2B Advisory & Billing', leftX + 52, 68)
      .text('350 Fifth Avenue, Suite 4800, New York, NY 10118', leftX + 52, 80);

    // Right side document title
    doc
      .font('Helvetica-Bold')
      .fontSize(20)
      .fillColor(COLORS.slate900)
      .text(isPaid ? 'PAYMENT RECEIPT' : 'TAX INVOICE', leftX, 48, {
        width: pageWidth,
        align: 'right',
      });

    doc
      .font('Courier-Bold')
      .fontSize(10.5)
      .fillColor(COLORS.navy)
      .text(invoice.invoice_number, leftX, 74, {
        width: pageWidth,
        align: 'right',
      });

    drawStatusBadge(doc, invoice.status, rightX - 106, 94);

    // Divider
    doc.moveTo(leftX, 130).lineTo(rightX, 130).lineWidth(1).strokeColor(COLORS.border).stroke();

    // Billing metadata grid
    const metaTop = 148;
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor(COLORS.slate400)
      .text('BILLED TO', leftX, metaTop, { characterSpacing: 0.8 });

    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor(COLORS.slate900)
      .text(invoice.client_company || 'Valued Client', leftX, metaTop + 14);
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor(COLORS.slate600)
      .text(invoice.client_name || '', leftX, metaTop + 30)
      .text(invoice.client_email || '', leftX, metaTop + 44);
    if (invoice.client_address) {
      doc.text(invoice.client_address, leftX, metaTop + 58, { width: 240 });
    }

    // Invoice dates on right column
    const infoX = 330;
    const rows = [
      ['Issued Date', formatDate(invoice.issued_date)],
      ['Due Date', formatDate(invoice.due_date)],
      ...(isPaid ? [['Payment Date', formatDate(invoice.paid_at)]] : []),
      ['Currency', (invoice.currency || 'usd').toUpperCase()],
      ['Terms', isPaid ? 'Settled via Stripe' : 'Due Upon Receipt'],
    ];

    rows.forEach(([label, value], idx) => {
      const y = metaTop + idx * 17;
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLORS.slate600).text(label, infoX, y);
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(COLORS.slate900)
        .text(value, infoX, y, { width: rightX - infoX, align: 'right' });
    });

    // Engagement title card
    const engTop = 248;
    doc.roundedRect(leftX, engTop, pageWidth, 46, 5).fill(COLORS.surface);
    doc.roundedRect(leftX, engTop, pageWidth, 46, 5).lineWidth(0.75).strokeColor(COLORS.border).stroke();
    doc
      .font('Helvetica-Bold')
      .fontSize(7)
      .fillColor(COLORS.slate400)
      .text('ENGAGEMENT / CONTRACT REFERENCE', leftX + 14, engTop + 10, { characterSpacing: 0.7 });
    doc
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .fillColor(COLORS.navy)
      .text(invoice.title, leftX + 14, engTop + 22, { width: pageWidth - 28 });

    // Line items table
    let cursorY = 318;
    const colDesc = leftX + 12;
    const colQty = 335;
    const colUnit = 400;
    const colTotal = 478;

    doc.roundedRect(leftX, cursorY, pageWidth, 26, 3).fill(COLORS.navy);
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#FFFFFF');
    doc.text('DESCRIPTION', colDesc, cursorY + 9);
    doc.text('QTY', colQty, cursorY + 9, { width: 45, align: 'right' });
    doc.text('UNIT RATE', colUnit, cursorY + 9, { width: 70, align: 'right' });
    doc.text('AMOUNT', colTotal, cursorY + 9, { width: 76, align: 'right' });
    cursorY += 26;

    const lineItems = Array.isArray(invoice.line_items_json)
      ? invoice.line_items_json
      : safeParseJson(invoice.line_items_json, []);

    lineItems.forEach((item, index) => {
      const desc = String(item.description || 'Advisory Services');
      const qty = Number(item.quantity || 1);
      const unitCents = Number(item.unitPriceCents ?? Math.round((item.unitPrice || 0) * 100));
      const lineTotalCents = qty * unitCents;

      const textHeight = doc.heightOfString(desc, { width: 265 });
      const rowHeight = Math.max(28, textHeight + 14);

      if (index % 2 === 1) {
        doc.rect(leftX, cursorY, pageWidth, rowHeight).fill('#F8FAFC');
      }

      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor(COLORS.slate900)
        .text(desc, colDesc, cursorY + 9, { width: 265 });
      doc
        .font('Courier')
        .fontSize(8.5)
        .fillColor(COLORS.slate600)
        .text(String(qty), colQty, cursorY + 9, { width: 45, align: 'right' })
        .text(formatCurrency(unitCents, invoice.currency), colUnit, cursorY + 9, {
          width: 70,
          align: 'right',
        });
      doc
        .font('Courier-Bold')
        .fontSize(8.5)
        .fillColor(COLORS.slate900)
        .text(formatCurrency(lineTotalCents, invoice.currency), colTotal, cursorY + 9, {
          width: 76,
          align: 'right',
        });

      cursorY += rowHeight;
      doc
        .moveTo(leftX, cursorY)
        .lineTo(rightX, cursorY)
        .lineWidth(0.5)
        .strokeColor(COLORS.border)
        .stroke();
    });

    // Totals block
    cursorY += 18;
    const sumX = 355;
    const sumValX = 468;

    doc.font('Helvetica').fontSize(9).fillColor(COLORS.slate600).text('Subtotal', sumX, cursorY);
    doc
      .font('Courier')
      .fontSize(9)
      .fillColor(COLORS.slate900)
      .text(formatCurrency(invoice.subtotal_cents, invoice.currency), sumValX, cursorY, {
        width: 96,
        align: 'right',
      });

    cursorY += 18;
    doc.font('Helvetica').fontSize(9).fillColor(COLORS.slate600).text('Tax', sumX, cursorY);
    doc
      .font('Courier')
      .fontSize(9)
      .fillColor(COLORS.slate900)
      .text(formatCurrency(invoice.tax_cents || 0, invoice.currency), sumValX, cursorY, {
        width: 96,
        align: 'right',
      });

    cursorY += 20;
    doc.roundedRect(sumX - 10, cursorY - 6, rightX - sumX + 10, 32, 4).fill(COLORS.navy);
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor('#FFFFFF')
      .text(isPaid ? 'TOTAL PAID' : 'AMOUNT DUE', sumX, cursorY + 5);
    doc
      .font('Courier-Bold')
      .fontSize(12)
      .fillColor('#FFFFFF')
      .text(formatCurrency(invoice.amount_cents, invoice.currency), sumValX - 12, cursorY + 4, {
        width: 108,
        align: 'right',
      });

    cursorY += 46;

    // Stripe settlement verification block (when paid)
    if (isPaid) {
      doc.roundedRect(leftX, cursorY, pageWidth, 64, 5).fill(COLORS.emeraldBg);
      doc.roundedRect(leftX, cursorY, pageWidth, 64, 5).lineWidth(0.8).strokeColor(COLORS.emerald).stroke();

      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(COLORS.emerald)
        .text('CRYPTOGRAPHICALLY VERIFIED SETTLEMENT', leftX + 14, cursorY + 11, {
          characterSpacing: 0.6,
        });
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(COLORS.slate900)
        .text(
          'Payment confirmed server-to-server via signed Stripe Webhook (HMAC-SHA256 verified).',
          leftX + 14,
          cursorY + 26
        );
      doc
        .font('Courier')
        .fontSize(7.5)
        .fillColor(COLORS.slate600)
        .text(
          `Payment Intent: ${invoice.stripe_payment_intent_id || 'N/A'}   |   Session: ${invoice.stripe_session_id || 'N/A'}`,
          leftX + 14,
          cursorY + 43,
          { width: pageWidth - 28 }
        );
      cursorY += 82;
    } else if (invoice.notes) {
      doc
        .font('Helvetica-Bold')
        .fontSize(7.5)
        .fillColor(COLORS.slate400)
        .text('NOTES & PAYMENT INSTRUCTIONS', leftX, cursorY + 4, { characterSpacing: 0.7 });
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor(COLORS.slate600)
        .text(invoice.notes, leftX, cursorY + 18, { width: pageWidth });
      cursorY += 54;
    }

    // Stamp overlay for paid receipts
    if (isPaid) {
      drawPaidStamp(doc, invoice.paid_at, invoice.stripe_payment_intent_id);
    }

    // Footer
    const footerY = doc.page.height - 62;
    doc.moveTo(leftX, footerY - 10).lineTo(rightX, footerY - 10).lineWidth(0.75).strokeColor(COLORS.border).stroke();
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor(COLORS.navy)
      .text('Nexus Corporate Services LLC', leftX, footerY, { continued: true })
      .font('Helvetica')
      .fillColor(COLORS.slate600)
      .text('  •  billing@nexuscorp.us  •  Secured by VaultPay Financial Core');
    doc
      .font('Helvetica')
      .fontSize(7)
      .fillColor(COLORS.slate400)
      .text(
        'This document is digitally generated by VaultPay Zero-Trust Financial Core. Unauthorized alteration invalidates verification.',
        leftX,
        footerY + 13
      );

    doc.end();
  });
}

/**
 * Generates and persists a paid PDF receipt to disk.
 * Returns { filePath, sizeBytes, sha256, buffer }.
 */
export async function savePaidReceiptPdf(invoice) {
  fs.mkdirSync(config.storage.receiptsDir, { recursive: true });
  const { buffer, sha256 } = await generateInvoicePdfBuffer(invoice);
  const safeName = invoice.invoice_number.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filePath = path.join(config.storage.receiptsDir, `${safeName}-receipt.pdf`);
  fs.writeFileSync(filePath, buffer);
  console.log(
    `[PDF] Generated paid receipt for ${invoice.invoice_number} (${(buffer.length / 1024).toFixed(1)} KB, sha256=${sha256.slice(0, 12)}...) -> ${filePath}`
  );
  return {
    filePath,
    sizeBytes: buffer.length,
    sha256,
    buffer,
  };
}
