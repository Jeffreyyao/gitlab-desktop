import { describe, expect, it } from 'vitest';
import { buildHunkPatch, buildSplitRows, parseUnifiedDiff } from '../src/utils/diffParser';

const SAMPLE_DIFF = `diff --git a/src/hello.ts b/src/hello.ts
index 1234567..89abcdef 100644
--- a/src/hello.ts
+++ b/src/hello.ts
@@ -1,5 +1,6 @@
 export function greet(name: string) {
-  return "Hello " + name;
+  const clean = name.trim();
+  return \`Hello, \${clean}!\`;
 }
 
 export const VERSION = 1;
`;

describe('diffParser', () => {
  it('parses unified diff headers, hunks, line numbers, and stats', () => {
    const parsed = parseUnifiedDiff(SAMPLE_DIFF);
    expect(parsed.hunks).toHaveLength(1);
    expect(parsed.additions).toBe(2);
    expect(parsed.deletions).toBe(1);

    const hunk = parsed.hunks[0];
    expect(hunk.oldStart).toBe(1);
    expect(hunk.newStart).toBe(1);
    expect(hunk.lines[0]).toMatchObject({
      type: 'context',
      oldLineNumber: 1,
      newLineNumber: 1,
    });
    expect(hunk.lines[1]).toMatchObject({
      type: 'delete',
      oldLineNumber: 2,
      newLineNumber: null,
    });
    expect(hunk.lines[2]).toMatchObject({
      type: 'add',
      oldLineNumber: null,
      newLineNumber: 2,
    });
  });

  it('builds aligned split diff rows', () => {
    const parsed = parseUnifiedDiff(SAMPLE_DIFF);
    const rows = buildSplitRows(parsed.hunks[0]);
    // 1 context, 2 rows for 1 delete + 2 adds, 3 trailing context
    expect(rows).toHaveLength(6);
    expect(rows[1].left?.type).toBe('delete');
    expect(rows[1].right?.type).toBe('add');
    expect(rows[2].left).toBeNull();
    expect(rows[2].right?.type).toBe('add');
  });

  it('constructs a valid hunk patch', () => {
    const parsed = parseUnifiedDiff(SAMPLE_DIFF);
    const patch = buildHunkPatch(parsed, 0);
    expect(patch).toContain('diff --git a/src/hello.ts b/src/hello.ts');
    expect(patch).toContain('@@ -1,5 +1,6 @@');
    expect(patch).toContain('-  return "Hello " + name;');
    expect(patch).toContain('+  const clean = name.trim();');
  });
});
