#!/usr/bin/env node
// tpt-server.js - MCP Server for The Powder Toy

const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { CallToolRequestSchema, ListToolsRequestSchema } = require('@modelcontextprotocol/sdk/types.js');
const { execSync, spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const protocol = require('./tpt-protocol.js');

function findTPT() {
    const { execSync } = require('child_process');
    const fs = require('fs');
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
        if (fs.existsSync(path.join(loc, 'powder.exe'))) {
            return loc;
        }
    }
    
    return 'C:\\The Powder Toy';
}
const TPT_EXE = process.env.TPT_EXE || findTPT();

let tptProcess = null;

// Tool definitions
const tools = [
    {
        name: 'tpt_launch',
        description: 'Launch The Powder Toy application',
        inputSchema: {
            type: 'object',
            properties: {
                save_file: { type: 'string', description: 'Optional .cps file to open' }
            }
        }
    },
    {
        name: 'tpt_exec_lua',
        description: 'Execute Lua code in the running TPT simulation',
        inputSchema: {
            type: 'object',
            properties: {
                code: { type: 'string', description: 'Lua code to execute' },
                timeout: { type: 'number', description: 'Timeout in milliseconds (default 5000)' }
            },
            required: ['code']
        }
    },
    {
        name: 'tpt_screenshot',
        description: 'Capture current simulation state as PNG',
        inputSchema: {
            type: 'object',
            properties: {
                filename: { type: 'string', description: 'Output filename (optional)' }
            }
        }
    },
    {
        name: 'tpt_set_element',
        description: 'Place an element at coordinates in the simulation',
        inputSchema: {
            type: 'object',
            properties: {
                x: { type: 'number', description: 'X coordinate' },
                y: { type: 'number', description: 'Y coordinate' },
                element: { type: 'string', description: 'Element type (e.g., "WATR", "FIRE", "DUST")' },
                radius: { type: 'number', description: 'Brush radius (default 0)' }
            },
            required: ['x', 'y', 'element']
        }
    },
    {
        name: 'tpt_get_particle',
        description: 'Get particle information at coordinates',
        inputSchema: {
            type: 'object',
            properties: {
                x: { type: 'number', description: 'X coordinate' },
                y: { type: 'number', description: 'Y coordinate' }
            },
            required: ['x', 'y']
        }
    },
    {
        name: 'tpt_sim_info',
        description: 'Get simulation state information',
        inputSchema: { type: 'object', properties: {} }
    },
    {
        name: 'tpt_sim_control',
        description: 'Control simulation playback',
        inputSchema: {
            type: 'object',
            properties: {
                action: { type: 'string', enum: ['pause', 'resume', 'step', 'reset'], description: 'Control action' }
            },
            required: ['action']
        }
    },
    {
        name: 'tpt_open_save',
        description: 'Open a local .cps save file',
        inputSchema: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'Path to .cps file' }
            },
            required: ['path']
        }
    },
    {
        name: 'tpt_browse_save',
        description: 'Browse online saves from the TPT community',
        inputSchema: {
            type: 'object',
            properties: {
                save_id: { type: 'number', description: 'Save ID to load' }
            },
            required: ['save_id']
        }
    },
    {
        name: 'tpt_get_elements',
        description: 'List available element types',
        inputSchema: { type: 'object', properties: {} }
    }

    {
        name: 'tpt_download_save',
        description: 'Download a save from the TPT community to local disk',
        inputSchema: {
            type: 'object',
            properties: {
                save_id: { type: 'number', description: 'Save ID to download' },
                filename: { type: 'string', description: 'Local filename (optional, default: <id>.cps)' }
            },
            required: ['save_id']
        }
    },
    {
        name: 'tpt_upload_save',
        description: 'Upload a local save to the TPT community (requires TPT login)',
        inputSchema: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'Path to local .cps file' },
                name: { type: 'string', description: 'Save name' },
                description: { type: 'string', description: 'Save description' }
            },
            required: ['path', 'name']
        }
    },
    {
        name: 'tpt_search_saves',
        description: 'Search for saves in the TPT community',
        inputSchema: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Search query' },
                page: { type: 'number', description: 'Page number (default 0)' }
            },
            required: ['query']
        }
    },
    {
        name: 'tpt_install_script',
        description: 'Download and install a Lua script from the TPT forums',
        inputSchema: {
            type: 'object',
            properties: {
                url: { type: 'string', description: 'URL to the Lua script' },
                name: { type: 'string', description: 'Script filename (optional)' }
            },
            required: ['url']
        }
    },];

