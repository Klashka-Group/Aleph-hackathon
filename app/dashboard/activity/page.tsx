import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAgentByOwner, getRecentEvents } from "@/lib/dashboard-data";
import { getSessionAddress } from "@/lib/auth";
import { ActivityFeed } from "@/components/dashboard/activity-feed";
import { ActivityCharts } from "@/components/dashboard/activity-charts";

export const dynamic = "force-dynamic";

export default async function ActivityPage() {
  const walletAddress = await getSessionAddress();
  if (!walletAddress) return null;
  const agent = await getAgentByOwner(walletAddress);
  if (!agent) return null;

  const events = await getRecentEvents(agent.id, 200);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <Card size="sm">
        <CardHeader>
          <CardTitle className="text-base">Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <ActivityCharts events={events} />
        </CardContent>
      </Card>

      <Card size="sm" className="min-h-0 flex-1">
        <CardHeader>
          <CardTitle className="text-base">Activity feed</CardTitle>
        </CardHeader>
        <CardContent className="min-h-0 flex-1">
          <ActivityFeed events={events} />
        </CardContent>
      </Card>
    </div>
  );
}
