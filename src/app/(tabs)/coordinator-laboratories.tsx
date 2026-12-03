import { TabSnackbarLayout } from '@/components/common/Snackbar';
import MapsScreen from '@/features/geotag/screens/MapsScreen';

export default function CoordinatorLaboratoriesTab() {
  return (
    <TabSnackbarLayout>
      <MapsScreen />
    </TabSnackbarLayout>
  );
}
