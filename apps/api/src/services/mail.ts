import nodemailer from "nodemailer";
import { env } from "../env.js";
import { logger } from "../logger.js";

/** Email over SMTP. Locally that is Mailpit (http://localhost:8025 shows what was sent). */
const transport = env.SMTP_URL ? nodemailer.createTransport(env.SMTP_URL) : null;
export const mailKind = transport ? "smtp" : "off";

export async function sendMail(m: { to: string; subject: string; text: string; html: string }) {
  if (!transport) {
    logger.info({ subject: m.subject }, "email skipped: SMTP_URL is not set");
    return false;
  }
  await transport.sendMail({ from: env.MAIL_FROM, ...m });
  return true;
}
