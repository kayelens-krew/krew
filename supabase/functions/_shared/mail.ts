// Account emails over SMTP, as in KOVA: a Gmail account with an App password in the
// cloud, the local stack's Mailpit when developing. Supabase Auth's own mailer isn't
// used: its free sender only reaches the project's team members.
//
// Secrets (supabase secrets set …): SMTP_HOST, SMTP_PORT (465 = TLS from the start;
// Supabase blocks 25 and 587), SMTP_USER, SMTP_PASS, MAIL_FROM (optional) and APP_URL,
// the site address every emailed link starts with.
import nodemailer from "npm:nodemailer@6.9.16";

export type Mail = { to: string; subject: string; text: string; html: string };

/** The name shown next to the sender address in the inbox. */
export const SENDER_NAME = "KREW · Kayelen's Construction";

let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;

function smtp() {
  const host = Deno.env.get("SMTP_HOST");
  if (!host) return undefined;
  if (!transporter) {
    const port = Number(Deno.env.get("SMTP_PORT") || 465);
    const user = Deno.env.get("SMTP_USER");
    transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: user ? { user, pass: Deno.env.get("SMTP_PASS") } : undefined,
    });
  }
  return transporter;
}

/** True when emails can be sent (SMTP_HOST and APP_URL are both set). */
export const mailReady = () => Boolean(Deno.env.get("SMTP_HOST") && Deno.env.get("APP_URL"));

export async function sendMail(mail: Mail) {
  const t = smtp();
  if (!t) throw new Error("SMTP_HOST is not set; KREW can't send email.");
  const from = Deno.env.get("MAIL_FROM") || Deno.env.get("SMTP_USER") || "";
  await t.sendMail({ from: from.includes("<") ? from : { name: SENDER_NAME, address: from }, ...mail });
}

/**
 * An absolute link into KREW for an email. Always built from APP_URL, never from the
 * request, so nobody can make KREW email a link to another site.
 */
export function appUrl(path: string) {
  const base = Deno.env.get("APP_URL");
  if (!base) throw new Error("APP_URL is not set; KREW can't build email links.");
  return new URL(path, base).toString();
}
