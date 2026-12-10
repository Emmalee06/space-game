import { describe, expect, it } from 'vitest';
import { pages } from '../src/ui/pages';

describe('dialogue pages', () => {
  it('keeps short lines whole', () => {
    expect(pages('Hello there. How are you?')).toEqual(['Hello there. How are you?']);
  });
  it('splits long text at sentence ends, never past the limit, losing nothing', () => {
    const t = 'One short line. ' + 'A much longer sentence that keeps going and going so that it will certainly need more than one line of the box. '.repeat(3) + 'End.';
    const p = pages(t);
    expect(p.length).toBeGreaterThan(1);
    expect(p.every((x) => x.length <= 170)).toBe(true);
    expect(p.join(' ').replace(/\s+/g, ' ')).toBe(t.trim().replace(/\s+/g, ' '));
  });
  it('breaks a single overlong sentence between words', () => {
    const t = Array.from({ length: 60 }, (_, i) => 'word' + i).join(' ');
    const p = pages(t);
    expect(p.every((x) => x.length <= 170)).toBe(true);
    expect(p.join(' ')).toBe(t);
  });
});
