// ─── Wires Module ──────────────────────────────────────────
// Wire drawing, editing, orthogonal routing, kinks.
// Wires store pin connection info and update when components move.

const Wires = (() => {
    let isDrawing = false;
    let currentPoints = [];       // array of {x, y} snapped points
    let currentConnections = [];  // connection info per point: null or {componentId, pinIndex}
    let previewLine = null;       // temp fabric line showing next segment
    let flipBend = false;         // flip L-shaped bend direction
    let activeWire = null;        // currently selected wire for editing
    let handles = [];             // edit handles on selected wire
    let midpointHandles = [];     // midpoint insert handles
    let wireStrokeWidth = WIRE_STROKE_WIDTH; // current drawing thickness

    function init(canvas) {
        // Nothing to init globally; activation handled by app.js
    }

    function getStrokeWidth() { return wireStrokeWidth; }
    function setStrokeWidth(w) {
        wireStrokeWidth = Math.max(WIRE_MIN_STROKE, Math.min(WIRE_MAX_STROKE, w));
    }

    /** Start wire drawing mode */
    function startDrawing(canvas) {
        isDrawing = true;
        currentPoints = [];
        currentConnections = [];
        flipBend = false;
        _clearPreview(canvas);
    }

    /** Stop wire drawing mode */
    function stopDrawing(canvas) {
        if (currentPoints.length >= 2) {
            _finishWire(canvas);
        }
        isDrawing = false;
        currentPoints = [];
        currentConnections = [];
        _clearPreview(canvas);
    }

    /** Handle click during wire drawing */
    function addPoint(canvas, x, y) {
        if (!isDrawing) return;

        const snapped = Grid.snapPoint(x, y);

        // Try to snap to a pin first
        const pin = Components.findNearestPin(canvas, snapped.x, snapped.y, GRID_PX * 0.8);
        let pt, conn;

        if (pin) {
            pt = { x: pin.x, y: pin.y };
            conn = { componentId: pin.component._componentId, localX: pin.localX, localY: pin.localY };
        } else {
            // Check if the point is on a component (arbitrary connection)
            const comp = Components.findComponentAt(canvas, snapped.x, snapped.y);
            if (comp) {
                const local = Components.absoluteToLocal(comp, snapped.x, snapped.y);
                pt = snapped;
                conn = { componentId: comp._componentId, localX: local.x, localY: local.y };
            } else {
                pt = snapped;
                conn = null;
            }
        }

        if (currentPoints.length === 0) {
            currentPoints.push(pt);
            currentConnections.push(conn);
        } else {
            // Add orthogonal bend or direct point
            const prev = currentPoints[currentPoints.length - 1];
            if (prev.x === pt.x && prev.y === pt.y) return; // skip duplicate

            // If no manual kink, add orthogonal bend
            const bendPts = _getOrthogonalBend(prev, pt);
            bendPts.forEach(p => {
                currentPoints.push(p);
                currentConnections.push(null); // bend points have no connection
            });
            currentPoints.push(pt);
            currentConnections.push(conn);

            flipBend = false;
        }

        _clearPreview(canvas);
    }

    /** Toggle bend direction */
    function toggleFlip() {
        flipBend = !flipBend;
    }

    /** Update preview line showing next segment */
    function updatePreview(canvas, mouseX, mouseY) {
        if (!isDrawing || currentPoints.length === 0) return;

        _clearPreview(canvas);

        const last = currentPoints[currentPoints.length - 1];
        const snapped = Grid.snapPoint(mouseX, mouseY);

        // Snap preview to nearby pin
        const pin = Components.findNearestPin(canvas, snapped.x, snapped.y, GRID_PX * 0.8);
        const target = pin ? { x: pin.x, y: pin.y } : snapped;

        const bendPts = _getOrthogonalBend(last, target);

        // Draw committed segments as a solid line
        if (currentPoints.length >= 2) {
            const solidPts = currentPoints.map(p => ({ x: p.x, y: p.y }));
            const solidLine = new fabric.Polyline(solidPts, {
                fill: 'transparent',
                stroke: ColorPicker.getColor(),
                strokeWidth: wireStrokeWidth,
                selectable: false,
                evented: false,
                _isPreview: true,
                strokeLineCap: 'round',
                strokeLineJoin: 'round',
            });
            canvas.add(solidLine);
        }

        // Draw the next segment (from last committed point to cursor) as dashed
        const previewPoints = [last, ...bendPts, target];
        const linePoints = previewPoints.map(p => ({ x: p.x, y: p.y }));

        previewLine = new fabric.Polyline(linePoints, {
            fill: 'transparent',
            stroke: ColorPicker.getColor(),
            strokeWidth: wireStrokeWidth,
            strokeDashArray: [6, 4],
            selectable: false,
            evented: false,
            _isPreview: true,
            opacity: 0.6,
        });

        canvas.add(previewLine);
        canvas.requestRenderAll();
    }

    /** Finish current wire and commit to canvas */
    function _finishWire(canvas) {
        if (currentPoints.length < 2) return;

        // Remove consecutive duplicates
        const pts = [currentPoints[0]];
        const conns = [currentConnections[0]];
        for (let i = 1; i < currentPoints.length; i++) {
            if (currentPoints[i].x !== pts[pts.length - 1].x ||
                currentPoints[i].y !== pts[pts.length - 1].y) {
                pts.push(currentPoints[i]);
                conns.push(currentConnections[i] || null);
            }
        }
        if (pts.length < 2) return;

        _createWire(canvas, pts, conns, ColorPicker.getColor(), wireStrokeWidth);
    }

    /** Create a wire object on the canvas */
    function _createWire(canvas, pts, conns, color, strokeWidth) {
        const sw = strokeWidth || wireStrokeWidth;
        const wire = new fabric.Polyline(pts.map(p => ({ x: p.x, y: p.y })), {
            fill: 'transparent',
            stroke: color,
            strokeWidth: sw,
            selectable: true,
            evented: true,
            objectCaching: false,
            _isWire: true,
            _wireColor: color,
            _wireStrokeWidth: sw,
            _wirePoints: pts.map(p => ({ x: p.x, y: p.y })),
            _wireConnections: conns || pts.map(() => null),
            hasControls: false,
            hasBorders: true,
            lockMovementX: true,
            lockMovementY: true,
            perPixelTargetFind: true,
            strokeLineCap: 'round',
            strokeLineJoin: 'round',
        });

        canvas.add(wire);

        // Add endpoint dots
        _addEndpointDots(canvas, wire);

        _clearPreview(canvas);
        canvas.requestRenderAll();
        return wire;
    }

    /** Add small circles at wire start and end */
    function _addEndpointDots(canvas, wire) {
        _removeEndpointDots(canvas, wire);
        const pts = wire._wirePoints;
        if (!pts || pts.length < 2) return;
        const color = wire._wireColor || wire.stroke;
        const dotRadius = Math.max(2.5, (wire._wireStrokeWidth || WIRE_STROKE_WIDTH) * 0.7);

        const makeDot = (x, y) => new fabric.Circle({
            left: x,
            top: y,
            radius: dotRadius,
            fill: color,
            stroke: null,
            strokeWidth: 0,
            originX: 'center',
            originY: 'center',
            selectable: false,
            evented: false,
            _isWireEndpoint: true,
            _parentWireId: wire._wireId,
        });

        // Store a unique ID on the wire so we can track its dots
        if (!wire._wireId) wire._wireId = 'w_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);

        const startDot = makeDot(pts[0].x, pts[0].y);
        startDot._parentWireId = wire._wireId;
        const endDot = makeDot(pts[pts.length - 1].x, pts[pts.length - 1].y);
        endDot._parentWireId = wire._wireId;

        canvas.add(startDot);
        canvas.add(endDot);
    }

    /** Remove endpoint dots for a specific wire */
    function _removeEndpointDots(canvas, wire) {
        if (!wire || !wire._wireId) return;
        canvas.getObjects().filter(o => o._isWireEndpoint && o._parentWireId === wire._wireId)
            .forEach(o => canvas.remove(o));
    }

    /** Update endpoint dot positions (after wire points change) */
    function _updateEndpointDots(canvas, wire) {
        if (!wire._wireId) return;
        const dots = canvas.getObjects().filter(o => o._isWireEndpoint && o._parentWireId === wire._wireId);
        const pts = wire._wirePoints;
        if (dots.length >= 2 && pts && pts.length >= 2) {
            dots[0].set({ left: pts[0].x, top: pts[0].y });
            dots[1].set({ left: pts[pts.length - 1].x, top: pts[pts.length - 1].y });
            dots[0].setCoords();
            dots[1].setCoords();
        } else {
            // Dots missing or invalid; recreate
            _addEndpointDots(canvas, wire);
        }
    }

    function _clearPreview(canvas) {
        if (previewLine) {
            canvas.remove(previewLine);
            previewLine = null;
        }
        // Remove any leftover preview lines
        canvas.getObjects().filter(o => o._isPreview).forEach(o => canvas.remove(o));
    }

    function _getOrthogonalBend(from, to) {
        if (from.x === to.x || from.y === to.y) return []; // straight line, no bend
        if (flipBend) {
            return [{ x: to.x, y: from.y }];
        } else {
            return [{ x: from.x, y: to.y }];
        }
    }

    // ── Wire-Pin Connection Updates ─────────────────────────

    /** Update all wires connected to a component after it moves/rotates */
    function updateConnectionsForComponent(canvas, component) {
        if (!component || !component._isComponent) return;
        const compId = component._componentId;

        canvas.getObjects().forEach(obj => {
            if (!obj._isWire || !obj._wireConnections) return;
            let changed = false;

            obj._wireConnections.forEach((conn, i) => {
                if (!conn || conn.componentId !== compId) return;

                if (conn.localX !== undefined) {
                    // New format: local coordinates
                    const abs = Components.localToAbsolute(component, conn.localX, conn.localY);
                    obj._wirePoints[i] = { x: abs.x, y: abs.y };
                    changed = true;
                } else if (conn.pinIndex !== undefined) {
                    // Legacy format: pin index — upgrade to local coordinates
                    const pins = component._pins;
                    if (pins && pins[conn.pinIndex]) {
                        const p = pins[conn.pinIndex];
                        conn.localX = p.x - component.width / 2;
                        conn.localY = p.y - component.height / 2;
                        delete conn.pinIndex;
                        const abs = Components.localToAbsolute(component, conn.localX, conn.localY);
                        obj._wirePoints[i] = { x: abs.x, y: abs.y };
                        changed = true;
                    }
                }
            });

            if (changed) {
                // Recreate the wire visual with updated points
                _rebuildWireVisual(canvas, obj);
            }
        });
    }

    /** Rebuild a wire's visual (polyline) from its _wirePoints */
    function _rebuildWireVisual(canvas, wire) {
        const pts = wire._wirePoints;
        const color = wire._wireColor || wire.stroke;
        const sw = wire._wireStrokeWidth || wireStrokeWidth;
        const conns = wire._wireConnections || pts.map(() => null);
        const wireId = wire._wireId;

        // Remove old endpoint dots
        _removeEndpointDots(canvas, wire);

        const newWire = new fabric.Polyline(pts.map(p => ({ x: p.x, y: p.y })), {
            fill: 'transparent',
            stroke: color,
            strokeWidth: sw,
            selectable: true,
            evented: true,
            objectCaching: false,
            _isWire: true,
            _wireColor: color,
            _wireStrokeWidth: sw,
            _wirePoints: pts.map(p => ({ x: p.x, y: p.y })),
            _wireConnections: conns,
            _wireId: wireId,
            hasControls: false,
            hasBorders: true,
            lockMovementX: true,
            lockMovementY: true,
            perPixelTargetFind: true,
            strokeLineCap: 'round',
            strokeLineJoin: 'round',
        });

        const wasActive = (activeWire === wire);
        canvas.remove(wire);
        canvas.add(newWire);

        // Re-add endpoint dots
        _addEndpointDots(canvas, newWire);

        if (wasActive) {
            activeWire = newWire;
            _removeHandles(canvas);
            _showHandles(canvas);
            canvas.setActiveObject(newWire);
        }

        return newWire;
    }

    // ── Wire Editing ────────────────────────────────────────

    /** Select a wire for editing (show handles) */
    function selectWire(canvas, wire) {
        deselectWire(canvas);
        if (!wire || !wire._isWire) return;
        activeWire = wire;
        _showHandles(canvas);
    }

    /** Deselect wire and remove handles */
    function deselectWire(canvas) {
        _removeHandles(canvas);
        activeWire = null;
    }

    /** Get the currently active (selected) wire */
    function getActiveWire() {
        return activeWire;
    }

    /** Change color of the active wire */
    function setActiveWireColor(canvas, color) {
        if (!activeWire) return;
        activeWire._wireColor = color;
        activeWire.set('stroke', color);
        // Update endpoint dot colors
        if (activeWire._wireId) {
            canvas.getObjects().filter(o => o._isWireEndpoint && o._parentWireId === activeWire._wireId)
                .forEach(o => o.set('fill', color));
        }
        canvas.requestRenderAll();
    }

    /** Change stroke width of the active wire */
    function setActiveWireStrokeWidth(canvas, sw) {
        if (!activeWire) return;
        activeWire._wireStrokeWidth = sw;
        _rebuildWireVisual(canvas, activeWire);
    }

    function _showHandles(canvas) {
        if (!activeWire) return;
        const pts = activeWire._wirePoints;

        // Vertex handles (draggable)
        pts.forEach((p, i) => {
            const handle = new fabric.Rect({
                width: WIRE_HANDLE_SIZE,
                height: WIRE_HANDLE_SIZE,
                fill: WIRE_HANDLE_COLOR,
                stroke: '#fff',
                strokeWidth: 1,
                selectable: true,
                evented: true,
                hasControls: false,
                hasBorders: false,
                _isWireHandle: true,
                _handleIndex: i,
                _parentWire: activeWire,
                hoverCursor: 'move',
                originX: 'center',
                originY: 'center',
                left: p.x,
                top: p.y,
            });

            handle.on('moving', () => {
                const sx = Grid.snapToGrid(handle.left);
                const sy = Grid.snapToGrid(handle.top);
                handle.set({ left: sx, top: sy });
                // Update the point data (visual rebuild happens on mouse:up)
                activeWire._wirePoints[i] = { x: sx, y: sy };
                // Clear connection for this point since user is manually moving it
                if (activeWire._wireConnections) {
                    activeWire._wireConnections[i] = null;
                }
                // Live-update the wire visual by setting dirty + re-render
                _updateWirePointsLive(canvas, activeWire);
            });

            handle.on('modified', () => {
                // After drag finishes, do a full rebuild to ensure consistency
                if (activeWire) {
                    _rebuildWireVisual(canvas, activeWire);
                }
            });

            canvas.add(handle);
            handles.push(handle);
        });

        // Midpoint handles (for inserting new kinks)
        for (let i = 0; i < pts.length - 1; i++) {
            const mx = (pts[i].x + pts[i + 1].x) / 2;
            const my = (pts[i].y + pts[i + 1].y) / 2;
            const mid = new fabric.Circle({
                left: mx,
                top: my,
                radius: WIRE_HANDLE_SIZE / 2,
                originX: 'center',
                originY: 'center',
                fill: 'rgba(33,150,243,0.3)',
                stroke: WIRE_HANDLE_COLOR,
                strokeWidth: 1.5,
                selectable: false,
                evented: true,
                hasControls: false,
                hasBorders: false,
                _isMidpointHandle: true,
                _midIndex: i,
                hoverCursor: 'copy',
            });

            mid.on('mousedown', () => {
                const insertIdx = mid._midIndex + 1;
                const snapped = Grid.snapPoint(mx, my);
                pts.splice(insertIdx, 0, { x: snapped.x, y: snapped.y });
                if (activeWire._wireConnections) {
                    activeWire._wireConnections.splice(insertIdx, 0, null);
                }
                activeWire._wirePoints = pts;
                _rebuildWireVisual(canvas, activeWire);
            });

            canvas.add(mid);
            midpointHandles.push(mid);
        }

        canvas.requestRenderAll();
    }

    /** Update wire polyline points in-place during drag (no remove/add) */
    function _updateWirePointsLive(canvas, wire) {
        const pts = wire._wirePoints;
        // Fabric.js v5 polyline: update points array and mark dirty
        wire.points = pts.map(p => ({ x: p.x, y: p.y }));
        wire.dirty = true;
        wire.setCoords();
        // Recalculate bounding box
        wire._setPositionDimensions({});
        // Update endpoint dot positions
        _updateEndpointDots(canvas, wire);
        canvas.requestRenderAll();
    }

    function _removeHandles(canvas) {
        handles.forEach(h => canvas.remove(h));
        handles = [];
        midpointHandles.forEach(h => canvas.remove(h));
        midpointHandles = [];
    }

    /** Delete a handle point from the active wire */
    function deleteSelectedHandle(canvas) {
        if (!activeWire) return false;
        const sel = canvas.getActiveObject();
        if (!sel || !sel._isWireHandle) return false;

        const idx = sel._handleIndex;
        const pts = activeWire._wirePoints;
        if (pts.length <= 2) {
            // Can't have less than 2 points — delete the whole wire
            canvas.remove(activeWire);
            deselectWire(canvas);
            return true;
        }
        pts.splice(idx, 1);
        if (activeWire._wireConnections) {
            activeWire._wireConnections.splice(idx, 1);
        }
        activeWire._wirePoints = pts;
        _rebuildWireVisual(canvas, activeWire);
        _removeHandles(canvas);
        _showHandles(canvas);
        return true;
    }

    /** Check if object is a wire-related object */
    function isWireObject(obj) {
        return obj && (obj._isWire || obj._isWireHandle || obj._isMidpointHandle || obj._isPreview);
    }

    function isDrawingWire() {
        return isDrawing;
    }

    function cancelDrawing(canvas) {
        isDrawing = false;
        currentPoints = [];
        currentConnections = [];
        _clearPreview(canvas);
    }

    return {
        init,
        startDrawing,
        stopDrawing,
        addPoint,
        toggleFlip,
        updatePreview,
        selectWire,
        deselectWire,
        getActiveWire,
        setActiveWireColor,
        setActiveWireStrokeWidth,
        deleteSelectedHandle,
        isWireObject,
        isDrawingWire,
        cancelDrawing,
        updateConnectionsForComponent,
        getStrokeWidth,
        setStrokeWidth,
        addEndpointDots: _addEndpointDots,
        removeEndpointDots: _removeEndpointDots,
    };
})();
