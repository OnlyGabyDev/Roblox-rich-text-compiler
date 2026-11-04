const lobbyTitle = document.getElementById("editor");
const highlightOverlay = document.getElementById("editor-highlight-overlay");
const displayName = document.getElementById("display-name");
const displayLabel = document.getElementById("display-label");
const copyButton = document.getElementById("copy-button");
const maxLength = 35;
const displayView = document.getElementById("display-view");

// Phone/tablet layout. Keep in sync with the media query in style.css.
const MOBILE_LAYOUT_QUERY =
    "(max-width: 600px), " +
    "(max-width: 1100px) and (orientation: portrait), " +
    "(max-width: 1100px) and (max-height: 500px) and (orientation: landscape)";

function isMobileLayout() {
    return window.matchMedia(MOBILE_LAYOUT_QUERY).matches;
}

let selectedIndices = [];
let selectionLocked = false;
let outlineEditMode = false;
let charStyles = [];

const TAG_PREVIEW_DELAY_MS = 0;
let tagPreviewTimer = null;
let previewExpanded = false;


function clearTagPreviewTimer() {
    if (tagPreviewTimer) {
        clearTimeout(tagPreviewTimer);
        tagPreviewTimer = null;
    }
}


function scheduleTagPreview() {
    clearTagPreviewTimer();

    if (lobbyTitle.value === "") {
        return;
    }

    tagPreviewTimer = setTimeout(() => {
        tagPreviewTimer = null;

        
        if (selectionLocked) {
            return;
        }

        displayLabel.textContent =
            "Text tags will display as: ";

        displayName.classList.add(
            "preview-text--code"
        );

        displayName.textContent =
            generateRichText(
                lobbyTitle.value,
                charStyles
            );

        fitPreviewText();
    }, TAG_PREVIEW_DELAY_MS);
}

const MAX_HISTORY = 200;
let styleHistory = [];
let historyIndex = -1;
let restoringHistory = false;

function deepCloneStyles(styles) {
    return styles.map(s => (s ? { ...s } : s));
}

function snapshotState() {
    return {
        text: lobbyTitle.value,
        charStyles: deepCloneStyles(charStyles)
    };
}

styleHistory = [snapshotState()];
historyIndex = 0;

function pushHistory() {
    if (restoringHistory) return;

    const snap = snapshotState();
    const last = styleHistory[historyIndex];

    if (
        last &&
        last.text === snap.text &&
        JSON.stringify(last.charStyles) === JSON.stringify(snap.charStyles)
    ) {
        return;
    }

    styleHistory = styleHistory.slice(0, historyIndex + 1);
    styleHistory.push(snap);

    if (styleHistory.length > MAX_HISTORY) {
        styleHistory.shift();
    } else {
        historyIndex++;
    }

    historyIndex = styleHistory.length - 1;
}

function applyHistorySnapshot(snap) {
    restoringHistory = true;

    lobbyTitle.value = snap.text;
    charStyles = deepCloneStyles(snap.charStyles);
    previousValue = snap.text;

    restoringHistory = false;

    selectedIndices = selectedIndices.filter(
        i => i < snap.text.length
    );

    refreshDisplayView();
    renderHighlights();

    if (selectionLocked && selectedIndices.length > 0) {
        showSelectionText();
    } else {
        selectionLocked = false;
        showFullText();
    }

    syncToolbarWithSelection();
}

function undoHistory() {
    if (historyIndex <= 0) return;

    historyIndex--;
    applyHistorySnapshot(
        styleHistory[historyIndex]
    );
}

function redoHistory() {
    if (historyIndex >= styleHistory.length - 1) {
        return;
    }

    historyIndex++;
    applyHistorySnapshot(
        styleHistory[historyIndex]
    );
}

function getStyle(i) {
    return charStyles[i] || null;
}

function ensureStyle(i) {
    if (!charStyles[i]) {
        charStyles[i] = {};
    }

    return charStyles[i];
}

let previousValue = "";

function reconcileStylesWithEdit(newValue) {
    const oldValue = previousValue;

    if (newValue === oldValue) {
        return;
    }

    let prefix = 0;

    const maxPrefix = Math.min(
        oldValue.length,
        newValue.length
    );

    while (
        prefix < maxPrefix &&
        oldValue[prefix] === newValue[prefix]
    ) {
        prefix++;
    }

    let oldSuffix = oldValue.length;
    let newSuffix = newValue.length;

    while (
        oldSuffix > prefix &&
        newSuffix > prefix &&
        oldValue[oldSuffix - 1] ===
        newValue[newSuffix - 1]
    ) {
        oldSuffix--;
        newSuffix--;
    }

    const removedCount =
        oldSuffix - prefix;

    const insertedCount =
        newSuffix - prefix;

    const newStyles =
        charStyles.slice(0, prefix);

    for (
        let i = 0;
        i < insertedCount;
        i++
    ) {
        newStyles.push(null);
    }

    newStyles.push(
        ...charStyles.slice(oldSuffix)
    );

    charStyles = newStyles;

    void removedCount;
}

function refreshDisplayView() {
    if (lobbyTitle.value.trim() === "") {
        displayView.classList.remove(
            "visible-display-view"
        );
    } else {
        displayView.classList.add(
            "visible-display-view"
        );
    }
}

function fitPreviewText() {
    const preview = displayView.querySelector(".preview-text");

    if (!preview) {
        return;
    }

    preview.classList.remove("preview-text--scaled");
    preview.style.removeProperty("--preview-font-size");
    preview.style.removeProperty("line-height");
    preview.style.removeProperty("max-height");
    preview.style.removeProperty("overflow");
    preview.classList.remove("preview-text--truncated");
    preview.classList.remove("preview-text--expanded");

    const baseSize = parseFloat(
        getComputedStyle(preview).fontSize
    );
    if (!baseSize) {
        return;
    }

    let size = baseSize;
    const minSize = 12;

    while (
        preview.getBoundingClientRect().height >
            size * 1.2 * 5 &&
        size > minSize
    ) {
        size = Math.max(minSize, size - 1);
        preview.style.setProperty(
            "--preview-font-size",
            `${size}px`
        );
        preview.style.lineHeight = `${size * 1.2}px`;
        preview.classList.add("preview-text--scaled");
    }

    if (preview.getBoundingClientRect().height > size * 1.2 * 5) {
        preview.classList.add("preview-text--scaled");
        preview.style.maxHeight = `${size * 1.2 * 5}px`;
        preview.style.overflow = previewExpanded
            ? "auto"
            : "hidden";
        preview.classList.toggle(
            "preview-text--expanded",
            previewExpanded
        );
        preview.classList.toggle(
            "preview-text--truncated",
            !previewExpanded
        );
    }
}

displayView.addEventListener(
    "click",
    () => {
        if (previewExpanded) {
            return;
        }

        previewExpanded = true;
        fitPreviewText();
    }
);

document.addEventListener(
    "click",
    e => {
        if (
            previewExpanded &&
            !displayView.contains(e.target)
        ) {
            previewExpanded = false;
            fitPreviewText();
        }
    }
);

window.addEventListener(
    "resize",
    fitPreviewText
);

function styleClasses(style) {
    if (!style) {
        return "";
    }

    const classes = [
        "styled-char"
    ];

    if (style.bold) {
        classes.push(
            "styled-char--bold"
        );
    }

    if (style.italic) {
        classes.push(
            "styled-char--italic"
        );
    }

    if (style.underline) {
        classes.push(
            "styled-char--underline"
        );
    }

    if (style.strikethrough) {
        classes.push(
            "styled-char--strikethrough"
        );
    }

    return classes.join(" ");
}


function hexToRgba(hex, alpha) {
    const v =
        (hex || "#000000").replace(
            "#",
            ""
        );

    const r =
        parseInt(v.slice(0, 2), 16) ||
        0;

    const g =
        parseInt(v.slice(2, 4), 16) ||
        0;

    const b =
        parseInt(v.slice(4, 6), 16) ||
        0;

    return (
        `rgba(${r},${g},${b},` +
        `${alpha})`
    );
}


function styleInlineCss(style, fadeFillOnly = false) {
    if (!style) {
        return "";
    }

    const rules = [];

    if (style.color) {
        rules.push(
            `color:${style.color}`
        );
    }

    if (style.font) {
        rules.push(
            `font-family:${style.font.previewFamily}`
        );
    }

    if (hasFillFade(style)) {
        // With an outline only the letters fade: <stroke> has its own
        // transparency in Roblox, so a fully transparent text keeps it.
        rules.push(
            fadeFillOnly
                ? `--fill-opacity:${style.opacity}`
                : `opacity:${style.opacity}`
        );
    }

    return rules.join(";");
}


const STROKE_JOINS = ["round", "bevel", "miter"];

let strokeMaskSeq = 0;

function hasFillFade(style) {
    return (
        !!style &&
        typeof style.opacity === "number" &&
        style.opacity < 1
    );
}

// Roblox draws <stroke> outside the glyphs with real corner joins (round by
// default, or bevel/miter). CSS can't set joins on HTML text, so the outline
// is an SVG copy of the same glyphs, drawn under the text. Its size comes
// from --roblox-stroke-thickness in style.css.
function outlineSvgHtml(escaped, style) {
    if (!style || !style.outline) {
        return "";
    }

    const opacity =
        typeof style.outlineOpacity === "number"
            ? style.outlineOpacity
            : 1;

    const color = hexToRgba(
        style.outlineColor || "#000000",
        opacity
    );

    const join = STROKE_JOINS.includes(style.outlineJoin)
        ? style.outlineJoin
        : "round";

    // The SVG stroke is centred on the glyph edge. An opaque letter hides
    // the inner half; when the letter is see-through, a mask cuts the
    // glyph shape out of the stroke so only the outside part shows, which
    // gives hollow text at 100% transparency.
    let mask = "";
    let maskRef = "";

    if (hasFillFade(style)) {
        const id = `stroke-mask-${++strokeMaskSeq}`;
        mask =
            `<mask id="${id}" maskUnits="userSpaceOnUse" x="-500" y="-500" width="10000" height="1000">` +
            `<rect x="-500" y="-500" width="10000" height="1000" fill="#fff"></rect>` +
            `<text class="outline-stroke-hole" x="0" y="1">${escaped}</text>` +
            `</mask>`;
        maskRef = ` mask="url(#${id})"`;
    }

    return (
        `<svg class="outline-stroke" aria-hidden="true" focusable="false">` +
        mask +
        `<text class="outline-stroke-line" x="0" y="1"${maskRef} stroke="${color}" stroke-linejoin="${join}">` +
        `${escaped}</text></svg>`
    );
}


