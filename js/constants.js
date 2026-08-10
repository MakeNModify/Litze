// ─── Grid Constants ────────────────────────────────────────
const GRID_PX = 20; // pixels per grid unit (represents 2.54mm)
const GRID_COLOR = '#ddd';
const GRID_COLOR_MAJOR = '#bbb';
const GRID_SUB_COLOR = '#eee';
const GRID_SUBDIVISIONS = [1, 2, 4]; // cycle through these

// ─── Pin Marker ────────────────────────────────────────────
const PIN_RADIUS = 3;
const PIN_COLOR = 'rgba(255, 0, 0, 0.6)';
const PIN_COLOR_HOVER = 'rgba(255, 0, 0, 0.9)';

// ─── Wire Defaults ─────────────────────────────────────────
const WIRE_STROKE_WIDTH = 2.5;
const WIRE_MIN_STROKE = 1;
const WIRE_MAX_STROKE = 8;
const WIRE_HANDLE_SIZE = 6;
const WIRE_HANDLE_COLOR = '#2196F3';

// ─── Default Colors (standard wire colors) ─────────────────
const DEFAULT_COLORS = [
    { name: 'Black',  hex: '#1a1a1a' },
    { name: 'Red',    hex: '#e53935' },
    { name: 'Green',  hex: '#43a047' },
    { name: 'Blue',   hex: '#1e88e5' },
    { name: 'Yellow', hex: '#fdd835' },
    { name: 'Orange', hex: '#fb8c00' },
    { name: 'White',  hex: '#f5f5f5' },
    { name: 'Brown',  hex: '#6d4c41' },
    { name: 'Purple', hex: '#8e24aa' },
    { name: 'Gray',   hex: '#757575' },
];

// ─── Text Defaults ─────────────────────────────────────────
const TEXT_DEFAULT_SIZE = 14;
const TEXT_MIN_SIZE = 8;
const TEXT_MAX_SIZE = 72;

// ─── Tool Modes ────────────────────────────────────────────
const MODE = {
    SELECT: 'select',
    MOVE: 'move',
    WIRE: 'wire',
    TEXT: 'text',
    LABEL: 'label',
};

// ─── Export ────────────────────────────────────────────────
const EXPORT_MULTIPLIERS = [1, 2, 4];
