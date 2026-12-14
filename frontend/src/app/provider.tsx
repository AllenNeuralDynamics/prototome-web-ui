import { useCallback, useEffect, useId, useState, Suspense } from "react";
import { ErrorDispatch } from "@/components/errors/dispatch";
import { Loader, MantineProvider } from "@mantine/core";
import { Notifications, notifications } from "@mantine/notifications";
import { ErrorBoundary } from "react-error-boundary";
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { queryConfig } from "@/lib/react-query";
import { useThemeStore } from "@/stores/themeStore";
import {
  WidgetGate,
  type WidgetValidationErrors,
} from "@/widgets/framework/gate.tsx";
import { defaultWidgetContractRegistry } from "@/widgets/index.ts";
import { PageModeProvider } from "@/lib/write-token/provider.tsx";
import { recheckWriteToken } from "@/lib/write-token/use-write-token";
import { RPCHttpError } from "@/lib/one-liner-router/errors";
import { NotificationBox } from "@/components/ui/NotificationBox";
import { BindingValidationModal } from "@/components/errors/views/binding-validation-modal";
import { SlotValidationModal } from "@/components/errors/views/slot-validation-modal";

type AppProviderProps = {
  children: React.ReactNode;
};

export const AppProvider = ({ children }: AppProviderProps) => {
  const [queryClient] = useState(() => {
    // Handle 403 - check if the write token was taken
    const onError = (error: unknown) => {
      if (error instanceof RPCHttpError && error.status === 403) {
        recheckWriteToken(client);
      }
    };
    // Create the React Query client with error handling for 403 responses.
    const client = new QueryClient({
      defaultOptions: queryConfig,
      queryCache: new QueryCache({ onError }),
      mutationCache: new MutationCache({ onError }),
    });
    return client;
  });

  const { colorScheme } = useThemeStore();
  const widgetNotificationId = useId();
  const showWidgetValidationErrors = useCallback(
    ({ slotError, bindingErrors }: WidgetValidationErrors) => {
      const slotId = `${widgetNotificationId}-slots`;
      const bindingId = `${widgetNotificationId}-bindings`;
      if (slotError) {
        notifications.show({
          id: slotId,
          title: "Widget slot validation failed",
          message: slotError.message,
          autoClose: false,
          renderNotification: () => (
            <NotificationBox
              title="Widget slot validation failed"
              message={`${slotError.issues.length} slot issue(s) found.`}
              onClose={() => notifications.hide(slotId)}
            >
              <SlotValidationModal issues={slotError.issues} knownTypes={slotError.knownTypes} />
            </NotificationBox>
          ),
        });
      }
      if (bindingErrors.size > 0) {
        const issues = [...bindingErrors].flatMap(([instanceId, error]) =>
          error.issues.map((issue) => ({ instanceId, issue })),
        );
        const message = `${bindingErrors.size} widget(s) could not load; ${issues.length} binding issue(s) found.`;
        notifications.show({
          id: bindingId,
          title: "Widget binding validation failed",
          message,
          renderNotification: () => (
            <NotificationBox
              title="Widget binding validation failed"
              message={message}
              onClose={() => notifications.hide(bindingId)}
            >
              <BindingValidationModal issues={issues} />
            </NotificationBox>
          ),
          autoClose: false,
        });
      }
      return () => {
        notifications.hide(slotId);
        notifications.hide(bindingId);
      };
    },
    [widgetNotificationId],
  );

  // Set root to have "dark" class for tailwind dark mode theming
  useEffect(() => {
    const root = document.documentElement;
    if (colorScheme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [colorScheme]);

  return (
    <MantineProvider forceColorScheme={colorScheme}>
      <Notifications />
      <Suspense
        fallback={
          <div className="flex h-screen w-screen items-center justify-center">
            <Loader color="green" size="xl" />
          </div>
        }
      >
        <ErrorBoundary FallbackComponent={ErrorDispatch}>
          <QueryClientProvider client={queryClient}>
            {/* {import.meta.env.DEV && <ReactQueryDevtools />} */}
            <PageModeProvider>
              <WidgetGate
                registry={defaultWidgetContractRegistry}
                onValidationError={showWidgetValidationErrors}
              >
                {children}
              </WidgetGate>
            </PageModeProvider>
          </QueryClientProvider>
        </ErrorBoundary>
      </Suspense>
    </MantineProvider>
  );
};
