import { createContext } from 'react';
import type { Config } from '@/hooks/use-config';
import { BindingValidationError } from '@/lib/one-liner-router/errors';
import type { RPCsMetadata, StreamsMetadata } from '@/lib/one-liner-router/metadata';
import {
  validateBindings,
  type ExpectedMediaStream,
  type ExpectedRPC,
  type ExpectedStream,
} from '@/lib/one-liner-router/validate-zmq-bindings';
import type { WidgetContract } from './contract';
import { SlotValidationError } from './errors';
import { validateSlotBindings } from './validate-slots';

export const WidgetInstanceValidationContext =
  createContext<ReadonlySet<string> | null>(null);

export function validateWidgetInstances(
  registry: Readonly<Record<string, WidgetContract>>,
  widgets: Config['widgets'],
  rpcs: RPCsMetadata,
  streams: StreamsMetadata,
) {
  let slotError: SlotValidationError | null = null;
  try {
    validateSlotBindings(registry, widgets);
  } catch (error) {
    if (!(error instanceof SlotValidationError)) throw error;
    slotError = error;
  }

  const invalidSlots = new Set(slotError?.issues.map((issue) => issue.instanceId));
  const validIds = new Set<string>();
  const bindingErrors = new Map<string, BindingValidationError>();
  const expectedRPCs: ExpectedRPC[] = [];
  const expectedStreams: (ExpectedStream | ExpectedMediaStream)[] = [];

  for (const [instanceId, widget] of Object.entries(widgets)) {
    const contract = registry[widget.type];
    if (!contract) continue;
    const widgetRPCs: ExpectedRPC[] = [];
    const widgetStreams: (ExpectedStream | ExpectedMediaStream)[] = [];
    // Extract all RPC/stream bindings for this widget
    for (const [slot, spec] of Object.entries(contract.slots)) {
      const name = widget.bindings[slot];
      if (!name) continue;
      if (spec.kind === 'data' || spec.kind === 'action') {
        widgetRPCs.push({ name, params: spec.params, results: spec.results });
      } else if (spec.kind === 'channel') {
        widgetStreams.push({ name, results: spec.results });
      } else if (spec.kind === 'video') {
        widgetStreams.push({ name, results: spec.results, kind: 'video' });
      }
    }

    try {
      validateBindings(widgetRPCs, widgetStreams, rpcs, streams);
    } catch (error) {
      if (!(error instanceof BindingValidationError)) throw error;
      bindingErrors.set(instanceId, error);
      continue;
    }
    if (invalidSlots.has(instanceId)) continue;
    validIds.add(instanceId);
    expectedRPCs.push(...widgetRPCs);
    expectedStreams.push(...widgetStreams);
  }

  return { validIds, slotError, bindingErrors, expectedRPCs, expectedStreams };
}
