// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { mount, book } from './helpers.js';
import { createCollection } from '../../src/lib/records.js';
import { createRead } from '../../src/lib/reads.js';

const shelf = () => [
  book({ title: 'Dune', authors: ['Frank Herbert'], status: 'want', queueRank: 'b' }),
  book({ title: 'Emma', authors: ['Jane Austen'], status: 'read', rating: 4, collectionIds: ['c1'] }),
  book({ title: 'Anathem', authors: ['Neal Stephenson'], status: 'reading' }),
  book({ title: 'Persuasion', authors: ['Jane Austen'], status: 'want', queueRank: 'a', collectionIds: ['c1'] }),
];
const collections = [createCollection({ name: 'Classics', rank: 'i' }, { now: 1, id: 'c1' })];

describe('library', () => {
  it('shows every book, newest first, with counts per status', async () => {
    const t = await mount({ books: shelf(), data: { collections } });
    expect(t.$('main').dataset.view).toBe('library');
    expect(t.titles()).toEqual(['Persuasion', 'Anathem', 'Emma', 'Dune']);
    expect(t.$('.chips [data-status="want"] .count').textContent).toBe('2');
    expect(t.$('.chips [data-status="all"] .count').textContent).toBe('4');
  });

  it('greets an empty library with ways to start', async () => {
    const t = await mount();
    expect(t.$('.empty').textContent).toMatch(/empty/i);
    expect(t.button('Import from Goodreads')).toBeTruthy();
    expect(t.button('Add a book')).toBeTruthy();
  });

  it('filters by status, collection and search, together', async () => {
    const t = await mount({ books: shelf(), data: { collections } });
    t.$('.chips [data-status="want"]').click();
    expect(t.titles().sort()).toEqual(['Dune', 'Persuasion']);
    t.change('select.collection-filter', 'c1');
    expect(t.titles()).toEqual(['Persuasion']);
    t.$('.chips [data-status="all"]').click();
    t.type('input.search', 'austen');
    expect(t.titles().sort()).toEqual(['Emma', 'Persuasion']);
    t.type('input.search', 'zzz');
    expect(t.$('.no-results')).toBeTruthy();
  });

  describe('books read in a year', () => {
    const readShelf = () => {
      const bs = [
        book({ title: 'Emma', status: 'read' }),
        book({ title: 'Kindred', status: 'reading' }),
        book({ title: 'Circe', status: 'read' }),
        book({ title: 'Beloved', status: 'read' }),
        book({ title: 'Dune', status: 'want' }),
      ];
      const r = (b, finished, i) => createRead({ bookId: b.id, finished }, { now: 1, id: `r${i}` });
      const reads = [r(bs[0], '2026-02-03', 1), r(bs[1], '2024-05-01', 2), r(bs[1], '2026-02-20', 3), r(bs[2], '2026-09-10', 4), r(bs[3], '2024-12-01', 5)];
      return { books: bs, data: { reads } };
    };

    const year = (t, y) => t.$(`.read-years [data-year="${y}"]`).click();
    const pressed = (t) => t.$('.read-years [aria-pressed="true"]')?.dataset.year;

    it('shows the years under Read, and a year’s books in the order they were finished', async () => {
      const t = await mount(readShelf());
      expect(t.$('.read-years')).toBe(null);
      t.$('.chips [data-status="read"]').click();
      expect(t.$$('.read-years button').map((b) => [b.dataset.year, b.querySelector('.count')?.textContent])).toEqual([['all', undefined], ['2026', '3'], ['2024', '2']]);
      expect(pressed(t)).toBe('all');
      year(t, 2024);
      expect(t.titles()).toEqual(['Beloved', 'Kindred']);
      expect(t.$('select.sort').value).toBe('finished');
      expect(t.$('.year-bar').textContent).toMatch(/2 books finished in 2024/);
      year(t, 2026);
      expect(t.titles()).toEqual(['Circe', 'Kindred', 'Emma']);
      expect(pressed(t)).toBe('2026');
    });

    it('All years shows every read book again, and leaving Read lets go of the year', async () => {
      const t = await mount(readShelf());
      t.$('.chips [data-status="read"]').click();
      year(t, 2026);
      year(t, 'all');
      expect(t.$('.year-bar')).toBe(null);
      expect(t.titles().sort()).toEqual(['Beloved', 'Circe', 'Emma']);
      year(t, 2026);
      t.$('.chips [data-status="all"]').click();
      expect(t.$('.read-years')).toBe(null);
      expect(t.titles()).toHaveLength(5);
      t.$('.chips [data-status="read"]').click();
      expect(pressed(t)).toBe('all');
    });

    it('says when each was finished in the list layout', async () => {
      const t = await mount(readShelf());
      t.$('.chips [data-status="read"]').click();
      year(t, 2024);
      t.$('button.layout').click();
      expect(t.$$('.shelf .finished-on').map((e) => e.textContent)).toEqual(['Finished Dec 1', 'Finished May 1']);
    });

    it('opens that year’s stats, is remembered, and is cleared with the other filters', async () => {
      const t = await mount(readShelf());
      t.$('.chips [data-status="read"]').click();
      year(t, 2024);
      await t.app.actions.flush();
      const t2 = await mount({ store: t.store });
      expect(t2.titles()).toEqual(['Beloved', 'Kindred']);
      t2.type('input.search', 'zzz');
      t2.button('Clear filters').click();
      expect(t2.$('.read-years')).toBe(null);
      t2.$('.chips [data-status="read"]').click();
      expect(pressed(t2)).toBe('all');
      year(t2, 2024);
      t2.button('Stats for 2024').click();
      expect(t2.$('main').dataset.view).toBe('stats');
      expect(t2.$('.year-chips [aria-pressed="true"]').textContent).toBe('2024');
    });
  });

  it('keeps typing focus while the list filters', async () => {
    const t = await mount({ books: shelf() });
    t.$('input.search').focus();
    t.type('input.search', 'em');
    expect(document.activeElement).toBe(t.$('input.search'));
  });

  it('sorts and switches between grid and list, remembering both', async () => {
    const t = await mount({ books: shelf() });
    t.change('select.sort', 'title');
    expect(t.titles()).toEqual(['Anathem', 'Dune', 'Emma', 'Persuasion']);
    t.$('button.layout').click();
    expect(t.$('.shelf').classList.contains('list')).toBe(true);
    await t.app.actions.flush();
    const t2 = await mount({ store: t.store });
    expect(t2.$('.shelf').classList.contains('list')).toBe(true);
    expect(t2.titles()[0]).toBe('Anathem');
  });

  it('opens a book', async () => {
    const t = await mount({ books: shelf() });
    t.$$('.shelf .book').find((b) => b.textContent.includes('Emma')).click();
    expect(t.$('main').dataset.view).toBe('book');
    expect(t.$('.book-detail h1').textContent).toBe('Emma');
  });

  it('opens on a collection from the Collections tab', async () => {
    const t = await mount({ books: shelf(), data: { collections } });
    t.tab('collections');
    t.$('.collection[data-id="c1"] .open').click();
    expect(t.$('main').dataset.view).toBe('library');
    expect(t.titles().sort()).toEqual(['Emma', 'Persuasion']);
  });
});

