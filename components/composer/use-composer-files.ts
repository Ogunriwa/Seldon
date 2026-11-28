import { useCallback, useState } from 'react';
import { isImageFile } from '@/lib/file-types';
import {
  MAX_FILE_SIZE_BYTES,
  MAX_FILE_SIZE_LABEL,
  MAX_FILES_PER_UPLOAD,
  formatMegabytes,
} from '@/lib/upload-limits';

export type StagedFile = { file: File; id: string };

let stagedFileCounter = 0;

/**
 * Picks the files allowed into a composer and the error to show for the rest.
 * Pure, so it can be unit-tested without React.
 *
 * Rules, in order: files over the size limit are dropped; images are dropped
 * when the model can't see them; at most MAX_FILES_PER_UPLOAD stay staged.
 */
export function selectComposerFiles(
  incoming: File[],
  { alreadyStaged, visionSupported }: { alreadyStaged: number; visionSupported: boolean },
): { accepted: File[]; error: string | null } {
  const tooBig = incoming.filter((f) => f.size > MAX_FILE_SIZE_BYTES);
  const sized = incoming.filter((f) => f.size <= MAX_FILE_SIZE_BYTES);
  const blockedImages = visionSupported ? [] : sized.filter((f) => isImageFile(f.name, f.type));
  const allowed = visionSupported ? sized : sized.filter((f) => !isImageFile(f.name, f.type));

  const maxToAdd = Math.max(0, MAX_FILES_PER_UPLOAD - alreadyStaged);
  const accepted = allowed.slice(0, maxToAdd);

  let error: string | null = null;
  if (tooBig.length > 0) {
    error = `${tooBig.map((f) => `"${f.name}" (${formatMegabytes(f.size)})`).join(', ')} ${
      tooBig.length > 1 ? 'exceed' : 'exceeds'
    } the ${MAX_FILE_SIZE_LABEL} limit and ${tooBig.length > 1 ? 'were' : 'was'} not added.`;
  } else if (blockedImages.length > 0) {
    error = 'The selected model does not support image inputs. Switch to a vision model to attach images.';
  } else if (allowed.length > maxToAdd) {
    error = `Maximum ${MAX_FILES_PER_UPLOAD} files per message. ${allowed.length - maxToAdd} file(s) were not added.`;
  }
  return { accepted, error };
}

/**
 * Staged attachments for a message composer (Home, project Threads, chat page).
 * Owns the staged list, the error line, and the <input type="file"> handler.
 */
export function useComposerFiles(visionSupported: boolean) {
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const selected = e.target.files;
      if (!selected) return;

      const { accepted, error } = selectComposerFiles(Array.from(selected), {
        alreadyStaged: stagedFiles.length,
        visionSupported,
      });
      setUploadError(error);
      setStagedFiles((prev) => [
        ...prev,
        ...accepted.map((file) => ({ file, id: `staged-${++stagedFileCounter}` })),
      ]);
      // Reset the input so picking the same file again still fires onChange
      e.target.value = '';
    },
    [stagedFiles.length, visionSupported],
  );

  const removeStagedFile = useCallback((id: string) => {
    setStagedFiles((prev) => prev.filter((f) => f.id !== id));
    setUploadError(null);
  }, []);

  return { stagedFiles, setStagedFiles, uploadError, setUploadError, handleFileSelect, removeStagedFile };
}
