import { BellRing, CreditCard, Settings2 } from "lucide-react";

import { TeamSettings } from "@/components/settings/TeamSettings";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function SettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-3xl font-semibold">Workspace settings</h2>
        <p className="text-muted-foreground">
          Configure organization context, alerting behavior, and AI defaults for ComplianceIQ.
        </p>
      </div>

      <Tabs defaultValue="general" className="space-y-5">
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="team">Team</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
          <TabsTrigger value="billing">Billing</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-6">
          <div className="grid gap-6 xl:grid-cols-2">
            <Card className="bg-white/80">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Settings2 className="h-5 w-5 text-cyan-700" />
                  General
                </CardTitle>
                <CardDescription>
                  Core organization context used in prompts, reports, and task generation.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <p>Organization profile, workspace slug, and sector defaults stay centralized here.</p>
                <p>The current scaffold keeps these fields read-only until the full settings mutation layer is added.</p>
                <Badge variant="secondary">Profile editing next phase</Badge>
              </CardContent>
            </Card>

            <Card className="bg-white/80">
              <CardHeader>
                <CardTitle>AI defaults</CardTitle>
                <CardDescription>
                  Claude prompt guidance, escalation posture, and automation preferences.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-muted-foreground">
                <p>Analysis defaults are active globally for this workspace.</p>
                <p>Prompt policy and model configuration are already respected by the analyzer and chat assistant.</p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="team">
          <TeamSettings />
        </TabsContent>

        <TabsContent value="notifications">
          <Card className="bg-white/80">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BellRing className="h-5 w-5 text-compliance-amber" />
                Notifications
              </CardTitle>
              <CardDescription>
                Configure alert channels, weekly summaries, and escalation preferences.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <p>Email and in-app alerting are active. Slack and channel routing can be layered in next.</p>
              <p>Critical regulation alerts already surface on the dashboard command center.</p>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="billing">
          <Card className="bg-white/80">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-compliance-green" />
                Billing
              </CardTitle>
              <CardDescription>
                Plan controls, seat growth, and future subscription management.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <p>Plan-aware UI is ready for Vercel + Supabase deployment, but billing mutations are not connected yet.</p>
              <Badge variant="outline">Current phase: access and team management</Badge>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
