"use client";

import { AlertTriangle } from "lucide-react";
import React from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type Props = {
  children: React.ReactNode;
  title?: string;
};

type State = {
  hasError: boolean;
};

export class DashboardErrorBoundary extends React.Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false
    };
  }

  static getDerivedStateFromError() {
    return {
      hasError: true
    };
  }

  private handleRetry = () => {
    this.setState({
      hasError: false
    });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <Card className="border-compliance-red/20 bg-compliance-red/5">
        <CardContent className="flex flex-col gap-4 p-6">
          <div className="flex items-start gap-3">
            <div className="rounded-full bg-compliance-red/10 p-2 text-compliance-red">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <p className="font-medium text-foreground">
                {this.props.title ?? "This panel hit an unexpected error"}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Retry the panel to continue loading dashboard data.
              </p>
            </div>
          </div>
          <div>
            <Button variant="outline" onClick={this.handleRetry}>
              Retry panel
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }
}
