# Changelog

## 1.15.7 - 2027-01-02

- Switch the bundled PDF writer from pdf-lib 1.17.1 to @cantoo/pdf-lib 2.11.1; keep the existing page-copying, form and layer handling, PDF.js password-unlock flow, and separate AES-256 output protection.
- Keep Japanese and other non-WinAnsi form values visible by checking font coverage before regenerating missing appearances.
- Update Playwright and Wrangler used by CI and preview deployment, and embed the new writer’s third-party notices.

## 1.15.6 - 2027-01-01

- Tap to select multiple pages in either orientation. Mouse clicks keep desktop selection even in narrow windows; keyboard activation retains the tap-like toggle on touch-first devices.
- Match PNG orientation in the preview and saved PDF and import animated PNGs as their default still image.
- Isolate GitHub Pages deployment artifacts by run attempt so a retry uses the intended upload.

## 1.15.5 - 2026-12-29

- Keep content from excluded pages out of saved PDFs when pages are connected through form fields, actions or shared resources, and remove leftover objects after changing the paper size.
- Preserve PDF layer visibility and draw form values that had no stored appearance.
- Detect and remove files attached to individual pages.
- Keep PowerPoint slide background images in exported PDFs.
- Identify images by their contents and ignore invalid PDF page rotations.
- Release PDF documents that are no longer needed, and use a background PDF worker when the app is opened as a local file.
- Keep the selection when Escape cancels a drag, and discard a password that was still being applied when its dialog closed.

## 1.15.4 - 2026-12-29

- Preserve PowerPoint slide stacking during PDF export, prevent stale previews from disposing the current slide, and position searchable text runs across font subsets correctly.
- Respect reduced-motion preferences, use the final mouse/pen drop position, and keep stationary touch holds from reordering selected pages.
- Keep Help open during keyboard interaction, clear outdated split results, indicate metadata-only save options, and release failed embedded-library resources.
- Remove unused state, obsolete branches and duplicated rendering and gesture implementation while preserving offline behavior.
- Strengthen regression tests so missing controls, incorrect export results and stale distribution HTML cannot be mistaken for a successful check.
- Report an exact source revision only when the build inputs, including dependency pins, are unchanged.

## 1.15.3 - 2026-12-27

- A named region makes it easier to navigate to the filename and save options with assistive technology.

## 1.15.2 - 2026-12-26

- Explain empty files, keep the initial picker on one tab stop and expose page selection through the checkbox.

## 1.15.1 - 2026-12-25

- Restore watermarks, page numbers, image compression, paper size and PDF metadata when undoing removal of the last page or redoing the initial import.
- Keep unchanged cards and thumbnails when rotating pages, changing image placement or undoing those edits. Share unchanged pages across history entries and animate only thumbnails being rendered.
- Place the version and app license in the desktop footer. Make version details, source and the license available offline in Help on phones and desktops.
- Add a version-only copy action with a manual fallback when clipboard access is denied.

## 1.15.0 - 2026-12-22

- Show which form fields, digital signatures and attachments will be lost before saving, with the affected files.
- Stop imports, saves, output previews and splits with the Stop button or Esc. Show progress for work with several steps.
- Compress grayscale and ICC-based JPEG images as well as RGB, including JPEGs written by Adobe apps. Choose from three compression levels.
- Set the position, format and start number for page numbers, and leave the cover unnumbered.
- Simplify the desktop toolbar. Rotate, delete, undo, redo and search are icons with tooltips. Remove the vertical scrollbar that appeared in wide windows.
- Update PDF.js to 6.5.438 and @aiden0z/pptx-renderer to 1.4.0. PowerPoint slides no longer try to load linked external media.

## 1.14.0 - 2026-12-20

- Start merging, splitting, extracting text matches or compressing a PDF directly from the file picker screen.
- Keep Undo on the empty workspace. New workspace closes the files and clears history, drafts and save settings after confirmation.
- Default to the current selection for saving, output preview and splitting. Show page counts on save buttons and name the target pages for editing actions.
- Change the placement of selected images together and undo the change in one step.
- Support PDF loading from local HTML in WebKit and page text searches in browsers without asynchronous stream iteration.

## 1.13.1 - 2026-12-14

- Keep mobile page drags active through thumbnail refreshes, accept consecutive gestures and use the finger's release position for adjacent drops.

## 1.13.0 - 2026-12-14

- Group save settings, use switches for page numbers and compression, and open settings in a bottom sheet on phones.
- Preview split filenames and page ranges, switch scope directly and adjust automatic boundaries on demand.
- Label desktop actions as space allows and show the active Pages or Files view.
- Simplify four-column phone thumbnails.

## 1.12.0 - 2026-12-14

- Split all pages or only selected pages. Keep split points and filenames in memory when closing the dialog, separately for each scope.
- Split by page count, source file, matching text or bookmarks. Check the resulting list positions and customize numbered PDF filenames before saving the ZIP.
- Show a local processing notice on the mobile start screen.

## 1.11.0 - 2026-12-13

