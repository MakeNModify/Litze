// ─── App Entry Point ───────────────────────────────────────
// Initializes the Fabric canvas, binds all tools and shortcuts.

(function () {
    'use strict';

    let canvas;
    let currentMode = MODE.SELECT;
    let clipboard = null; // for copy/paste
    let savedDrawThickness = WIRE_STROKE_WIDTH; // remember drawing thickness when switching to wire
    let textPlacedThisMode = false; // track if text/label was placed since entering mode

    // ── Undo System ─────────────────────────────────────────
    const MAX_UNDO = 30;
    let undoStack = [];
    let undoLocked = false; // prevent saving state during undo restore
    let lastSavedState = null; // the state before the current action

    function saveUndoState() {
        if (undoLocked) return;
        // Push the state from BEFORE this action, so undo reverts to it
        if (lastSavedState) {
            undoStack.push(lastSavedState);
            if (undoStack.length > MAX_UNDO) undoStack.shift();
        }
        lastSavedState = _captureState();
    }

    function undo() {
        if (undoStack.length === 0) return;
        undoLocked = true;
        const state = undoStack.pop();
        _restoreState(state, () => {
            lastSavedState = _captureState();
            undoLocked = false;
        });
    }

    function _captureState() {
        const objects = [];
        canvas.getObjects().forEach(obj => {
            if (Grid.isGridObject(obj)) return;
            if (obj._isWireHandle || obj._isMidpointHandle || obj._isPreview || obj._isWireEndpoint) return;
            if (obj._isLabelEditing) return; // temp editing text, skip

            if (obj._isComponent) {
                objects.push({
                    type: 'component',
                    componentId: obj._componentId,
                    left: obj.left, top: obj.top, angle: obj.angle || 0,
                    imageData: obj._imageData, pinData: obj._pinData,
                    scaleFactor: obj._scaleFactor, pins: obj._pins,
                });
            } else if (obj._isWire) {
                objects.push({
                    type: 'wire',
                    points: obj._wirePoints.map(p => ({x: p.x, y: p.y})),
                    color: obj._wireColor, strokeWidth: obj._wireStrokeWidth,
                    connections: obj._wireConnections,
                });
            } else if (obj._isLabelPill) {
                objects.push(Labels.serialize(obj));
            } else if (obj._isLabel) {
                objects.push({
                    type: 'text',
                    text: obj.text, left: obj.left, top: obj.top,
                    fontSize: obj.fontSize, fill: obj.fill, angle: obj.angle || 0,
                });
            }
        });
        return { objects, nextComponentId: Components.getNextId() };
    }

    function _restoreState(state, onDone) {
        Wires.deselectWire(canvas);
        canvas.discardActiveObject();

        // Remove all non-grid objects
        canvas.getObjects().filter(o => !Grid.isGridObject(o)).forEach(o => canvas.remove(o));

        Components.setNextId(state.nextComponentId);

        // Separate components (async) from wires/text (sync)
        const components = state.objects.filter(o => o.type === 'component');
        const others = state.objects.filter(o => o.type !== 'component');

        let pending = components.length;

        const addOthers = () => {
            others.forEach(obj => {
                if (obj.type === 'wire') {
                    const pts = obj.points || [];
                    if (pts.length < 2) return;
                    const wire = new fabric.Polyline(pts.map(p => ({x: p.x, y: p.y})), {
                        fill: 'transparent', stroke: obj.color || '#e53935',
                        strokeWidth: obj.strokeWidth || WIRE_STROKE_WIDTH,
                        selectable: true, evented: true, objectCaching: false,
                        _isWire: true, _wireColor: obj.color, _wireStrokeWidth: obj.strokeWidth,
                        _wirePoints: pts.map(p => ({x: p.x, y: p.y})),
                        _wireConnections: obj.connections || pts.map(() => null),
                        _wireId: 'w_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
                        hasControls: false, hasBorders: true,
                        lockMovementX: true, lockMovementY: true, perPixelTargetFind: true,
                        strokeLineCap: 'round', strokeLineJoin: 'round',
                    });
                    canvas.add(wire);
                    Wires.addEndpointDots(canvas, wire);
                } else if (obj.type === 'labelPill') {
                    const label = Labels.rebuildFromData(obj);
                    canvas.add(label);
                } else if (obj.type === 'text') {
                    const text = new fabric.IText(obj.text || 'Text', {
                        left: obj.left, top: obj.top, fontSize: obj.fontSize || TEXT_DEFAULT_SIZE,
                        fill: obj.fill || '#333', fontFamily: 'Arial, sans-serif',
                        angle: obj.angle || 0, _isLabel: true,
                        hasControls: false, lockScalingX: true, lockScalingY: true, editable: true,
                    });
                    canvas.add(text);
                }
            });
            Grid.draw(canvas);
            canvas.requestRenderAll();
            if (onDone) onDone();
        };

        if (components.length === 0) {
            addOthers();
            return;
        }

        components.forEach(obj => {
            fabric.Image.fromURL(obj.imageData, img => {
                img.scaleX = obj.scaleFactor;
                img.scaleY = obj.scaleFactor;
                const group = new fabric.Group([img], {
                    left: obj.left, top: obj.top, angle: obj.angle || 0,
                    _isComponent: true, _componentId: obj.componentId,
                    _pinData: obj.pinData, _scaleFactor: obj.scaleFactor,
                    _imageData: obj.imageData, _pins: obj.pins,
                    hasControls: false, lockScalingX: true, lockScalingY: true,
                    borderColor: '#2196F3', borderScaleFactor: 2, padding: 4, cornerStyle: 'circle',
                });
                canvas.add(group);
                pending--;
                if (pending <= 0) addOthers();
            });
        });
    }

    // ── Canvas Setup ────────────────────────────────────────
    function initCanvas() {
        const container = document.getElementById('canvas-container');
        const w = container.clientWidth;
        const h = container.clientHeight;

        canvas = new fabric.Canvas('main-canvas', {
            width: w,
            height: h,
            backgroundColor: '#ffffff',
            selection: true,
            preserveObjectStacking: true,
            fireRightClick: true,
            stopContextMenu: true,
        });

        // Resize handler
        window.addEventListener('resize', () => {
            const cw = container.clientWidth;
            const ch = container.clientHeight;
            canvas.setWidth(cw);
            canvas.setHeight(ch);
            Grid.draw(canvas);
        });

        return canvas;
    }

    // ── Mouse Wheel Zoom ────────────────────────────────────
    function bindZoom() {
        canvas.on('mouse:wheel', opt => {
            const e = opt.e;
            e.preventDefault();
            e.stopPropagation();

            const delta = e.deltaY;
            let zoom = canvas.getZoom();
            zoom *= 0.999 ** delta;
            zoom = Math.max(0.25, Math.min(5, zoom));

            canvas.zoomToPoint({ x: e.offsetX, y: e.offsetY }, zoom);
            Grid.draw(canvas);
            if (!gridVisible) Grid.hide();
        });
    }

    // ── Middle-Mouse Pan ─────────────────────────────────────
    function bindPan() {
        let isPanning = false;
        let lastX = 0, lastY = 0;

        const el = canvas.getElement().parentElement; // upper-canvas wrapper

        // Prevent default middle-click autoscroll
        el.addEventListener('mousedown', e => {
            if (e.button === 1) {
                e.preventDefault();
                isPanning = true;
                lastX = e.clientX;
                lastY = e.clientY;
                canvas.selection = false;
                el.style.cursor = 'grabbing';
            }
        });

        window.addEventListener('mousemove', e => {
            if (!isPanning) return;
            const dx = e.clientX - lastX;
            const dy = e.clientY - lastY;
            lastX = e.clientX;
            lastY = e.clientY;
            const vpt = canvas.viewportTransform;
            vpt[4] += dx;
            vpt[5] += dy;
            canvas.setViewportTransform(vpt);
            Grid.draw(canvas);
            if (!gridVisible) Grid.hide();
        });

        window.addEventListener('mouseup', e => {
            if (e.button === 1 && isPanning) {
                isPanning = false;
                canvas.selection = true;
                el.style.cursor = '';
            }
        });

        // Also prevent context menu on middle-click
        el.addEventListener('auxclick', e => {
            if (e.button === 1) e.preventDefault();
        });
    }

    // ── Mode Management ─────────────────────────────────────
    function setMode(mode) {
        // Clean up previous mode
        if (currentMode === MODE.WIRE && Wires.isDrawingWire()) {
            Wires.stopDrawing(canvas);
        }
        if (currentMode === MODE.TEXT) {
            TextTool.hideControls();
        }

        currentMode = mode;

        // Update toolbar button states
        document.querySelectorAll('#toolbar .tool-btn').forEach(b => {
            if (['btn-select', 'btn-move', 'btn-wire', 'btn-text', 'btn-label'].includes(b.id)) {
                b.classList.remove('active');
            }
        });

        switch (mode) {
            case MODE.SELECT:
                document.getElementById('btn-select').classList.add('active');
                canvas.selection = true;
                canvas.defaultCursor = 'default';
                canvas.hoverCursor = 'move';
                _setObjectsSelectable(true);
                _showWireThicknessGroup(false);
                break;
            case MODE.MOVE:
                document.getElementById('btn-move').classList.add('active');
                canvas.selection = false;
                canvas.defaultCursor = 'move';
                canvas.hoverCursor = 'move';
                _setObjectsSelectable(true);
                _showWireThicknessGroup(false);
                break;
            case MODE.WIRE:
                document.getElementById('btn-wire').classList.add('active');
                canvas.selection = false;
                canvas.defaultCursor = 'crosshair';
                canvas.hoverCursor = 'crosshair';
                _setObjectsSelectable(false);
                Wires.startDrawing(canvas);
                _showWireThicknessGroup(true);
                break;
            case MODE.TEXT:
                document.getElementById('btn-text').classList.add('active');
                canvas.selection = false;
                canvas.defaultCursor = 'text';
                canvas.hoverCursor = 'text';
                _setObjectsSelectable(false);
                TextTool.showControls();
                _showWireThicknessGroup(false);
                textPlacedThisMode = false;
                break;
            case MODE.LABEL:
                document.getElementById('btn-label').classList.add('active');
                canvas.selection = false;
                canvas.defaultCursor = 'crosshair';
                canvas.hoverCursor = 'crosshair';
                _setObjectsSelectable(false);
                _showWireThicknessGroup(true);
                TextTool.showControls();
                textPlacedThisMode = false;
                break;
        }

        _updateStatus();
        canvas.requestRenderAll();
    }

    function _setObjectsSelectable(sel) {
        canvas.getObjects().forEach(obj => {
            if (Grid.isGridObject(obj)) return;
            if (obj._isPinMarker || obj._isPreview) return;
            if (obj._isWireHandle || obj._isMidpointHandle) return;
            obj.selectable = sel;
            obj.evented = sel || obj._isWire;
        });
    }

    function _updateStatus() {
        const names = {
            [MODE.SELECT]: 'Select',
            [MODE.MOVE]: 'Move',
            [MODE.WIRE]: 'Wire',
            [MODE.TEXT]: 'Text',
            [MODE.LABEL]: 'Label',
        };
        document.getElementById('status-mode').textContent = names[currentMode] || 'Select';
    }

    // ── Keyboard Shortcuts ──────────────────────────────────
    function bindKeyboard() {
        document.addEventListener('keydown', e => {
            // Don't handle shortcuts when typing in inputs or editing text
            const tag = e.target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

            // Don't handle shortcuts when a modal dialog is open (color, export, etc.)
            // except shortcuts modal which has its own Escape handling
            const colorModal = document.getElementById('color-modal-overlay');
            if (colorModal && !colorModal.classList.contains('hidden')) return;
            const exportModal = document.getElementById('export-modal-overlay');
            if (exportModal && !exportModal.classList.contains('hidden')) return;
            const pinModal = document.getElementById('modal-overlay');
            if (pinModal && !pinModal.classList.contains('hidden')) return;

            // Check if actively editing a Fabric IText
            const activeObj = canvas.getActiveObject();
            if (activeObj && activeObj.isEditing) return;

            const key = e.key.toLowerCase();
            const shift = e.shiftKey;
            const ctrl = e.ctrlKey || e.metaKey;

            // Ctrl shortcuts
            if (ctrl) {
                switch (key) {
                    case 'c':
                        e.preventDefault();
                        _copy();
                        return;
                    case 'v':
                        e.preventDefault();
                        _paste();
                        return;
                    case 'z':
                        e.preventDefault();
                        undo();
                        return;
                }
            }

            // Shift + Arrow for wire thickness / text size / label size
            if (shift && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                e.preventDefault();
                const delta = e.key === 'ArrowUp' ? 1 : -1;
                const sel = canvas.getActiveObject();
                if (sel && sel._isLabelPill) {
                    // Label: change font size
                    const newSize = Math.max(TEXT_MIN_SIZE, Math.min(TEXT_MAX_SIZE, (sel._labelFontSize || 12) + delta * 2));
                    const newLabel = Labels.updateFontSize(sel, newSize);
                    if (newLabel) TextTool.setFontSize(newLabel._labelFontSize);
                } else if (sel && sel._isLabel) {
                    // Text size
                    TextTool.updateSelectedSize(canvas, delta * 2);
                } else {
                    // Wire thickness
                    _changeWireThickness(delta * 0.5);
                }
                return;
            }

            // Arrow keys move selected object
            if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key) && !shift) {
                const sel = canvas.getActiveObject();
                if (sel && !Grid.isGridObject(sel) && !Wires.isWireObject(sel)) {
                    e.preventDefault();
                    const gridStep = Grid.getEffectiveGridSize();
                    saveUndoState();
                    switch (key) {
                        case 'arrowup':    sel.top  -= gridStep; break;
                        case 'arrowdown':  sel.top  += gridStep; break;
                        case 'arrowleft':  sel.left -= gridStep; break;
                        case 'arrowright': sel.left += gridStep; break;
                    }
                    if (sel._isComponent) {
                        sel.setCoords();
                        Wires.updateConnectionsForComponent(canvas, sel);
                    }
                    sel.setCoords();
                    canvas.requestRenderAll();
                    return;
                }
            }

            switch (key) {
                case 'escape':
                    e.preventDefault();
                    if (currentMode === MODE.WIRE && Wires.isDrawingWire()) {
                        Wires.cancelDrawing(canvas);
                        canvas.requestRenderAll();
                    }
                    _closeShortcutsModal();
                    setMode(MODE.SELECT);
                    canvas.discardActiveObject();
                    Wires.deselectWire(canvas);
                    canvas.requestRenderAll();
                    break;

                case 'm':
                    e.preventDefault();
                    setMode(MODE.MOVE);
                    break;

                case 'w':
                    e.preventDefault();
                    setMode(MODE.WIRE);
                    break;

                case 't':
                    e.preventDefault();
                    setMode(MODE.TEXT);
                    break;

                case 'l':
                    e.preventDefault();
                    setMode(MODE.LABEL);
                    break;

                case 'c':
                    e.preventDefault();
                    {
                        const sel = canvas.getActiveObject();
                        const aw = Wires.getActiveWire();
                        let presetColor = null;
                        if (sel && sel._isLabelPill) presetColor = sel._labelColor;
                        else if (sel && sel._isLabel) presetColor = sel.fill;
                        else if (aw) presetColor = aw._wireColor;
                        ColorPicker.openModal(presetColor);
                    }
                    break;

                case 'g':
                    e.preventDefault();
                    const sub = Grid.cycleSubdivision(canvas);
                    document.getElementById('grid-label').textContent = sub + '×';
                    break;

                case 'h':
                    e.preventDefault();
                    _toggleGridVisibility();
                    break;

                case 'd':
                    e.preventDefault();
                    const dark = Grid.toggleDarkMode(canvas);
                    document.getElementById('btn-dark-mode').classList.toggle('active', dark);
                    break;

                case 'i':
                    e.preventDefault();
                    _toggleShortcutsModal();
                    break;

                case 'r':
                    e.preventDefault();
                    _rotateSelected(shift ? -90 : 90);
                    break;

                case 'f':
                    if (currentMode === MODE.WIRE) {
                        e.preventDefault();
                        Wires.toggleFlip();
                    }
                    // Toggle label anchor (left<->right or top<->bottom)
                    if (currentMode === MODE.SELECT) {
                        const selLabel = canvas.getActiveObject();
                        if (selLabel && selLabel._isLabelPill) {
                            e.preventDefault();
                            Labels.toggleAnchor(selLabel);
                        }
                    }
                    break;

                case 'delete':
                case 'backspace':
                    e.preventDefault();
                    _deleteSelected();
                    break;
            }
        });
    }

    // ── Shortcuts Modal ─────────────────────────────────────
    function _toggleShortcutsModal() {
        const overlay = document.getElementById('shortcuts-modal-overlay');
        overlay.classList.toggle('hidden');
    }
    function _closeShortcutsModal() {
        document.getElementById('shortcuts-modal-overlay').classList.add('hidden');
    }

    // ── Grid Visibility Toggle ──────────────────────────────
    let gridVisible = true;
    function _toggleGridVisibility() {
        gridVisible = !gridVisible;
        if (gridVisible) {
            Grid.show();
        } else {
            Grid.hide();
        }
        document.getElementById('btn-grid-toggle').classList.toggle('active', !gridVisible);
        canvas.requestRenderAll();
    }

    // ── Copy / Paste ────────────────────────────────────────
    function _copy() {
        const obj = canvas.getActiveObject();
        if (obj && obj._isComponent) {
            clipboard = obj;
        }
    }

    function _paste() {
        if (clipboard && clipboard._isComponent) {
            Components.copyComponent(canvas, clipboard);
        }
    }

    // ── Rotate ──────────────────────────────────────────────
    function _rotateSelected(degrees) {
        const obj = canvas.getActiveObject();
        if (!obj) return;
        if (Grid.isGridObject(obj) || Wires.isWireObject(obj)) return;

        // Labels use anchor-based cycling instead of raw rotation
        if (obj._isLabelPill) {
            Labels.cycleAnchor(obj, degrees > 0 ? 1 : -1);
            return;
        }

        obj.rotate((obj.angle || 0) + degrees);

        // Pin-based snap after rotation
        if (obj._isComponent) {
            Components.snapComponentOnMove(obj);
            obj.setCoords();
            Wires.updateConnectionsForComponent(canvas, obj);
        } else {
            obj.left = Grid.snapToGrid(obj.left);
            obj.top = Grid.snapToGrid(obj.top);
        }
        obj.setCoords();
        canvas.requestRenderAll();
    }

    // ── Delete ──────────────────────────────────────────────
    function _deleteSelected() {
        // Try deleting a wire handle first
        if (Wires.deleteSelectedHandle(canvas)) return;

        const obj = canvas.getActiveObject();
        if (!obj) return;
        if (Grid.isGridObject(obj)) return;
        if (obj._isWireHandle || obj._isMidpointHandle) return;

        saveUndoState();

        if (obj._isWire) {
            Wires.deselectWire(canvas);
            Wires.removeEndpointDots(canvas, obj);
        }
        canvas.remove(obj);
        canvas.discardActiveObject();
        canvas.requestRenderAll();
    }

    // ── Canvas Events ───────────────────────────────────────
    function bindCanvasEvents() {
        // Mouse move for wire preview and status
        canvas.on('mouse:move', opt => {
            const pointer = canvas.getPointer(opt.e);
            const snapped = Grid.snapPoint(pointer.x, pointer.y);
            document.getElementById('status-pos').textContent =
                `${Math.round(snapped.x / GRID_PX)}, ${Math.round(snapped.y / GRID_PX)}`;

            if (currentMode === MODE.WIRE) {
                Wires.updatePreview(canvas, pointer.x, pointer.y);
            }
        });

        // Mouse down
        canvas.on('mouse:down', opt => {
            const pointer = canvas.getPointer(opt.e);

            if (currentMode === MODE.WIRE) {
                Wires.addPoint(canvas, pointer.x, pointer.y);
                return;
            }

            if (currentMode === MODE.TEXT) {
                const target = canvas.findTarget(opt.e);
                if (!target || Grid.isGridObject(target)) {
                    if (textPlacedThisMode) {
                        setMode(MODE.SELECT);
                    } else {
                        TextTool.placeText(canvas, pointer.x, pointer.y);
                        textPlacedThisMode = true;
                    }
                }
                return;
            }

            if (currentMode === MODE.LABEL) {
                const target = canvas.findTarget(opt.e);
                if (!target || Grid.isGridObject(target)) {
                    if (textPlacedThisMode) {
                        setMode(MODE.SELECT);
                    } else {
                        Labels.placeLabel(canvas, pointer.x, pointer.y, 'left');
                        textPlacedThisMode = true;
                    }
                }
                return;
            }

            // In SELECT mode, clicking a wire selects it for editing
            if (currentMode === MODE.SELECT) {
                const target = opt.target;
                if (target && target._isWire) {
                    Wires.selectWire(canvas, target);
                } else if (!target || (!target._isWireHandle && !target._isMidpointHandle)) {
                    Wires.deselectWire(canvas);
                }
            }
        });

        // Double-click to finish wire or edit component
        canvas.on('mouse:dblclick', opt => {
            if (currentMode === MODE.WIRE && Wires.isDrawingWire()) {
                Wires.stopDrawing(canvas);
                Wires.startDrawing(canvas); // stay in wire mode for next wire
                return;
            }

            const target = opt.target;
            if (target && target._isComponent) {
                Components.editComponent(target, canvas);
                return;
            }
            if (target && target._isLabelPill) {
                Labels.editLabel(target);
                return;
            }
        });

        // Object selection — wire editing + text controls + thickness sync
        canvas.on('selection:created', opt => {
            const sel = opt.selected && opt.selected[0];
            if (sel && sel._isWire && currentMode === MODE.SELECT) {
                Wires.selectWire(canvas, sel);
                _updateWireThicknessLabel(sel._wireStrokeWidth);
                _showWireThicknessGroup(true);
            }
            if (sel && sel._isLabelPill) {
                TextTool.showControls();
                TextTool.setFontSize(sel._labelFontSize || 12);
                _showWireThicknessGroup(true);
                _updateWireThicknessLabel(sel._labelStrokeWidth || 1.5);
            }
            if (sel && sel._isLabel) {
                TextTool.showControls();
                TextTool.setFontSize(sel.fontSize || TEXT_DEFAULT_SIZE);
            }
        });

        canvas.on('selection:updated', opt => {
            const sel = opt.selected && opt.selected[0];
            if (sel && sel._isWire && currentMode === MODE.SELECT) {
                Wires.deselectWire(canvas);
                Wires.selectWire(canvas, sel);
                _updateWireThicknessLabel(sel._wireStrokeWidth);
                _showWireThicknessGroup(true);
            } else if (sel && sel._isLabelPill) {
                Wires.deselectWire(canvas);
                TextTool.showControls();
                TextTool.setFontSize(sel._labelFontSize || 12);
                _showWireThicknessGroup(true);
                _updateWireThicknessLabel(sel._labelStrokeWidth || 1.5);
            } else if (!sel || !sel._isWireHandle) {
                Wires.deselectWire(canvas);
                _updateWireThicknessLabel();
                if (currentMode !== MODE.WIRE && currentMode !== MODE.LABEL) _showWireThicknessGroup(false);
            }
            if (sel && sel._isLabel) {
                TextTool.showControls();
                TextTool.setFontSize(sel.fontSize || TEXT_DEFAULT_SIZE);
            } else if (!sel || !sel._isLabelPill) {
                if (currentMode !== MODE.TEXT && currentMode !== MODE.LABEL) {
                    TextTool.hideControls();
                }
            }
        });

        canvas.on('selection:cleared', () => {
            Wires.deselectWire(canvas);
            _updateWireThicknessLabel();
            if (currentMode !== MODE.WIRE && currentMode !== MODE.LABEL) _showWireThicknessGroup(false);
            if (currentMode !== MODE.TEXT && currentMode !== MODE.LABEL) {
                TextTool.hideControls();
            }
        });

        // Snap on move — pin-based for components, grid for text/labels
        canvas.on('object:moving', opt => {
            const obj = opt.target;
            if (Grid.isGridObject(obj) || Wires.isWireObject(obj)) return;

            if (obj._isComponent) {
                Components.snapComponentOnMove(obj);
                obj.setCoords();
                Wires.updateConnectionsForComponent(canvas, obj);
            } else if (obj._isLabelPill) {
                // Snap X to grid, Y centered on grid row
                obj.left = Grid.snapToGrid(obj.left);
                const gridSize = Grid.getEffectiveGridSize();
                obj.top = Math.round(obj.top / gridSize) * gridSize;
            } else {
                obj.left = Grid.snapToGrid(obj.left);
                obj.top = Grid.snapToGrid(obj.top);
            }
        });

        // After move finishes — update wire connections
        canvas.on('object:moved', opt => {
            const obj = opt.target;
            if (!obj) return;

            if (obj._isComponent) {
                Components.snapComponentOnMove(obj);
                obj.setCoords();
                Wires.updateConnectionsForComponent(canvas, obj);
            } else {
                obj.left = Grid.snapToGrid(obj.left);
                obj.top = Grid.snapToGrid(obj.top);
                obj.setCoords();
            }
            canvas.requestRenderAll();
            saveUndoState();
        });

        // Save undo on object added (component/wire/text placed)
        canvas.on('object:added', opt => {
            const obj = opt.target;
            if (!obj) return;
            if (Grid.isGridObject(obj) || obj._isWireHandle || obj._isMidpointHandle || obj._isPreview || obj._isWireEndpoint) return;
            if (obj._isComponent || obj._isWire || obj._isLabel || obj._isLabelPill) {
                saveUndoState();
            }
            // Enforce layer order: grid < components < wires/endpoints < text/labels < handles
            _enforceLayerOrder();
        });
    }

    /**
     * Sort all canvas objects into layer groups:
     *   0 = grid, 1 = components, 2 = wires + endpoints,
     *   3 = text + labels, 4 = handles/preview/transient
     */
    function _layerIndex(obj) {
        if (Grid.isGridObject(obj)) return 0;
        if (obj._isComponent) return 1;
        if (obj._isWire || obj._isWireEndpoint) return 2;
        if (obj._isLabel || obj._isLabelPill) return 3;
        if (obj._isWireHandle || obj._isMidpointHandle || obj._isPreview) return 4;
        return 3; // default (plain text, IText, etc.)
    }

    function _enforceLayerOrder() {
        const objects = canvas.getObjects().slice();
        objects.sort((a, b) => _layerIndex(a) - _layerIndex(b));
        // Only rearrange if order actually changed
        const current = canvas.getObjects();
        let needsSort = false;
        for (let i = 0; i < objects.length; i++) {
            if (objects[i] !== current[i]) { needsSort = true; break; }
        }
        if (!needsSort) return;
        // Apply sorted order
        for (let i = 0; i < objects.length; i++) {
            canvas.moveTo(objects[i], i);
        }
    }

    // ── Toolbar Button Bindings ─────────────────────────────
    function bindToolbar() {
        document.getElementById('btn-select').addEventListener('click', () => setMode(MODE.SELECT));
        document.getElementById('btn-move').addEventListener('click', () => setMode(MODE.MOVE));
        document.getElementById('btn-wire').addEventListener('click', () => setMode(MODE.WIRE));
        document.getElementById('btn-text').addEventListener('click', () => setMode(MODE.TEXT));
        document.getElementById('btn-label').addEventListener('click', () => setMode(MODE.LABEL));

        document.getElementById('btn-rotate-cw').addEventListener('click', () => _rotateSelected(90));
        document.getElementById('btn-rotate-ccw').addEventListener('click', () => _rotateSelected(-90));
        document.getElementById('btn-delete').addEventListener('click', _deleteSelected);
        document.getElementById('btn-undo').addEventListener('click', () => undo());

        document.getElementById('btn-color').addEventListener('click', () => {
            // Pre-populate with selected object's color
            const sel = canvas.getActiveObject();
            const aw = Wires.getActiveWire();
            let presetColor = null;
            if (sel && sel._isLabelPill) {
                presetColor = sel._labelColor;
            } else if (sel && sel._isLabel) {
                presetColor = sel.fill;
            } else if (aw) {
                presetColor = aw._wireColor;
            }
            ColorPicker.openModal(presetColor);
        });

        document.getElementById('btn-shortcuts').addEventListener('click', () => _toggleShortcutsModal());
        document.getElementById('shortcuts-modal-close').addEventListener('click', () => _closeShortcutsModal());
        document.getElementById('shortcuts-modal-overlay').addEventListener('click', e => {
            if (e.target === e.currentTarget) _closeShortcutsModal();
        });

        document.getElementById('btn-grid-toggle').addEventListener('click', () => _toggleGridVisibility());

        document.getElementById('btn-grid-subdivide').addEventListener('click', () => {
            const sub = Grid.cycleSubdivision(canvas);
            document.getElementById('grid-label').textContent = sub + '×';
        });

        document.getElementById('btn-dark-mode').addEventListener('click', () => {
            const dark = Grid.toggleDarkMode(canvas);
            document.getElementById('btn-dark-mode').classList.toggle('active', dark);
        });

        // Wire thickness controls
        document.getElementById('btn-wire-thinner').addEventListener('click', () => _changeWireThickness(-0.5));
        document.getElementById('btn-wire-thicker').addEventListener('click', () => _changeWireThickness(0.5));
    }

    function _changeWireThickness(delta) {
        // Check for selected label pill first
        const sel = canvas.getActiveObject();
        if (sel && sel._isLabelPill) {
            const newSw = Math.max(0, Math.min(WIRE_MAX_STROKE, (sel._labelStrokeWidth || 1.5) + delta));
            const newLabel = Labels.updateStrokeWidth(sel, newSw);
            if (newLabel) _updateWireThicknessLabel(newLabel._labelStrokeWidth);
            return;
        }

        const aw = Wires.getActiveWire();
        if (aw) {
            // Change selected wire's thickness
            const newSw = Math.max(WIRE_MIN_STROKE, Math.min(WIRE_MAX_STROKE, aw._wireStrokeWidth + delta));
            Wires.setActiveWireStrokeWidth(canvas, newSw);
            _updateWireThicknessLabel(newSw);
        } else {
            // Change drawing thickness
            Wires.setStrokeWidth(Wires.getStrokeWidth() + delta);
            savedDrawThickness = Wires.getStrokeWidth();
            _updateWireThicknessLabel();
        }
    }

    function _updateWireThicknessLabel(override) {
        const label = document.getElementById('wire-thickness-label');
        if (label) label.textContent = (override !== undefined ? override : Wires.getStrokeWidth()).toFixed(1);
    }

    function _showWireThicknessGroup(show) {
        document.getElementById('wire-thickness-group').style.display = show ? '' : 'none';
    }

    // ── Init ────────────────────────────────────────────────
    function boot() {
        canvas = initCanvas();
        Grid.draw(canvas);
        ColorPicker.init(() => {
            // Color change callback — update active wire, text, or label color
            const color = ColorPicker.getColor();
            const aw = Wires.getActiveWire();
            if (aw) {
                Wires.setActiveWireColor(canvas, color);
            }
            const sel = canvas.getActiveObject();
            if (sel && sel._isLabelPill) {
                Labels.updateColor(sel, color);
            } else if (sel && sel._isLabel) {
                sel.set('fill', color);
                canvas.requestRenderAll();
            }
        });
        Components.init(canvas);
        Wires.init(canvas);
        TextTool.init(canvas);
        Labels.init(canvas);
        IO.init(canvas);
        bindToolbar();
        bindKeyboard();
        bindCanvasEvents();
        bindZoom();
        bindPan();
        setMode(MODE.SELECT);
        _updateWireThicknessLabel();
        // Capture initial empty state so first undo has something to revert to
        lastSavedState = _captureState();
    }

    // Start when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
