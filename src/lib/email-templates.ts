export interface RenderedEmailTemplate {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeSingleLine(input: string): string {
  return input.replace(/[\r\n]+/g, " ").trim();
}

export function assertSafeEmailUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Invalid email action URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported email action URL protocol: ${parsed.protocol}`);
  }
  return parsed.toString();
}

function renderEmailShell(params: {
  eyebrow: string;
  title: string;
  greeting: string;
  bodyLines: string[];
  ctaLabel: string;
  ctaUrl: string;
  footerNote: string;
}): string {
  const safeEyebrow = escapeHtml(params.eyebrow);
  const safeTitle = escapeHtml(params.title);
  const safeGreeting = escapeHtml(params.greeting);
  const safeCtaLabel = escapeHtml(params.ctaLabel);
  const safeCtaUrl = escapeHtml(assertSafeEmailUrl(params.ctaUrl));
  const safeFooter = escapeHtml(params.footerNote);

  const paragraphs = params.bodyLines
    .map(
      (line) =>
        `<p style="margin:0 0 12px 0;font-size:14px;line-height:22px;color:#3f3f46;">${escapeHtml(line)}</p>`
    )
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:32px 16px;background-color:#f8f9fa;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#09090b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:8px;overflow:hidden;">
      <tr>
        <td style="padding:20px 24px;border-bottom:1px solid #e4e4e7;background-color:#ffffff;">
          <span style="display:inline-block;font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#2563eb;font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;">${safeEyebrow}</span>
          <h1 style="margin:6px 0 0 0;font-size:18px;line-height:24px;font-weight:600;letter-spacing:-0.015em;color:#09090b;">${safeTitle}</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 12px 0;font-size:14px;line-height:22px;font-weight:500;color:#09090b;">${safeGreeting}</p>
          ${paragraphs}
          <table role="presentation" cellspacing="0" cellpadding="0" style="margin:20px 0;">
            <tr>
              <td style="border-radius:6px;background-color:#18181b;">
                <a href="${safeCtaUrl}" style="display:inline-block;padding:10px 18px;font-size:13.5px;font-weight:500;color:#fafafa;text-decoration:none;border-radius:6px;">${safeCtaLabel}</a>
              </td>
            </tr>
          </table>
          <p style="margin:16px 0 6px 0;font-size:12px;line-height:18px;color:#52525b;">Or copy and paste this URL into your browser:</p>
          <p style="margin:0;padding:10px 12px;background-color:#f8f9fa;border:1px solid #e4e4e7;border-radius:6px;font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;line-height:17px;word-break:break-all;color:#18181b;">${safeCtaUrl}</p>
        </td>
      </tr>
      <tr>
        <td style="padding:16px 24px;border-top:1px solid #e4e4e7;background-color:#f8f9fa;">
          <p style="margin:0;font-size:12px;line-height:18px;color:#52525b;">${safeFooter}</p>
          <p style="margin:6px 0 0 0;font-size:11px;line-height:16px;color:#71717a;">shadcn-better-admin · Control Plane</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function renderPasswordResetEmail(params: {
  name: string;
  resetUrl: string;
  initiatedByAdmin?: string;
}): RenderedEmailTemplate {
  const safeUrl = assertSafeEmailUrl(params.resetUrl);
  const isForced = Boolean(params.initiatedByAdmin);
  const subject = sanitizeSingleLine(
    isForced
      ? "Action required: reset your shadcn-better-admin password"
      : "Reset your shadcn-better-admin password"
  );

  const bodyLines = isForced
    ? [
        `An administrator (${params.initiatedByAdmin}) initiated a mandatory password reset for your account and signed out all active sessions.`,
        "Use the single-use link below to set a new password and regain access. This link expires in 1 hour.",
      ]
    : [
        "We received a request to reset the password for your shadcn-better-admin account.",
        "Use the single-use link below to choose a new password. This link expires in 1 hour.",
      ];

  const html = renderEmailShell({
    eyebrow: isForced ? "Security Notice" : "Password Recovery",
    title: isForced ? "Password reset required" : "Reset your password",
    greeting: `Hello ${params.name},`,
    bodyLines,
    ctaLabel: "Set new password",
    ctaUrl: safeUrl,
    footerNote: isForced
      ? "If you were not expecting this administrative reset, contact your workspace administrator immediately."
      : "If you did not request a password reset, you can safely ignore this email.",
  });

  const text = [
    `Hello ${params.name},`,
    "",
    ...bodyLines,
    "",
    `Set new password: ${safeUrl}`,
    "",
    "shadcn-better-admin",
  ].join("\n");

  return { subject, html, text };
}

export function renderEmailVerificationEmail(params: {
  name: string;
  verifyUrl: string;
}): RenderedEmailTemplate {
  const safeUrl = assertSafeEmailUrl(params.verifyUrl);
  const subject = sanitizeSingleLine("Verify your email address — shadcn-better-admin");
  const bodyLines = [
    "Confirm your email address to activate your shadcn-better-admin account.",
    "Click the button below to verify your email and sign in.",
  ];

  const html = renderEmailShell({
    eyebrow: "Email Verification",
    title: "Verify your email address",
    greeting: `Hello ${params.name},`,
    bodyLines,
    ctaLabel: "Verify email address",
    ctaUrl: safeUrl,
    footerNote: "If you did not create this account, you can safely ignore this message.",
  });

  const text = [
    `Hello ${params.name},`,
    "",
    ...bodyLines,
    "",
    `Verify email: ${safeUrl}`,
    "",
    "shadcn-better-admin",
  ].join("\n");

  return { subject, html, text };
}

export function renderUserInviteEmail(params: {
  name: string;
  inviterName: string;
  role: string;
  setupUrl: string;
}): RenderedEmailTemplate {
  const safeUrl = assertSafeEmailUrl(params.setupUrl);
  const subject = sanitizeSingleLine(`You've been invited to shadcn-better-admin (${params.role})`);
  const bodyLines = [
    `${params.inviterName} has invited you to join the shadcn-better-admin console with the ${params.role} role.`,
    "For your security, administrators never set your password. Use the single-use link below to create your own password and activate your account (expires in 24 hours).",
  ];

  const html = renderEmailShell({
    eyebrow: "Workspace Invitation",
    title: "Accept your invitation",
    greeting: `Hello ${params.name},`,
    bodyLines,
    ctaLabel: "Set password & activate account",
    ctaUrl: safeUrl,
    footerNote:
      "This invitation link can only be used once. If you did not expect this invitation, please contact your workspace administrator.",
  });

  const text = [
    `Hello ${params.name},`,
    "",
    ...bodyLines,
    "",
    `Set password & activate account: ${safeUrl}`,
    "",
    "shadcn-better-admin",
  ].join("\n");

  return { subject, html, text };
}
