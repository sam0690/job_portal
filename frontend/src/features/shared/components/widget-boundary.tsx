"use client";

import { Component, Suspense, type ReactNode } from "react";
import { AlertCircleIcon, RefreshCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface WidgetErrorBoundaryProps {
  children: ReactNode;
  title?: string;
}

interface WidgetErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class WidgetErrorBoundary extends Component<
  WidgetErrorBoundaryProps,
  WidgetErrorBoundaryState
> {
  state: WidgetErrorBoundaryState = { hasError: false, errorMessage: "" };

  static getDerivedStateFromError(error: unknown): WidgetErrorBoundaryState {
    const message =
      error instanceof Error ? error.message : "Failed to load section";
    return { hasError: true, errorMessage: message };
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: "" });
  };

  render() {
    if (this.state.hasError) {
      return (
        <Card className="border-rose-200 bg-rose-50/40 dark:border-rose-900/50 dark:bg-rose-950/20">
          <CardContent className="flex items-center justify-between gap-4 py-4">
            <div className="flex items-center gap-3 text-sm">
              <AlertCircleIcon className="size-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="font-medium text-foreground">
                  {this.props.title ?? "Unable to load widget"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {this.state.errorMessage}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={this.handleRetry}
              className="shrink-0"
            >
              <RefreshCwIcon className="size-3.5" />
              Retry
            </Button>
          </CardContent>
        </Card>
      );
    }

    return this.props.children;
  }
}

export function WidgetBoundary({
  children,
  fallback,
  errorTitle,
}: {
  children: ReactNode;
  fallback: ReactNode;
  errorTitle?: string;
}) {
  return (
    <WidgetErrorBoundary title={errorTitle}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </WidgetErrorBoundary>
  );
}
