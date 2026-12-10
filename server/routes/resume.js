
const express = require('express');
const multer = require('multer');
const { PDFParse } = require('pdf-parse');
const MAX_RESUME_CHARS = 20000;

const extractSkillsFromResume = require('../services/ai/skillExtraction');

const router = express.Router();

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        if (file.mimetype !== 'application/pdf') {
            return cb(new Error('Only PDF files are allowed'));
        }

        cb(null, true);
    }
});

router.post('/upload', (req, res) => {
    if (!req.session.githubAccessToken) {
        return res.status(401).json({
            error: 'Connect GitHub before uploading a resume',
            code: 'NOT_AUTHENTICATED'
        });
    }

    upload.single('resume')(req, res, async (uploadError) => {
        if (uploadError instanceof multer.MulterError) {
            if (uploadError.code === 'LIMIT_FILE_SIZE') {
                return res.status(413).json({
                    error: 'PDF must be 5MB or smaller',
                    code: 'FILE_TOO_LARGE'
                });
            }

            return res.status(400).json({
                error: uploadError.message,
                code: 'UPLOAD_ERROR'
            });
        }

        if (uploadError) {
            return res.status(400).json({
                error: uploadError.message,
                code: 'INVALID_FILE'
            });
        }

        if (!req.file) {
            return res.status(400).json({
                error: 'Please upload a PDF file',
                code: 'FILE_REQUIRED'
            });
        }

        if (
            !req.file.buffer
                .subarray(0, 5)
                .equals(Buffer.from('%PDF-'))
        ) {
            return res.status(400).json({
                error: 'The uploaded file does not appear to be a valid PDF',
                code: 'INVALID_PDF'
            });
        }

        let parser;

        try {
            parser = new PDFParse({
                data: req.file.buffer
            });

            const result = await parser.getText();
            const resumeText = result.text;

            if (resumeText.length > MAX_RESUME_CHARS) {
                return res.status(413).json({
                    error: 'This resume is too long to process. Please upload a shorter version.',
                    code: 'RESUME_TOO_LONG'
                });
            }

            if (
                typeof resumeText !== 'string' ||
                !resumeText.trim()
            ) {
                return res.status(422).json({
                    error: 'No readable text was found in this PDF. Please upload a text-based resume.',
                    code: 'NO_EXTRACTABLE_TEXT'
                });
            }

            const skills = await extractSkillsFromResume(resumeText);

            return res.json({ skills });

        } catch (error) {
            console.error('Resume processing error:', {
                message: error.message,
                code: error.code
            });

            const isKnownError = typeof error.statusCode === 'number';

            return res.status(isKnownError ? error.statusCode : 500).json({
                error: isKnownError ? error.message : 'Resume processing failed',
                code: error.code || 'RESUME_PROCESSING_ERROR'
            });

        } finally {
            if (parser) {
                await parser.destroy().catch(() => {});
            }
        }
    });
});

module.exports = router;
