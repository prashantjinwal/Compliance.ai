"use client";

import { useState } from "react";
import { ArrowRight, Mail, Shield, Sparkles } from "lucide-react";
import { signIn } from "next-auth/react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";

type LoginFormProps = {
  googleEnabled: boolean;
  magicLinkEnabled: boolean;
  callbackUrl?: string;
};

export function LoginForm({
  googleEnabled,
  magicLinkEnabled,
  callbackUrl = "/dashboard"
}: LoginFormProps) {
  const [email, setEmail] = useState("");
  const [pendingProvider, setPendingProvider] = useState<"google" | "resend" | null>(null);

  async function handleGoogleSignIn() {
    setPendingProvider("google");
    await signIn("google", { callbackUrl });
  }

  async function handleMagicLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!email) {
      toast({
        title: "Email required",
        description: "Enter your work email to receive a magic link.",
        variant: "destructive"
      });
      return;
    }

    setPendingProvider("resend");

    await signIn("resend", {
      email,
      callbackUrl,
      redirect: false
    });

    setPendingProvider(null);
    toast({
      title: "Magic link sent",
      description: `Check ${email} for your ComplianceIQ sign-in link.`
    });
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.2fr_0.8fr]">
      <section className="relative hidden overflow-hidden bg-slate-950 px-10 py-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.22),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(59,130,246,0.24),transparent_28%)]" />
        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-400/20 text-cyan-200">
            <Shield className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-cyan-100/70">ComplianceIQ</p>
            <p className="text-lg font-semibold">AI Compliance Management</p>
          </div>
        </div>
        <div className="relative z-10 max-w-xl space-y-6">
          <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-cyan-100">
            <Sparkles className="h-4 w-4" />
            Production scaffold for Next.js, Supabase, Prisma, BullMQ, and Claude
          </p>
          <h1 className="text-5xl font-semibold leading-tight">
            Ship audit-ready compliance operations with AI-first workflows.
          </h1>
          <p className="text-lg text-slate-300">
            Monitor regulations, score exposure, generate remediation tasks, and keep evidence trails in one workspace.
          </p>
        </div>
        <div className="relative z-10 grid grid-cols-3 gap-4 text-sm">
          <div className="rounded-[1.5rem] border border-white/10 bg-white/5 p-4">
            <p className="text-2xl font-semibold">146</p>
            <p className="mt-1 text-slate-300">Tracked regulations</p>
          </div>
          <div className="rounded-[1.5rem] border border-white/10 bg-white/5 p-4">
            <p className="text-2xl font-semibold">82%</p>
            <p className="mt-1 text-slate-300">Automation coverage</p>
          </div>
          <div className="rounded-[1.5rem] border border-white/10 bg-white/5 p-4">
            <p className="text-2xl font-semibold">4h</p>
            <p className="mt-1 text-slate-300">Mean update triage</p>
          </div>
        </div>
      </section>

      <section className="flex items-center justify-center px-6 py-12 lg:px-12">
        <Card className="w-full max-w-md bg-white/90">
          <CardHeader className="space-y-3">
            <CardTitle className="text-3xl">Sign in</CardTitle>
            <CardDescription>
              Use Google SSO or a passwordless magic link to access the ComplianceIQ workspace.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-3">
              <Button
                className="w-full justify-between"
                onClick={handleGoogleSignIn}
                disabled={!googleEnabled || pendingProvider !== null}
                variant="outline"
              >
                Continue with Google
                <ArrowRight className="h-4 w-4" />
              </Button>
              {!googleEnabled ? (
                <p className="text-sm text-muted-foreground">
                  Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to enable Google OAuth.
                </p>
              ) : null}
            </div>

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-white px-2 text-muted-foreground">Or use email</span>
              </div>
            </div>

            <form className="space-y-4" onSubmit={handleMagicLink}>
              <div className="space-y-2">
                <Label htmlFor="email">Work email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="compliance@company.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
              <Button className="w-full justify-between" disabled={!magicLinkEnabled || pendingProvider !== null}>
                Send magic link
                <Mail className="h-4 w-4" />
              </Button>
              {!magicLinkEnabled ? (
                <p className="text-sm text-muted-foreground">
                  Set `RESEND_API_KEY` and `EMAIL_FROM` to enable passwordless email login.
                </p>
              ) : null}
            </form>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