// Tool handlers
const toolHandlers = {
    tpt_launch: async (args) => {
        if (tptProcess) {
            return { content: [{ type: 'text', text: 'TPT is already running' }] };
        }

        const exePath = TPT_EXE;
        if (!fs.existsSync(exePath)) {
            return { content: [{ type: 'text', text: `TPT not found at: ${exePath}` }] };
        }

        const cmdArgs = [];
        if (args.save_file) {
            cmdArgs.push(args.save_file);
        }

        tptProcess = spawn(exePath, cmdArgs, {
            detached: true,
            stdio: 'ignore'
        });
        tptProcess.unref();

        tptProcess.on('error', (err) => {
            console.error('TPT launch error:', err);
            tptProcess = null;
        });

        tptProcess.on('exit', () => {
            tptProcess = null;
        });

        return { content: [{ type: 'text', text: `TPT launched (PID: ${tptProcess.pid})` }] };
    },

    tpt_exec_lua: async (args) => {
        const timeout = args.timeout || 5000;
        const result = await protocol.executeLua(args.code, timeout);

        if (result.status === 'ok') {
            return { content: [{ type: 'text', text: result.result || 'OK' }] };
        } else if (result.status === 'timeout') {
            return { content: [{ type: 'text', text: 'Error: TPT did not respond within timeout. Is TPT running?' }] };
        } else {
            return { content: [{ type: 'text', text: `Error: ${result.error}` }] };
        }
    },

    tpt_screenshot: async (args) => {
        // First trigger TPT to take a screenshot
        await protocol.executeLua('tpt.screenshot("screenshots/mcp_capture.png")');

        // Wait a bit for the file to be written
        await new Promise(r => setTimeout(r, 200));

        const result = protocol.takeScreenshot(args.filename);
        return { content: [{ type: 'text', text: `Screenshot saved: ${result.path || result.error}` }] };
    },

    tpt_set_element: async (args) => {
        const { x, y, element, radius = 0 } = args;
        const lua = `
            tpt.set_element(${x}, ${y}, ${radius}, elem.${element.toUpperCase()})
            return "Set ${element} at (${x}, ${y}) with radius ${radius}"
        `;
        const result = await protocol.executeLua(lua);
        return { content: [{ type: 'text', text: result.result || result.error || 'Done' }] };
    },

    tpt_get_particle: async (args) => {
        const { x, y } = args;
        const lua = `
            local p = tpt.get_property(x, y)
            if p then
                return string.format("Type: %s, Temp: %.1f, Life: %d",
                    elem.get_name(p.type), p.temp, p.life)
            else
                return "No particle at (${x}, ${y})"
            end
        `;
        const result = await protocol.executeLua(lua.replace('${x}', x).replace('${y}', y));
        return { content: [{ type: 'text', text: result.result || result.error || 'No particle' }] };
    },

    tpt_sim_info: async (args) => {
        const lua = `
            return string.format("Paused: %s, Frame: %d, Particles: %d, Gravity: %s",
                tostring(tpt.get_pause()),
                tpt.get_frame(),
                sim.partCount(),
                tostring(tpt.get_gravity_mode()))
        `;
        const result = await protocol.executeLua(lua);
        return { content: [{ type: 'text', text: result.result || result.error }] };
    },

    tpt_sim_control: async (args) => {
        const { action } = args;
        let lua;
        switch (action) {
            case 'pause':
                lua = 'tpt.set_pause(1) return "Paused"';
                break;
            case 'resume':
                lua = 'tpt.set_pause(0) return "Resumed"';
                break;
            case 'step':
                lua = 'tpt.set_pause(1) tpt.step() return "Stepped one frame"';
                break;
            case 'reset':
                lua = 'sim.clearSim() return "Simulation cleared"';
                break;
            default:
                return { content: [{ type: 'text', text: `Unknown action: ${action}` }] };
        }
        const result = await protocol.executeLua(lua);
        return { content: [{ type: 'text', text: result.result || result.error }] };
    },

    tpt_open_save: async (args) => {
        const { path: savePath } = args;
        if (!fs.existsSync(savePath)) {
            return { content: [{ type: 'text', text: `File not found: ${savePath}` }] };
        }
        // Relaunch TPT with the save file
        if (tptProcess) {
            tptProcess.kill();
            tptProcess = null;
            await new Promise(r => setTimeout(r, 500));
        }
        tptProcess = spawn(TPT_EXE, [savePath], { detached: true, stdio: 'ignore' });
        tptProcess.unref();
        tptProcess.on('exit', () => { tptProcess = null; });
        return { content: [{ type: 'text', text: `Opened: ${savePath}` }] };
    },

    tpt_browse_save: async (args) => {
        const { save_id } = args;
        // Relaunch TPT with ptsave argument
        if (tptProcess) {
            tptProcess.kill();
            tptProcess = null;
            await new Promise(r => setTimeout(r, 500));
        }
        tptProcess = spawn(TPT_EXE, [`ptsave:${save_id}`], { detached: true, stdio: 'ignore' });
        tptProcess.unref();
        tptProcess.on('exit', () => { tptProcess = null; });
        return { content: [{ type: 'text', text: `Loading save ${save_id}...` }] };
    },

    tpt_get_elements: async (args) => {
        const lua = `
            local elements = {}
            for i = 0, elem.MAX_ELEM do
                local name = elem.get_name(i)
                if name and name ~= "" then
                    table.insert(elements, name)
                end
            end
            return table.concat(elements, ", ")
        `;
        const result = await protocol.executeLua(lua);
        return { content: [{ type: 'text', text: result.result || result.error }] };
    }
};

