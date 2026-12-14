// Pure functions behind `pnpm theme` (scripts/theme.mjs): design/system/tokens.json and the SVGs in
// design/system/assets become the generated files in packages/ui. Kept free of file writes so
// scripts/theme.test.ts can check them.

const HEADER = 'Generated from design/system by `pnpm theme` (spec 002). Do not edit by hand.';

// Nunito weights shipped by @expo-google-fonts/nunito, by the family name expo-font registers.
export const NUNITO = {
  400: 'Nunito_400Regular',
  500: 'Nunito_500Medium',
  600: 'Nunito_600SemiBold',
  700: 'Nunito_700Bold',
  800: 'Nunito_800ExtraBold',
  900: 'Nunito_900Black',
};

// Fills that have a pressed state ("darken the fill about 6%", Button README). Derived, not tokens.
export const PRESSED = ['ink', 'olive', 'honey', 'sage', 'surface-soft', 'surface-card', 'danger'];

const camel = (name) => name.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
const px = (value) => {
  const n = Number.parseFloat(value);
  if (!String(value).endsWith('px') || Number.isNaN(n)) throw new Error(`Expected a px value, got ${value}`);
  return n;
};
const strip = (name, prefix) => (name.startsWith(prefix) ? name.slice(prefix.length) : name);
const round = (n) => Math.round(n * 100) / 100;

/** `#RRGGBB` darkened by `amount` (0.06 = 6% towards black). */
export function darken(hex, amount = 0.06) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`Can only darken #RRGGBB colours, got ${hex}`);
  const n = Number.parseInt(m[1], 16);
  const channel = (shift) => Math.round(((n >> shift) & 255) * (1 - amount));
  return `#${[16, 8, 0].map((s) => channel(s).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/**
 * Colour values per theme. A token's `value` is the first theme's; another theme (e.g. dark) gives
 * its own value in `values: { dark: "#…" }` and falls back to the first theme's when missing.
 */
export function colorThemes(tokens) {
  const ids = tokens.color.themes.map((t) => t.id);
  const out = {};
  for (const id of ids) {
    const colors = {};
    for (const token of tokens.color.tokens) {
      colors[token.name] = (id === ids[0] ? undefined : token.values?.[id]) ?? token.value;
    }
    for (const name of PRESSED) colors[`${name}-pressed`] = darken(colors[name]);
    out[id] = colors;
  }
  return out;
}

export function textStyles(tokens) {
  const out = {};
  for (const group of tokens.type.groups) {
    for (const style of group.styles) {
      const fontSize = px(style.fontSize);
      const weight = String(style.fontWeight);
      if (!NUNITO[weight]) throw new Error(`No Nunito file for weight ${weight} (${style.name})`);
      out[style.name] = {
        fontSize,
        lineHeight: round(fontSize * Number(style.lineHeight)),
        fontWeight: weight,
        letterSpacing: style.letterSpacing ? px(style.letterSpacing) : 0,
        fontFamily: NUNITO[weight],
      };
    }
  }
  return out;
}

/** The values of `packages/ui/theme.ts`. Colours are the first (default) theme's. */
export function themeObject(tokens) {
  const themes = colorThemes(tokens);
  const first = themes[tokens.color.themes[0].id];
  const byName = (list, prefix, value) =>
    Object.fromEntries(list.map((t) => [camel(strip(t.name, prefix)), value(t.value)]));
  return {
    color: Object.fromEntries(Object.entries(first).map(([k, v]) => [camel(k), v])),
    space: Object.fromEntries(tokens.spacing.tokens.map((t) => [strip(t.name, 'space-'), px(t.value)])),
    radius: byName(tokens.radius.tokens, 'radius-', px),
    shadow: byName(tokens.shadow.tokens, 'shadow-', (v) => v),
    size: byName(tokens.size.tokens, '', px),
    text: Object.fromEntries(Object.entries(textStyles(tokens)).map(([k, v]) => [camel(k), v])),
    opacity: byName(tokens.opacity.tokens, 'opacity-', Number),
    font: NUNITO,
    layout: byName(tokens.layout.tokens, 'layout-', px),
  };
}

const cssVar = (name) => `--color-${name}`;

export function themeTs(tokens) {
  const themes = colorThemes(tokens);
  const vars = Object.fromEntries(
    Object.entries(themes).map(([id, colors]) => [id, Object.fromEntries(Object.entries(colors).map(([k, v]) => [cssVar(k), v]))]),
  );
  const colors = Object.fromEntries(
    Object.entries(themes).map(([id, c]) => [id, Object.fromEntries(Object.entries(c).map(([k, v]) => [camel(k), v]))]),
  );
  return `// ${HEADER}
