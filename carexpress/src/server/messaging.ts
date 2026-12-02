import { db } from "./db";
import { env } from "./env";

/**
 * Envoi des messages sortants (e-mail via Resend, SMS via l'API SMS d'Orange).
 * Chaque envoi est tracé dans cx.outbox. Si un canal n'est pas configuré, le
 * message est marqué « skipped » : rien n'est prétendu envoyé.
 */
type Channel = "email" | "sms";

async function record(userId: string | null, channel: Channel, recipient: string, template: string, data: object) {
  const [row] = await db()`
    insert into cx.outbox(user_id, channel, recipient, template, data)
    values (${userId}, ${channel}, ${recipient}, ${template}, ${db().json(data as never)})
    returning id`;
  return Number(row.id);
}

async function finish(id: number, status: "sent" | "failed" | "skipped", error?: string) {
  await db()`update cx.outbox set status = ${status}, error = ${error ?? null}, attempts = attempts + 1,
    sent_at = case when ${status} = 'sent' then now() else sent_at end where id = ${id}`;
}

export async function sendEmail(userId: string | null, to: string, template: string, subject: string, text: string) {
  const id = await record(userId, "email", to, template, { subject });
  if (!env.email.resendKey) {
    if (!env.isProd) console.info(`[email:skipped] ${to} — ${subject}\n${text}`);
    await finish(id, "skipped", "RESEND_API_KEY manquante");
    return "skipped" as const;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.email.resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.email.from, to: [to], subject, text }),
    });
    if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
    await finish(id, "sent");
    return "sent" as const;
  } catch (e) {
    await finish(id, "failed", String(e).slice(0, 500));
    return "failed" as const;
  }
}

let smsToken: { value: string; exp: number } | null = null;
async function orangeSmsToken() {
  if (smsToken && smsToken.exp > Date.now() + 60_000) return smsToken.value;
  const basic = Buffer.from(`${env.sms.orangeClientId}:${env.sms.orangeClientSecret}`).toString("base64");
  const res = await fetch("https://api.orange.com/oauth/v3/token", {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) throw new Error(`Orange SMS auth ${res.status}`);
  smsToken = { value: json.access_token, exp: Date.now() + Number(json.expires_in || 3600) * 1000 };
  return smsToken.value;
}

export async function sendSms(userId: string | null, to: string, template: string, text: string) {
  const id = await record(userId, "sms", to, template, {});
  if (!env.sms.orangeClientId || !env.sms.orangeClientSecret || !env.sms.orangeSender) {
    if (!env.isProd) console.info(`[sms:skipped] ${to} — ${text}`);
    await finish(id, "skipped", "API SMS non configurée");
    return "skipped" as const;
  }
  try {
    const sender = `tel:${env.sms.orangeSender}`;
    const res = await fetch(`https://api.orange.com/smsmessaging/v1/outbound/${encodeURIComponent(sender)}/requests`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await orangeSmsToken()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        outboundSMSMessageRequest: {
          address: `tel:${to}`,
          senderAddress: sender,
          ...(env.sms.senderName ? { senderName: env.sms.senderName } : {}),
          outboundSMSTextMessage: { message: text },
        },
      }),
    });
    if (!res.ok) throw new Error(`Orange SMS ${res.status}: ${await res.text()}`);
    await finish(id, "sent");
    return "sent" as const;
  } catch (e) {
    await finish(id, "failed", String(e).slice(0, 500));
    return "failed" as const;
  }
}
