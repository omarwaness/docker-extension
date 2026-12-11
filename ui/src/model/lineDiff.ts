/**
 * Which lines of `next` are new or changed compared with `base` (indexes into `next`'s lines), by a longest
 * common subsequence of lines. Common leading and trailing lines are matched first, so a typical edit, a block
 * added in one place, costs little even in long files.
 */
export function changedLines(base: string, next: string): Set<number> {
  const a = base.split(/\r?\n/);
  const b = next.split(/\r?\n/);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const changed = new Set<number>();
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  // Too large to compare line by line: mark the whole differing middle.
  if (midA.length * midB.length > 4_000_000) {
    for (let i = start; i < endB; i++) changed.add(i);
    return changed;
  }
  // lcs[i][j]: common lines of midA[i..] and midB[j..].
  const lcs = Array.from({ length: midA.length + 1 }, () => new Uint32Array(midB.length + 1));
  for (let i = midA.length - 1; i >= 0; i--) {
    for (let j = midB.length - 1; j >= 0; j--) {
      lcs[i][j] = midA[i] === midB[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (j < midB.length) {
    if (i < midA.length && midA[i] === midB[j]) {
      i++;
      j++;
    } else if (i < midA.length && lcs[i + 1][j] >= lcs[i][j + 1]) {
      i++;
    } else {
      changed.add(start + j);
      j++;
    }
  }
  return changed;
}