- Preview the generated PDF for all pages or the current selection, then download the same file with the chosen paper size, numbering, watermark, compression and password settings.
- Show excerpts for PDF text matches. Preview individual pages, choose the results to select or extract, and show more than 50 matches.
- Choose two, three or four columns in the mobile page grid. Remember the column count on this device.

## 1.10.0 - 2026-12-10

- Keep the desktop footer near the bottom when only a few cards are shown.
- Keep ZIP save visible when a long split list needs to scroll.
- Group More actions by task in a compact grid and separate Remove every page.
- Reverse all or selected pages, or interleave two files with an option to reverse the second file.
- Split into one PDF per page and download the parts in a ZIP.
- Preserve supported bookmarks and links and remap destinations to the saved page order.
- Edit or remove PDF document information on export.

## 1.9.0 - 2026-12-10

- Drag file rows to change their order, or touch and hold on a phone. Move selected files together, with the other rows shifting to show the drop position. Interleaved pages are regrouped by file, with a notice and an immediate Undo option. Switching views alone does not change the order. Dragging when every file is selected leaves the selection unchanged.
- Find Japanese text across line breaks next to long vowel marks (ー).
- Keep image, PDF, and add-file cards the same height while retaining the image layout selector.
- Keep Select all, Clear selection, and both rotation controls visible on desktop. Keep the selection icons and show both labels when there is room. Move page insertion, range selection, explicit moves, and Remove every page into More.

- Remove the duplicate Clear selection item from the phone’s More menu. Clear stays next to the selection count.
- Search text across imported PDFs, then select or extract matching pages in workspace order. The search dialog uses a magnifying-glass submit button.

## 1.8.0 - 2026-12-10

- Switch between the page grid and a source-file list without changing the page or export order. Select all remaining pages from a file, including duplicates.
- On mobile, tap cards to add or remove pages from the selection. Keep the labelled editing controls in fixed positions and integrate the view toggle into the existing toolbar.
- Show current page counts, paper size, and enabled or disabled options in Save settings.
- Avoid creating hidden page cards, cancel stale PDF thumbnail renders, and release offscreen raster thumbnails when more than 120 pages are loaded. Recreate them when needed.
- Extend offline browser regressions for both views, selection, responsive layout, export, and large documents.

## 1.7.0 - 2026-12-07

- Enter a page number in the preview to jump directly to that page.
- Duplicate selected pages immediately after their originals, and insert blank A4 or Letter pages after the selection or at the end.
- Select odd/even pages, invert selection, or select by source file.
- Optionally fit pages to A4 or Letter at export, with automatic or fixed orientation. Original sizes remain the default; links, forms, and annotations are not preserved when standardizing sizes.

## 1.6.0 - 2026-11-25

- Move selected pages before or after a specified page number, with a destination preview and undo support.
- Show source filenames on mobile when multiple files are loaded.
- Select pages directly in the preview and split PDFs into named files in a ZIP archive.
- Fix zoomed previews so all page corners remain reachable.
- Simplify the initial screen and its bilingual description.
- Dismiss move and split dialogs by clicking or tapping the backdrop without applying changes.
- Show cancelled input password prompts as temporary notifications; continue loading other files.
- Distinguish page-selection and move icons, and prevent the split icon from shrinking.
- Preserve extensions and fit Unicode filenames and duplicate suffixes within filesystem limits.
- Reuse parsed source PDFs during split export, report combined compression sizes, and improve ZIP limit messages and dialog accessibility.
- Update bilingual help, README and offline verification steps.

## 1.5.0 - 2026-11-21

- Optionally shrink eligible JPEG images when saving all or selected pages. Save feedback shows the actual PDF size before and after compression.
- Group filename and export options under Save settings on phones. Show the source filename in the mobile page preview.
- Group desktop export options under Save settings and show selected-page saving when pages are selected.
- Add optional page numbers to cards, the preview, and saved PDFs, numbered in export order.
- Explain numbering for selected-page exports in Save settings. Show desktop import confirmation beside the page count.
- Close the output password dialog when the user clicks outside it.
- Keep the desktop toolbar steady as the selection count changes, and remove Redo from the mobile More menu.

## 1.4.0 - 2026-11-21

- Select pages by number or range in the current order, including entries such as `2-5, 9, 12`.

## 1.3.0 - 2026-11-20

- Preview a custom text watermark on your pages and include it when saving all or selected pages. Choose its position, color and opacity in the offline app.
- Show applied watermarks on page cards and in the regular page preview. Close watermark settings when clicking outside the dialog.
- Keep the password button centered when pressed.
- Simplify the page workspace and show the active watermark as a separate stamp button on phones.
- Move the desktop file picker beside Redo, improve first-run spacing, and hide reorder instructions in the empty workspace.

## 1.2.7 - 2026-11-17

- Simplify the bilingual UI and help: shorten file-adding and mobile sorting hints, remove redundant file picker and footer, and hide the local-processing badge on small screens without changing how files are processed.
- Add a guarded GitHub Actions workflow that builds, tests, and publishes the merged version as a tagged GitHub Release with its standalone HTML.

