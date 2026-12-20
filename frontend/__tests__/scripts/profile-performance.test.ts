import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'fs';

import {
  buildChunkIndex,
  rankBottlenecks,
  percentOfTotal,
  formatKB,
  parseTopN,
  profileRoutes,
  profileChunks,
} from '../../scripts/profile-performance.js';

describe('profile-performance script', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('buildChunkIndex', () => {
    it('counts how many routes first-load each chunk', () => {
      const routeStats = [
        { route: '/', firstLoadChunkPaths: ['shared.js', 'home.js'] },
        {
          route: '/properties',
          firstLoadChunkPaths: ['shared.js', 'properties.js'],
        },
      ];

      const index = buildChunkIndex(routeStats);
      expect(index.get('shared.js')).toBe(2);
      expect(index.get('home.js')).toBe(1);
      expect(index.get('properties.js')).toBe(1);
    });

    it('tolerates routes with no chunks', () => {
      const index = buildChunkIndex([{ route: '/' }]);
      expect(index.size).toBe(0);
    });
  });

  describe('rankBottlenecks', () => {
    it('sorts by size descending, largest first', () => {
      const entries = [
        { route: '/a', sizeBytes: 100 },
        { route: '/b', sizeBytes: 900 },
        { route: '/c', sizeBytes: 500 },
      ];

      const ranked = rankBottlenecks(entries);
      expect(ranked.map((e) => e.route)).toEqual(['/b', '/c', '/a']);
    });

    it('drops entries with no measurable size', () => {
      const ranked = rankBottlenecks([
        { route: '/a', sizeBytes: 0 },
        { route: '/b', sizeBytes: 10 },
      ]);
      expect(ranked).toHaveLength(1);
      expect(ranked[0].route).toBe('/b');
    });

    it('limits the result to topN', () => {
      const entries = Array.from({ length: 5 }, (_, i) => ({
        route: `/${i}`,
        sizeBytes: (i + 1) * 100,
      }));
      expect(rankBottlenecks(entries, 3)).toHaveLength(3);
    });
  });

  describe('percentOfTotal', () => {
    it('returns the part as a percentage of the total', () => {
      expect(percentOfTotal(25, 100)).toBe(25);
    });

    it('returns 0 instead of NaN when the total is 0', () => {
      expect(percentOfTotal(10, 0)).toBe(0);
    });
  });

  describe('formatKB', () => {
    it('renders bytes as a one-decimal KB string', () => {
      expect(formatKB(2048)).toBe('2.0 KB');
      expect(formatKB(1536)).toBe('1.5 KB');
    });
  });

  describe('parseTopN', () => {
    it('defaults when no --top flag is present', () => {
      expect(parseTopN([])).toBe(10);
    });

    it('reads a positive integer from --top=', () => {
      expect(parseTopN(['--top=15'])).toBe(15);
    });

    it('falls back to the default for invalid values', () => {
      expect(parseTopN(['--top=abc'])).toBe(10);
      expect(parseTopN(['--top=0'])).toBe(10);
    });
  });

  describe('profileRoutes', () => {
    it('measures each route’s own chunks, excluding shared ones', () => {
      const routeStats = [
        { route: '/', firstLoadChunkPaths: ['shared.js', 'home.js'] },
        { route: '/login', firstLoadChunkPaths: ['shared.js', 'login.js'] },
      ];
      const sharedChunks = new Set(['shared.js']);

      vi.spyOn(fs, 'statSync').mockImplementation((filePath) => {
        const p = filePath.toString();
        if (p.endsWith('home.js')) return { size: 4096 } as any;
        if (p.endsWith('login.js')) return { size: 1024 } as any;
        if (p.endsWith('shared.js')) return { size: 999999 } as any;
        throw new Error('ENOENT');
      });

      const routes = profileRoutes(routeStats, sharedChunks);
      expect(routes).toEqual([
        { route: '/', sizeBytes: 4096 },
        { route: '/login', sizeBytes: 1024 },
      ]);
    });
  });

  describe('profileChunks', () => {
    it('returns every unique chunk with its size and route count', () => {
      const routeStats = [
        { route: '/', firstLoadChunkPaths: ['shared.js', 'home.js'] },
        { route: '/login', firstLoadChunkPaths: ['shared.js'] },
      ];

      vi.spyOn(fs, 'statSync').mockImplementation((filePath) => {
        const p = filePath.toString();
        if (p.endsWith('shared.js')) return { size: 2048 } as any;
        if (p.endsWith('home.js')) return { size: 512 } as any;
        throw new Error('ENOENT');
      });

      const chunks = profileChunks(routeStats);
      expect(chunks).toEqual(
        expect.arrayContaining([
          { chunk: 'shared.js', sizeBytes: 2048, routeCount: 2 },
          { chunk: 'home.js', sizeBytes: 512, routeCount: 1 },
        ]),
      );
      expect(chunks).toHaveLength(2);
    });
  });
});
