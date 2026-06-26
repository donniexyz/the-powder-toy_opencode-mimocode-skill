---
name: powder-toy
description: Use when user wants to control The Powder Toy physics sandbox - includes auto-installer
---

# The Powder Toy MCP Integration

## First-time Setup

Run the installer script:

```powershell
& "$env:USERPROFILE\.mimocode\skills\powder-toy\scripts\install.ps1"
```

## Available tools

- tpt_launch: Start Powder Toy
- tpt_exec_lua: Execute arbitrary Lua code
- tpt_screenshot: Capture current state as PNG
- tpt_set_element: Place element at x,y
- tpt_get_particle: Get particle info at x,y
- tpt_sim_info: Get simulation state
- tpt_sim_control: Pause/resume/step/reset
- tpt_open_save: Open local .cps file
- tpt_browse_save: Load online save by ID
- tpt_get_elements: List all element types
- tpt_download_save: Download save from community to local disk
- tpt_upload_save: Upload local save to community
- tpt_search_saves: Search community saves
- tpt_install_script: Download and install Lua script from forums

## Queue file encoding

Queue files must be ASCII (not UTF-8):
```powershell
[System.IO.File]::WriteAllText("path\queue.txt", "script.lua`n", [System.Text.Encoding]::ASCII)
```
