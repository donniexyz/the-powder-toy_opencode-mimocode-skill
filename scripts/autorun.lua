-- autorun.lua - MCP communication bridge for The Powder Toy
-- Paths are configured by install.ps1

local ScriptDir = "%%TPT_TPTMCP%%/pending/"
local DoneDir = "%%TPT_TPTMCP%%/done/"

local function ReadFile(path)
    local f = io.open(path, "r")
    if not f then return nil end
    local content = f:read("*all")
    f:close()
    return content
end

local function WriteFile(path, content)
    local f = io.open(path, "w")
    if not f then return false end
    f:write(content)
    f:close()
    return true
end

local function ExecuteScript(filename)
    filename = filename:gsub("[^%%w%%.%%-%%_%%.]", "")
    if filename == "" then return end
    local filepath = ScriptDir .. filename
    local content = ReadFile(filepath)
    if not content then return end
    local func, err = loadstring(content)
    local result = { filename = filename }
    if func then
        local env = setmetatable({}, { __index = _G })
        setfenv(func, env)
        local success, retval = pcall(func)
        result.status = success and "ok" or "error"
        result.result = tostring(retval)
        if not success then result.error = tostring(retval) end
    else
        result.status = "error"
        result.error = "Load error: " .. tostring(err)
    end
    local resultPath = DoneDir .. filename:gsub("%.lua$", ".txt")
    WriteFile(resultPath, result.status .. "\n" .. (result.result or result.error or ""))
    os.execute('del "' .. filepath .. '" 2>nul')
end

local function PollPending()
    local manifest = ReadFile(ScriptDir .. "queue.txt")
    if not manifest or manifest == "" then return end
    local files = {}
    for line in manifest:gmatch("[^\r\n]+") do
        line = line:gsub("[^%%w%%.%%-%%_%%.]", ""):gsub("^%%s+", ""):gsub("%%s+$", "")
        if line ~= "" then table.insert(files, line) end
    end
    WriteFile(ScriptDir .. "queue.txt", "")
    for _, filename in ipairs(files) do ExecuteScript(filename) end
end

event.register(event.AFTERSIM, PollPending)
event.register(event.TICK, PollPending)
tpt.set_pause(0)
print("[TPT-MCP] Autorun loaded")
