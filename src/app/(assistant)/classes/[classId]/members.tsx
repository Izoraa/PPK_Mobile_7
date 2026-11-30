import { Redirect } from 'expo-router';

/**
 * Peserta kelas dikelola melalui alur koordinasi, bukan oleh Asprak.
 * Route ini tetap dipertahankan agar deep link lama tidak membuka layar CRUD.
 */
export default function ClassMembersScreen() {
  return <Redirect href="/" />;
}
