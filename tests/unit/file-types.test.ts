import { describe, it, expect } from 'vitest';
import {
  TEXT_EXTENSIONS,
  IMAGE_EXTENSIONS,
  DOCUMENT_ACCEPT,
  composerAccept,
  getExtension,
  isDocumentFile,
  isImageFile,
  isPdfFile,
} from '@/lib/file-types';
import { extractText } from '@/lib/extract';

// Regression suite for audit A-3: the upload route, lib/extract.ts and the
// composer pickers used to keep four different file-type lists, so a file
// could be accepted on upload and then rejected at extraction.

describe('lib/file-types', () => {
  it('extracts text from every accepted text extension, even as application/octet-stream', async () => {
    for (const ext of TEXT_EXTENSIONS) {
      const name = `sample${ext}`;
      expect(isDocumentFile(name, 'application/octet-stream')).toBe(true);
      const res = await extractText(Buffer.from('hello'), name, 'application/octet-stream');
      expect(res, ext).toEqual({ text: 'hello', error: null });
    }
  });

  it('recognizes a PDF by extension when the browser sends a generic MIME type', () => {
    expect(isPdfFile('notes.pdf', 'application/octet-stream')).toBe(true);
    expect(isPdfFile('notes.txt', 'application/pdf')).toBe(true);
  });

  it('treats only the supported image formats as images', () => {
    expect(isImageFile('photo.PNG', '')).toBe(true);
    expect(isImageFile('photo', 'image/jpeg')).toBe(true);
    expect(isImageFile('logo.svg', 'image/svg+xml')).toBe(false);
  });

  it('rejects unsupported documents', () => {
    expect(isDocumentFile('report.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe(false);
  });

  it('builds picker accept lists from the same sets', () => {
    expect(DOCUMENT_ACCEPT.split(',')).toEqual(['.pdf', ...TEXT_EXTENSIONS]);
    expect(composerAccept(false)).toBe(DOCUMENT_ACCEPT);
    for (const ext of IMAGE_EXTENSIONS) expect(composerAccept(true)).toContain(ext);
  });

  it('reads the extension from the last dot of the file name only', () => {
    expect(getExtension('archive.tar.GZ')).toBe('.gz');
    expect(getExtension('dir.v2/Makefile')).toBe('');
    expect(getExtension('main.go')).toBe('.go');
  });
});
