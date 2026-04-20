import { type TaskPriority, type TaskStatus } from "@prisma/client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";

type TaskItem = {
  title: string;
  owner: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
};

export function TaskList({ tasks }: { tasks: TaskItem[] }) {
  return (
    <Card className="bg-white/80">
      <CardHeader>
        <CardTitle>Upcoming actions</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {tasks.map((task, index) => (
          <div key={task.title}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-medium">{task.title}</p>
                <p className="text-sm text-muted-foreground">
                  {task.owner} | Due {task.dueDate}
                </p>
              </div>
              <div className="flex gap-2">
                <Badge variant="outline">{task.priority}</Badge>
                <Badge variant={task.status === "DONE" ? "secondary" : "default"}>
                  {task.status.replaceAll("_", " ")}
                </Badge>
              </div>
            </div>
            {index < tasks.length - 1 ? <Separator className="mt-4" /> : null}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
