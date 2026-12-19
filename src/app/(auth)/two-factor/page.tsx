import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TwoFactorChallenge } from "@/components/auth/two-factor-challenge";

export const metadata: Metadata = {
  title: "Two-Factor Verification",
};

interface TwoFactorPageProps {
  searchParams: Promise<{
    callbackUrl?: string;
  }>;
}

export default async function TwoFactorPage({ searchParams }: TwoFactorPageProps) {
  const params = await searchParams;

  return (
    <Card className="shadow-xs">
      <CardHeader className="space-y-1 pb-4">
        <CardTitle className="text-lg tracking-[-0.02em]">Two-factor verification</CardTitle>
        <CardDescription>
          Confirm your identity with a TOTP code from your authenticator app or a recovery code.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <TwoFactorChallenge callbackUrl={params.callbackUrl} />
      </CardContent>
    </Card>
  );
}
