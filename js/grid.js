// ─── Grid Module ───────────────────────────────────────────
// Draws the background grid and provides snap helpers.

const Grid = (() => {
    let subdivisionIndex = 0; // index into GRID_SUBDIVISIONS
    let gridLines = [];       // fabric objects for grid lines
    let darkMode = false;

    // Color schemes
    const LIGHT = { bg: '#ffffff', grid: '#ddd', major: '#bbb', sub: '#eee' };
    const DARK  = { bg: '#1e1e1e', grid: '#333', major: '#444', sub: '#2a2a2a' };

    function isDarkMode() { return darkMode; }

    function toggleDarkMode(canvas) {
        darkMode = !darkMode;
        canvas.backgroundColor = darkMode ? DARK.bg : LIGHT.bg;
        document.body.classList.toggle('dark-mode', darkMode);
        draw(canvas);
        return darkMode;
    }

    function setDarkMode(canvas, val) {
        darkMode = !!val;
        canvas.backgroundColor = darkMode ? DARK.bg : LIGHT.bg;
        document.body.classList.toggle('dark-mode', darkMode);
        draw(canvas);
    }

    function getSubdivision() {
        return GRID_SUBDIVISIONS[subdivisionIndex];
    }

    function getEffectiveGridSize() {
        return GRID_PX / getSubdivision();
    }

    /** Snap a coordinate to the nearest grid point */
    function snapToGrid(val) {
        const g = getEffectiveGridSize();
        return Math.round(val / g) * g;
    }

    /** Snap a point {x, y} */
    function snapPoint(x, y) {
        return { x: snapToGrid(x), y: snapToGrid(y) };
    }

    /** Draw or redraw grid lines on the canvas */
    function draw(canvas) {
        // Remove old grid lines
        gridLines.forEach(l => canvas.remove(l));
        gridLines = [];

        const zoom = canvas.getZoom() || 1;
        const vpt = canvas.viewportTransform || [1, 0, 0, 1, 0, 0];
        const panX = -vpt[4] / zoom;
        const panY = -vpt[5] / zoom;
        const w = canvas.getWidth() / zoom + panX + GRID_PX;
        const h = canvas.getHeight() / zoom + panY + GRID_PX;
        const startX = Math.floor(panX / GRID_PX) * GRID_PX;
        const startY = Math.floor(panY / GRID_PX) * GRID_PX;

        const sub = getSubdivision();
        const baseGrid = GRID_PX;
        const fineGrid = baseGrid / sub;
        const scheme = darkMode ? DARK : LIGHT;

        // Draw fine grid lines (subdivision)
        if (sub > 1) {
            for (let x = startX; x <= w; x += fineGrid) {
                if (Math.abs(x % baseGrid) < 0.01) continue; // skip major lines
                const line = new fabric.Line([x, startY, x, h], {
                    stroke: scheme.sub, strokeWidth: 0.5,
                    selectable: false, evented: false, excludeFromExport: false,
                    _isGrid: true
                });
                gridLines.push(line);
            }
            for (let y = startY; y <= h; y += fineGrid) {
                if (Math.abs(y % baseGrid) < 0.01) continue;
                const line = new fabric.Line([startX, y, w, y], {
                    stroke: scheme.sub, strokeWidth: 0.5,
                    selectable: false, evented: false, excludeFromExport: false,
                    _isGrid: true
                });
                gridLines.push(line);
            }
        }

        // Draw major grid lines
        for (let x = startX; x <= w; x += baseGrid) {
            const isMajor5 = (Math.abs(x % (baseGrid * 5)) < 0.01);
            const line = new fabric.Line([x, startY, x, h], {
                stroke: isMajor5 ? scheme.major : scheme.grid,
                strokeWidth: isMajor5 ? 1 : 0.5,
                selectable: false, evented: false, excludeFromExport: false,
                _isGrid: true
            });
            gridLines.push(line);
        }
        for (let y = startY; y <= h; y += baseGrid) {
            const isMajor5 = (Math.abs(y % (baseGrid * 5)) < 0.01);
            const line = new fabric.Line([startX, y, w, y], {
                stroke: isMajor5 ? scheme.major : scheme.grid,
                strokeWidth: isMajor5 ? 1 : 0.5,
                selectable: false, evented: false, excludeFromExport: false,
                _isGrid: true
            });
            gridLines.push(line);
        }

        // Add all grid lines to canvas and send to back
        gridLines.forEach(l => {
            canvas.add(l);
            canvas.sendToBack(l);
        });
        canvas.requestRenderAll();
    }

    /** Cycle subdivision factor */
    function cycleSubdivision(canvas) {
        subdivisionIndex = (subdivisionIndex + 1) % GRID_SUBDIVISIONS.length;
        draw(canvas);
        return getSubdivision();
    }

    /** Hide grid lines (for export) */
    function hide() {
        gridLines.forEach(l => l.set('visible', false));
    }

    /** Show grid lines */
    function show() {
        gridLines.forEach(l => l.set('visible', true));
    }

    /** Check if an object is a grid line */
    function isGridObject(obj) {
        return obj && obj._isGrid === true;
    }

    return {
        draw,
        snapToGrid,
        snapPoint,
        getSubdivision,
        getEffectiveGridSize,
        cycleSubdivision,
        hide,
        show,
        isGridObject,
        isDarkMode,
        toggleDarkMode,
        setDarkMode,
    };
})();