export const theme = ${JSON.stringify(themeObject(tokens), null, 2)} as const;

/** Raw colours per theme, for places that need a value rather than a class (SVG icons). */
export const themeColors = ${JSON.stringify(colors, null, 2)} as const;

/** CSS variables per theme; ThemeProvider applies one set (NativeWind \`vars()\`). */
export const themeVars = ${JSON.stringify(vars, null, 2)} as const;

export type ThemeId = keyof typeof themeVars;
export type ColorName = keyof (typeof themeColors)[ThemeId];
export const defaultTheme: ThemeId = ${JSON.stringify(tokens.color.themes[0].id)};
`;
}

export function tailwindTheme(tokens) {
  const themes = colorThemes(tokens);
  const first = themes[tokens.color.themes[0].id];
  const colors = { transparent: 'transparent' };
  for (const name of Object.keys(first)) colors[name] = `var(${cssVar(name)})`;
  const spacing = { 0: '0px' };
  for (const t of tokens.spacing.tokens) spacing[strip(t.name, 'space-')] = t.value;
  for (const t of tokens.size.tokens) {
    if (t.name === 'screen-width') continue;
    spacing[t.name === 'tabbar-height' ? 'tabbar' : t.name] = t.value;
  }
  const borderRadius = { none: '0px' };
  for (const t of tokens.radius.tokens) borderRadius[strip(t.name, 'radius-')] = t.value;
  // Circles (bundle.css `border-radius: 50%`: icon buttons, avatars, switch knob).
  borderRadius.full = '9999px';
  const fontSize = {};
  for (const [name, s] of Object.entries(textStyles(tokens))) {
    fontSize[name] = [`${s.fontSize}px`, { lineHeight: `${s.lineHeight}px`, letterSpacing: `${s.letterSpacing}px`, fontWeight: s.fontWeight }];
  }
  const fontFamily = Object.fromEntries(Object.entries(NUNITO).map(([w, family]) => [`nunito-${w}`, [family, 'Nunito', 'sans-serif']]));
  const boxShadow = Object.fromEntries(tokens.shadow.tokens.map((t) => [strip(t.name, 'shadow-'), t.value]));
  const opacity = Object.fromEntries(tokens.opacity.tokens.map((t) => [strip(t.name, 'opacity-'), t.value]));
  const config = {
    colors,
    spacing,
    borderRadius,
    fontSize,
    fontFamily,
    boxShadow,
    // `frame`: the phone layout's width, for cards that stay phone-sized on wider windows (Dialog).
    extend: { opacity, maxWidth: { frame: tokens.layout.tokens.find((t) => t.name === 'layout-phone-max').value } },
  };
  const rootVars = Object.fromEntries(Object.entries(first).map(([k, v]) => [cssVar(k), v]));
  return `// ${HEADER}
