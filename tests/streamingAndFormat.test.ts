import { describe, expect, it } from 'vitest';
import { parseJobTraceRangeResponse } from '../electron/services/gitlabApi';
import {
  computeManifestSize,
  parseWwwAuthenticate,
} from '../electron/services/externalRegistryApi';
import { formatBytes } from '../src/utils/format';

describe('parseJobTraceRangeResponse (incremental job log streaming)', () => {
  it('handles initial HTTP 200 full trace fetch', () => {
    const buf = Buffer.from('line 1\nline 2\n', 'utf8');
    const res = parseJobTraceRangeResponse({
      status: 200,
      buffer: buf,
      requestedOffset: 0,
    });
    expect(res).toEqual({
      chunk: 'line 1\nline 2\n',
      offset: 0,
      nextOffset: buf.byteLength,
      totalBytes: buf.byteLength,
      reset: true,
    });
  });

  it('handles HTTP 206 partial content append with byte offset tracking', () => {
    const buf = Buffer.from('line 3\n', 'utf8');
    const res = parseJobTraceRangeResponse({
      status: 206,
      buffer: buf,
      requestedOffset: 14,
      contentRange: 'bytes 14-20/21',
    });
    expect(res).toEqual({
      chunk: 'line 3\n',
      offset: 14,
      nextOffset: 21,
      totalBytes: 21,
      reset: false,
    });
  });

  it('handles HTTP 416 Range Not Satisfiable (no new bytes yet)', () => {
    const res = parseJobTraceRangeResponse({
      status: 416,
      buffer: Buffer.alloc(0),
      requestedOffset: 512,
    });
    expect(res).toEqual({
      chunk: '',
      offset: 512,
      nextOffset: 512,
      reset: false,
    });
  });

  it('resets cleanly if server ignores Range header and returns HTTP 200', () => {
    const buf = Buffer.from('full log again\n', 'utf8');
    const res = parseJobTraceRangeResponse({
      status: 200,
      buffer: buf,
      requestedOffset: 10,
    });
    expect(res.reset).toBe(true);
    expect(res.offset).toBe(0);
    expect(res.nextOffset).toBe(buf.byteLength);
  });
});

describe('formatBytes', () => {
  it('formats byte sizes cleanly for container images and package files', () => {
    expect(formatBytes(null)).toBe('—');
    expect(formatBytes(undefined)).toBe('—');
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(148 * 1024 * 1024)).toBe('148 MB');
    expect(formatBytes(1.5 * 1024 * 1024 * 1024)).toBe('1.5 GB');
  });
});

describe('externalRegistryApi helpers', () => {
  it('parses WWW-Authenticate Bearer challenges accurately', () => {
    const ch = parseWwwAuthenticate(
      'Bearer realm="https://registry.sciliot.com/service/token",service="harbor-registry",scope="repository:tieai/ingestion:pull"'
    );
    expect(ch).toEqual({
      scheme: 'bearer',
      params: {
        realm: 'https://registry.sciliot.com/service/token',
        service: 'harbor-registry',
        scope: 'repository:tieai/ingestion:pull',
      },
    });
  });

  it('computes manifest size from config + layers or OCI index manifests', () => {
    expect(
      computeManifestSize({
        config: { size: 1500 },
        layers: [{ size: 10000 }, { size: 25000 }],
      })
    ).toBe(36500);
    expect(
      computeManifestSize({
        manifests: [{ size: 500 }, { size: 700 }],
      })
    ).toBe(1200);
    expect(computeManifestSize({})).toBeUndefined();
  });
});
