import { ArrowUpRight } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";

type MetricCardProps = {
  title: string;
  description: string;
  value: string;
  delta: string;
};

export function MetricCard({ title, description, value, delta }: MetricCardProps) {
  return (
    <Card className="border-white/50 bg-white/80">
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div className="space-y-1">
          <CardDescription>{description}</CardDescription>
          <CardTitle className="text-base">{title}</CardTitle>
        </div>
        <Badge variant="secondary" className="gap-1">
          <ArrowUpRight className="h-3 w-3" />
          {delta}
        </Badge>
      </CardHeader>
      <CardContent>
        <p className="text-4xl font-semibold tracking-tight">{value}</p>
      </CardContent>
    </Card>
  );
}
