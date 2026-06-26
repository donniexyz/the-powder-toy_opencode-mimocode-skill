// tpt-protocol.js - File-based communication protocol for TPT MCP

const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

function findTPTDir() {
    const { execSync } = require('child_process');
    const path = require('path');
    
    // Try where.exe
    try {
        const result = execSync('where powder.exe', { encoding: 'utf8' }).trim();
        if (result) return path.dirname(result.split('\n')[0]);
    } catch (e) {}
    
    // Try common locations
    const locations = [
        path.join(process.env.LOCALAPPDATA || '', 'The Powder Toy'),
        path.join(process.env.PROGRAMFILES || '', 'The Powder Toy'),
        path.join(process.env['PROGRAMFILES(X86)'] || '', 'The Powder Toy'),
        'C:\\The Powder Toy',
        'D:\\The Powder Toy'
    ];
    
    for (const loc of locations) {
        if (require('fs').existsSync(path.join(loc, 'powder.exe'))) {
            return loc;
        }
    }
    
    return 'C:\\The Powder Toy';
}
const TPT_DIR = process.env.TPT_DIR || findTPTDir();
const MCP_DIR = path.join(TPT_DIR, 'tpt-mcp');
const PENDING_DIR = path.join(MCP_DIR, 'pending');
const DONE_DIR = path.join(MCP_DIR, 'done');
const SCREENSHOTS_DIR = path.join(MCP_DIR, 'screenshots');

// Ensure directories exist
function ensureDirs() {
    [MCP_DIR, PENDING_DIR, DONE_DIR, SCREENSHOTS_DIR].forEach(dir => {
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
    });
}

// Write a Lua script to be executed by TPT
function writeScript(luaCode) {
    ensureDirs();
    const id = randomUUID().slice(0, 8);
    const filename = `${id}.lua`;
    const filepath = path.join(PENDING_DIR, filename);
    fs.writeFileSync(filepath, luaCode, 'utf8');

    // Update manifest file so TPT knows there are scripts (no cmd.exe needed)
    const manifestPath = path.join(PENDING_DIR, 'queue.txt');
    let manifest = '';
    try { manifest = fs.readFileSync(manifestPath, 'utf8'); } catch (e) {}
    manifest += filename + '\n';
    fs.writeFileSync(manifestPath, manifest, 'utf8');

    return { id, filename, filepath };
}

// Wait for result from TPT (poll done folder)
async function waitForResult(id, timeoutMs = 5000) {
    const start = Date.now();
    const resultFile = path.join(DONE_DIR, `${id}.txt`);

    while (Date.now() - start < timeoutMs) {
        if (fs.existsSync(resultFile)) {
            const content = fs.readFileSync(resultFile, 'utf8');
            // Clean up result file
            try { fs.unlinkSync(resultFile); } catch (e) {}
            // Parse: first line is status, rest is result/error
            const lines = content.split('\n');
            const status = lines[0].trim();
            const value = lines.slice(1).join('\n').trim();
            if (status === 'ok') {
                return { status: 'ok', result: value };
            } else {
                return { status: 'error', error: value };
            }
        }
        await new Promise(r => setTimeout(r, 50));
    }

    return { status: 'timeout', error: 'No response from TPT within timeout' };
}

// Execute Lua code in TPT and return result
async function executeLua(luaCode, timeoutMs = 5000) {
    const { id } = writeScript(luaCode);
    return waitForResult(id, timeoutMs);
}

// Take a screenshot using TPT's built-in command
function takeScreenshot(filename) {
    ensureDirs();
    const timestamp = Date.now();
    const screenshotName = filename || `screenshot_${timestamp}.png`;
    const destPath = path.join(SCREENSHOTS_DIR, screenshotName);

    // TPT saves screenshots to its current directory as screenshots/
    // We need to copy from there
    const tptScreenshotDir = path.join(TPT_DIR, 'screenshots');
    if (fs.existsSync(tptScreenshotDir)) {
        const files = fs.readdirSync(tptScreenshotDir)
            .filter(f => f.endsWith('.png'))
            .sort((a, b) => {
                const statA = fs.statSync(path.join(tptScreenshotDir, a));
                const statB = fs.statSync(path.join(tptScreenshotDir, b));
                return statB.mtimeMs - statA.mtimeMs;
            });
        if (files.length > 0) {
            const latest = path.join(tptScreenshotDir, files[0]);
            fs.copyFileSync(latest, destPath);
            return { path: destPath, filename: screenshotName };
        }
    }

    // Fallback: execute Lua to take screenshot
    return executeLua(`tpt.screenshot("${destPath.replace(/\\/g, '\\\\')}")`);
}

module.exports = {
    executeLua,
    takeScreenshot,
    writeScript,
    waitForResult,
    ensureDirs,
    MCP_DIR,
    PENDING_DIR,
    DONE_DIR,
    SCREENSHOTS_DIR
};


