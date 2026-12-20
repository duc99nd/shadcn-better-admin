"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Eye, EyeOff, Fingerprint, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import type { ConfiguredOAuthProviders } from "@/lib/env";
import { getSafeCallbackUrl } from "@/lib/redirect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

export interface DemoCredentialsProp {
  email: string;
  password: string;
}

interface SignInFormProps {
  demoCredentials: DemoCredentialsProp | null;
  oauthProviders: ConfiguredOAuthProviders;
  callbackUrl?: string;
  initialError?: string;
}

const emptySubscribe = () => () => {};

function useWebAuthnSupported(): boolean {
  return React.useSyncExternalStore(
    emptySubscribe,
    () => typeof window !== "undefined" && typeof window.PublicKeyCredential !== "undefined",
    () => false
  );
}

export function SignInForm({
  demoCredentials,
  oauthProviders,
  callbackUrl,
  initialError,
}: SignInFormProps) {
  const router = useRouter();
  const safeRedirect = getSafeCallbackUrl(callbackUrl);
  const webAuthnSupported = useWebAuthnSupported();

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [passkeyLoading, setPasskeyLoading] = React.useState(false);
  const [oauthLoading, setOauthLoading] = React.useState<"github" | "google" | null>(null);
  const [resendingVerification, setResendingVerification] = React.useState(false);
  const [needsVerification, setNeedsVerification] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(
    initialError === "banned" ? "This account has been suspended by an administrator." : null
  );

  async function submitCredentials(targetEmail: string, targetPassword: string) {
    setErrorMessage(null);
    setNeedsVerification(false);
    setIsSubmitting(true);

    try {
      const result = await authClient.signIn.email({
        email: targetEmail.trim(),
        password: targetPassword,
      });

      if (result.error) {
        const errCode = (result.error as { code?: string }).code;
        if (
          errCode === "EMAIL_NOT_VERIFIED" ||
          result.error.message?.toLowerCase().includes("verify")
        ) {
          setNeedsVerification(true);
        }
        setErrorMessage(result.error.message ?? "Invalid email or password.");
        setIsSubmitting(false);
        return;
      }

      const data = result.data as { twoFactorRedirect?: boolean } | null;
      if (data?.twoFactorRedirect) {
        const twoFactorHref =
          safeRedirect !== "/dashboard"
            ? `/two-factor?callbackUrl=${encodeURIComponent(safeRedirect)}`
            : "/two-factor";
        router.push(twoFactorHref);
        router.refresh();
        return;
      }

      toast.success("Signed in successfully.");
      router.push(safeRedirect);
      router.refresh();
    } catch {
      setErrorMessage("Unable to sign in right now. Please try again.");
      setIsSubmitting(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setErrorMessage("Please enter both your email address and password.");
      return;
    }
    await submitCredentials(email, password);
  }

  function handleFillDemo() {
    if (!demoCredentials) return;
    setEmail(demoCredentials.email);
    setPassword(demoCredentials.password);
    setErrorMessage(null);
  }

  async function handleQuickDemoSignIn() {
    if (!demoCredentials) return;
    setEmail(demoCredentials.email);
    setPassword(demoCredentials.password);
    await submitCredentials(demoCredentials.email, demoCredentials.password);
  }

  async function handlePasskeySignIn() {
    setErrorMessage(null);
    setNeedsVerification(false);
    setPasskeyLoading(true);
    try {
      const result = await authClient.signIn.passkey();
      if (result.error) {
        setErrorMessage(result.error.message ?? "Passkey authentication was cancelled or failed.");
        setPasskeyLoading(false);
        return;
      }

      toast.success("Signed in with passkey.");
      router.push(safeRedirect);
      router.refresh();
    } catch {
      setErrorMessage("Unable to authenticate with a passkey right now.");
      setPasskeyLoading(false);
    }
  }

  async function handleOAuth(provider: "github" | "google") {
    setErrorMessage(null);
    setOauthLoading(provider);
    try {
      const result = await authClient.signIn.social({
        provider,
        callbackURL: safeRedirect,
      });
      if (result.error) {
        setErrorMessage(result.error.message ?? `Failed to sign in with ${provider}.`);
        setOauthLoading(null);
      }
    } catch {
      setErrorMessage(`Unable to connect to ${provider}.`);
      setOauthLoading(null);
    }
  }

  async function handleResendVerification() {
    if (!email.trim()) return;
    setResendingVerification(true);
    try {
      const result = await authClient.sendVerificationEmail({
        email: email.trim(),
        callbackURL: safeRedirect,
      });
      if (result.error) {
        toast.error(result.error.message ?? "Failed to resend verification email.");
      } else {
        toast.success("Verification email sent. Check your inbox.");
      }
    } catch {
      toast.error("Unable to resend verification email right now.");
    } finally {
      setResendingVerification(false);
    }
  }

  const hasOAuth = oauthProviders.github || oauthProviders.google;
  const anyBusy = isSubmitting || passkeyLoading || oauthLoading !== null;

  return (
    <div className="space-y-5">
      {demoCredentials && (
        <div className="rounded-md border border-border bg-surface-subtle p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <KeyRound className="h-3.5 w-3.5 text-signal" />
                Demo Admin Workspace
              </p>
              <p className="font-mono text-[11.5px] text-muted-foreground">
                {demoCredentials.email} · {demoCredentials.password}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={handleFillDemo}
                disabled={isSubmitting}
              >
                Fill
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-7 px-2.5 text-xs"
                onClick={handleQuickDemoSignIn}
                disabled={isSubmitting}
              >
                Demo login
              </Button>
            </div>
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="space-y-2 rounded-md border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2.5 text-[13px] text-[var(--status-danger-fg)]"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          {needsVerification && email.trim() && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 bg-background text-xs text-foreground"
              disabled={resendingVerification}
              onClick={() => void handleResendVerification()}
            >
              {resendingVerification && <Loader2 className="h-3 w-3 animate-spin" />}
              Resend verification email
            </Button>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="email">Email address</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="name@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isSubmitting}
            required
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link
              href="/forgot-password"
              className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={isSubmitting}
              className="pr-9"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <Button type="submit" className="w-full" disabled={anyBusy}>
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {isSubmitting ? "Signing in..." : "Sign in"}
        </Button>
      </form>

      {(webAuthnSupported || hasOAuth) && (
        <>
          <div className="relative flex items-center">
            <Separator className="flex-1" />
            <span className="px-2.5 text-[11px] tracking-[0.06em] text-muted-foreground uppercase">
              or continue with
            </span>
            <Separator className="flex-1" />
          </div>

          <div className="space-y-2">
            {webAuthnSupported && (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => void handlePasskeySignIn()}
                disabled={anyBusy}
              >
                {passkeyLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Fingerprint className="h-4 w-4" />
                )}
                {passkeyLoading ? "Waiting for passkey..." : "Sign in with Passkey"}
              </Button>
            )}

            {hasOAuth && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {oauthProviders.github && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleOAuth("github")}
                    disabled={anyBusy}
                  >
                    {oauthLoading === "github" && <Loader2 className="h-4 w-4 animate-spin" />}
                    GitHub
                  </Button>
                )}
                {oauthProviders.google && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => handleOAuth("google")}
                    disabled={anyBusy}
                  >
                    {oauthLoading === "google" && <Loader2 className="h-4 w-4 animate-spin" />}
                    Google
                  </Button>
                )}
              </div>
            )}
          </div>
        </>
      )}

      <p className="text-center text-[13px] text-muted-foreground">
        Need an account?{" "}
        <Link
          href="/sign-up"
          className="font-medium text-foreground underline-offset-4 hover:underline"
        >
          Create account
        </Link>
      </p>
    </div>
  );
}
