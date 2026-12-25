import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { StyleSheet } from 'react-native';
import { ThemeProvider } from '../ThemeProvider';
import { Text } from './Text';
import { Icon } from './Icon';

afterEach(cleanup);

it('renders text in the Nunito file for its weight', () => {
  render(
    <ThemeProvider>
      <Text variant="displayXl">Groceries</Text>
      <Icon name="home" />
    </ThemeProvider>,
  );
  const el = screen.getByText('Groceries');
  expect(getComputedStyle(el).fontFamily).toBe('Nunito_900Black');
  expect(getComputedStyle(el).fontSize).toBe('32px');
});

// React Native on the iPhone runs `fontVariant.split` on an explicit `undefined`: a text that stopped
// being tabular (Home's cooking card, its timer paused or stopped) crashed the app. The web doesn't,
// so this checks the style itself.
it('leaves fontVariant out when the text is not tabular', () => {
  const styleOf = (tabular?: boolean) => StyleSheet.flatten(Text({ children: '12:40', tabular }).props.style);
  expect(styleOf(true)).toHaveProperty('fontVariant', ['tabular-nums']);
  expect(Object.keys(styleOf(false))).not.toContain('fontVariant');
  expect(Object.keys(styleOf())).not.toContain('fontVariant');
});
