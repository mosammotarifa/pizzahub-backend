import { env } from "../config/env.js";

interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Sends a transactional email via Resend when configured, or logs to console in local dev.
 */
export const sendTransactionalEmail = async (
  params: SendEmailParams,
): Promise<void> => {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    if (env.NODE_ENV !== "production") {
      console.info(
        `[Email Preview] To: ${params.to} | Subject: ${params.subject}\n${params.text}`,
      );
    } else {
      console.warn(
        `Email skipped for ${params.to}: RESEND_API_KEY or EMAIL_FROM is not configured.`,
      );
    }
    return;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(
      `Failed to send email (${response.status}): ${body || response.statusText}`,
    );
  }
};
