import { TabSnackbarLayout } from '@/components/common/Snackbar';
import ScheduleScreen from "@/screens/ScheduleScreen";

export default function HomeRoute() {
  return (
    <TabSnackbarLayout>
      <ScheduleScreen />
    </TabSnackbarLayout>
  );
}
