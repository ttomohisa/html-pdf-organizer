# Third-party notices

- PDF.js / `pdfjs-dist` — Apache License 2.0
- @cantoo/pdf-lib — MIT License (the bundled components retain their separate license and attribution terms)

Pinned versions are defined in `versions.json`. The offline builder downloads those packages at build time and embeds the required runtime files into the generated HTML.

## @cantoo/pdf-lib 2.11.1

- Project: https://github.com/cantoo-scribe/pdf-lib
- Used locally in the browser to load, edit, extract, combine, and write PDFs.
- The published browser build includes culori (including Björn Ottosson’s conversion routines), html-entities, node-html-better-parser, fflate, tslib, Standard Fonts, Photopea UPNG, and Adobe Core 14 font metrics. It also contains portions derived from base64-arraybuffer, PDFKit, Mozilla PDF.js and XPDF, and the unchanged Hewlett-Packard sRGB IEC61966-2.1 ICC profile.
- The original license and complete component attribution texts are archived in licenses/bundled/pdf-lib-LICENSE.md and licenses/bundled/cantoo-pdf-lib-components.txt and included in the offline About panel. These are parts of the embedded library rather than separate runtime network dependencies.

## @pdfsmaller/pdf-encrypt

- Version: 1.2.0
- License: MIT
- Used only when output password protection is enabled.


## @aiden0z/pptx-renderer 1.4.0

- License: Apache License 2.0
- Project: https://github.com/aiden0z/pptx-renderer
- The embedded standalone browser build also bundles JSZip (MIT) and Apache ECharts (Apache-2.0).
- Used only in the browser to parse and render PowerPoint (`.pptx`) slides.