function renderStyledSpan(
    escaped,
    style
) {
    const classes =
        styleClasses(style);

    const outlineSvg =
        outlineSvgHtml(escaped, style);

    const hasOutline =
        !!outlineSvg;

    const inlineCss =
        styleInlineCss(style, hasOutline);

    const needsSpan =
        classes ||
        inlineCss ||
        hasOutline;

    if (!needsSpan) {
        return escaped;
    }

    const innerContent =
        hasOutline
            ? `<i class="styled-char-outline-fx">${outlineSvg}<span class="styled-char-fill">${escaped}</span></i>`
            : escaped;

    return (
        `<span` +
        `${classes
            ? ` class="${classes}"`
            : ""
        }` +
        `${inlineCss
            ? ` style="${inlineCss}"`
            : ""
        }>` +
        `${innerContent}` +
        `</span>`
    );
}

function renderStyledHtml(
    text,
    selectedSet
) {
    let html = "";
    let i = 0;

    while (i < text.length) {
        const style = getStyle(i);

        const selected =
            selectedSet
                ? selectedSet.has(i)
                : false;

        const styleKey =
            JSON.stringify(style) +
            "|" +
            selected;

        let j = i;
        let chunk = "";

        while (j < text.length) {
            const s = getStyle(j);

            const sel =
                selectedSet
                    ? selectedSet.has(j)
                    : false;

            if (
                JSON.stringify(s) +
                "|" +
                sel !==
                styleKey
            ) {
                break;
            }

            chunk += text[j];
            j++;
        }

        const escaped =
            escapeHtml(chunk);

        let piece =
            renderStyledSpan(
                escaped,
                style
            );

        if (selected) {
            piece =
                `<mark>${piece}</mark>`;
        }

        html += piece;
        i = j;
    }

    return html;
}

function showFullText() {
    previewExpanded = false;
    displayLabel.textContent =
        "Text tags will display as:";

    displayLabel.classList.add(
        "preview-text--flat"
    );

    displayName.classList.add(
        "preview-text--flat"
    );

    displayName.classList.remove(
        "preview-text--code"
    );

    displayName.textContent =
        lobbyTitle.value;

    fitPreviewText();
    scheduleTagPreview();
}

function showSelectionText() {
    previewExpanded = false;
    // Selecting text swaps this whole area over to a live selection
    // preview -- cancel any pending tag-view swap so it can't fire mid
    // selection and overwrite it.
    clearTagPreviewTimer();

    displayLabel.textContent =
        "Selecting:";

    displayLabel.classList.add(
        "preview-text--flat"
    );

    displayName.classList.add(
        "preview-text--flat"
    );

    displayName.classList.remove(
        "preview-text--code"
    );

    const text =
        selectedIndices
            .map(i => lobbyTitle.value[i])
            .join("");

    const substyles =
        selectedIndices.map(
            i => getStyle(i)
        );

    let html = "";

    for (
        let k = 0;
        k < text.length;
        k++
    ) {
        const style =
            substyles[k];

        const escaped =
            escapeHtml(text[k]);

        html +=
            renderStyledSpan(
                escaped,
                style
            );
    }

    displayName.innerHTML = html;
    fitPreviewText();
}

function clearSelection({
    keepLock = false
} = {}) {
    selectedIndices = [];
    keyboardSelectionAnchor = 0;
    keyboardCaretVisible = false;

    if (!keepLock) {
        selectionLocked = false;
    }

    renderHighlights();

    if (!selectionLocked) {
        showFullText();
    }

    syncToolbarWithSelection();
}

function addIndex(i) {
    if (
        i < 0 ||
        i >= lobbyTitle.value.length
    ) {
        return;
    }

    if (!selectedIndices.includes(i)) {
        selectedIndices.push(i);

        selectedIndices.sort(
            (a, b) => a - b
        );
    }
}

function addRange(start, end) {
    for (
        let i = start;
        i < end;
        i++
    ) {
        addIndex(i);
    }
}

function escapeHtml(str) {
    return str
        .replace(
            /&/g,
            "&amp;"
        )
        .replace(
            /</g,
            "&lt;"
        )
        .replace(
            />/g,
            "&gt;"
        );
}

function roundTransparency(n) {
    return Math.round(n * 1000) / 1000;
}

function escapeRichText(str) {
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}


function richLayersForStyle(style) {
    const layers = [
        null, null, null, null, null, null
    ];

    if (!style) {
        return layers;
    }

    const face =
        style.font ? style.font.name.replace(/\s+/g, "") : null;

    const color = style.color || null;

    const hasFade =
        typeof style.opacity === "number" &&
        style.opacity < 1;

    const transparency =
        hasFade
            ? roundTransparency(1 - style.opacity)
            : null;

    if (face || color || transparency !== null) {
        const attrs = [];

        if (face) {
            attrs.push(
                `face="${escapeRichText(face)}"`
            );
        }

        if (color) {
            attrs.push(
                `color="${escapeRichText(color)}"`
            );
        }

        if (transparency !== null) {
            attrs.push(
                `transparency="${transparency}"`
            );
        }

        layers[0] = {
            key: `font|${face || ""}|${color || ""}|${transparency === null ? "" : transparency}`,
            open: `<font ${attrs.join(" ")}>`,
            close: "</font>"
        };
    }

    if (style.outline) {
        const outlineColor =
            style.outlineColor || "#000000";

        const outlineHasFade =
            typeof style.outlineOpacity === "number" &&
            style.outlineOpacity < 1;

        const outlineTransparency =
            outlineHasFade
                ? roundTransparency(1 - style.outlineOpacity)
                : null;

    
        const join =
            style.outlineJoin &&
                style.outlineJoin !== "round"
                ? style.outlineJoin
                : null;

        const attrs = [
            `color="${escapeRichText(outlineColor)}"`
        ];

        if (outlineTransparency !== null) {
            attrs.push(
                `transparency="${outlineTransparency}"`
            );
        }

        if (join) {
            attrs.push(`joins="${join}"`);
        }

        layers[1] = {
            key: `stroke|${outlineColor}|${outlineTransparency === null ? "" : outlineTransparency}|${join || ""}`,
            open: `<stroke ${attrs.join(" ")}>`,
            close: "</stroke>"
        };
    }

    if (style.bold) {
        layers[2] = { key: "b", open: "<b>", close: "</b>" };
    }

    if (style.italic) {
        layers[3] = { key: "i", open: "<i>", close: "</i>" };
    }

    if (style.underline) {
        layers[4] = { key: "u", open: "<u>", close: "</u>" };
    }

    if (style.strikethrough) {
        layers[5] = { key: "s", open: "<s>", close: "</s>" };
    }

    return layers;
}


function generateRichText(text, styles) {
    let output = "";

    let current = [
        null, null, null, null, null, null
    ];

    for (let i = 0; i < text.length; i++) {
        const desired = richLayersForStyle(
            styles[i] || null
        );

        let diffAt = current.length;

        for (let idx = 0; idx < current.length; idx++) {
            const a = current[idx] ? current[idx].key : null;
            const b = desired[idx] ? desired[idx].key : null;

            if (a !== b) {
                diffAt = idx;
                break;
            }
        }

        if (diffAt < current.length) {
        
            for (let idx = current.length - 1; idx >= diffAt; idx--) {
                if (current[idx]) {
                    output += current[idx].close;
                }
            }

            for (let idx = diffAt; idx < desired.length; idx++) {
                if (desired[idx]) {
                    output += desired[idx].open;
                }
            }

            current = desired;
        }

        output += escapeRichText(text[i]);
    }

    for (let idx = current.length - 1; idx >= 0; idx--) {
        if (current[idx]) {
            output += current[idx].close;
        }
    }

    return output;
}

function renderOverlayHtml(
    text,
    selectedSet,
    caretIndex = null
) {
    let html = "";

    for (
        let i = 0;
        i < text.length;
        i++
    ) {
        const ch = text[i];

        const style =
            getStyle(i);

        const selected =
            selectedSet
                ? selectedSet.has(i)
                : false;

        const isCaret =
            caretIndex !== null &&
            i === caretIndex &&
            !selected;

        const escaped =
            escapeHtml(
                ch === "\n"
                    ? " "
                    : ch
            );

        const inner =
            renderStyledSpan(
                escaped,
                style
            );

        const cellClasses =
            "editor-cell" +
            (
                selected
                    ? " editor-cell--selected"
                    : ""
            ) +
            (
                isCaret
                    ? " editor-cell--caret"
                    : ""
            );

        html +=
            `<span class="${cellClasses}" data-char-index="${i}">` +
            `${inner}</span>`;
    }

    return html;
}

function renderHighlights() {
    const text =
        lobbyTitle.value;

    const selectedSet =
        new Set(selectedIndices);

    highlightOverlay.innerHTML =
        renderOverlayHtml(
            text,
            selectedSet,
            keyboardCaretVisible
                ? keyboardSelectionAnchor
                : null
        );

    syncOverlayScroll();
}

function syncOverlayScroll() {
    highlightOverlay.scrollLeft =
        lobbyTitle.scrollLeft;
}

function applyStyleToSelection(
    patch,
    commit = true
) {
    if (
        selectedIndices.length === 0
    ) {
        return false;
    }

    selectedIndices.forEach(i => {
        const style =
            ensureStyle(i);

        Object.assign(
            style,
            patch
        );
    });

    if (commit) {
        pushHistory();
    }

    renderHighlights();

    if (selectionLocked) {
        showSelectionText();
    } else {
        showFullText();
    }

    return true;
}

function commitPendingStyleChange() {
    pushHistory();
}

const GRADIENT_TYPES = Object.freeze({
    RAINBOW: "rainbow",
    TWO_COLOR: "two-color",
    THREE_COLOR: "three-color",
    OUTER_MIDDLE: "outer-middle"
});

function hexToRgbTuple(hex) {
    const value = (hex || "#000000").replace("#", "");
    return [
        parseInt(value.slice(0, 2), 16) || 0,
        parseInt(value.slice(2, 4), 16) || 0,
        parseInt(value.slice(4, 6), 16) || 0
    ];
}

function rgbTupleToHex(rgb) {
    return "#" + rgb.map(value =>
        Math.round(value).toString(16).padStart(2, "0")
    ).join("");
}

function lerpRgb(a, b, t) {
    return a.map((value, index) =>
        value + (b[index] - value) * t
    );
}

function sampleStops(stops, t, cyclic = false) {
    const value = cyclic
        ? ((t % 1) + 1) % 1
        : Math.max(0, Math.min(1, t));

    for (let i = 0; i < stops.length - 1; i++) {
        if (value <= stops[i + 1].pos) {
            const span = stops[i + 1].pos - stops[i].pos || 1;
            return lerpRgb(
                stops[i].rgb,
                stops[i + 1].rgb,
                (value - stops[i].pos) / span
            );
        }
    }

    return stops[stops.length - 1].rgb;
}

