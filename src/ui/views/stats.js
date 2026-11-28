// Reading stats by year: the goal, totals, books by month, the year's books, and every year since
// the first dated read (imports included). All time: lifetime totals and each year summed up.
import { h, plural } from '../dom.js';
import { ICONS } from '../icons.js';
import { coverEl, displayTitle } from '../cover.js';
import { columnChart } from '../charts.js';
import { paws } from './library.js';
import { goalCard } from './goal.js';
import { yearStats, yearsSummary, allTimeStats, undatedReads } from '../../lib/stats.js';
import { formatDate } from '../../lib/dates.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const fmt = (n) => n.toLocaleString('en-US');
const SHOW = 10; // books listed before "Show all"
const books = (n) => (n ? plural(n, 'book') : 'no books');

const kpi = (label, value, sub) => h('div', { class: 'kpi' }, h('span', { class: 'kpi-label' }, label), h('span', { class: 'kpi-value' }, value), sub ? h('span', { class: 'kpi-sub' }, sub) : null);

// sub replaces the author line (the extremes show page counts there).
function bookLine(actions, b, extra, sub = b.authors.join(', ')) {
  return h('li', {},
    h('button', { type: 'button', class: 'fl-book', onclick: () => actions.go(`/book/${b.id}`) },
      coverEl(b, { size: 'S', cls: 'thumb' }),
      h('span', { class: 'fl-text' },
        h('span', { class: 'fl-title' }, displayTitle(b)),
        h('span', { class: 'fl-author' }, sub)),
      extra));
}

const kpis = (s, sub) => h('div', { class: 'kpis' },
  kpi('Books', fmt(s.count), sub),
  kpi('Pages', fmt(s.pages)),
  kpi('Average rating', s.avgRating == null ? '–' : String(s.avgRating)),
  kpi('Average length', s.avgPages == null ? '–' : `${fmt(s.avgPages)} pages`));

const extremes = (actions, s) => (s.longest && s.count > 1 ? h('div', { class: 'extremes' },
  h('div', { class: 'card' }, h('p', { class: 'kpi-label' }, 'Longest'), h('ul', { class: 'finished-mini' }, bookLine(actions, s.longest, null, `${fmt(s.longest.pages)} pages`))),
  h('div', { class: 'card' }, h('p', { class: 'kpi-label' }, 'Shortest'), h('ul', { class: 'finished-mini' }, bookLine(actions, s.shortest, null, `${fmt(s.shortest.pages)} pages`)))) : null);

const fillPages = (ctx, s) => (s.unknownPages ? h('p', { class: 'muted small' }, `${plural(s.unknownPages, 'book')} here ${s.unknownPages === 1 ? 'has' : 'have'} no page count, so ${s.unknownPages === 1 ? 'it isn’t' : 'they aren’t'} in the page total. `,
  h('button', { type: 'button', class: 'link fill-pages', onclick: () => ctx.actions.go('/pages') }, 'Fill them in')) : null);

function historyChart(history, selected, pick) {
  return history.length > 1 ? columnChart({
    cls: 'by-year card',
    caption: 'Books finished each year',
    selected,
    onSelect: pick,
    data: history.map((y) => ({
      key: y.year,
      axis: history.length > 8 ? `’${String(y.year).slice(2)}` : String(y.year),
      value: y.count,
      label: `${y.year}: ${books(y.count)}${y.count ? `, ${fmt(y.pages)} pages` : ''}`,
      tip: `${y.year}: ${books(y.count)}${y.pages ? ` · ${fmt(y.pages)} pages` : ''}`,
    })),
  }) : null;
}

