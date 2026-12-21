// Inventar igralca: nekaj mest za predmete in izbrano mesto.
// Tukaj je samo logika in prikaz mest, kaj predmet naredi, se odloči v main.js.

export class Inventory {

    constructor(size) {
        this.slots = new Array(size).fill(null);
        this.selected = 0;
    }

    get selectedItem() {
        return this.slots[this.selected];
    }

    // vrne false, če je inventar poln
    add(item) {
        const index = this.slots.indexOf(null);
        if (index === -1) return false;

        this.slots[index] = item;
        return true;
    }

    removeSelected() {
        const item = this.slots[this.selected];
        this.slots[this.selected] = null;
        return item;
    }

    select(index) {
        if (index >= 0 && index < this.slots.length) {
            this.selected = index;
        }
    }

    scroll(direction) {
        const size = this.slots.length;
        this.selected = (this.selected + direction + size) % size;
    }

}

const SLOT_SIZE = 48;
const SLOT_GAP = 10;

export function createHotbar(inventory) {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 68;
    canvas.style.position = 'fixed';
    canvas.style.left = '50%';
    canvas.style.bottom = '16px';
    canvas.style.transform = 'translateX(-50%)';
    canvas.style.width = 'min(260px, 42vw)';
    canvas.style.height = 'auto';
    canvas.style.border = '1px solid rgba(255,255,255,0.6)';
    canvas.style.borderRadius = '8px';
    canvas.style.background = 'rgba(0,0,0,0.78)';
    canvas.style.zIndex = '20';
    canvas.style.pointerEvents = 'none';
    canvas.style.display = 'none';
    document.body.appendChild(canvas);

    const hotbar = { canvas, context: canvas.getContext('2d') };
    updateHotbar(hotbar, inventory);
    return hotbar;
}

export function updateHotbar(hotbar, inventory) {
    const { canvas, context } = hotbar;

    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = 'rgba(18,22,25,0.94)';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.textAlign = 'left';
    context.textBaseline = 'middle';

    for (let i = 0; i < inventory.slots.length; i++) {
        const x = 20 + i * (SLOT_SIZE + SLOT_GAP);
        const y = 10;
        const selected = i === inventory.selected;

        context.fillStyle = '#665141';
        context.fillRect(x, y, SLOT_SIZE, SLOT_SIZE);
        context.strokeStyle = selected ? '#ffd43b' : '#d8c5a5';
        context.lineWidth = selected ? 3 : 1.5;
        context.strokeRect(x, y, SLOT_SIZE, SLOT_SIZE);

        const item = inventory.slots[i];
        if (item && item.icon) {
            context.drawImage(item.icon, x + 4, y + 4, SLOT_SIZE - 8, SLOT_SIZE - 8);
        }

        context.fillStyle = 'rgba(255,255,255,0.9)';
        context.font = '10px system-ui, sans-serif';
        context.fillText(String(i + 1), x + 4, y + 9);
    }
}