function hueToRgb(hue) {
    const h = ((hue % 360) + 360) % 360;
    const c = 1;
    const x = 1 - Math.abs((h / 60) % 2 - 1);
    const sector = Math.floor(h / 60);
    const values = [
        [c, x, 0], [x, c, 0], [0, c, x],
        [0, x, c], [x, 0, c], [c, 0, x]
    ];
    return values[sector].map(value => value * 255);
}

function remapThroughHandles(t, handles) {
    const fromPts = [0, ...handles, 1];
    const n = fromPts.length - 1;
    const toPts = Array.from({ length: n + 1 }, (_, i) => i / n);

    for (let i = 0; i < fromPts.length - 1; i++) {
        if (t >= fromPts[i] && t <= fromPts[i + 1]) {
            const span = fromPts[i + 1] - fromPts[i] || 1;
            const localT = (t - fromPts[i]) / span;
            return toPts[i] + (toPts[i + 1] - toPts[i]) * localT;
        }
    }

    return t;
}

function sampleWeightedLinear(colors, handles, t) {
    const stops = colors.map((hex, i) => ({
        pos: i / (colors.length - 1),
        rgb: hexToRgbTuple(hex)
    }));
    return sampleStops(
        stops,
        remapThroughHandles(t, handles),
        false
    );
}

function sampleRainbow(t, handlePos) {
    const stops = [];
    for (let i = 0; i <= 12; i++) {
        stops.push({
            pos: i / 12,
            rgb: hueToRgb((i / 12) * 360)
        });
    }
    return sampleStops(stops, t + handlePos, true);
}

function sampleOuterMiddle(colorA, colorB, t, handlePos) {
    const mid = Math.max(0.08, Math.min(0.92, handlePos));
    return sampleStops([
        { pos: 0, rgb: hexToRgbTuple(colorA) },
        { pos: mid, rgb: hexToRgbTuple(colorB) },
        { pos: 1, rgb: hexToRgbTuple(colorA) }
    ], t, false);
}

function applyGradientToSelection(config) {
    if (selectedIndices.length === 0) {
        return false;
    }

    const n = selectedIndices.length;

    selectedIndices.forEach((charIndex, k) => {
        const t = n <= 1 ? 0 : k / (n - 1);
        let rgb;

        switch (config.type) {
            case GRADIENT_TYPES.RAINBOW:
                rgb = sampleRainbow(t, config.handles[0]);
                break;
            case GRADIENT_TYPES.TWO_COLOR:
            case GRADIENT_TYPES.THREE_COLOR:
                rgb = sampleWeightedLinear(config.colors, config.handles, t);
                break;
            case GRADIENT_TYPES.OUTER_MIDDLE:
                rgb = sampleOuterMiddle(
                    config.colors[0],
                    config.colors[1],
                    t,
                    config.handles[0]
                );
                break;
            default:
                return;
        }

        const style = ensureStyle(charIndex);
        const hex = rgbTupleToHex(rgb);

        if (outlineEditMode) {
            style.outline = true;
            style.outlineColor = hex;
        } else {
            style.color = hex;
        }
    });

    renderHighlights();
    selectionLocked ? showSelectionText() : showFullText();
    return true;
}

function selectionStyleState(prop) {
    if (
        selectedIndices.length === 0
    ) {
        return "off";
    }

    let sawOn = false;
    let sawOff = false;

    for (
        const i of selectedIndices
    ) {
        const style =
            getStyle(i);

        const isOn =
            !!(
                style &&
                style[prop]
            );

        if (isOn) {
            sawOn = true;
        } else {
            sawOff = true;
        }

        if (
            sawOn &&
            sawOff
        ) {
            return "mixed";
        }
    }

    return sawOn
        ? "on"
        : "off";
}

function setButtonTriState(
    btn,
    state
) {
    if (!btn) {
        return;
    }

    btn.setAttribute(
        "aria-pressed",
        state === "on"
            ? "true"
            : state === "mixed"
                ? "mixed"
                : "false"
    );

    btn.classList.toggle(
        "is-mixed",
        state === "mixed"
    );
}

const selectionSyncCallbacks =
    [];

function onSelectionSync(fn) {
    selectionSyncCallbacks.push(
        fn
    );
}

function syncToolbarWithSelection() {
    const boldBtn =
        document.getElementById(
            "style-bold"
        );

    const italicBtn =
        document.getElementById(
            "style-italic"
        );

    const underlineBtn =
        document.getElementById(
            "style-underline"
        );

    const strikethroughBtn =
        document.getElementById(
            "style-strikethrough"
        );

    const outlineToggle =
        document.getElementById(
            "outline-toggle"
        );

    setButtonTriState(
        boldBtn,
        selectionStyleState(
            "bold"
        )
    );

    setButtonTriState(
        italicBtn,
        selectionStyleState(
            "italic"
        )
    );

    setButtonTriState(
        underlineBtn,
        selectionStyleState(
            "underline"
        )
    );

    setButtonTriState(
        strikethroughBtn,
        selectionStyleState(
            "strikethrough"
        )
    );

    if (outlineToggle) {
        outlineToggle.setAttribute(
            "aria-pressed",
            outlineEditMode
                ? "true"
                : "false"
        );

        outlineToggle.classList.remove(
            "is-mixed"
        );
    }

    selectionSyncCallbacks.forEach(
        fn => fn()
    );
}

lobbyTitle.addEventListener(
    "input",
    () => {
        if (restoringHistory) {
            return;
        }

        reconcileStylesWithEdit(
            lobbyTitle.value
        );

        previousValue =
            lobbyTitle.value;

        refreshDisplayView();
        pushHistory();

        clearSelection();
    }
);

lobbyTitle.addEventListener(
    "scroll",
    syncOverlayScroll
);

lobbyTitle.addEventListener(
    "beforeinput",
    e => {
        if (
            e.inputType ===
            "historyUndo" ||
            e.inputType ===
            "historyRedo"
        ) {
            e.preventDefault();
        }
    }
);

let ctrlHeld = false;
let keyboardSelectionAnchor = 0;
let touchSelectionTimer = null;
let touchSelectionStart = -1;
let touchSelecting = false;
let suppressNextTouchClick = false;
let keyboardCaretVisible = false;

function syncSelectionFromTextRange(
    start,
    end
) {
    const safeStart =
        Math.max(
            0,
            Math.min(
                start,
                lobbyTitle.value.length
            )
        );
    const safeEnd =
        Math.max(
            safeStart,
            Math.min(
                end,
                lobbyTitle.value.length
            )
        );

    selectedIndices = [];
    addRange(
        safeStart,
        safeEnd
    );
    selectionLocked =
        selectedIndices.length > 0;

    if (
        safeStart !==
        safeEnd &&
        lobbyTitle.selectionStart !==
        safeStart
    ) {
        lobbyTitle.setSelectionRange(
            safeStart,
            safeEnd
        );
    }

    renderHighlights();

    if (selectionLocked) {
        showSelectionText();
    } else {
        showFullText();
    }

    syncToolbarWithSelection();
}

function applyKeyboardSelection(
    nextIndices,
    replace = false
) {
    if (!nextIndices.length) {
        return;
    }

    const uniqueIndices =
        [...new Set(nextIndices)].sort(
            (a, b) => a - b
        );

    if (replace) {
        selectedIndices = uniqueIndices;
    } else {
        uniqueIndices.forEach(index => {
            if (!selectedIndices.includes(index)) {
                selectedIndices.push(index);
            } else {
                selectedIndices = selectedIndices.filter(
                    i => i !== index
                );
            }
        });

        selectedIndices.sort(
            (a, b) => a - b
        );
    }

    selectionLocked =
        selectedIndices.length > 0;
    keyboardSelectionAnchor =
        uniqueIndices[uniqueIndices.length - 1] ??
        keyboardSelectionAnchor;

    renderHighlights();

    if (selectionLocked) {
        showSelectionText();
    } else {
        showFullText();
    }

    syncToolbarWithSelection();
}

function handleSingleLetterSelection(
    direction
) {
    const textLength =
        lobbyTitle.value.length;

    if (textLength === 0) {
        return;
    }

    keyboardCaretVisible = true;

    const target =
        direction === "left"
            ? Math.max(
                  0,
                  keyboardSelectionAnchor - 1
              )
            : Math.min(
                  textLength - 1,
                  keyboardSelectionAnchor + 1
              );

    if (
        target < 0 ||
        target >= textLength
    ) {
        return;
    }

    keyboardSelectionAnchor = target;
    selectionLocked = selectedIndices.length > 0;

    renderHighlights();

    if (selectionLocked) {
        showSelectionText();
    } else {
        showFullText();
    }

    syncToolbarWithSelection();
}

function handleShiftArrowSelection(
    direction
) {
    const textLength =
        lobbyTitle.value.length;

    if (
        textLength === 0
    ) {
        return;
    }

    keyboardCaretVisible = true;

    const target =
        direction === "left"
            ? Math.max(
                  0,
                  keyboardSelectionAnchor - 1
              )
            : Math.min(
                  textLength - 1,
                  keyboardSelectionAnchor + 1
              );

    if (
        target < 0 ||
        target >= textLength
    ) {
        return;
    }

    const nextSelection =
        new Set(selectedIndices);
    nextSelection.add(target);

    selectedIndices = [...nextSelection].sort(
        (a, b) => a - b
    );
    keyboardSelectionAnchor = target;
    selectionLocked =
        selectedIndices.length > 0;

    renderHighlights();

    if (selectionLocked) {
        showSelectionText();
    } else {
        showFullText();
    }

    syncToolbarWithSelection();
}

lobbyTitle.addEventListener(
    "select",
    () => {
        if (ctrlHeld) {
            return;
        }

        const start =
            lobbyTitle.selectionStart;

        const end =
            lobbyTitle.selectionEnd;

        if (start !== end) {
            selectedIndices = [];

            addRange(
                start,
                end
            );

            selectionLocked = true;

            renderHighlights();
            showSelectionText();
            syncToolbarWithSelection();
        }
    }
);

lobbyTitle.addEventListener(
    "keyup",
    e => {
        if (
            e.key === "z" ||
            e.key === "Z" ||
            e.key === "y" ||
            e.key === "Y"
        ) {
            return;
        }

        const start =
            lobbyTitle.selectionStart;

        const end =
            lobbyTitle.selectionEnd;

        if (start !== end) {
            selectedIndices = [];

            addRange(
                start,
                end
            );

            selectionLocked = true;

            renderHighlights();
            showSelectionText();
            syncToolbarWithSelection();
        }
    }
);

