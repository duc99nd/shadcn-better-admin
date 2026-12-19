import * as React from "react";
import { redirect } from "next/navigation";
import { getServerSession } from "@/lib/auth";
import { BrandMark } from "@/components/brand-mark";
import { ThemeToggle } from "@/components/shell/theme-toggle";

export default async function AuthLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await getServerSession();
  if (session && !session.user.banned) {
    redirect("/dashboard");
  }

  return (
    <div className="auth-grid-bg relative flex min-h-screen flex-col bg-background">
      <header className="flex h-14 items-center justify-between border-b border-border/80 bg-background/90 px-4 backdrop-blur-xs sm:px-6">
        <BrandMark />
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px]">{children}</div>
      </main>

      <footer className="border-t border-border/60 bg-background/90 px-4 py-3 text-center text-xs text-muted-foreground">
        Powered by Next.js 16 · Better Auth · Drizzle ORM · shadcn/ui
      </footer>
    </div>
  );
}
