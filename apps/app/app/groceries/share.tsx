import { router } from 'expo-router';
import { GroceriesSharePanel } from '../../components/groceries/GroceriesSharePanel';

/** /groceries/share (spec 072): share the list by link, or copy it as text, a sheet over Groceries. */
export default function ShareGroceriesRoute() {
  return <GroceriesSharePanel onClose={() => router.back()} />;
}
