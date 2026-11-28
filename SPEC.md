# Catalog — spec

A personal library: the organizing half of Goodreads, without the social half. Import a Goodreads export, group books into collections, keep notes and reading progress, manage a to-read queue, add books by search or by hand. Installable PWA, no backend: everything lives on the device and works offline; the internet is only used to look books up and fetch covers. Cat-librarian theme throughout.

## Data

All records live in IndexedDB (database `catalog`, schema version 2). Memory holds the working copy: the app reads everything once at launch, and from then on every user action is applied in memory, rendered, and written as **one transaction** containing only the changed records.

### Book

```json
{
  "id": "uuid", "title": "Dune", "subtitle": "", "authors": ["Frank Herbert"], "authorSort": "Herbert, Frank",
  "isbn10": "", "isbn13": "9780441013593", "publisher": "Ace", "year": 1990, "originalYear": 1965,
  "pages": 412, "binding": "Paperback", "coverId": 12345, "coverUrl": "", "coverCheckedAt": 0, "olWork": "/works/OL893415W",
  "goodreadsId": "234225", "seriesName": "Dune", "seriesNumber": "1", "subjects": ["science fiction", "arrakis"], "subjectsAt": 1762500000000,
  "status": "read", "rating": 5, "review": "", "collectionIds": ["uuid"],
  "queueRank": "", "owned": true,
  "needsLookup": false, "deleted": false,
  "source": "goodreads", "addedAt": 1762500000000, "fieldAt": { "title": 1762500000000, "…": 0 }, "updatedAt": 1762500000000
}
```

- `status`: `want` (want to read), `reading`, `read`, or `none`. Exactly one per book.
- When a book was read lives in its reads (below), not on the book. Status changes carry their reads: entering `reading` opens a read started today (unless one is open, so reading a read book again is a reread); entering `read` closes the open read with today's date, or adds a read finished today; entering `want` or `none` deletes an unfinished read (finished reads are kept); entering `want` also puts the book at the end of the queue.
- Books saved before 0.4 also carry `started`, `finished` and `readCount`. They're no longer book fields: the database upgrade and the backup reader turn them into reads (see Reads), and they're dropped the next time the book is saved.
- `collectionIds`: any number of collections.
- `subjects`: up to 20 cleaned Open Library subjects, places and times (see Discover), for Discover. `subjectsAt`: when they were last looked up; a book with none found is tried again after 30 days.
- `seriesName`, `seriesNumber`: the series and the book's place in it. The number is text ("1", "2.5" for a novella between 2 and 3, "1-3" for an omnibus) and sorts by its leading number. Books with the same series name (ignoring case and accents) form a series; see Series.
- A title that still ends in a Goodreads series suffix ("Mort (Discworld, #4)", or "(Discworld #4)", or "(Discworld, #8; City Watch, #1)", which takes the first) on a book with no series has it split off whenever records are read: at launch, from a backup or from a safety copy. The split fields take the title's own `fieldAt` stamp rather than now, so devices that convert separately produce identical records; the stored record is rewritten the next time the book is saved.
- `queueRank`: the book's place in the to-read queue (see Ordering). Only meaningful while `status` is `want`.
- `rating`: 0 (unrated) to 5, shown as paws.
- `coverId`: an Open Library cover id; `coverUrl`: an https Google Books thumbnail. `coverCheckedAt`: when a cover look-up last found nothing (retried after 30 days).
- `needsLookup`: saved by ISBN while offline; `title` may be empty until the details arrive.
- `fieldAt`: when each field last changed. Every editable field has one, `deleted` included.
- `updatedAt`: the latest of `fieldAt`.
- Every field is sanitized on create, edit, load and import (bad ISBNs dropped, numbers range-checked, text trimmed and capped, unknown fields ignored). A record without an id, or without a title unless it's awaiting look-up, is skipped.

### Reads

```json
{ "id": "uuid", "bookId": "uuid", "started": "2026-03-02", "finished": "2026-03-20", "done": true, "at": 1762500000000, "updatedAt": 1762500000000 }
```

