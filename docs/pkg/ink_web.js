export class IncenseProfile {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        IncenseProfileFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_incenseprofile_free(ptr, 0);
    }
    constructor() {
        const ret = wasm.incenseprofile_new();
        this.__wbg_ptr = ret;
        IncenseProfileFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    ptr() {
        const ret = wasm.incenseprofile_ptr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    sampleLength() {
        const ret = wasm.incenseprofile_sampleLength(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * 每點七個數字，按 x、y、濃度、半徑、展開程度、翻捲和分絲偏移排列。
     * 重用同一片緩衝區。取樣完成後要重新取得指標與長度。
     * @param {number} x
     * @param {number} y
     * @param {number} phase
     * @param {number} width
     * @param {number} trail_nodes
     * @param {number} time
     */
    sample(x, y, phase, width, trail_nodes, time) {
        wasm.incenseprofile_sample(this.__wbg_ptr, x, y, phase, width, trail_nodes, time);
    }
}
if (Symbol.dispose) IncenseProfile.prototype[Symbol.dispose] = IncenseProfile.prototype.free;

/**
 * 線香煙互動對照所用的狀態與平面的繪圖資料。
 */
export class IncenseReplay {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        IncenseReplayFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_incensereplay_free(ptr, 0);
    }
    /**
     * @returns {number}
     */
    absorbed() {
        const ret = wasm.incensereplay_absorbed(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * 把這組煙直接接到同一幀的 WASM 批次，不經過 JS 中轉。
     * @param {InkRaster} target
     * @param {number} spacing
     */
    appendStamps(target, spacing) {
        _assertClass(target, InkRaster);
        wasm.incensereplay_appendStamps(this.__wbg_ptr, target.__wbg_ptr, spacing);
    }
    /**
     * 依煙縷分組。每點七個 Profile 欄位，再加一個擴散量 spread。
     * @param {number} time
     */
    collect(time) {
        wasm.incensereplay_collect(this.__wbg_ptr, time);
    }
    /**
     * 先收集煙絲，再展開。下一次展開或 WASM 記憶體成長後須重新取得視圖。
     * @param {number} spacing
     * @returns {number}
     */
    expandStamps(spacing) {
        const ret = wasm.incensereplay_expandStamps(this.__wbg_ptr, spacing);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    lengthsPtr() {
        const ret = wasm.incensereplay_lengthsPtr(this.__wbg_ptr);
        return ret >>> 0;
    }
    constructor() {
        const ret = wasm.incensereplay_new();
        this.__wbg_ptr = ret;
        IncenseReplayFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    plumeCount() {
        const ret = wasm.incensereplay_plumeCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    pointPtr() {
        const ret = wasm.incensereplay_pointPtr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * 一筆煙源資料依序為 phase、寬度、原始尾跡節點數、可見度。
     * @param {Float64Array | number[]} rows
     */
    set_sources(rows) {
        const ptr0 = passArrayF64ToWasm0(rows, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        wasm.incensereplay_set_sources(this.__wbg_ptr, ptr0, len0);
    }
    /**
     * @returns {number}
     */
    stampCount() {
        const ret = wasm.incensereplay_stampCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @param {number} time
     * @param {boolean} held
     */
    step(time, held) {
        wasm.incensereplay_step(this.__wbg_ptr, time, held);
    }
}
if (Symbol.dispose) IncenseReplay.prototype[Symbol.dispose] = IncenseReplay.prototype.free;

export class InkRaster {
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        InkRasterFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_inkraster_free(ptr, 0);
    }
    /**
     * 每幀只重設一次，讓多組煙源依序附加。傳入實際像素尺寸及光柵倍率。
     * @param {number} width
     * @param {number} height
     * @param {number} scale
     * @param {boolean} webgl
     * @param {boolean} cull
     */
    begin(width, height, scale, webgl, cull) {
        wasm.inkraster_begin(this.__wbg_ptr, width, height, scale, webgl, cull);
    }
    /**
     * @param {Uint8Array | number[]} brush_alpha
     */
    constructor(brush_alpha) {
        const ptr0 = passArray8ToWasm0(brush_alpha, wasm.__wbindgen_malloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.inkraster_new(ptr0, len0);
        this.__wbg_ptr = ret;
        InkRasterFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    outside() {
        const ret = wasm.inkraster_outside(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * scale 為渲染像素相對於場景座標的比例。
     * @param {number} width
     * @param {number} height
     * @param {number} scale
     * @returns {number}
     */
    render(width, height, scale) {
        const ret = wasm.inkraster_render(this.__wbg_ptr, width, height, scale);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    stampCount() {
        const ret = wasm.inkraster_stampCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    stampPtr() {
        const ret = wasm.inkraster_stampPtr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    transparent() {
        const ret = wasm.inkraster_transparent(this.__wbg_ptr);
        return ret >>> 0;
    }
}
if (Symbol.dispose) InkRaster.prototype[Symbol.dispose] = InkRaster.prototype.free;

/**
 * 給 JavaScript 操作的墨煙世界。
 */
export class InkWorld {
    static __wrap(ptr) {
        const obj = Object.create(InkWorld.prototype);
        obj.__wbg_ptr = ptr;
        InkWorldFinalization.register(obj, obj.__wbg_ptr, obj);
        return obj;
    }
    __destroy_into_raw() {
        const ptr = this.__wbg_ptr;
        this.__wbg_ptr = 0;
        InkWorldFinalization.unregister(this);
        return ptr;
    }
    free() {
        const ptr = this.__destroy_into_raw();
        wasm.__wbg_inkworld_free(ptr, 0);
    }
    /**
     * @returns {number}
     */
    absorbed() {
        const ret = wasm.inkworld_absorbed(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * 把這組煙直接接到同一幀的 WASM 批次，不經過 JS 中轉。
     * @param {InkRaster} target
     * @param {number} spacing
     */
    appendStamps(target, spacing) {
        _assertClass(target, InkRaster);
        wasm.inkworld_appendStamps(this.__wbg_ptr, target.__wbg_ptr, spacing);
    }
    /**
     * @returns {number}
     */
    boost() {
        const ret = wasm.inkworld_boost(this.__wbg_ptr);
        return ret;
    }
    collectIncense() {
        wasm.inkworld_collectIncense(this.__wbg_ptr);
    }
    /**
     * 給效能頁用：一開始就有 `count` 縷墨煙。
     * @param {number} seed
     * @param {number} width
     * @param {number} height
     * @param {number} cx
     * @param {number} cy
     * @param {number} count
     * @returns {InkWorld}
     */
    static crowded(seed, width, height, cx, cy, count) {
        const ret = wasm.inkworld_crowded(seed, width, height, cx, cy, count);
        return InkWorld.__wrap(ret);
    }
    /**
     * 先收集煙絲，再展開。下一次展開或 WASM 記憶體成長後須重新取得視圖。
     * @param {number} spacing
     * @returns {number}
     */
    expandStamps(spacing) {
        const ret = wasm.inkworld_expandStamps(this.__wbg_ptr, spacing);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    gravity() {
        const ret = wasm.inkworld_gravity(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    heartRadius() {
        const ret = wasm.inkworld_heartRadius(this.__wbg_ptr);
        return ret;
    }
    /**
     * 正式網頁的線香煙。場景座標與畫布大小分開，重新排版時不重建煙絲。
     * @param {number} seed
     * @param {number} width
     * @param {number} height
     * @param {number} cx
     * @param {number} cy
     * @returns {InkWorld}
     */
    static incense(seed, width, height, cx, cy) {
        const ret = wasm.inkworld_incense(seed, width, height, cx, cy);
        return InkWorld.__wrap(ret);
    }
    /**
     * @returns {number}
     */
    lengthsPtr() {
        const ret = wasm.inkworld_lengthsPtr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * 範圍的左上角是 (0, 0)，(`cx`, `cy`) 是墨心的位置。
     * @param {number} seed
     * @param {number} width
     * @param {number} height
     * @param {number} cx
     * @param {number} cy
     */
    constructor(seed, width, height, cx, cy) {
        const ret = wasm.inkworld_new(seed, width, height, cx, cy);
        this.__wbg_ptr = ret;
        InkWorldFinalization.register(this, this.__wbg_ptr, this);
        return this;
    }
    /**
     * @returns {number}
     */
    nodesLen() {
        const ret = wasm.inkworld_nodesLen(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * 所有節點的座標，依序是 x, y, x, y……
     * @returns {number}
     */
    nodesPtr() {
        const ret = wasm.inkworld_nodesPtr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    plumeCount() {
        const ret = wasm.inkworld_plumeCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    pointPtr() {
        const ret = wasm.inkworld_pointPtr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    pressTime() {
        const ret = wasm.inkworld_pressTime(this.__wbg_ptr);
        return ret;
    }
    /**
     * 卷軸在下方時，把橫向位置 `x` 的待辦化成墨煙。
     * @param {number} x
     */
    releaseTodoFromBottom(x) {
        wasm.inkworld_releaseTodoFromBottom(this.__wbg_ptr, x);
    }
    /**
     * 卷軸在右側時，把高度 `y` 的待辦化成墨煙。
     * @param {number} y
     */
    releaseTodoFromRight(y) {
        wasm.inkworld_releaseTodoFromRight(this.__wbg_ptr, y);
    }
    /**
     * @param {number} width
     * @param {number} height
     * @param {number} cx
     * @param {number} cy
     */
    resize(width, height, cx, cy) {
        wasm.inkworld_resize(this.__wbg_ptr, width, height, cx, cy);
    }
    /**
     * @param {boolean} pressing
     */
    setPressing(pressing) {
        wasm.inkworld_setPressing(this.__wbg_ptr, pressing);
    }
    /**
     * 進入或結束閒置，閒置時墨煙會少一點。
     * @param {boolean} resting
     */
    setResting(resting) {
        wasm.inkworld_setResting(this.__wbg_ptr, resting);
    }
    /**
     * @param {number} seconds
     */
    setSpawnInterval(seconds) {
        wasm.inkworld_setSpawnInterval(this.__wbg_ptr, seconds);
    }
    /**
     * 每隔幾秒滋生一縷墨煙。
     * @returns {number}
     */
    spawnInterval() {
        const ret = wasm.inkworld_spawnInterval(this.__wbg_ptr);
        return ret;
    }
    /**
     * @returns {number}
     */
    stampCount() {
        const ret = wasm.inkworld_stampCount(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * 推進 `dt` 秒，並更新給 JavaScript 讀的資料。
     * @param {number} dt
     */
    step(dt) {
        wasm.inkworld_step(this.__wbg_ptr, dt);
    }
    /**
     * @returns {number}
     */
    strandsLen() {
        const ret = wasm.inkworld_strandsLen(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * 每縷墨煙 9 個數字：第一個節點是第幾個、節點數、擺動偏移、寬度、消散程度、
     * 看得見的程度、紅、綠、藍。
     * @returns {number}
     */
    strandsPtr() {
        const ret = wasm.inkworld_strandsPtr(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * 畫面上的雜念，不含待辦化成的墨煙。
     * @returns {number}
     */
    thoughts() {
        const ret = wasm.inkworld_thoughts(this.__wbg_ptr);
        return ret >>> 0;
    }
    /**
     * @returns {number}
     */
    time() {
        const ret = wasm.inkworld_time(this.__wbg_ptr);
        return ret;
    }
    /**
     * 畫面上所有的墨煙，包含待辦化成的。
     * @returns {number}
     */
    total() {
        const ret = wasm.inkworld_total(this.__wbg_ptr);
        return ret >>> 0;
    }
}
if (Symbol.dispose) InkWorld.prototype[Symbol.dispose] = InkWorld.prototype.free;

/**
 * 已經有 `current` 筆待辦時，還能不能再新增。
 * @param {number} current
 * @returns {boolean}
 */
export function canAddTodo(current) {
    const ret = wasm.canAddTodo(current);
    return ret !== 0;
}

/**
 * 從來沒用過的裝置，一開始的 `state`。
 * @returns {string}
 */
export function firstScroll() {
    let deferred1_0;
    let deferred1_1;
    try {
        const ret = wasm.firstScroll();
        deferred1_0 = ret[0];
        deferred1_1 = ret[1];
        return getStringFromWasm0(ret[0], ret[1]);
    } finally {
        wasm.__wbindgen_free(deferred1_0, deferred1_1, 1);
    }
}

/**
 * 卷軸最多幾筆待辦。
 * @returns {number}
 */
export function maxTodos() {
    const ret = wasm.maxTodos();
    return ret >>> 0;
}

/**
 * 產生新待辦的編號。`now_ms` 用 `Date.now()`，`random` 是任意亂數，`newest` 是目前最大的編號。
 *
 * 回傳 `f64`，因為 Rust 的 `i64` 會變成 JavaScript 的 `BigInt`，不能放進 JSON。
 * 編號小於 2^53，用 `f64` 存不會失真。
 * @param {number} now_ms
 * @param {number} random
 * @param {number} newest
 * @returns {number}
 */
export function newTodoId(now_ms, random, newest) {
    const ret = wasm.newTodoId(now_ms, random, newest);
    return ret;
}

/**
 * 同步前呼叫。回傳的 `state` 要先存檔，再整份送給後端。
 * @param {string} state
 * @returns {string}
 */
export function prepareSync(state) {
    let deferred3_0;
    let deferred3_1;
    try {
        const ptr0 = passStringToWasm0(state, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
        const len0 = WASM_VECTOR_LEN;
        const ret = wasm.prepareSync(ptr0, len0);
        var ptr2 = ret[0];
        var len2 = ret[1];
        if (ret[3]) {
            ptr2 = 0; len2 = 0;
            throw takeFromExternrefTable0(ret[2]);
        }
        deferred3_0 = ptr2;
        deferred3_1 = len2;
        return getStringFromWasm0(ptr2, len2);
    } finally {
        wasm.__wbindgen_free(deferred3_0, deferred3_1, 1);
    }
}

/**
 * 收到後端回覆時呼叫。`state` 是現在的樣子，`sent` 是當時送出的 `todos`。
 * @param {string} state
 * @param {string} sent
 * @param {string} reply
 * @returns {string}
 */
export function receiveSync(state, sent, reply) {
    let deferred5_0;
    let deferred5_1;
    try {
        let ptr0, len0, ptr1, len1, ptr2, len2;
        try {
            ptr0 = passStringToWasm0(state, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len0 = WASM_VECTOR_LEN;
            ptr1 = passStringToWasm0(sent, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len1 = WASM_VECTOR_LEN;
            ptr2 = passStringToWasm0(reply, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
            len2 = WASM_VECTOR_LEN;
        } catch (e) {
            if (ptr2) { wasm.__wbindgen_free(ptr2, len2 * 1, 1); }
            if (ptr1) { wasm.__wbindgen_free(ptr1, len1 * 1, 1); }
            if (ptr0) { wasm.__wbindgen_free(ptr0, len0 * 1, 1); }
            throw e;
        }
        const ret = wasm.receiveSync(ptr0, len0, ptr1, len1, ptr2, len2);
        var ptr4 = ret[0];
        var len4 = ret[1];
        if (ret[3]) {
            ptr4 = 0; len4 = 0;
            throw takeFromExternrefTable0(ret[2]);
        }
        deferred5_0 = ptr4;
        deferred5_1 = len4;
        return getStringFromWasm0(ptr4, len4);
    } finally {
        wasm.__wbindgen_free(deferred5_0, deferred5_1, 1);
    }
}

/**
 * @returns {number}
 */
export function strandFields() {
    const ret = wasm.strandFields();
    return ret >>> 0;
}

/**
 * 整理待辦內容的空白，太長就截短；整段都是空白時回傳 `undefined`。
 * @param {string} raw
 * @returns {string | undefined}
 */
export function tidyTodoText(raw) {
    const ptr0 = passStringToWasm0(raw, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);
    const len0 = WASM_VECTOR_LEN;
    const ret = wasm.tidyTodoText(ptr0, len0);
    let v2;
    if (ret[0] !== 0) {
        v2 = getStringFromWasm0(ret[0], ret[1]);
        wasm.__wbindgen_free(ret[0], ret[1] * 1, 1);
    }
    return v2;
}
function __wbg_get_imports() {
    const import0 = {
        __proto__: null,
        __wbg_Error_562e9416b3d784fb: function(arg0, arg1) {
            const ret = Error(getStringFromWasm0(arg0, arg1));
            return ret;
        },
        __wbg___wbindgen_throw_a69a1cfc42edeaa0: function(arg0, arg1) {
            throw new Error(getStringFromWasm0(arg0, arg1));
        },
        __wbindgen_init_externref_table: function() {
            const table = wasm.__wbindgen_externrefs;
            table.set(0, undefined);
            table.set(1024, undefined);
            table.set(1025, null);
            table.set(1026, true);
            table.set(1027, false);
        },
    };
    return {
        __proto__: null,
        "./ink_web_bg.js": import0,
    };
}

const IncenseProfileFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_incenseprofile_free(ptr, 1));
const IncenseReplayFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_incensereplay_free(ptr, 1));
const InkRasterFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_inkraster_free(ptr, 1));
const InkWorldFinalization = (typeof FinalizationRegistry === 'undefined')
    ? { register: () => {}, unregister: () => {} }
    : new FinalizationRegistry(ptr => wasm.__wbg_inkworld_free(ptr, 1));

function _assertClass(instance, klass) {
    if (!(instance instanceof klass)) {
        throw new Error(`expected instance of ${klass.name}`);
    }
}

let cachedFloat64ArrayMemory0 = null;
function getFloat64ArrayMemory0() {
    if (cachedFloat64ArrayMemory0 === null || cachedFloat64ArrayMemory0.byteLength === 0) {
        cachedFloat64ArrayMemory0 = new Float64Array(wasm.memory.buffer);
    }
    return cachedFloat64ArrayMemory0;
}

function getStringFromWasm0(ptr, len) {
    ptr = ptr >>> 0;
    if (len <= 12) {
        const mem = getUint8ArrayMemory0();
        const end = ptr + len;
        let str = '';
        let i = ptr;
        for (; i + 4 <= end; i += 4) {
            const a = mem[i], b = mem[i + 1], c = mem[i + 2], d = mem[i + 3];
            if ((a | b | c | d) > 0x7F) break;
            str += String.fromCharCode(a, b, c, d);
        }
        for (; i < end; i++) {
            if (mem[i] > 0x7F) break;
            str += String.fromCharCode(mem[i]);
        }
        if (i === end) return str;
    }
    return decodeText(getUint8ArrayMemory0().subarray(ptr, ptr + len));
}

let cachedUint8ArrayMemory0 = null;
function getUint8ArrayMemory0() {
    if (cachedUint8ArrayMemory0 === null || cachedUint8ArrayMemory0.byteLength === 0) {
        cachedUint8ArrayMemory0 = new Uint8Array(wasm.memory.buffer);
    }
    return cachedUint8ArrayMemory0;
}

function passArray8ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 1, 1) >>> 0;
    getUint8ArrayMemory0().set(arg, ptr / 1);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passArrayF64ToWasm0(arg, malloc) {
    const ptr = malloc(arg.length * 8, 8) >>> 0;
    getFloat64ArrayMemory0().set(arg, ptr / 8);
    WASM_VECTOR_LEN = arg.length;
    return ptr;
}

function passStringToWasm0(arg, malloc, realloc) {
    if (realloc === undefined) {
        const buf = cachedTextEncoder.encode(arg);
        const ptr = malloc(buf.length, 1) >>> 0;
        getUint8ArrayMemory0().subarray(ptr, ptr + buf.length).set(buf);
        WASM_VECTOR_LEN = buf.length;
        return ptr;
    }

    let len = arg.length;
    let ptr = malloc(len, 1) >>> 0;

    const mem = getUint8ArrayMemory0();

    let offset = 0;

    for (; offset < len; offset++) {
        const code = arg.charCodeAt(offset);
        if (code > 0x7F) break;
        mem[ptr + offset] = code;
    }
    if (offset !== len) {
        if (offset !== 0) {
            arg = arg.slice(offset);
        }
        ptr = realloc(ptr, len, len = offset + arg.length * 3, 1) >>> 0;
        const view = getUint8ArrayMemory0().subarray(ptr + offset, ptr + len);
        const ret = cachedTextEncoder.encodeInto(arg, view);

        offset += ret.written;
        ptr = realloc(ptr, len, offset, 1) >>> 0;
    }

    WASM_VECTOR_LEN = offset;
    return ptr;
}

function takeFromExternrefTable0(idx) {
    const value = wasm.__wbindgen_externrefs.get(idx);
    wasm.__externref_table_dealloc(idx);
    return value;
}

let cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
cachedTextDecoder.decode();
const MAX_SAFARI_DECODE_BYTES = 2146435072;
let numBytesDecoded = 0;
function decodeText(bytes) {
    numBytesDecoded += bytes.length;
    if (numBytesDecoded >= MAX_SAFARI_DECODE_BYTES) {
        cachedTextDecoder = new TextDecoder('utf-8', { ignoreBOM: true });
        cachedTextDecoder.decode();
        numBytesDecoded = bytes.length;
    }
    return cachedTextDecoder.decode(bytes);
}

const cachedTextEncoder = new TextEncoder();

if (!('encodeInto' in cachedTextEncoder)) {
    cachedTextEncoder.encodeInto = function (arg, view) {
        const buf = cachedTextEncoder.encode(arg);
        view.set(buf);
        return {
            read: arg.length,
            written: buf.length
        };
    };
}

let WASM_VECTOR_LEN = 0;

let wasmModule, wasmInstance, wasm;
function __wbg_finalize_init(instance, module) {
    wasmInstance = instance;
    wasm = instance.exports;
    wasmModule = module;
    cachedFloat64ArrayMemory0 = null;
    cachedUint8ArrayMemory0 = null;
    wasm.__wbindgen_start();
    return wasm;
}

async function __wbg_load(module, imports) {
    if (typeof Response === 'function' && module instanceof Response) {
        if (!module.ok) {
            throw new Error(`failed to fetch Wasm: ${module.status} ${module.statusText} fetching '${module.url}'`);
        }

        if (typeof WebAssembly.instantiateStreaming === 'function') {
            try {
                return await WebAssembly.instantiateStreaming(module, imports);
            } catch (e) {
                const validResponse = expectedResponseType(module.type);

                if (validResponse && module.headers.get('Content-Type') !== 'application/wasm') {
                    console.warn("`WebAssembly.instantiateStreaming` failed because your server does not serve Wasm with `application/wasm` MIME type. Falling back to `WebAssembly.instantiate` which is slower. Original error:\n", e);

                } else { throw e; }
            }
        }

        const bytes = await module.arrayBuffer();
        return await WebAssembly.instantiate(bytes, imports);
    } else {
        const instance = await WebAssembly.instantiate(module, imports);

        if (instance instanceof WebAssembly.Instance) {
            return { instance, module };
        } else {
            return instance;
        }
    }

    function expectedResponseType(type) {
        switch (type) {
            case 'basic': case 'cors': case 'default': return true;
        }
        return false;
    }
}

function initSync(module) {
    if (wasm !== undefined) return wasm;


    if (module !== undefined) {
        if (Object.getPrototypeOf(module) === Object.prototype) {
            ({module} = module)
        } else {
            console.warn('using deprecated parameters for `initSync()`; pass a single object instead')
        }
    }

    const imports = __wbg_get_imports();
    if (!(module instanceof WebAssembly.Module)) {
        module = new WebAssembly.Module(module);
    }
    const instance = new WebAssembly.Instance(module, imports);
    return __wbg_finalize_init(instance, module);
}

let __wbg_init_promise;
async function __wbg_init(module_or_path) {
    if (wasm !== undefined) return wasm;
    if (__wbg_init_promise === undefined) {
        __wbg_init_promise = __wbg_init_once(module_or_path);
        __wbg_init_promise.catch(() => { __wbg_init_promise = undefined; });
    }
    return __wbg_init_promise;
}

async function __wbg_init_once(module_or_path) {

    if (module_or_path !== undefined) {
        if (Object.getPrototypeOf(module_or_path) === Object.prototype) {
            ({module_or_path} = module_or_path)
        } else {
            console.warn('using deprecated parameters for the initialization function; pass a single object instead')
        }
    }

    if (module_or_path === undefined) {
        module_or_path = new URL('ink_web_bg.wasm', import.meta.url);
    }
    const imports = __wbg_get_imports();

    if (typeof module_or_path === 'string' || (typeof Request === 'function' && module_or_path instanceof Request) || (typeof URL === 'function' && module_or_path instanceof URL)) {
        module_or_path = fetch(module_or_path);
    }

    const { instance, module } = await __wbg_load(await module_or_path, imports);

    return __wbg_finalize_init(instance, module);
}

export { initSync, __wbg_init as default };
