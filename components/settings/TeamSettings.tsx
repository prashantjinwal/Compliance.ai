"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Loader2, MailPlus, Trash2 } from "lucide-react";
import { useState } from "react";
import { UserRole } from "@prisma/client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";

type TeamResponse = {
  organization: {
    id: string;
    name: string;
    plan: string;
  } | null;
  users: Array<{
    id: string;
    name: string;
    email: string;
    role: UserRole;
    avatarUrl: string | null;
    image: string | null;
    emailVerified: string | null;
    lastLoginAt: string | null;
    createdAt: string;
  }>;
  currentUserId: string;
  capabilities: {
    canInvite: boolean;
    canChangeRole: boolean;
    canRemove: boolean;
  };
};

const roleTone: Record<UserRole, string> = {
  ADMIN: "bg-slate-900/10 text-slate-800 border-slate-900/10",
  COMPLIANCE_OFFICER: "bg-cyan-500/10 text-cyan-700 border-cyan-500/20",
  LEGAL_REVIEWER: "bg-compliance-amber/10 text-compliance-amber border-compliance-amber/20",
  VIEWER: "bg-muted text-muted-foreground border-border"
};

async function getJson<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : "Request failed";

    throw new Error(message);
  }

  return payload as T;
}

export function TeamSettings() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<UserRole>(UserRole.VIEWER);

  const teamQuery = useQuery({
    queryKey: ["settings", "team"],
    queryFn: () => getJson<TeamResponse>("/api/settings/team")
  });

  const inviteMutation = useMutation({
    mutationFn: () =>
      getJson<{ success: boolean }>("/api/settings/team", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          email: inviteEmail,
          name: inviteName || undefined,
          role: inviteRole
        })
      }),
    onSuccess: async () => {
      setInviteOpen(false);
      setInviteEmail("");
      setInviteName("");
      setInviteRole(UserRole.VIEWER);
      await queryClient.invalidateQueries({ queryKey: ["settings", "team"] });
      toast({
        title: "Invite sent",
        description: "The user received a ComplianceIQ magic link."
      });
    },
    onError: (error) => {
      toast({
        variant: "destructive",
        title: "Invite failed",
        description: error instanceof Error ? error.message : "Please try again."
      });
    }
  });

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: UserRole }) =>
      getJson<{ success: boolean }>("/api/settings/team", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ userId, role })
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "team"] });
      toast({
        title: "Role updated",
        description: "Team permissions were updated."
      });
    },
    onError: (error) => {
      toast({
        variant: "destructive",
        title: "Role update failed",
        description: error instanceof Error ? error.message : "Please try again."
      });
    }
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) =>
      getJson<{ success: boolean }>("/api/settings/team", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ userId })
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["settings", "team"] });
      toast({
        title: "Member removed",
        description: "The user was removed from this organization."
      });
    },
    onError: (error) => {
      toast({
        variant: "destructive",
        title: "Remove failed",
        description: error instanceof Error ? error.message : "Please try again."
      });
    }
  });

  if (teamQuery.isLoading) {
    return (
      <Card className="bg-white/80">
        <CardHeader>
          <CardTitle>Team</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="flex items-center justify-between rounded-[1.25rem] border p-4">
              <div className="space-y-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-44" />
              </div>
              <Skeleton className="h-10 w-28" />
            </div>
          ))}
        </CardContent>
      </Card>
    );
  }

  if (teamQuery.isError || !teamQuery.data) {
    return (
      <Card className="bg-white/80">
        <CardHeader>
          <CardTitle>Team</CardTitle>
          <CardDescription>The organization roster could not be loaded.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            onClick={() => {
              void teamQuery.refetch();
            }}
            variant="outline"
          >
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  const { users, organization, capabilities, currentUserId } = teamQuery.data;

  return (
    <>
      <Card className="bg-white/80">
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div>
            <CardTitle>Team</CardTitle>
            <CardDescription>
              Manage workspace access for {organization?.name ?? "your organization"}.
            </CardDescription>
          </div>
          <Button
            className="gap-2"
            disabled={!capabilities.canInvite}
            onClick={() => setInviteOpen(true)}
          >
            <MailPlus className="h-4 w-4" />
            Invite member
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {users.map((user) => {
            const initials = user.name
              .split(" ")
              .map((segment) => segment[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();

            return (
              <div
                key={user.id}
                className="flex flex-col gap-4 rounded-[1.5rem] border border-border/70 bg-white/80 p-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="flex items-center gap-3">
                  <Avatar className="h-11 w-11">
                    <AvatarImage
                      alt={user.name}
                      src={user.avatarUrl ?? user.image ?? undefined}
                    />
                    <AvatarFallback>{initials || "CI"}</AvatarFallback>
                  </Avatar>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{user.name}</p>
                      {user.id === currentUserId ? (
                        <Badge variant="secondary">You</Badge>
                      ) : null}
                      <Badge className={roleTone[user.role]} variant="outline">
                        {user.role.replaceAll("_", " ")}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">{user.email}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {user.lastLoginAt
                        ? `Last active ${formatDistanceToNow(new Date(user.lastLoginAt), {
                            addSuffix: true
                          })}`
                        : user.emailVerified
                          ? "Signed in, waiting for next activity"
                          : "Invitation pending"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <Select
                    disabled={!capabilities.canChangeRole || user.id === currentUserId}
                    onValueChange={(value) => {
                      roleMutation.mutate({
                        userId: user.id,
                        role: value as UserRole
                      });
                    }}
                    value={user.role}
                  >
                    <SelectTrigger className="min-w-[210px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.values(UserRole).map((role) => (
                        <SelectItem key={role} value={role}>
                          {role.replaceAll("_", " ")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Button
                    disabled={
                      !capabilities.canRemove ||
                      user.id === currentUserId ||
                      removeMutation.isPending
                    }
                    onClick={() => removeMutation.mutate(user.id)}
                    size="sm"
                    variant="destructive"
                  >
                    {removeMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Dialog onOpenChange={setInviteOpen} open={inviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite member</DialogTitle>
            <DialogDescription>
              ComplianceIQ will create a pending user and send a magic link via Resend.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="invite-name">Name</Label>
              <Input
                id="invite-name"
                onChange={(event) => setInviteName(event.target.value)}
                placeholder="Taylor Morgan"
                value={inviteName}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="invite-email">Email</Label>
              <Input
                id="invite-email"
                onChange={(event) => setInviteEmail(event.target.value)}
                placeholder="taylor@company.com"
                type="email"
                value={inviteEmail}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="invite-role">Role</Label>
              <Select onValueChange={(value) => setInviteRole(value as UserRole)} value={inviteRole}>
                <SelectTrigger id="invite-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.values(UserRole).map((role) => (
                    <SelectItem key={role} value={role}>
                      {role.replaceAll("_", " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              className="w-full"
              disabled={!inviteEmail || inviteMutation.isPending}
              onClick={() => inviteMutation.mutate()}
            >
              {inviteMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <MailPlus className="mr-2 h-4 w-4" />
              )}
              Send invite
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
