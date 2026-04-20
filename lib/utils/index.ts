import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const riskTone = {
  LOW: "bg-compliance-green/10 text-compliance-green border-compliance-green/20",
  MEDIUM: "bg-compliance-amber/10 text-compliance-amber border-compliance-amber/20",
  HIGH: "bg-orange-500/10 text-orange-700 border-orange-500/20",
  CRITICAL: "bg-compliance-red/10 text-compliance-red border-compliance-red/20",
  INFORMATIONAL: "bg-sky-500/10 text-sky-700 border-sky-500/20"
} as const;

export const taskTone = {
  TODO: "secondary",
  IN_PROGRESS: "default",
  BLOCKED: "destructive",
  DONE: "outline",
  CANCELLED: "outline"
} as const;
