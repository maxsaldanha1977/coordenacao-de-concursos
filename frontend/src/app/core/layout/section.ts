export type Section =
    | "dashboard"
    | "events"
    | "operations"
    | "profile"
    | "my-events"
    | "payments"
    | "participants"
    | "functions"
    | "admin"
    | "master-coordinators"
    | "master-finance"
    | "master-logs"
    | "board-members"
    | "board-report";

export const sectionIcons: Record<Section, string> = {
  dashboard: "space_dashboard",
  events: "event",
  operations: "event",
  profile: "person",
  "my-events": "event_available",
  payments: "payments",
  participants: "groups",
  functions: "badge",
  admin: "admin_panel_settings",
  "master-coordinators": "supervisor_account",
  "master-finance": "account_balance_wallet",
  "master-logs": "history",
  "board-members": "business_center",
  "board-report": "assessment",
};
