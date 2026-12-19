"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { AlertCircle, ArrowLeft, KeyRound, Loader2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { getSafeCallbackUrl } from "@/lib/redirect";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface TwoFactorChallengeProps {
  callbackUrl?: string;
}

export function TwoFactorChallenge({ callbackUrl }: TwoFactorChallengeProps) {
  const router = useRouter();
  const safeRedirect = getSafeCallbackUrl(callbackUrl);
  const [totpCode, setTotpCode] = React.useState("");
  const [backupCode, setBackupCode] = React.useState("");
  const [trustDevice, setTrustDevice] = React.useState(true);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  async function handleVerifyTotp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    const normalized = totpCode.replace(/\s+/g, "");
    if (normalized.length !== 6) {
      setErrorMessage("Enter the 6-digit code from your authenticator app.");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await authClient.twoFactor.verifyTotp({
        code: normalized,
        trustDevice,
      });

      if (result.error) {
        setErrorMessage(result.error.message ?? "Invalid verification code.");
        setIsSubmitting(false);
        return;
      }

      toast.success("Two-factor verification complete.");
      router.push(safeRedirect);
      router.refresh();
    } catch {
      setErrorMessage("Verification failed. Please try again.");
      setIsSubmitting(false);
    }
  }

  async function handleVerifyBackup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    const normalized = backupCode.trim();
    if (!normalized) {
      setErrorMessage("Enter one of your single-use backup codes.");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await authClient.twoFactor.verifyBackupCode({
        code: normalized,
        trustDevice,
      });

      if (result.error) {
        setErrorMessage(result.error.message ?? "Invalid or already used backup code.");
        setIsSubmitting(false);
        return;
      }

      toast.success("Signed in using backup recovery code.");
      router.push(safeRedirect);
      router.refresh();
    } catch {
      setErrorMessage("Verification failed. Please try again.");
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2.5 text-[13px] text-[var(--status-danger-fg)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      <Tabs defaultValue="totp" onValueChange={() => setErrorMessage(null)} className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="totp" className="gap-1.5">
            <Smartphone className="h-3.5 w-3.5" />
            Authenticator
          </TabsTrigger>
          <TabsTrigger value="backup" className="gap-1.5">
            <KeyRound className="h-3.5 w-3.5" />
            Backup Code
          </TabsTrigger>
        </TabsList>

        <TabsContent value="totp">
          <form onSubmit={handleVerifyTotp} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="totp-code" className="block text-center">
                6-digit authenticator code
              </Label>
              <InputOTP
                id="totp-code"
                aria-label="6-digit authenticator code"
                maxLength={6}
                pattern={REGEXP_ONLY_DIGITS}
                value={totpCode}
                onChange={(val) => setTotpCode(val)}
                disabled={isSubmitting}
                autoFocus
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
              <p className="text-center text-xs text-muted-foreground">
                Paste a 6-digit code directly or type each digit.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                id="trust-device-totp"
                checked={trustDevice}
                onCheckedChange={(checked) => setTrustDevice(checked === true)}
              />
              <Label
                htmlFor="trust-device-totp"
                className="text-xs font-normal text-muted-foreground"
              >
                Trust this browser for 30 days
              </Label>
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSubmitting ? "Verifying..." : "Verify & continue"}
            </Button>
          </form>
        </TabsContent>

        <TabsContent value="backup">
          <form onSubmit={handleVerifyBackup} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="backup-code">Single-use recovery code</Label>
              <Input
                id="backup-code"
                type="text"
                placeholder="Enter backup code"
                className="font-mono tracking-wider"
                value={backupCode}
                onChange={(e) => setBackupCode(e.target.value)}
                disabled={isSubmitting}
                required
              />
              <p className="text-xs text-muted-foreground">
                Each backup code can only be used once.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                id="trust-device-backup"
                checked={trustDevice}
                onCheckedChange={(checked) => setTrustDevice(checked === true)}
              />
              <Label
                htmlFor="trust-device-backup"
                className="text-xs font-normal text-muted-foreground"
              >
                Trust this browser for 30 days
              </Label>
            </div>

            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {isSubmitting ? "Verifying..." : "Verify backup code"}
            </Button>
          </form>
        </TabsContent>
      </Tabs>

      <div className="text-center">
        <Link
          href="/sign-in"
          className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Use a different account
        </Link>
      </div>
    </div>
  );
}
