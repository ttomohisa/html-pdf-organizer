# Verify offline behavior

1. On Windows, run `build-offline.bat`. Allow the first build to download its pinned dependencies.
2. Confirm the build succeeds and the standalone HTML is at or below the default 4.75 MiB limit.
3. Disconnect the network or enable browser DevTools Offline mode.
4. Open the local `dist/index.html` in a current version of Chrome, Edge, Firefox, or Safari. For the distributed copy, repeat with `pdf-organizer.html`.
5. Add a multipage PDF and a JPEG. Reorder and rotate pages, delete one, undo and redo, then preview the result. Include a Japanese/CJK PDF that uses a predefined CMap to check the embedded support assets.
6. Open **Save settings**. Apply a watermark, enable page numbers and compress a large RGB JPEG. On a phone, change the output filename in the same panel. Export all pages, then export a selection. Reopen both PDFs and check the page order, watermark, and bottom-center numbers. The selected export should start at 1. Confirm earlier searchable text is still selectable.
7. Test password protection with **Save settings → Password**. Open the protected download with the password you set.
8. Select a group of pages and use **Move to page** to move them before or after an unselected page. Undo the move; check and uncheck pages in the preview, and try closing the move dialog by clicking outside it.
9. Open **Save settings → Split and save**, mark multiple boundaries and save the ZIP. Extract it and check the page counts, order, filenames (including duplicate and long Japanese names), watermarks, restarted page numbers, and password protection for each PDF if enabled. The ZIP itself is not encrypted. Confirm the workspace is unchanged. Check compression feedback when enabled.
10. Add a password-protected PDF alongside an image, cancel the input password prompt and confirm that the image is imported and the cancellation notice disappears.
11. Switch between Files and Pages with multiple source files, including partially selected files. Check selection, file additions, delete/undo, rotation, page order, selected export, and the empty state. On a phone, check both languages and the toolbar at 320, 360, 390 and 430px widths. With more than 120 pages, scroll away and back to confirm thumbnails are recreated; switch views during thumbnail rendering.
12. With pages from two or more files interleaved, switch between Files and Pages and verify that the order is unchanged. Drag a file by its handle, check the grouping notice, and undo it. Export before and after to verify the order and keep the page selection intact. Test mouse and touch.
13. Open the toolbar magnifying glass, or **More → Search page text** on mobile. Search across multiple PDFs, including a Japanese phrase split next to ー and a page with no text. Select all matches, then run a search and extract the matches without changing the current selection. Check that the extracted PDF follows the page list order.
14. In the Network panel, check that editing and exporting make no requests to external HTTP(S) origins. Local file and blob URLs are expected. PDF.js may display virtual asset lookups under `https://pdf-organizer.invalid/`; these are reserved internal identifiers for embedded assets, not an external service.

The offline artifact keeps dependency libraries gzip-compressed. PDF.js support assets required by this app remain embedded and are decompressed only when requested. CMaps, standard fonts, WASM image decoders/fallbacks, and ICC profiles must remain available; size reduction must not trade away PDF rendering compatibility.
