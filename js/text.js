// ─── Text Module ───────────────────────────────────────────
// Place and edit text labels on the canvas.

const TextTool = (() => {
    let fontSize = TEXT_DEFAULT_SIZE;
    let _canvas = null;

    function init(canvas) {
        _canvas = canvas;
        _bindSizeButtons();
        _updateLabel();
    }

    function getFontSize() { return fontSize; }

    function setFontSize(size) {
        fontSize = Math.max(TEXT_MIN_SIZE, Math.min(TEXT_MAX_SIZE, size));
        _updateLabel();
    }

    /** Place a new text object at the given position */
    function placeText(canvas, x, y) {
        const snapped = Grid.snapPoint(x, y);
        const text = new fabric.IText('Text', {
            left: snapped.x,
            top: snapped.y,
            fontSize: fontSize,
            fill: ColorPicker.getColor(),
            fontFamily: 'Arial, sans-serif',
            _isLabel: true,
            hasControls: false,
            lockScalingX: true,
            lockScalingY: true,
            editable: true,
        });

        canvas.add(text);
        canvas.setActiveObject(text);
        text.enterEditing();
        text.selectAll();
        canvas.requestRenderAll();
    }

    /** Update the font size of the selected text or label */
    function updateSelectedSize(canvas, delta) {
        const c = canvas || _canvas;
        setFontSize(fontSize + delta);
        if (c) {
            const sel = c.getActiveObject();
            if (sel && sel._isLabelPill) {
                Labels.updateFontSize(sel, fontSize);
            } else if (sel && sel._isLabel) {
                sel.set('fontSize', fontSize);
                c.requestRenderAll();
            }
        }
    }

    function _bindSizeButtons() {
        document.getElementById('btn-text-smaller').addEventListener('click', () => {
            updateSelectedSize(null, -2);
        });
        document.getElementById('btn-text-larger').addEventListener('click', () => {
            updateSelectedSize(null, 2);
        });
    }

    function _updateLabel() {
        document.getElementById('text-size-label').textContent = fontSize;
    }

    /** Show text size controls */
    function showControls() {
        document.getElementById('text-size-group').style.display = '';
    }

    /** Hide text size controls */
    function hideControls() {
        document.getElementById('text-size-group').style.display = 'none';
    }

    return { init, getFontSize, setFontSize, placeText, updateSelectedSize, showControls, hideControls };
})();
