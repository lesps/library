import { describe, it, expect } from 'vitest';
import { createBook } from '../../src/lib/book.js';
import { createNote } from '../../src/lib/records.js';
import { createRead } from '../../src/lib/reads.js';
import { normalize, queryBooks, statusCounts, toReadQueue, queueEndRank, findDuplicate, SORTS, yearsRead, finishedIn } from '../../src/lib/library.js';

const T = 1_700_000_000_000;
let n = 0;
const book = (f) => createBook(f, { now: T + n++, id: `b${n}` });
const books = [
  book({ title: 'The Left Hand of Darkness', authors: ['Ursula K. Le Guin'], status: 'read', rating: 5, collectionIds: ['c1'] }),
  book({ title: 'Dune', authors: ['Frank Herbert'], status: 'want', queueRank: 'm', collectionIds: ['c1'] }),
  book({ title: 'Emma', authors: ['Jane Austen'], status: 'want', queueRank: 'c' }),
  book({ title: 'Cien años de soledad', authors: ['Gabriel García Márquez'], status: 'reading' }),
  book({ title: 'Anathem', authors: ['Neal Stephenson'], status: 'none', isbn13: '9780061474095' }),
  { ...book({ title: 'Deleted', status: 'read' }), deleted: true },
  book({ title: 'Persuasion', authors: ['Jane Austen'], status: 'want' }),
];
const withSeries = [
  ...books,
  book({ title: 'Caliban’s War', authors: ['James S. A. Corey'], seriesName: 'The Expanse', seriesNumber: '2' }),
  book({ title: 'Leviathan Wakes', authors: ['James S. A. Corey'], seriesName: 'The Expanse', seriesNumber: '1' }),
];
const notes = [createNote({ bookId: books[4].id, text: 'monastery of mathematicians' }, { now: T, id: 'n1' })];
const titles = (bs) => bs.map((b) => b.title);

describe('normalize', () => {
  it('folds case and accents', () => expect(normalize('  García MÁRQUEZ ')).toBe('garcia marquez'));
});

describe('queryBooks', () => {
  it('leaves deleted books out', () => expect(titles(queryBooks(books, {}))).not.toContain('Deleted'));

  it('filters by status and collection, "none" meaning in no collection', () => {
    expect(titles(queryBooks(books, { status: 'want', sort: 'title' }))).toEqual(['Dune', 'Emma', 'Persuasion']);
    expect(titles(queryBooks(books, { collection: 'c1', sort: 'title' }))).toEqual(['Dune', 'The Left Hand of Darkness']);
    expect(queryBooks(books, { collection: 'none' })).toHaveLength(4);
  });

  it('searches title, author, ISBN and notes, every word, accents ignored', () => {
    expect(titles(queryBooks(books, { query: 'marquez' }))).toEqual(['Cien años de soledad']);
    expect(titles(queryBooks(books, { query: 'austen emma' }))).toEqual(['Emma']);
    expect(titles(queryBooks(books, { query: '978-0061474095' }))).toEqual(['Anathem']);
    expect(titles(queryBooks(books, { query: 'mathematicians', notes }))).toEqual(['Anathem']);
    expect(queryBooks(books, { query: 'zzz' })).toEqual([]);
  });

  it('finds books by series', () => {
    expect(titles(queryBooks(withSeries, { query: 'expanse', sort: 'title' }))).toEqual(['Caliban’s War', 'Leviathan Wakes']);
  });

  it('sorts by series: each series in order, then books in no series by title', () => {
    expect(titles(queryBooks(withSeries, { sort: 'series' })).slice(0, 4)).toEqual(['Leviathan Wakes', 'Caliban’s War', 'Anathem', 'Cien años de soledad']);
  });

  it('sorts by title (ignoring articles), author surname, rating, finish date and recency', () => {
    expect(titles(queryBooks(books, { sort: 'title' }))[0]).toBe('Anathem');
    expect(titles(queryBooks(books, { sort: 'title' })).indexOf('The Left Hand of Darkness')).toBe(4);
    expect(titles(queryBooks(books, { sort: 'author' })).slice(0, 2)).toEqual(['Emma', 'Persuasion']);
    expect(titles(queryBooks(books, { sort: 'rating' }))[0]).toBe('The Left Hand of Darkness');
    expect(titles(queryBooks(books, { sort: 'added' }))[0]).toBe('Persuasion');
    expect(Object.keys(SORTS)).toEqual(expect.arrayContaining(['added', 'title', 'author', 'rating', 'finished', 'updated']));
  });
});

