/**
 * Helpers for validating and preparing optional Gym Photo / Promotional Flex
 * attachments for user-assisted WhatsApp Web sharing.
 */

export const ACCEPTED_GYM_PHOTO_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp'
]);

export const ACCEPTED_GYM_PHOTO_ACCEPT = '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';
export const MAX_GYM_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Validates that the selected file is a supported JPG, JPEG, PNG, or WEBP image within size limits.
 */
export const validateGymPhotoFile = (file) => {
  if (!file || typeof file !== 'object') {
    return { valid: false, error: 'Please select an image file.' };
  }

  const name = String(file.name || '').toLowerCase();
  const type = String(file.type || '').toLowerCase();
  const hasValidExt = /\.(jpe?g|png|webp)$/i.test(name);
  const hasValidMime = ACCEPTED_GYM_PHOTO_MIME_TYPES.has(type);

  if (!hasValidExt && !hasValidMime) {
    return {
      valid: false,
      error: 'Unsupported file format. Please select a JPG, JPEG, PNG, or WEBP image.'
    };
  }

  if (typeof file.size === 'number' && file.size > MAX_GYM_PHOTO_BYTES) {
    return {
      valid: false,
      error: 'Image is too large. Please select an image under 10 MB.'
    };
  }

  return { valid: true, error: '' };
};

/**
 * Formats byte size into a compact human-readable string.
 */
export const formatAttachmentSize = (bytes = 0) => {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
};

/**
 * Converts an image File/Blob to a valid `image/png` Blob in the browser so it
 * can be written reliably to the system clipboard via ClipboardItem.
 */
export const convertImageFileToPngBlob = async (file) => {
  if (!file) return null;
  if (String(file?.type || '').toLowerCase() === 'image/png') {
    return file;
  }
  if (typeof document === 'undefined') {
    return null;
  }

  // Primary path: createImageBitmap + canvas
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      if (typeof bitmap.close === 'function') bitmap.close();

      const blob = await new Promise((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/png');
      });
      if (blob) return blob;
    } catch (_e) {
      // Fall through to HTMLImageElement fallback
    }
  }

  // Fallback path: HTMLImageElement + ObjectURL + canvas
  if (typeof Image !== 'undefined' && typeof URL?.createObjectURL === 'function') {
    const tempUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = tempUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return await new Promise((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/png');
      });
    } catch (_e) {
      return null;
    } finally {
      URL.revokeObjectURL(tempUrl);
    }
  }

  return null;
};

/**
 * Copies the selected gym photo to the system clipboard as a valid `image/png` Blob.
 * Must be called while the current tab still has focus (before opening a new tab).
 * Returns `{ copied: true }` only when `navigator.clipboard.write()` actually succeeds.
 */
export const copyImageFileToClipboard = async (file, preconvertedPngBlob = null) => {
  if (
    !file ||
    typeof navigator === 'undefined' ||
    typeof navigator.clipboard?.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return { copied: false, error: 'Clipboard image API is not supported in this browser.' };
  }

  try {
    const pngBlob = preconvertedPngBlob || (await convertImageFileToPngBlob(file));
    if (!pngBlob || String(pngBlob.type || '').toLowerCase() !== 'image/png') {
      return { copied: false, error: 'Could not prepare a valid image/png Blob for clipboard.' };
    }
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
    return { copied: true, error: '' };
  } catch (err) {
    return { copied: false, error: err?.message || 'Clipboard write failed.' };
  }
};

/**
 * Triggers a temporary browser download of the selected gym photo as a fallback
 * when clipboard image copying is unsupported or blocked.
 */
export const downloadGymPhotoForAttachment = (file) => {
  if (
    !file ||
    typeof document === 'undefined' ||
    typeof URL?.createObjectURL !== 'function'
  ) {
    return false;
  }

  const tempUrl = URL.createObjectURL(file);
  try {
    const a = document.createElement('a');
    a.href = tempUrl;
    a.download = file.name || 'gym-photo.png';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  } finally {
    setTimeout(() => URL.revokeObjectURL(tempUrl), 1000);
  }
};