- One record per time through a book. `done` with a `finished` date is a dated read; `done` without one is a read whose date isn't known; not `done` is the read in progress (at most one per book). Dates are optional and a start can't be after the finish.
- Reads are records of their own, merged whole on `updatedAt`, so reads logged on two devices both survive a merge.
- A book's reads, in order: the one in progress, then by finish date newest first, then undated. "Read N times" counts finished reads. A finished read is a **reread** when the book has an earlier finished read (an undated read counts as earlier).
- **Progress belongs to the read in progress**: only progress logged since that read began counts, so a reread starts from zero.
- **Reads converted from older data** (pre-0.4 books, Goodreads imports) get ids built from the book's id: `<bookId>~d<finish date>` for a dated read, `<bookId>~u1`, `~u2`… for reads of unknown date, `<bookId>~o` for one in progress. Two devices converting the same data make the same records, so merging their backups doesn't double anything, and a converted read that was deleted isn't made again. For a pre-0.4 book: a finish date becomes a dated read (with the start date, unless the book is being read again, in which case the start belongs to the open read); `readCount` (at least 1 for a read book) is made up with undated reads; a book being read gets an open read.

### Notes, progress, collections

```json
{ "id": "uuid", "bookId": "uuid", "readId": "uuid", "text": "Fear is the mind-killer.", "page": 8, "at": 1762500000000, "updatedAt": 1762500000000 }
{ "id": "uuid", "bookId": "uuid", "page": 120, "percent": null, "at": 1762500000000, "updatedAt": 1762500000000 }
{ "id": "uuid", "name": "Sci-fi", "rank": "i", "updatedAt": 1762500000000 }
{ "id": "sw-OL81633W", "work": "/works/OL81633W", "title": "Kitchen", "authors": ["Banana Yoshimoto"], "verdict": "no", "features": ["a:banana yoshimoto", "s:japanese fiction"], "peeked": false, "at": 1762500000000, "updatedAt": 1762500000000 }
```

- A note is non-empty text with an optional page. `readId` (optional) says which read it's about; without one, or if that read was deleted, it's about the book in general.
- A progress record is a page or a percent (0–100), never both. The book's current position is its latest live record. With a page count it shows as a percentage; at 100% a "Mark as read" button appears.
- Collection names are unique, ignoring case.
- Deleting a collection removes it from its books; the books stay.
- A **swipe** is a verdict on a book Discover dealt: `no` (Not for me), `want` (Want to read) or `read` (Already read). One per Open Library work (the id comes from the work), so swiping the same book on two devices merges to one verdict. `features` keeps the card's taste features, so what Discover learns can be recomputed from swipes alone; `peeked` says the card's details were opened first. Restoring or clearing a "not for me" marks the swipe deleted.

### Deletion

Nothing is ever removed from storage. A delete sets `deleted: true` (books: through `fieldAt` like any field), so merging an older copy can't bring the record back. Deleted books are listed under Settings → Recently deleted and can be restored.

### Ordering

The to-read queue and the collection list are ordered by fractional ranks: base-36 strings that sort in list order. Moving one item gives it a rank between its new neighbours, so a move writes one record. A rank never ends in `0`, which guarantees there is always room between two ranks. Unranked or tied items are given evenly spaced ranks the first time one of them moves.

### Settings and device values

Stored in the `meta` object store:

- `settings`: `{ cats: 'lively' | 'subtle' | 'off', goals: { "2026": { books: 40, pages: 12000 } }, mutedLanes: ["s:horror"], collectionOrder: 'az' | 'custom', updatedAt }`. Travels with backups (merged whole on `updatedAt`, like any settings change). A goal may have books, pages or both; one with neither is removed. Backups from before goals existed read with `goals: {}`, from before Discover with `mutedLanes: []`, and from before collection ordering with `collectionOrder: 'az'`.
- Device-only, never in backups: `prefs` (library layout, sort, status, collection and year filters), `lastExport`, `backupSnoozedUntil`, `seenVersion`, `discover` (`{ deck, cursors, exhausted }`: the dealt cards with everything needed to show them offline, and paging state per Open Library search).

### Storage

| Store | Key | Holds |
| --- | --- | --- |
| `books`, `notes`, `progress`, `collections`, `reads`, `swipes` | `id` | the records above (`reads` since version 2, `swipes` since 3) |
| `meta` | name | settings and device values |
| `snapshots` | `id` | `{ id, at, reason, version, counts }` |
| `snapshotData` | `id` | `{ id, gz }` (gzipped JSON) or `{ id, json }` where compression isn't available |

- Schema changes are appended as migration steps; released steps are never edited. Version 2 (0.4) adds the `reads` store and, inside the upgrade, turns every book's old read dates into reads (see Reads). Safety copies taken before the upgrade are converted the same way when read, so they still restore correctly. Version 3 (0.6) adds the `swipes` store.
- When another tab opens a newer version, this tab closes its connection and shows "Catalog was updated in another tab. Reload."
- If IndexedDB can't be opened (some private-browsing modes), the app runs from memory and Settings warns that nothing will be kept.
- If a write fails (for example, the device is out of space), a banner says changes are not being saved and offers Try again and Export backup. The failed changes are kept in memory and retried every 15 seconds and when the app goes to the background.
- After every successful write, a BroadcastChannel message tells other open tabs to reload from storage.
- The app calls `navigator.storage.persist()` at startup.

