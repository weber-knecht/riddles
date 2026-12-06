# Third-party notices

The full texts are in [public/third-party-notices.txt](public/third-party-notices.txt), which is also shipped and cached with the app.

## Pictures puzzle

The pictures of the "Pictures" puzzle are derived from [Material Design Icons](https://pictogrammers.com/library/mdi/) by the Pictogrammers icon group (package `@mdi/svg` 7.4.47), distributed under the Pictogrammers Free License, whose icons are licensed under Apache 2.0.

Changes made: each chosen icon was reduced to a grid of 10×10 or 15×15 filled and empty cells and given a title (`tools/build-pictures.mjs`, `tools/pictures.json`). The icon files are a development dependency and are not part of the built app.

## Fonts

Besley, Kalam and Libre Franklin are bundled unchanged as Latin subsets from the Fontsource packages, under the SIL Open Font License 1.1.
