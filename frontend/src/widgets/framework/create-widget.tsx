import { useConfig } from '@/hooks/use-config';
import { useContext, type ComponentType } from 'react';
import { WidgetInstanceValidationContext } from './widget-instance-validation';
import { useBoundResources, type ResourcesForContract } from './binding';
import type { WidgetContract } from './contract';

export type WidgetProps = { instanceId: string };

/**
 * Build a widget component from a contract and its view.
 *
 * Builds the widget component by:
 *  - finding widget instance bindings in the config
 *  - binding each slot to its RPC via `useBoundResources` = this constructs a `resource`
 *  - rendering the view with the resulting `resources` plus any additional props
 */
export function createWidget<
  C extends WidgetContract,
  ViewProps extends ResourcesForContract<C> & WidgetProps,
>(contract: C, View: ComponentType<ViewProps>) {
  // Props the caller must provide to the widget component.
  // view's props minus the resource keys (createWidget fills those in)
  type PublicProps = Omit<ViewProps, keyof ResourcesForContract<C>> & WidgetProps;

  function BoundWidget(props: PublicProps) {
    const config = useConfig();
    const bound = useBoundResources(contract, config.widgets[props.instanceId].bindings);
    // Caller props spread last so they override bound resources on name collision.
    // Cast is needed because TS can't prove Omit<X,K> & Pick<X,K> === X through generics.
    return <View {...({ ...bound, ...props } as ViewProps)} />;
  }

  function Widget(props: PublicProps) {
    const config = useConfig();
    const validated = useContext(WidgetInstanceValidationContext);
    if (!(props.instanceId in config.widgets)) {
      throw new Error(`Widget instance with ID "${props.instanceId}" is not found in the configuration.`);
    }
    if (!validated) {
      throw new Error('Widgets must be rendered inside a <WidgetGate>.');
    }
    if (!validated.has(props.instanceId)) return null;
    return <BoundWidget {...props} />;
  }

  // Lets a registry of widget components derive its contracts instead of listing them again.
  Widget.contract = contract;
  Widget.displayName = `Widget(${contract.type})`;

  return Widget;
}
