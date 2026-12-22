import { describe, expect, it } from 'vitest';
import type { Lo } from '@tutors/tutors-model-lib';
import { findResources, highlightParts, searchTerms, withHighlight } from '../../../src/ui/navigation/src/search/resource-search';

const lo = (type: string, route: string, title: string, extra = {}): Lo => ({ type, route, title, ...extra } as Lo);
describe('resource discovery', () => {
  it('searches all metadata, groups steps and keeps the matching deep link without exposing hidden branches', () => {
    const course = [
      lo('unit', '/unit/a', 'Main lesson', { los: [
        lo('lab', '/lab/a', 'First lab', { los: [
          lo('step', '/lab/a/one', 'One', { contentMd: 'Arrays are useful.\nArrays again.' }),
          lo('step', '/lab/a/two', 'Two', { contentMd: 'Arrays and objects' })
        ] }),
        lo('notebook', '/notebook/a', 'Python arrays'),
        lo('web', 'https://example.org', 'Array reference'),
        lo('archive', '/files/arrays.zip', 'Arrays download')
      ] }),
      lo('topic', '/topic/hidden', 'Secret arrays', { hide: true, los: [lo('note', '/note/hidden', 'Hidden arrays')] }),
      lo('topic', '/topic/locked', 'Locked arrays', { locked: true, los: [lo('note', '/note/locked', 'Locked arrays')] })
    ];
    const visible = (item: Lo) => !item.hide && !(item as Lo & { locked?: boolean }).locked;
    const results = findResources(course, 'ARRAY', '', visible);
    // Title matches rank first, in course order; the lab only matches in a step's text.
    expect(results.map(r => r.lo.type)).toEqual(['notebook', 'web', 'archive', 'lab']);
    expect(results[3]).toMatchObject({ href: '/lab/a/one', excerpt: 'Arrays are useful.' });
    expect(findResources(course, 'arrays', 'lab', visible)).toHaveLength(1);
    expect(findResources(course, 'missing', '', visible)).toEqual([]);
    expect(findResources(course, '', '', visible)).toHaveLength(4);
    const md = [lo('note', '/note/md', 'Md', { contentMd: '## Options for **grep** and `sed`' })];
    expect(findResources(md, 'grep', '', () => true)[0].excerpt).toBe('Options for grep and sed');
  });

  it('marks every case-insensitive match in an excerpt, keeping the original casing', () => {
    expect(highlightParts('Arrays and arrays.', 'ARRAY')).toEqual([
      { text: 'Array', match: true },
      { text: 's and ', match: false },
      { text: 'array', match: true },
      { text: 's.', match: false }
    ]);
    expect(highlightParts('No hit here', 'x(')).toEqual([{ text: 'No hit here', match: false }]);
    expect(highlightParts('Plain', '  ')).toEqual([{ text: 'Plain', match: false }]);
  });

  it('matches every word anywhere, ranks title over summary over text, and prefers the whole phrase', () => {
    const course = [
      lo('note', '/note/text', 'Setup', { contentMd: 'Install node first.\nLater, configure the database.' }),
      lo('note', '/note/summary', 'Getting going', { summary: '<p>Node and database setup</p>', contentMd: '' }),
      lo('note', '/note/title', 'Node database basics', { contentMd: '' }),
      lo('note', '/note/one', 'Node only', { contentMd: 'no second word here' })
    ];
    const results = findResources(course, 'database node', '', () => true);
    expect(results.map(r => r.href)).toEqual(['/note/title', '/note/summary', '/note/text']);
    expect(results[2].excerpt).toBe('Install node first.');
    expect(findResources(course, 'node database xyzzy', '', () => true)).toEqual([]);
    const phrase = [lo('note', '/note/apart', 'A', { contentMd: 'node here\nand database there' }), lo('note', '/note/together', 'B', { contentMd: 'the node database line' })];
    expect(findResources(phrase, 'node database', '', () => true).map(r => r.href)).toEqual(['/note/together', '/note/apart']);
    expect(findResources(phrase, 'node database', '', () => true)[0].excerpt).toBe('the node database line');
    const tags = [lo('note', '/note/stray', 'S', { summary: 'a < b node', contentMd: '' }), lo('note', '/note/tag', 'T', { summary: '<node>x</node> y', contentMd: '' })];
    expect(findResources(tags, 'node', '', () => true).map(r => r.href)).toEqual(['/note/stray']);
  });

  it('marks each word, splits a query into distinct lower-case words, and carries it on local links only', () => {
    expect(highlightParts('Node and Database', 'database node').filter(p => p.match).map(p => p.text)).toEqual(['Node', 'Database']);
    expect(searchTerms('  Node  node DATABASE ')).toEqual(['node', 'database']);
    expect(withHighlight('/note/a', 'gantt charts')).toBe('/note/a?highlight=gantt%20charts');
    expect(withHighlight('/lab/a/01?x=1', 'x')).toBe('/lab/a/01?x=1&highlight=x');
    expect(withHighlight('https://example.org', 'x')).toBe('https://example.org');
    expect(withHighlight('/note/a', '  ')).toBe('/note/a');
  });

  it('finds a lab by the words of a step heading, below a lab named for them, and opens the step that matches best', () => {
    const step = (route: string, title: string, contentMd = '') => lo('step', route, title, { contentMd });
    const course = [
      lo('lab', '/lab/sql', 'Databases', { los: [step('/lab/sql/0', 'Setup', 'a word on joins'), step('/lab/sql/1', 'Joins'), step('/lab/sql/2', 'More', 'joins again')] }),
      lo('lab', '/lab/joins', 'Joins in depth', { los: [step('/lab/joins/0', 'Start')] })
    ];
    const results = findResources(course, 'joins', '', () => true);
    expect(results.map(r => [r.lo.route, r.score])).toEqual([['/lab/joins', 100], ['/lab/sql', 10]]);
    expect(results[1].href).toBe('/lab/sql/1');
  });

  it('a note that only sits beside a lab is a result of its own, not a part of the lab', () => {
    const course = [lo('topic', '/topic/a', 'Week one', { los: [lo('step', '/step/loose', 'Loose array'), lo('note', '/note/a', 'Array notes')] })];
    expect(findResources(course, 'array', '', () => true).map(r => r.lo.route)).toEqual(['/step/loose', '/note/a']);
  });

  it('scores each word by its best place and adds the phrase bonus only for a phrase', () => {
    const score = (item: Lo, query: string) => findResources([item], query, '', () => true)[0]?.score;
    expect(score(lo('note', '/n', 'Array'), 'array')).toBe(100);
    expect(score(lo('note', '/n', 'N', { summary: 'array' }), 'array')).toBe(10);
    expect(score(lo('note', '/n', 'N', { contentMd: 'array' }), 'array')).toBe(1);
    expect(score(lo('note', '/n', 'Array basics'), 'array basics')).toBe(250);
    expect(score(lo('note', '/n', 'Basics of an array'), 'array basics')).toBe(200);
    expect(score(lo('note', '/n', 'N', { summary: 'array basics' }), 'array basics')).toBe(25);
    expect(score(lo('note', '/n', 'N', { contentMd: 'array basics' }), 'array basics')).toBe(3);
  });

  it('shows the best line without its Markdown, and nothing when the match is not in the text', () => {
    const excerpt = (contentMd: string, query = 'array') => findResources([lo('note', '/n', 'Array', { contentMd })], query, '', () => true)[0].excerpt;
    expect(excerpt('- An array')).toBe('An array');
    expect(excerpt('  * An array')).toBe('An array');
    expect(excerpt('12. An array')).toBe('An array');
    expect(excerpt('> **An** `array`')).toBe('An array');
    expect(excerpt('###   An array')).toBe('An array');
    // Only a marker at the start of the line goes: a sum or a sentence keeps its own.
    expect(excerpt('An array - or 2. a list')).toBe('An array - or 2. a list');
    expect(excerpt('e.g. an array')).toBe('e.g. an array');
    expect(excerpt('No match here')).toBe('');
    expect(excerpt('Some text', '')).toBe('');
    expect(excerpt(`array ${'x'.repeat(400)}`)).toHaveLength(280);
    // The first line with the whole phrase wins over a later one, and over an earlier one with the words apart.
    expect(excerpt('an array of basics\nfirst array basics\nsecond array basics', 'array basics')).toBe('first array basics');
  });

  it('marks the longest word it can, and reads a word with regular expression signs as it is typed', () => {
    const matches = (text: string, query: string) => highlightParts(text, query).filter(p => p.match).map(p => p.text);
    expect(matches('Many arrays', 'array arrays')).toEqual(['arrays']);
    expect(matches('C++ and C', 'c++')).toEqual(['C++']);
    expect(matches('a.b axb', 'a.b')).toEqual(['a.b']);
    expect(highlightParts('An array', 'array')).toEqual([{ text: 'An ', match: false }, { text: 'array', match: true }]);
    expect(searchTerms('one   two')).toEqual(['one', 'two']);
  });

  it('carries the query on a local link whose own query holds an address', () => {
    expect(withHighlight('/web/a?from=https://example.org', 'x')).toBe('/web/a?from=https://example.org&highlight=x');
    expect(withHighlight('HTTPS://example.org', 'x')).toBe('HTTPS://example.org');
  });
});
