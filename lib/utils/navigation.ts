import {
  AlertTriangle,
  ClipboardCheck,
  Gavel,
  LayoutDashboard,
  MessageSquareText,
  Settings,
  ShieldCheck
} from "lucide-react";

export const dashboardNavigation = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard
  },
  {
    href: "/risks",
    label: "Risks",
    icon: AlertTriangle
  },
  {
    href: "/tasks",
    label: "Tasks",
    icon: ClipboardCheck
  },
  {
    href: "/regulations",
    label: "Regulations",
    icon: Gavel
  },
  {
    href: "/chat",
    label: "Assistant",
    icon: MessageSquareText
  },
  {
    href: "/audit",
    label: "Audit",
    icon: ShieldCheck
  },
  {
    href: "/settings",
    label: "Settings",
    icon: Settings
  }
] as const;

export const protectedRoutes = dashboardNavigation.map((item) => item.href);
