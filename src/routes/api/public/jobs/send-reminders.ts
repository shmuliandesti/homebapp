import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Runs once a minute: wakes the devices of every family with a reminder that has come due.
export const Route = createFileRoute("/api/public/jobs/send-reminders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        try {
          const push = await import("@/lib/push.server");
          return Response.json({ success: true, ...(await push.sendDue()) });
        } catch (error) {
          console.error("Sending reminders failed", error);
          return Response.json({ success: false }, { status: 500 });
        }
      },
    },
  },
});
