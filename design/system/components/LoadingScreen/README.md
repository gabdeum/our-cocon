# LoadingScreen

The Peapod loading mark (`design/brand/logo-loading.svg`) over the whole screen while the app opens: the honey pea bobs in its olive pod. It takes over from the iPhone splash and the web page's own first paint, in the same place and size, so nothing jumps.

## Specs

| Part | Spec |
| --- | --- |
| Backdrop | `surface-page`, the whole screen |
| Mark | the loading mark's 320 box, centred: 200 px on iPhone (the splash's `imageWidth`), 160 px on the web (`public/index.html`) |
| Pea | `honey`, moves 12 units (of 320) up and down, 0.9 s each way, ease-in-out; starts from the middle going up, as the splash leaves it |
| Pod | `olive`, still, drawn over the pea |

## Variants and states

- One look. With Reduce Motion the pea stays still in the middle.
- Screen readers: `role="progressbar"`, busy, labelled "Loading".

## Rules

- Only while the app opens (the session gate, `app/_layout.tsx`): content that loads inside a screen uses skeletons (Patterns.md › Loading).
- Built in `packages/ui`: `<LoadingScreen label size? />`.
