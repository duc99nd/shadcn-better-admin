"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import QRCode from "qrcode";
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface TwoFactorCardProps {
  initialEnabled: boolean;
  isImpersonating?: boolean;
}

const IMPERSONATION_LOCK_REASON =
  "Disabled while impersonating another user. Stop impersonating to manage 2FA settings.";

function extractSecretFromTotpUri(uri: string): string | null {
  try {
    const parsed = new URL(uri);
    return parsed.searchParams.get("secret");
  } catch {
    return null;
  }
}

function downloadBackupCodes(codes: string[]) {
  const content = [
    "shadcn-better-admin — Two-Factor Backup Recovery Codes",
    "Store these single-use codes in a secure password manager.",
    "",
    ...codes,
    "",
  ].join("\n");
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "shadcn-better-admin-backup-codes.txt";
  anchor.click();
  URL.revokeObjectURL(url);
}

export function TwoFactorCard({ initialEnabled, isImpersonating = false }: TwoFactorCardProps) {
  const router = useRouter();
  const [enabled, setEnabled] = React.useState(initialEnabled);

  // Enable wizard state
  const [enableOpen, setEnableOpen] = React.useState(false);
  const [enableStep, setEnableStep] = React.useState<"password" | "verify" | "codes">("password");
  const [enablePassword, setEnablePassword] = React.useState("");
  const [totpUri, setTotpUri] = React.useState("");
  const [qrDataUrl, setQrDataUrl] = React.useState("");
  const [verifyCode, setVerifyCode] = React.useState("");
  const [backupCodes, setBackupCodes] = React.useState<string[]>([]);
  const [enableError, setEnableError] = React.useState<string | null>(null);
  const [enableBusy, setEnableBusy] = React.useState(false);

  // Regenerate backup codes state
  const [regenOpen, setRegenOpen] = React.useState(false);
  const [regenPassword, setRegenPassword] = React.useState("");
  const [regenCodes, setRegenCodes] = React.useState<string[] | null>(null);
  const [regenError, setRegenError] = React.useState<string | null>(null);
  const [regenBusy, setRegenBusy] = React.useState(false);

  // Disable 2FA state
  const [disableOpen, setDisableOpen] = React.useState(false);
  const [disablePassword, setDisablePassword] = React.useState("");
  const [disableError, setDisableError] = React.useState<string | null>(null);
  const [disableBusy, setDisableBusy] = React.useState(false);

  const [copiedSecret, setCopiedSecret] = React.useState(false);
  const [copiedCodes, setCopiedCodes] = React.useState(false);

  const manualSecret = React.useMemo(() => extractSecretFromTotpUri(totpUri), [totpUri]);

  function resetEnableDialog() {
    setEnableStep("password");
    setEnablePassword("");
    setTotpUri("");
    setQrDataUrl("");
    setVerifyCode("");
    setBackupCodes([]);
    setEnableError(null);
    setEnableBusy(false);
  }

  async function handleStartEnable(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEnableError(null);
    if (!enablePassword) {
      setEnableError("Enter your current password to begin 2FA setup.");
      return;
    }

    setEnableBusy(true);
    try {
      const result = await authClient.twoFactor.enable({
        password: enablePassword,
      });

      if (result.error) {
        setEnableError(result.error.message ?? "Unable to initialize two-factor setup.");
        setEnableBusy(false);
        return;
      }

      const payload = result.data as { totpURI?: string; backupCodes?: string[] } | null;
      if (!payload?.totpURI) {
        setEnableError("Server did not return a TOTP provisioning URI.");
        setEnableBusy(false);
        return;
      }

      const qrUrl = await QRCode.toDataURL(payload.totpURI, {
        width: 200,
        margin: 1,
        color: {
          dark: "#09090b",
          light: "#ffffff",
        },
      });

      setTotpUri(payload.totpURI);
      setQrDataUrl(qrUrl);
      setBackupCodes(payload.backupCodes ?? []);
      setEnableStep("verify");
    } catch {
      setEnableError("Failed to generate TOTP QR code.");
    } finally {
      setEnableBusy(false);
    }
  }

  async function handleVerifyEnable(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEnableError(null);
    const normalized = verifyCode.replace(/\s+/g, "");
    if (normalized.length !== 6) {
      setEnableError("Enter the 6-digit code from your authenticator app.");
      return;
    }

    setEnableBusy(true);
    try {
      const result = await authClient.twoFactor.verifyTotp({
        code: normalized,
      });

      if (result.error) {
        setEnableError(result.error.message ?? "Invalid 6-digit TOTP code.");
        setEnableBusy(false);
        return;
      }

      setEnabled(true);
      setEnableStep("codes");
      toast.success("Two-factor authentication is now enabled.");
      router.refresh();
    } catch {
      setEnableError("Verification failed. Please try again.");
    } finally {
      setEnableBusy(false);
    }
  }

  async function handleRegenerateCodes(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRegenError(null);
    if (!regenPassword) {
      setRegenError("Enter your password to regenerate backup codes.");
      return;
    }

    setRegenBusy(true);
    try {
      const result = await authClient.twoFactor.generateBackupCodes({
        password: regenPassword,
      });

      if (result.error) {
        setRegenError(result.error.message ?? "Could not regenerate backup codes.");
        setRegenBusy(false);
        return;
      }

      const payload = result.data as { backupCodes?: string[] } | null;
      setRegenCodes(payload?.backupCodes ?? []);
      setRegenPassword("");
      toast.success("Generated fresh backup codes. Previous codes are invalidated.");
    } catch {
      setRegenError("Network error while regenerating backup codes.");
    } finally {
      setRegenBusy(false);
    }
  }

  async function handleDisableTwoFactor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDisableError(null);
    if (!disablePassword) {
      setDisableError("Enter your password to disable 2FA.");
      return;
    }

    setDisableBusy(true);
    try {
      const result = await authClient.twoFactor.disable({
        password: disablePassword,
      });

      if (result.error) {
        setDisableError(result.error.message ?? "Could not disable 2FA.");
        setDisableBusy(false);
        return;
      }

      setEnabled(false);
      setDisableOpen(false);
      setDisablePassword("");
      toast.success("Two-factor authentication has been disabled.");
      router.refresh();
    } catch {
      setDisableError("Network error while disabling 2FA.");
    } finally {
      setDisableBusy(false);
    }
  }

  async function copyText(text: string, kind: "secret" | "codes") {
    try {
      await navigator.clipboard.writeText(text);
      if (kind === "secret") {
        setCopiedSecret(true);
        window.setTimeout(() => setCopiedSecret(false), 1800);
      } else {
        setCopiedCodes(true);
        window.setTimeout(() => setCopiedCodes(false), 1800);
      }
      toast.success(kind === "secret" ? "Copied TOTP secret key." : "Copied all backup codes.");
    } catch {
      toast.error("Unable to copy to clipboard.");
    }
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <CardTitle>Two-Factor Authentication (TOTP)</CardTitle>
              <Badge variant={enabled ? "success" : "warning"}>
                {enabled ? (
                  <>
                    <ShieldCheck className="h-3 w-3" />
                    Enabled
                  </>
                ) : (
                  <>
                    <ShieldAlert className="h-3 w-3" />
                    Not enabled
                  </>
                )}
              </Badge>
            </div>
            <CardDescription>
              Protect your account with time-based one-time passwords (1Password, Authy, Google
              Authenticator) and single-use backup recovery codes.
            </CardDescription>
          </div>

          <TooltipProvider delayDuration={150}>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {enabled ? (
                <>
                  {isImpersonating ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span tabIndex={0} className="inline-flex">
                          <Button type="button" variant="outline" size="sm" disabled>
                            <RefreshCw className="h-3.5 w-3.5" />
                            Backup codes
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>{IMPERSONATION_LOCK_REASON}</TooltipContent>
                    </Tooltip>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setRegenCodes(null);
                        setRegenPassword("");
                        setRegenError(null);
                        setRegenOpen(true);
                      }}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Backup codes
                    </Button>
                  )}

                  {isImpersonating ? (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span tabIndex={0} className="inline-flex">
                          <Button type="button" variant="destructive" size="sm" disabled>
                            <ShieldOff className="h-3.5 w-3.5" />
                            Disable 2FA
                          </Button>
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>{IMPERSONATION_LOCK_REASON}</TooltipContent>
                    </Tooltip>
                  ) : (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() => {
                        setDisablePassword("");
                        setDisableError(null);
                        setDisableOpen(true);
                      }}
                    >
                      <ShieldOff className="h-3.5 w-3.5" />
                      Disable 2FA
                    </Button>
                  )}
                </>
              ) : isImpersonating ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} className="inline-flex">
                      <Button type="button" size="sm" disabled>
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Enable 2FA
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{IMPERSONATION_LOCK_REASON}</TooltipContent>
                </Tooltip>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    resetEnableDialog();
                    setEnableOpen(true);
                  }}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Enable 2FA
                </Button>
              )}
            </div>
          </TooltipProvider>
        </CardHeader>

        <CardContent>
          <div className="rounded-md border border-border bg-surface-subtle p-3.5 text-xs text-muted-foreground">
            {enabled ? (
              <p>
                Every new sign-in requires a 6-digit authenticator code or a single-use backup
                recovery code. Keep your recovery codes stored offline in case you replace your
                device.
              </p>
            ) : (
              <p>
                Two-factor authentication is currently disabled. Enabling TOTP takes under a minute
                and automatically issues 8 single-use recovery codes.
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Enable 2FA Wizard Dialog */}
      <Dialog
        open={enableOpen}
        onOpenChange={(open) => {
          setEnableOpen(open);
          if (!open) resetEnableDialog();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {enableStep === "password"
                ? "Confirm password to enable 2FA"
                : enableStep === "verify"
                  ? "Scan QR code & verify"
                  : "Save your backup recovery codes"}
            </DialogTitle>
            <DialogDescription>
              {enableStep === "password"
                ? "Verify your current password before generating a new TOTP secret."
                : enableStep === "verify"
                  ? "Scan the QR code with your authenticator app, then enter the 6-digit code."
                  : "Store these single-use recovery codes safely. They will not be shown again."}
            </DialogDescription>
          </DialogHeader>

          {enableError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{enableError}</span>
            </div>
          )}

          {enableStep === "password" && (
            <form onSubmit={handleStartEnable} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="enable-2fa-password">Current password</Label>
                <Input
                  id="enable-2fa-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={enablePassword}
                  onChange={(e) => setEnablePassword(e.target.value)}
                  disabled={enableBusy}
                  autoFocus
                  required
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEnableOpen(false)}
                  disabled={enableBusy}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={enableBusy}>
                  {enableBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Continue
                </Button>
              </DialogFooter>
            </form>
          )}

          {enableStep === "verify" && (
            <form onSubmit={handleVerifyEnable} className="space-y-4">
              <div className="flex flex-col items-center gap-3 rounded-md border border-border bg-surface-subtle p-4">
                {qrDataUrl && (
                  <div className="rounded-md border border-border bg-white p-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt="TOTP authenticator QR code"
                      width={184}
                      height={184}
                      className="h-[184px] w-[184px]"
                    />
                  </div>
                )}

                {manualSecret && (
                  <div className="w-full space-y-1">
                    <p className="text-center text-[11px] tracking-[0.04em] text-muted-foreground uppercase">
                      Manual setup key
                    </p>
                    <div className="flex items-center justify-between gap-2 rounded border border-border bg-background px-2.5 py-1.5">
                      <code className="truncate font-mono text-xs text-foreground">
                        {manualSecret}
                      </code>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Copy secret key"
                        onClick={() => void copyText(manualSecret, "secret")}
                      >
                        {copiedSecret ? (
                          <Check className="h-3.5 w-3.5 text-[var(--status-success-fg)]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="verify-totp-code" className="block text-center">
                  6-digit authenticator code
                </Label>
                <InputOTP
                  id="verify-totp-code"
                  aria-label="6-digit authenticator verification code"
                  maxLength={6}
                  pattern={REGEXP_ONLY_DIGITS}
                  value={verifyCode}
                  onChange={(val) => setVerifyCode(val)}
                  disabled={enableBusy}
                >
                  <InputOTPGroup>
                    <InputOTPSlot index={0} />
                    <InputOTPSlot index={1} />
                    <InputOTPSlot index={2} />
                  </InputOTPGroup>
                  <InputOTPSeparator />
                  <InputOTPGroup>
                    <InputOTPSlot index={3} />
                    <InputOTPSlot index={4} />
                    <InputOTPSlot index={5} />
                  </InputOTPGroup>
                </InputOTP>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEnableOpen(false)}
                  disabled={enableBusy}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={enableBusy}>
                  {enableBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Verify &amp; activate
                </Button>
              </DialogFooter>
            </form>
          )}

          {enableStep === "codes" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-md border border-border bg-surface-subtle p-3">
                {backupCodes.map((code) => (
                  <code
                    key={code}
                    className="rounded border border-border bg-background px-2.5 py-1.5 text-center font-mono text-xs text-foreground tabular-nums"
                  >
                    {code}
                  </code>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => void copyText(backupCodes.join("\n"), "codes")}
                >
                  {copiedCodes ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  Copy all
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => downloadBackupCodes(backupCodes)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .txt
                </Button>
              </div>

              <DialogFooter>
                <Button type="button" onClick={() => setEnableOpen(false)}>
                  I have saved my codes
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Regenerate Backup Codes Dialog */}
      <Dialog open={regenOpen} onOpenChange={setRegenOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Regenerate backup codes</DialogTitle>
            <DialogDescription>
              {regenCodes
                ? "Your previous backup codes are now invalid. Save these 8 new single-use codes."
                : "Generate 8 new single-use backup codes. All existing unused codes will be invalidated."}
            </DialogDescription>
          </DialogHeader>

          {regenError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{regenError}</span>
            </div>
          )}

          {regenCodes ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-md border border-border bg-surface-subtle p-3">
                {regenCodes.map((code) => (
                  <code
                    key={code}
                    className="rounded border border-border bg-background px-2.5 py-1.5 text-center font-mono text-xs text-foreground tabular-nums"
                  >
                    {code}
                  </code>
                ))}
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => void copyText(regenCodes.join("\n"), "codes")}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy all
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => downloadBackupCodes(regenCodes)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .txt
                </Button>
              </div>
              <DialogFooter>
                <Button type="button" onClick={() => setRegenOpen(false)}>
                  Done
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleRegenerateCodes} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="regen-password">Confirm password</Label>
                <Input
                  id="regen-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={regenPassword}
                  onChange={(e) => setRegenPassword(e.target.value)}
                  disabled={regenBusy}
                  required
                />
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setRegenOpen(false)}
                  disabled={regenBusy}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={regenBusy}>
                  {regenBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  <KeyRound className="h-3.5 w-3.5" />
                  Generate new codes
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Disable 2FA Dialog */}
      <Dialog open={disableOpen} onOpenChange={setDisableOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Disable two-factor authentication</DialogTitle>
            <DialogDescription>
              Removing 2FA lowers account security. Confirm your current password to proceed.
            </DialogDescription>
          </DialogHeader>

          {disableError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{disableError}</span>
            </div>
          )}

          <form onSubmit={handleDisableTwoFactor} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="disable-2fa-password">Current password</Label>
              <Input
                id="disable-2fa-password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                disabled={disableBusy}
                required
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDisableOpen(false)}
                disabled={disableBusy}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={disableBusy}>
                {disableBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Disable 2FA
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
