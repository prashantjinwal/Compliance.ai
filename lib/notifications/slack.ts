import { format } from "date-fns";
import type { Regulation, RiskItem } from "@prisma/client";

import { env } from "@/lib/utils/env";

export async function sendSlackNotification(params: {
  webhookUrl: string;
  riskItem: RiskItem;
  regulation: Regulation;
}) {
  const deadline = params.riskItem.deadline
    ? format(params.riskItem.deadline, "MMM d, yyyy")
    : "No deadline";
  const deepLink = `${env.NEXT_PUBLIC_APP_URL}/risks?riskId=${params.riskItem.id}`;

  const response = await fetch(params.webhookUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: "New compliance risk detected"
          }
        },
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*Severity*\n${params.riskItem.severity}`
            },
            {
              type: "mrkdwn",
              text: `*Score*\n${params.riskItem.score.toFixed(1)}`
            },
            {
              type: "mrkdwn",
              text: `*Jurisdiction*\n${params.regulation.jurisdiction}`
            },
            {
              type: "mrkdwn",
              text: `*Deadline*\n${deadline}`
            }
          ]
        },
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: params.riskItem.impactSummary
          }
        },
        {
          type: "actions",
          elements: [
            {
              type: "button",
              text: {
                type: "plain_text",
                text: "View in ComplianceIQ"
              },
              url: deepLink
            }
          ]
        }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`Slack webhook failed: ${response.status} ${await response.text()}`);
  }
}
