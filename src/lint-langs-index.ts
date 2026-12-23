// Offsets for already-blanked scanner source. Keep pairing per delimiter
// kind: another delimiter kind does not alter the existing matching rules.
export function bracketPairs(code: string): Int32Array {
  const pairs = new Int32Array(code.length).fill(-1);
  const parens: number[] = [];
  const brackets: number[] = [];
  const braces: number[] = [];
  for (let i = 0; i < code.length; i++) {
    let from: number | undefined;
    switch (code[i]) {
      case '(': parens.push(i); break;
      case '[': brackets.push(i); break;
      case '{': braces.push(i); break;
      case ')': from = parens.pop(); break;
      case ']': from = brackets.pop(); break;
      case '}': from = braces.pop(); break;
    }
    if (from !== undefined) {
      pairs[from] = i;
      pairs[i] = from;
    }
  }
  return pairs;
}

export class StatementBoundaries {
  private readonly delimiters: number[] = [];
  private readonly bodyStartsOrEnds: number[] = [];
  constructor(private readonly code: string) {
    for (let i = 0; i < code.length; i++) {
      const c = code[i];
      if (c === ';' || c === '{' || c === '}') this.delimiters.push(i);
      if (c === ';' || c === '{') this.bodyStartsOrEnds.push(i);
    }
  }
  private lowerBound(offsets: number[], at: number): number {
    let lo = 0;
    let hi = offsets.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (offsets[mid]! < at) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  before(at: number): number {
    return this.delimiters[this.lowerBound(this.delimiters, at) - 1] ?? -1;
  }
  atOrAfter(at: number): number {
    return this.bodyStartsOrEnds[this.lowerBound(this.bodyStartsOrEnds, at)] ?? this.code.length;
  }
}

export function indentOf(line: string): number {
  let k = 0;
  while (k < line.length && (line[k] === ' ' || line[k] === '\t')) k++;
  return k;
}

/** Each nonblank line's next nonblank line of at most its indentation, or the line count. */
export function rubyBlockStops(lines: string[]): Int32Array {
  const stops = new Int32Array(lines.length).fill(lines.length);
  const indents = new Int32Array(lines.length);
  const stack: number[] = [];
  for (let k = lines.length - 1; k >= 0; k--) {
    const line = lines[k]!;
    if (line.trim() === '') continue;
    const indent = indentOf(line);
    indents[k] = indent;
    while (stack.length > 0 && indents[stack[stack.length - 1]!]! > indent) stack.pop();
    stops[k] = stack[stack.length - 1] ?? lines.length;
    stack.push(k);
  }
  return stops;
}
