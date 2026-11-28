import { describe, it, expect } from 'vitest';
import { selectComposerFiles } from '@/components/composer/use-composer-files';
import { MAX_FILE_SIZE_BYTES, MAX_FILES_PER_UPLOAD } from '@/lib/upload-limits';

// The file-picking rules shared by every composer (audit A-12). They used to
// be copied into three components, so fixes landed in one and missed the others.

const file = (name: string, size = 10, type = 'text/plain') =>
  ({ name, size, type }) as File;

describe('selectComposerFiles', () => {
  it('accepts normal files with no error', () => {
    const r = selectComposerFiles([file('a.txt'), file('b.md')], { alreadyStaged: 0, visionSupported: false });
    expect(r.accepted.map((f) => f.name)).toEqual(['a.txt', 'b.md']);
    expect(r.error).toBeNull();
  });

  it('drops files over the size limit and names them', () => {
    const r = selectComposerFiles([file('ok.txt'), file('big.pdf', MAX_FILE_SIZE_BYTES + 1, 'application/pdf')], {
      alreadyStaged: 0,
      visionSupported: true,
    });
    expect(r.accepted.map((f) => f.name)).toEqual(['ok.txt']);
    expect(r.error).toMatch(/^"big\.pdf" \(10\.0 MB\) exceeds the 10 MB limit and was not added\.$/);
  });

  it('drops images when the model has no vision, keeps them when it does', () => {
    const picked = [file('photo.png', 10, 'image/png'), file('notes.txt')];
    const blind = selectComposerFiles(picked, { alreadyStaged: 0, visionSupported: false });
    expect(blind.accepted.map((f) => f.name)).toEqual(['notes.txt']);
    expect(blind.error).toMatch(/does not support image inputs/);

    const seeing = selectComposerFiles(picked, { alreadyStaged: 0, visionSupported: true });
    expect(seeing.accepted).toHaveLength(2);
    expect(seeing.error).toBeNull();
  });

  it('caps the staged list at the per-message limit, counting files already staged', () => {
    const picked = Array.from({ length: 4 }, (_, i) => file(`f${i}.txt`));
    const r = selectComposerFiles(picked, { alreadyStaged: MAX_FILES_PER_UPLOAD - 2, visionSupported: false });
    expect(r.accepted).toHaveLength(2);
    expect(r.error).toBe(`Maximum ${MAX_FILES_PER_UPLOAD} files per message. 2 file(s) were not added.`);
  });

  it('reports the size problem first when several rules apply', () => {
    const r = selectComposerFiles(
      [file('big.txt', MAX_FILE_SIZE_BYTES + 1), file('photo.png', 10, 'image/png')],
      { alreadyStaged: 0, visionSupported: false },
    );
    expect(r.accepted).toHaveLength(0);
    expect(r.error).toMatch(/exceeds the 10 MB limit/);
  });
});