document.addEventListener(
    "keydown",
    e => {
        if (
            e.key === "Control" ||
            e.key === "Meta"
        ) {
            ctrlHeld = true;
        }

        if (
            e.ctrlKey &&
            (e.key === "q" ||
                e.key === "Q")
        ) {
            e.preventDefault();
            keyboardCaretVisible = false;
            selectedIndices = [];
            selectionLocked = false;
            renderHighlights();
            showFullText();
            syncToolbarWithSelection();
        }

        const ctrlOrCmd =
            e.ctrlKey ||
            e.metaKey;

        if (
            ctrlOrCmd &&
            (
                e.key === "z" ||
                e.key === "Z"
            )
        ) {
            e.preventDefault();

            if (e.shiftKey) {
                redoHistory();
            } else {
                undoHistory();
            }
            return;
        }

        if (
            ctrlOrCmd &&
            (
                e.key === "y" ||
                e.key === "Y"
            )
        ) {
            e.preventDefault();
            redoHistory();
            return;
        }

        const isArrowKey =
            e.key === "ArrowLeft" ||
            e.key === "ArrowRight" ||
            e.key === "Left" ||
            e.key === "Right";

        if (!isArrowKey || e.altKey) {
            return;
        }

        const direction =
            e.key === "ArrowLeft" ||
            e.key === "Left"
                ? "left"
                : "right";

        if (ctrlOrCmd) {
            return;
        }

        e.preventDefault();

        if (e.shiftKey) {
            handleShiftArrowSelection(
                direction
            );
            return;
        }

        handleSingleLetterSelection(
            direction
        );
    }
);

document.addEventListener(
    "keyup",
    e => {
        if (
            e.key === "Control" ||
            e.key === "Meta"
        ) {
            ctrlHeld = false;
        }
    }
);

window.addEventListener(
    "blur",
    () => {
        ctrlHeld = false;
    }
);

function charIndexFromVisualPoint(
    clientX,
    clientY
) {
    const text =
        lobbyTitle.value;

    if (!text.length) {
        return 0;
    }

    const cells =
        highlightOverlay.querySelectorAll(
            "[data-char-index]"
        );

    if (!cells.length) {
        return text.length;
    }

    for (const cell of cells) {
        const rect =
            cell.getBoundingClientRect();

        if (
            clientY < rect.top ||
            clientY > rect.bottom
        ) {
            continue;
        }

        const index = Number(
            cell.getAttribute(
                "data-char-index"
            )
        );

        const midpoint =
            rect.left +
            rect.width / 2;

        if (clientX <= midpoint) {
            return index;
        }

        if (clientX <= rect.right) {
            return index + 1;
        }
    }

    const firstRect =
        cells[0].getBoundingClientRect();

    if (clientX <= firstRect.left) {
        return 0;
    }

    return text.length;
}

function updateTouchSelection(index) {
    const textLength = lobbyTitle.value.length;
    const end = Math.max(
        0,
        Math.min(index, textLength - 1)
    );
    const start = Math.min(
        touchSelectionStart,
        end
    );
    const finish = Math.max(
        touchSelectionStart,
        end
    );

    for (let i = start; i <= finish; i++) {
        if (lobbyTitle.value[i] !== "\n") {
            addIndex(i);
        }
    }

    selectionLocked = selectedIndices.length > 0;
    renderHighlights();

    if (selectionLocked) {
        showSelectionText();
    } else {
        showFullText();
    }

    syncToolbarWithSelection();
}

lobbyTitle.addEventListener(
    "pointerdown",
    e => {
        if (e.pointerType !== "touch" || !lobbyTitle.value.length) {
            return;
        }

        touchSelectionStart = charIndexFromVisualPoint(
            e.clientX,
            e.clientY
        );

        if (
            touchSelectionStart >= lobbyTitle.value.length ||
            lobbyTitle.value[touchSelectionStart] === "\n"
        ) {
            touchSelectionStart = -1;
            return;
        }

        touchSelecting = false;
        touchSelectionTimer = setTimeout(() => {
            touchSelectionTimer = null;
            touchSelecting = true;
            updateTouchSelection(touchSelectionStart);
        }, 350);
    }
);

lobbyTitle.addEventListener(
    "pointermove",
    e => {
        if (
            e.pointerType !== "touch" ||
            touchSelectionStart < 0
        ) {
            return;
        }

        if (touchSelecting) {
            e.preventDefault();
            updateTouchSelection(
                charIndexFromVisualPoint(
                    e.clientX,
                    e.clientY
                )
            );
        }
    }
);

lobbyTitle.addEventListener(
    "pointerup",
    e => {
        if (e.pointerType !== "touch") {
            return;
        }

        if (touchSelectionTimer) {
            clearTimeout(touchSelectionTimer);
            touchSelectionTimer = null;
        }

        if (touchSelecting) {
            suppressNextTouchClick = true;
        }

        touchSelecting = false;
        touchSelectionStart = -1;
    }
);

lobbyTitle.addEventListener(
    "pointercancel",
    e => {
        if (e.pointerType !== "touch") {
            return;
        }

        if (touchSelectionTimer) {
            clearTimeout(touchSelectionTimer);
            touchSelectionTimer = null;
        }

        touchSelecting = false;
        touchSelectionStart = -1;
    }
);

lobbyTitle.addEventListener(
    "mousedown",
    e => {
        if (
            !(
                e.ctrlKey ||
                e.metaKey
            )
        ) {
            return;
        }

        e.preventDefault();

        const index =
            charIndexFromVisualPoint(
                e.clientX,
                e.clientY
            );

        const clickedChar =
            lobbyTitle.value[index];

        if (
            !clickedChar ||
            clickedChar === "\n"
        ) {
            return;
        }

        lobbyTitle.focus();

        lobbyTitle.setSelectionRange(
            index,
            index
        );

        if (
            selectedIndices.includes(
                index
            )
        ) {
            selectedIndices =
                selectedIndices.filter(
                    i => i !== index
                );
        } else {
            addIndex(index);
        }

        selectionLocked =
            selectedIndices.length > 0;

        renderHighlights();

        if (selectionLocked) {
            showSelectionText();
        } else {
            showFullText();
        }

        syncToolbarWithSelection();
    }
);

lobbyTitle.addEventListener(
    "click",
    e => {
        if (suppressNextTouchClick) {
            suppressNextTouchClick = false;
            return;
        }

        if (
            e.ctrlKey ||
            e.metaKey
        ) {
            return;
        }

        const start =
            lobbyTitle.selectionStart;

        const end =
            lobbyTitle.selectionEnd;

        if (start !== end) {
            return;
        }

        const index =
            charIndexFromVisualPoint(
                e.clientX,
                e.clientY
            );

        const clickedChar =
            lobbyTitle.value[index];

        if (
            clickedChar &&
            clickedChar !== "\n"
        ) {
            lobbyTitle.focus();

            lobbyTitle.setSelectionRange(
                index,
                index
            );

            selectedIndices = [];

            addIndex(index);

            selectionLocked = true;

            renderHighlights();
            showSelectionText();
            syncToolbarWithSelection();
        } else {
            clearSelection();
        }
    }
);

lobbyTitle.addEventListener(
    "blur",
    () => {
        if (!selectionLocked) {
            showFullText();
        }

        if (
            lobbyTitle.value === ""
        ) {
            styleHistory = [
                snapshotState()
            ];

            historyIndex = 0;
        }
    }
);

renderHighlights();
showFullText();
syncToolbarWithSelection();

copyButton.addEventListener(
    "click",
    () => {
    
        const textToCopy =
            generateRichText(
                lobbyTitle.value,
                charStyles
            );

        if (textToCopy) {
            navigator.clipboard
                .writeText(textToCopy)
                .then(() => {
                    alert(
                        "Copied to clipboard: " +
                        textToCopy
                    );
                })
                .catch(err => {
                    console.error(
                        "Failed to copy text: ",
                        err
                    );
                });
        } else {
            alert(
                "Nothing to copy!"
            );
        }
    }
);

const FONT_LIST = [
    {
        name: "Amatic SC",
        asset:
            "rbxasset://fonts/families/AmaticSC.json",
        previewFamily:
            "'Amatic SC', cursive"
    },
    {
        name: "Arimo",
        asset:
            "rbxasset://fonts/families/Arimo.json",
        previewFamily:
            "'Arimo', sans-serif"
    },
    {
        name: "Bangers",
        asset:
            "rbxasset://fonts/families/Bangers.json",
        previewFamily:
            "'Bangers', cursive"
    },
    {
        name: "Builder Sans",
        asset:
            "rbxasset://fonts/families/BuilderSans.json",
        previewFamily:
            "'Arimo', sans-serif"
    },
    {
        name: "Creepster",
        asset:
            "rbxasset://fonts/families/Creepster.json",
        previewFamily:
            "'Creepster', cursive"
    },
    {
        name: "Denk One",
        asset:
            "rbxasset://fonts/families/DenkOne.json",
        previewFamily:
            "'Denk One', sans-serif"
    },
    {
        name: "Fondamento",
        asset:
            "rbxasset://fonts/families/Fondamento.json",
        previewFamily:
            "'Fondamento', cursive"
    },
    {
        name: "Fredoka One",
        asset:
            "rbxasset://fonts/families/FredokaOne.json",
        previewFamily:
            "'Fredoka One', sans-serif"
    },
    {
        name: "Grenze Gotisch",
        asset:
            "rbxasset://fonts/families/GrenzeGotisch.json",
        previewFamily:
            "'Grenze Gotisch', serif"
    },
    {
        name: "Indie Flower",
        asset:
            "rbxasset://fonts/families/IndieFlower.json",
        previewFamily:
            "'Indie Flower', cursive"
    },
    {
        name: "Josefin Sans",
        asset:
            "rbxasset://fonts/families/JosefinSans.json",
        previewFamily:
            "'Josefin Sans', sans-serif"
    },
    {
        name: "Jura",
        asset:
            "rbxasset://fonts/families/Jura.json",
        previewFamily:
            "'Jura', sans-serif"
    },
    {
        name: "Kalam",
        asset:
            "rbxasset://fonts/families/Kalam.json",
        previewFamily:
            "'Kalam', cursive"
    },
    {
        name: "Luckiest Guy",
        asset:
            "rbxasset://fonts/families/LuckiestGuy.json",
        previewFamily:
            "'Luckiest Guy', cursive"
    },
    {
        name: "Merriweather",
        asset:
            "rbxasset://fonts/families/Merriweather.json",
        previewFamily:
            "'Merriweather', serif"
    },
    {
        name: "Michroma",
        asset:
            "rbxasset://fonts/families/Michroma.json",
        previewFamily:
            "'Michroma', sans-serif"
    },
    {
        name: "Montserrat",
        asset:
            "rbxasset://fonts/families/Montserrat.json",
        previewFamily:
            "'Montserrat', sans-serif"
    },
    {
        name: "Nunito",
        asset:
            "rbxasset://fonts/families/Nunito.json",
        previewFamily:
            "'Nunito', sans-serif"
    },
    {
        name: "Oswald",
        asset:
            "rbxasset://fonts/families/Oswald.json",
        previewFamily:
            "'Oswald', sans-serif"
    },
    {
        name: "Patrick Hand",
        asset:
            "rbxasset://fonts/families/PatrickHand.json",
        previewFamily:
            "'Patrick Hand', cursive"
    },
    {
        name: "Permanent Marker",
        asset:
            "rbxasset://fonts/families/PermanentMarker.json",
        previewFamily:
            "'Permanent Marker', cursive"
    },
    {
        name: "Roboto",
        asset:
            "rbxasset://fonts/families/Roboto.json",
        previewFamily:
            "'Roboto', sans-serif"
    },
    {
        name: "Roboto Condensed",
        asset:
            "rbxasset://fonts/families/RobotoCondensed.json",
        previewFamily:
            "'Roboto Condensed', sans-serif"
    },
    {
        name: "Roboto Mono",
        asset:
            "rbxasset://fonts/families/RobotoMono.json",
        previewFamily:
            "'Roboto Mono', monospace"
    },
    {
        name: "Sarpanch",
        asset:
            "rbxasset://fonts/families/Sarpanch.json",
        previewFamily:
            "'Sarpanch', sans-serif"
    },
    {
        name: "Special Elite",
        asset:
            "rbxasset://fonts/families/SpecialElite.json",
        previewFamily:
            "'Special Elite', cursive"
    },
    {
        name: "Titillium Web",
        asset:
            "rbxasset://fonts/families/TitilliumWeb.json",
        previewFamily:
            "'Titillium Web', sans-serif"
    },
    {
        name: "Ubuntu",
        asset:
            "rbxasset://fonts/families/Ubuntu.json",
        previewFamily:
            "'Ubuntu', sans-serif"
    }
];

