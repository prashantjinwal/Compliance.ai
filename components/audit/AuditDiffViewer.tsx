"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";

const ReactDiffViewer = dynamic(() => import("react-diff-viewer"), {
  ssr: false,
  loading: () => (
    <div className="rounded-[1.25rem] border border-border/70 bg-muted/30 p-4 text-sm text-muted-foreground">
      Loading diff viewer...
    </div>
  )
}) as unknown as ComponentType<Record<string, unknown>>;

function formatJson(value: unknown) {
  return JSON.stringify(value ?? {}, null, 2);
}

export function AuditDiffViewer(props: {
  before?: unknown;
  after?: unknown;
}) {
  if (!props.before && !props.after) {
    return (
      <div className="rounded-[1.25rem] border border-border/70 bg-muted/30 p-4 text-sm text-muted-foreground">
        No structured before/after payload was recorded for this audit event.
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-[1.25rem] border border-border/70 bg-white/90">
      <ReactDiffViewer
        oldValue={formatJson(props.before)}
        newValue={formatJson(props.after)}
        splitView
        disableWordDiff
        hideLineNumbers={false}
        styles={{
          variables: {
            light: {
              diffViewerBackground: "#ffffff",
              diffViewerColor: "#0f172a",
              addedBackground: "#fef3c7",
              addedColor: "#78350f",
              removedBackground: "#f8fafc",
              removedColor: "#64748b",
              wordAddedBackground: "#fde68a",
              wordRemovedBackground: "#e2e8f0",
              gutterBackground: "#f8fafc",
              gutterBackgroundDark: "#f8fafc",
              highlightBackground: "#fffbeb",
              highlightGutterBackground: "#fef3c7",
              codeFoldGutterBackground: "#f8fafc",
              codeFoldBackground: "#f8fafc",
              emptyLineBackground: "#ffffff",
              gutterColor: "#64748b",
              addedGutterBackground: "#fef3c7",
              removedGutterBackground: "#f8fafc",
              removedGutterColor: "#94a3b8",
              addedGutterColor: "#92400e"
            }
          },
          contentText: {
            fontFamily: "monospace",
            fontSize: "12px"
          }
        }}
      />
    </div>
  );
}
