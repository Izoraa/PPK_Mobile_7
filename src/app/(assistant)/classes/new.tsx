import { Redirect } from 'expo-router';

/**
 * Pembuatan kelas dikelola oleh koordinator, bukan oleh Asprak.
 * Route tetap dipertahankan agar deep link lama tidak membuka form pembuatan kelas.
 */
export default function CreateClassScreen() {
  return <Redirect href="/" />;
}