(function initFontList() {
    const fontList =
        document.getElementById(
            "font-list"
        );

    if (!fontList) {
        return;
    }

    const buttonsByAsset =
        new Map();

    FONT_LIST.forEach(font => {
        const btn =
            document.createElement(
                "button"
            );

        btn.type = "button";
        btn.className =
            "font-option";

        btn.setAttribute(
            "aria-pressed",
            "false"
        );

        btn.setAttribute(
            "data-font-name",
            font.name
        );

        btn.setAttribute(
            "data-font-asset",
            font.asset
        );

        btn.title =
            font.name;

        const label =
            document.createElement(
                "span"
            );

        label.className =
            "font-option-name";

        label.textContent =
            font.name;

        const preview =
            document.createElement(
                "span"
            );

        preview.className =
            "font-option-preview";

        preview.style.fontFamily =
            font.previewFamily;

        preview.textContent =
            "AaBbCc 123";

        btn.appendChild(label);
        btn.appendChild(preview);

        btn.addEventListener(
            "click",
            () => {
                const isOn =
                    selectedIndices.length >
                    0 &&
                    selectedIndices.every(
                        i => {
                            const s =
                                getStyle(i);

                            return (
                                s &&
                                s.font &&
                                s.font.asset ===
                                font.asset
                            );
                        }
                    );

                applyStyleToSelection({
                    font: isOn
                        ? null
                        : font
                });

                syncToolbarWithSelection();
            }
        );

        buttonsByAsset.set(
            font.asset,
            btn
        );

        fontList.appendChild(btn);
    });

    function syncFontListWithSelection() {
        if (
            selectedIndices.length ===
            0
        ) {
            buttonsByAsset.forEach(
                btn =>
                    setButtonTriState(
                        btn,
                        "off"
                    )
            );

            return;
        }

        const assetsInSelection =
            new Set(
                selectedIndices.map(
                    i => {
                        const s =
                            getStyle(i);

                        return (
                            (
                                s &&
                                s.font &&
                                s.font.asset
                            ) ||
                            null
                        );
                    }
                )
            );

        if (
            assetsInSelection.size >
            1
        ) {
            buttonsByAsset.forEach(
                btn =>
                    setButtonTriState(
                        btn,
                        "mixed"
                    )
            );

            return;
        }

        const uniformAsset =
            assetsInSelection
                .values()
                .next()
                .value;

        buttonsByAsset.forEach(
            (btn, asset) => {
                setButtonTriState(
                    btn,
                    asset ===
                        uniformAsset
                        ? "on"
                        : "off"
                );
            }
        );
    }

    onSelectionSync(
        syncFontListWithSelection
    );
})();

