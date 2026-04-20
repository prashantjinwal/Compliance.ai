import { type RiskSeverity, type RiskStatus } from "@prisma/client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { riskTone } from "@/lib/utils";

type RiskRow = {
  title: string;
  category: string;
  severity: RiskSeverity;
  status: RiskStatus;
  owner: string;
  score: number;
};

export function RiskTable({ rows }: { rows: RiskRow[] }) {
  return (
    <Card className="bg-white/80">
      <CardHeader>
        <CardTitle>Top exposures</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Risk</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Severity</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Owner</TableHead>
              <TableHead className="text-right">Score</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.title}>
                <TableCell className="font-medium">{row.title}</TableCell>
                <TableCell>{row.category}</TableCell>
                <TableCell>
                  <Badge variant="outline" className={riskTone[row.severity]}>
                    {row.severity}
                  </Badge>
                </TableCell>
                <TableCell>{row.status.replaceAll("_", " ")}</TableCell>
                <TableCell>{row.owner}</TableCell>
                <TableCell className="text-right">{row.score.toFixed(2)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
