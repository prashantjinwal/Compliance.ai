import { CheckCircle2, ListTodo, Timer } from "lucide-react";

import { TaskList } from "@/components/tasks/task-list";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { taskRows } from "@/lib/utils/demo-data";

export default function TasksPage() {
  return (
    <div className="space-y-6">
      <div>
        <Badge variant="secondary">Task orchestration</Badge>
        <h2 className="mt-3 text-3xl font-semibold">Action center</h2>
        <p className="text-muted-foreground">
          BullMQ job outputs become trackable remediation tasks with owners, due dates, and status.
        </p>
      </div>

      <Tabs defaultValue="queue">
        <TabsList>
          <TabsTrigger value="queue">Queue</TabsTrigger>
          <TabsTrigger value="throughput">Throughput</TabsTrigger>
        </TabsList>
        <TabsContent value="queue" className="space-y-6">
          <TaskList tasks={taskRows} />
        </TabsContent>
        <TabsContent value="throughput" className="grid gap-4 md:grid-cols-3">
          <Card className="bg-white/80">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ListTodo className="h-4 w-4" />
                Generated today
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-semibold">17</p>
            </CardContent>
          </Card>
          <Card className="bg-white/80">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CheckCircle2 className="h-4 w-4" />
                Closed this week
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-semibold">43</p>
            </CardContent>
          </Card>
          <Card className="bg-white/80">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Timer className="h-4 w-4" />
                Median completion
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-4xl font-semibold">2.8d</p>
            </CardContent>
          </Card>
          <Card className="bg-white/80 md:col-span-3">
            <CardHeader>
              <CardTitle>Pipeline preview</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2">
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
              <Skeleton className="h-24" />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
