import { CloseButton, Group, Paper, Stack, Text } from "@mantine/core";
import type { ReactNode } from "react";

type NotificationBoxProps = {
  title: string;
  message: string;
  onClose: () => void;
  children?: ReactNode;
};

export function NotificationBox({ title, message, onClose, children }: NotificationBoxProps) {
  return (
    <Paper shadow="md" withBorder p="md">
      <Group align="flex-start" justify="space-between" wrap="nowrap">
        <Stack gap="xs">
          <Text fw={700}>{title}</Text>
          <Text size="sm">{message}</Text>
          {children}
        </Stack>
        <CloseButton aria-label="Close notification" onClick={onClose} />
      </Group>
    </Paper>
  );
}