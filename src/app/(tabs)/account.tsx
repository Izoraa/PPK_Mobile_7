import { TabSnackbarLayout } from '@/components/common/Snackbar';
import AccountScreen from '@/features/auth/components/AccountScreen';

export default function AccountTab() {
  return (
    <TabSnackbarLayout>
      <AccountScreen />
    </TabSnackbarLayout>
  );
}
