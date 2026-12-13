import { deskTools } from "@/lib/desk-tools";
import { openui } from "@/lib/openui";

export const appTools = {
  ...deskTools,
  ...openui.search.tools(),
} as const;

export const appToolNames = new Set(Object.keys(appTools));
