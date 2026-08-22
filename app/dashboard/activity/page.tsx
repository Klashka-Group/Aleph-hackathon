import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getPrimaryAgent, getRecentEvents } from "@/lib/dashboard-data";
import { ActivityFeed } from "@/components/dashboard/activity-feed";

export const dynamic = "force-dynamic";

export default async function ActivityPage() {
  const agent = await getPrimaryAgent();
  if (!agent) return null;

  const events = await getRecentEvents(agent.id, 100);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Activity feed</CardTitle>
      </CardHeader>
      <CardContent>
        <ActivityFeed events={events} />
      </CardContent>
    </Card>
  );
}
