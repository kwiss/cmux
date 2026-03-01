// cmux File Explorer - Tree View Web App
// Communicates with Swift via webkit messageHandlers
// Icons: Lucide (ISC) - https://lucide.dev

(function () {
    "use strict";

    // ── State ──────────────────────────────────────────────────────────
    const state = {
        rootPath: "",
        entries: new Map(), // path -> { name, isDir, children: [...], expanded }
        selectedPath: null,
        filterText: "",
    };

    // ── DOM References ─────────────────────────────────────────────────
    const treeContainer = document.getElementById("tree-container");
    const searchInput = document.getElementById("search-input");
    const contextMenu = document.getElementById("context-menu");

    // ── Lucide Icon Mapping ─────────────────────────────────────────────
    // Maps file extensions to Lucide SVG filenames in icons/ directory
    const EXT_TO_ICON = {
        // JavaScript / TypeScript
        js: "file-code", mjs: "file-code", cjs: "file-code",
        ts: "file-code", mts: "file-code", cts: "file-code",
        jsx: "atom", tsx: "atom",
        // Web
        html: "globe", htm: "globe",
        css: "layout", scss: "layout", sass: "layout", less: "layout",
        svg: "pen-tool",
        // Data / Config
        json: "braces", jsonc: "braces", json5: "braces",
        yaml: "file-cog", yml: "file-cog",
        toml: "file-cog",
        xml: "brackets", plist: "brackets",
        // Markdown / Text
        md: "hash", mdx: "hash", markdown: "hash",
        txt: "file-text", rtf: "file-text", text: "file-text",
        // Shell
        sh: "terminal", bash: "terminal", zsh: "terminal", fish: "terminal",
        // Systems
        c: "code", h: "code",
        cpp: "code", cc: "code", cxx: "code", hpp: "code", hh: "code",
        swift: "flame",
        rs: "hexagon",
        go: "code",
        zig: "zap",
        // JVM
        java: "coffee", jar: "coffee",
        kt: "code", kts: "code",
        scala: "code", sc: "code",
        // Scripting
        py: "file-code", pyw: "file-code", pyi: "file-code",
        rb: "gem", rake: "gem", gemspec: "gem",
        lua: "code",
        r: "code", R: "code",
        pl: "code", pm: "code",
        php: "code",
        dart: "code",
        // Frameworks
        vue: "code",
        svelte: "code",
        // Build / Config
        lock: "file-lock",
        // Media
        png: "image", jpg: "image", jpeg: "image", gif: "image",
        webp: "image", ico: "image", bmp: "image", tiff: "image",
        mp3: "music", wav: "music", ogg: "music", flac: "music", aac: "music",
        mp4: "video", mov: "video", avi: "video", mkv: "video", webm: "video",
        // Fonts
        ttf: "type", otf: "type", woff: "type", woff2: "type",
        // Documents
        pdf: "file-text",
        // Archives
        zip: "archive", tar: "archive", gz: "archive", rar: "archive", "7z": "archive",
        bz2: "archive", xz: "archive",
        // Database
        sql: "database", sqlite: "database", db: "database",
        // GraphQL
        graphql: "hexagon", gql: "hexagon",
        // Misc
        log: "logs",
        env: "shield",
        cfg: "settings", ini: "settings", conf: "settings",
        cmake: "cog",
        editorconfig: "settings",
    };

    // Special full-filename matches (case-insensitive)
    const FILENAME_TO_ICON = {
        dockerfile: "box",
        "docker-compose.yml": "box",
        "docker-compose.yaml": "box",
        makefile: "cog",
        cmakelists: "cog",
        "package.json": "package",
        "package-lock.json": "package",
        license: "scroll",
        "license.md": "scroll",
        "license.txt": "scroll",
        "readme.md": "book-open",
        "readme.txt": "book-open",
        readme: "book-open",
        ".gitignore": "git-branch",
        ".gitmodules": "git-branch",
        ".gitattributes": "git-branch",
        "todo.md": "file-check",
        "todo.txt": "file-check",
        todo: "file-check",
    };

    function getIconSrc(name, isDir, expanded) {
        if (isDir) {
            return "icons/" + (expanded ? "folder-open" : "folder") + ".svg";
        }
        const lower = name.toLowerCase();
        // Check exact filename first
        const filenameIcon = FILENAME_TO_ICON[lower];
        if (filenameIcon) return "icons/" + filenameIcon + ".svg";
        // Strip leading dot for dotfiles like .editorconfig
        const baseName = lower.startsWith(".") ? lower.substring(1) : lower;
        const filenameIcon2 = FILENAME_TO_ICON[baseName];
        if (filenameIcon2) return "icons/" + filenameIcon2 + ".svg";
        // Check extension
        const dotIdx = lower.lastIndexOf(".");
        if (dotIdx > 0) {
            const ext = lower.substring(dotIdx + 1);
            const extIcon = EXT_TO_ICON[ext];
            if (extIcon) return "icons/" + extIcon + ".svg";
        }
        // Default
        return "icons/file.svg";
    }

    // ── Swift Bridge ───────────────────────────────────────────────────
    function postToSwift(action, payload) {
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.fileExplorer) {
            window.webkit.messageHandlers.fileExplorer.postMessage({ action, payload });
        }
    }

    // ── Entry Management ───────────────────────────────────────────────
    function getEntry(path) {
        return state.entries.get(path);
    }

    function setEntry(path, entry) {
        state.entries.set(path, entry);
    }

    function sortEntries(entries) {
        return entries.sort((a, b) => {
            // Directories first, then alphabetical
            if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
            return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
        });
    }

    // ── Tree Rendering ─────────────────────────────────────────────────
    function render() {
        const rootEntry = getEntry(state.rootPath);
        if (!rootEntry || !rootEntry.children) {
            treeContainer.innerHTML = '<div class="empty-state">No files loaded</div>';
            return;
        }

        const fragment = document.createDocumentFragment();
        const filter = state.filterText.toLowerCase();

        renderChildren(rootEntry.children, 0, fragment, filter);

        if (fragment.childElementCount === 0 && filter) {
            const empty = document.createElement("div");
            empty.className = "empty-state";
            empty.textContent = "No matching files";
            fragment.appendChild(empty);
        }

        treeContainer.innerHTML = "";
        treeContainer.appendChild(fragment);
    }

    function renderChildren(children, depth, container, filter) {
        for (const childPath of children) {
            const entry = getEntry(childPath);
            if (!entry) continue;

            // Filter logic: show if name matches or any descendant matches
            if (filter) {
                if (!matchesFilter(entry, childPath, filter)) continue;
            }

            const item = createTreeItem(entry, childPath, depth);
            container.appendChild(item);

            if (entry.isDir && entry.expanded && entry.children) {
                renderChildren(entry.children, depth + 1, container, filter);
            }
        }
    }

    function matchesFilter(entry, path, filter) {
        if (entry.name.toLowerCase().includes(filter)) return true;
        if (entry.isDir && entry.children) {
            for (const childPath of entry.children) {
                const child = getEntry(childPath);
                if (child && matchesFilter(child, childPath, filter)) return true;
            }
        }
        return false;
    }

    function createTreeItem(entry, path, depth) {
        const item = document.createElement("div");
        item.className = "tree-item";
        if (path === state.selectedPath) {
            item.classList.add("selected");
        }
        item.dataset.path = path;

        // Indent
        const indent = document.createElement("span");
        indent.className = "indent";
        indent.style.width = (depth * 16 + 4) + "px";
        item.appendChild(indent);

        // Chevron
        const chevron = document.createElement("span");
        chevron.className = "chevron";
        if (entry.isDir) {
            chevron.textContent = "\u25B6";
            if (entry.expanded) chevron.classList.add("expanded");
        } else {
            chevron.classList.add("hidden");
        }
        item.appendChild(chevron);

        // Icon (Lucide outline SVG)
        const icon = document.createElement("span");
        icon.className = "icon";
        const img = document.createElement("img");
        img.src = getIconSrc(entry.name, entry.isDir, entry.expanded);
        img.draggable = false;
        icon.appendChild(img);
        item.appendChild(icon);

        // Name
        const nameEl = document.createElement("span");
        nameEl.className = "name";
        if (entry.name.startsWith(".")) {
            nameEl.classList.add("dimmed");
        }

        // Highlight filter match
        if (state.filterText) {
            nameEl.innerHTML = highlightMatch(entry.name, state.filterText);
        } else {
            nameEl.textContent = entry.name;
        }
        item.appendChild(nameEl);

        // Events
        item.addEventListener("click", (e) => {
            e.stopPropagation();
            selectItem(path);
            if (entry.isDir) {
                toggleExpand(path);
            }
        });

        item.addEventListener("dblclick", (e) => {
            e.stopPropagation();
            if (!entry.isDir) {
                postToSwift("openFile", { path });
            }
        });

        item.addEventListener("contextmenu", (e) => {
            e.preventDefault();
            e.stopPropagation();
            selectItem(path);
            showContextMenu(e.clientX, e.clientY, entry, path);
        });

        return item;
    }

    function highlightMatch(name, filter) {
        const lower = name.toLowerCase();
        const filterLower = filter.toLowerCase();
        const idx = lower.indexOf(filterLower);
        if (idx === -1) return escapeHtml(name);
        const before = escapeHtml(name.substring(0, idx));
        const match = escapeHtml(name.substring(idx, idx + filter.length));
        const after = escapeHtml(name.substring(idx + filter.length));
        return before + '<span class="name-highlight">' + match + "</span>" + after;
    }

    function escapeHtml(str) {
        const div = document.createElement("div");
        div.textContent = str;
        return div.innerHTML;
    }

    // ── Selection ──────────────────────────────────────────────────────
    function selectItem(path) {
        state.selectedPath = path;
        document.querySelectorAll(".tree-item.selected").forEach((el) => el.classList.remove("selected"));
        const el = document.querySelector('.tree-item[data-path="' + CSS.escape(path) + '"]');
        if (el) el.classList.add("selected");
    }

    // ── Expand / Collapse ──────────────────────────────────────────────
    function toggleExpand(path) {
        const entry = getEntry(path);
        if (!entry || !entry.isDir) return;

        if (entry.expanded) {
            entry.expanded = false;
            render();
        } else {
            entry.expanded = true;
            if (!entry.children) {
                // Lazy load
                postToSwift("requestChildren", { path });
            } else {
                render();
            }
        }
    }

    function collapseAll() {
        for (const [, entry] of state.entries) {
            if (entry.isDir) entry.expanded = false;
        }
        render();
    }

    function expandToPath(targetPath) {
        // Expand all ancestor directories leading to targetPath
        const parts = targetPath.split("/");
        let current = "";
        for (let i = 0; i < parts.length - 1; i++) {
            current += (i === 0 && parts[0] === "" ? "/" : (i > 1 ? "/" : "") + parts[i]);
            if (i === 0 && parts[0] === "") continue;
            const normalizedPath = parts.slice(0, i + 1).join("/") || "/";
            const entry = getEntry(normalizedPath);
            if (entry && entry.isDir) {
                entry.expanded = true;
                if (!entry.children) {
                    postToSwift("requestChildren", { path: normalizedPath });
                }
            }
        }
    }

    // ── Context Menu ───────────────────────────────────────────────────
    function showContextMenu(x, y, entry, path) {
        const items = [];

        if (!entry.isDir) {
            items.push({ label: "Open in Editor", action: () => postToSwift("openFile", { path }) });
        }
        items.push({ label: "Open in Terminal", action: () => postToSwift("openInTerminal", { path: entry.isDir ? path : dirname(path) }) });
        items.push({ separator: true });
        items.push({ label: "Reveal in Finder", action: () => postToSwift("revealInFinder", { path }) });
        items.push({ label: "Copy Path", action: () => postToSwift("copyPath", { path }) });
        items.push({ label: "Copy Relative Path", action: () => postToSwift("copyPath", { path: relativePath(path) }) });
        items.push({ separator: true });
        if (entry.isDir) {
            items.push({ label: "New File...", action: () => postToSwift("createFile", { path }) });
            items.push({ label: "New Folder...", action: () => postToSwift("createDirectory", { path }) });
            items.push({ separator: true });
        }
        items.push({ label: "Rename...", action: () => startRename(path) });
        items.push({ label: "Delete", action: () => postToSwift("delete", { path }) });

        contextMenu.innerHTML = "";
        for (const item of items) {
            if (item.separator) {
                const sep = document.createElement("div");
                sep.className = "context-menu-separator";
                contextMenu.appendChild(sep);
            } else {
                const menuItem = document.createElement("div");
                menuItem.className = "context-menu-item";
                menuItem.textContent = item.label;
                menuItem.addEventListener("click", (e) => {
                    e.stopPropagation();
                    hideContextMenu();
                    item.action();
                });
                contextMenu.appendChild(menuItem);
            }
        }

        // Position
        contextMenu.classList.remove("hidden");
        const rect = contextMenu.getBoundingClientRect();
        const maxX = window.innerWidth - rect.width - 4;
        const maxY = window.innerHeight - rect.height - 4;
        contextMenu.style.left = Math.min(x, maxX) + "px";
        contextMenu.style.top = Math.min(y, maxY) + "px";
    }

    function hideContextMenu() {
        contextMenu.classList.add("hidden");
    }

    // ── Rename ─────────────────────────────────────────────────────────
    function startRename(path) {
        const entry = getEntry(path);
        if (!entry) return;

        const el = document.querySelector('.tree-item[data-path="' + CSS.escape(path) + '"]');
        if (!el) return;

        const nameEl = el.querySelector(".name");
        const oldName = entry.name;

        const input = document.createElement("input");
        input.type = "text";
        input.className = "rename-input";
        input.value = oldName;

        nameEl.textContent = "";
        nameEl.appendChild(input);
        input.focus();
        // Select name without extension for files
        if (!entry.isDir) {
            const dotIdx = oldName.lastIndexOf(".");
            if (dotIdx > 0) {
                input.setSelectionRange(0, dotIdx);
            } else {
                input.select();
            }
        } else {
            input.select();
        }

        function commitRename() {
            const newName = input.value.trim();
            if (newName && newName !== oldName) {
                const parentPath = dirname(path);
                const newPath = parentPath === "/" ? "/" + newName : parentPath + "/" + newName;
                postToSwift("rename", { oldPath: path, newPath });
            }
            nameEl.textContent = entry.name;
            input.remove();
        }

        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                commitRename();
            } else if (e.key === "Escape") {
                e.preventDefault();
                nameEl.textContent = entry.name;
                input.remove();
            }
            e.stopPropagation();
        });
        input.addEventListener("blur", commitRename);
    }

    // ── Utility ────────────────────────────────────────────────────────
    function dirname(path) {
        const idx = path.lastIndexOf("/");
        if (idx <= 0) return "/";
        return path.substring(0, idx);
    }

    function relativePath(path) {
        if (state.rootPath && path.startsWith(state.rootPath)) {
            const rel = path.substring(state.rootPath.length);
            return rel.startsWith("/") ? rel.substring(1) : rel;
        }
        return path;
    }

    // ── Swift → JS API ─────────────────────────────────────────────────
    window.fileExplorer = {
        handleMessage(msg) {
            switch (msg.action) {
                case "setRootDirectory":
                    setRootDirectory(msg.path, msg.entries);
                    break;
                case "updateDirectory":
                    updateDirectory(msg.path, msg.entries);
                    break;
                case "setTheme":
                    applyTheme(msg.colors);
                    break;
                case "setSelection":
                    setSelection(msg.path);
                    break;
            }
        },
    };

    function setRootDirectory(rootPath, entries) {
        state.rootPath = rootPath;
        state.entries.clear();
        state.selectedPath = null;

        // Create root entry
        const rootEntry = {
            name: rootPath.split("/").filter(Boolean).pop() || "/",
            isDir: true,
            expanded: true,
            children: [],
        };

        const sortedEntries = sortEntries(entries.map((e) => ({ ...e })));
        for (const e of sortedEntries) {
            const childPath = rootPath === "/" ? "/" + e.name : rootPath + "/" + e.name;
            setEntry(childPath, {
                name: e.name,
                isDir: e.isDir,
                expanded: false,
                children: e.isDir ? null : undefined, // null = not yet loaded
            });
            rootEntry.children.push(childPath);
        }

        setEntry(rootPath, rootEntry);
        render();
    }

    function updateDirectory(dirPath, entries) {
        const dirEntry = getEntry(dirPath);
        if (!dirEntry) return;

        // Remove old children entries that no longer exist
        const newNames = new Set(entries.map((e) => e.name));
        if (dirEntry.children) {
            for (const oldChildPath of dirEntry.children) {
                const oldEntry = getEntry(oldChildPath);
                if (oldEntry && !newNames.has(oldEntry.name)) {
                    removeEntryRecursive(oldChildPath);
                }
            }
        }

        const sortedEntries = sortEntries(entries.map((e) => ({ ...e })));
        const newChildren = [];

        for (const e of sortedEntries) {
            const childPath = dirPath === "/" ? "/" + e.name : dirPath + "/" + e.name;
            const existing = getEntry(childPath);
            if (existing) {
                // Preserve expansion state
                existing.name = e.name;
                existing.isDir = e.isDir;
            } else {
                setEntry(childPath, {
                    name: e.name,
                    isDir: e.isDir,
                    expanded: false,
                    children: e.isDir ? null : undefined,
                });
            }
            newChildren.push(childPath);
        }

        dirEntry.children = newChildren;
        render();
    }

    function removeEntryRecursive(path) {
        const entry = getEntry(path);
        if (entry && entry.children) {
            for (const childPath of entry.children) {
                removeEntryRecursive(childPath);
            }
        }
        state.entries.delete(path);
    }

    function setSelection(path) {
        if (path) {
            expandToPath(path);
            state.selectedPath = path;
        }
        render();
        // Scroll selected into view
        requestAnimationFrame(() => {
            const el = document.querySelector('.tree-item[data-path="' + CSS.escape(path) + '"]');
            if (el) el.scrollIntoView({ block: "nearest" });
        });
    }

    function applyTheme(colors) {
        const root = document.documentElement;
        if (colors.bg) root.style.setProperty("--bg", colors.bg);
        if (colors.fg) root.style.setProperty("--fg", colors.fg);
        if (colors.fgDim) root.style.setProperty("--fg-dim", colors.fgDim);
        if (colors.accent) root.style.setProperty("--accent", colors.accent);
        if (colors.hoverBg) root.style.setProperty("--hover-bg", colors.hoverBg);
        if (colors.selectedBg) root.style.setProperty("--selected-bg", colors.selectedBg);
        if (colors.border) root.style.setProperty("--border", colors.border);
        if (colors.contextBg) root.style.setProperty("--context-bg", colors.contextBg);
        if (colors.contextHover) root.style.setProperty("--context-hover", colors.contextHover);
    }

    // ── Event Listeners ────────────────────────────────────────────────
    document.addEventListener("click", () => hideContextMenu());
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") hideContextMenu();
    });

    searchInput.addEventListener("input", () => {
        state.filterText = searchInput.value;
        // Auto-expand all directories when filtering
        if (state.filterText) {
            for (const [, entry] of state.entries) {
                if (entry.isDir && entry.children) {
                    entry.expanded = true;
                }
            }
        }
        render();
    });

    // Keyboard navigation
    treeContainer.addEventListener("keydown", (e) => {
        if (!state.selectedPath) return;
        const items = Array.from(document.querySelectorAll(".tree-item"));
        const currentIdx = items.findIndex((el) => el.dataset.path === state.selectedPath);

        switch (e.key) {
            case "ArrowDown":
                e.preventDefault();
                if (currentIdx < items.length - 1) {
                    selectItem(items[currentIdx + 1].dataset.path);
                    items[currentIdx + 1].scrollIntoView({ block: "nearest" });
                }
                break;
            case "ArrowUp":
                e.preventDefault();
                if (currentIdx > 0) {
                    selectItem(items[currentIdx - 1].dataset.path);
                    items[currentIdx - 1].scrollIntoView({ block: "nearest" });
                }
                break;
            case "ArrowRight": {
                e.preventDefault();
                const entry = getEntry(state.selectedPath);
                if (entry && entry.isDir && !entry.expanded) {
                    toggleExpand(state.selectedPath);
                }
                break;
            }
            case "ArrowLeft": {
                e.preventDefault();
                const entry = getEntry(state.selectedPath);
                if (entry && entry.isDir && entry.expanded) {
                    entry.expanded = false;
                    render();
                } else {
                    // Go to parent
                    const parent = dirname(state.selectedPath);
                    if (parent !== state.selectedPath) {
                        selectItem(parent);
                    }
                }
                break;
            }
            case "Enter": {
                e.preventDefault();
                const entry = getEntry(state.selectedPath);
                if (entry) {
                    if (entry.isDir) {
                        toggleExpand(state.selectedPath);
                    } else {
                        postToSwift("openFile", { path: state.selectedPath });
                    }
                }
                break;
            }
        }
    });
})();
