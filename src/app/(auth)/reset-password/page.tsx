import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export const metadata: Metadata = {
  title: "Set New Password",
};

interface ResetPasswordPageProps {
  searchParams: Promise<{
    token?: string;
    invited?: string;
  }>;
}

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const params = await searchParams;
  const isInvite = params.invited === "1";

  return (
    <Card className="shadow-xs">
      <CardHeader className="space-y-1 pb-4">
        <CardTitle className="text-lg tracking-[-0.02em]">
          {isInvite ? "Accept your invitation" : "Set a new password"}
        </CardTitle>
        <CardDescription>
          {isInvite
            ? "Choose a strong password (minimum 8 characters) to activate your invited account."
            : "Choose a strong password with at least 8 characters to regain access."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ResetPasswordForm token={params.token} isInvite={isInvite} />
      </CardContent>
    </Card>
  );
}