- Release source files only when neither current pages nor Undo/Redo snapshots still refer to them; dispose PDF.js documents and image bitmaps when no longer needed.
- Prevent page edits, selection changes, image layout changes and output settings from changing during import or export; capture export options at the start.
- Avoid double-compositing transparent PowerPoint graphics in exported PDFs while keeping opaque vector overlays where safe.
- Show a retry control for failed thumbnails and ignore stale rendering results after page grid updates.
- Update PowerPoint support in fallback help copy and require regression tests before GitHub Pages deployment.
- Add regression tests for memory retention, busy-state protection, transparency and thumbnail retry.

## 1.2.6 - 2026-10-10

- Track long-press touch reordering through the finger’s touch lifecycle so an accompanying pointer cancellation does not drop the active cards. Quick swipes still scroll normally; multiple touches and genuine interruptions cancel cleanly.
- Keep an activated touch source hit-testable during a stationary hold and suppress a retargeted native context menu for that active gesture; genuine touch cancellation still cleans up.
- Remove the decorative tinted layer from the initial drop area.
- Refresh the four overview icons and use clear, mirrored left/right rotation arrows across the toolbar, cards, and mobile dock.
- Add actual-handler touch lifecycle regressions, including repeated groups, interrupted edits, and compatibility pointer events. Physical Android verification is still separate from the simulated event tests.

## 1.2.5 - 2026-10-10

- Keep password form actions, the mobile More list, and the preview footer reachable in short windows. Let cards scroll past the editing dock in short narrow layouts.
- Prevent editing shortcuts and wheel scrolling from changing the background page while a modal is open.
- Keep the preview open when its navigation buttons are activated with Enter or Space.
- Compare canonical decoded release assets across equivalent platform gzip encodings; run generated-artifact regressions in CI.

## 1.2.4 - 2026-10-09

- Normalize the app icon background to `#16624f` with 25% corner radii, and keep the asset, header and favicon consistent without changing the artwork.

## 1.2.3 - 2026-10-09

- Added a genuine screenshot from the v1.2.3 PR preview: English page organizer with a synthetic three-page sample PDF.
- Added explicit standalone-output and existing network-blocking metadata for catalog health checks.
- Kept application behavior, entrypoints, and network permissions unchanged.

## 1.2.2 — 2026-10-06

- Standardized the Japanese privacy badge to `完全ローカル処理` and the language target button to `EN` / `JA`, preserving localized accessible help and language names.
- Displayed the full canonical patch version (`v1.2.2`) in the header.
- Added repeated-language and header regression tests.

- Added Japanese/English selection-to-start and selection-to-end actions in the desktop toolbar and mobile More menu, preserving current page order, rotation, image placement, and selection with one-step undo.
- Disabled these actions for empty/all-page selections, selections already at the target edge, and loading/exporting.
- Fixed stale drag snapshots restoring deleted pages or overwriting newer rotation, image-layout, undo, or redo edits. Intervening edits cancel active and pending drags, and stale drops are rejected.
- Added controller and bundled pdf-lib export regression tests.

## 1.2.1 — 2026-08-21

- Fixed PowerPoint PDF export failing in Chromium because SVG `foreignObject` rendered through a `blob:` URL tainted the export canvas.
- Switched the temporary slide rasterization URL to a self-contained `data:` URL so JPEG generation remains origin-clean.
- Improved PowerPoint media export by inlining blob-backed HTML images, clipped SVG images, tiled picture fills, and chart canvases before rasterization.
- Kept the existing selectable Unicode text layer and compatible SVG vector overlays unchanged.

## 1.2.0 — 2026-08-21

- Added PowerPoint (`.pptx`) input using `@aiden0z/pptx-renderer` 1.2.4.
- Added native DOM/SVG thumbnails and large previews for PowerPoint slides.
- Added hybrid PowerPoint-to-PDF export: a fidelity-preserving slide image, selectable/searchable Unicode text layer, and vector overlays for compatible simple SVG paths.
- PowerPoint slides can be mixed with existing PDF pages and images, reordered, multi-selected, rotated, deleted, previewed, and exported together.
- Kept PowerPoint processing fully local by embedding the standalone browser renderer into the generated single HTML.
- Word input is intentionally not included yet.

## 1.1.0 — 2026-08-20

- Added password-protected PDF input and optional AES-256 password protection for exported PDFs.
- Added show/hide controls to output password fields for easier password entry and confirmation.
- Added JPG / PNG / WebP files as single pages alongside PDFs.
- Added per-image `Fit` / `Fill` / `Original Size` placement.
- Improved image-card placement controls so PDF and image cards stay aligned.
- Refined mobile export UX to keep the fixed save bar to a single row; the selected-page action appears contextually with its page count.
- Improved WebP export: alpha/lossless WebP stays lossless via PNG, while opaque lossy WebP uses high-quality JPEG to avoid oversized PDF output.
- Improved smartphone page editing with a three-column grid, mobile edit dock, and live drag reflow.
- Added undo actions for destructive operations.
- Reduced the standalone HTML size while preserving PDF.js CMaps, standard fonts, and decoding support.

## 1.0.0 — 2026-08-03

- Initial release.
- Added local-only PDF page reordering, rotation, deletion, preview, merge, and export.
- Added Japanese / English UI and fully embedded offline dependencies.
