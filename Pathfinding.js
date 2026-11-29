// Iskanje poti po mreži. Tloris hiše razdelim na celice, celica je zaprta,
// če mačka tam ne more stati (isBlocked že upošteva polmer mačke).
// Iz mačke poženem Dijkstro, ki da razdaljo do vseh celic naenkrat, zato
// lahko z enim iskanjem ocenim vse kandidate za skrivališče.

const SQRT2 = Math.SQRT2;

export function buildNavGrid(isBlocked, roomHalfSize, cellSize = 0.5) {
    const min = -(roomHalfSize - 1);
    const size = Math.ceil((2 * (roomHalfSize - 1)) / cellSize);
    const blocked = new Uint8Array(size * size);

    for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
            const x = min + (i + 0.5) * cellSize;
            const z = min + (j + 0.5) * cellSize;
            blocked[j * size + i] = isBlocked(x, z) ? 1 : 0;
        }
    }

    return { min, size, cellSize, blocked };
}

function toCell(grid, x, z) {
    const i = Math.floor((x - grid.min) / grid.cellSize);
    const j = Math.floor((z - grid.min) / grid.cellSize);
    if (i < 0 || j < 0 || i >= grid.size || j >= grid.size) return -1;
    return j * grid.size + i;
}

function cellCenter(grid, index) {
    const i = index % grid.size;
    const j = Math.floor(index / grid.size);
    return [
        grid.min + (i + 0.5) * grid.cellSize,
        grid.min + (j + 0.5) * grid.cellSize,
    ];
}

// Mačka je lahko rahlo zrinjena v oviro (npr. po obhodu), zato kot začetek vzamem najbližjo prosto celico.
function nearestOpenCell(grid, x, z) {
    const start = toCell(grid, x, z);
    if (start !== -1 && !grid.blocked[start]) return start;

    const ci = Math.floor((x - grid.min) / grid.cellSize);
    const cj = Math.floor((z - grid.min) / grid.cellSize);
    for (let r = 1; r <= 4; r++) {
        for (let dj = -r; dj <= r; dj++) {
            for (let di = -r; di <= r; di++) {
                const i = ci + di;
                const j = cj + dj;
                if (i < 0 || j < 0 || i >= grid.size || j >= grid.size) continue;
                const index = j * grid.size + i;
                if (!grid.blocked[index]) return index;
            }
        }
    }
    return -1;
}

// MinHeap za Dijkstro. Elementi so [index, cost], heap je urejen po cost.
class MinHeap {
    constructor() {
        this.items = [];
    }

    push(index, cost) {
        const items = this.items;
        items.push([index, cost]);
        let k = items.length - 1;
        while (k > 0) {
            const parent = (k - 1) >> 1;
            if (items[parent][1] <= items[k][1]) break;
            [items[parent], items[k]] = [items[k], items[parent]];
            k = parent;
        }
    }

    pop() {
        const items = this.items;
        const top = items[0];
        const last = items.pop();
        if (items.length > 0) {
            items[0] = last;
            let k = 0;
            while (true) {
                const left = 2 * k + 1;
                const right = left + 1;
                let smallest = k;
                if (left < items.length && items[left][1] < items[smallest][1]) smallest = left;
                if (right < items.length && items[right][1] < items[smallest][1]) smallest = right;
                if (smallest === k) break;
                [items[smallest], items[k]] = [items[k], items[smallest]];
                k = smallest;
            }
        }
        return top;
    }

    get length() {
        return this.items.length;
    }
}

// Dijkstra iz začetne točke. Premiki so v 8 smeri, diagonalno pa samo, če sta prosti obe sosednji celici, da mačka ne reže vogalov.
export function computeDistanceField(grid, startX, startZ, maxCost = 30) {
    const count = grid.size * grid.size;
    // Float64, ker kopica hrani cene kot navadna JS števila. S Float32 bi se
    // diagonalni koraki (√2 · 0.5) zaokrožili drugače in bi jih zanka
    // preskočila kot zastarele.
    const cost = new Float64Array(count).fill(Infinity);
    const previous = new Int32Array(count).fill(-1);
    const start = nearestOpenCell(grid, startX, startZ);
    if (start === -1) return { grid, cost, previous, start };

    const heap = new MinHeap();
    cost[start] = 0;
    heap.push(start, 0);

    while (heap.length > 0) {
        const [index, current] = heap.pop();
        if (current > cost[index] || current > maxCost) continue;

        const i = index % grid.size;
        const j = Math.floor(index / grid.size);

        for (let dj = -1; dj <= 1; dj++) {
            for (let di = -1; di <= 1; di++) {
                if (di === 0 && dj === 0) continue;

                const ni = i + di;
                const nj = j + dj;
                if (ni < 0 || nj < 0 || ni >= grid.size || nj >= grid.size) continue;

                const next = nj * grid.size + ni;
                if (grid.blocked[next]) continue;
                if (di !== 0 && dj !== 0
                    && (grid.blocked[j * grid.size + ni] || grid.blocked[nj * grid.size + i])) {
                    continue;
                }

                const step = (di !== 0 && dj !== 0 ? SQRT2 : 1) * grid.cellSize;
                const nextCost = current + step;
                if (nextCost < cost[next]) {
                    cost[next] = nextCost;
                    previous[next] = index;
                    heap.push(next, nextCost);
                }
            }
        }
    }

    return { grid, cost, previous, start };
}

// Razdalja hoje do točke ali Infinity, če ni dosegljiva.
export function pathCost(field, x, z) {
    const index = toCell(field.grid, x, z);
    return index === -1 ? Infinity : field.cost[index];
}

// Pot od začetka do točke kot seznam [x, z], zadnja točka je točno cilj.
export function pathTo(field, x, z) {
    const end = toCell(field.grid, x, z);
    if (end === -1 || field.cost[end] === Infinity) return null;

    const cells = [];
    for (let index = end; index !== -1; index = field.previous[index]) {
        cells.push(cellCenter(field.grid, index));
    }
    cells.reverse();
    cells[cells.length - 1] = [x, z];
    return cells;
}

export function smoothPath(points, isBlocked) {
    if (!points || points.length <= 2) return points;

    const isWalkable = (a, b) => {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.ceil(length / 0.25);
        for (let s = 1; s < steps; s++) {
            const t = s / steps;
            if (isBlocked(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)) return false;
        }
        return true;
    };

    const result = [points[0]];
    let anchor = 0;
    while (anchor < points.length - 1) {
        let next = points.length - 1;
        while (next > anchor + 1 && !isWalkable(points[anchor], points[next])) next--;
        result.push(points[next]);
        anchor = next;
    }
    return result;
}
