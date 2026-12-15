import { describe, expect, it } from 'vitest';
import {
  formatAccessLevel,
  parseAnsiLine,
  parseGitLabTrace,
  stripAnsi,
} from '../src/utils/ansi';

describe('ansi and GitLab Runner trace utilities', () => {
  it('strips GitLab Runner section markers regardless of leading/trailing 0K and CR', () => {
    const raw =
      'section_end:1796981282:step_script\r\x1b[0Ksection_start:1796981282:cleanup_file_variables\r\x1b[0K\x1b[0;36mCleaning up project directory and file based variables\x1b[0;m';
    expect(stripAnsi(raw)).toBe('Cleaning up project directory and file based variables');
  });

  it('parses ANSI color, bold, and empty SGR reset codes like 0;m', () => {
    const segments = parseAnsiLine('prefix \x1b[1;31mERROR\x1b[0;m done');
    expect(segments).toEqual([
      { text: 'prefix ', color: undefined, bold: false, dim: false },
      { text: 'ERROR', color: '#f85149', bold: true, dim: false },
      { text: ' done', color: undefined, bold: false, dim: false },
    ]);
  });

  it('parses full GitLab Runner trace with collapsible sections, durations, and no phantom blank lines', () => {
    const rawTrace = [
      'section_start:1796981230:step_script[collapsed=true]\r\x1b[0K\x1b[36;1mExecuting step_script\x1b[0;m',
      '\x1b[36mINFO\x1b[0m[0044] Pushing image to registry.example.com/app:production',
      'section_end:1796981282:step_script\r\x1b[0K',
      'section_start:1796981282:cleanup_file_variables\r\x1b[0K\x1b[0;36mCleaning up project directory and file based variables\x1b[0;m',
      'section_end:1796981283:cleanup_file_variables\r\x1b[0K\x1b[32;1mJob succeeded\x1b[0;m',
      '',
    ].join('\n');

    const lines = parseGitLabTrace(rawTrace);
    expect(lines.map((l) => l.plain)).toEqual([
      'Executing step_script',
      'INFO[0044] Pushing image to registry.example.com/app:production',
      'Cleaning up project directory and file based variables',
      'Job succeeded',
    ]);

    expect(lines.map((l) => l.lineNumber)).toEqual([1, 2, 3, 4]);
    expect(lines[0].sectionHeader).toEqual({
      id: 'step_script',
      defaultCollapsed: true,
      durationSec: 52,
    });
    expect(lines[1].parentSections).toEqual(['step_script']);
    expect(lines[2].sectionHeader).toEqual({
      id: 'cleanup_file_variables',
      defaultCollapsed: false,
      durationSec: 1,
    });
    expect(lines[3].parentSections).toEqual([]);
    expect(lines[3].segments[0]).toMatchObject({
      text: 'Job succeeded',
      color: '#3fb950',
      bold: true,
    });
  });

  it('handles inline carriage return progress overwrites', () => {
    expect(stripAnsi('Pulling 10%\rPulling 50%\rPulling 100%')).toBe('Pulling 100%');
  });

  it('maps GitLab member access levels to readable roles', () => {
    expect(formatAccessLevel(50)).toBe('Owner');
    expect(formatAccessLevel(40)).toBe('Maintainer');
    expect(formatAccessLevel(30)).toBe('Developer');
    expect(formatAccessLevel(20)).toBe('Reporter');
    expect(formatAccessLevel(10)).toBe('Guest');
  });
});
