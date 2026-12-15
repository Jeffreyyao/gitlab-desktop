export type DiffLineType = 'context' | 'add' | 'delete' | 'meta';

export interface DiffLine {
  type: DiffLineType;
  content: string;
  oldLineNumber: number | null;
  newLineNumber: number | null;
  raw: string;
}

export interface DiffHunk {
  header: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: DiffLine[];
}

export interface ParsedDiff {
  headerLines: string[];
  hunks: DiffHunk[];
  additions: number;
  deletions: number;
}

export interface SplitDiffRow {
  left: DiffLine | null;
  right: DiffLine | null;
}

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/;

export function parseUnifiedDiff(rawDiff: string): ParsedDiff {
  if (!rawDiff || !rawDiff.trim()) {
    return { headerLines: [], hunks: [], additions: 0, deletions: 0 };
  }

  const rawLines = rawDiff.split(/\r?\n/);
  const headerLines: string[] = [];
  const hunks: DiffHunk[] = [];
  let currentHunk: DiffHunk | null = null;
  let oldLine = 0;
  let newLine = 0;
  let additions = 0;
  let deletions = 0;

  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    // Skip trailing empty string produced by final newline
    if (i === rawLines.length - 1 && line === '') continue;

    const hunkMatch = line.match(HUNK_HEADER_RE);
    if (hunkMatch) {
      const oldStart = parseInt(hunkMatch[1], 10);
      const oldLines = hunkMatch[2] !== undefined ? parseInt(hunkMatch[2], 10) : 1;
      const newStart = parseInt(hunkMatch[3], 10);
      const newLines = hunkMatch[4] !== undefined ? parseInt(hunkMatch[4], 10) : 1;
      oldLine = oldStart;
      newLine = newStart;
      currentHunk = {
        header: line,
        oldStart,
        oldLines,
        newStart,
        newLines,
        lines: [],
      };
      hunks.push(currentHunk);
      continue;
    }

    if (!currentHunk) {
      headerLines.push(line);
      continue;
    }

    if (line.startsWith('+')) {
      additions++;
      currentHunk.lines.push({
        type: 'add',
        content: line.slice(1),
        oldLineNumber: null,
        newLineNumber: newLine++,
        raw: line,
      });
    } else if (line.startsWith('-')) {
      deletions++;
      currentHunk.lines.push({
        type: 'delete',
        content: line.slice(1),
        oldLineNumber: oldLine++,
        newLineNumber: null,
        raw: line,
      });
    } else if (line.startsWith('\\')) {
      currentHunk.lines.push({
        type: 'meta',
        content: line,
        oldLineNumber: null,
        newLineNumber: null,
        raw: line,
      });
    } else {
      currentHunk.lines.push({
        type: 'context',
        content: line.startsWith(' ') ? line.slice(1) : line,
        oldLineNumber: oldLine++,
        newLineNumber: newLine++,
        raw: line,
      });
    }
  }

  return { headerLines, hunks, additions, deletions };
}

export function buildSplitRows(hunk: DiffHunk): SplitDiffRow[] {
  const rows: SplitDiffRow[] = [];
  let i = 0;
  const lines = hunk.lines;

  while (i < lines.length) {
    const line = lines[i];
    if (line.type === 'context' || line.type === 'meta') {
      rows.push({ left: line, right: line });
      i++;
      continue;
    }

    // Group contiguous deletions and additions side-by-side
    const dels: DiffLine[] = [];
    const adds: DiffLine[] = [];
    while (i < lines.length && lines[i].type === 'delete') {
      dels.push(lines[i++]);
    }
    while (i < lines.length && lines[i].type === 'add') {
      adds.push(lines[i++]);
    }
    const maxLen = Math.max(dels.length, adds.length);
    for (let k = 0; k < maxLen; k++) {
      rows.push({
        left: dels[k] ?? null,
        right: adds[k] ?? null,
      });
    }
  }

  return rows;
}

/**
 * Constructs a valid unified diff patch for a single hunk so it can be passed
 * to `git apply --cached` or `git apply --reverse`.
 */
export function buildHunkPatch(parsed: ParsedDiff, hunkIndex: number): string {
  const hunk = parsed.hunks[hunkIndex];
  if (!hunk) return '';
  const headers = parsed.headerLines.filter(
    (l) => l.startsWith('diff --git ') || l.startsWith('--- ') || l.startsWith('+++ ')
  );
  const body = hunk.lines.map((l) => l.raw);
  return [...headers, hunk.header, ...body, ''].join('\n');
}
