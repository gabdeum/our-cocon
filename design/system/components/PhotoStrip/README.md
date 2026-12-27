# PhotoStrip

Pick one photo from a few (spec 107, `OC-GiftAdd`): the shop's photos for a gift, after an Upload tile for your own. Only the picked one is kept.

## Specs

| Part | Spec |
| --- | --- |
| Row | horizontal scroll, bleeds to the screen edges (−20 / +20 padding), gap 8 |
| Upload tile | 64 × 64, radius 14, 2 px dashed `line-strong` border, `camera` icon 20 over "Upload" 11/900 |
| Paste tile (optional) | as Upload, `paste` icon over "Paste"; right after Upload |
| Thumbnail | 64 × 64, radius 14, cover, 2 px transparent border |
| Picked | 3 px olive border, ✓ badge (20 olive circle, white check 13) 4 from the top right |

## States

Pressed: Upload tile surface-soft. Focus: 3 px olive outline. Disabled (saving): Upload and Paste at 50 %, nothing pressable.

## Rules

- A radio group named by `label` ("Gift photo"); each thumbnail is a radio ("Shop photo 2", "Your photo"); Upload is a button ("Add your own photo"), and so is Paste ("Paste a copied picture").
- The big photo above the strip and its "From the shop" / "Your photo" label belong to the screen, not the strip.
