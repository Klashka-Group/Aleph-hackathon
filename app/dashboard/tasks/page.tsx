import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getPrimaryAgent, getTasks } from "@/lib/dashboard-data";
import { NewTaskForm } from "@/components/dashboard/new-task-form";

export const dynamic = "force-dynamic";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  PENDING: "outline",
  RUNNING: "default",
  COMPLETED: "secondary",
  FAILED: "destructive",
};

export default async function TasksPage() {
  const agent = await getPrimaryAgent();
  if (!agent) return null;

  const tasks = await getTasks(agent.id);

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Give the agent a new task</CardTitle>
        </CardHeader>
        <CardContent>
          <NewTaskForm agentId={agent.id} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Task history</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {tasks.length === 0 && <p className="text-sm text-muted-foreground">No tasks yet.</p>}
          {tasks.map((task) => (
            <div key={task.id} className="flex flex-col gap-1 rounded-md border p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">{task.title}</p>
                <Badge variant={STATUS_VARIANT[task.status] ?? "outline"}>{task.status}</Badge>
              </div>
              {task.result && <p className="text-sm text-muted-foreground">{task.result}</p>}
              <p className="text-xs text-muted-foreground">
                {new Date(task.created_at).toLocaleString()}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
