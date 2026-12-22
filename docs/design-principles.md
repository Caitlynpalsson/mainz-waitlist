# Setup screen principles

Applied to the farm claim tiles and the profile, photos, products, bank, approval, and done screens. Sources are the public guidelines named below. This page does not add motion, so a reduced-motion setting has nothing to disable.

## What we follow

**One thing at a time.** Nielsen Norman Group's "recognition rather than recall" and "aesthetic and minimalist design," plus Hick's Law: the tiles show finished steps and the current step only. Products shows six common foods until someone searches. https://www.nngroup.com/articles/ten-usability-heuristics/ https://lawsofux.com/hicks-law/

**Familiar controls.** Jakob's Law: a top bar, one filled button, a lighter second button, and labels above fields, the way iOS, Material, and checkout forms already work. https://lawsofux.com/jakobs-law/ https://m3.material.io/components/text-fields/guidelines https://www.lukew.com/ff/entry.asp?1502

**The main action is easy to hit.** Fitts's Law and Apple's 44 by 44 point minimum: Back, Done, Close, Remove, Change photo, and the common-food chips are at least 44px. Done on the long products list stays pinned to the bottom, with safe-area padding. https://lawsofux.com/fitts-law/ https://developer.apple.com/design/human-interface-guidelines/buttons

**Related things sit together.** Proximity and common region: the label sits on the field, the price sits on the product, and the current step is one card. Von Restorff: that card and the filled button are the only strong emphasis. https://lawsofux.com/law-of-proximity/ https://lawsofux.com/law-of-common-region/ https://lawsofux.com/von-restorff-effect/

**Status you can see.** NN/g "visibility of system status": the label reads "Step 3 of 5" for the step you are on, and Done leaves a short "Saved" line on the tiles.

**Text you can read, and a keyboard that matches the field.** WCAG 2.2 AA: body and captions on these screens use #3E4654 or darker on white (about 9.5:1). Focus draws a navy ring on web and a navy field border. Price uses a decimal keypad. Town and name use word capitalization. Email on the bank screen uses an email keyboard. https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions.html

**Forms in one column.** Baymard and Material: labels above the fields, one column, an empty state when nothing is listed, and the price error under the price field. https://baymard.com/blog/mobile-form-usability-label-position

**A steady scale.** Spacing is 8, 16, 24, and 32. Titles are 28/34, body is 16/24, captions are 13/18. Each task screen has one filled primary button.

Town names and the about text are formatted only on screen. What gets saved is unchanged.
