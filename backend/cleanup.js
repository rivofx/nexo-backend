const fs = require('fs');
const path = require('path');

// Environment and Paths
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILES_DIR = path.join(DATA_DIR, 'files');
const METADATA_FILE = path.join(DATA_DIR, 'metadata.json');

console.log(`[${new Date().toISOString()}] Starting cleanup...`);

if (!fs.existsSync(METADATA_FILE)) {
    console.log('No metadata file found. Exiting.');
    process.exit(0);
}

let db = {};
try {
    const data = fs.readFileSync(METADATA_FILE, 'utf8');
    db = JSON.parse(data);
} catch (err) {
    console.error('Error reading metadata:', err);
    process.exit(1);
}

const now = Date.now();
let deletedCount = 0;
const newDb = { ...db };

Object.keys(db).forEach(token => {
    const entry = db[token];
    if (entry.expiresAt < now) {
        // Expired
        const filePath = path.join(FILES_DIR, token);
        try {
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
                console.log(`Deleted file: ${entry.filename} (${token})`);
            } else {
                console.log(`File not found (already deleted?): ${entry.filename} (${token})`);
            }
        } catch (err) {
            console.error(`Failed to delete file ${entry.filename}:`, err);
        }
        
        delete newDb[token];
        deletedCount++;
    }
});

if (deletedCount > 0) {
    try {
        fs.writeFileSync(METADATA_FILE, JSON.stringify(newDb, null, 2));
        console.log(`Cleanup complete. Removed ${deletedCount} expired files.`);
    } catch (err) {
        console.error('Error saving metadata:', err);
    }
} else {
    console.log('No expired files found.');
}
