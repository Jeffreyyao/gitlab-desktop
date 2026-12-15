export interface AnsiSegment {
  text: string;
  color?: string;
  bold?: boolean;
  dim?: boolean;
}

export interface ParsedLogLine {
  lineNumber: number;
  raw: string;
  plain: string;
  segments: AnsiSegment[];
  /** If this line is the header of a collapsible GitLab Runner section */
  sectionHeader?: {
    id: string;
    defaultCollapsed: boolean;
    durationSec?: number;
  };
  /** Enclosing section IDs (outermost to innermost) for collapse filtering */
  parentSections: string[];
}

// Matches GitLab Runner section markers regardless of whether \x1b[0K precedes or follows them
const SECTION_MARKER_RE =
  /(?:\x1b\[0K)*section_(start|end):(\d+):([a-zA-Z0-9_.-]+)(?:\[([^\]]*)\])?(?:\r?\x1b\[0K|\x1b\[0K|\r)?/g;
const ANSI_ESCAPE_RE = /\x1b\[[0-9;?]*[a-zA-Z]/g;

const FG_COLORS: Record<number, string> = {
  30: '#6e7681',
  31: '#f85149',
  32: '#3fb950',
  33: '#d29922',
  34: '#58a6ff',
  35: '#bc8cff',
  36: '#39c5cf',
  37: '#e6edf3',
  90: '#8b949e',
  91: '#ff7b72',
  92: '#56d364',
  93: '#e3b341',
  94: '#79c0ff',
  95: '#d2a8ff',
  96: '#56d4dd',
  97: '#ffffff',
};

function applyCarriageReturns(line: string): string {
  if (!line.includes('\r')) return line;
  // Normalize trailing \r before splitting
  const trimmed = line.replace(/\r+$/, '');
  if (!trimmed.includes('\r')) return trimmed;
  // Emulate terminal CR overwrite: keep the last non-empty overwrite segment
  const parts = trimmed.split('\r');
  for (let i = parts.length - 1; i >= 0; i--) {
    if (parts[i].length > 0) return parts[i];
  }
  return '';
}

export function stripAnsi(input: string): string {
  const withoutSections = input.replace(SECTION_MARKER_RE, '');
  const withoutAnsi = withoutSections.replace(ANSI_ESCAPE_RE, '');
  return withoutAnsi
    .split('\n')
    .map(applyCarriageReturns)
    .join('\n');
}

export function parseAnsiLine(rawLine: string): AnsiSegment[] {
  const cleaned = applyCarriageReturns(rawLine.replace(SECTION_MARKER_RE, ''));
  const segments: AnsiSegment[] = [];
  const tokenRe = /\x1b\[([0-9;?]*)([a-zA-Z])/g;

  let lastIndex = 0;
  let color: string | undefined;
  let bold = false;
  let dim = false;

  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: cleaned.slice(lastIndex, match.index),
        color,
        bold,
        dim,
      });
    }
    lastIndex = tokenRe.lastIndex;

    // Only apply SGR ('m') styling codes; ignore cursor/erase sequences like 0K
    if (match[2] === 'm') {
      const rawCodes = match[1] ? match[1].split(';') : ['0'];
      const codes = rawCodes.map((part) => (part === '' ? 0 : parseInt(part, 10)));
      for (const code of codes) {
        if (Number.isNaN(code)) continue;
        if (code === 0) {
          color = undefined;
          bold = false;
          dim = false;
        } else if (code === 1) {
          bold = true;
        } else if (code === 2) {
          dim = true;
        } else if (code === 22) {
          bold = false;
          dim = false;
        } else if (code === 39) {
          color = undefined;
        } else if (FG_COLORS[code]) {
          color = FG_COLORS[code];
        }
      }
    }
  }

  if (lastIndex < cleaned.length) {
    segments.push({
      text: cleaned.slice(lastIndex),
      color,
      bold,
      dim,
    });
  }

  if (segments.length === 0) {
    segments.push({ text: '' });
  }
  return segments;
}

/**
 * Parses a full raw GitLab Runner job trace into numbered, ANSI-styled lines
 * with proper section_start / section_end handling and collapsible section metadata.
 */
export function parseGitLabTrace(rawTrace: string): ParsedLogLine[] {
  if (!rawTrace) return [];

  const rawLines = rawTrace.split('\n');
  // Drop a single trailing empty entry caused by a final trailing newline
  if (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') {
    rawLines.pop();
  }

  const sectionStack: string[] = [];
  const sectionStarts = new Map<string, { ts: number; lineIdx: number }>();
  const parsed: ParsedLogLine[] = [];
  let lineNumber = 1;

  for (const rawLine of rawLines) {
    let hadMarker = false;
    let openedSection: { id: string; defaultCollapsed: boolean; ts: number } | null = null;

    // Extract section_start / section_end transitions in order along this line
    SECTION_MARKER_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = SECTION_MARKER_RE.exec(rawLine)) !== null) {
      hadMarker = true;
      const kind = m[1]; // 'start' | 'end'
      const ts = parseInt(m[2], 10);
      const id = m[3];
      const opts = m[4] || '';

      if (kind === 'end') {
        const idx = sectionStack.lastIndexOf(id);
        if (idx !== -1) {
          sectionStack.splice(idx, 1);
        }
        const started = sectionStarts.get(id);
        if (started && parsed[started.lineIdx]?.sectionHeader) {
          const duration = Math.max(0, ts - started.ts);
          parsed[started.lineIdx].sectionHeader!.durationSec = duration;
        }
      } else if (kind === 'start') {
        const defaultCollapsed = opts.includes('collapsed=true');
        openedSection = { id, defaultCollapsed, ts };
      }
    }

    // Remove all section markers to inspect the actual visible content of this line
    const strippedRaw = rawLine.replace(SECTION_MARKER_RE, '');
    const segments = parseAnsiLine(strippedRaw);
    const plain = segments.map((s) => s.text).join('');

    // Skip phantom blank lines that only contained section_end / section_start markers
    if (hadMarker && plain.trim() === '' && !openedSection) {
      continue;
    }

    if (openedSection) {
      const parentSections = [...sectionStack];
      const lineIdx = parsed.length;
      sectionStarts.set(openedSection.id, { ts: openedSection.ts, lineIdx });
      sectionStack.push(openedSection.id);

      if (plain.trim() !== '') {
        parsed.push({
          lineNumber: lineNumber++,
          raw: strippedRaw,
          plain,
          segments,
          sectionHeader: {
            id: openedSection.id,
            defaultCollapsed: openedSection.defaultCollapsed,
          },
          parentSections,
        });
      }
      continue;
    }

    parsed.push({
      lineNumber: lineNumber++,
      raw: strippedRaw,
      plain,
      segments,
      parentSections: [...sectionStack],
    });
  }

  return parsed;
}

export function formatAccessLevel(level: number): string {
  switch (level) {
    case 50:
      return 'Owner';
    case 40:
      return 'Maintainer';
    case 30:
      return 'Developer';
    case 20:
      return 'Reporter';
    case 15:
      return 'Planner';
    case 10:
      return 'Guest';
    default:
      return `Level ${level}`;
  }
}