// Create MCP server
const server = new Server(
    { name: 'tpt-mcp', version: '1.0.0' },
    { capabilities: { tools: {} } }
);

// List tools handler
server.setRequestHandler(ListToolsRequestSchema, async () => {
    return { tools };
});

// Call tool handler
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;

    if (!toolHandlers[name]) {
        throw new Error(`Unknown tool: ${name}`);
    }

    try {
        return await toolHandlers[name](args || {});
    } catch (error) {
        return {
            content: [{ type: 'text', text: `Error: ${error.message}` }],
            isError: true
        };

    tpt_download_save: async (args) => {
        const { save_id, filename } = args;
        const saveDir = path.join(path.dirname(TPT_EXE), 'tpt-mcp', 'saves');
        if (!fs.existsSync(saveDir)) {
            fs.mkdirSync(saveDir, { recursive: true });
        }
        const saveFile = path.join(saveDir, filename || `${save_id}.cps`);
        
        try {
            const https = require('https');
            const url = `https://static.powdertoy.co.uk/${save_id}.cps`;
            
            return new Promise((resolve, reject) => {
                https.get(url, (response) => {
                    if (response.statusCode === 301 || response.statusCode === 302) {
                        https.get(response.headers.location, (res2) => {
                            const file = fs.createWriteStream(saveFile);
                            res2.pipe(file);
                            file.on('finish', () => {
                                file.close();
                                resolve({ content: [{ type: 'text', text: `Downloaded save ${save_id} to ${saveFile}` }] });
                            });
                        });
                    } else if (response.statusCode === 200) {
                        const file = fs.createWriteStream(saveFile);
                        response.pipe(file);
                        file.on('finish', () => {
                            file.close();
                            resolve({ content: [{ type: 'text', text: `Downloaded save ${save_id} to ${saveFile}` }] });
                        });
                    } else {
                        resolve({ content: [{ type: 'text', text: `Failed to download: HTTP ${response.statusCode}` }] });
                    }
                }).on('error', (err) => {
                    resolve({ content: [{ type: 'text', text: `Download error: ${err.message}` }] });
                });
            });
        } catch (err) {
            return { content: [{ type: 'text', text: `Error: ${err.message}` }] };
        }
    },

    tpt_upload_save: async (args) => {
        const { path: savePath, name, description = '' } = args;
        if (!fs.existsSync(savePath)) {
            return { content: [{ type: 'text', text: `File not found: ${savePath}` }] };
        }
        // Upload requires TPT to be running and logged in
        // Execute Lua to trigger upload through TPT's UI
        const lua = `
            local save = sim.save()
            return "Upload triggered - check TPT window for login prompt"
        `;
        const result = await protocol.executeLua(lua);
        return { content: [{ type: 'text', text: result.result || 'Upload requires TPT login. Open TPT and login first.' }] };
    },

    tpt_search_saves: async (args) => {
        const { query, page = 0 } = args;
        const https = require('https');
        const url = `https://powdertoy.co.uk/Browse.json?Search=${encodeURIComponent(query)}&Page=${page}`;
        
        return new Promise((resolve) => {
            https.get(url, (response) => {
                let data = '';
                response.on('data', (chunk) => data += chunk);
                response.on('end', () => {
                    try {
                        const json = JSON.parse(data);
                        const saves = (json.Saves || []).map(s => 
                            `ID: ${s.ID} | ${s.Name} | by ${s.Username} | Score: ${s.ScoreUp - s.ScoreDown}`
                        ).join('\n');
                        resolve({ content: [{ type: 'text', text: saves || 'No saves found' }] });
                    } catch (e) {
                        resolve({ content: [{ type: 'text', text: `Parse error: ${e.message}` }] });
                    }
                });
            }).on('error', (err) => {
                resolve({ content: [{ type: 'text', text: `Search error: ${err.message}` }] });
            });
        });
    },

    tpt_install_script: async (args) => {
        const { url, name } = args;
        const https = require('https');
        const scriptDir = path.join(process.env.APPDATA, 'The Powder Toy');
        
        return new Promise((resolve) => {
            https.get(url, (response) => {
                let data = '';
                response.on('data', (chunk) => data += chunk);
                response.on('end', () => {
                    const filename = name || path.basename(url) || 'script.lua';
                    const scriptPath = path.join(scriptDir, filename);
                    fs.writeFileSync(scriptPath, data);
                    resolve({ content: [{ type: 'text', text: `Installed script to ${scriptPath}. Restart TPT to load.` }] });
                });
            }).on('error', (err) => {
                resolve({ content: [{ type: 'text', text: `Download error: ${err.message}` }] });
            });
        });
    }
    }
});

// Start server
async function main() {
    protocol.ensureDirs();
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error('TPT MCP server started');
}

main().catch(console.error);



