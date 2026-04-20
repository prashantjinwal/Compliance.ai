import { Plus, Sparkles } from "lucide-react";

import { RiskTable } from "@/components/risks/risk-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { riskRows } from "@/lib/utils/demo-data";

export default function RisksPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <Badge variant="secondary" className="gap-2">
            <Sparkles className="h-3.5 w-3.5" />
            AI-assisted risk scoring
          </Badge>
          <h2 className="mt-3 text-3xl font-semibold">Risk register</h2>
          <p className="text-muted-foreground">
            Review model-scored issues, trace them back to regulation changes, and assign owners.
          </p>
        </div>
        <Dialog>
          <DialogTrigger asChild>
            <Button className="gap-2">
              <Plus className="h-4 w-4" />
              New risk
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create risk entry</DialogTitle>
              <DialogDescription>
                Capture the issue details now. Later we can connect this form to Prisma mutations.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="risk-title">Title</Label>
                <Input id="risk-title" placeholder="Vendor due diligence evidence gap" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="risk-category">Category</Label>
                <Select>
                  <SelectTrigger id="risk-category">
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="third-party-risk">Third-party risk</SelectItem>
                    <SelectItem value="privacy">Privacy</SelectItem>
                    <SelectItem value="records">Books and records</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="risk-description">Description</Label>
                <Textarea
                  id="risk-description"
                  placeholder="Describe the regulatory exposure, impacted controls, and business context."
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline">Cancel</Button>
              <Button>Create draft</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <RiskTable rows={riskRows} />
    </div>
  );
}
