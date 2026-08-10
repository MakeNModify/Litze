// ─── Color Picker Module ───────────────────────────────────
// HSV color wheel, brightness slider, swatches, hex input.

const ColorPicker = (() => {
    let currentColor = DEFAULT_COLORS[1].hex; // default red
    let hue = 0, sat = 1, val = 1;
    let wheelCtx, brightCtx;
    let onChangeCallback = null;
    let isWheelDown = false, isBrightDown = false;

    function init(onChange) {
        onChangeCallback = onChange;
        _buildSwatches();
        _initWheel();
        _initBrightness();
        _bindHexInput();
        _bindButtons();
        _updatePreview();
        _updateToolbarSwatch();
    }

    function getColor() { return currentColor; }

    function setColor(hex) {
        currentColor = hex;
        const hsv = _hexToHSV(hex);
        hue = hsv.h; sat = hsv.s; val = hsv.v;
        _updatePreview();
        _updateToolbarSwatch();
        _drawWheel();
        _drawBrightness();
        _updateHexInput();
        _highlightSwatch();
        if (onChangeCallback) onChangeCallback(currentColor);
    }

    let colorBeforeOpen = null;

    function openModal(presetColor) {
        if (presetColor) {
            setColor(presetColor);
        } else {
            setColor(currentColor);
        }
        colorBeforeOpen = currentColor;
        document.getElementById('color-modal-overlay').classList.remove('hidden');
    }

    function closeModal() {
        document.getElementById('color-modal-overlay').classList.add('hidden');
    }

    function cancelModal() {
        if (colorBeforeOpen) {
            setColor(colorBeforeOpen);
        }
        closeModal();
    }

    // ── Swatches ────────────────────────────────────────────
    function _buildSwatches() {
        const container = document.getElementById('color-swatches');
        container.innerHTML = '';
        DEFAULT_COLORS.forEach(c => {
            const btn = document.createElement('button');
            btn.className = 'color-swatch-btn';
            btn.style.background = c.hex;
            btn.title = c.name;
            btn.dataset.hex = c.hex;
            btn.addEventListener('click', () => {
                setColor(c.hex);
            });
            container.appendChild(btn);
        });
    }

    function _highlightSwatch() {
        document.querySelectorAll('.color-swatch-btn').forEach(b => {
            b.classList.toggle('selected', b.dataset.hex === currentColor);
        });
    }

    // ── Color Wheel (HS) ────────────────────────────────────
    function _initWheel() {
        const canvas = document.getElementById('color-wheel');
        wheelCtx = canvas.getContext('2d');
        _drawWheel();

        canvas.addEventListener('mousedown', e => { isWheelDown = true; _pickWheel(e); });
        canvas.addEventListener('mousemove', e => { if (isWheelDown) _pickWheel(e); });
        document.addEventListener('mouseup', () => { isWheelDown = false; });
    }

    function _drawWheel() {
        const c = document.getElementById('color-wheel');
        const ctx = wheelCtx;
        const w = c.width, h = c.height;
        const img = ctx.createImageData(w, h);

        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const s = x / w;
                const hVal = y / h;
                const rgb = _hsvToRGB(hVal * 360, s, val);
                const i = (y * w + x) * 4;
                img.data[i] = rgb.r;
                img.data[i + 1] = rgb.g;
                img.data[i + 2] = rgb.b;
                img.data[i + 3] = 255;
            }
        }
        ctx.putImageData(img, 0, 0);

        // Draw crosshair at current position
        const cx = sat * w;
        const cy = (hue / 360) * h;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, 7, 0, Math.PI * 2);
        ctx.stroke();
    }

    function _pickWheel(e) {
        const c = document.getElementById('color-wheel');
        const rect = c.getBoundingClientRect();
        const x = Math.max(0, Math.min(c.width - 1, e.clientX - rect.left));
        const y = Math.max(0, Math.min(c.height - 1, e.clientY - rect.top));
        sat = x / c.width;
        hue = (y / c.height) * 360;
        _updateFromHSV();
    }

    // ── Brightness Slider ───────────────────────────────────
    function _initBrightness() {
        const canvas = document.getElementById('color-brightness');
        brightCtx = canvas.getContext('2d');
        _drawBrightness();

        canvas.addEventListener('mousedown', e => { isBrightDown = true; _pickBrightness(e); });
        canvas.addEventListener('mousemove', e => { if (isBrightDown) _pickBrightness(e); });
        document.addEventListener('mouseup', () => { isBrightDown = false; });
    }

    function _drawBrightness() {
        const c = document.getElementById('color-brightness');
        const ctx = brightCtx;
        const w = c.width, h = c.height;
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        const top = _hsvToHex(hue, sat, 1);
        grad.addColorStop(0, top);
        grad.addColorStop(1, '#000');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Indicator
        const iy = (1 - val) * h;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, iy - 2, w, 4);
        ctx.strokeStyle = '#000';
        ctx.strokeRect(0, iy - 2, w, 4);
    }

    function _pickBrightness(e) {
        const c = document.getElementById('color-brightness');
        const rect = c.getBoundingClientRect();
        const y = Math.max(0, Math.min(c.height - 1, e.clientY - rect.top));
        val = 1 - y / c.height;
        _updateFromHSV();
    }

    // ── Hex Input ───────────────────────────────────────────
    function _bindHexInput() {
        const input = document.getElementById('color-hex-input');
        input.addEventListener('input', () => {
            let hex = input.value.trim();
            if (!hex.startsWith('#')) hex = '#' + hex;
            if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
                setColor(hex);
            }
        });
    }

    function _updateHexInput() {
        document.getElementById('color-hex-input').value = currentColor;
    }

    // ── Buttons ─────────────────────────────────────────────
    function _bindButtons() {
        document.getElementById('btn-color-ok').addEventListener('click', closeModal);
        document.getElementById('color-modal-close').addEventListener('click', cancelModal);
        document.getElementById('color-modal-overlay').addEventListener('click', e => {
            if (e.target === e.currentTarget) cancelModal();
        });
        // Enter confirms, Escape cancels
        document.addEventListener('keydown', e => {
            const overlay = document.getElementById('color-modal-overlay');
            if (overlay.classList.contains('hidden')) return;
            if (e.key === 'Enter') { e.preventDefault(); closeModal(); }
            if (e.key === 'Escape') { e.preventDefault(); cancelModal(); }
        });
    }

    // ── Helpers ─────────────────────────────────────────────
    function _updateFromHSV() {
        currentColor = _hsvToHex(hue, sat, val);
        _drawWheel();
        _drawBrightness();
        _updatePreview();
        _updateToolbarSwatch();
        _updateHexInput();
        _highlightSwatch();
        if (onChangeCallback) onChangeCallback(currentColor);
    }

    function _updatePreview() {
        const box = document.getElementById('color-preview-box');
        if (box) box.style.background = currentColor;
    }

    function _updateToolbarSwatch() {
        const swatch = document.getElementById('color-swatch');
        if (swatch) swatch.style.background = currentColor;
    }

    // ── Color Conversion ────────────────────────────────────
    function _hsvToRGB(h, s, v) {
        let r, g, b;
        const i = Math.floor(h / 60) % 6;
        const f = h / 60 - Math.floor(h / 60);
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);
        switch (i) {
            case 0: r = v; g = t; b = p; break;
            case 1: r = q; g = v; b = p; break;
            case 2: r = p; g = v; b = t; break;
            case 3: r = p; g = q; b = v; break;
            case 4: r = t; g = p; b = v; break;
            case 5: r = v; g = p; b = q; break;
        }
        return { r: Math.round(r * 255), g: Math.round(g * 255), b: Math.round(b * 255) };
    }

    function _hsvToHex(h, s, v) {
        const rgb = _hsvToRGB(h, s, v);
        return '#' + [rgb.r, rgb.g, rgb.b].map(c => c.toString(16).padStart(2, '0')).join('');
    }

    function _hexToHSV(hex) {
        hex = hex.replace('#', '');
        const r = parseInt(hex.substring(0, 2), 16) / 255;
        const g = parseInt(hex.substring(2, 4), 16) / 255;
        const b = parseInt(hex.substring(4, 6), 16) / 255;

        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const d = max - min;
        let h = 0, s = max === 0 ? 0 : d / max, v = max;

        if (d !== 0) {
            switch (max) {
                case r: h = ((g - b) / d + (g < b ? 6 : 0)) * 60; break;
                case g: h = ((b - r) / d + 2) * 60; break;
                case b: h = ((r - g) / d + 4) * 60; break;
            }
        }
        return { h, s, v };
    }

    return { init, getColor, setColor, openModal, closeModal, cancelModal };
})();