## Safety copies (snapshots)

Whole-library copies kept in IndexedDB on this device:

- A daily copy, taken at launch, hourly while open, and when the app goes to the background — but only if the library changed since the last copy and none was taken today.
- A copy before every import (`import`), bulk delete (`delete`), snapshot restore (`restore`), backup merge (`merge`) and clearing Not interested (`dismissed`), and on request (`manual`).
- Kept: the newest copy of each of the last 7 days; the newest of each week back to about 5 weeks; and the 5 newest event copies from the last 30 days. Everything else is deleted after each new copy.
- **Restoring** turns the copy into ordinary edits stamped now: books and records go back to the copy's values, and anything created since is marked deleted. A restore therefore merges like any edit, and merging an older backup can't undo it.

Safety copies don't survive deleting the app or losing the device. Backup files do.

## Backup files

```json
{ "format": "catalog-library", "version": 3, "exported": "ISO time", "settings": {}, "books": [], "notes": [], "progress": [], "collections": [], "reads": [], "swipes": [] }
```

- Everything, deleted markers included. Saved through the share sheet where available (iOS: Save to Files), otherwise downloaded. Named `catalog-YYYY-MM-DD.json`.
- **Merging** a backup: books merge field by field (the newer `fieldAt` wins; a tie keeps this device's value); notes, progress, collections, reads and swipes merge whole on `updatedAt`; settings on their own `updatedAt`. Before merging, a dialog reports the new, updated and deleted books, and a safety copy is taken.
- Unreadable records are skipped and counted. A repeated id keeps the newest values.
- Version 2 (0.4) added `reads`; version 3 (0.6) added `swipes` (earlier files read with none). Version 1 files (no `reads`, read dates on books) still read: their books' read dates become reads as described under Reads. Changing this format means bumping `VERSION` in `src/lib/backup.js` and keeping earlier versions readable.
- **Reminder**: the library shows "Save a backup file" when there are books and changes since the last export, and the last export was never or at least 7 days ago. Later hides it for 3 days.

## Goodreads

### Import

From Goodreads: My Books → Import and export → Export Library (desktop site only). The CSV columns used:

| Goodreads | Catalog |
| --- | --- |
| Book Id | `goodreadsId` (the re-import match key) |
| Title, Author, Additional Authors, Author l-f | `title`, `authors`, `authorSort`; a series suffix in the title ("The Way of Kings (The Stormlight Archive, #1)") becomes `seriesName` and `seriesNumber` |
| ISBN, ISBN13 (written as `="…"`) | `isbn10`, `isbn13` (empty `=""` ignored) |
| My Rating, Publisher, Binding, Number of Pages, Year Published, Original Publication Year | `rating`, `publisher`, `binding`, `pages`, `year`, `originalYear` |
| Date Read, Read Count | reads: the Date Read is the latest finished read, and Read Count (at least 1 for read books) is made up with reads of unknown date; currently-reading books get a read in progress. Goodreads keeps every read's dates on its site but exports only these two. |
| Date Added | `addedAt` (noon local time on that day) |
| Exclusive Shelf | `status`: read → read, currently-reading → reading, to-read → want; a custom exclusive shelf → `none` plus a collection of that name |
| Bookshelves | collections (shelf slugs become names: `did-not-finish` → "Did not finish", `sci-fi` → "Sci-fi") |
| Bookshelves with positions | the to-read position, which orders the queue |
| My Review | `review` (HTML line breaks and entities turned into plain text) |
| Private Notes | a note |
| Owned Copies | `owned` |

- Rows without a title are skipped and counted.
- Matching, in order: Goodreads id, then ISBN-13, then title (ignoring leading articles) plus first author. Collections are reused by name, ignoring case.
- Matched books (when "Update books I already have" is on, the default) take Goodreads' status, owned flag and id; its rating and review when Goodreads has one; any reads they're missing (a Date Read with no read finished that day, or fewer finished reads than Read Count), so a reread logged on Goodreads since the last export arrives as a new read; and fill in ISBN, pages, publisher, years, format, author sort and series (name and number together) only where Catalog has none. Collections are added, never removed. A private note is added unless the book already has a note with the same text.
- New to-read books join the end of the queue in their Goodreads to-read order.
- The preview shows new books, updated books, unchanged books, new collections and notes. Import takes a safety copy first and writes everything in one transaction. Importing the same file twice changes nothing.

### Export

Settings → Export Goodreads CSV writes Goodreads' exact columns (titles with their series suffix put back when the book has a series number, `="…"` ISBNs, `yyyy/mm/dd` dates, Date Read from the latest finished read and Read Count from the number of finished reads, shelves from collection names, `to-read (#n)` positions from the queue, notes joined into Private Notes), so Goodreads, StoryGraph and others can import it, and Catalog can re-import it. A selection can be exported the same way.

## Online look-ups

The only network use. Nothing about the library is sent anywhere except what's being looked up: the search text, an ISBN, a title and author, or an Open Library work id (to Wikidata, for series).

- **Search** (Add tab, next to Discover): an ISBN (any punctuation, checksum-valid ISBN-10 or -13) searches by ISBN; anything else is a text search. Open Library first; Google Books when Open Library has nothing.
- Open Library results carry the ISBN only when searching by it: a work has many editions, and the others aren't known to be this one.
- Results already in the library (same ISBN-13, or same title and first author) say "In library" instead of Add.
- **Add as**: the status new books get (default Want to read).
- **Add by hand**: a form prefilled from the search box (an ISBN goes to the ISBN field, anything else to the title). Works offline.
- **Scan barcodes** (shown when the browser can use a camera): a camera view that keeps scanning until Done, reading the EAN-13 barcode on the back of a book (978/979 prefixes; checksum-checked; each ISBN once). With one book, its ISBN goes into the search box and is searched. With several, they're looked up like a pasted list. Offline, every scanned book is saved for later (skipping books already in the library). The browser's own BarcodeDetector is used where it reads EAN-13; otherwise (Safari, desktop Chrome on Linux and Windows) a ~950 KB WebAssembly decoder is loaded from this site on the first scan and cached by the service worker, so scanning works offline after that. If the camera is blocked, the view says so and suggests typing the ISBN.
- **Paste a list**: up to 200 lines, each an ISBN or title, looked up one by one. Matches are pre-ticked unless already in the library; Add adds the ticked ones.
- **Requests** go one at a time, at most one per 1.1 seconds per host (Open Library allows anonymous browser clients about one a second). Searches the person is waiting for go ahead of background work.
- **Background work**, while online: first, books saved for later (`needsLookup`) get their details; then books without a cover get one, newest first. Covers are looked up as Open Library cover ids and shown with `covers.openlibrary.org/b/id/{id}-{S|M|L}.jpg`. ISBN-keyed cover URLs are never used: Open Library limits them to 100 per 5 minutes per IP. A miss stamps `coverCheckedAt`; it's retried after 30 days, or straight away via the bulk action "Look for covers again". Results are saved in batches of six. A 403, 429 or 5xx pauses background work for 5 minutes.
- **Background covers** also bring a page count (Open Library's median for the work) when the book has none, an original year (Open Library's first-published year) when the book has none, and the subjects Discover and Explore use: the same request asks for the work's subjects, places and times. Books that already have a cover get their subjects the same way, once. Search results carry subjects too, so books added from search don't need the extra request.
- **Page counts on request** (Settings → Page counts, or "Fill them in" on the stats page): the books without a page count are queued for the background worker ahead of covers. Each is searched on Open Library (by ISBN, else title and first author; the first result with a page count and, for a text search, the same title, ignoring leading articles), then Google Books the same way. Books still without one are marked "Not found online" for this session.
- **Progress**: while background look-ups run, a bar shows "N of M books" and roughly how long is left (measured from the run once five books are done, else 1.2 seconds a book), or that it continues when back online, or that Open Library asked it to pause. It shows on the Library, Settings, Page counts, Your lanes, Discover (compact) and Explore (compact), and updates in place each book. Look-ups only run while Catalog is open.
- **Series** (Wikidata): see Series. After one book is added from search or by hand while online, Catalog asks Wikidata which series it's in (background priority) and, if it finds one and the book has none, sets it.
- **Offline**: detected from the browser's online/offline events and from any failed request. Search, Paste a list and "Fill in from the web" are disabled with a note saying why. "Save ISBN for later" adds a placeholder book whose details fill in when the app is next online.
- **Scanner offline**: the decoder isn't part of the offline download; it's cached (`scanner` cache) the first time someone scans.
- **Covers offline**: the service worker caches cover images (cache-first, at most 500, kept a year, and the whole cache dropped first if storage runs short so covers can never crowd out the library). Covers that aren't cached show a generated cloth-bound cover with the title and author. Search API answers are never cached.

## Screens

Bottom tabs: **Library**, **Reading**, **Add**, **Collections**, **Settings**.

- **Library**: search (title, subtitle, authors, series, ISBN, publisher, review and notes; every word must match; accents and case ignored), status chips with counts, a collection filter (or "In no collection"), sort (recently added, title ignoring articles, author surname, rating, series (each series in order, then books in no series by title), date read (the latest finished read), recently changed), grid or list; list rows say "Read N×" for books read more than once, and name the series and number. Layout, sort and filters are remembered.
- **Books read by year**: with the Read chip pressed, a second row of chips lists every year a book was finished, newest first, with how many books (a book read twice that year counts once), after All years. A year shows the books with a finished read that year whatever their status now (a reread in progress included), the way the stats page counts them; it combines with the collection filter and search, switches the sort to Date read (by that year's finish date) when first chosen, and says "N books finished in YEAR" with a link to that year's stats. List rows give the finish date (also when sorting by Date read). Choosing another status lets go of the year. The stats page's "See them on the shelf" opens the same view; pressed chips are scrolled into view. Only the rows on screen are drawn, so thousands of books scroll smoothly.
- **Select mode** (Select, or long-press a book): tap to toggle, shift-click for a range, "Select all N" for everything matching the current filters. Actions: Status, Collection (add to any, create a new one, remove from any the selection is in), Delete (asks first, takes a safety copy, Undo), More (look for covers again, export as Goodreads CSV). Done leaves select mode.
- **Book**: cover, title, authors, the series and number (opens the series page), rating paws (tap the same paw to clear), status, progress for the read in progress (page of N, or percent when the page count is unknown), **Reads** (each read with its dates and note count, which jumps to its notes; Edit; Delete with Undo; **Start a reread** for a book read before with none in progress; **Add a past read**, dates optional), collections (toggle, or create one), **notes** (dated, optional page, edit, delete with Undo; an **About** picker chooses the read or the book in general, defaulting to the read in progress; once the book has reads, notes are grouped by read, in the same order as the Reads card, then the book in general, so each read's impressions can be compared), review, and a catalog card of details with Edit details, Fill in from the web (fills only empty fields) and Delete (Undo).
- **Reading**: *Reading now* (books with status Reading, each with its progress), this year's goal card (see Reading goals), and *Up next*: the to-read queue in order. Drag a row by its handle, or use Top / Up / Down; Start moves a book to Reading.
- **Reading stats** (`#/stats`, from "See reading stats" on the goal card): see Reading goals and stats. A year with books that have no page count offers "Fill them in" (the Page counts list).
- **Explore your reading** (`#/explore`, from the stats page and the goal card): for the books read (status Read or a finished read) or the whole library:
  - **When they were written**: a column chart by century (Ancient before 500, Medieval to 1499, then by century to this one, empty ones shown), from the original year, else the year. Tap a century to list its books (oldest first, a dozen then Show all); from 1500 on, a second chart breaks it into decades, and tapping a decade narrows the list. Books with no year are counted.
  - **Themes**: the 12 subjects most books share (two or more; dates like "19th century" left out), as ranked bars. Tap one to list its books. Before subjects arrive it says where they come from, with the progress bar.
  - **Most-read authors**: the 10 main authors with two or more books, as ranked bars, tap for their books.
- **Page counts** (`#/pages`, Settings): books without a page count, read ones first, each with a box to type it in; Look up all (see Online look-ups).
- **Add**: see Online look-ups; also links to the Goodreads import.
- **Collections**: each with its book count and three covers; tap to open the library filtered to it. **A–Z** (the default: by name, ignoring case, numbers in number order) or **My order** (the order they were made in, with Move up/down); every list and picker of collections follows the choice, and it syncs with backups. Rename, Delete. A link shows books in no collection. Below them, **Series**: every series with a book in the library, by name (ignoring leading articles), with its book count and covers; tap to open it.
- **Discover** (`#/discover`, the Add tab's other half), **Your lanes** (`#/lanes`), **Not interested** (`#/dismissed`, from Settings): see Discover.
- **Settings**: Save backup file, Merge a backup; Safety copies; Recently deleted; Not interested; Page counts; Goodreads import and export; Cats (Lively, A few, None); Covers status, the look-up progress bar, and Fetch now; What's new; Restart now when an update is waiting; Install on iPhone help.
- **Undo**: bulk status and collection changes, and deleting books, notes or collections, show a toast with Undo. Undo writes the old values back as new edits.

## Series

A series is the books sharing a `seriesName`; there's no separate series record, so series merge, back up and undo with their books.

- **Where series names come from**: Goodreads titles (on import, and for books imported before 0.5); Edit details (Series, Number in the series); Wikidata, for a book just added and through Fill in from the web on any book without a series; and "Add the rest" below. A Wikidata name is spelled the way the library already spells that series, when it has it.
- **Series page** (`#/series/<name>`, from the book page's series line, the Collections tab, or an Add result's "Add the rest"): the series' books in number order (books without a number last), each with its number, cover and status, tapping through to the book. Back returns to where the page was opened from.
- **Find the rest** (online): asks Wikidata's query service (`query.wikidata.org/sparql`, which allows browsers) for the series. It's found from the series' first two books: by Open Library work id (P648) when the book has one, else by English title and the first author's surname. Of the series a book belongs to (P179), the one named like the library's series wins, then one that numbers the book (the P1545 qualifier), then the first. Its members are then listed: every item that's part of the series, except editions (P629) and sub-series, one per book with its number, earliest publication year (P577), authors (P50) and Open Library work id; items without an English title are left out.
- The page then shows **one shelf**: the library's books and the missing ones in series order. Missing books show an empty slot and a checkbox, ticked for numbered books and unticked for unnumbered ones (companions, short fiction). A library book Wikidata lists (same Open Library work, or same title ignoring leading articles) is shown as yours even if it has no series yet.
- **Add N to Want to read** adds the ticked books with status Want to read, at the end of the queue in series order, with the series name and number, authors (the series' first author when Wikidata lists none), original year and Open Library work id; `source` is `wikidata`. Library books Wikidata lists that have no series get it in the same edit. One toast, one Undo. Covers and page counts arrive with the background cover look-up.
- **Add page**: a result already in the library that has a series shows "Series #n · Add the rest", which opens the series page and finds the rest straight away.
- When Wikidata has nothing, the page says so; when it doesn't answer, Try again. Lookups aren't cached between launches.

## Discover

Book recommendations as a deck of cards, from what the library says the reader likes. Everything is computed on the device; Open Library is only asked for candidates and descriptions. There are no other readers' data, so there's no "readers who liked X also liked Y": recommendations come from what books are about and who wrote them, which is good at more of a lane and weaker at surprise, hence the wildcard.

### Taste (`src/lib/taste.js`)

- **Features** of a book: its main author (only the first: Goodreads lists translators and editors as additional authors; "Anonymous", "Unknown" and "Various" are ignored), its subjects, its collections that describe a topic, and its era (before 500, before 1500, by century to 1900, then by half-century), from the original year or else the year.
- **Subjects** are cleaned: lower case, no accents; library-system and bestseller tags ("Accessible book", "In library", "nyt:…"), and words that say nothing ("Fiction", "Literature", "Classics") dropped; "Fiction, historical, general" becomes "historical fiction"; catalogue headings ("Russia -- Social life and customs -- 19th century") split into their parts. At most 20.
- **Shelves**: a collection named like Favorites ("favorites", "faves", "loved", "5 stars", …) marks its books as loved rather than describing them; one named like Owned, Kindle, Library, To buy or Did not finish says nothing about the book and is ignored; any other collection is a topic.
- Features are weighted by type (author 1.4, subject and collection 1, era 0.5) and by rarity across the library (TF-IDF: `ln((N + 1) / (df + 1)) + 1`), so "fiction"-like features count for little; a feature the library has never seen weighs as if no book had it. Each book's vector is normalised; similarity is the cosine.
- **How much each book counts**: a read book by its rating (5 paws 2, 4 paws 1.5, 3 paws 0.8, 2 paws 0.3, unrated 1, or 2 when on a Favorites shelf), plus 0.5 per extra completed read (at most 1); 1 paw is −1, which counts against its features. Reading 1.2, Want to read 0.5, others 0.3.
- **Lanes**: the liked books (count above 0, with at least one feature besides era) are clustered by average-linkage agglomerative clustering: each starts alone, and the two groups whose books are most alike on average (weighted by how much each counts) merge, until no two groups average 0.15 or more. Groups that share nothing never merge, so the number of lanes comes from the library. Groups of fewer than 3 books aren't lanes; the 12 biggest (by total weight) are. Fewer than 4 liked books means no lanes yet. It's deterministic, and libraries over 1,500 liked books cluster their best-liked 1,500.
- A lane is named by its two strongest features (collections before subjects before authors on ties), skipping "19th century"-like subjects where it can, and keeping the longer of two that overlap ("Japanese fiction" over "Japan"). Its key is its strongest such feature; keys are unique.
- **Learning from swipes**: each swipe counts for the lane its features are closest to now, so swipes survive lanes being recomputed. Want to read and Already read count 1 toward the lane's yes; opening the details first adds 0.25. Not for me counts 1 toward no and nudges the lane's centre away from the card's features (a quarter of the card's direction, a Rocchio update). Swipes halve in weight each year. Not-for-me swipes and 1-paw books also make an anti-profile that every card is scored against. All of this is a function of the library and its swipes, so it syncs, backs up and undoes with them.

### Dealing (`src/lib/discover.js`)

- **Searches** per lane: its two strongest subjects together, its main author, each of its two strongest subjects alone (by rating), its second author. Open Library search, 20 results a page, asking for subjects and the description. Each search's next page is remembered (on the device), and a search that returns fewer than 20 results, or nothing new, isn't asked again. The **wildcard** search is a subject at least two liked books have that no lane leads with, chosen at random.
- **Candidates** skip study guides and the like ("SparkNotes", "summary of", "companion to", …), works whose editions are all in a language other than English or whose title isn't in Latin script (Open Library keeps many translations as works of their own; works with no language recorded stay), books in the library, books already in the deck, and books swiped on: Not for me for a year, Want to read and Already read for good.
- **One book, many records**: Open Library often has one book as several works (a translation, an edition, a volume), with the author spelled differently. Two records are the same book when their work ids match, or when their core titles match and an author on each is the same person. The core title drops bracketed notes, the subtitle (after ":", ";", " - " or " / "), a trailing "…, X edition", imprint and edition words ("Penguin Classics", "Modern Library", "A Novel", "Unabridged", …), a trailing volume or part number ("Book 1", "Vol. 2", "Books 1 and 2"), a leading article in several languages, English articles anywhere, and punctuation ("&" reads as "and"). Authors are compared by their name parts as consonant skeletons (vowels, y and j dropped; c and q as k, w as v, ph as f, h after a consonant dropped; doubles collapsed; initials left out): the same person when more than half of the shorter name's parts appear in the other, so "Fyodor Dostoyevsky", "Fiodor Dostoïevski" and "F. M. Dostoevsky" match, as do "Haruki Murakami" and "Murakami Haruki", but "Brian Herbert" and "Frank Herbert" don't. Of several editions in a search's results, the one with the most reading-log entries is kept; a saved deck drops any later duplicates. Translations with different English titles ("Demons", "The Possessed") aren't recognised as one book.
- **Score**: similarity to the lane's centre, plus 0.15 × popularity (log of Open Library's reading-log count, capped), minus 0.5 × similarity to the anti-profile. Wildcards are scored against the whole liked profile. Scores of 0.02 or less are dropped.
- **Which lane deals each card**: Thompson sampling. Each lane draws from Beta(1 + yes, 1 + no) and the highest draw deals its best remaining card, so lanes that get yeses deal more and quiet ones still deal now and then. Every eighth card is a wildcard when there is one; when the lanes run dry, wildcards fill in. Muted lanes never deal.
- **Why this**: each card names the one or two liked books (counting 1 or more) it's most like.
- **A deal** adds up to 15 cards: whatever the pools already hold, then a search for each lane whose pool has fewer than 4 usable candidates, in up to three rounds, adding a couple of cards after each answer so the deck grows while the rest arrive. At most one search per lane plus four per deal. The first deal happens when Discover opens with an empty deck; the deck is topped up in the background whenever it drops below 10. Descriptions for the next three cards are fetched in the background, and new cards' covers are loaded so the service worker caches them; the deck is saved on the device, so cards can be swiped offline.

### Screens

- **Discover**: the top card shows its cover, lane, title, author, year and pages, and "Because you liked …". Drag right (or →) for Want to read, left (or ←) for Not for me, up or tap (or ↑) for details; buttons do the same, plus Already read (or R). Want to read adds the book to the end of the queue with its subjects; Already read adds it as read with one undated read, so it doesn't count toward this year. Each swipe is one edit with Undo, which puts the card back on top. The footer counts the cards left; under 10 it offers Deal more, says when more need the internet, and names lanes that have run out of searches ("Running low on … picks").
- **Details**: a bigger cover, the description (fetched when opened if it wasn't with the card; "wasn't downloaded" offline), up to 10 subjects, Why this (the lane, and the library books it's most like, which open), **More like this** (searches by the card's subjects and author, ranks against a blend of its lane and the card, and puts up to 5 right after it), Back to the card (or Esc), and the swipe buttons.
- **Your lanes**: each lane with its book count, five covers, its strongest features, how many cards from it were kept and passed on, **Deal from this lane** (moves that lane's cards to the front and deals more from it), and **Mute** (muted lanes aren't dealt, and their cards leave the deck). While books are still waiting for subjects, a note says how many.
- **Not interested** (Settings): books passed on, newest first, each with Restore; **Clear all** asks first, takes a safety copy and offers Undo. Clearing also forgets what Discover learned from them.

## Reading goals and stats

- **What counts**: every finished read with a date counts in its year, rereads included, whatever the book's status now; a book read in 2021 and again in 2026 counts in both. Reads of deleted books don't count. Goodreads exports only the latest Date Read, so a Goodreads import can't place earlier reads in a year (they arrive as reads of unknown date).
- **Undated reads**: reads with no finish date, and books marked Read with no reads, count in no year. The stats page lists those books ("N books have a read with no finish date"); each opens its book page, where the read can be dated or deleted.
- **Pages**: a read adds its book's page count; reads of books without one aren't in the page total, and the goal card and stats say how many.
- **Goals**: per year, set from the goal card (Set a goal / Edit; clearing both numbers removes it). Past years can have one too ("Add the goal you had"), since Goodreads doesn't export reading-challenge goals.
- **Pace**: an even pace through the year. `expected = goal × day of year ÷ days in year`; ahead or behind by `round(done − expected)`, otherwise on pace. The meter's tick marks where an even pace would be today. The rate needed to finish counts today as a reading day: "about one every N days" (N ≥ 2), "about one a week / every N weeks" (10+ days apart), or "about N a day". Pages always show a per-day rate.
- **Statuses**: goal reached (and how far over), missed by N (a past year), starts January 1 (a future year), or ahead / behind / on pace.
- **Goal card**: the year's headline (books if set, else pages) with a meter per measure; without a goal, the year so far and a Set a goal button. On the Reading tab it links to the stats page.
- **Stats page**: year chips (All time, then years with finished books, years with goals, and this year; newest first; opens on this year), the goal card for that year, totals (books read, with how many were rereads; pages; average rating of rated books; average length), *Books finished each month* (one column per month; the tallest is labelled; hover or focus shows the month's books and pages; each column has a full text description), *Books finished each year* (every year from the first finished book to now, gaps included; the selected year in green, the rest gray; tap one to switch), longest and shortest book (with page counts), and the year's reads newest first with finish date, a Reread stamp where it applies, and rating (first 10, then Show all), with "See them on the shelf" for the Library filtered to that year. The list doubles as the charts' table view.
- **All time** (the first chip): lifetime totals over every finished read of a live book, dated or not, plus one for each book marked Read with no reads (books read with "since" the first dated year and the rereads; pages; average rating; average length), *Books finished each year* with no year picked (tap one to open it), longest and shortest book, and *Year by year*: a table of each year with reads, newest first (books, pages, average rating to one decimal; the year opens that year's stats), then a "No finish date" row, so the rows add up to the Books total. "See them on the shelf" opens Library → Read → All years, sorted by date read. Goals are per year, so All time has no goal card.

## Cats

- Drawn in code (`src/lib/cats.js`), never images: 6 poses (sitting, loaf, asleep, peeking over a book, reading, on a book pile) × 8 coats (ginger, brown tabby, gray, black, white, tuxedo, calico, Siamese) × eyes × accessory (round glasses, bow, scarf). Every cat comes from a seed, so it can be redrawn exactly.
- **Background**: a few cats are scattered behind each page and reshuffled every time the page changes. On wide screens they keep to the margins beside the content column. Settings: Lively (4 on a phone, 8 wide), A few (2/4), None. Text that sits directly on the page has a halo in the page colour, so it stays readable over them.
- **Perch**: one cat peeks over the top edge of the tab bar, at a random spot; hidden while selecting.
- **Mascots**: fixed cats for the empty library, empty queue, no results, offline, importing, done and missing-book states.
- All cats are `aria-hidden`.

## What's new

`CHANGELOG.md` is bundled. After an update, the notes for versions since the last one seen on this device appear once (up to 3). A first launch shows nothing. Settings → What's new reopens the latest, with earlier ones folded away.

## Updates

The service worker uses `registerType: 'prompt'`: a new version downloads in the background and takes over on the next launch, or immediately via Settings → Restart now. It never reloads the app mid-use.
