import { useConfig } from "@/hooks/use-config";
import { useEffect, useMemo } from "react";
import { OneLinerGate } from "@/lib/one-liner-router/gate";
import {
  useRPCsMetadata,
  useStreamsMetadata,
} from "@/lib/one-liner-router/metadata";
import type { WidgetContract } from "./contract";
import type { SlotValidationError } from "./errors";
import type { BindingValidationError } from "@/lib/one-liner-router/errors";
import {
  WidgetInstanceValidationContext,
  validateWidgetInstances,
} from "./widget-instance-validation";

export type WidgetValidationErrors = {
  slotError: SlotValidationError | null;
  bindingErrors: ReadonlyMap<string, BindingValidationError>;
};

type WidgetGateProps = {
  registry: Readonly<Record<string, WidgetContract>>;
  children: React.ReactNode;
  /** May return cleanup to remove error UI when validation changes or the gate unmounts. */
  onValidationError?: (errors: WidgetValidationErrors) => void | (() => void);
};

/**
 * Validate configured instances against contracts and backend metadata. Only
 * passing instance IDs and their transport requirements reach the widget tree.
 */
export const WidgetGate = ({
  registry,
  children,
  onValidationError,
}: WidgetGateProps) => {
  // Get config (mapping of slot resources to zmq call_names)
  const config = useConfig();
  const { data: rpcs } = useRPCsMetadata();
  const { data: streams } = useStreamsMetadata();

  // validate widget instances and get all errors
  const {
    validIds,
    slotError,
    bindingErrors,
    expectedRPCs,
    expectedStreams,
  } = useMemo(
    () => validateWidgetInstances(registry, config.widgets, rpcs, streams),
    [registry, config.widgets, rpcs, streams],
  );

  useEffect(() => {
    // If there are no validation errors, do nothing
    if (!slotError && bindingErrors.size === 0) return;

    // Call the onValidationError callback with the current errors, if provided
    return onValidationError?.({ slotError: slotError, bindingErrors });
  }, [onValidationError, slotError, bindingErrors]);

  return (
    // Provide the set of valid widget instance IDs to the widget tree via context
    <WidgetInstanceValidationContext.Provider value={validIds}>
      <OneLinerGate
        expectedRPCs={expectedRPCs}
        expectedStreams={expectedStreams}
        validate={false}
      >
        {children}
      </OneLinerGate>
    </WidgetInstanceValidationContext.Provider>
  );
};
