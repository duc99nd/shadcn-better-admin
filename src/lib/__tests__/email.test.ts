import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type nodemailer from "nodemailer";
import { describe, expect, it, vi } from "vitest";
import { sendEmail } from "@/lib/email";
import {
  assertSafeEmailUrl,
  escapeHtml,
  renderEmailVerificationEmail,
  renderPasswordResetEmail,
  renderUserInviteEmail,
} from "@/lib/email-templates";

describe("Transactional email adapters (src/lib/email.ts)", () => {
  const baseMessage = {
    to: "maya.chen@acme.dev",
    subject: "Reset your password",
    html: "<p>Reset</p>",
    text: "Reset",
    actionUrl: "http://localhost:3000/reset-password?token=abc123",
    tag: "password-reset" as const,
  };

  it("defaults to console adapter in dev and captures JSONL when EMAIL_CAPTURE_FILE is configured", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sba-email-test-"));
    const capturePath = path.join(tmpDir, "emails.jsonl");
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);

    try {
      const result = await sendEmail(baseMessage, {
        env: {
          NODE_ENV: "development",
          EMAIL_PROVIDER: "console",
          EMAIL_FROM: "Console <no-reply@acme.dev>",
          EMAIL_CAPTURE_FILE: capturePath,
        },
      });

      expect(result.provider).toBe("console");
      expect(result.messageId).toMatch(/^console-/);
      expect(infoSpy).toHaveBeenCalledOnce();
      expect(infoSpy.mock.calls[0]?.[0]).toContain(
        "Action URL: http://localhost:3000/reset-password"
      );

      const lines = fs.readFileSync(capturePath, "utf8").trim().split("\n");
      expect(lines).toHaveLength(1);
      const record = JSON.parse(lines[0]!) as Record<string, unknown>;
      expect(record.to).toBe("maya.chen@acme.dev");
      expect(record.actionUrl).toBe(baseMessage.actionUrl);
      expect(record.tag).toBe("password-reset");
    } finally {
      infoSpy.mockRestore();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("suppresses sensitive reset URLs and capture files when console adapter runs in non-demo production", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "sba-email-prod-"));
    const capturePath = path.join(tmpDir, "emails.jsonl");
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);

    try {
      const result = await sendEmail(baseMessage, {
        env: {
          NODE_ENV: "production",
          DEMO_MODE: "false",
          EMAIL_PROVIDER: "console",
          EMAIL_CAPTURE_FILE: capturePath,
        },
      });

      expect(result.provider).toBe("console");
      expect(infoSpy).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledOnce();
      expect(warnSpy.mock.calls[0]?.[0]).not.toContain("abc123");
      expect(fs.existsSync(capturePath)).toBe(false);
    } finally {
      warnSpy.mockRestore();
      infoSpy.mockRestore();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("dispatches through mocked nodemailer transport when EMAIL_PROVIDER=smtp", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "<smtp-msg-42@acme.dev>" });
    const createTransportImpl = vi
      .fn()
      .mockReturnValue({ sendMail }) as unknown as typeof nodemailer.createTransport;

    const result = await sendEmail(baseMessage, {
      env: {
        NODE_ENV: "production",
        EMAIL_PROVIDER: "smtp",
        EMAIL_FROM: "Ops <ops@acme.dev>",
        SMTP_HOST: "smtp.acme.dev",
        SMTP_PORT: "465",
        SMTP_USER: "mailer",
        SMTP_PASS: "s3cr3t",
      },
      createTransportImpl,
    });

    expect(result).toEqual({
      provider: "smtp",
      messageId: "<smtp-msg-42@acme.dev>",
    });
    expect(createTransportImpl).toHaveBeenCalledWith({
      host: "smtp.acme.dev",
      port: 465,
      secure: true,
      auth: { user: "mailer", pass: "s3cr3t" },
    });
    expect(sendMail).toHaveBeenCalledWith({
      from: "Ops <ops@acme.dev>",
      to: baseMessage.to,
      subject: baseMessage.subject,
      html: baseMessage.html,
      text: baseMessage.text,
    });
  });

  it("throws clear configuration errors for missing SMTP_HOST or invalid SMTP_PORT", async () => {
    await expect(
      sendEmail(baseMessage, {
        env: { NODE_ENV: "test", EMAIL_PROVIDER: "smtp" },
      })
    ).rejects.toThrow(/SMTP_HOST/);

    await expect(
      sendEmail(baseMessage, {
        env: {
          NODE_ENV: "test",
          EMAIL_PROVIDER: "smtp",
          SMTP_HOST: "smtp.acme.dev",
          SMTP_PORT: "0",
        },
      })
    ).rejects.toThrow(/SMTP_PORT/);
  });

  it("dispatches through mocked Resend REST API when EMAIL_PROVIDER=resend", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "re_msg_999" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    ) as unknown as typeof fetch;

    const result = await sendEmail(baseMessage, {
      env: {
        NODE_ENV: "production",
        EMAIL_PROVIDER: "resend",
        EMAIL_FROM: "Ops <ops@acme.dev>",
        RESEND_API_KEY: "re_test_key_123",
      },
      fetchImpl,
    });

    expect(result).toEqual({
      provider: "resend",
      messageId: "re_msg_999",
    });
    expect(fetchImpl).toHaveBeenCalledOnce();
    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_test_key_123");
    const parsedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(parsedBody.to).toEqual([baseMessage.to]);
    expect(parsedBody.subject).toBe(baseMessage.subject);
  });

  it("surfaces Resend API errors and missing API keys", async () => {
    await expect(
      sendEmail(baseMessage, {
        env: { NODE_ENV: "test", EMAIL_PROVIDER: "resend" },
      })
    ).rejects.toThrow(/RESEND_API_KEY/);

    const failingFetch = vi
      .fn()
      .mockResolvedValue(new Response("Unauthorized", { status: 401 })) as unknown as typeof fetch;

    await expect(
      sendEmail(baseMessage, {
        env: { NODE_ENV: "test", EMAIL_PROVIDER: "resend", RESEND_API_KEY: "re_bad" },
        fetchImpl: failingFetch,
      })
    ).rejects.toThrow(/Resend API error \(401\)/);
  });

  it("rejects CRLF header injection in recipient or subject", async () => {
    await expect(
      sendEmail(
        { ...baseMessage, to: "victim@acme.dev\r\nBcc: attacker@evil.example" },
        { env: { NODE_ENV: "test", EMAIL_PROVIDER: "console" } }
      )
    ).rejects.toThrow(/newline/i);

    await expect(
      sendEmail(
        { ...baseMessage, subject: "Hello\nX-Injected: true" },
        { env: { NODE_ENV: "test", EMAIL_PROVIDER: "console" } }
      )
    ).rejects.toThrow(/newline/i);
  });
});