document.addEventListener(
    "DOMContentLoaded",
    () => {
        const mapping = [
            {
                buttonId:
                    "font-button",
                panelSelector:
                    ".aside-left-full"
            },
            {
                buttonId:
                    "color-button",
                panelSelector:
                    ".color-panel-wrap"
            },
            {
                buttonId:
                    "style-button",
                panelSelector:
                    ".aside-bottom-right"
            }
        ];

        const panels =
            mapping
                .map(m =>
                    document.querySelector(
                        m.panelSelector
                    )
                )
                .filter(Boolean);

        const pendingClose =
            new WeakMap();

        function cancelPendingClose(
            panel
        ) {
            const pending =
                pendingClose.get(
                    panel
                );

            if (!pending) {
                return;
            }

            panel.removeEventListener(
                "transitionend",
                pending.onEnd
            );

            clearTimeout(
                pending.fallback
            );

            pendingClose.delete(
                panel
            );
        }

        function closePanel(
            panel
        ) {
            if (!panel) {
                return;
            }

            if (
                panel.classList.contains(
                    "menu-closed"
                ) &&
                panel.style.display ===
                "none"
            ) {
                return;
            }

            cancelPendingClose(
                panel
            );

            panel.classList.add(
                "menu-closed"
            );

            if (
                panel.classList.contains("color-panel-wrap")
            ) {
                panel.style.removeProperty("transform");
            }

            panel.setAttribute(
                "aria-hidden",
                "true"
            );

            const tidy = () => {
                if (
                    panel.classList.contains(
                        "menu-closed"
                    )
                ) {
                    if (
                        !panel.classList.contains(
                            "color-panel-wrap"
                        )
                    ) {
                        panel.style.display =
                            "none";
                    } else {
                        panel.style.display =
                            "";
                    }
                }

                pendingClose.delete(
                    panel
                );
            };

            const onEnd = e => {
                if (
                    e.target === panel &&
                    e.propertyName ===
                    "transform"
                ) {
                    tidy();
                }
            };

            const fallback =
                setTimeout(
                    tidy,
                    420
                );

            panel.addEventListener(
                "transitionend",
                onEnd
            );

            pendingClose.set(
                panel,
                {
                    onEnd,
                    fallback
                }
            );
        }

        function openPanel(
            panel
        ) {
            if (!panel) {
                return;
            }

            cancelPendingClose(
                panel
            );

            panel.style.display =
                "";

            panel.offsetHeight;

            panel.classList.remove(
                "menu-closed"
            );

            if (
                panel.classList.contains("color-panel-wrap")
            ) {
                panel.style.setProperty(
                    "transform",
                    isMobileLayout()
                        ? "none"
                        : "translateX(var(--offset-x)) translateY(var(--offset-y)) scaleY(1)",
                    "important"
                );
            }

           if (panel.classList.contains("color-panel-wrap")) {
    panel.addEventListener("transitionend", function onOpenEnd(e) {
        if (e.target === panel && e.propertyName === "transform") {
            panel.removeEventListener("transitionend", onOpenEnd);
            window.dispatchEvent(new Event("gradient-layout"));
        }
    });
    // fallback caso a transição não dispare (ex: reduced motion)
    setTimeout(() => window.dispatchEvent(new Event("gradient-layout")), 350);
}

            panel.setAttribute(
                "aria-hidden",
                "false"
            );
        }

        document.body.classList.add(
            "menus-initialized"
        );

        panels.forEach(panel => {
            panel.classList.add(
                "menu-closed"
            );

            panel.setAttribute(
                "aria-hidden",
                "true"
            );
            panel.style.display =
                "none";
        });

        const toggles = mapping
            .map(mappingItem => ({
                btn: document.getElementById(mappingItem.buttonId),
                panel: document.querySelector(mappingItem.panelSelector)
            }))
            .filter(item => item.btn && item.panel);

        function syncToggleButtons() {
            toggles.forEach(({ btn, panel }) => {
                btn.setAttribute(
                    "aria-expanded",
                    panel.classList.contains("menu-closed") ? "false" : "true"
                );
            });
        }

        // Scrolls just enough to show a freshly opened panel below the
        // sticky editor on the stacked mobile layout.
        function revealPanel(panel) {
            requestAnimationFrame(() => {
                const header = document.querySelector(".first-section");
                const rect = panel.getBoundingClientRect();
                const headerRect = header ? header.getBoundingClientRect() : null;
                // In the sideways layout the editor sits in another column,
                // so it only covers the panel when they overlap horizontally.
                const headerBottom =
                    headerRect &&
                    headerRect.right > rect.left &&
                    headerRect.left < rect.right
                        ? Math.max(0, headerRect.bottom)
                        : 0;
                const gap = 12;
                const topLimit = headerBottom + gap;
                let delta = 0;

                if (rect.top < topLimit) {
                    delta = rect.top - topLimit;
                } else if (rect.bottom > window.innerHeight - gap) {
                    delta = Math.min(
                        rect.bottom - (window.innerHeight - gap),
                        rect.top - topLimit
                    );
                }

                if (delta) {
                    window.scrollBy({ top: delta, behavior: "smooth" });
                }
            });
        }

        toggles.forEach(({ btn, panel }) => {
            btn.addEventListener("click", () => {
                const isClosed = panel.classList.contains("menu-closed");

                if (isClosed) {
                    if (isMobileLayout()) {
                        // Small screens show one panel at a time.
                        toggles.forEach(other => {
                            if (
                                other.panel !== panel &&
                                !other.panel.classList.contains("menu-closed")
                            ) {
                                closePanel(other.panel);
                            }
                        });
                    }

                    openPanel(panel);

                    if (isMobileLayout()) {
                        revealPanel(panel);
                    }
                } else {
                    closePanel(panel);
                }

                syncToggleButtons();
            });
        });

        syncToggleButtons();

        (function initPicker() {
            const sv =
                document.getElementById(
                    "sv"
                );

            const svCursor =
                document.getElementById(
                    "sv-cursor"
                );

            const hue =
                document.getElementById(
                    "hue"
                );

            const hueCursor =
                document.getElementById(
                    "hue-cursor"
                );

            const swatches =
                document.getElementById(
                    "swatches"
                );

            const colorHexInput =
                document.getElementById(
                    "color-hex-input"
                );

            const colorCircle =
                document.getElementById(
                    "color-circle"
                );

            const colorOpacityInput =
                document.getElementById(
                    "color-opacity-input"
                );

            const colorOpacityValue =
                document.getElementById(
                    "color-opacity-value"
                );

            const colorPanel =
                document.getElementById(
                    "color-panel-wrap"
                );

            const gradientPill =
                document.getElementById(
                    "gradient-pill"
                );

            const gradientPresets =
                document.getElementById(
                    "gradient-presets"
                );

            const gradientStopColors =
                document.getElementById(
                    "gradient-stop-colors"
                );

            const modeButtons =
                document.querySelectorAll(
                    "[data-color-mode]"
                );

            const topBox =
                document.querySelector(
                    ".aside-top-right"
                );

            if (
                !sv ||
                !hue ||
                !svCursor ||
                !hueCursor ||
                !colorHexInput
            ) {
                return;
            }

            let H = 320;
            let S = 0.6;
            let V = 1;

            let syncingFromSelection =
                false;

            let gradientConfig = {
                type: GRADIENT_TYPES.RAINBOW,
                colors: ["#ff0000", "#0000ff", "#00ff00"],
                handles: [0.04]
            };

            let activeGradientStop = 0;

            // Picker state saved when leaving solid mode, so switching back
            // shows the same solid color the user had before.
            let solidPickerState = null;

            let gradientPointerId = null;

            function hsvToRgb(
                h,
                s,
                v
            ) {
                let c =
                    v * s;

                let x =
                    c *
                    (
                        1 -
                        Math.abs(
                            (h / 60) %
                            2 -
                            1
                        )
                    );

                let m =
                    v - c;

                let r = 0;
                let g = 0;
                let b = 0;

                if (
                    h >= 0 &&
                    h < 60
                ) {
                    r = c;
                    g = x;
                    b = 0;
                } else if (
                    h < 120
                ) {
                    r = x;
                    g = c;
                    b = 0;
                } else if (
                    h < 180
                ) {
                    r = 0;
                    g = c;
                    b = x;
                } else if (
                    h < 240
                ) {
                    r = 0;
                    g = x;
                    b = c;
                } else if (
                    h < 300
                ) {
                    r = x;
                    g = 0;
                    b = c;
                } else {
                    r = c;
                    g = 0;
                    b = x;
                }

                return [
                    Math.round(
                        (r + m) *
                        255
                    ),
                    Math.round(
                        (g + m) *
                        255
                    ),
                    Math.round(
                        (b + m) *
                        255
                    )
                ];
            }

            function rgbToHex(
                r,
                g,
                b
            ) {
                return (
                    "#" +
                    [r, g, b]
                        .map(
                            x =>
                                x
                                    .toString(
                                        16
                                    )
                                    .padStart(
                                        2,
                                        "0"
                                    )
                        )
                        .join("")
                );
            }

            function rgbToHsv(
                r,
                g,
                b
            ) {
                r /= 255;
                g /= 255;
                b /= 255;

                const max =
                    Math.max(
                        r,
                        g,
                        b
                    );

                const min =
                    Math.min(
                        r,
                        g,
                        b
                    );

                const d =
                    max - min;

                let h = 0;

                if (d === 0) {
                    h = 0;
                } else if (
                    max === r
                ) {
                    h =
                        (
                            60 *
                            (
                                (g - b) /
                                d
                            ) +
                            360
                        ) % 360;
                } else if (
                    max === g
                ) {
                    h =
                        60 *
                        (
                            (b - r) /
                            d
                        ) +
                        120;
                } else {
                    h =
                        60 *
                        (
                            (r - g) /
                            d
                        ) +
                        240;
                }

                const s =
                    max === 0
                        ? 0
                        : d / max;

                const v = max;

                return [
                    h,
                    s,
                    v
                ];
            }

            function setFromHSV(
                commit = true
            ) {
                const [
                    r,
                    g,
                    b
                ] = hsvToRgb(
                    H,
                    S,
                    V
                );

                const hex =
                    rgbToHex(
                        r,
                        g,
                        b
                    );

                if (
                    colorHexInput
                ) {
                    colorHexInput.value =
                        hex;
                }

                if (
                    colorCircle
                ) {
                    colorCircle.style.backgroundColor =
                        hex;
                }

                if (topBox) {
                    topBox.style.setProperty(
                        "--picked-color",
                        hex
                    );
                }

                if (
                    !syncingFromSelection &&
                    colorCircle
                ) {
                    colorCircle.classList.remove(
                        "is-mixed"
                    );
                }

                sv.style.setProperty(
                    "--h",
                    H
                );

                svCursor.style.left =
                    S * 100 +
                    "%";

                svCursor.style.top =
                    (1 - V) *
                    100 +
                    "%";

                hueCursor.style.top =
                    (
                        1 -
                        H / 360
                    ) *
                    100 +
                    "%";

                if (
                    syncingFromSelection
                ) {
                    return;
                }

                if (
                    colorPanel &&
                    colorPanel.dataset.colorMode === "gradient" &&
                    gradientConfig.type !== GRADIENT_TYPES.RAINBOW
                ) {
                    gradientConfig.colors[activeGradientStop] = hex;
                    renderGradientStopColors();
                    renderGradientPill();
                    applyGradientToSelection(gradientConfig);
                    return;
                }

                if (
                    colorPanel &&
                    colorPanel.dataset.colorMode === "gradient"
                ) {
                    return;
                }

                const outlineMode =
                    outlineEditMode;

                if (outlineMode) {
                    applyStyleToSelection(
                        {
                            outline: true,
                            outlineColor:
                                hex
                        },
                        commit
                    );
                } else {
                    applyStyleToSelection(
                        {
                            color: hex
                        },
                        commit
                    );
                }
            }

            function setFromHex(
                hex,
                commit = true
            ) {
                if (!hex) {
                    return;
                }

                const v =
                    hex.replace(
                        "#",
                        ""
                    );

                if (
                    v.length !== 6
                ) {
                    return;
                }

                const r =
                    parseInt(
                        v.slice(
                            0,
                            2
                        ),
                        16
                    );

                const g =
                    parseInt(
                        v.slice(
                            2,
                            4
                        ),
                        16
                    );

                const b =
                    parseInt(
                        v.slice(
                            4,
                            6
                        ),
                        16
                    );

                const [
                    h,
                    s,
                    vi
                ] = rgbToHsv(
                    r,
                    g,
                    b
                );

                H = h;
                S = s;
                V = vi;

                setFromHSV(
                    commit
                );
            }

            function gradientColors() {
                if (gradientConfig.type === GRADIENT_TYPES.RAINBOW) {
                    return [];
                }

                return gradientConfig.colors;
            }

            function showHexWithoutApplying(hex) {
                syncingFromSelection = true;
                setFromHex(hex, false);
                syncingFromSelection = false;
            }

            // In gradient mode the picker edits the active stop, so it has to
            // show that stop's color, not the selection's or the solid one.
            function syncPickerToActiveGradientStop() {
                if (gradientConfig.type === GRADIENT_TYPES.RAINBOW) {
                    return;
                }

                const color = gradientConfig.colors[activeGradientStop];

                if (color) {
                    showHexWithoutApplying(color);
                }
            }

            function restoreSolidPicker() {
                if (!solidPickerState) {
                    return;
                }

                H = solidPickerState.H;
                S = solidPickerState.S;
                V = solidPickerState.V;

                syncingFromSelection = true;
                setFromHSV(false);
                syncingFromSelection = false;
            }

function renderGradientStopColors() {
    if (!gradientStopColors) {
        return;
    }

    gradientStopColors.innerHTML = "";
    gradientColors().forEach((color, index) => {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "color-circle gradient-stop-chip"; // reaproveita o .color-circle
        chip.style.backgroundColor = color;
        chip.classList.toggle("is-active", index === activeGradientStop);
        chip.dataset.stopIndex = index;
        chip.setAttribute("aria-label", `Edit gradient color ${index + 1}`);
        gradientStopColors.appendChild(chip);
    });

    const footer = document.querySelector(".color-footer");
    if (footer && gradientStopColors.parentElement !== footer) {
        footer.insertBefore(gradientStopColors, colorHexInput);
    }
}

            function renderGradientPill() {
                if (!gradientPill) {
                    return;
                }

                const colors = gradientColors();
                const slices = 48;
                gradientPill.innerHTML = "";

                for (let i = 0; i < slices; i++) {
                    const t = i / (slices - 1);
                    let rgb;

                    if (gradientConfig.type === GRADIENT_TYPES.RAINBOW) {
                        rgb = sampleRainbow(t, gradientConfig.handles[0]);
                    } else if (gradientConfig.type === GRADIENT_TYPES.OUTER_MIDDLE) {
                        rgb = sampleOuterMiddle(
                            colors[0],
                            colors[1],
                            t,
                            gradientConfig.handles[0]
                        );
                    } else {
                        rgb = sampleWeightedLinear(
                            colors,
                            gradientConfig.handles,
                            t
                        );
                    }

                    const slice = document.createElement("div");
                    slice.className = "gradient-slice";
                    slice.style.backgroundColor = rgbTupleToHex(rgb);
                    gradientPill.appendChild(slice);
                }

                gradientConfig.handles.forEach((position, index) => {
                    const handle = document.createElement("button");
                    handle.type = "button";
                    handle.className = "gradient-handle";
                    handle.style.left = `${position * 100}%`;
                    handle.dataset.handleIndex = index;
                    handle.setAttribute("aria-label", "Move gradient handle");
                    gradientPill.appendChild(handle);
                });
            }

            function setGradientType(type) {
                gradientConfig.type = type;
                activeGradientStop = 0;

                if (colorPanel) {
                    colorPanel.classList.toggle(
                        "rainbow-mode",
                        type === GRADIENT_TYPES.RAINBOW
                    );
                }

                // Presets start from the color the user had in solid mode.
                const baseColor =
                    (solidPickerState && solidPickerState.hex) ||
                    colorHexInput.value ||
                    "#ff33cc";

                if (type === GRADIENT_TYPES.TWO_COLOR || type === GRADIENT_TYPES.OUTER_MIDDLE) {
                    gradientConfig.colors = [baseColor, "#ffffff"];
                } else if (type === GRADIENT_TYPES.THREE_COLOR) {
                    gradientConfig.colors = ["#ff0000", baseColor, "#0000ff"];
                } else {
                    gradientConfig.colors = ["#ff0000", "#00ff00", "#0000ff"];
                }

if (type === GRADIENT_TYPES.THREE_COLOR) {
    gradientConfig.handles = [0.33, 0.67];
} else if (type === GRADIENT_TYPES.OUTER_MIDDLE) {
    gradientConfig.handles = [0.3]; // cor do meio domina ~90% do centro
} else {
    gradientConfig.handles = [0.5];
}

                renderGradientPill();
                renderGradientStopColors();
                syncGradientLayout();
                syncPickerToActiveGradientStop();
                applyGradientToSelection(gradientConfig);
            }

            function syncGradientLayout() {
                const stylePanel = document.querySelector(
                    ".aside-bottom-right"
                );

                if (!colorPanel || !stylePanel) {
                    return;
                }

                if (
                    isMobileLayout() ||
                    colorPanel.dataset.colorMode !== "gradient"
                ) {
                    stylePanel.style.top = "";
                    stylePanel.style.bottom = "";
                    return;
                }

                stylePanel.style.top = `${
                    colorPanel.offsetTop +
                    colorPanel.offsetHeight +
                    20
                }px`;
                stylePanel.style.bottom = "auto";
            }

            window.addEventListener(
                "gradient-layout",
                syncGradientLayout
            );

            function setColorMode(mode) {
                if (!colorPanel) {
                    return;
                }

                const previousMode = colorPanel.dataset.colorMode;

                if (mode === "gradient" && previousMode !== "gradient") {
                    solidPickerState = {
                        H,
                        S,
                        V,
                        hex: colorHexInput.value
                    };
                }

                colorPanel.dataset.colorMode = mode;
                colorPanel.classList.toggle(
                    "rainbow-mode",
                    mode === "gradient" &&
                    gradientConfig.type === GRADIENT_TYPES.RAINBOW
                );
                modeButtons.forEach(button => {
                    const active = button.dataset.colorMode === mode;
                    button.classList.toggle("is-active", active);
                    button.setAttribute("aria-selected", active ? "true" : "false");
                });

                if (mode === "gradient") {
                    renderGradientPill();
                    renderGradientStopColors();
                    syncPickerToActiveGradientStop();
                } else if (previousMode === "gradient") {
                    // Same state as working only in solid mode: the last solid
                    // color, replaced by the selection's color when it is
                    // uniform, or flagged as mixed when it is not.
                    restoreSolidPicker();
                    syncColorPickerFromSelection();
                }

                syncGradientLayout();
            }

            modeButtons.forEach(button => {
                button.addEventListener("click", () => {
                    setColorMode(button.dataset.colorMode);
                });
            });

            if (gradientPresets) {
                gradientPresets.addEventListener("click", e => {
                    const button = e.target.closest("[data-gradient-type]");

                    if (!button) {
                        return;
                    }

                    setGradientType(button.dataset.gradientType);
                    if (selectedIndices.length > 0) {
                        pushHistory();
                    }
                });
            }

            if (gradientStopColors) {
                gradientStopColors.addEventListener("click", e => {
                    const chip = e.target.closest("[data-stop-index]");

                    if (!chip) {
                        return;
                    }

                    activeGradientStop = Number(chip.dataset.stopIndex);
                    renderGradientStopColors();
                    syncPickerToActiveGradientStop();
                });
            }

            if (gradientPill) {
                gradientPill.addEventListener("pointerdown", e => {
                    const handle = e.target.closest(".gradient-handle");

                    if (!handle) {
                        return;
                    }

                    gradientPointerId = e.pointerId;
                    if (
                        typeof gradientPill.setPointerCapture === "function"
                    ) {
                        try {
                            gradientPill.setPointerCapture(e.pointerId);
                        } catch {
                        }
                    }
                    const handleIndex = Number(handle.dataset.handleIndex);

                    const updateHandle = event => {
                        const rect = gradientPill.getBoundingClientRect();
                        let position = (event.clientX - rect.left) / rect.width;
                        position = Math.max(0.04, Math.min(0.96, position));

                        const previous = gradientConfig.handles[handleIndex - 1];
                        const next = gradientConfig.handles[handleIndex + 1];
                        if (previous !== undefined) position = Math.max(previous + 0.04, position);
                        if (next !== undefined) position = Math.min(next - 0.04, position);

                        gradientConfig.handles[handleIndex] = position;
                        renderGradientPill();
                        applyGradientToSelection(gradientConfig);
                    };

                    const finishHandle = event => {
                        if (event.pointerId !== gradientPointerId) return;
                        gradientPill.removeEventListener("pointermove", updateHandle);
                        gradientPill.removeEventListener("pointerup", finishHandle);
                        gradientPill.removeEventListener("pointercancel", finishHandle);
                        gradientPointerId = null;
                        pushHistory();
                    };

                    gradientPill.addEventListener("pointermove", updateHandle);
                    gradientPill.addEventListener("pointerup", finishHandle);
                    gradientPill.addEventListener("pointercancel", finishHandle);
                    e.preventDefault();
                });
            }

            if (gradientPresets) {
                const syncGradientPresetState = () => {
                    gradientPresets.querySelectorAll("[data-gradient-type]").forEach(button => {
                        const disabled = selectedIndices.length === 0;
                        button.setAttribute("aria-disabled", disabled ? "true" : "false");
                        button.classList.toggle("is-disabled", disabled);
                    });
                };

                onSelectionSync(syncGradientPresetState);
                syncGradientPresetState();
            }

            setColorMode("solid");
            renderGradientPill();

            function syncColorPickerFromSelection() {
                const outlineMode =
                    outlineEditMode;

                if (
                    selectedIndices.length ===
                    0
                ) {
                    setMixedIndicator(
                        false
                    );

                    setOpacityUI(1);

                    return;
                }

            
                const opacityProp =
                    outlineMode
                        ? "outlineOpacity"
                        : "opacity";

                const opacities =
                    selectedIndices.map(
                        i => {
                            const s =
                                getStyle(
                                    i
                                );

                            return (
                                s &&
                                    typeof s[
                                        opacityProp
                                    ] ===
                                    "number"
                                    ? s[
                                        opacityProp
                                    ]
                                    : 1
                            );
                        }
                    );

                const opacityAllSame =
                    opacities.every(
                        o =>
                            o ===
                            opacities[0]
                    );

                setOpacityUI(
                    opacityAllSame
                        ? opacities[0]
                        : 1
                );

                if (
                    colorPanel &&
                    colorPanel.dataset.colorMode === "gradient"
                ) {
                    syncPickerToActiveGradientStop();
                    return;
                }

                const prop =
                    outlineMode
                        ? "outlineColor"
                        : "color";

                const colors =
                    selectedIndices.map(
                        i => {
                            const s =
                                getStyle(
                                    i
                                );

                            return (
                                (
                                    s &&
                                    s[prop]
                                ) ||
                                null
                            );
                        }
                    );

                const allSame =
                    colors.every(
                        c =>
                            c ===
                            colors[0]
                    );

                if (!allSame) {
                    setMixedIndicator(
                        true
                    );

                    return;
                }

                setMixedIndicator(
                    false
                );

                const color =
                    colors[0];

                if (!color) {
                    return;
                }

                syncingFromSelection =
                    true;

                setFromHex(
                    color
                );

                syncingFromSelection =
                    false;
            }

            function setMixedIndicator(
                isMixed
            ) {
                if (
                    colorCircle
                ) {
                    colorCircle.classList.toggle(
                        "is-mixed",
                        isMixed
                    );
                }
            }

            onSelectionSync(
                syncColorPickerFromSelection
            );

            setFromHSV();

            let svDragging =
                false;
            let svPointerId =
                null;
            let svPointerX = 0.5;
            let svPointerY = 0.5;

            function clampSVValue(
                value
            ) {
                return Math.max(
                    0,
                    Math.min(
                        1,
                        value
                    )
                );
            }

            function setSVFromNormalized(
                x,
                y,
                commit = false
            ) {
                const clampedX =
                    clampSVValue(x);
                const clampedY =
                    clampSVValue(y);

                svPointerX =
                    clampedX;
                svPointerY =
                    clampedY;
                S = clampedX;
                V = 1 - clampedY;

                setFromHSV(
                    commit
                );
            }

            function updateSVFromPointer(
                e
            ) {
                const rect =
                    sv.getBoundingClientRect();

                const x =
                    (
                        e.clientX -
                        rect.left
                    ) /
                    rect.width;

                const y =
                    (
                        e.clientY -
                        rect.top
                    ) /
                    rect.height;

                setSVFromNormalized(
                    x,
                    y,
                    false
                );
            }

            function stopSVDrag(
                pointerId
            ) {
                if (
                    svPointerId !==
                    null &&
                    pointerId !==
                    undefined &&
                    svPointerId !==
                    pointerId
                ) {
                    return;
                }

                if (
                    svDragging
                ) {
                    svDragging =
                        false;
                    svPointerId =
                        null;

                    if (
                        typeof sv.releasePointerCapture ===
                            "function" &&
                        sv.hasPointerCapture(
                            pointerId
                        )
                    ) {
                        sv.releasePointerCapture(
                            pointerId
                        );
                    }

                    commitPendingStyleChange();
                }
            }

            sv.addEventListener(
                "pointerdown",
                e => {
                    if (
                        e.button !==
                        0
                    ) {
                        return;
                    }

                    svDragging =
                        true;
                    svPointerId =
                        e.pointerId;

                    if (
                        typeof sv.setPointerCapture ===
                            "function"
                    ) {
                        sv.setPointerCapture(
                            e.pointerId
                        );
                    }

                    updateSVFromPointer(
                        e
                    );
                }
            );

            sv.addEventListener(
                "pointermove",
                e => {
                    if (
                        !svDragging ||
                        e.pointerId !==
                        svPointerId
                    ) {
                        return;
                    }

                    updateSVFromPointer(
                        e
                    );
                }
            );

            sv.addEventListener(
                "pointerup",
                e => {
                    stopSVDrag(
                        e.pointerId
                    );
                }
            );

            sv.addEventListener(
                "pointercancel",
                e => {
                    stopSVDrag(
                        e.pointerId
                    );
                }
            );

            sv.addEventListener(
                "touchstart",
                e => {
                    svDragging =
                        true;

                    updateSVFromEvent(
                        e
                    );

                    e.preventDefault();
                }
            );

            window.addEventListener(
                "touchmove",
                e => {
                    if (
                        svDragging
                    ) {
                        updateSVFromEvent(
                            e
                        );
                    }
                }
            );

            window.addEventListener(
                "touchend",
                () => {
                    if (
                        svDragging
                    ) {
                        svDragging =
                            false;

                        commitPendingStyleChange();
                    }
                }
            );

            let hueDragging =
                false;

            function updateHueFromEvent(
                e
            ) {
                const rect =
                    hue.getBoundingClientRect();

                const clientY =
                    e.touches
                        ? e.touches[0]
                            .clientY
                        : e.clientY;

                let y =
                    (
                        clientY -
                        rect.top
                    ) /
                    rect.height;

                y = Math.max(
                    0,
                    Math.min(
                        1,
                        y
                    )
                );

                H =
                    (1 - y) *
                    360;

                setFromHSV(
                    false
                );
            }

            hue.addEventListener(
                "mousedown",
                e => {
                    hueDragging =
                        true;

                    updateHueFromEvent(
                        e
                    );
                }
            );

            window.addEventListener(
                "mousemove",
                e => {
                    if (
                        hueDragging
                    ) {
                        updateHueFromEvent(
                            e
                        );
                    }
                }
            );

            window.addEventListener(
                "mouseup",
                () => {
                    if (
                        hueDragging
                    ) {
                        hueDragging =
                            false;

                        commitPendingStyleChange();
                    }
                }
            );

            hue.addEventListener(
                "touchstart",
                e => {
                    hueDragging =
                        true;

                    updateHueFromEvent(
                        e
                    );

                    e.preventDefault();
                }
            );

            window.addEventListener(
                "touchmove",
                e => {
                    if (
                        hueDragging
                    ) {
                        updateHueFromEvent(
                            e
                        );
                    }
                }
            );

            window.addEventListener(
                "touchend",
                () => {
                    if (
                        hueDragging
                    ) {
                        hueDragging =
                            false;

                        commitPendingStyleChange();
                    }
                }
            );

            if (swatches) {
                swatches.addEventListener(
                    "click",
                    e => {
                        const btn =
                            e.target.closest(
                                ".swatch"
                            );

                        if (!btn) {
                            return;
                        }

                        const c =
                            btn.getAttribute(
                                "data-color"
                            );

                        setFromHex(c);
                    }
                );
            }

            function normalizeHex(
                raw
            ) {
                let v =
                    (
                        raw ||
                        ""
                    ).trim();

                if (
                    v &&
                    !v.startsWith(
                        "#"
                    )
                ) {
                    v =
                        "#" +
                        v;
                }

                return v;
            }

            function isValidHex(
                v
            ) {
                return /^#[0-9a-fA-F]{6}$/.test(
                    v
                );
            }

            function applyHex(
                raw,
                commit = true
            ) {
                const v =
                    normalizeHex(
                        raw
                    );

                if (
                    !isValidHex(v)
                ) {
                    return false;
                }

                setFromHex(
                    v,
                    commit
                );

                return true;
            }

            const colorOpacityLabel =
                document.getElementById(
                    "color-opacity-label"
                );

        
            function syncOpacityLabel() {
                if (!colorOpacityLabel) {
                    return;
                }

                colorOpacityLabel.textContent =
                    outlineEditMode
                        ? "Outline opacity"
                        : "Opacity";
            }

            onSelectionSync(
                syncOpacityLabel
            );

            syncOpacityLabel();

            function setOpacityUI(
                o
            ) {
                syncOpacityLabel();

                const pct =
                    Math.round(
                        o * 100
                    );

                if (
                    colorOpacityInput
                ) {
                    colorOpacityInput.value =
                        pct;
                }

                if (
                    colorOpacityValue
                ) {
                    colorOpacityValue.textContent =
                        pct + "%";
                }
            }

            function applyOpacity(
                o,
                commit = true
            ) {
                const clamped =
                    Math.max(
                        0,
                        Math.min(
                            1,
                            o
                        )
                    );

                setOpacityUI(
                    clamped
                );

              
                const opacityProp =
                    outlineEditMode
                        ? "outlineOpacity"
                        : "opacity";

                const patch = {
                    [opacityProp]:
                        clamped
                };

        
                if (outlineEditMode) {
                    patch.outline = true;
                }

                applyStyleToSelection(
                    patch,
                    commit
                );
            }

            if (colorOpacityInput) {
                colorOpacityInput.addEventListener(
                    "input",
                    () => {
                        applyOpacity(
                            Number(
                                colorOpacityInput.value
                            ) / 100,
                            false
                        );
                    }
                );

                colorOpacityInput.addEventListener(
                    "change",
                    () => {
                        applyOpacity(
                            Number(
                                colorOpacityInput.value
                            ) / 100,
                            true
                        );
                    }
                );
            }

            if (colorHexInput) {
                colorHexInput.addEventListener(
                    "input",
                    () => {
                        applyHex(
                            colorHexInput.value,
                            false
                        );
                    }
                );

                colorHexInput.addEventListener(
                    "keydown",
                    e => {
                        if (
                            e.key ===
                            "Enter"
                        ) {
                            const v =
                                normalizeHex(
                                    colorHexInput.value
                                );

                            if (
                                applyHex(
                                    v,
                                    true
                                )
                            ) {
                                colorHexInput.value =
                                    v;
                            }
                        }
                    }
                );

                colorHexInput.addEventListener(
                    "blur",
                    () => {
                        commitPendingStyleChange();
                    }
                );

                colorHexInput.addEventListener(
                    "paste",
                    e => {
                        const text =
                            (
                                e.clipboardData ||
                                window.clipboardData
                            ).getData(
                                "text"
                            );

                        if (!text) {
                            return;
                        }

                        e.preventDefault();

                        const v =
                            normalizeHex(
                                text
                            );

                        colorHexInput.value =
                            v;

                        applyHex(
                            v,
                            true
                        );
                    }
                );
            }

            if (colorCircle) {
                colorCircle.addEventListener(
                    "click",
                    () => {
                        if (
                            colorHexInput
                        ) {
                            colorHexInput.focus();
                            colorHexInput.select();
                        }
                    }
                );
            }

            const initial =
                colorHexInput &&
                    colorHexInput.value
                    ? colorHexInput.value.trim()
                    : "";

            if (
                initial.startsWith(
                    "#"
                )
            ) {
                setFromHex(
                    initial
                );
            }
        })();

        (function initOutlineToggle() {
            const toggle =
                document.getElementById(
                    "outline-toggle"
                );

            const joinPopup =
                document.getElementById(
                    "outline-join-popup"
                );

            if (!toggle) {
                return;
            }

            function syncPopupVisibility() {
                if (!joinPopup) {
                    return;
                }

                joinPopup.classList.toggle(
                    "outline-join-popup--open",
                    outlineEditMode
                );

                joinPopup.setAttribute(
                    "aria-hidden",
                    outlineEditMode
                        ? "false"
                        : "true"
                );
            }

            toggle.setAttribute(
                "aria-pressed",
                outlineEditMode
                    ? "true"
                    : "false"
            );

            syncPopupVisibility();

            toggle.addEventListener(
                "click",
                () => {
                    outlineEditMode =
                        !outlineEditMode;

                    toggle.setAttribute(
                        "aria-pressed",
                        outlineEditMode
                            ? "true"
                            : "false"
                    );

                    toggle.classList.remove(
                        "is-mixed"
                    );

                    syncPopupVisibility();

                    syncToolbarWithSelection();
                }
            );

          
            onSelectionSync(
                syncPopupVisibility
            );
        })();

        (function initOutlineJoinPopup() {
            const options =
                document.querySelectorAll(
                    ".outline-join-option"
                );

            if (!options.length) {
                return;
            }

            function currentJoinState() {
                if (
                    selectedIndices.length ===
                    0
                ) {
                    return "round";
                }

                const joins =
                    selectedIndices.map(
                        i => {
                            const s =
                                getStyle(i);

                            return (
                                (s &&
                                    s.outlineJoin) ||
                                "round"
                            );
                        }
                    );

                const allSame =
                    joins.every(
                        j =>
                            j === joins[0]
                    );

                return allSame
                    ? joins[0]
                    : null;
            }

            function syncJoinButtons() {
                const active =
                    currentJoinState();

                options.forEach(btn => {
                    btn.setAttribute(
                        "aria-pressed",
                        active !== null &&
                            btn.dataset
                                .join ===
                            active
                            ? "true"
                            : "false"
                    );
                });
            }

            options.forEach(btn => {
                btn.addEventListener(
                    "click",
                    () => {
                        applyStyleToSelection(
                            {
                                outlineJoin:
                                    btn
                                        .dataset
                                        .join
                            }
                        );

                        syncJoinButtons();
                    }
                );
            });

            onSelectionSync(
                syncJoinButtons
            );

            syncJoinButtons();
        })();

        (function initStyleButtons() {
            const boldBtn =
                document.getElementById(
                    "style-bold"
                );

            const italicBtn =
                document.getElementById(
                    "style-italic"
                );

            const underlineBtn =
                document.getElementById(
                    "style-underline"
                );

            const strikethroughBtn =
                document.getElementById(
                    "style-strikethrough"
                );

            const map = [
                [
                    boldBtn,
                    "bold"
                ],
                [
                    italicBtn,
                    "italic"
                ],
                [
                    underlineBtn,
                    "underline"
                ],
                [
                    strikethroughBtn,
                    "strikethrough"
                ]
            ];

            map.forEach(
                ([btn, prop]) => {
                    if (!btn) {
                        return;
                    }

                    btn.addEventListener(
                        "click",
                        () => {
                            const currentState =
                                selectionStyleState(
                                    prop
                                );

                            const nowOn =
                                currentState !==
                                "on";

                            applyStyleToSelection(
                                {
                                    [prop]:
                                        nowOn
                                }
                            );

                            syncToolbarWithSelection();
                        }
                    );
                }
            );
        })();
    }
);
// ---------------------------------------------------------------------
// "How to use" modal
// ---------------------------------------------------------------------
(function initHowToUseModal() {
    const trigger = document.getElementById("how-to-use-trigger");
    const modal = document.getElementById("how-to-use-modal");
    const closeBtn = document.getElementById("how-to-use-modal-close");

    if (!trigger || !modal) {
        return;
    }

    function openModal() {
        modal.getBoundingClientRect();

        requestAnimationFrame(() => {
            modal.classList.add("modal-open");
            modal.setAttribute("aria-hidden", "false");
        });
    }

    function closeModal() {
        modal.classList.remove("modal-open");
        modal.setAttribute("aria-hidden", "true");
    }

    trigger.addEventListener("click", openModal);

    trigger.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openModal();
        }
    });

    if (closeBtn) {
        closeBtn.addEventListener("click", closeModal);
    }

    modal.addEventListener("click", e => {
        if (e.target === modal) {
            closeModal();
        }
    });

    document.addEventListener("keydown", e => {
        if (e.key === "Escape" && modal.classList.contains("modal-open")) {
            closeModal();
        }
    });
})();

// ---------------------------------------------------------------------
// Footer: click to copy the Discord username
// ---------------------------------------------------------------------
(function initDiscordCopy() {
    const button = document.getElementById("discord-copy");

    if (!button) {
        return;
    }

    let feedbackTimer = null;

    function copyWithFallback(text) {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();

        try {
            document.execCommand("copy");
        } finally {
            area.remove();
        }
    }

    function showCopied() {
        button.classList.add("is-copied");
        clearTimeout(feedbackTimer);
        feedbackTimer = setTimeout(() => {
            button.classList.remove("is-copied");
        }, 1400);
    }

    button.addEventListener("click", () => {
        const text = button.dataset.copy || button.textContent.trim();

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard
                .writeText(text)
                .catch(() => copyWithFallback(text))
                .finally(showCopied);
        } else {
            copyWithFallback(text);
            showCopied();
        }
    });
})();