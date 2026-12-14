import { useDisclosure } from "@mantine/hooks";
import { Modal, Button, Code, Stack, Text } from "@mantine/core";
import type { BindingIssue } from "@/lib/one-liner-router/errors";
import { BindingIssues } from "./binding-validation";

type BindingValidationModalProps = {
  issues: readonly { instanceId: string; issue: BindingIssue }[];
};

export function BindingValidationModal({ issues }: BindingValidationModalProps) {
  const [opened, { open, close }] = useDisclosure(false);
  const grouped = new Map<string, BindingIssue[]>();
  for (const { instanceId, issue } of issues) {
    const widgetIssues = grouped.get(instanceId) ?? [];
    widgetIssues.push(issue);
    grouped.set(instanceId, widgetIssues);
  }

  return (
    <>
      <Modal opened={opened} onClose={close} title="Binding validation issues" size="xl">
        <Stack>
          {issues.length === 0 && <Text>No binding issues found.</Text>}
          {[...grouped].map(([instanceId, widgetIssues]) => (
            <div key={instanceId}>
              <Text fw={600} mb="xs">
                Widget <Code>{instanceId}</Code> ({widgetIssues.length} issue(s))
              </Text>
              <BindingIssues issues={widgetIssues} />
            </div>
          ))}
        </Stack>
      </Modal>
      <Button size="xs" variant="light" onClick={open}>View details</Button>
    </>
  );
}
