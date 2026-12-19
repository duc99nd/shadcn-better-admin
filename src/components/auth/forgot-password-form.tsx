"use client";

import * as React from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface ForgotPasswordFormProps {
  demoMode: boolean;
}

export function ForgotPasswordForm({ demoMode }: ForgotPasswordFormProps) {
  const [email, setEmail] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [submitted, setSubmitted] = React.useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (!email.trim()) {
      setErrorMessage("Please enter your account email address.");
      return;
    }

    setIsSubmitting(true);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const result = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: `${origin}/reset-password`,
      });

      if (result.error) {
        setErrorMessage(result.error.message ?? "Unable to process password reset request.");
        setIsSubmitting(false);
        return;
      }

      setSubmitted(true);
      setIsSubmitting(false);
    } catch {
      setErrorMessage("Unable to process your request right now.");
      setIsSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-md border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-3.5 text-[13px] text-[var(--status-success-fg)]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <p className="font-medium">Reset instructions dispatched</p>
            <p className="opacity-90">
              If an account exists for <span className="font-mono">{email}</span>, a password reset
              link has been issued.
            </p>
            {demoMode && (
              <p className="pt-1 text-xs opacity-90">
                Local dev note: check the Next.js server terminal for the generated reset URL.
              </p>
            )}
          </div>
        </div>

        <Button asChild variant="outline" className="w-full">
          <Link href="/sign-in">
            <ArrowLeft className="h-4 w-4" />
            Return to sign in
          </Link>
        </Button>
      </div>
    );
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

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <Label htmlFor="email">Account email</Label>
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

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
          {isSubmitting ? "Sending link..." : "Send reset link"}
        </Button>
      </form>

      <div className="text-center">
        <Link
          href="/sign-in"
          className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to sign in
        </Link>
      </div>
    </div>
  );
}