// Every year summed up, then the reads with no date, so the rows add up to the Books total.
function allTime(ctx, history, pick) {
  const { state, actions } = ctx;
  const a = allTimeStats(state.data.books, state.data.reads);
  const dash = (v) => (v ? v : '–');
  return [
    kpis(a, [a.since ? `since ${a.since}` : null, a.rereads ? plural(a.rereads, 'reread') : null].filter(Boolean).join(' · ') || null),
    historyChart(history, null, pick),
    extremes(actions, a),
    h('section', { class: 'card all-time-card' },
      h('div', { class: 'card-head' },
        h('h2', {}, 'Year by year'),
        a.count ? h('button', { type: 'button', class: 'link shelf-link', onclick: () => actions.showYear('all') }, 'See them on the shelf') : null),
      a.count ? h('table', { class: 'year-table' },
        h('thead', {}, h('tr', {}, ['Year', 'Books', 'Pages', 'Avg rating'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {},
          a.years.map((y) => h('tr', {},
            h('th', { scope: 'row' }, h('button', { type: 'button', class: 'link', 'aria-label': `${y.year} stats`, onclick: () => pick(y.year) }, String(y.year))),
            h('td', {}, fmt(y.count)),
            h('td', {}, dash(y.pages && fmt(y.pages))),
            h('td', {}, dash(y.avgRating && y.avgRating.toFixed(1))))),
          a.undated ? h('tr', { class: 'yt-undated' }, h('th', { scope: 'row' }, 'No finish date'), h('td', {}, fmt(a.undated)), h('td', {}, '–'), h('td', {}, '–')) : null))
        : h('p', { class: 'muted' }, 'No books read yet.'),
      fillPages(ctx, a)),
  ];
}

export function statsView(ctx) {
  const { state, actions, now } = ctx;
  const current = new Date(now()).getFullYear();
  const goals = state.data.settings.goals ?? {};
  const history = yearsSummary(state.data.books, state.data.reads, current);
  const year = state.statsYear ?? current;
  const all = year === 'all';
  const s = all ? null : yearStats(state.data.books, state.data.reads, year);
  const chips = history.filter((y) => y.count || y.year === current || goals[y.year] || y.year === year).map((y) => y.year).reverse();
  const pick = (y) => actions.setStatsYear(y);
  const undated = undatedReads(state.data.books, state.data.reads);

  return h('section', { class: 'stats-view' },
    h('div', { class: 'detail-top' }, h('button', { type: 'button', class: 'icon-btn back', 'aria-label': 'Back', html: ICONS.back, onclick: () => actions.go('/reading') })),
    h('h1', {}, 'Reading stats'),
    h('button', { type: 'button', class: 'link explore-link', onclick: () => actions.go('/explore') }, 'Explore your reading: when, what and who →'),
    h('div', { class: 'chips year-chips', role: 'group', 'aria-label': 'Year' },
      h('button', { type: 'button', 'aria-pressed': String(all), onclick: () => pick('all') }, 'All time'),
      chips.map((y) => h('button', { type: 'button', 'aria-pressed': String(y === year), onclick: () => pick(y) }, String(y)))),

    all ? allTime(ctx, history, pick) : yearView(ctx, s, year, current, history, pick),

    undated.length ? h('details', { class: 'undated card' },
      h('summary', {}, `${plural(undated.length, 'book')} ${undated.length === 1 ? 'has' : 'have'} a read with no finish date, so ${undated.length === 1 ? 'that read isn’t' : 'those reads aren’t'} counted in any year`),
      h('p', { class: 'muted small' }, 'Open one and set the read’s finish date (or delete a read that didn’t happen) to count it.'),
      h('ul', { class: 'finished-mini' }, undated.slice(0, 200).map((b) => h('li', {},
        h('button', { type: 'button', class: 'fl-book ud-book', onclick: () => actions.go(`/book/${b.id}`) },
          coverEl(b, { size: 'S', cls: 'thumb' }),
          h('span', { class: 'fl-text' }, h('span', { class: 'fl-title' }, displayTitle(b)), h('span', { class: 'fl-author' }, b.authors.join(', '))))))))
      : null);
}

function yearView(ctx, s, year, current, history, pick) {
  const { state, actions, now } = ctx;
  return [
    goalCard(ctx, year),

    kpis(s, s.rereads ? plural(s.rereads, 'reread') : null),

    columnChart({
      cls: 'by-month card',
      caption: `Books finished each month, ${year}`,
      data: s.byMonth.map((m) => ({
        key: m.month,
        axis: MONTHS[m.month][0],
        value: m.count,
        label: `${MONTHS[m.month]} ${year}: ${m.count ? `${books(m.count)}, ${fmt(m.pages)} pages` : 'no books'}`,
        tip: `${MONTHS[m.month].slice(0, 3)}: ${books(m.count)}${m.pages ? ` · ${fmt(m.pages)} pages` : ''}`,
      })),
    }),

    historyChart(history, year, pick),

    extremes(actions, s),

    h('section', { class: 'card finished-card' },
      h('div', { class: 'card-head' },
        h('h2', {}, `Finished in ${year}`),
        s.count ? h('button', { type: 'button', class: 'link shelf-link', onclick: () => actions.showYear(year) }, 'See them on the shelf') : null),
      s.count ? h('ol', { class: 'finished-list' }, s.entries.slice(0, state.statsShowAll ? Infinity : SHOW).map(({ book: b, read, reread }) => bookLine(actions, b,
        h('span', { class: 'fl-meta' }, h('span', { class: 'fl-date' }, formatDate(read.finished, now())), reread ? h('span', { class: 'reread' }, 'Reread') : null, paws(b.rating, 'small')))))
        : h('p', { class: 'muted' }, year > current ? 'This year hasn’t started.' : 'No books with a finish date in this year.'),
      s.count > SHOW && !state.statsShowAll ? h('button', { type: 'button', class: 'btn small show-all', onclick: () => actions.showAllFinished() }, `Show all ${s.count}`) : null,
      fillPages(ctx, s)),
  ];
}