// \`theme\` replaces Tailwind's colours, spacing, radii and type, so only design tokens exist as classes.
// \`rootVars\` are the default theme's colours on :root; ThemeProvider overrides them per theme.
module.exports = ${JSON.stringify({ theme: config, rootVars }, null, 2)};
`;
}

// ---------- Icons ----------

const INK = '#2A2414';
const ELEMENT = /<(path|circle|rect|g|\/g)\b([^>]*?)\/?>/g;
const ATTR = /([a-zA-Z-]+)="([^"]*)"/g;
const TAG = { path: 'Path', circle: 'Circle', rect: 'Rect', g: 'G' };

function attrs(source) {
  return Object.fromEntries([...source.matchAll(ATTR)].map(([, k, v]) => [k, v]));
}

function jsxProps(map, colorExpr, isRoot = false) {
  return Object.entries(map)
    .filter(([k]) => k !== 'xmlns' && !(isRoot && (k === 'width' || k === 'height')))
    .map(([k, v]) => {
      const name = camel(k);
      if ((k === 'fill' || k === 'stroke') && v === INK) return `${name}={${colorExpr}}`;
      return `${name}="${v}"`;
    })
    .join(' ');
}

/** One SVG file to the JSX children and root props of a react-native-svg `Svg`. */
export function svgToJsx(svg, colorExpr = 'color') {
  const root = /<svg\b([^>]*)>/.exec(svg);
  if (!root) throw new Error('Not an SVG');
  const rootAttrs = attrs(root[1]);
  const body = svg.slice(root.index + root[0].length);
  const children = [];
  for (const [, tag, rest] of body.matchAll(ELEMENT)) {
    if (tag === '/g') children.push('</G>');
    else {
      const props = jsxProps(attrs(rest), colorExpr);
      children.push(tag === 'g' ? `<G ${props}>` : `<${TAG[tag]} ${props} />`);
    }
  }
  return { rootProps: jsxProps(rootAttrs, colorExpr, true), children: children.join('') };
}

/** `files` maps an icon name (file name without .svg) to its SVG source. */
/** `brands` maps a sign-in provider to its own mark, kept in the provider's colours (Logos/README.md). */
/** `logoMono` is the mark in one colour, its pea cut apart from the pod (Logos/README.md). */
export function iconsTsx(files, logo, brands = {}, logoMono = logo) {
  const names = Object.keys(files).sort();
  const used = new Set();
  const entries = names.map((name) => {
    const { rootProps, children } = svgToJsx(files[name]);
    for (const m of children.matchAll(/<(Path|Circle|Rect|G)\b/g)) used.add(m[1]);
    return `  ${JSON.stringify(name)}: ({ size, color }) => (\n    <Svg width={size} height={size} ${rootProps}>${children}</Svg>\n  ),`;
  });
  const { rootProps: markProps, children: markChildren } = svgToJsx(logo);
  const mark = markChildren.replace('fill="#5A6820"', 'fill={olive}').replace('fill="#FFCF5C"', 'fill={honey}');
  for (const m of mark.matchAll(/<(Path|Circle|Rect|G)\b/g)) used.add(m[1]);
  const { rootProps: monoProps, children: mono } = svgToJsx(logoMono);
  for (const m of mono.matchAll(/<(Path|Circle|Rect|G)\b/g)) used.add(m[1]);
  const brandEntries = Object.keys(brands).sort().map((name) => {
    const { rootProps, children } = svgToJsx(brands[name]);
    for (const m of children.matchAll(/<(Path|Circle|Rect|G)\b/g)) used.add(m[1]);
    return `  ${JSON.stringify(name)}: ({ size }: { size: number }) => (\n    <Svg width={size} height={size} ${rootProps}>${children}</Svg>\n  ),`;
  });
  const imports = ['Svg', ...[...used].sort()].join(', ');
  return `// ${HEADER}
// Icons are the design system's SVGs (design/system/assets), copied path for path, never redrawn.
import type { ReactElement } from 'react';
import ${'{'} ${imports} ${'}'} from 'react-native-svg';

type Draw = (props: { size: number; color: string }) => ReactElement;

export const iconShapes = {
${entries.join('\n')}
} satisfies Record<string, Draw>;

export type IconName = keyof typeof iconShapes;

/** The Our Cocon mark: a honey pea in an olive pod (design/brand). */
export function LogoShape({ size, olive, honey }: { size: number; olive: string; honey: string }) {
  return (
    <Svg width={size} height={size} ${markProps}>${mark}</Svg>
  );
}

