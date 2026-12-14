import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useReduceMotion } from '../reduceMotion';
import { theme } from '../theme';

export interface LoadingScreenProps {
  /** For screen readers: "Loading". */
  label: string;
  /**
   * The mark's box, in px: the iPhone splash's (200) on iOS, so the splash hands over without a
   * jump; the web's loading screen's (160, public/index.html) on the web.
   */
  size?: number;
}

const POD =
  'M49.556 125.379 C43.420 126.967 38.176 132.917 35.309 139.438 C31.580 147.922 31.873 157.373 33.104 166.527 C35.187 182.014 39.957 196.651 47.452 209.943 C60.864 233.726 83.004 253.207 108.485 263.634 C164.395 286.511 236.390 265.795 267.869 213.875 C275.659 201.024 280.968 186.262 284.632 171.726 C286.816 163.058 288.416 154.471 286.984 145.486 C285.826 138.221 282.685 130.696 277.198 127.285 C271.041 123.459 261.929 124.811 254.768 128.913 C248.757 132.356 244.119 137.735 239.310 142.710 C229.649 152.704 219.294 161.066 207.638 168.133 C194.777 175.931 180.331 182.153 165.464 183.563 C149.407 185.085 132.858 180.994 118.465 173.399 C106.009 166.826 95.168 157.629 85.648 147.266 C80.989 142.196 76.647 136.846 71.052 132.448 C64.611 127.383 56.510 123.579 49.556 125.379 Z';

/** The pea's travel each way, in the mark's 320 units (design/brand/logo-loading.svg). */
const BOB = 12;
const HALF = 900;

/**
 * LoadingScreen README: the Peapod loading mark (design/brand/logo-loading.svg) over the whole
 * screen while the app opens: the pea bobs in its pod, still with Reduce Motion. The same mark and
 * place as the iPhone splash and the web's first paint, so nothing jumps when it takes over.
 */
export function LoadingScreen({ label, size = Platform.OS === 'web' ? 160 : 200 }: LoadingScreenProps) {
  const reduceMotion = useReduceMotion();
  // 0: down, 1: up. Starts in the middle, where the splash draws the pea, going up.
  const [bob] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    if (reduceMotion) {
      bob.setValue(0.5);
      return;
    }
    const native = Platform.OS !== 'web';
    const leg = (toValue: number, duration: number) => Animated.timing(bob, { toValue, duration, easing: Easing.inOut(Easing.sin), useNativeDriver: native });
    const run = Animated.sequence([
      Animated.timing(bob, { toValue: 1, duration: HALF / 2, easing: Easing.out(Easing.sin), useNativeDriver: native }),
      Animated.loop(Animated.sequence([leg(0, HALF), leg(1, HALF)])),
    ]);
    run.start();
    return () => run.stop();
  }, [bob, reduceMotion]);
  const travel = (BOB * size) / 320;
  const translateY = bob.interpolate({ inputRange: [0, 1], outputRange: [travel, -travel] });
  return (
    <View role="progressbar" aria-busy aria-label={label} className="absolute inset-0 items-center justify-center bg-surface-page">
      <View aria-hidden style={{ width: size, height: size }}>
        <Animated.View style={{ position: 'absolute', top: 0, left: 0, transform: [{ translateY }] }}>
          <Svg width={size} height={size} viewBox="0 0 320 320">
            <Circle cx="161.387" cy="150.260" r="74.456" fill={theme.color.honey} />
          </Svg>
        </Animated.View>
        <Svg width={size} height={size} viewBox="0 0 320 320" style={{ position: 'absolute' }}>
          <Path d={POD} fill={theme.color.olive} />
        </Svg>
      </View>
    </View>
  );
}