describe("Transactional email templates", () => {
  it("escapes HTML entities and validates safe http/https action URLs", () => {
    expect(escapeHtml(`<script>"alert('x')" &</script>`)).toBe(
      "&lt;script&gt;&quot;alert(&#39;x&#39;)&quot; &amp;&lt;/script&gt;"
    );
    expect(() => assertSafeEmailUrl("javascript:alert(1)")).toThrow(/Unsupported email action URL/);
    expect(() => assertSafeEmailUrl("not-a-url")).toThrow(/Invalid email action URL/);
    expect(assertSafeEmailUrl("https://admin.example.com/reset?token=1")).toBe(
      "https://admin.example.com/reset?token=1"
    );
  });

  it("renders password reset, admin-forced reset, verification, and invite templates safely", () => {
    const forced = renderPasswordResetEmail({
      name: "<b>Maya</b>",
      resetUrl: "https://admin.example.com/reset-password?token=xyz",
      initiatedByAdmin: "Alex Rivera",
    });
    expect(forced.subject).toContain("Action required");
    expect(forced.html).toContain("&lt;b&gt;Maya&lt;/b&gt;");
    expect(forced.html).toContain("Alex Rivera");
    expect(forced.text).toContain("https://admin.example.com/reset-password?token=xyz");

    const verify = renderEmailVerificationEmail({
      name: "Jordan",
      verifyUrl: "https://admin.example.com/api/auth/verify-email?token=v1",
    });
    expect(verify.subject).toContain("Verify your email");
    expect(verify.html).toContain("Verify email address");

    const invite = renderUserInviteEmail({
      name: "Samira",
      inviterName: "Alex Rivera",
      role: "Editor",
      setupUrl: "https://admin.example.com/reset-password?token=inv1&invited=1",
    });
    expect(invite.subject).toContain("Editor");
    expect(invite.html).toContain("administrators never set your password");
    expect(invite.html).toContain("inv1");
  });
});
