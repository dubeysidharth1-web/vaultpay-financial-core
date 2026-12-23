import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { runQuery } from '../db.js';
import { formatCurrency, formatDate } from '../utils/format.js';

let cachedTransporter = null;

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  if (config.smtp.isConfigured) {
    cachedTransporter = {
      mode: 'smtp',
      client: nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.secure,
        auth: {
          user: config.smtp.user,
          pass: config.smtp.pass,
        },
      }),
    };
  } else {
    // Safe zero-config local archive mode (JSON transport) so webhooks never fail
    // when SMTP credentials are not yet configured in local dev or CI tests.
    cachedTransporter = {
      mode: 'local_archive',
      client: nodemailer.createTransport({ jsonTransport: true }),
    };
  }

  return cachedTransporter;
}

function buildReceiptEmailHtml(invoice) {
  const amount = formatCurrency(invoice.amount_cents, invoice.currency);
  const paidDate = formatDate(invoice.paid_at || new Date().toISOString());
  const portalLink = `${config.frontendUrl}/invoices/${invoice.id}`;

  return `
  <!DOCTYPE html>
  <html lang="en">
  <body style="margin:0;padding:24px;background-color:#F7F8FA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0F172A;">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:10px;overflow:hidden;">
      <tr>
        <td style="background:#0B1F3A;padding:24px 32px;border-bottom:3px solid #B89146;">
          <h1 style="margin:0;font-size:18px;letter-spacing:1.2px;color:#FFFFFF;">NEXUS <span style="font-weight:400;color:#CBD5E1;">CORPORATE SERVICES</span></h1>
          <p style="margin:4px 0 0;font-size:12px;color:#94A3B8;">VaultPay Financial Core — Automated Receipt Dispatch</p>
        </td>
      </tr>
      <tr>
        <td style="padding:32px;">
          <div style="display:inline-block;padding:4px 10px;border-radius:4px;background:#ECFDF5;border:1px solid #059669;color:#059669;font-size:11px;font-weight:700;letter-spacing:0.6px;">
            PAYMENT CONFIRMED
          </div>
          <h2 style="margin:16px 0 8px;font-size:20px;color:#0F172A;">Thank you for your payment</h2>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#475569;">
            Dear ${invoice.client_name || invoice.client_company},<br/>
            We have received and cryptographically verified your payment for invoice <strong>${invoice.invoice_number}</strong>. Your official PDF receipt with a PAID stamp is attached to this email.
          </p>

          <table width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:16px;margin-bottom:24px;">
            <tr>
              <td style="padding:6px 0;font-size:13px;color:#64748B;">Invoice Number</td>
              <td style="padding:6px 0;font-size:13px;font-weight:600;color:#0F172A;text-align:right;font-family:monospace;">${invoice.invoice_number}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;font-size:13px;color:#64748B;">Engagement</td>
              <td style="padding:6px 0;font-size:13px;color:#0F172A;text-align:right;">${invoice.title}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;font-size:13px;color:#64748B;">Payment Date</td>
              <td style="padding:6px 0;font-size:13px;color:#0F172A;text-align:right;">${paidDate}</td>
            </tr>
            <tr>
              <td style="padding:6px 0;font-size:13px;color:#64748B;">Stripe Reference</td>
              <td style="padding:6px 0;font-size:12px;color:#475569;text-align:right;font-family:monospace;">${invoice.stripe_payment_intent_id || 'Verified'}</td>
            </tr>
            <tr>
              <td style="padding:12px 0 4px;border-top:1px solid #E2E8F0;font-size:14px;font-weight:700;color:#0B1F3A;">Amount Paid</td>
              <td style="padding:12px 0 4px;border-top:1px solid #E2E8F0;font-size:16px;font-weight:700;color:#059669;text-align:right;font-family:monospace;">${amount}</td>
            </tr>
          </table>

          <a href="${portalLink}" style="display:inline-block;background:#0B1F3A;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:600;padding:11px 22px;border-radius:6px;">
            View Receipt in Document Vault
          </a>
        </td>
      </tr>
      <tr>
        <td style="padding:18px 32px;background:#F8FAFC;border-top:1px solid #E2E8F0;font-size:11px;color:#64748B;">
          Nexus Corporate Services LLC • 350 Fifth Avenue, Suite 4800, New York, NY 10118<br/>
          Questions? Contact billing@nexuscorp.us
        </td>
      </tr>
    </table>
  </body>
  </html>`;
}

export async function sendPaymentReceiptEmail(invoice, pdfBuffer) {
  const { mode, client } = getTransporter();
  const amount = formatCurrency(invoice.amount_cents, invoice.currency);
  const subject = `Payment Receipt: ${invoice.invoice_number} (${amount}) — Nexus Corporate Services`;
  const recipient = invoice.client_email;
  const filename = `Nexus-Receipt-${invoice.invoice_number}.pdf`;

  const mailOptions = {
    from: config.smtp.from,
    to: recipient,
    subject,
    text: `Payment Confirmed for ${invoice.invoice_number} (${amount}). Stripe Reference: ${invoice.stripe_payment_intent_id || 'Verified'}. Your official PDF receipt is attached.`,
    html: buildReceiptEmailHtml(invoice),
    attachments: [
      {
        filename,
        content: pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
  };

  try {
    const info = await client.sendMail(mailOptions);
    let archivePath = null;

    if (mode === 'local_archive') {
      fs.mkdirSync(config.storage.emailArchiveDir, { recursive: true });
      archivePath = path.join(
        config.storage.emailArchiveDir,
        `${invoice.invoice_number}-${Date.now()}.json`
      );
      fs.writeFileSync(
        archivePath,
        JSON.stringify(
          {
            mode,
            messageId: info.messageId,
            from: config.smtp.from,
            to: recipient,
            subject,
            attachment: { filename, sizeBytes: pdfBuffer.length },
            sentAt: new Date().toISOString(),
          },
          null,
          2
        )
      );
    }

    runQuery(
      `INSERT INTO email_logs (invoice_id, recipient_email, subject, transport_mode, status, message_id, archive_path)
       VALUES (?, ?, ?, ?, 'sent', ?, ?)`,
      [invoice.id, recipient, subject, mode, info.messageId || null, archivePath]
    );

    console.log(
      `[EMAIL] Dispatched PDF receipt to ${recipient} | mode=${mode} | messageId=${info.messageId}`
    );

    return { ok: true, mode, messageId: info.messageId, archivePath };
  } catch (err) {
    runQuery(
      `INSERT INTO email_logs (invoice_id, recipient_email, subject, transport_mode, status, error_message)
       VALUES (?, ?, ?, ?, 'failed', ?)`,
      [invoice.id, recipient, subject, mode, err.message]
    );
    console.error(`[EMAIL] Failed to send receipt for ${invoice.invoice_number}:`, err.message);
    return { ok: false, mode, error: err.message };
  }
}
