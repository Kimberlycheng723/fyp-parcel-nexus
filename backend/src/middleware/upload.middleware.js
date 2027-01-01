import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";

import multer from "multer";

import { DISPUTE_UPLOAD_DIR, PARCEL_UPLOAD_DIR } from '../config/paths.js';
import { deleteStoredPhoto, persistPhotos, storePhoto } from '../services/photoStorage.service.js';
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

fs.mkdirSync(PARCEL_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(DISPUTE_UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination(req, file, callback) {
    callback(null, PARCEL_UPLOAD_DIR);
  },
  filename(req, file, callback) {
    const extension = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[file.mimetype];
    callback(null, `${Date.now()}-${crypto.randomUUID()}${extension}`);
  }
});

function imageFileFilter(req, file, callback) {
  if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
    return callback(new Error("INVALID_IMAGE_TYPE"));
  }

  return callback(null, true);
}

export const parcelPhotoUpload = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1
  }
});

const disputeEvidenceStorage = {
  _handleFile(req, file, callback) {
    const extension = path.extname(file.originalname || "").toLowerCase();
    const safeExtension = extension === ".jpeg" ? ".jpg" : extension;
    const filename = `${Date.now()}-${crypto.randomUUID()}${safeExtension}`;
    const filePath = path.join(DISPUTE_UPLOAD_DIR, filename);
    const output = fs.createWriteStream(filePath);
    // Multer may report parser errors before an incomplete file enters req.files.
    const pending = pipeline(file.stream, output).then(() => {
      callback(null, { destination: DISPUTE_UPLOAD_DIR, filename, path: filePath, size: output.bytesWritten });
    }, async error => {
      await removeUploadedFiles([{ path: filePath }]);
      callback(error);
    });
    (req.disputeUploadTasks ||= []).push(pending);
  },
  _removeFile(req, file, callback) {
    fs.unlink(file.path, callback);
  }
};

function filterDisputeImage(_req, file, callback) {
  const extension = path.extname(file.originalname || "").toLowerCase();
  const validTypeAndExtension = (
    file.mimetype === "image/jpeg" && [".jpg", ".jpeg"].includes(extension)
  ) || (
    file.mimetype === "image/png" && extension === ".png"
  ) || (file.mimetype === 'image/webp' && extension === '.webp');

  if (!validTypeAndExtension) {
    return callback(new Error("INVALID_DISPUTE_IMAGE_TYPE"));
  }

  return callback(null, true);
}

export const disputeEvidenceUpload = multer({
  storage: disputeEvidenceStorage,
  fileFilter: filterDisputeImage,
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 3
  }
}).array("evidence", 3);

export const disputeMessagePhotoUpload = multer({
  storage: disputeEvidenceStorage,
  fileFilter: filterDisputeImage,
  limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 3, fields: 3, fieldSize: 16 * 1024, parts: 7 }
}).array('photo', 3);

function hasValidImageSignature(buffer, mimeType) {
  if (mimeType === 'image/webp') {
    return buffer.length >= 16 && buffer.toString('ascii', 0, 4) === 'RIFF'
      && buffer.toString('ascii', 8, 12) === 'WEBP'
      && ['VP8 ', 'VP8L', 'VP8X'].includes(buffer.toString('ascii', 12, 16));
  }
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3
      && buffer[0] === 0xff
      && buffer[1] === 0xd8
      && buffer[2] === 0xff;
  }

  if (mimeType === "image/png") {
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    return buffer.length >= pngSignature.length
      && buffer.subarray(0, pngSignature.length).equals(pngSignature);
  }

  return false;
}

async function validateImageContents(files, root, res, next) {
  try {
    for (const file of files) {
      const buffer = await fs.promises.readFile(file.path);
      if (!hasValidImageSignature(buffer, file.mimetype)) {
        await removeUploadedFiles(files);
        return res.status(400).json({
          message: "Photos must contain valid JPG, JPEG, PNG or WebP image data."
        });
      }
      if (persistPhotos) {
        await storePhoto(root, file.filename, buffer);
        file.persisted = true;
        await fs.promises.unlink(file.path);
      }
    }

    return next();
  } catch (error) {
    await removeUploadedFiles(files);
    return next(error);
  }
}

export function validateDisputeEvidenceContent(req, res, next) {
  return validateImageContents(Array.isArray(req.files) ? req.files : [], DISPUTE_UPLOAD_DIR, res, next);
}

export function validateParcelPhotoContent(req, res, next) {
  return validateImageContents(req.file ? [req.file] : [], PARCEL_UPLOAD_DIR, res, next);
}

export async function removeUploadedFiles(files = []) {
  await Promise.all(
    files.map(async (file) => {
      try {
        if (file.persisted || !file.filename && path.dirname(file.path) === DISPUTE_UPLOAD_DIR) {
          await deleteStoredPhoto(path.dirname(file.path), path.basename(file.path));
        } else {
          await fs.promises.unlink(file.path);
        }
      } catch (error) {
        if (error.code !== 'ENOENT') console.error('Photo cleanup failed:', error.code || error.name);
      }
    })
  );
}

export async function handleUploadError(error, req, res, next) {
  if (!error) {
    return next();
  }

  await Promise.all(req.disputeUploadTasks || []);
  await removeUploadedFiles(Array.isArray(req.files) ? req.files : []);

  if (error.message === "INVALID_IMAGE_TYPE") {
    return res.status(400).json({
      message: "Invalid image type. Please upload a JPG, JPEG, PNG, or WEBP image."
    });
  }

  if (error.message === "INVALID_DISPUTE_IMAGE_TYPE") {
    return res.status(400).json({
      message: "Please upload a JPG, JPEG, PNG or WebP image."
    });
  }

  if (error.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({
      message: "Image is too large. Maximum file size is 5MB."
    });
  }

  if (error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE") {
    return res.status(400).json({
      message: req.route?.path === '/:disputeId/messages'
        ? 'You can attach up to 3 photos per message.'
        : 'An issue can include a maximum of 3 evidence images.'
    });
  }

  if (["LIMIT_FIELD_VALUE", "LIMIT_FIELD_COUNT", "LIMIT_FIELD_KEY", "LIMIT_PART_COUNT"].includes(error.code)
    || ["Unexpected end of form", "Unexpected end of multipart data", "Multipart: Boundary not found"].includes(error.message)) {
    return res.status(400).json({ message: "Upload form is malformed or contains oversized fields." });
  }

  return next(error);
}
