const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { Readable } = require('stream');
const { query } = require('../db');
const { auth, authorize } = require('../middleware/auth');

const router = express.Router();

// On Vercel the filesystem is read-only and per-instance, so documents go to private
// Vercel Blob storage. Locally they are written to backend/uploads.
const useBlob = Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.VERCEL);
const BLOB_PREFIX = 'teacher-documents/';
const uploadDir = path.join(__dirname, '../uploads');
if (!useBlob && !fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const makeFilename = (file) => {
  const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
  return file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname);
};

const storage = useBlob
  ? multer.memoryStorage()
  : multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => cb(null, makeFilename(file))
  });

// Vercel Functions accept request bodies up to 4.5 MB
const MAX_FILE_MB = useBlob ? 4 : 10;

const fileFilter = (req, file, cb) => {
  // Allowed file types
  const allowedTypes = {
    cv: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    id: ['application/pdf', 'image/jpeg', 'image/png'],
    police_clearance: ['application/pdf', 'image/jpeg', 'image/png']
  };

  const fileType = req.body.type || 'cv';
  
  if (allowedTypes[fileType] && allowedTypes[fileType].includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type'), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: MAX_FILE_MB * 1024 * 1024
  }
});

// Upload teacher documents
router.post('/teacher-documents', auth, authorize('teacher'), upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }

    const { type } = req.body;
    
    if (!['cv', 'id', 'police_clearance'].includes(type)) {
      return res.status(400).json({ error: 'Invalid document type' });
    }

    // Get teacher ID
    const teacherResult = await query(
      'SELECT id FROM teachers WHERE user_id = $1',
      [req.user.id]
    );

    if (teacherResult.rows.length === 0) {
      return res.status(404).json({ error: 'Teacher profile not found' });
    }

    const teacherId = teacherResult.rows[0].id;
    if (useBlob) {
      req.file.filename = makeFilename(req.file);
      const { put } = require('@vercel/blob');
      await put(BLOB_PREFIX + req.file.filename, req.file.buffer, {
        access: 'private',
        contentType: req.file.mimetype,
        addRandomSuffix: false
      });
    }
    const fileUrl = `/api/uploads/file/${req.file.filename}`;

    // Update teacher record with file URL
    let updateQuery;
    switch (type) {
      case 'cv':
        updateQuery = 'UPDATE teachers SET cv_url = $1 WHERE id = $2';
        break;
      case 'id':
        updateQuery = 'UPDATE teachers SET id_document_url = $1 WHERE id = $2';
        break;
      case 'police_clearance':
        updateQuery = 'UPDATE teachers SET police_clearance_url = $1 WHERE id = $2';
        break;
    }

    await query(updateQuery, [fileUrl, teacherId]);

    res.json({
      message: 'File uploaded successfully',
      fileUrl: fileUrl,
      type: type
    });

  } catch (error) {
    console.error('Error uploading file:', error);
    res.status(500).json({ error: 'Failed to upload file' });
  }
});

// Download a teacher document. These are identity documents, so they are only
// served to admins and to the teacher who uploaded them (never as public static files).
router.get('/file/:filename', auth, async (req, res) => {
  try {
    const filename = path.basename(req.params.filename);
    const storedPaths = [`/uploads/${filename}`, `/api/uploads/file/${filename}`];
    const owner = await query(
      `SELECT user_id FROM teachers
       WHERE cv_url = ANY($1) OR id_document_url = ANY($1) OR police_clearance_url = ANY($1)`,
      [storedPaths]
    );
    if (owner.rows.length === 0) {
      return res.status(404).json({ error: 'File not found' });
    }
    if (req.user.role !== 'admin' && owner.rows[0].user_id !== req.user.id) {
      return res.status(403).json({ error: 'Access denied' });
    }
    if (useBlob) {
      const { get } = require('@vercel/blob');
      const result = await get(BLOB_PREFIX + filename, { access: 'private' });
      if (!result || result.statusCode !== 200) {
        return res.status(404).json({ error: 'File not found' });
      }
      res.setHeader('Content-Type', result.blob.contentType);
      res.setHeader('Cache-Control', 'private, no-store');
      return Readable.fromWeb(result.stream).pipe(res);
    }
    res.sendFile(path.join(uploadDir, filename), (err) => {
      if (err && !res.headersSent) res.status(404).json({ error: 'File not found' });
    });
  } catch (error) {
    console.error('Error serving file:', error);
    res.status(500).json({ error: 'Failed to fetch file' });
  }
});

// Error handling middleware for multer
router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: `File size too large. Maximum size is ${MAX_FILE_MB}MB` });
    }
  }
  
  if (error.message === 'Invalid file type') {
    return res.status(400).json({ error: 'Invalid file type. Please upload a supported file format' });
  }
  
  res.status(500).json({ error: 'Failed to upload file' });
});

module.exports = router;
