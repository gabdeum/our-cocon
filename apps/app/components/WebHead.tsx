import type { ReactNode } from 'react';
import { Platform } from 'react-native';
import Head from 'expo-router/head';

/**
 * The page's <head> (title, robots), on the web only. On iOS, expo-router's Head drives Handoff,
 * which needs a hosted origin in app.json; without one it shows an alert on every render.
 */
export function WebHead({ children }: { children: ReactNode }) {
  return Platform.OS === 'web' ? <Head>{children}</Head> : null;
}
