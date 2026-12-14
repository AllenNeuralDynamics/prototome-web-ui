import { Button, Modal } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import type { SlotIssue } from "@/widgets/framework/errors";
import { SlotValidationDetails } from "./slot-validation";

type SlotValidationModalProps = {
  issues: readonly SlotIssue[];
  knownTypes: readonly string[];
};

export function SlotValidationModal({ issues, knownTypes }: SlotValidationModalProps) {
  const [opened, { open, close }] = useDisclosure(false);
  return (
    <>
      <Modal opened={opened} onClose={close} title="Slot validation issues" size="xl">
        <SlotValidationDetails issues={issues} knownTypes={knownTypes} />
      </Modal>
      <Button size="xs" variant="light" onClick={open}>View details</Button>
    </>
  );
}
