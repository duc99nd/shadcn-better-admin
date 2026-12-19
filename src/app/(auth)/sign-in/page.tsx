import type { Metadata } from "next";
import { DEMO_ADMIN } from "@/lib/demo";
import { getConfiguredOAuthProviders, isDemoMode } from "@/lib/env";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = {
  title: "Sign In",
};

interface SignInPageProps {
  searchParams: Promise<{
    callbackUrl?: string;
    error?: string;
  }>;
}

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const params = await searchParams;
  const demoMode = isDemoMode();
  const demoCredentials = demoMode
    ? { email: DEMO_ADMIN.email, password: DEMO_ADMIN.password }
    : null;

  return (
    <Card className="shadow-xs">
      <CardHeader className="space-y-1 pb-4">
        <CardTitle className="text-lg tracking-[-0.02em]">Sign in to your console</CardTitle>
        <CardDescription>
          Enter your credentials to access users, security settings, and audit trails.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <SignInForm
          demoCredentials={demoCredentials}
          oauthProviders={getConfiguredOAuthProviders()}
          callbackUrl={params.callbackUrl}
          initialError={params.error}
        />
      </CardContent>
    </Card>
  );
}
