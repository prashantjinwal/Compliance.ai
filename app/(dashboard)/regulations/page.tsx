import { Filter, Globe2 } from "lucide-react";

import { RegulationsTable } from "@/components/regulations/regulations-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { regulationRows } from "@/lib/utils/demo-data";

export default function RegulationsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-[2rem] border bg-white/80 p-6 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <Badge variant="secondary" className="gap-2">
            <Globe2 className="h-3.5 w-3.5" />
            Multi-jurisdiction ingestion
          </Badge>
          <h2 className="mt-3 text-3xl font-semibold">Regulation intelligence</h2>
          <p className="text-muted-foreground">
            Monitor feeds, compare diffs, chunk documents, and persist retrieval-ready context in pgvector.
          </p>
        </div>
        <div className="flex gap-3">
          <Select defaultValue="all">
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Framework" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All frameworks</SelectItem>
              <SelectItem value="gdpr">GDPR</SelectItem>
              <SelectItem value="sec">SEC</SelectItem>
              <SelectItem value="dora">DORA</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" className="gap-2">
            <Filter className="h-4 w-4" />
            Filters
          </Button>
        </div>
      </div>

      <RegulationsTable rows={regulationRows} />

      <Card className="bg-white/80">
        <CardHeader>
          <CardTitle>Ingestion pipeline summary</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-4">
          <div className="rounded-2xl border p-4">
            <p className="text-sm text-muted-foreground">Sources</p>
            <p className="mt-2 text-3xl font-semibold">9</p>
          </div>
          <div className="rounded-2xl border p-4">
            <p className="text-sm text-muted-foreground">Pending jobs</p>
            <p className="mt-2 text-3xl font-semibold">6</p>
          </div>
          <div className="rounded-2xl border p-4">
            <p className="text-sm text-muted-foreground">New chunks today</p>
            <p className="mt-2 text-3xl font-semibold">412</p>
          </div>
          <div className="rounded-2xl border p-4">
            <p className="text-sm text-muted-foreground">Average ingest latency</p>
            <p className="mt-2 text-3xl font-semibold">11m</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