describe('sorting by date read', () => {
  it('uses each book’s latest finished read; unread books last', () => {
    const reads = [
      createRead({ bookId: books[0].id, finished: '2025-02-01' }, { now: T, id: 'r1' }),
      createRead({ bookId: books[2].id, finished: '2019-01-01' }, { now: T, id: 'r2' }),
      createRead({ bookId: books[2].id, finished: '2026-06-01' }, { now: T, id: 'r3' }),
    ];
    expect(titles(queryBooks(books, { sort: 'finished', reads })).slice(0, 2)).toEqual(['Emma', 'The Left Hand of Darkness']);
  });
});

describe('books read in a year', () => {
  const extra = book({ title: 'Kindred', authors: ['Octavia E. Butler'], status: 'read' });
  const all = [...books, extra];
  const reads = [
    createRead({ bookId: books[0].id, finished: '2025-02-01' }, { now: T, id: 'r1' }),
    createRead({ bookId: books[2].id, finished: '2019-01-01' }, { now: T, id: 'r2' }),
    createRead({ bookId: books[2].id, finished: '2026-06-01' }, { now: T, id: 'r3' }),
    createRead({ bookId: books[3].id, finished: '2025-11-05' }, { now: T, id: 'r4' }),
    createRead({ bookId: books[3].id, finished: '2025-03-01' }, { now: T, id: 'r5' }),
    createRead({ bookId: extra.id, finished: '2019-06-30' }, { now: T, id: 'r6' }),
    { ...createRead({ bookId: books[4].id, finished: '2025-04-01' }, { now: T, id: 'r7' }), deleted: true },
    createRead({ bookId: books[6].id, started: '2025-05-01' }, { now: T, id: 'r8' }),
    createRead({ bookId: books[5].id, finished: '2025-01-01' }, { now: T, id: 'r9' }),
  ];

  it('narrows Read to the books with a finished read that year, whatever their status now', () => {
    const read = (f) => queryBooks(all, { status: 'read', reads, ...f });
    expect(titles(read({ year: 2025, sort: 'title' }))).toEqual(['Cien años de soledad', 'The Left Hand of Darkness']);
    expect(titles(read({ year: 2025, collection: 'c1' }))).toEqual(['The Left Hand of Darkness']);
    expect(read({ year: 2020 })).toEqual([]);
    expect(titles(read({ year: 'all' })).sort()).toEqual(['Kindred', 'The Left Hand of Darkness']);
  });

  it('ignores the year for the other statuses', () => {
    expect(queryBooks(all, { year: 2025, reads })).toHaveLength(7);
    expect(titles(queryBooks(all, { status: 'want', year: 2025, sort: 'title', reads }))).toEqual(['Dune', 'Emma', 'Persuasion']);
  });

  it('sorts by the date finished in that year, not the latest read', () => {
    expect(titles(queryBooks(all, { status: 'read', year: 2019, sort: 'finished', reads }))).toEqual(['Kindred', 'Emma']);
    expect(titles(queryBooks(all, { status: 'read', year: '2025', sort: 'finished', reads }))).toEqual(['Cien años de soledad', 'The Left Hand of Darkness']);
  });

  it('lists the years with reads, newest first, counting each book once', () => {
    expect(yearsRead(all, reads)).toEqual([{ year: 2026, count: 1 }, { year: 2025, count: 2 }, { year: 2019, count: 2 }]);
    expect(yearsRead(all, [])).toEqual([]);
  });

  it('gives the date each book was finished in the year (its last read that year)', () => {
    const dates = finishedIn(reads, 2025);
    expect(dates.get(books[3].id)).toBe('2025-11-05');
    expect(dates.has(books[4].id)).toBe(false);
  });
});

describe('to-read queue', () => {
  it('orders by rank, unranked books last by date added', () => {
    expect(titles(toReadQueue(books))).toEqual(['Emma', 'Dune', 'Persuasion']);
  });

  it('gives a rank after the last ranked book', () => {
    expect(queueEndRank(books) > 'm').toBe(true);
    expect(queueEndRank([])).toBe('i');
  });
});

describe('statusCounts', () => {
  it('counts live books per status', () => {
    expect(statusCounts(books)).toEqual({ all: 6, want: 3, reading: 1, read: 1, none: 1 });
  });
});

describe('findDuplicate', () => {
  it('matches by ISBN, then by title and first author', () => {
    expect(findDuplicate(books, { isbn13: '9780061474095', title: 'Other' })?.title).toBe('Anathem');
    expect(findDuplicate(books, { title: 'the left hand of darkness', authors: ['Ursula K. Le Guin'] })?.title).toBe('The Left Hand of Darkness');
    expect(findDuplicate(books, { title: 'Dune', authors: ['Brian Herbert'] })).toBe(undefined);
    expect(findDuplicate(books, { title: 'Deleted' })).toBe(undefined);
  });
});
