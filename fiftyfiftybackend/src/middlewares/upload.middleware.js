import multer from 'multer';
import { ApiResponse } from '../utils/apiResponse.js';


const storage = multer.memoryStorage();

const ALLOWED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp'
];

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const fileFilter = (req, file, cb) => {
  if (!ALLOWED_MIME_TYPES.includes((file.mimetype || '').toLowerCase())) {
    const error = new Error('Invalid file format. Only PNG, JPG, JPEG, and WebP images are allowed.');
    error.code = 'INVALID_FILE_TYPE';
    return cb(error, false);
  }
  cb(null, true);
};

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1
  },
  fileFilter
}).single('logo');

/**
 * Express middleware that wraps multer single upload and intercepts errors.
 */
export const handleLogoUpload = (req, res, next) => {
  upload(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return ApiResponse.error(res, 'File size exceeds the 5 MB limit. Please upload an image under 5 MB.', 400);
      }
      if (err.code === 'INVALID_FILE_TYPE' || err.message?.includes('Invalid file format')) {
        return ApiResponse.error(res, 'Invalid file format. Only PNG, JPG, JPEG, and WebP images are allowed.', 400);
      }
      return ApiResponse.error(res, err.message || 'File upload error', 400);
    }
    next();
  });
};

const MAX_BANNER_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const bannerUpload = multer({
  storage,
  limits: {
    fileSize: MAX_BANNER_SIZE_BYTES,
    files: 1
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.includes((file.mimetype || '').toLowerCase())) {
      const error = new Error('Invalid file format. Only PNG, JPG, and JPEG images are allowed.');
      error.code = 'INVALID_FILE_TYPE';
      return cb(error, false);
    }
    cb(null, true);
  }
}).fields([
  { name: 'banner', maxCount: 1 },
  { name: 'image', maxCount: 1 },
  { name: 'file', maxCount: 1 }
]);

/**
 * Express middleware that handles social media banner uploads (field: 'banner', 'image', or 'file').
 */
export const handleBannerUpload = (req, res, next) => {
  bannerUpload(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return ApiResponse.error(res, 'File size exceeds 10 MB limit. Please upload an image under 10 MB.', 400);
      }
      if (err.code === 'INVALID_FILE_TYPE' || err.message?.includes('Invalid file format')) {
        return ApiResponse.error(res, 'Invalid file format. Only PNG, JPG, and JPEG images are allowed.', 400);
      }
      return ApiResponse.error(res, err.message || 'Banner file upload error', 400);
    }

    // Normalize single file to req.file
    if (req.files) {
      const fileObj = req.files.banner?.[0] || req.files.image?.[0] || req.files.file?.[0];
      if (fileObj) {
        req.file = fileObj;
      }
    }
    next();
  });
};

export default {
  handleLogoUpload,
  handleBannerUpload
};
