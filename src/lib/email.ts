import fs from "node:fs";
import path from "node:path";
import nodemailer from "nodemailer";
import {
  getEmailCaptureFile,
  getEmailFrom,
  getEmailProvider,
  isDemoMode,
  type EmailProviderType,
} from "@/lib/env";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Optional structured metadata for console/test inspection (e.g. action URL). */
  actionUrl?: string;
  tag?: "password-reset" | "email-verification" | "user-invite";
}

export interface SendEmailResult {
  provider: EmailProviderType;
  messageId: string;
}

export interface EmailDependencies {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  createTransportImpl?: typeof nodemailer.createTransport;
}

function assertSingleLineHeader(label: string, value: string): string {
  if (/[\r\n]/.test(value)) {
    throw new Error(`Invalid email ${label}: newline characters are not permitted.`);
  }
  return value.trim();
}

function appendCapturedEmail(capturePath: string, payload: Record<string, unknown>): void {
  const resolved = path.resolve(/*turbopackIgnore: true*/ process.cwd(), capturePath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.appendFileSync(resolved, `${JSON.stringify(payload)}\n`, { encoding: "utf8", mode: 0o600 });
}

async function sendViaConsole(
  message: EmailMessage,
  from: string,
  env: NodeJS.ProcessEnv
): Promise<SendEmailResult> {
  const messageId = `console-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const isProdNonDemo = env.NODE_ENV === "production" && !isDemoMode(env);

  if (isProdNonDemo) {
    // Never leak sensitive reset/invite tokens into production logs when EMAIL_PROVIDER is unset.
    console.warn(
      `[email:console] EMAIL_PROVIDER is set to "console" in production. Configure EMAIL_PROVIDER=smtp or EMAIL_PROVIDER=resend to deliver emails (suppressed body for tag=${message.tag ?? "general"}).`
    );
  } else {
    console.info(
      [
        `[email:console] To: ${message.to}`,
        `[email:console] From: ${from}`,
        `[email:console] Subject: ${message.subject}`,
        message.actionUrl ? `[email:console] Action URL: ${message.actionUrl}` : null,
      ]
        .filter(Boolean)
        .join("\n")
    );

    const captureFile = getEmailCaptureFile(env);
    if (captureFile) {
      appendCapturedEmail(captureFile, {
        messageId,
        to: message.to,
        from,
        subject: message.subject,
        tag: message.tag ?? "general",
        actionUrl: message.actionUrl ?? null,
        text: message.text,
        createdAt: new Date().toISOString(),
      });
    }
  }

  return { provider: "console", messageId };
}

async function sendViaSmtp(
  message: EmailMessage,
  from: string,
  env: NodeJS.ProcessEnv,
  createTransportImpl: typeof nodemailer.createTransport
): Promise<SendEmailResult> {
  const host = env.SMTP_HOST?.trim();
  const port = Number(env.SMTP_PORT ?? "587");
  const secure = env.SMTP_SECURE?.trim().toLowerCase() === "true" || port === 465;
  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASS ?? env.SMTP_PASSWORD;

  if (!host) {
    throw new Error("SMTP_HOST must be configured when EMAIL_PROVIDER=smtp.");
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("SMTP_PORT must be a valid TCP port number.");
  }

  const transporter = createTransportImpl({
    host,
    port,
    secure,
    auth: user && pass ? { user, pass } : undefined,
  });

  const info = await transporter.sendMail({
    from,
    to: message.to,
    subject: message.subject,
    html: message.html,
    text: message.text,
  });

  return {
    provider: "smtp",
    messageId: info.messageId || `smtp-${Date.now()}`,
  };
}

async function sendViaResend(
  message: EmailMessage,
  from: string,
  env: NodeJS.ProcessEnv,
  fetchImpl: typeof fetch
): Promise<SendEmailResult> {
  const apiKey = env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("RESEND_API_KEY must be configured when EMAIL_PROVIDER=resend.");
  }

  const response = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
    }),
  });

  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    throw new Error(`Resend API error (${response.status}): ${errBody || response.statusText}`);
  }

  const json = (await response.json()) as { id?: string };
  return {
    provider: "resend",
    messageId: json.id ?? `resend-${Date.now()}`,
  };
}

/**
 * Pluggable transactional email dispatcher selected by `EMAIL_PROVIDER` (`console` | `smtp` | `resend`).
 */
export async function sendEmail(
  message: EmailMessage,
  deps: EmailDependencies = {}
): Promise<SendEmailResult> {
  const env = deps.env ?? process.env;
  const provider = getEmailProvider(env);
  const from = assertSingleLineHeader("from", getEmailFrom(env));
  const sanitizedMessage: EmailMessage = {
    ...message,
    to: assertSingleLineHeader("to", message.to),
    subject: assertSingleLineHeader("subject", message.subject),
  };

  if (provider === "smtp") {
    return sendViaSmtp(
      sanitizedMessage,
      from,
      env,
      deps.createTransportImpl ?? nodemailer.createTransport
    );
  }

  if (provider === "resend") {
    return sendViaResend(sanitizedMessage, from, env, deps.fetchImpl ?? fetch);
  }

  return sendViaConsole(sanitizedMessage, from, env);
}
