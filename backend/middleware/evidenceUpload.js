import multer from "multer";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const uploadDir = fileURLToPath(new URL("../uploads/", import.meta.url));
const allowed = new Map([["application/pdf", ".pdf"], ["image/jpeg", ".jpg"], ["image/png", ".png"], ["text/plain", ".txt"]]);

export const evidenceUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, uploadDir),
    filename: (_req, file, callback) => callback(null, `${randomUUID()}${allowed.get(file.mimetype) || ".bin"}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, callback) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const jpegExtension = file.mimetype === "image/jpeg" && [".jpg", ".jpeg"].includes(ext);
    if (!jpegExtension && allowed.get(file.mimetype) !== ext) {
      const error = new Error("Only PDF, JPG, PNG, and plain text evidence files are accepted.");
      error.status = 415;
      return callback(error);
    }
    return callback(null, true);
  },
});

export const validateEvidenceFiles = async (req, res, next) => {
  try {
    for (const file of req.files || []) {
      const buffer = await readFile(file.path);
      const valid = file.mimetype === "application/pdf" ? buffer.subarray(0, 5).toString() === "%PDF-"
        : file.mimetype === "image/png" ? buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          : file.mimetype === "image/jpeg" ? buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255
            : file.mimetype === "text/plain" && !buffer.includes(0) && Buffer.from(buffer.toString("utf8"), "utf8").equals(buffer);
      if (!valid) {
        await Promise.all((req.files || []).map((uploaded) => rm(uploaded.path, { force: true })));
        return res.status(415).json({ success: false, message: "Evidence file content does not match an accepted file type." });
      }
    }
    return next();
  } catch (error) {
    await Promise.all((req.files || []).map((uploaded) => rm(uploaded.path, { force: true })));
    return next(error);
  }
};