describe('select mode and bulk actions', () => {
  const select = async (t, ...names) => {
    if (!t.$('.shelf.selecting')) t.$('button.select-mode').click();
    for (const name of names) t.$$('.shelf .book').find((b) => b.querySelector('.title').textContent === name).click();
  };

  it('selects with taps and selects everything in view', async () => {
    const t = await mount({ books: shelf() });
    await select(t, 'Dune', 'Emma');
    expect(t.$('.bulkbar .selected-count').textContent).toBe('2 selected');
    expect(t.$('main').dataset.view).toBe('library');
    t.type('input.search', 'austen');
    t.button('Select all 2').click();
    expect(t.$('.bulkbar .selected-count').textContent).toBe('3 selected');
  });

  it('selects a range with shift-click', async () => {
    const t = await mount({ books: shelf() });
    t.change('select.sort', 'title');
    await select(t, 'Anathem');
    const persuasion = t.$$('.shelf .book').find((b) => b.textContent.includes('Persuasion'));
    persuasion.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    expect(t.$('.bulkbar .selected-count').textContent).toBe('4 selected');
  });

  it('sets status in bulk, with undo', async () => {
    const t = await mount({ books: shelf() });
    await select(t, 'Dune', 'Persuasion');
    t.$('[data-bulk="status"]').click();
    t.$('.sheet [data-status="read"]').click();
    expect(t.live().filter((b) => b.status === 'read').map((b) => b.title).sort()).toEqual(['Dune', 'Emma', 'Persuasion']);
    const dune = t.live().find((b) => b.title === 'Dune');
    expect(t.app.state().data.reads.find((r) => r.bookId === dune.id)).toMatchObject({ finished: '2026-11-07', done: true });
    expect(t.$('.toast').textContent).toMatch(/2 books.*Read/);
    t.button('Undo', t.$('.toast')).click();
    expect(t.live().find((b) => b.title === 'Dune').status).toBe('want');
    await t.app.actions.flush();
    expect((await t.stored()).books.find((b) => b.title === 'Dune').status).toBe('want');
  });

  it('adds selected books to a new collection', async () => {
    const t = await mount({ books: shelf() });
    await select(t, 'Dune', 'Anathem');
    t.$('[data-bulk="collection"]').click();
    t.button('New collection…', t.$('.sheet')).click();
    t.type('.prompt-input', 'Sci-fi');
    t.$('.prompt-ok').click();
    const c = t.app.state().data.collections.find((x) => x.name === 'Sci-fi');
    expect(c).toBeTruthy();
    expect(t.live().filter((b) => b.collectionIds.includes(c.id)).map((b) => b.title).sort()).toEqual(['Anathem', 'Dune']);
  });

  it('removes selected books from a collection', async () => {
    const t = await mount({ books: shelf(), data: { collections } });
    await select(t, 'Emma', 'Persuasion');
    t.$('[data-bulk="collection"]').click();
    t.button('Remove from Classics', t.$('.sheet')).click();
    expect(t.live().some((b) => b.collectionIds.includes('c1'))).toBe(false);
  });

  it('deletes after confirming, keeps a safety copy first, and can undo', async () => {
    const t = await mount({ books: shelf() });
    await select(t, 'Dune', 'Emma');
    t.$('[data-bulk="delete"]').click();
    t.$('.confirm-ok').click();
    await t.tick(6);
    expect(t.titles().sort()).toEqual(['Anathem', 'Persuasion']);
    expect(t.$('.bulkbar')).toBe(null);
    const snaps = await t.store.listSnapshots();
    expect(snaps.map((s) => s.reason)).toContain('delete');
    expect(snaps.find((s) => s.reason === 'delete').counts.books).toBe(4);
    t.button('Undo', t.$('.toast')).click();
    expect(t.titles()).toHaveLength(4);
  });

  it('leaves select mode with Done', async () => {
    const t = await mount({ books: shelf() });
    await select(t, 'Dune');
    t.button('Done').click();
    expect(t.$('.bulkbar')).toBe(null);
    t.$$('.shelf .book')[0].click();
    expect(t.$('main').dataset.view).toBe('book');
  });
});
