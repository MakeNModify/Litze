// --- Labels Module ---------------------------------------------------------
// Pill-shaped labels with anchor-based positioning.
// Anchor determines both the visual angle and which edge is the reference point:
//   left:   horizontal, left edge at placement point, extends right
//   right:  horizontal, right edge at placement point, extends left
//   top:    vertical (readable from right), top at placement point, extends down
//   bottom: vertical (readable from right), bottom at placement point, extends up

const Labels = (() => {
    'use strict';

    let _canvas = null;

    function init(canvas) {
        _canvas = canvas;
    }

    /**
     * Map anchor to visual angle and fabric origin properties.
     * After 90deg CW rotation in fabric:
     *   local-left  -> visual-top
     *   local-right -> visual-bottom
     */
    function _anchorProps(anchor) {
        switch (anchor) {
            case 'right':  return { angle: 0,  originX: 'right', originY: 'center' };
            case 'top':    return { angle: 270, originX: 'right', originY: 'center' };
            case 'bottom': return { angle: 270, originX: 'left',  originY: 'center' };
            case 'left':
            default:       return { angle: 0,  originX: 'left',  originY: 'center' };
        }
    }

    /**
     * Place a new label at (x, y) -- snapped to grid.
     */
    function placeLabel(canvas, x, y, anchor) {
        const snapped = Grid.snapPoint(x, y);
        const gridSize = Grid.getEffectiveGridSize();
        const alignedY = Math.round(snapped.y / gridSize) * gridSize;

        const color = ColorPicker.getColor();
        const fontSize = TextTool.getFontSize();
        const strokeWidth = Wires.getStrokeWidth();
        const paddingX = 8;
        const paddingY = 3;
        const text = 'Label';

        const label = _buildLabel(text, snapped.x, alignedY, fontSize, color, anchor || 'left', paddingX, paddingY, strokeWidth);
        canvas.add(label);
        canvas.setActiveObject(label);
        canvas.requestRenderAll();

        _enterEditing(label);
    }

    /**
     * Build a label group: pill-shaped rect + text.
     * Position (x, y) is the anchor point on the grid.
     */
    function _buildLabel(text, x, y, fontSize, color, anchor, paddingX, paddingY, strokeWidth) {
        const sw = strokeWidth != null ? strokeWidth : 1.5;
        const textObj = new fabric.Text(text, {
            fontSize: fontSize,
            fill: color,
            fontFamily: 'Arial, sans-serif',
            originX: 'center',
            originY: 'center',
        });

        const tw = textObj.width;
        const th = textObj.height;
        const rectW = tw + paddingX * 2;
        const rectH = th + paddingY * 2;
        const radius = rectH / 2;

        const rectObj = new fabric.Rect({
            width: rectW,
            height: rectH,
            rx: radius,
            ry: radius,
            fill: '#ffffff',
            stroke: color,
            strokeWidth: sw,
            originX: 'center',
            originY: 'center',
        });

        const { angle, originX, originY } = _anchorProps(anchor);

        const group = new fabric.Group([rectObj, textObj], {
            left: x,
            top: y,
            angle: angle,
            originX: originX,
            originY: originY,
            _isLabelPill: true,
            _labelText: text,
            _labelColor: color,
            _labelFontSize: fontSize,
            _labelAnchor: anchor,
            _labelPaddingX: paddingX,
            _labelPaddingY: paddingY,
            _labelStrokeWidth: sw,
            hasControls: false,
            lockScalingX: true,
            lockScalingY: true,
            subTargetCheck: true,
        });

        return group;
    }

    /**
     * Enter text editing -- replace group with IText at visual center.
     */
    function _enterEditing(label) {
        const canvas = _canvas;
        const items = label._objects;
        const textObj = items.find(o => o.type === 'text');
        if (!textObj) return;

        const data = {
            color: label._labelColor,
            fontSize: label._labelFontSize,
            anchor: label._labelAnchor,
            paddingX: label._labelPaddingX,
            paddingY: label._labelPaddingY,
            strokeWidth: label._labelStrokeWidth,
            left: label.left,
            top: label.top,
        };

        // Place IText at the visual center of the label
        const center = label.getCenterPoint();
        const { angle } = _anchorProps(data.anchor);

        canvas.remove(label);

        const itext = new fabric.IText(textObj.text, {
            left: center.x,
            top: center.y,
            fontSize: data.fontSize,
            fill: data.color,
            fontFamily: 'Arial, sans-serif',
            originX: 'center',
            originY: 'center',
            angle: angle,
            _isLabelEditing: true,
            _labelData: data,
            hasControls: false,
            lockScalingX: true,
            lockScalingY: true,
        });

        canvas.add(itext);
        canvas.setActiveObject(itext);
        itext.enterEditing();
        itext.selectAll();

        itext.on('editing:exited', () => {
            _finishEditing(itext);
        });

        itext.on('deselected', () => {
            if (itext._isLabelEditing) {
                if (itext.isEditing) itext.exitEditing();
                _finishEditing(itext);
            }
        });
    }

    /**
     * Finish editing -- rebuild pill label at original anchor position.
     */
    function _finishEditing(itext) {
        if (!itext._isLabelEditing) return;
        itext._isLabelEditing = false;

        const canvas = _canvas;
        const data = itext._labelData;
        const newText = itext.text || 'Label';

        canvas.remove(itext);

        const label = _buildLabel(
            newText, data.left, data.top,
            data.fontSize, data.color, data.anchor,
            data.paddingX, data.paddingY, data.strokeWidth
        );

        canvas.add(label);
        canvas.requestRenderAll();
    }

    /** Edit an existing label -- enter text editing mode */
    function editLabel(label) {
        _enterEditing(label);
    }

    /**
     * Toggle anchor direction: left<->right or top<->bottom.
     * The anchor point stays at the same grid position.
     */
    function toggleAnchor(label) {
        if (!label || !label._isLabelPill) return null;
        const canvas = _canvas;
        const current = label._labelAnchor || 'left';
        const flips = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
        const newAnchor = flips[current] || 'right';

        const items = label._objects;
        const textObj = items.find(o => o.type === 'text');
        const text = textObj ? textObj.text : 'Label';

        canvas.remove(label);
        const newLabel = _buildLabel(
            text, label.left, label.top,
            label._labelFontSize, label._labelColor, newAnchor,
            label._labelPaddingX, label._labelPaddingY, label._labelStrokeWidth
        );
        canvas.add(newLabel);
        canvas.setActiveObject(newLabel);
        canvas.requestRenderAll();
        return newLabel;
    }

    /**
     * Cycle anchor: left -> top -> right -> bottom (CW)
     * or left -> bottom -> right -> top (CCW).
     * Text always stays readable.
     */
    function cycleAnchor(label, direction) {
        if (!label || !label._isLabelPill) return null;
        const canvas = _canvas;
        const current = label._labelAnchor || 'left';
        const cycle = ['left', 'top', 'right', 'bottom'];
        const idx = cycle.indexOf(current);
        const newIdx = (idx + direction + 4) % 4;
        const newAnchor = cycle[newIdx];

        const items = label._objects;
        const textObj = items.find(o => o.type === 'text');
        const text = textObj ? textObj.text : 'Label';

        canvas.remove(label);
        const newLabel = _buildLabel(
            text, label.left, label.top,
            label._labelFontSize, label._labelColor, newAnchor,
            label._labelPaddingX, label._labelPaddingY, label._labelStrokeWidth
        );
        canvas.add(newLabel);
        canvas.setActiveObject(newLabel);
        canvas.requestRenderAll();
        return newLabel;
    }

    /**
     * Rebuild a label from saved data (for undo/IO).
     * Handles backward compat: old float -> new anchor.
     */
    function rebuildFromData(data) {
        let anchor = data.anchor;
        if (!anchor && data.float) {
            anchor = data.float === 'right' ? 'left' : 'right';
        }
        anchor = anchor || 'left';

        const label = _buildLabel(
            data.text, data.left, data.top,
            data.fontSize, data.color, anchor,
            data.paddingX || 8, data.paddingY || 3, data.strokeWidth || 1.5
        );
        return label;
    }

    /** Serialize a label for saving */
    function serialize(label) {
        const items = label._objects;
        const textObj = items.find(o => o.type === 'text');
        return {
            type: 'labelPill',
            text: textObj ? textObj.text : 'Label',
            left: label.left,
            top: label.top,
            fontSize: label._labelFontSize,
            color: label._labelColor,
            anchor: label._labelAnchor,
            paddingX: label._labelPaddingX,
            paddingY: label._labelPaddingY,
            strokeWidth: label._labelStrokeWidth,
        };
    }

    /** Rebuild label with a new font size */
    function updateFontSize(label, newSize) {
        if (!label || !label._isLabelPill) return null;
        const canvas = _canvas;
        const items = label._objects;
        const textObj = items.find(o => o.type === 'text');
        const text = textObj ? textObj.text : 'Label';

        canvas.remove(label);
        const newLabel = _buildLabel(
            text, label.left, label.top,
            newSize, label._labelColor, label._labelAnchor,
            label._labelPaddingX, label._labelPaddingY, label._labelStrokeWidth
        );
        canvas.add(newLabel);
        canvas.setActiveObject(newLabel);
        canvas.requestRenderAll();
        return newLabel;
    }

    /** Rebuild label with a new stroke width */
    function updateStrokeWidth(label, newSw) {
        if (!label || !label._isLabelPill) return null;
        const canvas = _canvas;
        const items = label._objects;
        const textObj = items.find(o => o.type === 'text');
        const text = textObj ? textObj.text : 'Label';

        canvas.remove(label);
        const newLabel = _buildLabel(
            text, label.left, label.top,
            label._labelFontSize, label._labelColor, label._labelAnchor,
            label._labelPaddingX, label._labelPaddingY, newSw
        );
        canvas.add(newLabel);
        canvas.setActiveObject(newLabel);
        canvas.requestRenderAll();
        return newLabel;
    }

    /** Rebuild label with a new color */
    function updateColor(label, newColor) {
        if (!label || !label._isLabelPill) return null;
        const canvas = _canvas;
        const items = label._objects;
        const textObj = items.find(o => o.type === 'text');
        const text = textObj ? textObj.text : 'Label';

        canvas.remove(label);
        const newLabel = _buildLabel(
            text, label.left, label.top,
            label._labelFontSize, newColor, label._labelAnchor,
            label._labelPaddingX, label._labelPaddingY, label._labelStrokeWidth
        );
        canvas.add(newLabel);
        canvas.setActiveObject(newLabel);
        canvas.requestRenderAll();
        return newLabel;
    }

    return {
        init,
        placeLabel,
        editLabel,
        toggleAnchor,
        cycleAnchor,
        rebuildFromData,
        serialize,
        updateFontSize,
        updateStrokeWidth,
        updateColor,
    };
})();
