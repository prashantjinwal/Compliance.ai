"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Shield } from "lucide-react";
import { signOut, useSession } from "next-auth/react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "@/components/layout/NotificationBell";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { dashboardNavigation } from "@/lib/utils/navigation";

function SidebarLinks() {
  const pathname = usePathname();

  return (
    <nav className="space-y-2">
      {dashboardNavigation.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href;

        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-3 rounded-[1rem] px-4 py-3 text-sm font-medium transition-colors",
              active
                ? "bg-sidebar-primary text-sidebar-primary-foreground"
                : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            )}
          >
            <Icon className="h-4 w-4" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function ProfileMenu() {
  const { data } = useSession();
  const initials = data?.user?.name
    ?.split(" ")
    .map((segment) => segment[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button aria-label="User menu" variant="ghost" className="h-auto rounded-full px-2 py-2">
          <Avatar>
            <AvatarImage src={data?.user?.avatarUrl ?? data?.user?.image ?? undefined} alt={data?.user?.name ?? "User"} />
            <AvatarFallback>{initials || "CI"}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>
          <div className="space-y-1">
            <p className="font-medium">{data?.user?.name ?? "Compliance analyst"}</p>
            <p className="text-xs text-muted-foreground">{data?.user?.email ?? "demo@complianceiq.ai"}</p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/settings">Workspace settings</Link>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/login" })}>
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppSidebar() {
  return (
    <>
      <aside className="hidden w-80 shrink-0 border-r border-sidebar-border bg-sidebar px-6 py-8 lg:flex lg:flex-col">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sidebar-primary text-sidebar-primary-foreground">
            <Shield className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.24em] text-sidebar-foreground/60">ComplianceIQ</p>
            <p className="text-lg font-semibold text-sidebar-foreground">AI Compliance OS</p>
          </div>
        </div>
        <SidebarLinks />
        <div className="mt-auto">
          <Separator className="mb-4 bg-sidebar-border" />
          <div className="rounded-[1.5rem] border border-sidebar-border bg-sidebar-accent p-4 text-sidebar-foreground">
            <p className="text-sm font-medium">Automation coverage</p>
            <p className="mt-2 text-3xl font-semibold">82%</p>
            <p className="mt-2 text-sm text-sidebar-foreground/70">
              Claude-assisted triage and task generation are active for all monitored frameworks.
            </p>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b bg-background/80 px-4 py-4 backdrop-blur lg:hidden">
        <div className="flex items-center gap-3">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon">
                <Menu className="h-5 w-5" />
                <span className="sr-only">Open navigation</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="border-r p-0">
              <SheetHeader className="border-b p-6">
                <SheetTitle>ComplianceIQ</SheetTitle>
                <SheetDescription>Navigate the compliance workspace.</SheetDescription>
              </SheetHeader>
              <div className="p-6">
                <SidebarLinks />
              </div>
            </SheetContent>
          </Sheet>
          <div>
            <p className="text-sm font-semibold">ComplianceIQ</p>
            <p className="text-xs text-muted-foreground">AI compliance operations</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <NotificationBell />
          <ProfileMenu />
        </div>
      </header>
    </>
  );
}

export function DashboardTopbar() {
  return (
    <div className="hidden items-center justify-between border-b bg-background/70 px-8 py-5 backdrop-blur lg:flex">
      <div>
        <p className="text-sm uppercase tracking-[0.28em] text-muted-foreground">Control center</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">ComplianceIQ dashboard</h1>
      </div>
      <div className="flex items-center gap-3">
        <NotificationBell />
        <ProfileMenu />
      </div>
    </div>
  );
}
