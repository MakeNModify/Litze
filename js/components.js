// ─── Components Module ─────────────────────────────────────
// Handles component image loading, pin configuration modal,
// placement on canvas, and double-click re-editing.
// Components have unique IDs for wire connection tracking.

const Components = (() => {
    let croppedImageData = null;
    let pinClicks = [];         // {x, y} clicks on pin canvas
    let pinRows = [];           // [{p1, p2, count}, ...]
    let currentRow = null;
    let editingComponent = null; // set when double-clicking an existing component
    let pinCanvasCtx = null;
    let pinCanvasImg = null;     // Image element for the pin canvas
    let nextComponentId = 1;     // auto-increment for unique IDs

    // ── Crop state ──
    let cropImg = null;          // Image element for crop canvas
    let cropZoom = 1;
    let cropPanX = 0, cropPanY = 0;
    let cropBaseScale = 1;
    let cropRect = null;         // { x, y, w, h } in image pixels
    let cropCanvas = null;
    let cropCtx = null;
    let cropDrag = null;         // null | 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w'
    let cropDragStart = null;
    let cropPanning = false;
    let cropPanStart = null;

    function init(canvas) {
        _bindButtons(canvas);
    }

    function _bindButtons(canvas) {
        document.getElementById('btn-add-component').addEventListener('click', () => {
            editingComponent = null;
            document.getElementById('file-input').click();
        });

        document.getElementById('file-input').addEventListener('change', e => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = ev => {
                _openCropStep(ev.target.result, canvas);
            };
            reader.readAsDataURL(file);
            e.target.value = ''; // reset so same file can be re-selected
        });

        document.getElementById('btn-skip-crop').addEventListener('click', () => {
            // Use full image without cropping
            croppedImageData = cropImg ? cropImg.src : '';
            _openPinStep(canvas);
        });

        document.getElementById('btn-apply-crop').addEventListener('click', () => {
            if (cropImg && cropRect) {
                // Extract crop region from original image
                const offscreen = document.createElement('canvas');
                offscreen.width = Math.round(cropRect.w);
                offscreen.height = Math.round(cropRect.h);
                const octx = offscreen.getContext('2d');
                octx.drawImage(cropImg,
                    cropRect.x, cropRect.y, cropRect.w, cropRect.h,
                    0, 0, cropRect.w, cropRect.h);
                croppedImageData = offscreen.toDataURL('image/png');
            }
            _openPinStep(canvas);
        });

        document.getElementById('btn-back-crop').addEventListener('click', () => {
            document.getElementById('pin-step').classList.add('hidden');
            document.getElementById('crop-step').classList.remove('hidden');
            _openCropStep(croppedImageData || (cropImg ? cropImg.src : ''), canvas);
        });

        document.getElementById('btn-confirm-row').addEventListener('click', () => {
            const count = parseInt(document.getElementById('pin-count').value);
            if (pinClicks.length >= 2 && count >= 1) {
                pinRows = [{
                    p1: pinClicks[0],
                    p2: pinClicks[1],
                    count: count,
                }];
                _placeComponent(canvas);
            }
        });

        // Update live preview when pin count changes
        document.getElementById('pin-count').addEventListener('input', () => {
            _drawPinCanvas();
        });

        document.getElementById('modal-close').addEventListener('click', _closeModal);
        document.getElementById('modal-overlay').addEventListener('click', e => {
            if (e.target === e.currentTarget) _closeModal();
        });
    }

    // ── Crop Step ───────────────────────────────────────────
    function _openCropStep(dataURL, canvas) {
        const overlay = document.getElementById('modal-overlay');
        overlay.classList.remove('hidden');
        document.getElementById('crop-step').classList.remove('hidden');
        document.getElementById('pin-step').classList.add('hidden');

        const container = document.getElementById('crop-container');
        cropCanvas = document.getElementById('crop-canvas');

        // Replace canvas to clear old event listeners
        const fresh = cropCanvas.cloneNode(true);
        container.replaceChild(fresh, cropCanvas);
        cropCanvas = fresh;
        cropCtx = cropCanvas.getContext('2d');

        const img = new Image();
        img.onload = () => {
            cropImg = img;

            // Canvas always fills container width with a fixed height
            const canvasW = container.clientWidth || 660;
            const canvasH = Math.round(window.innerHeight * 0.5);
            cropCanvas.width = canvasW;
            cropCanvas.height = canvasH;

            // Scale image to fit inside the canvas area
            cropBaseScale = Math.min(canvasW / img.width, canvasH / img.height, 1);
            cropZoom = 1;

            // Center the image in the canvas
            const imgDispW = img.width * cropBaseScale;
            const imgDispH = img.height * cropBaseScale;
            cropPanX = (canvasW - imgDispW) / 2;
            cropPanY = (canvasH - imgDispH) / 2;

            // Default crop rect = full image
            cropRect = { x: 0, y: 0, w: img.width, h: img.height };

            _drawCropCanvas();
        };
        img.src = dataURL;

        // ── Helper: image coords from mouse ──
        function _mouseToImg(e) {
            const rect = cropCanvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            const s = cropBaseScale * cropZoom;
            return {
                imgX: (mx - cropPanX) / s,
                imgY: (my - cropPanY) / s,
                mx, my
            };
        }

        // ── Helper: image coords to screen ──
        function _imgToScreen(ix, iy) {
            const s = cropBaseScale * cropZoom;
            return { x: ix * s + cropPanX, y: iy * s + cropPanY };
        }

        // ── Hit test for crop handles/edges ──
        const HANDLE_R = 8;
        function _hitCrop(mx, my) {
            if (!cropRect) return null;
            const tl = _imgToScreen(cropRect.x, cropRect.y);
            const br = _imgToScreen(cropRect.x + cropRect.w, cropRect.y + cropRect.h);

            // Corner handles
            if (Math.abs(mx - tl.x) < HANDLE_R && Math.abs(my - tl.y) < HANDLE_R) return 'nw';
            if (Math.abs(mx - br.x) < HANDLE_R && Math.abs(my - tl.y) < HANDLE_R) return 'ne';
            if (Math.abs(mx - tl.x) < HANDLE_R && Math.abs(my - br.y) < HANDLE_R) return 'sw';
            if (Math.abs(mx - br.x) < HANDLE_R && Math.abs(my - br.y) < HANDLE_R) return 'se';

            // Edge handles (midpoints)
            const midX = (tl.x + br.x) / 2, midY = (tl.y + br.y) / 2;
            if (Math.abs(mx - midX) < HANDLE_R && Math.abs(my - tl.y) < HANDLE_R) return 'n';
            if (Math.abs(mx - midX) < HANDLE_R && Math.abs(my - br.y) < HANDLE_R) return 's';
            if (Math.abs(mx - tl.x) < HANDLE_R && Math.abs(my - midY) < HANDLE_R) return 'w';
            if (Math.abs(mx - br.x) < HANDLE_R && Math.abs(my - midY) < HANDLE_R) return 'e';

            // Inside crop rect = move
            if (mx >= tl.x && mx <= br.x && my >= tl.y && my <= br.y) return 'move';

            return null;
        }

        function _getCursor(hit) {
            switch (hit) {
                case 'nw': case 'se': return 'nwse-resize';
                case 'ne': case 'sw': return 'nesw-resize';
                case 'n': case 's': return 'ns-resize';
                case 'e': case 'w': return 'ew-resize';
                case 'move': return 'move';
                default: return 'crosshair';
            }
        }

        // ── Zoom from mouse pointer ──
        cropCanvas.addEventListener('wheel', e => {
            e.preventDefault();
            const rect = cropCanvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            const oldZoom = cropZoom;
            const delta = e.deltaY > 0 ? 0.9 : 1.1;
            cropZoom = Math.max(0.25, Math.min(20, cropZoom * delta));
            cropPanX = mx - (mx - cropPanX) * (cropZoom / oldZoom);
            cropPanY = my - (my - cropPanY) * (cropZoom / oldZoom);
            _drawCropCanvas();
        }, { passive: false });

        // ── Mouse interactions ──
        cropCanvas.addEventListener('mousedown', e => {
            // Middle mouse = pan
            if (e.button === 1 || (e.button === 0 && e.altKey)) {
                cropPanning = true;
                cropPanStart = { x: e.clientX - cropPanX, y: e.clientY - cropPanY };
                cropCanvas.style.cursor = 'grabbing';
                e.preventDefault();
                return;
            }
            if (e.button !== 0) return;

            const rect = cropCanvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            const hit = _hitCrop(mx, my);

            if (hit) {
                cropDrag = hit;
                cropDragStart = { mx, my, rect: { ...cropRect } };
                cropCanvas.style.cursor = _getCursor(hit);
            } else {
                // Start new crop rect from scratch
                const { imgX, imgY } = _mouseToImg(e);
                cropRect = { x: imgX, y: imgY, w: 0, h: 0 };
                cropDrag = 'se'; // dragging bottom-right corner
                cropDragStart = { mx, my, rect: { ...cropRect } };
            }
            e.preventDefault();
        });

        cropCanvas.addEventListener('mousemove', e => {
            if (cropPanning && cropPanStart) {
                cropPanX = e.clientX - cropPanStart.x;
                cropPanY = e.clientY - cropPanStart.y;
                _drawCropCanvas();
                return;
            }

            const rect = cropCanvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;

            if (cropDrag && cropDragStart) {
                const s = cropBaseScale * cropZoom;
                const dxImg = (mx - cropDragStart.mx) / s;
                const dyImg = (my - cropDragStart.my) / s;
                const r = cropDragStart.rect;

                switch (cropDrag) {
                    case 'move':
                        cropRect.x = r.x + dxImg;
                        cropRect.y = r.y + dyImg;
                        break;
                    case 'nw':
                        cropRect.x = r.x + dxImg;
                        cropRect.y = r.y + dyImg;
                        cropRect.w = r.w - dxImg;
                        cropRect.h = r.h - dyImg;
                        break;
                    case 'ne':
                        cropRect.y = r.y + dyImg;
                        cropRect.w = r.w + dxImg;
                        cropRect.h = r.h - dyImg;
                        break;
                    case 'sw':
                        cropRect.x = r.x + dxImg;
                        cropRect.w = r.w - dxImg;
                        cropRect.h = r.h + dyImg;
                        break;
                    case 'se':
                        cropRect.w = r.w + dxImg;
                        cropRect.h = r.h + dyImg;
                        break;
                    case 'n':
                        cropRect.y = r.y + dyImg;
                        cropRect.h = r.h - dyImg;
                        break;
                    case 's':
                        cropRect.h = r.h + dyImg;
                        break;
                    case 'w':
                        cropRect.x = r.x + dxImg;
                        cropRect.w = r.w - dxImg;
                        break;
                    case 'e':
                        cropRect.w = r.w + dxImg;
                        break;
                }
                // Normalize negative dimensions (dragging past origin)
                if (cropRect.w < 0) { cropRect.x += cropRect.w; cropRect.w = -cropRect.w; }
                if (cropRect.h < 0) { cropRect.y += cropRect.h; cropRect.h = -cropRect.h; }

                _drawCropCanvas();
                return;
            }

            // Hover cursor
            const hit = _hitCrop(mx, my);
            cropCanvas.style.cursor = _getCursor(hit);
        });

        const _endDrag = (e) => {
            if (cropPanning) {
                cropPanning = false;
                cropPanStart = null;
                cropCanvas.style.cursor = 'crosshair';
                return;
            }
            if (cropDrag) {
                // Clamp crop rect to image bounds
                if (cropRect) {
                    cropRect.x = Math.max(0, cropRect.x);
                    cropRect.y = Math.max(0, cropRect.y);
                    cropRect.w = Math.min(cropImg.width - cropRect.x, cropRect.w);
                    cropRect.h = Math.min(cropImg.height - cropRect.y, cropRect.h);
                    if (cropRect.w < 1 || cropRect.h < 1) {
                        cropRect = { x: 0, y: 0, w: cropImg.width, h: cropImg.height };
                    }
                }
                cropDrag = null;
                cropDragStart = null;
                _drawCropCanvas();
            }
        };
        cropCanvas.addEventListener('mouseup', _endDrag);
        cropCanvas.addEventListener('mouseleave', _endDrag);

        // Prevent middle-click auto-scroll
        cropCanvas.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
    }

    // ── Draw Crop Canvas ──
    function _drawCropCanvas() {
        if (!cropCtx || !cropImg) return;
        const c = cropCanvas;
        const ctx = cropCtx;
        const s = cropBaseScale * cropZoom;

        ctx.clearRect(0, 0, c.width, c.height);

        // Background
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);

        // Draw image
        ctx.save();
        ctx.translate(cropPanX, cropPanY);
        ctx.scale(cropZoom, cropZoom);
        ctx.drawImage(cropImg, 0, 0, cropImg.width * cropBaseScale, cropImg.height * cropBaseScale);
        ctx.restore();

        if (!cropRect) return;

        // Convert crop rect to screen coords
        const tl = { x: cropRect.x * s + cropPanX, y: cropRect.y * s + cropPanY };
        const size = { w: cropRect.w * s, h: cropRect.h * s };

        // Dim outside crop area
        ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
        // Top
        ctx.fillRect(0, 0, c.width, tl.y);
        // Bottom
        ctx.fillRect(0, tl.y + size.h, c.width, c.height - tl.y - size.h);
        // Left
        ctx.fillRect(0, tl.y, tl.x, size.h);
        // Right
        ctx.fillRect(tl.x + size.w, tl.y, c.width - tl.x - size.w, size.h);

        // Crop border
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.strokeRect(tl.x, tl.y, size.w, size.h);

        // Rule of thirds grid
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1;
        for (let i = 1; i <= 2; i++) {
            const xOff = tl.x + (size.w / 3) * i;
            const yOff = tl.y + (size.h / 3) * i;
            ctx.beginPath(); ctx.moveTo(xOff, tl.y); ctx.lineTo(xOff, tl.y + size.h); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(tl.x, yOff); ctx.lineTo(tl.x + size.w, yOff); ctx.stroke();
        }

        // Corner & edge handles
        const handles = [
            { x: tl.x, y: tl.y },                              // nw
            { x: tl.x + size.w, y: tl.y },                     // ne
            { x: tl.x, y: tl.y + size.h },                     // sw
            { x: tl.x + size.w, y: tl.y + size.h },            // se
            { x: tl.x + size.w / 2, y: tl.y },                 // n
            { x: tl.x + size.w / 2, y: tl.y + size.h },        // s
            { x: tl.x, y: tl.y + size.h / 2 },                 // w
            { x: tl.x + size.w, y: tl.y + size.h / 2 },        // e
        ];
        ctx.fillStyle = '#0078d4';
        handles.forEach(h => {
            ctx.beginPath();
            ctx.arc(h.x, h.y, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1.5;
            ctx.stroke();
        });
    }

    // ── Pin Step ────────────────────────────────────────────
    let pinZoom = 1;          // current zoom level for pin canvas
    let pinBaseScale = 1;     // base scale to fit image in container
    let pinPanX = 0;          // pan offset in CSS pixels
    let pinPanY = 0;
    let pinDragging = -1;     // index of point being dragged (-1 = none)
    let pinPanning = false;   // middle-button / alt-drag panning
    let pinPanStart = null;

    function _openPinStep(canvas) {
        document.getElementById('crop-step').classList.add('hidden');
        document.getElementById('pin-step').classList.remove('hidden');
        document.getElementById('pin-preview-container').classList.add('hidden');
        document.getElementById('btn-confirm-row').disabled = true;

        // Reset state only if not editing
        if (!editingComponent) {
            pinClicks = [];
            pinRows = [];
        }

        _renderPinRows();

        // Remove old handlers by replacing element (cloneNode trick)
        const oldPinCanvas = document.getElementById('pin-canvas');
        const newCanvas = oldPinCanvas.cloneNode(true);
        oldPinCanvas.parentNode.replaceChild(newCanvas, oldPinCanvas);
        pinCanvasCtx = newCanvas.getContext('2d');

        const img = new Image();
        img.onload = () => {
            pinCanvasImg = img;

            // Canvas fills container width with fixed height
            const pinContainer = document.getElementById('pin-canvas-container');
            const canvasW = pinContainer.clientWidth || 700;
            const canvasH = Math.round(window.innerHeight * 0.45);
            newCanvas.width = canvasW;
            newCanvas.height = canvasH;

            pinBaseScale = Math.min(canvasW / img.width, canvasH / img.height, 1);
            pinZoom = 1;

            // Center the image
            const imgDispW = img.width * pinBaseScale;
            const imgDispH = img.height * pinBaseScale;
            pinPanX = (canvasW - imgDispW) / 2;
            pinPanY = (canvasH - imgDispH) / 2;

            newCanvas.dataset.scale = pinBaseScale;
            _drawPinCanvas();
        };
        img.src = croppedImageData;

        // ── Mouse wheel zoom ──
        newCanvas.addEventListener('wheel', e => {
            e.preventDefault();
            const rect = newCanvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;

            const oldZoom = pinZoom;
            const delta = e.deltaY > 0 ? 0.9 : 1.1;
            pinZoom = Math.max(0.5, Math.min(8, pinZoom * delta));

            // Zoom toward mouse pointer
            pinPanX = mx - (mx - pinPanX) * (pinZoom / oldZoom);
            pinPanY = my - (my - pinPanY) * (pinZoom / oldZoom);

            _drawPinCanvas();
        }, { passive: false });

        // ── Helper: convert mouse event to image-space coords ──
        function _mouseToImg(e) {
            const rect = newCanvas.getBoundingClientRect();
            const mx = e.clientX - rect.left;
            const my = e.clientY - rect.top;
            const s = pinBaseScale * pinZoom;
            return {
                x: (mx - pinPanX) / s * pinBaseScale,
                y: (my - pinPanY) / s * pinBaseScale,
                mx, my,
            };
        }

        // ── Helper: find if mouse is near a click point ──
        function _hitTest(imgX, imgY) {
            const hitR = 7 / (pinBaseScale * pinZoom) * pinBaseScale; // ~7 CSS px
            for (let i = 0; i < pinClicks.length; i++) {
                const dx = pinClicks[i].x - imgX;
                const dy = pinClicks[i].y - imgY;
                if (Math.sqrt(dx * dx + dy * dy) <= hitR) return i;
            }
            return -1;
        }

        // ── Mouse down: start drag or place point ──
        newCanvas.addEventListener('mousedown', e => {
            if (e.button === 1 || (e.button === 0 && e.altKey)) {
                // Middle click or alt+click: pan
                pinPanning = true;
                pinPanStart = { x: e.clientX - pinPanX, y: e.clientY - pinPanY };
                newCanvas.style.cursor = 'grabbing';
                e.preventDefault();
                return;
            }
            if (e.button !== 0) return;

            const { x, y } = _mouseToImg(e);
            const hit = _hitTest(x, y);

            if (hit >= 0) {
                // Start dragging existing point
                pinDragging = hit;
                newCanvas.style.cursor = 'grabbing';
            } else if (pinClicks.length < 2) {
                // Place new point
                pinClicks.push({ x, y });
                _drawPinCanvas();
                if (pinClicks.length === 2) {
                    document.getElementById('btn-confirm-row').disabled = false;
                    document.getElementById('pin-instructions').innerHTML =
                        '<p>Drag points to adjust. Set pin count and click <strong>Confirm &amp; Place</strong>.</p>';
                }
            }
        });

        // ── Mouse move: drag point or pan ──
        newCanvas.addEventListener('mousemove', e => {
            if (pinPanning && pinPanStart) {
                pinPanX = e.clientX - pinPanStart.x;
                pinPanY = e.clientY - pinPanStart.y;
                _drawPinCanvas();
                return;
            }
            if (pinDragging >= 0) {
                const { x, y } = _mouseToImg(e);
                pinClicks[pinDragging] = { x, y };
                _drawPinCanvas();
                return;
            }
            // Cursor hint
            const { x, y } = _mouseToImg(e);
            const hit = _hitTest(x, y);
            newCanvas.style.cursor = hit >= 0 ? 'grab' : 'crosshair';
        });

        // ── Mouse up: finish drag ──
        newCanvas.addEventListener('mouseup', e => {
            if (pinPanning) {
                pinPanning = false;
                pinPanStart = null;
                newCanvas.style.cursor = 'crosshair';
                return;
            }
            if (pinDragging >= 0) {
                pinDragging = -1;
                newCanvas.style.cursor = 'crosshair';
            }
        });

        // Cancel drag if mouse leaves canvas
        newCanvas.addEventListener('mouseleave', () => {
            if (pinDragging >= 0) { pinDragging = -1; }
            if (pinPanning) { pinPanning = false; pinPanStart = null; }
            newCanvas.style.cursor = 'crosshair';
        });

        document.getElementById('pin-instructions').innerHTML =
            '<p>Click the <strong>center of the first pin</strong>, then the <strong>center of the last pin</strong>. Scroll to zoom.</p>';

        if (pinRows.length > 0) {
            // Re-editing: populate clicks from existing row
            pinClicks = [{ ...pinRows[0].p1 }, { ...pinRows[0].p2 }];
            document.getElementById('pin-count').value = pinRows[0].count;
            document.getElementById('btn-confirm-row').disabled = false;
            document.getElementById('pin-instructions').innerHTML =
                '<p>Drag points to adjust. Set pin count and click <strong>Confirm &amp; Place</strong>.</p>';
        }
    }

    function _drawPinCanvas() {
        if (!pinCanvasCtx || !pinCanvasImg) return;
        const c = document.getElementById('pin-canvas');
        const ctx = pinCanvasCtx;
        const s = pinBaseScale * pinZoom;

        ctx.clearRect(0, 0, c.width, c.height);

        ctx.save();
        ctx.translate(pinPanX, pinPanY);
        ctx.scale(pinZoom, pinZoom);
        // Draw image at base scale
        ctx.drawImage(pinCanvasImg, 0, 0,
            pinCanvasImg.width * pinBaseScale,
            pinCanvasImg.height * pinBaseScale);
        ctx.restore();

        // ── Draw current clicks and live pin preview ──
        const dotR = 6;
        const pinR = 4;

        // Draw line + interpolated pins when 2 clicks exist
        if (pinClicks.length === 2) {
            const p1 = pinClicks[0], p2 = pinClicks[1];
            const sx1 = p1.x / pinBaseScale * s + pinPanX;
            const sy1 = p1.y / pinBaseScale * s + pinPanY;
            const sx2 = p2.x / pinBaseScale * s + pinPanX;
            const sy2 = p2.y / pinBaseScale * s + pinPanY;

            // Dashed line
            ctx.strokeStyle = '#ffff00';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(sx1, sy1);
            ctx.lineTo(sx2, sy2);
            ctx.stroke();
            ctx.setLineDash([]);

            // Interpolated pin dots
            const count = parseInt(document.getElementById('pin-count').value) || 2;
            for (let i = 0; i < count; i++) {
                const t = count === 1 ? 0 : i / (count - 1);
                const px = sx1 + (sx2 - sx1) * t;
                const py = sy1 + (sy2 - sy1) * t;
                ctx.fillStyle = 'rgba(0, 150, 255, 0.7)';
                ctx.beginPath();
                ctx.arc(px, py, pinR, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#000';
                ctx.lineWidth = 0.8;
                ctx.stroke();
            }
        }

        // Draw click markers on top
        pinClicks.forEach((p, i) => {
            const sx = p.x / pinBaseScale * s + pinPanX;
            const sy = p.y / pinBaseScale * s + pinPanY;
            ctx.fillStyle = i === 0 ? '#00ff00' : '#ff0000';
            ctx.beginPath();
            ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#000';
            ctx.lineWidth = 1.5;
            ctx.stroke();
        });
    }

    function _drawPinRow(ctx, row, scale, color) {
        const { p1, p2, count } = row;
        for (let i = 0; i < count; i++) {
            const t = count === 1 ? 0 : i / (count - 1);
            const px = p1.x + (p2.x - p1.x) * t;
            const py = p1.y + (p2.y - p1.y) * t;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(px, py, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#000';
            ctx.lineWidth = 1;
            ctx.stroke();
        }
    }

    function _renderPinRows() {
        const list = document.getElementById('pin-rows-list');
        list.innerHTML = '';
        pinRows.forEach((row, i) => {
            const div = document.createElement('div');
            div.className = 'pin-row-item';
            div.innerHTML = `Row ${i + 1}: ${row.count} pins <span class="remove-row" data-idx="${i}">&times;</span>`;
            list.appendChild(div);
        });
        list.querySelectorAll('.remove-row').forEach(btn => {
            btn.addEventListener('click', () => {
                pinRows.splice(parseInt(btn.dataset.idx), 1);
                _renderPinRows();
                _drawPinCanvas();
            });
        });
    }

    // ── Preview ─────────────────────────────────────────────
    function _updatePreview() {
        if (pinRows.length === 0) return;
        document.getElementById('pin-preview-container').classList.remove('hidden');
        const pvCanvas = document.getElementById('pin-preview-canvas');
        const ctx = pvCanvas.getContext('2d');
        const pinCanvasEl = document.getElementById('pin-canvas');
        const imgScale = parseFloat(pinCanvasEl.dataset.scale) || 1;

        // Calculate the scale factor: we want pin spacing to match GRID_PX
        const firstRow = pinRows[0];
        const dx = (firstRow.p2.x - firstRow.p1.x) / imgScale;
        const dy = (firstRow.p2.y - firstRow.p1.y) / imgScale;
        const pixelSpacing = Math.sqrt(dx * dx + dy * dy) / (firstRow.count - 1 || 1);
        const scaleFactor = GRID_PX / pixelSpacing;

        // Compute the first pin position in the scaled image
        const firstPinX = (firstRow.p1.x / imgScale) * scaleFactor;
        const firstPinY = (firstRow.p1.y / imgScale) * scaleFactor;

        // Choose offset so the first pin snaps exactly to a grid intersection
        const offsetX = GRID_PX * 2 + (Grid.snapToGrid(firstPinX) - firstPinX);
        const offsetY = GRID_PX * 2 + (Grid.snapToGrid(firstPinY) - firstPinY);

        const pvW = Math.round(pinCanvasImg.width * scaleFactor + offsetX) + GRID_PX * 2;
        const pvH = Math.round(pinCanvasImg.height * scaleFactor + offsetY) + GRID_PX * 2;
        pvCanvas.width = Math.min(pvW, 700);
        pvCanvas.height = Math.min(pvH, 400);

        // Draw mini grid
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, pvCanvas.width, pvCanvas.height);
        ctx.strokeStyle = GRID_COLOR;
        ctx.lineWidth = 0.5;
        for (let x = 0; x <= pvCanvas.width; x += GRID_PX) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, pvCanvas.height); ctx.stroke();
        }
        for (let y = 0; y <= pvCanvas.height; y += GRID_PX) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(pvCanvas.width, y); ctx.stroke();
        }

        // Draw scaled image
        ctx.drawImage(pinCanvasImg, offsetX, offsetY,
            pinCanvasImg.width * scaleFactor,
            pinCanvasImg.height * scaleFactor);

        // Draw pins on grid
        pinRows.forEach((row, ri) => {
            const { p1, p2, count } = row;
            for (let i = 0; i < count; i++) {
                const t = count === 1 ? 0 : i / (count - 1);
                const px = ((p1.x + (p2.x - p1.x) * t) / imgScale) * scaleFactor + offsetX;
                const py = ((p1.y + (p2.y - p1.y) * t) / imgScale) * scaleFactor + offsetY;
                // These should already land on grid thanks to our offset calculation
                const sx = Grid.snapToGrid(px);
                const sy = Grid.snapToGrid(py);
                ctx.fillStyle = `hsl(${ri * 120}, 70%, 50%)`;
                ctx.beginPath();
                ctx.arc(sx, sy, PIN_RADIUS + 1, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = '#000';
                ctx.lineWidth = 1;
                ctx.stroke();
            }
        });
    }

    // ── Place Component on Canvas ───────────────────────────
    function _placeComponent(canvas) {
        if (pinRows.length === 0) return;

        const pinCanvasEl = document.getElementById('pin-canvas');
        const imgScale = parseFloat(pinCanvasEl.dataset.scale) || 1;

        // Compute scale factor from first row
        const firstRow = pinRows[0];
        const dx = (firstRow.p2.x - firstRow.p1.x) / imgScale;
        const dy = (firstRow.p2.y - firstRow.p1.y) / imgScale;
        const pixelSpacing = Math.sqrt(dx * dx + dy * dy) / (firstRow.count - 1 || 1);
        const scaleFactor = GRID_PX / pixelSpacing;

        // Calculate all pin positions relative to image top-left (in canvas coords)
        const allPins = [];
        pinRows.forEach((row) => {
            const { p1, p2, count } = row;
            for (let i = 0; i < count; i++) {
                const t = count === 1 ? 0 : i / (count - 1);
                const relX = ((p1.x + (p2.x - p1.x) * t) / imgScale) * scaleFactor;
                const relY = ((p1.y + (p2.y - p1.y) * t) / imgScale) * scaleFactor;
                allPins.push({ x: relX, y: relY });
            }
        });

        // Load image into fabric
        fabric.Image.fromURL(croppedImageData, img => {
            img.scaleX = scaleFactor;
            img.scaleY = scaleFactor;

            // Group image only (no pin markers — pins are invisible)
            const compId = nextComponentId++;
            const group = new fabric.Group([img], {
                left: 0,
                top: 0,
                _isComponent: true,
                _componentId: compId,
                _pinData: pinRows.map(r => ({
                    p1: { x: r.p1.x / imgScale, y: r.p1.y / imgScale },
                    p2: { x: r.p2.x / imgScale, y: r.p2.y / imgScale },
                    count: r.count,
                })),
                _scaleFactor: scaleFactor,
                _imageData: croppedImageData,
                _pins: allPins, // relative to group top-left
                hasControls: false,
                lockScalingX: true,
                lockScalingY: true,
                borderColor: '#2196F3',
                borderScaleFactor: 2,
                padding: 4,
                cornerStyle: 'circle',
            });

            // If editing an existing component, replace it
            if (editingComponent) {
                group.left = editingComponent.left;
                group.top = editingComponent.top;
                group.angle = editingComponent.angle;
                group._componentId = editingComponent._componentId; // keep same ID for wire connections
                canvas.remove(editingComponent);
                editingComponent = null;
            } else {
                // Place near center of visible area, snapped by first pin
                group.left = canvas.getWidth() / 2 - group.width / 2;
                group.top = canvas.getHeight() / 2 - group.height / 2;
            }

            // Snap using first pin position (pin-based snapping)
            _snapComponentByPins(group);

            canvas.add(group);
            canvas.setActiveObject(group);
            canvas.requestRenderAll();

            _closeModal();
        });
    }

    /** Snap a component so its first pin lands on a grid point */
    function _snapComponentByPins(group) {
        if (!group._pins || group._pins.length === 0) return;
        const firstPin = group._pins[0];
        const localX = firstPin.x - group.width / 2;
        const localY = firstPin.y - group.height / 2;
        // Get absolute position of first pin using Fabric's transform
        const matrix = group.calcTransformMatrix();
        const absPoint = fabric.util.transformPoint(new fabric.Point(localX, localY), matrix);
        // Where it should snap to
        const snappedX = Grid.snapToGrid(absPoint.x);
        const snappedY = Grid.snapToGrid(absPoint.y);
        // Adjust group position by the difference
        group.left += (snappedX - absPoint.x);
        group.top += (snappedY - absPoint.y);
    }

    /** Snap on move — call from object:moving handler */
    function snapComponentOnMove(group) {
        _snapComponentByPins(group);
    }

    /** Get the absolute pin positions for a component on the canvas */
    function getPinPositions(component) {
        if (!component || !component._isComponent || !component._pins) return [];
        const matrix = component.calcTransformMatrix();

        return component._pins.map(p => {
            const localX = p.x - component.width / 2;
            const localY = p.y - component.height / 2;
            const abs = fabric.util.transformPoint(new fabric.Point(localX, localY), matrix);
            return {
                x: Grid.snapToGrid(abs.x),
                y: Grid.snapToGrid(abs.y),
            };
        });
    }

    /** Convert an absolute canvas point to a component's local coordinates */
    function absoluteToLocal(component, absX, absY) {
        const matrix = component.calcTransformMatrix();
        const inv = fabric.util.invertTransform(matrix);
        const local = fabric.util.transformPoint(new fabric.Point(absX, absY), inv);
        return { x: local.x, y: local.y };
    }

    /** Convert a local point in component space to absolute canvas coordinates */
    function localToAbsolute(component, localX, localY) {
        const matrix = component.calcTransformMatrix();
        const abs = fabric.util.transformPoint(new fabric.Point(localX, localY), matrix);
        return { x: abs.x, y: abs.y };
    }

    /** Find the nearest pin to a point, within a threshold */
    function findNearestPin(canvas, x, y, threshold) {
        threshold = threshold || GRID_PX;
        let best = null, bestDist = Infinity;

        canvas.getObjects().forEach(obj => {
            if (!obj._isComponent) return;
            const pins = getPinPositions(obj);
            pins.forEach((p, i) => {
                const d = Math.sqrt((p.x - x) ** 2 + (p.y - y) ** 2);
                if (d < bestDist && d <= threshold) {
                    const localX = obj._pins[i].x - obj.width / 2;
                    const localY = obj._pins[i].y - obj.height / 2;
                    bestDist = d;
                    best = { x: p.x, y: p.y, component: obj, pinIndex: i, localX, localY };
                }
            });
        });
        return best;
    }

    /** Find the component under a point (for arbitrary connection) */
    function findComponentAt(canvas, x, y) {
        const objects = canvas.getObjects();
        for (let i = objects.length - 1; i >= 0; i--) {
            const obj = objects[i];
            if (!obj._isComponent) continue;
            if (obj.containsPoint(new fabric.Point(x, y))) {
                return obj;
            }
        }
        return null;
    }

    /** Open edit dialog for an existing component */
    function editComponent(component, canvas) {
        if (!component._isComponent) return;
        editingComponent = component;

        // Recover pin data
        croppedImageData = component._imageData;
        const imgScaleFactor = component._scaleFactor;

        // Reconstruct pinRows from _pinData
        pinRows = (component._pinData || []).map(r => ({
            p1: { x: r.p1.x * imgScaleFactor / GRID_PX * GRID_PX, y: r.p1.y * imgScaleFactor / GRID_PX * GRID_PX },
            p2: { x: r.p2.x * imgScaleFactor / GRID_PX * GRID_PX, y: r.p2.y * imgScaleFactor / GRID_PX * GRID_PX },
            count: r.count,
        }));
        pinClicks = [];

        _openPinStep(canvas);
        document.getElementById('modal-overlay').classList.remove('hidden');
    }

    function _closeModal() {
        document.getElementById('modal-overlay').classList.add('hidden');
        pinClicks = [];
        editingComponent = null;
        cropImg = null;
    }

    /** Duplicate a component and place the copy offset by one grid unit */
    function copyComponent(canvas, component) {
        if (!component || !component._isComponent) return null;

        const allPins = component._pins.map(p => ({ x: p.x, y: p.y }));
        const compId = nextComponentId++;

        fabric.Image.fromURL(component._imageData, img => {
            img.scaleX = component._scaleFactor;
            img.scaleY = component._scaleFactor;

            const group = new fabric.Group([img], {
                left: component.left + GRID_PX * 2,
                top: component.top + GRID_PX * 2,
                angle: component.angle || 0,
                _isComponent: true,
                _componentId: compId,
                _pinData: JSON.parse(JSON.stringify(component._pinData)),
                _scaleFactor: component._scaleFactor,
                _imageData: component._imageData,
                _pins: allPins,
                hasControls: false,
                lockScalingX: true,
                lockScalingY: true,
                borderColor: '#2196F3',
                borderScaleFactor: 2,
                padding: 4,
                cornerStyle: 'circle',
            });

            _snapComponentByPins(group);
            canvas.add(group);
            canvas.setActiveObject(group);
            canvas.requestRenderAll();
        });
    }

    /** Set the next ID counter (used when loading projects) */
    function setNextId(id) {
        nextComponentId = id;
    }

    function getNextId() {
        return nextComponentId;
    }

    return {
        init,
        getPinPositions,
        findNearestPin,
        findComponentAt,
        absoluteToLocal,
        localToAbsolute,
        editComponent,
        snapComponentOnMove,
        copyComponent,
        setNextId,
        getNextId,
    };
})();
