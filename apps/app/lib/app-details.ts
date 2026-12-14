import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import type { AppDetails } from '@cocon/schemas';

const known = (value: string | number | null | undefined) => (value === null || value === undefined || String(value).trim() === '' ? 'unknown' : String(value).trim());

/**
 * FR-004: what "Include app details" and "Copy app details" give: the app's version, the platform,
 * the OS and its version, the device model and the app's language. Never plans, recipes, names or
 * anything else of the family's. The build number needs a native package (Q11, 032-later).
 */
export function appDetails(language: string): AppDetails {
  return {
    version: known(Constants.expoConfig?.version),
    platform: Platform.OS,
    os: known([Device.osName, Device.osVersion].filter(Boolean).join(' ')),
    device: known(Device.modelName),
    language,
  };
}

/** FR-007: the same as plain text, one per line. */
export const appDetailsText = (d: AppDetails) =>
  [`Our Cocon ${d.build ? `${d.version} (${d.build})` : d.version}`, `Platform: ${d.platform}`, `OS: ${d.os}`, `Device: ${d.device}`, `Language: ${d.language}`].join('\n');
