import { describe, expect, it } from 'vitest';
import { changedLines } from './lineDiff';

const lines = (...l: string[]) => l.join('\n');

describe('changedLines', () => {
  it('finds nothing when the texts are equal', () => {
    expect(changedLines('a\nb\nc', 'a\nb\nc').size).toBe(0);
  });

  it('marks inserted lines by their index in the new text', () => {
    expect([...changedLines(lines('a', 'b', 'c'), lines('a', 'x', 'y', 'b', 'c'))]).toEqual([1, 2]);
  });

  it('marks a changed line but not deleted ones', () => {
    expect([...changedLines(lines('a', 'b', 'c', 'd'), lines('a', 'B', 'd'))]).toEqual([1]);
  });

  it('treats CRLF and LF the same', () => {
    expect(changedLines('a\r\nb\r\n', 'a\nb\n').size).toBe(0);
  });

  it('handles additions at the start and end', () => {
    expect([...changedLines('b', lines('a', 'b', 'c'))]).toEqual([0, 2]);
  });
});
