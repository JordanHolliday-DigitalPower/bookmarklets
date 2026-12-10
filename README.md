# bookmarklets
My collection of bookmarklets and browser scripts for Tealium, debugging, and everyday workflows.

## Tealium merge exporter

Open the two-version merge wizard in Tealium iQ, wait for the change lists, then click the installed bookmarklet. Extract the downloaded ZIP into a fresh folder and open it in VS Code. Source Control shows incoming edits against your current version using the common ancestor. If accepting a whole item could overwrite a current edit, inspect `MERGE-RISKS.json` before accepting it in Tealium.

[Bookmarklet URL](bookmarklet-urls/tealium-merge-exporter/export-tealium-merge.bookmarklet.txt) · [Readable source](tealium-merge-exporter/export-tealium-merge.js)

## Tealium release notes

Open a profile in Tealium iQ and click the bookmarklet. It starts with the loaded ancestor revision. Use **Change revision** to review another cached version. Select the changes to include, edit the Excel preview, then click **Copy Excel row** and paste into the first empty **RELEASE DATE** cell. Draft edits are kept while the dialog is open.

[Bookmarklet URL](bookmarklet-urls/tealium-release-notes-scraper/tealium-release-notes.bookmarklet.txt) · [Readable source](tealium-release-notes-scraper/tealium-release-notes.js)

## Tealium merge comment

Open a profile in Tealium iQ, or the merge wizard, and click the bookmarklet. It shows the next available version number with a copy button. This is the highest cached version in the same series (for example 3.1.x) as the most recently created version, plus one. Only titles that start with `V x.y.z` count. **Based on** defaults to the loaded version. In the merge wizard, the first **Merged versions** row starts with the incoming version. Click **Add version** to add a row for each merged version. Then tick the environments under **Published to**. These are Dev, QA, Prod and any custom publish targets. Versions named like `V 3.1.146 DEV (Product normalization fix)` appear as `V 3.1.146 DEV` after **Based on** and `V 3.1.146 (Product normalization fix)` after **Merged**. Titles in any other format are copied as written. Edit the comment if needed, then click **Copy comment**. After a manual edit, selection changes no longer update the comment until you click **Regenerate**.

[Bookmarklet URL](bookmarklet-urls/tealium-merge-comment-builder/tealium-merge-comment.bookmarklet.txt) · [Readable source](tealium-merge-comment-builder/tealium-merge-comment.js)

## Tealium tag numbers

Open a profile in Tealium iQ and click the bookmarklet. It reads tag titles named `prefix NNN - name`, such as `Google Ads 412 - Purchase`. All prefixes share one number space from 100 to 999. A prefix claims every hundred that one of its tags sits in. The grid shows each hundred as ten rows of ten. Free numbers are white, and a dot marks a number shared by more than one tag. Hover a cell to see its tags, and click a free cell to copy its number. **All prefixes** lists the hundreds each prefix claims and the unclaimed ones. Pick a prefix to list its gaps, for example `403–410 · 8 free`, followed by the open space after its last used number. Click a gap to highlight it and copy its first number. The search box matches titles, numbers and UIDs. Tags in any other format are listed at the bottom.

[Bookmarklet URL](bookmarklet-urls/tealium-tag-number-finder/tealium-tag-numbers.bookmarklet.txt) · [Readable source](tealium-tag-number-finder/tealium-tag-numbers.js)

## Install a bookmarklet

Open its bookmarklet URL file on GitHub and copy the full single line starting with `javascript:`. Create a browser bookmark, give it a name, and paste that line into the URL field. Click the bookmark on the page where the tool runs. To update an installed bookmark, replace its URL with the newly generated one.

## Add a script

Put a standalone browser `.js` file in its tool folder. On a source or build change pushed to `main`, GitHub Actions updates the corresponding files in `bookmarklet-urls/`. Renaming or deleting a source removes its old URL. The workflow commits generated changes using the repository token, so the repository must allow the workflow to write to `main`.

To build locally, stage new JavaScript files so Git can discover them, then run `python tools/build_bookmarklets.py`.
