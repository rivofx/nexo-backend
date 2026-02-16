const express = require('express');
const Busboy = require('busboy');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Environment and Paths
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILES_DIR = path.join(DATA_DIR, 'files');
const METADATA_FILE = path.join(DATA_DIR, 'metadata.json');

// Ensure directories exist
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(FILES_DIR)) fs.mkdirSync(FILES_DIR, { recursive: true });

// Initialize Metadata DB
if (!fs.existsSync(METADATA_FILE)) {
    fs.writeFileSync(METADATA_FILE, JSON.stringify({}));
}

// Helper to read/write metadata
const getMetadata = () => {
    try {
        const data = fs.readFileSync(METADATA_FILE, 'utf8');
        return JSON.parse(data);
    } catch (err) {
        return {};
    }
};

const saveMetadata = (data) => {
    fs.writeFileSync(METADATA_FILE, JSON.stringify(data, null, 2));
};

app.use(cors());

// Health check
app.get('/health', (req, res) => res.send('OK'));

// Upload Endpoint
app.post('/upload', (req, res) => {
    const busboy = Busboy({ headers: req.headers });
    const token = crypto.randomUUID();
    const saveToPath = path.join(FILES_DIR, token);
    
    let fileInfo = {
        token,
        filename: 'unknown',
        size: 0,
        createdAt: Date.now(),
        expiresAt: Date.now() + (5 * 60 * 60 * 1000) // 5 hours
    };

    let fstream;

    busboy.on('file', (fieldname, file, info) => {
        const { filename } = info;
        fileInfo.filename = filename;
        
        fstream = fs.createWriteStream(saveToPath);
        file.pipe(fstream);

        file.on('data', (data) => {
            fileInfo.size += data.length;
        });
    });

    busboy.on('finish', () => {
        if (!fileInfo.filename || fileInfo.filename === 'unknown') {
             // Handle case where no file was uploaded
             return res.status(400).json({ error: 'No file uploaded' });
        }

        // Save metadata
        const db = getMetadata();
        db[token] = fileInfo;
        saveMetadata(db);

        console.log(`File uploaded: ${fileInfo.filename} (${fileInfo.size} bytes)`);
        res.json({ 
            link: `/download/${token}`,
            token: token,
            expiresAt: fileInfo.expiresAt
        });
    });
    
    busboy.on('error', (err) => {
        console.error('Upload error:', err);
        if (fstream) fstream.end();
        res.status(500).json({ error: 'Upload failed' });
    });

    req.pipe(busboy);
});

// Download Endpoint
app.get('/download/:token', (req, res) => {
    const { token } = req.params;
    const db = getMetadata();
    const fileData = db[token];

    if (!fileData) {
        return res.status(404).send('File not found');
    }

    if (Date.now() > fileData.expiresAt) {
        return res.status(410).send('File expired');
    }

    const filePath = path.join(FILES_DIR, token);
    
    if (!fs.existsSync(filePath)) {
        return res.status(404).send('File not found on disk');
    }

    res.setHeader('Content-Disposition', `attachment; filename="${fileData.filename}"`);
    res.setHeader('Content-Length', fileData.size);
    
    const fileStream = fs.createReadStream(filePath);
    fileStream.pipe(res);
});

// Info Endpoint (Optional, for UI to check status)
app.get('/info/:token', (req, res) => {
    const { token } = req.params;
    const db = getMetadata();
    const fileData = db[token];

    if (!fileData) return res.status(404).json({ error: 'Not found' });
    
    res.json({
        filename: fileData.filename,
        size: fileData.size,
        createdAt: fileData.createdAt,
        expiresAt: fileData.expiresAt,
        isExpired: Date.now() > fileData.expiresAt
    });
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    console.log(`Data directory: ${DATA_DIR}`);
});
