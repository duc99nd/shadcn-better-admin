import type { Metadata } from "next";
import { isDemoMode } from "@/lib/env";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Forgot Password",
};

export default function ForgotPasswordPage() {
  return (
    <Card className="shadow-xs">
      <CardHeader className="space-y-1 pb-4">
        <CardTitle className="text-lg tracking-[-0.02em]">Reset your password</CardTitle>
        <CardDescription>
          Enter the email associated with your account and we will issue a reset link.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ForgotPasswordForm demoMode={isDemoMode()} />
      </CardContent>
    </Card>
  );
}