/** The mark in one colour: a gap keeps the pea apart from the pod. */
export function LogoMonoShape({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} ${monoProps}>${mono}</Svg>
  );
}

/** Sign-in provider marks, in the provider's own colours (design/system/assets/Logos/README.md). */
export const brandShapes = {
${brandEntries.join('\n')}
};

export type BrandName = keyof typeof brandShapes;
`;
}

/** `#RRGGBB` or `rgba(r, g, b, a)` → SwiftUI's 0–1 channels. */
export function swiftColor(value) {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/i.exec(value);
  const parts = hex ? [16, 8, 0].map((s) => (Number.parseInt(hex[1], 16) >> s) & 255).concat(1) : rgba ? [1, 2, 3].map((i) => Number(rgba[i])).concat(Number(rgba[4])) : null;
  if (!parts) throw new Error(`Can't make a Swift colour from ${value}`);
  const [r, g, b, a] = parts;
  const ch = (n) => String(Number((n / 255).toFixed(4)));
  return `Color(red: ${ch(r)}, green: ${ch(g)}, blue: ${ch(b)}, opacity: ${a})`;
}

/** The Live Activity's colours (spec 048): every colour token, for the SwiftUI widget that can't use NativeWind. */
export function themeSwift(tokens) {
  const first = colorThemes(tokens)[tokens.color.themes[0].id];
  // The widget draws no member outlines (spec 030) nor colours marked `native: false` (spec 101's
  // panel): leaving them out keeps the native project, and so the app's fingerprint, unchanged when only they change.
  const lines = tokens.color.tokens.filter((t) => !t.name.endsWith('-edge') && t.native !== false).map((t) => `  static let ${camel(t.name)} = ${swiftColor(first[t.name])}`);
  return `// ${HEADER}
import SwiftUI

enum Theme {
${lines.join('\n')}
}
`;
}

/**
 * The widget's asset catalog (spec 048): the mark as drawn, and icons as template images so SwiftUI
 * tints them (honey in the Dynamic Island, ink on the Lock Screen). Vector, so they stay sharp at any size.
 */
export function widgetAssets(icons, logo, dir) {
  const json = (o) => `${JSON.stringify(o, null, 2)}\n`;
  const set = (name, svg, template) => ({
    [`${dir}/${name}.imageset/${name}.svg`]: svg,
    [`${dir}/${name}.imageset/Contents.json`]: json({
      images: [{ filename: `${name}.svg`, idiom: 'universal' }],
      info: { author: 'pnpm theme', version: 1 },
      properties: { 'preserves-vector-representation': true, ...(template ? { 'template-rendering-intent': 'template' } : {}) },
    }),
  });
  return {
    [`${dir}/Contents.json`]: json({ info: { author: 'pnpm theme', version: 1 } }),
    ...set('mark', logo, false),
    ...set('timer', icons.timer, true),
    ...set('bell', icons.bell, true),
  };
}

/**
 * `apps/site/src/styles/tokens.css` (spec 090): the tokens as CSS custom properties for the static
 * website, with the unprefixed names design/system/components/bundle.css uses (`--ink`,
 * `--radius-pill`, `--space-20`, `--font-sans`). Light theme only (constitution, Theme).
 */
export function tokensCss(tokens) {
  const colors = colorThemes(tokens)[tokens.color.themes[0].id];
  const lines = [
    ...Object.entries(colors).map(([name, value]) => `--${name}: ${value};`),
    ...tokens.spacing.tokens.map((t) => `--${t.name}: ${t.value};`),
    ...tokens.radius.tokens.map((t) => `--${t.name}: ${t.value};`),
    ...tokens.shadow.tokens.map((t) => `--${t.name}: ${t.value};`),
    ...tokens.layout.tokens.map((t) => `--${t.name}: ${t.value};`),
    `--font-sans: ${tokens.type.families.sans};`,
  ];
  return `/* ${HEADER} */\n:root {\n${lines.map((l) => `  ${l}`).join('\n')}\n}\n`;
}
