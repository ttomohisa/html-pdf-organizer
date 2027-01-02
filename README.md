# PDF Organizer

[![GitHub Pages](https://github.com/ttomohisa/html-pdf-organizer/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/ttomohisa/html-pdf-organizer/actions/workflows/deploy-pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Single HTML](https://img.shields.io/badge/distribution-single%20HTML-0ea5e9)](https://ttomohisa.github.io/html-pdf-organizer/)

[日本語版 README](README.ja.md)

A privacy-focused, single-HTML app for organizing PDF pages, JPG/PNG/WebP images, and PowerPoint (PPTX) slides without uploading selected files to a server.

## 🚀 Live demo

### [Open PDF Organizer on GitHub Pages](https://ttomohisa.github.io/html-pdf-organizer/)

GitHub Pages delivers the initial HTML. After it loads, PDF parsing, thumbnails, reordering, rotation, preview, and export are processed locally on your device. The PDFs you select are not uploaded by the app.

[![PDF Organizer screenshot](assets/screenshot-en.png)](https://ttomohisa.github.io/html-pdf-organizer/)

## Features

- **Bring PDFs, images, and PowerPoint together** — Mix multiple source files and export them as one PDF.
- **Reorder naturally by moving cards** — Drag single pages or move a multi-page selection together, with touch-friendly behavior on mobile.
- **Edit without breaking your flow** — Rotate, delete, preview, undo, and redo directly from the page list.
- **Preserve more from PowerPoint** — Keep high-fidelity slide rendering while retaining searchable/copyable text and vector information for supported shapes.
- **Flexible export when you need it** — Save all pages or only a selection, adjust image placement, and optionally add AES-256 password protection.
- **Private, single-HTML operation** — Required runtimes are embedded, with Japanese/English UI and no need to upload your files to the app.

## Quick start

### Use the web demo

Just [open the demo](https://ttomohisa.github.io/html-pdf-organizer/). No installation or account is required.

### Download the offline app

1. Download [pdf-organizer.html from the latest release](https://github.com/ttomohisa/html-pdf-organizer/releases/latest/download/pdf-organizer.html).
2. Open the downloaded file in a current version of Chrome, Edge, Firefox, or Safari. It also works with the network disconnected.

### Build the offline app from source

1. Download or clone this repository.
2. Double-click `build-offline.bat` on Windows.
3. The first build downloads the exact dependency versions pinned in `versions.json`.
4. Copy the generated `dist/index.html` wherever you need it.
5. Open that single file later without an internet connection.

Python, Node.js, and a local web server are not required. The builder uses Windows PowerShell and the built-in `tar.exe`.

## Usage

Start with **Merge files**, **Split PDF**, **Search & extract**, or **Compress PDF** to open the corresponding tool after choosing files. Merge opens the Files view for reordering. Compress opens Save settings with image compression enabled. You can review the results before saving.

1. Add one or more PDF, JPG, PNG, WebP, or PowerPoint (PPTX) files. You can drag and drop them together in one batch.
2. PDF pages, images, and PowerPoint slides appear in the same card list. Drag cards to change the order.
3. Select multiple pages and drag one selected card to move the group together. Use **Move to start** or **Move to end** under **More → Reorder** to move the group directly to an edge while keeping its current page order.
4. Tap cards to add or remove them from the selection, in portrait or landscape. With a mouse, click one card, Ctrl/Cmd-click individual cards, or Shift-click a range. Use **Clear** next to the selection count to clear all selected pages. The toolbar keeps selection, rotation, delete, undo and redo in their usual positions; additional editing actions are under **More**. Briefly hold a card before moving it; a normal vertical swipe scrolls the page.
5. Rotate or delete on a selected card to affect the whole selection. On an unselected card the action affects only that page. Choose `Fit`, `Fill`, or `Original Size` on individual image cards. Select two or more images to change their placement together from a selected card’s menu or **More**. Other page types are unchanged. Undo restores the original placements in one step.
6. Check the page counts on the save buttons. If you select pages, **Save selected** becomes the primary action. **Save all** remains available. With one source file, the default filename adds `_organized.pdf` to the original name without its extension. With multiple source files, it defaults to `organized.pdf`.

After removing every page, choose **Undo** on the empty screen to restore the pages, selection and save settings, including watermarks, page numbers, compression, paper size and PDF metadata. To start over, choose **More → New workspace** or **New workspace** on the empty screen. Confirming closes the files and clears the edit history, split drafts, output filename and all save settings, including the output password. This cannot be undone. Original files, language and mobile column preferences are unchanged.

Use **More → Move to page** to place selected pages before or after an unselected page. The destination thumbnail helps identify the page. Undo restores the previous order. When multiple source files are present, mobile cards show their original filenames. In the preview, check or uncheck **Select page** while browsing; selection stays in sync with the list.

### Split PDFs

Open **Save settings → Split and save**. With at least two pages selected, it starts on **Selected pages** and you can switch to **All pages**. With zero or one selected it uses **All pages**. Numbers refer to positions in the workspace. For example, splitting selected pages 1, 3 and 5 into pairs gives one PDF with pages 1 and 3 and another with page 5.

- **Manual selection** lets you mark the first page of each new PDF. **One PDF per page** marks every available boundary.
- **Number of pages** keeps a shorter final group when needed.
- **Source file** groups interleaved pages by file in their current relative order without changing the workspace.
- **Pages containing text** starts a new part at each matching PDF page. Image-only scans need OCR first.
- **Bookmarks** starts a part at each distinct destination in scope, including nested bookmarks. Both text and bookmark splitting keep any pages before the first match in their own first part.

Review the output filenames and page positions before saving. Click a pencil to edit a name. Use the plus and minus buttons to change the page count. Expand **Adjust split points** and edit a checkbox to switch to manual selection. Under **Number files**, enter `Invoice_{n}` for names starting with `Invoice_001.pdf`. Individual edits take priority. Duplicate filenames receive a suffix.

Closing the dialog preserves separate settings for all pages and selected pages in memory. Reopening a scope after changing its pages or order resets its settings. **Reset** clears the current scope. Reloading clears both.

**Save ZIP** applies the current settings to each PDF. Page numbers restart at the start number in each part. Password protection encrypts each PDF with AES-256. The ZIP itself is unencrypted. With compression enabled, the notification reports the combined sizes before and after compression, before encryption if applicable.

### Add and reorder pages

Use **More → Add pages** to duplicate each selected page immediately after its original, or insert a blank A4 or Letter page after the last selected page (at the end if none are selected). Both edits support undo.

Choose **Pages** or **Files** on the desktop toolbar. The file list shows each source's remaining pages and their current positions. Select a file to select all its remaining pages, including duplicates; tap or click it again to deselect them. Partially selected files show the selected count. Use the existing move, rotation, delete, or save actions. Blank pages appear as their own source entries. Switching views never changes the export order. Use the existing thumbnail size slider in desktop page view.

Open **More → Reorder** to reverse the page order or interleave two files. Reverse affects all pages if none are selected, or only the selected positions when two or more are selected. When interleaving, you can reverse the second file for duplex scans. Leftover pages follow the alternating pages, and pages from other files stay where they are. Undo works for both actions.

Drag a file row to change its order. On a phone, touch and hold the row before moving it. Drag a selected file to move all fully selected files as a group. The other rows shift to show the drop position. If pages are interleaved, they regroup by file and a notice appears with an Undo option. The order within each file is preserved. With the file row focused, use Up or Down to move a file.

On phones, tap **3 cols** in the page toolbar to choose 2, 3 or 4 columns. The default is 3. Four columns hide filenames and original page numbers. Open the page preview for details. The browser remembers this preference. Changing it preserves page order and selection.

### Export options

**Save settings** groups save actions, page settings and file settings. Use the switches for page numbers and image compression. Rows with arrows open more options. On phones this panel opens from the bottom.

Choose **Preview PDF** on the save bar, or **Save settings → Preview PDF** on a phone. Check the final paper size, margins, watermark, page numbers and image compression. If you have a selection, the preview starts with **Selected**. Switch to **All** to see the whole document. Switching generates a new PDF on your device and may take time for large files. The save button shows the page count and downloads the file you just previewed, including any password protection.

Open **Save settings** to see total and selected page counts, current paper size, and whether watermark, page numbers, image compression, and password protection are enabled. On a phone, you can also change the output filename there. The page preview shows the source filename. Tap or click the current page number, type a destination, and press Enter or Go to jump to that page.

**Supported bookmarks and links** are remapped to the saved page order. Links to omitted pages are dropped. If a destination is duplicated, links and bookmarks use the first saved copy, except that a self-link stays on its own copy. Supported external links use HTTP, HTTPS or mailto. When fitting paper sizes, internal links and bookmarks open the destination page at full-page fit.

**PDF information** lets you set the exported title, author, subject and keywords. Blank fields are not saved. By default, the source PDF’s title and author are not carried over. Choose **Remove information** to omit document-level metadata. This does not redact text or images on the pages.

When you open a PDF with form fields, digital signatures or attachments, a notice above the page list shows what the saved PDF will lose. Open it to see the affected files and what changes.

Press **Stop** or `Esc` while files are loading or while a PDF is being saved, previewed or split. Stopping an import adds none of the files you just chose. Stopping a save downloads nothing and leaves the page list unchanged. With large files, the current step may need to finish first.

**Paper size** defaults to keeping the original sizes. Choose A4 or Letter with automatic, portrait, or landscape orientation to fit and center pages without stretching them on export. Cards and individual page previews retain the original sizes. Fitting pages preserves supported links and removes forms and other annotations. This setting also applies to selected-page and split exports.

Turn on **Page numbers** to add a number such as `1 / 24` at the bottom center. Under **Position and format**, choose top or bottom, left, center or right, a format (`1 / 24`, `1`, `- 1 -` or `p. 1`) and a start number from 1 to 9999. **Leave the first page (cover) unnumbered** gives the start number to the second page. In the `1 / 24` format, the second value is the last number used, not the page count. The page cards and preview show numbers for the full list. Selected-page and split exports restart at the start number in each PDF and apply the cover setting to each PDF.

**Compress images** starts off unless you opened the file with **Compress PDF**. Enable it to recompress color and grayscale JPEG images, including those with an ICC profile. Choose a **Compression** level:

| Level | JPEG quality | Longest side |
| --- | ---: | ---: |
| High quality | 88% | 3,000 px |
| Standard (default) | 80% | 2,000 px |
| Smallest size | 60% | 1,400 px |

Existing searchable text and other image streams are preserved, including PNG-derived graphics, black-and-white (1-bit) scans, CMYK images and images with masks. Images above about 32 million pixels are also left unchanged. The app uses the compressed PDF only when it is smaller, and shows the sizes before and after the reduction. For password-protected output, both sizes are measured before encryption.

In **Watermark**, enter a line of text or choose a preset, then check its position, color and opacity on an actual page. Apply the settings and save all pages or your selection. Clearing the workspace or reloading the app clears the text.
Once applied, the watermark also appears on page cards and in the regular page preview.

Set a **Password** to protect the saved PDF with AES-256. The password is kept only in browser memory and is cleared when you start a new workspace or reload.

### Selecting pages

Clear selection and both rotation buttons stay in the desktop toolbar. Open **More** to select by page number, add or duplicate pages, move pages to another position, or remove all pages.

- On desktop, click a card to select it; on mobile, tap a card to toggle its selection.
- Use the checkbox to add or remove that page without clearing the current selection.
- Hold `Ctrl` / `⌘` while clicking to toggle pages.
- Hold `Shift` while clicking to select a range.
- Open **More → Select by page number** and enter numbers or ranges such as `2-5, 9, 12` to replace the current selection. Use the numbers shown on the cards. Overlapping entries count once. The same dialog also supports odd/even pages, inverting the selection, and selecting pages from a source file.

A selection move keeps rotations, image placement, and selection intact and can be undone in one step. The move controls are disabled when there is no change to make or while loading/exporting. Editing or deleting pages during a drag cancels that drag, so releasing the pointer cannot restore an older page list.

### Search page text

Open the magnifying glass in the toolbar, or choose **More → Search page text** on a phone. Use the magnifying glass next to the input to run the search. Search covers the PDF pages still in the workspace.

- Each matching page shows the first match in context. Use the preview button on the right to inspect a page, then close the preview to return to your results. You can load 50 more results at a time.
- All matches start checked, including those beyond the first 50. Uncheck any pages to exclude. **Select in list** replaces the workspace selection with the checked pages.
- **Extract to PDF** saves only the checked pages in workspace order without changing the selection. It uses the filename and settings in the save bar.
- Search needs text in the PDF. Run OCR first for image-only scans. Imported image files and PowerPoint slides are not searched.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl` / `⌘` + `A` | Select all pages |
| `Ctrl` / `⌘` + `Z` | Undo |
| `Ctrl` / `⌘` + `Shift` + `Z`, or `Ctrl` / `⌘` + `Y` | Redo |
| `Delete` / `Backspace` | Delete selected pages |
| `Esc` | Clear the selection, close the preview, or stop the current task |
| `←` / `→` | Move through pages in the preview |

## Publish with GitHub Pages

The repository includes a workflow that builds the fully embedded HTML and deploys it to GitHub Pages automatically.

1. Push the repository to GitHub as `html-pdf-organizer`.
2. Open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Push to `main`, or run **Deploy GitHub Pages** from the Actions tab.
4. Open the site URL shown by the successful deploy job.

Each push to `main` rebuilds `dist/index.html` from pinned dependencies, checks the runtime and the checked-in download against the fresh build, and then publishes the result.

See the [GitHub Pages deployment guide](docs/GITHUB_PAGES.md) for detailed setup and troubleshooting.

## Development and build layout

```text
.
├─ src/index.template.html       # Application template
├─ versions.json                 # Pinned dependency versions and embedded paths
├─ build-offline.bat             # Windows build entry point
├─ build-offline.ps1             # Standalone HTML builder
├─ dist/index.html               # Generated deployment artifact
└─ .github/workflows/
   ├─ build-offline.yml          # Pull request build validation
   └─ deploy-pages.yml           # Automatic Pages deployment from main
```

### Update dependencies

Edit the versions and paths in `versions.json`, then run `build-offline.bat` again.

To discard the package cache and download everything again:

```bat
build-offline.bat -ForceDownload
```

The build process automatically:

- Downloads pinned tarballs from the official npm registry
- Gzip-compresses dependency libraries and embeds PDF.js support assets for lazy decompression; CMaps are grouped into small compressed chunks for better cross-file compression
- Records SHA-256 hashes for the tarballs, PDF.js entry, and worker
- Rejects remaining external script references and unresolved placeholders
- Fails the build if the generated HTML exceeds 4.75 MiB by default (4,980,736 bytes)
- Stops when an incompatible PDF.js package-layout change requires review
- Generates `dist/dependency-manifest.json`

## Privacy and runtime network protection

The generated HTML includes:

- A Content Security Policy containing `connect-src 'none'`
- External `fetch` blocking in both the main thread and PDF.js worker
- A virtual asset loader that serves only data embedded in the HTML
- Blob URLs for the embedded PDF.js module, @cantoo/pdf-lib, and worker

The GitHub Pages version requires an initial HTML request, but the PDF content selected by the user is not transmitted by the app. For use with the network completely disconnected, open the generated `dist/index.html` locally.

`pdf-organizer.invalid` is an internal virtual asset key and is never contacted.

## Limitations

- Password-protected PDFs can be opened with the correct password. The input password is not automatically carried over to the output, so set an output password at export time if protection is still required.
- JPEG and PNG orientation is respected in the preview and saved PDF. An animated PNG contributes one page: the file’s default still image, which can differ from the first animation frame.
- PDF has no standard native WebP image filter, so WebP is converted locally before embedding. Alpha/lossless WebP uses PNG; opaque lossy WebP uses high-quality JPEG.
- Editing a digitally signed PDF invalidates its signature.
- Bookmarks and links that use unsupported actions are not carried over. Attachments are not saved. Form fields can no longer be filled in, and existing entries disappear if you standardize the paper size.
- When more than 120 pages are loaded, offscreen PDF/image thumbnails are discarded and regenerated as needed. Source data and undo history are still retained when needed; large PDFs, high-resolution images, and complex PowerPoint decks can consume substantial device memory.
- Complex PowerPoint effects, charts, and unsupported content are rasterized for visual fidelity. Isolated supported basic shapes are retained as vectors when they can be overlaid without covering other content. Overlapping shapes and effects stay in the composited raster to preserve their stacking order. A Unicode text layer is added for search/copy.
- Word (DOCX) input is not supported yet.
- The file size limit is 250 MiB per input file.
- Split downloads use ZIP32 (up to 65,535 entries and less than 4 GiB total, including archive headers). Available device memory may impose a much lower limit. Filenames may be shortened to fit common filesystem limits.

## Dependencies

| Library | Version | License | Purpose |
| --- | ---: | --- | --- |
| PDF.js | 6.5.438 | Apache-2.0 | Loading, thumbnails, and preview |
| @aiden0z/pptx-renderer | 1.4.0 | Apache-2.0 | PPTX parsing and DOM/SVG preview |
| @cantoo/pdf-lib | 2.11.1 | MIT | Page copying, rotation, and export |
| @pdfsmaller/pdf-encrypt | 1.2.0 | MIT | AES-256 password protection for exported PDFs |

Drag and drop uses Pointer Events and Touch Events directly, without a drag library. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for details.

## Contributing

Bug reports and feature proposals are welcome through GitHub Issues. See [CONTRIBUTING.md](CONTRIBUTING.md) for development guidance.

## License

Copyright © 2026 ttomohisa

Licensed under the [MIT License](LICENSE).


## Catalog metadata

`app.config.json` describes the existing standalone artifact and its network-blocking CSP. Metadata does not add runtime network permissions.

`build.output` identifies the generated `dist/index.html` and `build.aliases` lists the checked-in download, `pdf-organizer.html`. After rebuilding, run `Copy-Item dist/index.html pdf-organizer.html` in PowerShell. The metadata tests compare the application code and decoded dependencies in both files.

## Version and licensing

In Help, open **About this app** for the version, UTC build time, full app license and source address. This works even in a saved HTML file with no connection. When building from modified or unversioned sources, the source link identifies the repository rather than claiming an exact Git revision. **Copy version info** copies only public build details. Input and filenames stay out of the clipboard. Review the separate credits and licenses for bundled software or assets.

See the [changelog](CHANGELOG.md) for changes in each release.
