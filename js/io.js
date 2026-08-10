// ─── IO Module ─────────────────────────────────────────────
// Save/Load project JSON, Export PNG.

const IO = (() => {

    function init(canvas) {
        document.getElementById('btn-export').addEventListener('click', () => {
            document.getElementById('export-modal-overlay').classList.remove('hidden');
        });
        document.getElementById('export-modal-close').addEventListener('click', () => {
            document.getElementById('export-modal-overlay').classList.add('hidden');
        });
        document.getElementById('export-modal-overlay').addEventListener('click', e => {
            if (e.target === e.currentTarget)
                document.getElementById('export-modal-overlay').classList.add('hidden');
        });

        document.getElementById('btn-export-confirm').addEventListener('click', () => {
            _exportPNG(canvas);
            document.getElementById('export-modal-overlay').classList.add('hidden');
        });

        document.getElementById('btn-save').addEventListener('click', () => _saveJSON(canvas));

        document.getElementById('btn-load').addEventListener('click', () => {
            document.getElementById('load-input').click();
        });

        document.getElementById('load-input').addEventListener('change', e => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = ev => {
                _loadJSON(canvas, ev.target.result);
            };
            reader.readAsText(file);
            e.target.value = '';
        });
    }

    // ── Export PNG ───────────────────────────────────────────
    function _exportPNG(canvas) {
        const multiplier = parseInt(document.getElementById('export-multiplier').value) || 2;

        // Hide grid, deselect, hide wire handles/endpoints
        canvas.discardActiveObject();
        Wires.deselectWire(canvas);
        Grid.hide();

        // Hide wire endpoint dots for clean export
        const endpointDots = canvas.getObjects().filter(o => o._isWireEndpoint);
        endpointDots.forEach(o => o.set('visible', false));

        // Force white background for export
        const origBg = canvas.backgroundColor;
        canvas.backgroundColor = '#ffffff';

        canvas.requestRenderAll();

        // Small delay to let rendering finish
        setTimeout(() => {
            const dataURL = canvas.toDataURL({
                format: 'png',
                multiplier: multiplier,
                quality: 1,
            });

            // Trigger download
            const link = document.createElement('a');
            link.download = 'wiring-diagram.png';
            link.href = dataURL;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            // Restore grid and endpoint dots
            Grid.show();
            endpointDots.forEach(o => o.set('visible', true));
            canvas.backgroundColor = origBg;
            canvas.requestRenderAll();
        }, 100);
    }

    // ── Save JSON ───────────────────────────────────────────
    function _saveJSON(canvas) {
        canvas.discardActiveObject();
        Wires.deselectWire(canvas);
        canvas.requestRenderAll();

        // Collect custom data
        const projectData = {
            version: 2,
            canvasWidth: canvas.getWidth(),
            canvasHeight: canvas.getHeight(),
            gridSubdivision: Grid.getSubdivision(),
            currentColor: ColorPicker.getColor(),
            fontSize: TextTool.getFontSize(),
            wireStrokeWidth: Wires.getStrokeWidth(),
            darkMode: Grid.isDarkMode(),
            nextComponentId: Components.getNextId(),
            objects: [],
        };

        canvas.getObjects().forEach(obj => {
            if (Grid.isGridObject(obj)) return; // skip grid lines

            if (obj._isComponent) {
                projectData.objects.push({
                    type: 'component',
                    componentId: obj._componentId,
                    left: obj.left,
                    top: obj.top,
                    angle: obj.angle || 0,
                    imageData: obj._imageData,
                    pinData: obj._pinData,
                    scaleFactor: obj._scaleFactor,
                    pins: obj._pins,
                });
            } else if (obj._isWire) {
                projectData.objects.push({
                    type: 'wire',
                    points: obj._wirePoints,
                    color: obj._wireColor,
                    strokeWidth: obj._wireStrokeWidth || WIRE_STROKE_WIDTH,
                    connections: obj._wireConnections || [],
                });
            } else if (obj._isLabelPill) {
                projectData.objects.push(Labels.serialize(obj));
            } else if (obj._isLabel) {
                projectData.objects.push({
                    type: 'text',
                    left: obj.left,
                    top: obj.top,
                    text: obj.text,
                    fontSize: obj.fontSize,
                    fill: obj.fill,
                    angle: obj.angle || 0,
                });
            }
        });

        const json = JSON.stringify(projectData);
        const blob = new Blob([json], { type: 'application/json' });
        const link = document.createElement('a');
        link.download = 'litze-project.json';
        link.href = URL.createObjectURL(blob);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
    }

    // ── Load JSON ───────────────────────────────────────────
    function _loadJSON(canvas, jsonStr) {
        let data;
        try {
            data = JSON.parse(jsonStr);
        } catch {
            alert('Invalid project file.');
            return;
        }
        if (!data.version || !data.objects) {
            alert('Invalid project file format.');
            return;
        }

        // Clear canvas (except grid)
        const toRemove = canvas.getObjects().filter(o => !Grid.isGridObject(o));
        toRemove.forEach(o => canvas.remove(o));

        // Restore settings
        if (data.currentColor) ColorPicker.setColor(data.currentColor);
        if (data.fontSize) TextTool.setFontSize(data.fontSize);
        if (data.wireStrokeWidth) Wires.setStrokeWidth(data.wireStrokeWidth);
        if (data.nextComponentId) Components.setNextId(data.nextComponentId);
        Grid.setDarkMode(canvas, !!data.darkMode);
        document.getElementById('btn-dark-mode').classList.toggle('active', !!data.darkMode);

        // Rebuild objects
        let pending = 0;

        const checkDone = () => {
            if (pending <= 0) {
                Grid.draw(canvas); // re-send grid to back
                canvas.requestRenderAll();
            }
        };

        data.objects.forEach((obj) => {
            switch (obj.type) {
                case 'component':
                    pending++;
                    _rebuildComponent(canvas, obj, () => {
                        pending--;
                        checkDone();
                    });
                    break;

                case 'wire':
                    _rebuildWire(canvas, obj);
                    break;

                case 'labelPill':
                    _rebuildLabelPill(canvas, obj);
                    break;

                case 'text':
                    _rebuildText(canvas, obj);
                    break;
            }
        });

        if (pending === 0) checkDone();
    }

    function _rebuildComponent(canvas, data, callback) {
        fabric.Image.fromURL(data.imageData, img => {
            img.scaleX = data.scaleFactor;
            img.scaleY = data.scaleFactor;

            const group = new fabric.Group([img], {
                left: data.left,
                top: data.top,
                angle: data.angle || 0,
                _isComponent: true,
                _componentId: data.componentId || 0,
                _pinData: data.pinData,
                _scaleFactor: data.scaleFactor,
                _imageData: data.imageData,
                _pins: data.pins,
                hasControls: false,
                lockScalingX: true,
                lockScalingY: true,
                borderColor: '#2196F3',
                borderScaleFactor: 2,
                padding: 4,
                cornerStyle: 'circle',
            });

            canvas.add(group);
            if (callback) callback(group);
        });
    }

    function _rebuildWire(canvas, data) {
        const pts = data.points || [];
        if (pts.length < 2) return;
        const sw = data.strokeWidth || WIRE_STROKE_WIDTH;
        const conns = data.connections || pts.map(() => null);

        const wire = new fabric.Polyline(pts, {
            fill: 'transparent',
            stroke: data.color || '#e53935',
            strokeWidth: sw,
            selectable: true,
            evented: true,
            objectCaching: false,
            _isWire: true,
            _wireColor: data.color || '#e53935',
            _wireStrokeWidth: sw,
            _wirePoints: pts.map(p => ({ x: p.x, y: p.y })),
            _wireConnections: conns,
            _wireId: 'w_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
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
        Wires.addEndpointDots(canvas, wire);
        return wire;
    }

    function _rebuildText(canvas, data) {
        const text = new fabric.IText(data.text || 'Text', {
            left: data.left,
            top: data.top,
            fontSize: data.fontSize || TEXT_DEFAULT_SIZE,
            fill: data.fill || '#333',
            fontFamily: 'Arial, sans-serif',
            angle: data.angle || 0,
            _isLabel: true,
            hasControls: false,
            lockScalingX: true,
            lockScalingY: true,
            editable: true,
        });
        canvas.add(text);
        return text;
    }

    function _rebuildLabelPill(canvas, data) {
        const label = Labels.rebuildFromData(data);
        canvas.add(label);
        return label;
    }

    return { init };
})();
