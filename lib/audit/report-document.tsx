import React from "react";
import {
  Document,
  Page,
  StyleSheet,
  Text,
  View
} from "@react-pdf/renderer";

import { humanizeActionCode } from "@/lib/audit/formatters";

type ReportAuditItem = {
  id: string;
  createdAt: Date;
  action: string;
  entityType: string;
  entityLabel: string;
  summary: string;
  user: {
    name: string;
    email: string;
  } | null;
};

const styles = StyleSheet.create({
  page: {
    padding: 28,
    fontSize: 10,
    color: "#0f172a"
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20
  },
  logoWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10
  },
  logoMark: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#0f172a",
    color: "#ffffff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 15,
    fontWeight: 700
  },
  title: {
    fontSize: 18,
    fontWeight: 700
  },
  subtitle: {
    fontSize: 10,
    color: "#475569",
    marginTop: 3
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 18
  },
  statCard: {
    flex: 1,
    border: "1 solid #e2e8f0",
    borderRadius: 8,
    padding: 10,
    backgroundColor: "#f8fafc"
  },
  statLabel: {
    fontSize: 9,
    color: "#64748b",
    marginBottom: 4
  },
  statValue: {
    fontSize: 14,
    fontWeight: 700
  },
  tableHeader: {
    flexDirection: "row",
    borderBottom: "1 solid #cbd5e1",
    borderTop: "1 solid #cbd5e1",
    backgroundColor: "#f8fafc",
    paddingVertical: 8,
    paddingHorizontal: 6
  },
  row: {
    flexDirection: "row",
    borderBottom: "1 solid #e2e8f0",
    paddingVertical: 8,
    paddingHorizontal: 6
  },
  cellTimestamp: {
    width: "16%"
  },
  cellUser: {
    width: "16%"
  },
  cellAction: {
    width: "18%"
  },
  cellEntity: {
    width: "18%"
  },
  cellSummary: {
    width: "32%"
  },
  cellHeader: {
    fontSize: 9,
    fontWeight: 700,
    color: "#334155"
  },
  muted: {
    color: "#64748b"
  }
});

export function AuditReportDocument(props: {
  organizationName: string;
  dateRangeLabel: string;
  generatedAt: string;
  summary: {
    total: number;
    uniqueUsers: number;
    riskEvents: number;
    taskEvents: number;
  };
  items: ReportAuditItem[];
}) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.logoWrap}>
            <View style={styles.logoMark}>
              <Text>{props.organizationName.slice(0, 1).toUpperCase() || "C"}</Text>
            </View>
            <View>
              <Text style={styles.title}>ComplianceIQ Audit Report</Text>
              <Text style={styles.subtitle}>{props.organizationName}</Text>
            </View>
          </View>
          <View>
            <Text style={styles.subtitle}>Range: {props.dateRangeLabel}</Text>
            <Text style={styles.subtitle}>Generated: {props.generatedAt}</Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Total events</Text>
            <Text style={styles.statValue}>{props.summary.total}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Active users</Text>
            <Text style={styles.statValue}>{props.summary.uniqueUsers}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Risk events</Text>
            <Text style={styles.statValue}>{props.summary.riskEvents}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Task events</Text>
            <Text style={styles.statValue}>{props.summary.taskEvents}</Text>
          </View>
        </View>

        <View style={styles.tableHeader}>
          <Text style={[styles.cellTimestamp, styles.cellHeader]}>Timestamp</Text>
          <Text style={[styles.cellUser, styles.cellHeader]}>User</Text>
          <Text style={[styles.cellAction, styles.cellHeader]}>Action</Text>
          <Text style={[styles.cellEntity, styles.cellHeader]}>Entity</Text>
          <Text style={[styles.cellSummary, styles.cellHeader]}>Changes summary</Text>
        </View>

        {props.items.map((item) => (
          <View key={item.id} style={styles.row}>
            <Text style={styles.cellTimestamp}>
              {item.createdAt.toISOString().slice(0, 19).replace("T", " ")}
            </Text>
            <Text style={styles.cellUser}>{item.user?.name ?? item.user?.email ?? "System"}</Text>
            <Text style={styles.cellAction}>{humanizeActionCode(item.action)}</Text>
            <Text style={styles.cellEntity}>
              {item.entityType}
              {"\n"}
              <Text style={styles.muted}>{item.entityLabel}</Text>
            </Text>
            <Text style={styles.cellSummary}>{item.summary}</Text>
          </View>
        ))}
      </Page>
    </Document>
  );
}
