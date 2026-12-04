import {
  LassoCameraWidget,
  LassoControlWidget,
  WaferCalibrationWidget,
} from "@/widgets";

import { Container, Divider, SimpleGrid, Stack } from "@mantine/core";

// One page serves both lassos: instance 1 is the left lasso, 2 the right.
// The config binds lassoCamera<n>, lassoControl<n> and waferCalibration<n>.
export const PylassoPage = ({ instance = 1 }: { instance?: 1 | 2 }) => {
  return (
    <Container fluid px="md">
      <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md" verticalSpacing="md">
        <Stack>
          <LassoCameraWidget instanceId={`lassoCamera${instance}`} />
          <Divider />
          <LassoControlWidget instanceId={`lassoControl${instance}`} />
          {/* <LassoCamera />
          <LassoControl /> */}
        </Stack>
        <WaferCalibrationWidget instanceId={`waferCalibration${instance}`} />
        {/* <WaferCalibrationControl /> */}
      </SimpleGrid>
    </Container>
  );
};
