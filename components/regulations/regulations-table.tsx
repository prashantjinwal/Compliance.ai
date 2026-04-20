import { type RegulationStatus } from "@prisma/client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type RegulationRow = {
  title: string;
  framework: string;
  jurisdiction: string;
  updatedAt: string;
  status: RegulationStatus;
};

export function RegulationsTable({ rows }: { rows: RegulationRow[] }) {
  return (
    <Card className="bg-white/80">
      <CardHeader>
        <CardTitle>Monitored regulations</CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Regulation</TableHead>
              <TableHead>Framework</TableHead>
              <TableHead>Jurisdiction</TableHead>
              <TableHead>Last update</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.title}>
                <TableCell className="font-medium">{row.title}</TableCell>
                <TableCell>{row.framework}</TableCell>
                <TableCell>{row.jurisdiction}</TableCell>
                <TableCell>{row.updatedAt}</TableCell>
                <TableCell>
                  <Badge variant={row.status === "ACTIVE" ? "secondary" : "outline"}>
                    {row.status.replaceAll("_", " ")}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
