
const read = (k: string) => {
  const v = process.env[k];
  return v && v.trim() !== "" ? v.trim() : undefined;
};

export const env = {
  databaseUrl: read("DATABASE_URL"),
  siteUrl: (read("NEXT_PUBLIC_SITE_URL") || "http://localhost:3100").replace(/\/$/, ""),
  isProd: process.env.NODE_ENV === "production",
  /** Développement uniquement : renvoie les codes de vérification dans la réponse API (jamais en production). */
  exposeDevCodes: process.env.NODE_ENV !== "production" && read("CX_DEV_EXPOSE_CODES") === "1",
  cronSecret: read("CRON_SECRET"),
  storage: {
    driver: (read("STORAGE_DRIVER") || "local") as "local" | "supabase",
    localDir: read("STORAGE_LOCAL_DIR") || "storage-local",
    supabaseUrl: read("SUPABASE_URL")?.replace(/\/$/, ""),
    serviceKey: read("SUPABASE_SERVICE_ROLE_KEY"),
    bucket: read("STORAGE_BUCKET") || "carexpress",
  },
  wave: {
    apiKey: read("WAVE_API_KEY"),
    webhookSecret: read("WAVE_WEBHOOK_SECRET"),
    /** Surcharge réservée aux tests automatisés (faux prestataire local) : ignorée en production. */
    apiBase: (process.env.NODE_ENV !== "production" && read("WAVE_API_BASE")) || "https://api.wave.com/v1",
  },
  orange: {
    baseUrl: (read("ORANGE_MONEY_BASE_URL") || "https://api.orange-sonatel.com").replace(/\/$/, ""),
    clientId: read("ORANGE_MONEY_CLIENT_ID"),
    clientSecret: read("ORANGE_MONEY_CLIENT_SECRET"),
    merchantCode: read("ORANGE_MONEY_MERCHANT_CODE"),
    merchantName: read("ORANGE_MONEY_MERCHANT_NAME") || "CarExpress",
    webhookToken: read("ORANGE_MONEY_WEBHOOK_TOKEN"),
  },
  paydunya: {
    masterKey: read("PAYDUNYA_MASTER_KEY"),
    privateKey: read("PAYDUNYA_PRIVATE_KEY"),
    token: read("PAYDUNYA_TOKEN"),
    mode: (read("PAYDUNYA_MODE") || "live") as "test" | "live",
    /** Surcharge réservée aux tests automatisés : ignorée en production. */
    apiBase: process.env.NODE_ENV !== "production" ? read("PAYDUNYA_API_BASE") : undefined,
  },
  email: { resendKey: read("RESEND_API_KEY"), from: read("EMAIL_FROM") || "CarExpress <no-reply@carexpress.sn>" },
  sms: {
    orangeClientId: read("ORANGE_SMS_CLIENT_ID"),
    orangeClientSecret: read("ORANGE_SMS_CLIENT_SECRET"),
    orangeSender: read("ORANGE_SMS_SENDER_PHONE"),
    senderName: read("ORANGE_SMS_SENDER_NAME"),
  },
};

export const integrations = () => ({
  database: !!env.databaseUrl,
  wave: !!(env.wave.apiKey && env.wave.webhookSecret),
  orange_money: !!(env.orange.clientId && env.orange.clientSecret && env.orange.merchantCode && env.orange.webhookToken),
  card: !!(env.paydunya.masterKey && env.paydunya.privateKey && env.paydunya.token),
  email: !!env.email.resendKey,
  sms: !!(env.sms.orangeClientId && env.sms.orangeClientSecret && env.sms.orangeSender),
  storage: env.storage.driver === "local" ? !env.isProd : !!(env.storage.supabaseUrl && env.storage.serviceKey),
  cron: !!env.cronSecret,
});
