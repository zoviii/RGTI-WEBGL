import { ResizeSystem } from 'engine/systems/ResizeSystem.js';
import { UpdateSystem } from 'engine/systems/UpdateSystem.js';

import { GLTFLoader } from 'engine/loaders/GLTFLoader.js';
import { JSONLoader } from 'engine/loaders/JSONLoader.js';
import { ImageLoader } from 'engine/loaders/ImageLoader.js';

import { FirstPersonController } from 'engine/controllers/FirstPersonController.js';
import { LinearAnimator } from 'engine/animators/LinearAnimator.js';

import {
    Camera,
    Model,
    Entity,
    Transform,
    Texture,
    Sampler,
    Material,
    Primitive,
    Mesh,
    Vertex,
} from 'engine/core/core.js';

import { Renderer } from './Renderer.js';
import { Light } from './Light.js';
import {
    chooseCatAIState,
    getCatBehavior,
    faceCatToMovement,
    updateShyCat,
} from './CatAI.js';
import { canSeeCat, findCoverSpot } from './Visibility.js';
import { buildNavGrid } from './Pathfinding.js';
import { Inventory, createHotbar, updateHotbar } from './Inventory.js';

const canvas = document.querySelector('canvas');
const renderer = new Renderer(canvas);
await renderer.initialize();

// =========================
//  GAME STATE + UI OVERLAYI
// =========================
let gameState = 'start'; // 'start' | 'playing' | 'ended'

// --- counter (zgoraj levo) ---
const counterEl = document.createElement('div');
counterEl.style.position = 'fixed';
counterEl.style.top = '10px';
counterEl.style.left = '10px';
counterEl.style.padding = '6px 10px';
counterEl.style.background = 'rgba(0,0,0,0.5)';
counterEl.style.color = 'white';
counterEl.style.fontFamily = 'system-ui, sans-serif';
counterEl.style.fontSize = '14px';
counterEl.style.zIndex = '20';
counterEl.innerText = 'Mačke: 0 / 0';
document.body.appendChild(counterEl);

const mapCanvas = document.createElement('canvas');
mapCanvas.width = 320;
mapCanvas.height = 240;
mapCanvas.style.position = 'fixed';
mapCanvas.style.top = '12px';
mapCanvas.style.right = '12px';
mapCanvas.style.width = 'min(260px, 42vw)';
mapCanvas.style.height = 'auto';
mapCanvas.style.border = '1px solid rgba(255,255,255,0.6)';
mapCanvas.style.borderRadius = '8px';
mapCanvas.style.background = 'rgba(0,0,0,0.78)';
mapCanvas.style.zIndex = '20';
mapCanvas.style.pointerEvents = 'none';
mapCanvas.style.display = 'none';
mapCanvas.setAttribute('aria-label', 'Zemljevid trenutnega območja');
document.body.appendChild(mapCanvas);
const mapContext = mapCanvas.getContext('2d');

const holdTimerEl = document.createElement('div');
holdTimerEl.style.position = 'fixed';
holdTimerEl.style.top = '14px';
holdTimerEl.style.left = '50%';
holdTimerEl.style.transform = 'translateX(-50%)';
holdTimerEl.style.width = '280px';
holdTimerEl.style.padding = '4px';
holdTimerEl.style.background = 'rgba(0, 0, 0, 0.65)';
holdTimerEl.style.border = '2px solid white';
holdTimerEl.style.borderRadius = '5px';
holdTimerEl.style.display = 'none';
holdTimerEl.style.zIndex = '25';

const holdTimerBarEl = document.createElement('div');
holdTimerBarEl.style.height = '18px';
holdTimerBarEl.style.width = '100%';
holdTimerBarEl.style.background = '#ffe600';
holdTimerBarEl.style.transition = 'width 0.08s linear, background 0.15s linear';
holdTimerEl.appendChild(holdTimerBarEl);
document.body.appendChild(holdTimerEl);

const statusEl = document.createElement('div');
statusEl.style.position = 'fixed';
statusEl.style.left = '50%';
statusEl.style.bottom = '84px';
statusEl.style.transform = 'translateX(-50%)';
statusEl.style.padding = '8px 14px';
statusEl.style.background = 'rgba(0, 0, 0, 0.65)';
statusEl.style.color = 'white';
statusEl.style.fontFamily = 'system-ui, sans-serif';
statusEl.style.fontSize = '15px';
statusEl.style.textAlign = 'center';
statusEl.style.zIndex = '25';
statusEl.textContent = 'Poišči ključ v dvorišču. Pritisni E, da ga pobereš.';
document.body.appendChild(statusEl);

// velik napis na vrhu zaslona za pomembne namige, po nekaj sekundah zbledi
const bannerEl = document.createElement('div');
bannerEl.style.position = 'fixed';
bannerEl.style.left = '50%';
bannerEl.style.top = '60px';
bannerEl.style.transform = 'translateX(-50%)';
bannerEl.style.maxWidth = '90vw';
bannerEl.style.padding = '14px 28px';
bannerEl.style.background = 'rgba(0, 0, 0, 0.7)';
bannerEl.style.border = '2px solid #ffe600';
bannerEl.style.borderRadius = '8px';
bannerEl.style.color = 'white';
bannerEl.style.fontFamily = 'system-ui, sans-serif';
bannerEl.style.fontSize = '30px';
bannerEl.style.fontWeight = 'bold';
bannerEl.style.textAlign = 'center';
bannerEl.style.textShadow = '0 2px 4px black';
bannerEl.style.pointerEvents = 'none';
bannerEl.style.opacity = '0';
bannerEl.style.transition = 'opacity 0.4s ease';
bannerEl.style.zIndex = '26';
document.body.appendChild(bannerEl);

let bannerTimeout = null;

let audioContext = null;

function playSound(frequency, duration = 0.12, type = 'sine') {
    if (!audioContext) return;

    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.08, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + duration);
}

function setStatus(message, sound) {
    statusEl.textContent = message;
    if (sound) playSound(...sound);
}

function showBanner(message, sound, duration = 4) {
    bannerEl.textContent = message;
    bannerEl.style.opacity = '1';
    if (sound) playSound(...sound);

    clearTimeout(bannerTimeout);
    bannerTimeout = setTimeout(() => {
        bannerEl.style.opacity = '0';
    }, duration * 1000);
}

// --- START SCREEN ---
const startOverlay = document.createElement('div');
startOverlay.style.position = 'fixed';
startOverlay.style.inset = '0';
startOverlay.style.background = '#15110f';
startOverlay.style.display = 'flex';
startOverlay.style.alignItems = 'center';
startOverlay.style.justifyContent = 'center';
startOverlay.style.color = 'white';
startOverlay.style.fontFamily = 'Georgia, serif';
startOverlay.style.zIndex = '30';

const introStyle = document.createElement('style');
introStyle.textContent = `
    .cat-intro-panel {
        width: min(760px, calc(100vw - 36px));
        max-height: calc(100vh - 36px);
        overflow: auto;
        padding: clamp(24px, 5vw, 52px);
        box-sizing: border-box;
        border: 1px solid rgba(255, 227, 155, 0.3);
        background: #211916;
        box-shadow: 0 24px 80px rgba(0, 0, 0, 0.45);
    }
    .cat-intro-kicker {
        margin: 0 0 12px;
        color: #e7ae54;
        font: 700 12px/1.2 system-ui, sans-serif;
        letter-spacing: 0.18em;
        text-transform: uppercase;
    }
    .cat-intro-title {
        margin: 0;
        color: #fff3d4;
        font-size: clamp(42px, 8vw, 76px);
        line-height: 0.95;
        letter-spacing: 0;
    }
    .cat-intro-subtitle {
        max-width: 560px;
        margin: 20px 0 28px;
        color: #d7c6ad;
        font: 16px/1.6 system-ui, sans-serif;
    }
    .cat-intro-mission {
        margin: 0 0 28px;
        padding: 14px 16px;
        border-left: 3px solid #e7ae54;
        background: #2b211b;
        color: #fff3d4;
        font: 700 15px/1.45 system-ui, sans-serif;
    }
    .cat-intro-features {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 12px;
        margin-bottom: 28px;
    }
    .cat-intro-feature {
        min-height: 104px;
        padding: 14px;
        box-sizing: border-box;
        border-top: 1px solid rgba(255, 227, 155, 0.28);
        background: #191412;
    }
    .cat-intro-feature strong {
        display: block;
        margin-bottom: 8px;
        color: #e7ae54;
        font: 700 13px/1.2 system-ui, sans-serif;
        text-transform: uppercase;
    }
    .cat-intro-feature span {
        color: #cbbba6;
        font: 13px/1.45 system-ui, sans-serif;
    }
    .cat-intro-controls {
        display: flex;
        flex-wrap: wrap;
        gap: 9px 16px;
        margin-bottom: 28px;
        color: #bcae9c;
        font: 13px/1.4 system-ui, sans-serif;
    }
    .cat-intro-settings {
        display: grid;
        gap: 8px;
        margin-bottom: 28px;
        padding: 14px 16px;
        background: #191412;
        color: #cbbba6;
        font: 13px/1.4 system-ui, sans-serif;
    }
    .cat-intro-settings label {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
    }
    .cat-intro-settings input {
        width: min(220px, 42vw);
        accent-color: #e7ae54;
    }
    .cat-intro-key {
        display: inline-block;
        min-width: 24px;
        margin-right: 5px;
        padding: 3px 6px;
        border: 1px solid #806448;
        background: #33261e;
        color: #fff3d4;
        text-align: center;
        font-weight: 700;
    }
    .cat-intro-button {
        padding: 13px 24px;
        border: 0;
        background: #e7ae54;
        color: #211611;
        cursor: pointer;
        font: 700 14px system-ui, sans-serif;
        text-transform: uppercase;
        letter-spacing: 0.08em;
    }
    .cat-intro-button:hover { background: #ffd27b; }
    @media (max-width: 620px) {
        .cat-intro-features { grid-template-columns: 1fr; }
        .cat-intro-panel { padding: 28px 22px; }
    }
`;
document.head.appendChild(introStyle);

const introPanel = document.createElement('main');
introPanel.className = 'cat-intro-panel';

const introKicker = document.createElement('p');
introKicker.className = 'cat-intro-kicker';
introKicker.textContent = 'Nočna izmena // Sprednje dvorišče';

const startTitle = document.createElement('h1');
startTitle.className = 'cat-intro-title';
startTitle.textContent = 'Lovilec mačk';

const startSubtitle = document.createElement('p');
startSubtitle.className = 'cat-intro-subtitle';
startSubtitle.textContent = 'Tvoja prva noč varuha mačk se začne zunaj. Poišči ključ in vstopi v hišo.';

const mission = document.createElement('p');
mission.className = 'cat-intro-mission';
mission.textContent = 'UVODNA NALOGA  /  Poišči ključ, spoznaj Pika in odkleni vhodna vrata.';

const features = document.createElement('div');
features.className = 'cat-intro-features';

for (const [title, description] of [
    ['Preišči okolico', 'Poglej pod mizo, za omaro in v škatlo.'],
    ['Bodi pozoren', 'Mačke se izmikajo, teleportirajo, prevrnejo predmete in včasih napadejo.'],
    ['Hitro ukrepaj', 'Ujeto mačko v 10 sekundah odnesi do njenega svetlečega označenega mesta.'],
]) {
    const feature = document.createElement('div');
    feature.className = 'cat-intro-feature';
    const featureTitle = document.createElement('strong');
    featureTitle.textContent = title;
    const featureText = document.createElement('span');
    featureText.textContent = description;
    feature.append(featureTitle, featureText);
    features.appendChild(feature);
}

const controls = document.createElement('div');
controls.className = 'cat-intro-controls';
controls.innerHTML = '<span><b class="cat-intro-key">WASD</b> premikanje</span><span><b class="cat-intro-key">SHIFT</b> tek</span><span><b class="cat-intro-key">CTRL</b> počep</span><span><b class="cat-intro-key">E</b> uporaba</span><span><b class="cat-intro-key">L</b> laserski kazalec</span><span><b class="cat-intro-key">SPACE</b> skok</span>';

const settings = document.createElement('div');
settings.className = 'cat-intro-settings';

const sensitivityLabel = document.createElement('label');
const sensitivityText = document.createElement('span');
sensitivityText.textContent = 'Občutljivost miške';
const sensitivityInput = document.createElement('input');
sensitivityInput.type = 'range';
sensitivityInput.min = '0.0005';
sensitivityInput.max = '0.006';
sensitivityInput.step = '0.0001';
sensitivityInput.value = '0.002';
sensitivityInput.setAttribute('aria-label', 'Občutljivost miške');
sensitivityLabel.append(sensitivityText, sensitivityInput);
settings.appendChild(sensitivityLabel);

const startButton = document.createElement('button');
startButton.className = 'cat-intro-button';
startButton.textContent = 'Začni igro';

introPanel.append(introKicker, startTitle, startSubtitle, mission, features, controls, settings, startButton);
startOverlay.appendChild(introPanel);
document.body.appendChild(startOverlay);

// --- END SCREEN ---
const endOverlay = document.createElement('div');
endOverlay.style.position = 'fixed';
endOverlay.style.inset = '0';
endOverlay.style.background = 'rgba(0,0,0,0.85)';
endOverlay.style.display = 'none';
endOverlay.style.flexDirection = 'column';
endOverlay.style.alignItems = 'center';
endOverlay.style.justifyContent = 'center';
endOverlay.style.color = 'white';
endOverlay.style.fontFamily = 'system-ui, sans-serif';
endOverlay.style.zIndex = '40';

const endTitle = document.createElement('h1');
endTitle.textContent = 'Bravo!';
endTitle.style.marginBottom = '16px';

const endText = document.createElement('p');
endText.textContent = 'Ujel si vse mačke.';
endText.style.marginBottom = '20px';

const restartButton = document.createElement('button');
restartButton.textContent = 'Igraj znova';
restartButton.style.padding = '10px 22px';
restartButton.style.fontSize = '16px';
restartButton.style.cursor = 'pointer';
restartButton.style.borderRadius = '6px';
restartButton.style.border = 'none';

endOverlay.appendChild(endTitle);
endOverlay.appendChild(endText);
endOverlay.appendChild(restartButton);
document.body.appendChild(endOverlay);

// inventory
const inventory = new Inventory(5);
const hotbar = createHotbar(inventory);

// gumbi
startButton.addEventListener('click', () => {
    gameState = 'playing';
    startOverlay.style.display = 'none';
    hotbar.canvas.style.display = 'block';
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    setStatus('Poišči ključ v dvorišču. Pritisni E, da ga pobereš.');
    showBanner('Najprej poišči ključ za vhodna vrata.', [660, 0.16, 'triangle'], 5);
});

restartButton.addEventListener('click', () => {
    // najlažji "reset v prvo pozicijo"
    window.location.reload();
});

// =========================
//  COUNTER LOGIKA
// =========================
let totalCats = 0;
let caughtCats = 0;
let hasFrontDoorKey = false;
let keyVisible = false;
let houseUnlocked = false;
let houseCatsSpawned = false;

function updateCounter() {
    counterEl.innerText = `Mačke: ${caughtCats} / ${totalCats}`;
}

// =========================
//  SCENA IZ GLTF (kamera)
// =========================
const gltfLoader = new GLTFLoader();
await gltfLoader.load(new URL('./models/monkey/monkey.gltf', import.meta.url));
const scene = gltfLoader.loadScene(gltfLoader.defaultScene);

const camera = scene.find(entity => entity.getComponentOfType(Camera));
const cameraTransform = camera.getComponentOfType(Transform);

const GROUND_HEIGHT = 2.5;
const CROUCH_HEIGHT = 1.3;
const PLAYER_HEAD_ABOVE_EYES = 0.3;
const PLAYER_RADIUS = 0.5;
const FRONT_DOOR_X = 15;
const FRONT_DOOR_Z = -22;
const FRONT_DOOR_MIN_X = 12.2;
const FRONT_DOOR_MAX_X = 17.8;
const FRONT_YARD = {
    minX: 4,
    maxX: 26,
    minZ: -44,
    maxZ: FRONT_DOOR_Z,
};
if (cameraTransform) {
    cameraTransform.translation = [FRONT_DOOR_X, GROUND_HEIGHT, -38];
    cameraTransform.rotation = [0, 0, 0, 1];
}

const firstPersonController = new FirstPersonController(camera, canvas, {
    pitch: 0,
    yaw: Math.PI,
    maxSpeed: 5,
    acceleration: 20,
    braking: 24,
    pointerSensitivity: Number(sensitivityInput.value),
});
camera.addComponent(firstPersonController);

sensitivityInput.addEventListener('input', () => {
    firstPersonController.pointerSensitivity = Number(sensitivityInput.value);
});

const monkeyIndex = scene.findIndex(entity => entity.getComponentOfType(Model));
if (monkeyIndex !== -1) {
    scene.splice(monkeyIndex, 1);
}

// =========================
//  LUČ NAD SOB0
// =========================
const light = new Entity();
const ROOM_HALF_SIZE = 22;
const ROOM_HEIGHT = 8;
const ROOM_DIVIDER = 0;
const colliders = [];
const BACK_DOOR_X = 15;
const BACK_DOOR_Z = ROOM_HALF_SIZE;
const BACK_DOOR_MIN_X = 12.2;
const BACK_DOOR_MAX_X = 17.8;
const BACK_YARD = {
    minX: 4,
    maxX: 26,
    minZ: BACK_DOOR_Z,
    maxZ: 44,
};
const CELLAR = {
    minX: 8,
    maxX: ROOM_HALF_SIZE,
    minZ: -4,
    maxZ: ROOM_HALF_SIZE,
    floorY: -5.5,
    ceilingY: -0.25,
};
const CELLAR_STAIRS = {
    minX: 18,
    maxX: ROOM_HALF_SIZE,
    minZ: CELLAR.minZ,
    maxZ: 14,
};

light.addComponent(new Transform({
    translation: [0, ROOM_HEIGHT - 1, 0],
}));
light.addComponent(new Light({
    ambient: 0.35,
}));
light.addComponent(new LinearAnimator(light, {
    startPosition: [0, ROOM_HEIGHT - 1, 0],
    endPosition: [2, ROOM_HEIGHT - 1, 2],
    duration: 4,
    loop: true,
}));
scene.push(light);

//  NALOŽIMO CUBE MESH + TEKSTURE
// =========================
const jsonLoader = new JSONLoader();
const imageLoader = new ImageLoader();

const cubeMesh = await jsonLoader.load(
    new URL('./models/cube/cube.json', import.meta.url)
);

const cubeDiffuseImage = await imageLoader.load(
    new URL('./models/cube/cube-diffuse.png', import.meta.url)
);

const cubeSampler = new Sampler({
    minFilter: 'linear',
    magFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
    maxAnisotropy: 1,
});

const cubeTexture = new Texture({
    image: cubeDiffuseImage,
    sampler: cubeSampler,
    isSRGB: true,
});

// tekstura za tla (les)
const floorImage = await imageLoader.load(
    new URL('./textures/floor.png', import.meta.url)
);

const floorSampler = new Sampler({
    minFilter: 'linear',
    magFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
    maxAnisotropy: 1,
});

const floorTexture = new Texture({
    image: floorImage,
    sampler: floorSampler,
    isSRGB: true,
});

const matImage = await imageLoader.load(
    new URL('./textures/fluff.jpg', import.meta.url)
);

const matTexture = new Texture({
    image: matImage,
    sampler: floorSampler,
    isSRGB: true,
});

// Stene so zdaj ločene od tal, ker je bilo prej vse narejeno z isto
// osnovno cube teksturo in so sobe izgledale precej prazno.
const wallImage = await imageLoader.load(
    new URL('./textures/wall.jpg', import.meta.url)
);
const wallTexture = new Texture({
    image: wallImage,
    sampler: floorSampler,
    isSRGB: true,
});

const wallFloorMaterial = new Material({
    baseTexture: wallTexture,
    baseFactor: [1, 1, 1, 1],
});

const floorMaterial = new Material({
    baseTexture: floorTexture,
    baseFactor: [1, 1, 1, 1],
});

const dropZoneMaterial = new Material({
    baseTexture: floorTexture,
    baseFactor: [1, 0.55, 0.12, 1],
});

// =========================
//  BALKON – MATERIALI
// =========================
const grassImage = await imageLoader.load(
    new URL('./models/floor/grass.png', import.meta.url)
);
const grassTexture = new Texture({
    image: grassImage,
    sampler: floorSampler,
    isSRGB: true,
});

// ploščice za balkon
const balconyTileImage = await imageLoader.load(
    new URL('./textures/alusid-tints-bowland-green-herringbone-1294-mm-architextures.jpg', import.meta.url)
);
const balconyTileTexture = new Texture({
    image: balconyTileImage,
    sampler: floorSampler,
    isSRGB: true,
});
const balconyFloorMaterial = new Material({
    baseTexture: balconyTileTexture,
    baseFactor: [1, 1, 1, 1],
});

// zunanja ograja balkona
const railingMaterial = new Material({
    baseTexture: wallTexture,
    baseFactor: [0.55, 0.38, 0.25, 1],
});

// zunanja fasada hiše
const facadeImage = await imageLoader.load(
    new URL('./textures/facade.jpg', import.meta.url)
);

const facadeTexture = new Texture({
    image: facadeImage,
    sampler: floorSampler,
    isSRGB: true,
});

const facadeMaterial = new Material({
    baseTexture: facadeTexture,
    baseFactor: [1, 1, 1, 1],
});

// trava pod hišo
const groundMaterial = new Material({
    baseTexture: grassTexture,
    baseFactor: [1, 1, 1, 1],
});

const SKY_COLOR = [0.55, 0.75, 0.95, 1];
renderer.clearColor = SKY_COLOR;

const BALCONY_MAX_X = -2;
const BALCONY_MAX_Z = -10;

function isOnBalcony(x, z) {
    return x < BALCONY_MAX_X && z < BALCONY_MAX_Z;
}

function createCubeModel(material) {
    const primitive = new Primitive({
        mesh: cubeMesh,
        material,
    });
    return new Model({
        primitives: [primitive],
    });
}

// GLB modele za pohištvo naložim enkrat, potem pa jih samo večkrat uporabim.
// Tako lahko sobe opremim bolj raznoliko, brez podvajanja tekstur v pomnilniku.
async function loadFurnitureModel(fileName) {
    const loader = new GLTFLoader();
    await loader.load(new URL(`./models/furniture/${fileName}`, import.meta.url));
    const root = loader.loadScene(loader.defaultScene)[0];
    const model = root.getComponentOfType(Model);
    if (!model) {
        throw new Error(`Furniture model ${fileName} does not contain a mesh`);
    }
    return model;
}

const standingLampModel = await loadFurnitureModel('lamp_standing.glb');
const tableLampModel = await loadFurnitureModel('lamp_table.glb');
const chairModel = await loadFurnitureModel('chair_A_wood.glb');
const tableModel = await loadFurnitureModel('table_low.glb');
const rugModel = await loadFurnitureModel('rug_oval_B.glb');
const catFoodModel = await loadFurnitureModel('macja_hrana.glb');

const propMaterial = new Material({
    baseTexture: cubeTexture,
    baseFactor: [0.8, 0.25, 0.7, 1],
});

const boxMaterial = new Material({
    baseTexture: cubeTexture,
    baseFactor: [0.58, 0.29, 0.1, 1],
});

const sofaMaterial = new Material({
    baseTexture: cubeTexture,
    baseFactor: [0.36, 0.17, 0.12, 1],
});

const bedMaterial = new Material({
    baseTexture: cubeTexture,
    baseFactor: [0.82, 0.76, 0.62, 1],
});

const interactiveProps = [];

// Predmete hranim posebej, ker jih lahko mačke prevrnejo, igralec pa pospravi.
function addInteractiveProp(name, position, scale, material = propMaterial) {
    const prop = new Entity();
    const transform = new Transform({
        translation: [...position],
        rotation: [0, 0, 0, 1],
        scale: [...scale],
    });
    prop.addComponent(transform);
    prop.addComponent(createCubeModel(material));
    scene.push(prop);

    const collider = {
        transform,
        halfSize: [...scale],
        enabled: true,
        isWall: true,
    };
    colliders.push(collider);
    interactiveProps.push({
        name,
        entity: prop,
        transform,
        collider,
        knocked: false,
    });
}

addInteractiveProp('vaza', [6, 0.8, -16], [0.6, 0.8, 0.6]);
addInteractiveProp('svetilka', [-5, 1.2, 7], [0.45, 1.2, 0.45]);
addInteractiveProp('nova skatla', [-19, 0.45, 16], [0.8, 0.45, 0.8], boxMaterial);

const laserMaterial = new Material({
    baseTexture: cubeTexture,
    baseFactor: [1, 0.05, 0.05, 1],
});
const laserPoint = new Entity();
const laserPointTransform = new Transform({
    translation: [0, -10, 0],
    rotation: [0, 0, 0, 1],
    scale: [0.18, 0.18, 0.18],
});
laserPoint.addComponent(laserPointTransform);
laserPoint.addComponent(createCubeModel(laserMaterial));
scene.push(laserPoint);
let laserActive = false;

const foodPositions = [
    [-16, 1], [5, -17], [-16, 18], [5, 18],
];

const foodItems = [];
for (const [x, z] of foodPositions) {
    const food = new Entity();
    const foodTransform = new Transform({
        translation: [x, 0.25, z],
        rotation: [0, 0, 0, 1],
        scale: [1.7, 1.7, 1.7],
    });
    food.addComponent(foodTransform);
    food.addComponent(catFoodModel);
    scene.push(food);
    foodItems.push({ entity: food, transform: foodTransform, collected: false });
}

// Ikona za inventar:
function createItemIcon(model) {
    const frontMaterial = model.primitives.find(primitive => primitive.material.baseTexture).material;
    const sideMaterial = model.primitives.find(primitive => !primitive.material.baseTexture).material;
    const [r, g, b] = sideMaterial.baseFactor.map(value => Math.round(value * 255));

    const icon = document.createElement('canvas');
    icon.width = 64;
    icon.height = 64;
    const context = icon.getContext('2d');

    // desna stranica
    context.fillStyle = `rgb(${r}, ${g}, ${b})`;
    context.beginPath();
    context.moveTo(50, 22);
    context.lineTo(60, 14);
    context.lineTo(60, 46);
    context.lineTo(50, 54);
    context.closePath();
    context.fill();

    // vrh je malo svetlejši
    context.fillStyle = `rgb(${r + 50}, ${g + 50}, ${b + 50})`;
    context.beginPath();
    context.moveTo(6, 22);
    context.lineTo(16, 14);
    context.lineTo(60, 14);
    context.lineTo(50, 22);
    context.closePath();
    context.fill();

    // sprednja stran s sliko
    context.drawImage(frontMaterial.baseTexture.image, 6, 22, 44, 32);
    return icon;
}
const foodIcon = createItemIcon(catFoodModel);

// =========================
//  JUMP FIZIKA
// =========================
let verticalVelocity = 0;
let isGrounded = true;
let isChargingJump = false;
let jumpCharge = 0;
let playerLevel = 'main';

function mapPoint(bounds, area, x, z) {
    return [
        area.x + (x - bounds.minX) / (bounds.maxX - bounds.minX) * area.width,
        area.y + (z - bounds.minZ) / (bounds.maxZ - bounds.minZ) * area.height,
    ];
}

function drawMapRect(bounds, area, minX, maxX, minZ, maxZ, fill, stroke = null) {
    const [left, top] = mapPoint(bounds, area, minX, minZ);
    const [right, bottom] = mapPoint(bounds, area, maxX, maxZ);
    mapContext.fillStyle = fill;
    mapContext.fillRect(left, top, right - left, bottom - top);
    if (stroke) {
        mapContext.strokeStyle = stroke;
        mapContext.lineWidth = 1.5;
        mapContext.strokeRect(left, top, right - left, bottom - top);
    }
}

function drawMapLabel(bounds, area, text, x, z) {
    const [mapX, mapY] = mapPoint(bounds, area, x, z);
    mapContext.fillStyle = 'rgba(255,255,255,0.9)';
    mapContext.font = '10px system-ui, sans-serif';
    mapContext.textAlign = 'center';
    mapContext.textBaseline = 'middle';
    mapContext.fillText(text, mapX, mapY);
}

function drawPlayerMarker(bounds, area, position) {
    const [x, y] = mapPoint(bounds, area, position[0], position[2]);
    mapContext.beginPath();
    mapContext.arc(x, y, 5, 0, Math.PI * 2);
    mapContext.fillStyle = '#ff5757';
    mapContext.fill();
    mapContext.lineWidth = 2;
    mapContext.strokeStyle = 'white';
    mapContext.stroke();
}

function drawMinimap() {
    mapCanvas.style.display = gameState === 'playing' ? 'block' : 'none';
    if (gameState !== 'playing') return;

    const position = cameraTransform.translation;
    const area = { x: 22, y: 48, width: 276, height: 164 };
    const mapType = playerLevel === 'stairs' || playerLevel === 'cellar'
        ? 'cellar'
        : position[2] < FRONT_DOOR_Z
            ? 'frontyard'
            : position[2] > BACK_DOOR_Z
                ? 'backyard'
                : 'house';

    mapContext.clearRect(0, 0, mapCanvas.width, mapCanvas.height);
    mapContext.fillStyle = 'rgba(18,22,25,0.94)';
    mapContext.fillRect(0, 0, mapCanvas.width, mapCanvas.height);
    mapContext.fillStyle = '#fff';
    mapContext.font = 'bold 14px system-ui, sans-serif';
    mapContext.textAlign = 'left';
    mapContext.textBaseline = 'middle';

    if (mapType === 'frontyard') {
        const bounds = FRONT_YARD;
        mapContext.fillText('SPREDNJE DVORIŠČE', 20, 26);
        drawMapRect(bounds, area, bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ, '#456b38', '#d2bd8c');
        drawMapRect(bounds, area, bounds.minX, bounds.maxX, FRONT_DOOR_Z - 2, FRONT_DOOR_Z, '#665141', '#d5c7a6');
        drawMapLabel(bounds, area, 'HIŠA', FRONT_DOOR_X, FRONT_DOOR_Z - 1);
        if (keyVisible && !hasFrontDoorKey) {
            const [keyX, keyY] = mapPoint(bounds, area, keyPosition[0], keyPosition[2]);
            mapContext.beginPath();
            mapContext.arc(keyX, keyY, 4, 0, Math.PI * 2);
            mapContext.fillStyle = '#ffd43b';
            mapContext.fill();
            drawMapLabel(bounds, area, 'KLJUČ', keyPosition[0], keyPosition[2] + 2.2);
        }
        drawPlayerMarker(bounds, area, position);
    } else if (mapType === 'house') {
        const bounds = { minX: -ROOM_HALF_SIZE, maxX: ROOM_HALF_SIZE, minZ: -ROOM_HALF_SIZE, maxZ: ROOM_HALF_SIZE };
        mapContext.fillText('HIŠA · ZGORNJE NADSTROPJE', 20, 26);
        drawMapRect(bounds, area, -22, -2, -22, 22, '#796650', '#d8c5a5');
        drawMapRect(bounds, area, -22, BALCONY_MAX_X, -22, BALCONY_MAX_Z, '#4f6b5a', '#d8c5a5');
        drawMapRect(bounds, area, -2, 10, -22, 0, '#9c8058', '#d8c5a5');
        drawMapRect(bounds, area, -2, 10, 0, 22, '#80634c', '#d8c5a5');
        drawMapRect(bounds, area, 10, 22, -22, 22, '#5e5145', '#d8c5a5');
        drawMapRect(bounds, area, CELLAR_STAIRS.minX, CELLAR_STAIRS.maxX, CELLAR_STAIRS.minZ, CELLAR_STAIRS.maxZ, '#b48b55', '#f0d7a4');
        drawMapLabel(bounds, area, 'BALKON', -12, -16);
        drawMapLabel(bounds, area, 'DNEVNA', -12, 6);
        drawMapLabel(bounds, area, 'KUHINJA', 4, -12);
        drawMapLabel(bounds, area, 'SPALNICA', 4, 6);
        drawMapLabel(bounds, area, 'HODNIK', 16, -14);
        drawMapLabel(bounds, area, 'KLET', 20, 5);
        drawMapRect(bounds, area, 13.2, 16.8, -22, -21.2, '#4e9a66');
        drawMapRect(bounds, area, 13.2, 16.8, 21.2, 22, '#4e9a66');
        drawPlayerMarker(bounds, area, position);
    } else if (mapType === 'cellar') {
        const bounds = CELLAR;
        mapContext.fillText('KLET', 20, 26);
        drawMapRect(bounds, area, bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ, '#554333', '#d2bd8c');
        drawMapRect(bounds, area, CELLAR_STAIRS.minX, CELLAR_STAIRS.maxX, CELLAR_STAIRS.minZ, CELLAR_STAIRS.maxZ, '#a78b63', '#efdbb5');
        for (let z = CELLAR_STAIRS.minZ + 1; z < CELLAR_STAIRS.maxZ; z += 2) {
            const [left, y] = mapPoint(bounds, area, CELLAR_STAIRS.minX, z);
            const [right] = mapPoint(bounds, area, CELLAR_STAIRS.maxX, z);
            mapContext.beginPath();
            mapContext.moveTo(left, y);
            mapContext.lineTo(right, y);
            mapContext.strokeStyle = 'rgba(40,25,15,0.7)';
            mapContext.stroke();
        }
        drawMapLabel(bounds, area, 'STOPNICE', 20, 4);
        drawMapLabel(bounds, area, 'KLET', 11, 18);
        drawPlayerMarker(bounds, area, position);
    } else {
        const bounds = BACK_YARD;
        mapContext.fillText('ZADNJE DVORIŠČE', 20, 26);
        drawMapRect(bounds, area, bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ, '#456b38', '#d2bd8c');
        drawMapRect(bounds, area, 6, 14, 38, 43, '#9b8662', '#e3d2b2');
        drawMapRect(bounds, area, 15, 21, 30, 36, '#397b9a', '#b9dbe8');
        drawMapRect(bounds, area, bounds.minX, bounds.maxX, BACK_DOOR_Z, BACK_DOOR_Z + 1, '#665141', '#d5c7a6');
        drawMapLabel(bounds, area, 'TERASA', 10, 40);
        drawMapLabel(bounds, area, 'RIBNIK', 18, 33);
        const [treeX, treeY] = mapPoint(bounds, area, 8, 28);
        mapContext.beginPath();
        mapContext.arc(treeX, treeY, 8, 0, Math.PI * 2);
        mapContext.fillStyle = '#24552f';
        mapContext.fill();
        drawMapLabel(bounds, area, 'HIŠA', BACK_DOOR_X, BACK_DOOR_Z + 2);
        drawPlayerMarker(bounds, area, position);
    }

    mapContext.fillStyle = '#fff';
    mapContext.font = '10px system-ui, sans-serif';
    mapContext.textAlign = 'right';
    mapContext.fillText('● ti si tukaj', 298, 228);
}

const GRAVITY = -20;
const MAX_JUMP_CHARGE = 0.6;
const MIN_JUMP_FORCE = 5;
const MAX_JUMP_FORCE = 12;

window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
        if (gameState === 'playing' && isGrounded && !isChargingJump && !firstPersonController.isCrouching) {
            isChargingJump = true;
            jumpCharge = 0;
        }
    }
});

window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
        if (gameState === 'playing' && isChargingJump && isGrounded) {
            const t = Math.min(jumpCharge, MAX_JUMP_CHARGE) / MAX_JUMP_CHARGE;
            const jumpForce = MIN_JUMP_FORCE + t * (MAX_JUMP_FORCE - MIN_JUMP_FORCE);
            verticalVelocity = jumpForce;
            isGrounded = false;
        }
        isChargingJump = false;
    }
});

// =========================
//  TLA – GRID MALIH PLOŠČIC
// =========================
const tileSize = 2;
const halfTile = tileSize / 2;

for (let x = -ROOM_HALF_SIZE; x < ROOM_HALF_SIZE; x += tileSize) {
    for (let z = -ROOM_HALF_SIZE; z < ROOM_HALF_SIZE; z += tileSize) {
        const tileX = x + halfTile;
        const tileZ = z + halfTile;
        if (tileX >= CELLAR_STAIRS.minX && tileX < CELLAR_STAIRS.maxX
            && tileZ >= CELLAR_STAIRS.minZ && tileZ < CELLAR_STAIRS.maxZ) {
            continue;
        }

        const tile = new Entity();
        tile.addComponent(new Transform({
            translation: [tileX, 0, tileZ],
            rotation: [0, 0, 0, 1],
            scale: [tileSize / 2, 0.25, tileSize / 2],
        }));
        const onBalcony = isOnBalcony(tileX, tileZ);
        tile.addComponent(createCubeModel(onBalcony ? balconyFloorMaterial : floorMaterial));
        scene.push(tile);
    }
}

for (let x = FRONT_YARD.minX; x < FRONT_YARD.maxX; x += tileSize) {
    for (let z = FRONT_YARD.minZ; z < FRONT_YARD.maxZ; z += tileSize) {
        const tile = new Entity();
        tile.addComponent(new Transform({
            translation: [x + halfTile, 0, z + halfTile],
            rotation: [0, 0, 0, 1],
            scale: [halfTile, 0.25, halfTile],
        }));
        tile.addComponent(createCubeModel(groundMaterial));
        scene.push(tile);
    }
}

for (let x = BACK_YARD.minX; x < BACK_YARD.maxX; x += tileSize) {
    for (let z = BACK_YARD.minZ; z < BACK_YARD.maxZ; z += tileSize) {
        const tile = new Entity();
        tile.addComponent(new Transform({
            translation: [x + halfTile, 0, z + halfTile],
            rotation: [0, 0, 0, 1],
            scale: [halfTile, 0.25, halfTile],
        }));
        tile.addComponent(createCubeModel(groundMaterial));
        scene.push(tile);
    }
}

const DROP_ZONE_RADIUS = 1.5;
const FLOOR_TOP = 0.25;
const TABLE_TOP = 1.4;
const BED_TOP = 1.1;

// Prvo odlagalno polje je na dvorišču za Pika; ostala so v hiši.
// Polja na pohištvu imajo svojo višino in manjšo velikost, da ne visijo čez rob.
const dropZonePositions = [
    [FRONT_DOOR_X, -40],
    [4, 10, { y: BED_TOP, halfSize: [1.4, 1.8], reach: 3.2 }],
    [20, -11], [-16, 15], [-8, 8],
    [4, 15], [4, -11, { y: TABLE_TOP, halfSize: [1.3, 0.9], reach: 3.2 }],
    [-15, -3], [20, 17],
];
const dropZones = dropZonePositions.map(([x, z, options = {}]) => {
    const {
        y = null,
        halfSize = [DROP_ZONE_RADIUS, DROP_ZONE_RADIUS],
        reach = DROP_ZONE_RADIUS,
    } = options;

    const dropZone = new Entity();
    const material = new Material({
        baseTexture: matTexture,
        baseFactor: [1, 0.5, 1, 0.5],
    });

    // na tleh ostane normalno, na pohištvu je tanka plošča tik nad vrhom
    const thickness = y === null ? 0.08 : 0.03;
    const centerY = y === null ? 0.34 : y + thickness;
    dropZone.addComponent(new Transform({
        translation: [x, centerY, z],
        rotation: [0, 0, 0, 1],
        scale: [halfSize[0], thickness, halfSize[1]],
    }));
    dropZone.addComponent(createCubeModel(material));
    scene.push(dropZone);

    // kako visoko je mačka
    const lift = y === null ? 0 : centerY + thickness - FLOOR_TOP;
    return { position: [x, z], reach, lift, occupied: false, material };
});

function setDropZoneColor(dropZone, color) {
    dropZone.material.baseFactor = [...color, 1];
}

function addCollider(transform, halfSize, options = {}) {
    const collider = {
        transform,
        halfSize,
        enabled: true,
        ...options,
    };
    colliders.push(collider);
    return collider;
}

function addFurniturePart(translation, scale, material = wallFloorMaterial) {
    const furniture = new Entity();
    const transform = new Transform({
        translation,
        rotation: [0, 0, 0, 1],
        scale,
    });
    furniture.addComponent(transform);
    furniture.addComponent(createCubeModel(material));
    scene.push(furniture);
    const collider = addCollider(transform, scale, { isWall: true });
    return { entity: furniture, transform, collider };
}

function addGLBFurniture(model, translation, scale, {
    colliderHalfSize = null,
    rotation = [0, 0, 0, 1],
} = {}) {
    const furniture = new Entity();
    const transform = new Transform({
        translation: [...translation],
        rotation: [...rotation],
        scale: [...scale],
    });
    furniture.addComponent(transform);
    furniture.addComponent(model);
    scene.push(furniture);

    if (colliderHalfSize) {
        addCollider(transform, [...colliderHalfSize], { isWall: true });
    }

    return furniture;
}

// Dnevna soba na levi: sedežna garnitura, preproga in praskalnik.
addFurniturePart([-14, 0.65, 10], [3.2, 0.45, 1.2], sofaMaterial);
addFurniturePart([-14, 1.35, 11], [3.2, 0.75, 0.25], sofaMaterial);
addFurniturePart([-17.1, 1, 10], [0.35, 0.8, 1.2], sofaMaterial);
addFurniturePart([-10.9, 1, 10], [0.35, 0.8, 1.2], sofaMaterial);
addGLBFurniture(rugModel, [-14, 0.02, 6], [2.4, 0.35, 2.4]);
addFurniturePart([-4, 0.45, 6], [0.8, 0.25, 0.8], boxMaterial);
addFurniturePart([-4, 1.9, 6], [0.22, 1.45, 0.22], boxMaterial);
addFurniturePart([-4, 3.35, 6], [0.7, 0.22, 0.7], boxMaterial);

// Kuhinja in spalnica sta ločeni zadaj, hodnik povezuje vse prostore z vhodom.
addGLBFurniture(tableModel, [4, 0.55, -11], [1.7, 1.7, 1.7], {
    colliderHalfSize: [2, 0.8, 1.3],
});
addGLBFurniture(chairModel, [7, 0, -11], [2, 2, 2], {
    colliderHalfSize: [0.8, 1.2, 0.8],
});
addGLBFurniture(standingLampModel, [-18, 0, 7], [1.5, 1.5, 1.5], {
    colliderHalfSize: [0.7, 2, 0.7],
});
addGLBFurniture(tableLampModel, [8, FLOOR_TOP, -16], [1.8, 1.8, 1.8], {
    colliderHalfSize: [0.8, 1.2, 0.8],
});
addFurniturePart([4, 0.55, 10], [2.5, 0.55, 3], bedMaterial);
addFurniturePart([4, 1.25, 13], [2.5, 0.85, 0.25], sofaMaterial);
addFurniturePart([8, 0.45, 16], [0.7, 0.45, 0.7], boxMaterial);

for (let i = 0; i < 4; i++) {
    addFurniturePart([20.9, FLOOR_TOP + 0.7, -20.45 + i * 2.1], [0.6, 0.7, 1.05], boxMaterial);
}

// =========================
//  STROP + STENE
// =========================
// Blok brez collisiona
function addDecor(translation, scale, material) {
    const decor = new Entity();
    decor.addComponent(new Transform({
        translation,
        rotation: [0, 0, 0, 1],
        scale,
    }));
    decor.addComponent(createCubeModel(material));
    scene.push(decor);
    return decor;
}

// Nad balkonom ni stropa, zato je strop iz dveh kosov
const BALCONY_WALL_Z = -10.2;
const BALCONY_WALL_HALF = 0.2;
const balconyWallSouth = BALCONY_WALL_Z - BALCONY_WALL_HALF;
const dividerWest = BALCONY_MAX_X - 0.35;

addDecor(
    [0, ROOM_HEIGHT, (balconyWallSouth + ROOM_HALF_SIZE + 0.5) / 2],
    [ROOM_HALF_SIZE + 0.5, 0.25, (ROOM_HALF_SIZE + 0.5 - balconyWallSouth) / 2],
    wallFloorMaterial,
);
addDecor(
    [(dividerWest + ROOM_HALF_SIZE + 0.5) / 2, ROOM_HEIGHT, (-ROOM_HALF_SIZE - 0.5 + balconyWallSouth) / 2],
    [(ROOM_HALF_SIZE + 0.5 - dividerWest) / 2, 0.25, (balconyWallSouth + ROOM_HALF_SIZE + 0.5) / 2],
    wallFloorMaterial,
);

// Sprednja zunanja stena ima odprtino za vhodna vrata.
const frontWallZ = -ROOM_HALF_SIZE;
const frontWallEast = ROOM_HALF_SIZE + 0.5;
const frontWallWest = dividerWest;
const frontDoorLintelBottom = 6.4;
addFurniturePart(
    [(frontWallWest + FRONT_DOOR_MIN_X) / 2, ROOM_HEIGHT / 2, frontWallZ],
    [(FRONT_DOOR_MIN_X - frontWallWest) / 2, ROOM_HEIGHT / 2, 0.5],
);
addFurniturePart(
    [(FRONT_DOOR_MAX_X + frontWallEast) / 2, ROOM_HEIGHT / 2, frontWallZ],
    [(frontWallEast - FRONT_DOOR_MAX_X) / 2, ROOM_HEIGHT / 2, 0.5],
);
addFurniturePart(
    [(FRONT_DOOR_MIN_X + FRONT_DOOR_MAX_X) / 2, (ROOM_HEIGHT + frontDoorLintelBottom) / 2, frontWallZ],
    [(FRONT_DOOR_MAX_X - FRONT_DOOR_MIN_X) / 2, (ROOM_HEIGHT - frontDoorLintelBottom) / 2, 0.5],
);

addFurniturePart(
    [(BACK_DOOR_MIN_X - ROOM_HALF_SIZE) / 2, ROOM_HEIGHT / 2, BACK_DOOR_Z],
    [(BACK_DOOR_MIN_X + ROOM_HALF_SIZE) / 2, ROOM_HEIGHT / 2, 0.5],
);
addFurniturePart(
    [(BACK_DOOR_MAX_X + ROOM_HALF_SIZE) / 2, ROOM_HEIGHT / 2, BACK_DOOR_Z],
    [(ROOM_HALF_SIZE - BACK_DOOR_MAX_X) / 2, ROOM_HEIGHT / 2, 0.5],
);
addFurniturePart(
    [BACK_DOOR_X, (ROOM_HEIGHT + 6.4) / 2, BACK_DOOR_Z],
    [(BACK_DOOR_MAX_X - BACK_DOOR_MIN_X) / 2, (ROOM_HEIGHT - 6.4) / 2, 0.5],
);

// Leva zunanja stena je polna samo severno od balkona.
addFurniturePart(
    [-ROOM_HALF_SIZE, ROOM_HEIGHT / 2, (balconyWallSouth + ROOM_HALF_SIZE + 0.5) / 2],
    [0.5, ROOM_HEIGHT / 2, (ROOM_HALF_SIZE + 0.5 - balconyWallSouth) / 2],
);

const rightWall = new Entity();
rightWall.addComponent(new Transform({
    translation: [ROOM_HALF_SIZE, ROOM_HEIGHT / 2, 0],
    rotation: [0, 0, 0, 1],
    scale: [0.5, ROOM_HEIGHT / 2, ROOM_HALF_SIZE],
}));
rightWall.addComponent(createCubeModel(wallFloorMaterial));
scene.push(rightWall);
addCollider(rightWall.getComponentOfType(Transform), [0.5, ROOM_HEIGHT / 2, ROOM_HALF_SIZE], { isWall: true });

function addDivider(translation, scale) {
    const divider = new Entity();
    divider.addComponent(new Transform({
        translation,
        rotation: [0, 0, 0, 1],
        scale,
    }));
    divider.addComponent(createCubeModel(wallFloorMaterial));
    scene.push(divider);
    addCollider(divider.getComponentOfType(Transform), scale, { isWall: true });
}

// Tloris: dnevna soba levo, kuhinja spredaj desno, spalnica zadaj desno,
// hodnik pa poteka ob vzhodni steni do vhodnih vrat.
const dividerHalfThickness = 0.35;
for (const x of [-2, 10]) {
    if (x === 10) {
        addDivider([x, ROOM_HEIGHT / 2, -18], [dividerHalfThickness, ROOM_HEIGHT / 2, 4]);
        addDivider([x, ROOM_HEIGHT / 2, -1], [dividerHalfThickness, ROOM_HEIGHT / 2, 9]);
    }
    else {
        addDivider([x, ROOM_HEIGHT / 2, BALCONY_MAX_Z - 6], [dividerHalfThickness, ROOM_HEIGHT / 2, 6]);
        addDivider([x , ROOM_HEIGHT / 2, BALCONY_MAX_Z + 11], [dividerHalfThickness, ROOM_HEIGHT / 2, 7]);
    }
    addDivider([x, ROOM_HEIGHT / 2, 17], [dividerHalfThickness, ROOM_HEIGHT / 2, 5]);
}
addDivider([4, ROOM_HEIGHT / 2, 0], [6 - dividerHalfThickness, ROOM_HEIGHT / 2, dividerHalfThickness]);
//addDivider([BALCONY_MAX_X, ROOM_HEIGHT / 2, -11.2], [0.35, ROOM_HEIGHT / 2, 0.8]);


// =========================
//  BALKON
// =========================
// Balkon je jugozahodni vogal hiše. Proti sobi ima steno s širokimi
// balkonskimi vrati, navzven pa namesto sten ograjo

const BALCONY_DOOR_MIN_X = -8;
const BALCONY_DOOR_TOP = 6.4;
addFurniturePart(
    [(-ROOM_HALF_SIZE - 0.5 + BALCONY_DOOR_MIN_X) / 2, ROOM_HEIGHT / 2, BALCONY_WALL_Z],
    [(BALCONY_DOOR_MIN_X + ROOM_HALF_SIZE + 0.5) / 2, ROOM_HEIGHT / 2, BALCONY_WALL_HALF],
);

// zidek nad vrati
const doorCenterX = (BALCONY_DOOR_MIN_X + dividerWest) / 2;
const doorHalfX = (dividerWest - BALCONY_DOOR_MIN_X) / 2;
const lintelHalfY = (ROOM_HEIGHT - BALCONY_DOOR_TOP) / 2;
addFurniturePart([doorCenterX, BALCONY_DOOR_TOP + lintelHalfY, BALCONY_WALL_Z], [doorHalfX, lintelHalfY, BALCONY_WALL_HALF],);

// stena med vrati in balkonom
//addDivider([BALCONY_MAX_X, ROOM_HEIGHT / 2, -11.2], [0.35, ROOM_HEIGHT / 2, 0.8]);

// Dodana fasada, da se da pobarvat
const FACADE_DEPTH = 0.02;
addDecor(
    [(-ROOM_HALF_SIZE + BALCONY_DOOR_MIN_X) / 2, ROOM_HEIGHT / 2, balconyWallSouth - FACADE_DEPTH],
    [(BALCONY_DOOR_MIN_X + ROOM_HALF_SIZE) / 2, ROOM_HEIGHT / 2, FACADE_DEPTH],
    facadeMaterial,
);
addDecor(
    [doorCenterX, BALCONY_DOOR_TOP + lintelHalfY, balconyWallSouth - FACADE_DEPTH],
    [doorHalfX, lintelHalfY, FACADE_DEPTH],
    facadeMaterial,
);
addDecor(
    [dividerWest - FACADE_DEPTH, ROOM_HEIGHT / 2, (-ROOM_HALF_SIZE + balconyWallSouth) / 2],
    [FACADE_DEPTH, ROOM_HEIGHT / 2, (balconyWallSouth + ROOM_HALF_SIZE) / 2],
    facadeMaterial,
);

// Ograja balkona
const RAILING_TOP = 1.9;
const RAILING_SPACING = 0.8;
function addRailing(fromX, fromZ, toX, toZ) {
    const length = Math.hypot(toX - fromX, toZ - fromZ);
    const alongX = Math.abs(toX - fromX) > Math.abs(toZ - fromZ);
    const centerX = (fromX + toX) / 2;
    const centerZ = (fromZ + toZ) / 2;
    const railHalf = alongX ? [length / 2, 0.06, 0.1] : [0.1, 0.06, length / 2];

    addFurniturePart([centerX, RAILING_TOP, centerZ], railHalf, railingMaterial);
    addFurniturePart([centerX, FLOOR_TOP + 0.15, centerZ], railHalf, railingMaterial);

    const count = Math.round(length / RAILING_SPACING);
    for (let i = 0; i <= count; i++) {
        const t = i / count;
        const x = fromX + (toX - fromX) * t;
        const z = fromZ + (toZ - fromZ) * t;
        const halfY = (RAILING_TOP - FLOOR_TOP) / 2;
        addFurniturePart([x, FLOOR_TOP + halfY, z], [0.05, halfY, 0.05], railingMaterial);
    }
}
const railingEdge = -ROOM_HALF_SIZE + 0.1;
addRailing(railingEdge, railingEdge, dividerWest, railingEdge);         // spredaj
addRailing(railingEdge, railingEdge, railingEdge, balconyWallSouth);    // levo

// Hiša stoji v nadstropju: pod tlemi je fasada, spodaj pa trava.
const GROUND_Y = -6;
const FLOOR_BOTTOM = -0.25;
const foundationY = (GROUND_Y + FLOOR_BOTTOM) / 2;
const foundationHalfY = (FLOOR_BOTTOM - GROUND_Y) / 2;
const houseEdge = ROOM_HALF_SIZE + 0.5;
const cellarCenterZ = (CELLAR.minZ + CELLAR.maxZ) / 2;
const cellarHalfZ = (CELLAR.maxZ - CELLAR.minZ) / 2;
addDecor(
    [0, foundationY, (-houseEdge + CELLAR.minZ) / 2],
    [houseEdge, foundationHalfY, (CELLAR.minZ + houseEdge) / 2],
    facadeMaterial,
);
addDecor(
    [0, foundationY, (CELLAR.maxZ + houseEdge) / 2],
    [houseEdge, foundationHalfY, (houseEdge - CELLAR.maxZ) / 2],
    facadeMaterial,
);
addDecor(
    [(-houseEdge + CELLAR.minX) / 2, foundationY, cellarCenterZ],
    [(CELLAR.minX + houseEdge) / 2, foundationHalfY, cellarHalfZ],
    facadeMaterial,
);
addDecor(
    [(CELLAR.maxX + houseEdge) / 2, foundationY, cellarCenterZ],
    [(houseEdge - CELLAR.maxX) / 2, foundationHalfY, cellarHalfZ],
    facadeMaterial,
);

// Fasada še na ostalih zunanjih stenah (prej je bila samo pri balkonu)
facadeMaterial.worldTileSize = 8;

function addFacadePanel(minX, maxX, minY, maxY, minZ, maxZ) {
    addDecor(
        [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
        [(maxX - minX) / 2, (maxY - minY) / 2, (maxZ - minZ) / 2],
        facadeMaterial,
    );
}

const facadeOut = houseEdge + 2 * FACADE_DEPTH;
// spredaj, z odprtino za vhodna vrata
addFacadePanel(dividerWest - 2 * FACADE_DEPTH, FRONT_DOOR_MIN_X, FLOOR_BOTTOM, ROOM_HEIGHT, -facadeOut, -houseEdge);
addFacadePanel(FRONT_DOOR_MAX_X, facadeOut, FLOOR_BOTTOM, ROOM_HEIGHT, -facadeOut, -houseEdge);
addFacadePanel(FRONT_DOOR_MIN_X, FRONT_DOOR_MAX_X, frontDoorLintelBottom, ROOM_HEIGHT, -facadeOut, -houseEdge);
// zadaj, z odprtino za zadnja vrata
addFacadePanel(-facadeOut, BACK_DOOR_MIN_X, FLOOR_BOTTOM, ROOM_HEIGHT, houseEdge, facadeOut);
addFacadePanel(BACK_DOOR_MAX_X, facadeOut, FLOOR_BOTTOM, ROOM_HEIGHT, houseEdge, facadeOut);
addFacadePanel(BACK_DOOR_MIN_X, BACK_DOOR_MAX_X, 6.4, ROOM_HEIGHT, houseEdge, facadeOut);
// levo (samo severno od balkona) in desno
addFacadePanel(-facadeOut, -houseEdge, FLOOR_BOTTOM, ROOM_HEIGHT, balconyWallSouth, facadeOut);
addFacadePanel(houseEdge, facadeOut, FLOOR_BOTTOM, ROOM_HEIGHT, -facadeOut, facadeOut);

// =========================
//  STREHA
// =========================
const roofMaterial = new Material({
    baseTexture: wallTexture,
    baseFactor: [1.2, 0.5, 0.35, 1],
});
const ROOF_RISE = 7;
const roofOverhang = 1;
const roofRun = houseEdge + roofOverhang;
const roofAngle = Math.atan2(ROOF_RISE, roofRun);
const roofHalfLength = Math.hypot(roofRun, ROOF_RISE) / 2 + 0.3;

for (const side of [-1, 1]) {
    const roofPart = addDecor(
        [0, ROOM_HEIGHT + ROOF_RISE / 2, side * roofRun / 2],
        [houseEdge + roofOverhang, 0.2, roofHalfLength],
        roofMaterial,
    );
    const angle = side * roofAngle;
    roofPart.getComponentOfType(Transform).rotation = [Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)];
}

const gableSteps = 20;
const gableStepHeight = ROOF_RISE / gableSteps;
for (const side of [-1, 1]) {
    for (let i = 0; i < gableSteps - 1; i++) {
        const halfWidth = houseEdge * (1 - (i + 1) / gableSteps);
        addDecor(
            [side * (facadeOut - 0.25), ROOM_HEIGHT + (i + 0.5) * gableStepHeight, 0],
            [0.25, gableStepHeight / 2, halfWidth],
            facadeMaterial,
        );
    }
}

for (let x = CELLAR.minX; x < CELLAR.maxX; x += tileSize) {
    for (let z = CELLAR.minZ; z < CELLAR.maxZ; z += tileSize) {
        const floorTile = new Entity();
        floorTile.addComponent(new Transform({
            translation: [x + halfTile, CELLAR.floorY - 0.25, z + halfTile],
            rotation: [0, 0, 0, 1],
            scale: [halfTile, 0.25, halfTile],
        }));
        floorTile.addComponent(createCubeModel(floorMaterial));
        scene.push(floorTile);
    }
}

const cellarWallHeight = CELLAR.ceilingY - CELLAR.floorY;
const cellarWallHalfY = cellarWallHeight / 2;
const cellarWallY = CELLAR.floorY + cellarWallHalfY;
const cellarWallMaterial = new Material({
    baseTexture: new Texture({
        image: await imageLoader.load(new URL('./textures/klet.jpg', import.meta.url)),
        sampler: floorSampler,
        isSRGB: true,
    }),
    baseFactor: [1.6, 1.6, 1.6, 1],
});
cellarWallMaterial.worldTileSize = 4;
addFurniturePart(
    [CELLAR.minX, cellarWallY, cellarCenterZ],
    [0.25, cellarWallHalfY, cellarHalfZ],
    cellarWallMaterial,
);
addFurniturePart(
    [CELLAR.maxX, cellarWallY, cellarCenterZ],
    [0.25, cellarWallHalfY, cellarHalfZ],
    cellarWallMaterial,
);
for (const [minX, maxX] of [
    [CELLAR.minX, CELLAR_STAIRS.minX],
    [CELLAR_STAIRS.maxX, CELLAR.maxX],
]) {
    if (maxX <= minX) continue;
    addFurniturePart(
        [(minX + maxX) / 2, cellarWallY, CELLAR.minZ],
        [(maxX - minX) / 2, cellarWallHalfY, 0.25],
        cellarWallMaterial,
    );
}
addFurniturePart(
    [(CELLAR.minX + CELLAR.maxX) / 2, cellarWallY, CELLAR.maxZ],
    [(CELLAR.maxX - CELLAR.minX) / 2, cellarWallHalfY, 0.25],
    cellarWallMaterial,
);

const stairCount = 12;
const stairDepth = (CELLAR_STAIRS.maxZ - CELLAR_STAIRS.minZ) / stairCount;
const stairRise = (FLOOR_TOP - CELLAR.floorY) / stairCount;
for (let i = 0; i < stairCount; i++) {
    const upperY = FLOOR_TOP - i * stairRise;
    const lowerY = upperY - stairRise;
    const step = new Entity();
    step.addComponent(new Transform({
        translation: [
            (CELLAR_STAIRS.minX + CELLAR_STAIRS.maxX) / 2,
            (upperY + lowerY) / 2,
            CELLAR_STAIRS.minZ + (i + 0.5) * stairDepth,
        ],
        rotation: [0, 0, 0, 1],
        scale: [(CELLAR_STAIRS.maxX - CELLAR_STAIRS.minX) / 2 - 0.2, stairRise / 2, stairDepth / 2],
    }));
    step.addComponent(createCubeModel(boxMaterial));
    scene.push(step);
}

const stairRunLength = CELLAR_STAIRS.maxZ - CELLAR_STAIRS.minZ;
const stairRailAngle = Math.atan2(FLOOR_TOP - CELLAR.floorY, stairRunLength);
const stairRailRotation = [
    Math.sin(stairRailAngle / 2),
    0,
    0,
    Math.cos(stairRailAngle / 2),
];
for (const x of [CELLAR_STAIRS.minX - 0.2]) {
    const rail = new Entity();
    rail.addComponent(new Transform({
        translation: [
            x,
            (FLOOR_TOP + CELLAR.floorY) / 2 + 0.9,
            (CELLAR_STAIRS.minZ + CELLAR_STAIRS.maxZ) / 2,
        ],
        rotation: stairRailRotation,
        scale: [0.08, 0.08, Math.hypot(stairRunLength, FLOOR_TOP - CELLAR.floorY) / 2],
    }));
    rail.addComponent(createCubeModel(railingMaterial));
    scene.push(rail);

    for (let i = 0; i <= stairCount; i += 3) {
        const progress = i / stairCount;
        const post = new Entity();
        post.addComponent(new Transform({
            translation: [
                x,
                FLOOR_TOP + (CELLAR.floorY - FLOOR_TOP) * progress + 0.45,
                CELLAR_STAIRS.minZ + stairRunLength * progress,
            ],
            rotation: [0, 0, 0, 1],
            scale: [0.08, 0.45, 0.08],
        }));
        post.addComponent(createCubeModel(railingMaterial));
        scene.push(post);
    }
}

addFurniturePart([10.5, CELLAR.floorY + 1.1, 5], [1.2, 1.1, 0.5], boxMaterial);
addFurniturePart([20, CELLAR.floorY + 0.6, 18], [0.8, 0.6, 0.8], boxMaterial);

// Trava
const GROUND_SIZE = 160;
const GROUND_REPEAT = 40;
const groundMesh = new Mesh({
    vertices: [
        new Vertex({ position: [-0.5, 0, -0.5], texcoords: [0, 0], normal: [0, 1, 0] }),
        new Vertex({ position: [ 0.5, 0, -0.5], texcoords: [GROUND_REPEAT, 0], normal: [0, 1, 0] }),
        new Vertex({ position: [ 0.5, 0,  0.5], texcoords: [GROUND_REPEAT, GROUND_REPEAT], normal: [0, 1, 0] }),
        new Vertex({ position: [-0.5, 0,  0.5], texcoords: [0, GROUND_REPEAT], normal: [0, 1, 0] }),
    ],
    indices: [0, 2, 1, 0, 3, 2],
});
const ground = new Entity();
ground.addComponent(new Transform({
    translation: [0, GROUND_Y, 0],
    rotation: [0, 0, 0, 1],
    scale: [GROUND_SIZE, 1, GROUND_SIZE],
}));
ground.addComponent(new Model({
    primitives: [new Primitive({ mesh: groundMesh, material: groundMaterial })],
}));
scene.push(ground);

// =========================
//  HRIB
// =========================
// Hiša stoji na robu hriba: vzhodni del (dvorišči in klet) je na višini tal hiše,
// proti zahodu (pod balkonom) pa se teren spusti do trave spodaj.
const hillMaterial = new Material({
    baseTexture: grassTexture,
    baseFactor: [1, 1, 1, 1],
});
hillMaterial.worldTileSize = GROUND_SIZE / GROUND_REPEAT;

const HILL_TOP = FLOOR_TOP - 0.1;
const HILL_EDGE_X = 2;
const HILL_BOTTOM = GROUND_Y - 0.5;
const groundEdge = GROUND_SIZE / 2;

function addHillBox(minX, maxX, minZ, maxZ) {
    addDecor(
        [(minX + maxX) / 2, (HILL_TOP + HILL_BOTTOM) / 2, (minZ + maxZ) / 2],
        [(maxX - minX) / 2, (HILL_TOP - HILL_BOTTOM) / 2, (maxZ - minZ) / 2],
        hillMaterial,
    );
}

// damo plošče okoli hišče
addHillBox(HILL_EDGE_X, groundEdge, -groundEdge, -houseEdge);
addHillBox(HILL_EDGE_X, groundEdge, houseEdge, groundEdge);
addHillBox(houseEdge, groundEdge, -houseEdge, houseEdge);

// nagnjena plošča proti dolini
const slopeRun = 14;
const slopeDrop = HILL_TOP - HILL_BOTTOM;
const slopeAngle = Math.atan2(slopeDrop, slopeRun);
const slopeThickness = 0.3;
const slope = addDecor(
    [
        HILL_EDGE_X - slopeRun / 2 + Math.sin(slopeAngle) * slopeThickness,
        (HILL_TOP + HILL_BOTTOM) / 2 - Math.cos(slopeAngle) * slopeThickness,
        0,
    ],
    [Math.hypot(slopeRun, slopeDrop) / 2, slopeThickness, groundEdge],
    hillMaterial,
);
slope.getComponentOfType(Transform).rotation = [0, 0, Math.sin(slopeAngle / 2), Math.cos(slopeAngle / 2)];

// Vhod je sprva zaprt; ključ ga odpre in omogoči prehod v hišo.
const doorMaterial = new Material({
    baseTexture: cubeTexture,
    baseFactor: [0.22, 0.1, 0.06, 1],
});

const frontDoor = addFurniturePart([FRONT_DOOR_X, 3.2, FRONT_DOOR_Z], [2.2, 3.2, 0.12], doorMaterial);
addFurniturePart([FRONT_DOOR_MIN_X, 2.2, FRONT_DOOR_Z], [0.12, 2.2, 0.12], doorMaterial);
addFurniturePart([FRONT_DOOR_MAX_X, 2.2, FRONT_DOOR_Z], [0.12, 2.2, 0.12], doorMaterial);

function addYardFenceSide(x) {
    const centerZ = (FRONT_YARD.minZ + FRONT_YARD.maxZ) / 2;
    const halfLength = (FRONT_YARD.maxZ - FRONT_YARD.minZ) / 2;
    addFurniturePart([x, 0.75, centerZ], [0.12, 0.08, halfLength], railingMaterial);
    addFurniturePart([x, 1.65, centerZ], [0.12, 0.08, halfLength], railingMaterial);

    for (let z = FRONT_YARD.minZ; z <= FRONT_YARD.maxZ; z += 4) {
        addFurniturePart([x, 1.2, z], [0.12, 1.0, 0.12], railingMaterial);
    }
}

addYardFenceSide(FRONT_YARD.minX);
addYardFenceSide(FRONT_YARD.maxX);
function addYardFenceSection(minX, maxX, z) {
    const centerX = (minX + maxX) / 2;
    const halfX = (maxX - minX) / 2;
    addFurniturePart([centerX, 0.75, z], [halfX, 0.08, 0.12], railingMaterial);
    addFurniturePart([centerX, 1.65, z], [halfX, 0.08, 0.12], railingMaterial);

    for (let x = minX; x <= maxX; x += 4) {
        addFurniturePart([x, 1.2, z], [0.12, 1.0, 0.12], railingMaterial);
    }
}

addYardFenceSection(FRONT_YARD.minX, FRONT_DOOR_MIN_X, FRONT_DOOR_Z - 0.35);
addYardFenceSection(FRONT_DOOR_MAX_X, FRONT_YARD.maxX, FRONT_DOOR_Z - 0.35);
addFurniturePart(
    [(FRONT_YARD.minX + FRONT_YARD.maxX) / 2, 0.75, FRONT_YARD.minZ],
    [(FRONT_YARD.maxX - FRONT_YARD.minX) / 2, 0.08, 0.12],
    railingMaterial,
);
addFurniturePart(
    [(FRONT_YARD.minX + FRONT_YARD.maxX) / 2, 1.65, FRONT_YARD.minZ],
    [(FRONT_YARD.maxX - FRONT_YARD.minX) / 2, 0.08, 0.12],
    railingMaterial,
);
for (let x = FRONT_YARD.minX; x <= FRONT_YARD.maxX; x += 4) {
    addFurniturePart([x, 1.2, FRONT_YARD.minZ], [0.12, 1.0, 0.12], railingMaterial);
}

const backYardCenterZ = (BACK_YARD.minZ + BACK_YARD.maxZ) / 2;
const backYardHalfLength = (BACK_YARD.maxZ - BACK_YARD.minZ) / 2;
for (const x of [BACK_YARD.minX, BACK_YARD.maxX]) {
    addFurniturePart([x, 0.75, backYardCenterZ], [0.12, 0.08, backYardHalfLength], railingMaterial);
    addFurniturePart([x, 1.65, backYardCenterZ], [0.12, 0.08, backYardHalfLength], railingMaterial);
    for (let z = BACK_YARD.minZ; z <= BACK_YARD.maxZ; z += 4) {
        addFurniturePart([x, 1.2, z], [0.12, 1.0, 0.12], railingMaterial);
    }
}
addYardFenceSection(BACK_YARD.minX, BACK_YARD.maxX, BACK_YARD.maxZ);

const gardenMaterial = new Material({
    baseFactor: [0.18, 0.42, 0.12, 1],
});
const waterMaterial = new Material({
    baseFactor: [0.12, 0.48, 0.72, 1],
    unlit: true,
});
addDecor([8, 0.28, 40], [4, 0.03, 3], balconyFloorMaterial);
addDecor([18, 0.29, 33], [3, 0.04, 2], waterMaterial);
addFurniturePart([8, 1.4, 28], [0.3, 1.4, 0.3], boxMaterial);
addDecor([8, 3.2, 28], [1.6, 1.2, 1.6], gardenMaterial);
addDecor([5, 1, 34], [0.8, 0.7, 0.8], gardenMaterial);
addDecor([23, 1, 30], [0.8, 0.7, 0.8], gardenMaterial);

const keyMaterial = new Material({
    baseFactor: [1, 0.82, 0.05, 1],
    unlit: true,
});
const keyPosition = [FRONT_DOOR_X, 1.1, -32];
addDecor([FRONT_DOOR_X, 0.55, keyPosition[2]], [0.65, 0.3, 0.65], doorMaterial);
const keyEntities = [
    addDecor([keyPosition[0] - 0.72, keyPosition[1] + 0.14, keyPosition[2]], [0.22, 0.06, 0.06], keyMaterial),
    addDecor([keyPosition[0] - 0.72, keyPosition[1] - 0.14, keyPosition[2]], [0.22, 0.06, 0.06], keyMaterial),
    addDecor([keyPosition[0] - 0.94, keyPosition[1], keyPosition[2]], [0.06, 0.2, 0.06], keyMaterial),
    addDecor([keyPosition[0] + 0.05, keyPosition[1], keyPosition[2]], [0.7, 0.06, 0.06], keyMaterial),
    addDecor([keyPosition[0] + 0.62, keyPosition[1] - 0.11, keyPosition[2]], [0.08, 0.11, 0.06], keyMaterial),
];

// ključ se na začetku ne vidi, pokaže se šele ko odložiš Pika
for (const entity of keyEntities) {
    const index = scene.indexOf(entity);
    if (index !== -1) scene.splice(index, 1);
}

function showKey() {
    keyVisible = true;
    for (const entity of keyEntities) {
        scene.push(entity);
    }
}

// =========================
//  KOLIDERJI MAČK IN SOB
// =========================

// =========================
//  MAČKE – RAZLIČNA GIBANJA
// =========================
const CAT_URL = new URL('./models/cat/cat.gltf', import.meta.url);
const catLoader = new GLTFLoader();
await catLoader.load(CAT_URL);
const catRootIndex = catLoader.gltf.scenes[catLoader.defaultScene].nodes[0];

// Ta model ima armature, zato scena na vrhu nima neposredno svoje mreže.
function findCatMeshNode(nodeIndex) {
    const nodeSpec = catLoader.gltf.nodes[nodeIndex];
    if (nodeSpec.mesh !== undefined) return catLoader.loadNode(nodeIndex);

    for (const childIndex of nodeSpec.children ?? []) {
        const meshNode = findCatMeshNode(childIndex);
        if (meshNode) return meshNode;
    }

    return null;
}

const catTemplate = findCatMeshNode(catRootIndex);
if (!catTemplate) {
    throw new Error('Cat model does not contain a renderable mesh');
}

const cats = []; // { entity, transform, collider, state, type, ... }

// Model preberem samo enkrat. Prej se je isti GLB naložil za vsako mačko posebej,
// kar je bilo nepotrebno počasno in je pošiljalo enakih približno 226 KB osemkrat.
// Barva, s katero se "pobarva" posamezna mačka: [r, g, b, moč], vse 0–1.
const CAT_COLORS = [
    [0, 0, 0, 0],            // original (siva)
    [1.0, 0.55, 0.2, 1],     // rdečkasta / ginger
    [1.0, 0.98, 0.95, 1],    // bela
    [1.0, 0.85, 0.6, 1],     // kremna
    [0.12, 0.12, 0.14, 1],   // črna
    [1.0, 0.78, 0.3, 1],     // zlata
    [0.55, 0.65, 0.85, 1],   // modro-siva
    [0.55, 0.33, 0.18, 1],   // rjava
];

// Maska barvanja (ista postavitev kot base.avif). Belo pomeni pobarvano, črno ne (oči)
const catDyeMaskImage = await imageLoader.load(new URL('./models/cat/dye_mask.png', import.meta.url));

function cloneCatEntity(color) {
    const sourceTransform = catTemplate.getComponentOfType(Transform);
    const catEntity = new Entity();
    catEntity.addComponent(new Transform({
        translation: [...sourceTransform.translation],
        rotation: [...sourceTransform.rotation],
        scale: [...sourceTransform.scale],
    }));

    const sourceModel = catTemplate.getComponentOfType(Model);
    const materials = [];
    const model = new Model({
        primitives: sourceModel.primitives.map(primitive => {
            const material = Object.assign(new Material(), primitive.material, {
                baseFactor: [...primitive.material.baseFactor],
                tint: [...color],
                dyeMaskTexture: new Texture({
                    image: catDyeMaskImage,
                    sampler: primitive.material.baseTexture?.sampler,
                }),
            });
            materials.push(material);
            return new Primitive({ mesh: primitive.mesh, material });
        }),
    });
    catEntity.addComponent(model);
    return { catEntity, materials };
}

// =========================
//  IMENSKE TABLICE NAD MAČKAMI
// =========================
const PLATE_HEIGHT = 0.25;        // višina tablice v svetu, širina se prilagodi imenu
const PLATE_OFFSET_Y = 0.9;       // koliko nad mačko
const PLATE_MAX_DISTANCE = 10;    // dlje od tega se tablica skrije

// En kvadrat 1x1 za vse tablice, velikost posamezne nastavim s Transform.scale.
// Leži v ravnini XY in gleda proti +Z. UV (0,0) je zgoraj levo, ker se tekstura
// naloži brez flipY.
const plateMesh = new Mesh({
    vertices: [
        new Vertex({ position: [-0.5,  0.5, 0], texcoords: [0, 0], normal: [0, 0, 1] }),
        new Vertex({ position: [ 0.5,  0.5, 0], texcoords: [1, 0], normal: [0, 0, 1] }),
        new Vertex({ position: [ 0.5, -0.5, 0], texcoords: [1, 1], normal: [0, 0, 1] }),
        new Vertex({ position: [-0.5, -0.5, 0], texcoords: [0, 1], normal: [0, 0, 1] }),
    ],
    indices: [0, 2, 1, 0, 3, 2],
});

const plateSampler = new Sampler({
    minFilter: 'linear',
    magFilter: 'linear',
});

// Ime narišem na navaden 2D canvas, ki ga potem uporabim kot teksturo
// (copyExternalImageToTexture sprejme canvas direktno). Širino canvasa
// prilagodim dolžini imena, da daljša imena niso stisnjena.
// alert = true doda rdeč "!" za imenom (prestrašena mačka)
function createNameTexture(name, alert = false) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const font = 'bold 64px sans-serif';
    const padding = 40;
    const mark = alert ? ' !' : '';

    ctx.font = font;
    const nameWidth = ctx.measureText(name).width;
    const markWidth = ctx.measureText(mark).width;
    canvas.width = Math.ceil(nameWidth + markWidth + padding * 2);
    canvas.height = 128;

    // ob spremembi velikosti canvas pozabi nastavitve, zato font nastavim ponovno
    ctx.font = font;

    // ozadje, vogali ostanejo prozorni
    ctx.fillStyle = 'rgba(20, 16, 12, 0.85)';
    ctx.beginPath();
    ctx.roundRect(8, 8, canvas.width - 16, canvas.height - 16, 40);
    ctx.fill();

    // ime, za njim pa v drugi barvi še "!"
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe9b8';
    ctx.fillText(name, padding, canvas.height / 2 + 4);
    if (alert) {
        ctx.fillStyle = '#ff4a2e';
        ctx.fillText(mark, padding + nameWidth, canvas.height / 2 + 4);
    }

    return new Texture({ image: canvas, sampler: plateSampler });
}

function createPlateVariant(name, alert) {
    const texture = createNameTexture(name, alert);
    return {
        material: new Material({
            baseTexture: texture,
            unlit: true,        // tablica naj bo vedno enako svetla
            alphaCutoff: 0.5,   // prozorne vogale zavržem
        }),
        width: PLATE_HEIGHT * texture.width / texture.height,
    };
}

// Tablica ima dve različici (navadno in z "!"). Renderer si materiale
// zapomni, zato ne menjam teksture, ampak cel material na primitivu.
function createNamePlate(name) {
    const variants = {
        normal: createPlateVariant(name, false),
        alert: createPlateVariant(name, true),
    };

    const primitive = new Primitive({
        mesh: plateMesh,
        material: variants.normal.material,
    });

    const plate = new Entity();
    plate.addComponent(new Transform({
        scale: [variants.normal.width, PLATE_HEIGHT, 1],
    }));
    plate.addComponent(new Model({ primitives: [primitive] }));

    return { plate, primitive, variants };
}

function setPlateAlert(cat, alert) {
    const variant = alert ? cat.plateVariants.alert : cat.plateVariants.normal;
    if (cat.platePrimitive.material === variant.material) return;

    cat.platePrimitive.material = variant.material;
    cat.plate.getComponentOfType(Transform).scale = [variant.width, PLATE_HEIGHT, 1];
}

function setPlateVisible(cat, visible) {
    const index = scene.indexOf(cat.plate);
    if (visible && index === -1) scene.push(cat.plate);
    if (!visible && index !== -1) scene.splice(index, 1);
}

// Tablica sledi mački in je obrnjena proti kameri. Vidna je samo, ko je mačka v sceni, ne ko je nošena
function updateNamePlates(cameraPosition) {
    for (const cat of cats) {
        const p = cat.transform.translation;
        const dx = cameraPosition[0] - p[0];
        const dz = cameraPosition[2] - p[2];

        const visible = cat.state === 'free'
            && scene.includes(cat.entity)
            && Math.hypot(dx, dz) < PLATE_MAX_DISTANCE
            && canSeeCat(cameraPosition, p, colliders);

        setPlateVisible(cat, visible);
        if (!visible) continue;

        // prestrašena mačka, ki beži v skrivališče, ima za imenom "!"
        setPlateAlert(cat, cat.aiState === 'seekCover');

        const t = cat.plate.getComponentOfType(Transform);
        t.translation = [p[0], p[1] + PLATE_OFFSET_Y, p[2]];

        // vrtim samo okoli Y, da tablica ostane pokončna
        const angle = Math.atan2(dx, dz);
        t.rotation = [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
    }
}

function spawnCat(startPos, setupFn, {
    id = cats.length,
    dropZoneIndex = cats.length,
    colorIndex = id,
} = {}) {
    const color = CAT_COLORS[colorIndex % CAT_COLORS.length];
    const { catEntity, materials } = cloneCatEntity(color);

    const t = catEntity.getComponentOfType(Transform);
    t.translation = [...startPos];
    t.scale = [1.2, 1.2, 1.2];

    scene.push(catEntity);

    const collider = {
        transform: t,
        halfSize: [0.35, 0.9, 0.35],
        enabled: true,
    };
    colliders.push(collider);

    const cat = {
        entity: catEntity,
        materials,
        setColor([r, g, b, strength = 1]) {
            for (const material of materials) material.tint = [r, g, b, strength];
        },
        transform: t,
        collider,
        state: 'free',
        id,
        hidden: false,
        tangledTime: 0,
        angryTime: 0,
        missedAttempts: 0,
        followHeld: false,
        partner: null,
        teleportTimer: 9 + id * 1.5,
        aiState: 'wander',
        aiTimer: 1.5 + Math.random() * 2,
        aiDirection: [1, 0],
        playful: false,
        personality: 'ordinary',
        bounds: null,
        holdTimeLimit: 10,
        destructive: false,
        canJump: true,
        canZoom: true,
        canHide: true,
        canAttack: true,
        jumpTime: 0,
        animationTime: Math.random() * Math.PI * 2,
        attackTime: 0,
        attackCooldown: 2 + Math.random() * 4,
        hideTime: 0,
        dropZoneIndex,
        dir: 1,
        tParam: 0,
        baseY: startPos[1],
        originalRotation: [...t.rotation],
    };

    setupFn(cat);
    const namePlate = createNamePlate(cat.name ?? `Mačka ${cat.id + 1}`);
    cat.plate = namePlate.plate;
    cat.platePrimitive = namePlate.primitive;
    cat.plateVariants = namePlate.variants;
    cats.push(cat);

    totalCats++;
    updateCounter();
}

// Piko je prijazna tutorial mačka; Luna in ostale hišne mačke se pojavijo po odklenitvi.
spawnCat([9, 1, -32], (cat) => {
    cat.name = 'Piko';
    cat.bounds = { minX: 7, maxX: 11, minZ: -36, maxZ: -28 };
    cat.type = 'lineX';
    cat.minX = 7;
    cat.maxX = 11;
    cat.speed = 1.2;
    cat.canHide = false;
    cat.canAttack = false;
    cat.canJump = false;
    cat.canZoom = false;
}, { id: 8, dropZoneIndex: 0, colorIndex: 6 });

function spawnHouseCats() {
    if (houseCatsSpawned) return;
    houseCatsSpawned = true;

    const spawnHouseCat = (startPos, setupFn) => {
        const id = cats.length - 1;
        spawnCat(startPos, setupFn, { id, dropZoneIndex: id + 1, colorIndex: id });
    };

    spawnHouseCat([1, 1, 18], (cat) => {
        cat.name = 'Luna';
        cat.personality = 'shy';
        cat.canHide = false;
        cat.canAttack = false;
        cat.holdTimeLimit = 6;
        cat.type = 'lineX';
        cat.minX = 0;
        cat.maxX = 2;
        cat.bounds = {
            minX: -ROOM_HALF_SIZE + 1,
            maxX: ROOM_HALF_SIZE - 1,
            minZ: -ROOM_HALF_SIZE + 1,
            maxZ: ROOM_HALF_SIZE - 1,
        };
        cat.speed = 1.7;
    });

    spawnHouseCat([19, 1, -16], (cat) => {
        cat.name = 'Sebastijan Veliki';
        cat.hidden = true;
        cat.type = 'lineZ';
        cat.minZ = -20;
        cat.maxZ = -14;
        cat.bounds = { minX: 17.5, maxX: 19.7, minZ: -21, maxZ: -13 };
        cat.speed = 1.8;
    });

    spawnHouseCat([-16, 1, 16], (cat) => {
        cat.name = 'Gedžo';
        cat.hidden = true;
        cat.type = 'circle';
        cat.center = [-16, 16];
        cat.radius = 0.7;
        cat.angularSpeed = 0.8;
        cat.bounds = { minX: -20, maxX: -12, minZ: 12, maxZ: 20 };
    });

    spawnHouseCat([-11, 1, 7], (cat) => {
        cat.name = 'Njegova Visokost';
        cat.personality = 'cautious';
        cat.type = 'diag';
        cat.minX = -18;
        cat.maxX = -5;
        cat.minZ = 3;
        cat.maxZ = 17;
        cat.bounds = { minX: -19, maxX: -4, minZ: 2, maxZ: 18 };
        cat.speed = 2.2;
        cat.dirX = 1;
        cat.dirZ = -1;
    });

    spawnHouseCat([4, 1, 15], (cat) => {
        cat.name = 'Mura';
        cat.playful = true;
        cat.type = 'jump';
        cat.circleCenter = [4, 15];
        cat.circleRadius = 1.8;
        cat.angularSpeed = 1.2;
        cat.jumpSpeed = 3.0;
        cat.tangledTime = 8;
        cat.bounds = { minX: -1, maxX: 9, minZ: 6, maxZ: 21 };
    });

    spawnHouseCat([0, 1, -12], (cat) => {
        cat.name = 'Boyo';
        cat.destructive = true;
        cat.type = 'lineZ';
        cat.minZ = -18;
        cat.maxZ = -5;
        cat.bounds = { minX: -1, maxX: 1, minZ: -19, maxZ: -4 };
        cat.speed = 1.5;
    });

    spawnHouseCat([-16, 1, 1], (cat) => {
        cat.name = 'Karlito';
        cat.type = 'lineX';
        cat.minX = -19;
        cat.maxX = -13;
        cat.bounds = { minX: -21, maxX: -12, minZ: -5, maxZ: 5 };
        cat.speed = 2.0;
    });

    spawnHouseCat([12.5, 1, 8], (cat) => {
        cat.name = 'Lilija';
        cat.type = 'diag';
        cat.minX = 11.5;
        cat.maxX = 13.5;
        cat.minZ = 3;
        cat.maxZ = 20;
        cat.bounds = { minX: 11, maxX: 14.5, minZ: 2, maxZ: 21 };
        cat.speed = 1.6;
        cat.dirX = -1;
        cat.dirZ = 1;
    });

    cats[1].partner = cats[2];
    cats[2].partner = cats[1];
}

// =========================
//  PRIJEM IN ODLAGANJE MAČKE S TIPKO E
// =========================
let heldCat = null;
let holdTimeRemaining = 0;
const HOLD_TIME_LIMIT = 10;
let catAttractionActive = false;

// Hrana se pobere samo, ko smo dovolj blizu. Pobrana gre v inventar.
function tryCollectFood() {
    if (heldCat) return false;

    const playerPosition = camera.getComponentOfType(Transform).translation;
    const collectRadiusSq = 4;

    for (const food of foodItems) {
        if (food.collected) continue;

        const dx = playerPosition[0] - food.transform.translation[0];
        const dz = playerPosition[2] - food.transform.translation[2];
        if (dx * dx + dz * dz > collectRadiusSq) continue;

        if (!inventory.add({ type: 'food', name: 'Hrana', icon: foodIcon })) {
            setStatus('Inventar je poln.', [220, 0.1, 'sine']);
            return true;
        }

        food.collected = true;
        const foodIndex = scene.indexOf(food.entity);
        if (foodIndex !== -1) {
            scene.splice(foodIndex, 1);
        }
        updateHotbar(hotbar, inventory);
        setStatus('Hrana pobrana. Ko je izbrana, mačke prihajajo k tebi.', [660, 0.16, 'triangle']);
        return true;
    }

    return false;
}

function tryCollectFrontDoorKey() {
    if (gameState !== 'playing' || hasFrontDoorKey) return false;
    if (!keyVisible) return false;

    const position = camera.getComponentOfType(Transform).translation;
    const dx = position[0] - keyPosition[0];
    const dz = position[2] - keyPosition[2];
    if (dx * dx + dz * dz > 4) return false;

    hasFrontDoorKey = true;
    for (const entity of keyEntities) {
        const index = scene.indexOf(entity);
        if (index !== -1) scene.splice(index, 1);
    }
    setStatus('Našel si ključ. Pojdi do vhodnih vrat in pritisni E.', [880, 0.14, 'triangle']);
    showBanner('Ključ najden — odkleni vhodna vrata.', [880, 0.14, 'triangle'], 4);
    return true;
}

// Vrata se odprejo navznoter okoli tečaja na levem robu.
function swingFrontDoorOpen() {
    const [halfWidth, halfHeight, halfThickness] = frontDoor.collider.halfSize;
    const hingeX = FRONT_DOOR_X - halfWidth;

    frontDoor.transform.rotation = [0, -Math.SQRT1_2, 0, Math.SQRT1_2];
    frontDoor.transform.translation = [
        hingeX + halfThickness,
        frontDoor.transform.translation[1],
        FRONT_DOOR_Z + halfWidth,
    ];
    // nova tabela, ker je halfSize ista tabela kot transform.scale
    frontDoor.collider.halfSize = [halfThickness, halfHeight, halfWidth];
    navGrid = null;
}

function tryOpenFrontDoor() {
    if (gameState !== 'playing' || houseUnlocked) return false;

    const position = camera.getComponentOfType(Transform).translation;
    const dx = position[0] - FRONT_DOOR_X;
    const dz = position[2] - FRONT_DOOR_Z;
    if (dx * dx + dz * dz > 16) return false;

    if (!hasFrontDoorKey) {
        setStatus('Vrata so zaklenjena. Poišči ključ v dvorišču.');
        return true;
    }

    houseUnlocked = true;
    swingFrontDoorOpen();
    spawnHouseCats();
    setStatus('Vrata so odklenjena. Vstopi v hišo!', [1040, 0.16, 'triangle']);
    showBanner('Dobrodošel doma — zdaj poišči še preostale mačke.', [1040, 0.16, 'triangle'], 5);
    return true;
}

const CAT_BODY_BOTTOM = 0.3;
const CAT_BODY_TOP = 1.7;

function catPositionBlocked(x, z) {
    const catRadius = 0.65;

    // odprtina stopnic v klet nima tal
    if (x > CELLAR_STAIRS.minX - catRadius && x < CELLAR_STAIRS.maxX + catRadius
        && z > CELLAR_STAIRS.minZ - catRadius && z < CELLAR_STAIRS.maxZ + catRadius) {
        return true;
    }

    for (const collider of colliders) {
        if (!collider.enabled || !collider.isWall) continue;

        const wallTransform = collider.transform;
        const wallPosition = wallTransform.translation;
        const wallHalfSize = collider.halfSize ?? wallTransform.scale;
        const overlapsX = Math.abs(x - wallPosition[0]) < wallHalfSize[0] + catRadius;
        const overlapsZ = Math.abs(z - wallPosition[2]) < wallHalfSize[2] + catRadius;
        const overlapsY = wallPosition[1] - wallHalfSize[1] < CAT_BODY_TOP
            && wallPosition[1] + wallHalfSize[1] > CAT_BODY_BOTTOM;

        if (overlapsX && overlapsZ && overlapsY) return true;
    }

    return false;
}

function moveCatAlongWanderCurve(cat, dt) {
    const position = cat.transform.translation;

    if (!cat.wanderCurveActive) {
        const bounds = cat.bounds ?? {
            minX: -ROOM_HALF_SIZE + 1,
            maxX: ROOM_HALF_SIZE - 1,
            minZ: -ROOM_HALF_SIZE + 1,
            maxZ: ROOM_HALF_SIZE - 1,
        };
        const radiusWithinBounds = (value, min, max) => (
            Math.min(1.2, Math.max(0, Math.min(value - min, max - value) * 0.8))
        );

        cat.wanderCurveOrigin = [position[0], position[2]];
        cat.wanderCurveRadiusX = radiusWithinBounds(position[0], bounds.minX, bounds.maxX);
        cat.wanderCurveRadiusZ = radiusWithinBounds(position[2], bounds.minZ, bounds.maxZ);
        cat.wanderCurvePhase = 0;
        cat.wanderCurveActive = true;
    }

    cat.wanderCurvePhase += dt * 0.8;
    // Podvojena frekvenca na osi Z oblikuje gladko osmico, ki se začne na trenutnem položaju.
    position[0] = cat.wanderCurveOrigin[0] + cat.wanderCurveRadiusX * Math.sin(cat.wanderCurvePhase);
    position[2] = cat.wanderCurveOrigin[1] + cat.wanderCurveRadiusZ * Math.sin(cat.wanderCurvePhase * 2);
}

function keepCatInsideRoom(cat, previousX, previousZ) {
    const position = cat.transform.translation;
    const bounds = cat.bounds ?? {
        minX: -ROOM_HALF_SIZE + 1,
        maxX: ROOM_HALF_SIZE - 1,
        minZ: -ROOM_HALF_SIZE + 1,
        maxZ: ROOM_HALF_SIZE - 1,
    };
    position[0] = Math.min(Math.max(position[0], bounds.minX), bounds.maxX);
    position[2] = Math.min(Math.max(position[2], bounds.minZ), bounds.maxZ);

    if (!catPositionBlocked(position[0], position[2])) return;

    const movementX = position[0] - previousX;
    const movementZ = position[2] - previousZ;
    const isWalkable = (x, z) => (
        x >= bounds.minX && x <= bounds.maxX
        && z >= bounds.minZ && z <= bounds.maxZ
        && !catPositionBlocked(x, z)
    );

    const axisMoves = Math.abs(movementX) >= Math.abs(movementZ)
        ? [[position[0], previousZ], [previousX, position[2]]]
        : [[previousX, position[2]], [position[0], previousZ]];
    for (const [x, z] of axisMoves) {
        if ((x !== previousX || z !== previousZ) && isWalkable(x, z)) {
            position[0] = x;
            position[2] = z;
            return;
        }
    }

    const previousIsWalkable = isWalkable(previousX, previousZ);
    if (previousIsWalkable) {
        const step = Math.max(Math.hypot(movementX, movementZ), 0.12);
        const movementAngle = Math.atan2(movementZ, movementX);
        const detourAngles = [
            Math.PI / 2, -Math.PI / 2,
            Math.PI / 4, -Math.PI / 4,
            (3 * Math.PI) / 4, -(3 * Math.PI) / 4,
            Math.PI,
        ];

        for (const angleOffset of detourAngles) {
            const angle = movementAngle + angleOffset;
            const direction = [Math.cos(angle), Math.sin(angle)];
            const candidateX = previousX + direction[0] * step;
            const candidateZ = previousZ + direction[1] * step;

            if (!isWalkable(candidateX, candidateZ)) continue;
            position[0] = candidateX;
            position[2] = candidateZ;
            cat.detourDirection = direction;
            cat.detourTime = 0.45;
            return;
        }

        position[0] = previousX;
        position[2] = previousZ;
        return;
    }

    const originX = position[0];
    const originZ = position[2];
    for (let radius = 0.25; radius <= 4; radius += 0.25) {
        for (let i = 0; i < 16; i++) {
            const angle = i * Math.PI / 8;
            const candidateX = originX + Math.cos(angle) * radius;
            const candidateZ = originZ + Math.sin(angle) * radius;
            if (!isWalkable(candidateX, candidateZ)) continue;

            position[0] = candidateX;
            position[2] = candidateZ;
            cat.detourTime = 0;
            return;
        }
    }
}

function updateHoldTimer() {
    // Sramežljiva mačka ima krajši čas, zato timer uporablja njeno omejitev.
    const timeLimit = heldCat?.holdTimeLimit ?? HOLD_TIME_LIMIT;
    const fraction = Math.max(0, holdTimeRemaining / timeLimit);
    holdTimerBarEl.style.width = `${fraction * 100}%`;
    holdTimerBarEl.style.background = fraction < 0.3 ? '#ff3b30' : '#ffe600';
    holdTimerEl.style.display = heldCat ? 'block' : 'none';
}

function releaseHeldCat() {
    if (!heldCat) return;

    const camT = camera.getComponentOfType(Transform);
    const fleeX = heldCat.transform.translation[0] - camT.translation[0];
    const fleeZ = heldCat.transform.translation[2] - camT.translation[2];
    const fleeLength = Math.hypot(fleeX, fleeZ) || 1;

    heldCat.transform.translation[1] = heldCat.baseY;
    heldCat.transform.scale = [1.2, 1.2, 1.2];
    heldCat.state = 'free';
    heldCat.collider.enabled = true;
    heldCat.fleeTime = 8;
    heldCat.fleeSpeed = 6;
    heldCat.fleeDirection = [fleeX / fleeLength, fleeZ / fleeLength];
    if (heldCat.partner) heldCat.partner.followHeld = false;
    setDropZoneColor(dropZones[heldCat.dropZoneIndex], [1, 0.55, 0.12]);
    heldCat = null;
    holdTimeRemaining = 0;
    updateHoldTimer();
    // Ko timer poteče, mačko spustimo nazaj v sceno z večjo hitrostjo.
    setStatus('Mačka ti je zbežala iz rok!', [180, 0.2, 'sawtooth']);
}

function getLookDirection() {
    const cosPitch = Math.cos(firstPersonController.pitch);
    return [
        -Math.sin(firstPersonController.yaw) * cosPitch,
        Math.sin(firstPersonController.pitch),
        -Math.cos(firstPersonController.yaw) * cosPitch,
    ];
}

function updateLaserPoint(cameraTransform) {
    if (!laserActive) {
        laserPointTransform.translation = [0, -10, 0];
        return;
    }

    const direction = getLookDirection();
    const distance = 7;
    laserPointTransform.translation = [
        cameraTransform.translation[0] + direction[0] * distance,
        cameraTransform.translation[1] + direction[1] * distance,
        cameraTransform.translation[2] + direction[2] * distance,
    ];
}

function tryCleanNearbyProp() {
    const playerPosition = camera.getComponentOfType(Transform).translation;

    for (const prop of interactiveProps) {
        if (!prop.knocked) continue;

        const dx = playerPosition[0] - prop.transform.translation[0];
        const dz = playerPosition[2] - prop.transform.translation[2];
        if (dx * dx + dz * dz > 4) continue;

        prop.knocked = false;
        prop.transform.rotation = [0, 0, 0, 1];
        setStatus(`Pospravil si predmet: ${prop.name}.`, [520, 0.1, 'sine']);
        return true;
    }

    return false;
}

function knockNearbyProp(catPosition) {
    for (const prop of interactiveProps) {
        if (prop.knocked) continue;

        const dx = catPosition[0] - prop.transform.translation[0];
        const dz = catPosition[2] - prop.transform.translation[2];
        if (dx * dx + dz * dz > 2.25) continue;

        prop.knocked = true;
        const halfTurn = Math.sin(Math.PI / 4);
        prop.transform.rotation = [halfTurn, 0, 0, halfTurn];
        setStatus(`Mačka je podrla predmet: ${prop.name}. Pritisni E.`, [120, 0.2, 'square']);
        return;
    }
}

function teleportCatIfUnseen(cat, playerPosition, lookDirection, dt) {
    const catPosition = cat.transform.translation;
    const toCatX = catPosition[0] - playerPosition[0];
    const toCatZ = catPosition[2] - playerPosition[2];
    const distance = Math.hypot(toCatX, toCatZ) || 1;
    const visibleDot = (toCatX / distance) * lookDirection[0] +
        (toCatZ / distance) * lookDirection[2];

    if (visibleDot > 0.25) {
        cat.teleportTimer = 9;
        return;
    }

    cat.teleportTimer -= dt;
    if (cat.teleportTimer > 0) return;

    const teleportSpots = [
        [-18, -18], [18, -18], [-18, 18], [18, 18],
        [-19, 6], [19, -6], [6, 19], [-6, -19],
    ];
    const [x, z] = teleportSpots[(cat.id + Math.floor(performance.now() / 1000)) % teleportSpots.length];
    if (!catPositionBlocked(x, z)) {
        cat.transform.translation[0] = x;
        cat.transform.translation[1] = cat.baseY;
        cat.transform.translation[2] = z;
        cat.teleportTimer = 9;
    }
}

// =========================
//  SRAMEŽLJIVA MAČKA – ZAZNAVANJE IN PREMIK
// =========================
// Stanja izbira updateShyCat v CatAI.js, tu se izračuna zaznavanje in premik mačke
const SHY_VIEW_COS = 0.9;
const SHY_SEE_DISTANCE = 12;
const SHY_SEE_DISTANCE_CROUCHED = 6;
const SHY_REACTION_TIME = 0.3;
const SHY_REACTION_TIME_CROUCHED = 0.8;
const SHY_HEAR_DISTANCE = 4.5;
const SHY_HEAR_DISTANCE_SPRINT = 8;
const SHY_APPROACH_SPEED = 1.5;
const SHY_APPROACH_DISTANCE = 9;
const SHY_RUN_SPEED = 10;
const SHY_COVER_SEE_DISTANCE = 15;

// Skrivališča sramežljive mačke [x, z]
const SHY_HIDING_SPOTS = [
    // balkon
    [-20, -11.6], [-20.5, -20.5],
    // dnevna soba
    [-18.5, 9.5], [-20.5, 20.5], [-3.5, 20.5],
    // kuhinja
    [-1, -20.5], [8.5, -20.5], [8.5, -1.5],
    // spalnica
    [3.5, 14], [8.5, 20.5], [-1, 1],
    // hodnik
    [11, -20.5], [11, 20.5], [19.5, -20.5],
];

// Za preizkušanje: zelena kocka pokaže izbrano skrivališče.
const DEBUG_SHY_COVER = false;
const coverMarker = new Entity();
coverMarker.addComponent(new Transform({
    translation: [0, -10, 0],
    scale: [0.15, 0.15, 0.15],
}));
coverMarker.addComponent(createCubeModel(new Material({
    baseTexture: cubeTexture,
    baseFactor: [0.2, 1, 0.3, 1],
})));
if (DEBUG_SHY_COVER) scene.push(coverMarker);

function perceiveShyCat(cat, eye, lookDirection, isCrouching, isSprinting, dt) {
    const p = cat.transform.translation;
    const dx = p[0] - eye[0];
    const dy = p[1] - eye[1];
    const dz = p[2] - eye[2];
    const distance = Math.hypot(dx, dz);
    const distance3D = Math.hypot(dx, dy, dz) || 1;
    const visible = canSeeCat(eye, p, colliders);

    // gledanje mačke
    const lookDot = (dx * lookDirection[0] + dy * lookDirection[1] + dz * lookDirection[2]) / distance3D;
    const seeDistance = isCrouching ? SHY_SEE_DISTANCE_CROUCHED : SHY_SEE_DISTANCE;
    const watched = visible && lookDot > SHY_VIEW_COS && distance < seeDistance;
    cat.shyWatchedTime = watched ? (cat.shyWatchedTime ?? 0) + dt : 0;
    const reactionTime = isCrouching ? SHY_REACTION_TIME_CROUCHED : SHY_REACTION_TIME;

    // približevanje: razdalja se hitro manjša in mačka igralca vidi
    const previousDistance = cat.shyPlayerDistance ?? distance;
    const closingSpeed = (previousDistance - distance) / Math.max(dt, 0.0001);
    cat.shyPlayerDistance = distance;
    const approaching = !isCrouching
        && visible
        && closingSpeed > SHY_APPROACH_SPEED
        && distance < SHY_APPROACH_DISTANCE;

    // poslušanje mačke
    const hearDistance = isSprinting ? SHY_HEAR_DISTANCE_SPRINT : isCrouching ? 0 : SHY_HEAR_DISTANCE;
    const heard = distance < hearDistance;

    const coverVisible = cat.aiState === 'seekCover'
        && Math.hypot(cat.coverTarget[0] - eye[0], cat.coverTarget[1] - eye[2]) < SHY_COVER_SEE_DISTANCE
        && canSeeCat(eye, [cat.coverTarget[0], p[1], cat.coverTarget[1]], colliders);

    // poskus ulova (tryCatchCat) jo prestraši takoj
    const forced = cat.shyForceSpook === true;
    cat.shyForceSpook = false;

    return {
        spooked: forced || cat.shyWatchedTime > reactionTime || approaching || heard,
        forced,
        coverVisible,
    };
}

// Osnovni vzorci gibanja (lineX, circle ...) mačko vržejo nazaj v svoje območje.
// Ko se sramežljiva mačka pomiri, območje prestavi tja, kjer je, da ne skoči nazaj na staro mesto.
function reanchorCatPattern(cat) {
    const p = cat.transform.translation;

    if (cat.minX !== undefined && cat.maxX !== undefined) {
        const half = (cat.maxX - cat.minX) / 2;
        cat.minX = p[0] - half;
        cat.maxX = p[0] + half;
    }
    if (cat.minZ !== undefined && cat.maxZ !== undefined) {
        const half = (cat.maxZ - cat.minZ) / 2;
        cat.minZ = p[2] - half;
        cat.maxZ = p[2] + half;
    }

    const angle = cat.tParam * (cat.angularSpeed ?? 0);
    if (cat.center) {
        cat.center = [p[0] - Math.cos(angle) * cat.radius, p[2] - Math.sin(angle) * cat.radius];
    }
    if (cat.circleCenter) {
        cat.circleCenter = [p[0] - Math.cos(angle) * cat.circleRadius, p[2] - Math.sin(angle) * cat.circleRadius];
    }
}

// Mreža za iskanje poti. Gradnja traja nekaj ms, zato jo zgradim enkrat. Stene se spremenijo
// samo ob odprtju vhodnih vrat (podrti predmeti se le zavrtijo, collider pa rotacijo ignorira).
let navGrid = null;

function getNavGrid() {
    navGrid ??= buildNavGrid(catPositionBlocked, ROOM_HALF_SIZE);
    return navGrid;
}

// Vrne true, če je mačko ta frame premaknila sramežljiva logika.
function updateShyCatFrame(cat, eye, lookDirection, isCrouching, isSprinting, dt) {
    const shyStates = ['seekCover', 'cowering'];
    const wasShy = shyStates.includes(cat.aiState);

    // Override sramežjivosti
    const overridden = catAttractionActive
        || (laserActive && !(cat.laserIgnoreTime > 0))
        || cat.angryTime > 0
        || cat.fleeTime > 0
        || cat.detourTime > 0;

    if (overridden) {
        cat.shyPlayerDistance = undefined;
        if (wasShy && !(cat.detourTime > 0)) {
            cat.aiState = 'wander';
            cat.aiTimer = 0;
            reanchorCatPattern(cat);
        }
        return false;
    }

    const perception = perceiveShyCat(cat, eye, lookDirection, isCrouching, isSprinting, dt);
    const hidingSpots = SHY_HIDING_SPOTS.filter(([x, z]) => (
        !cat.bounds
        || (x >= cat.bounds.minX && x <= cat.bounds.maxX
            && z >= cat.bounds.minZ && z <= cat.bounds.maxZ)
    ));
    const findCover = (relaxed) => findCoverSpot(hidingSpots, cat.transform.translation, eye, colliders, {
        isBlocked: catPositionBlocked,
        navGrid: getNavGrid(),
        maxSeeDistance: SHY_COVER_SEE_DISTANCE,
        relaxed,
    });

    const handled = updateShyCat(cat, perception, dt, findCover);
    if (!handled) {
        if (wasShy) reanchorCatPattern(cat);
        return false;
    }

    cat.aiTimer = Infinity;

    const p = cat.transform.translation;
    p[1] = cat.baseY;

    if (cat.aiState === 'seekCover') {
        const path = cat.coverPath;
        while (path.length > 1 && Math.hypot(path[0][0] - p[0], path[0][1] - p[2]) < 0.3) {
            path.shift();
        }

        const previousX = p[0];
        const previousZ = p[2];

        // Pri veliki hitrosti je korak lahko daljši od odseka do naslednje točke, zato preostanek koraka 
        // nadaljuje po naslednjem odseku.
        let remaining = SHY_RUN_SPEED * dt;
        while (remaining > 0) {
            const [targetX, targetZ] = path[0];
            const toX = targetX - p[0];
            const toZ = targetZ - p[2];
            const length = Math.hypot(toX, toZ);

            if (length <= remaining) {
                p[0] = targetX;
                p[2] = targetZ;
                remaining -= length;
                if (path.length === 1) break;
                path.shift();
            } else {
                p[0] += toX / length * remaining;
                p[2] += toZ / length * remaining;
                remaining = 0;
            }
        }

        keepCatInsideRoom(cat, previousX, previousZ);
        faceCatToMovement(cat, p[0] - previousX, p[2] - previousZ);

        // med divjim tekom se malo raztegne v smeri gibanja (model gleda v +Z)
        cat.transform.scale = [1.1, 1.1, 1.4];
    } else {
        // čepi v skrivališču, zato malo trepeta
        const tremble = Math.sin(cat.animationTime * 60) * 0.015;
        cat.transform.scale = [1.2 + tremble, 1.15, 1.2 - tremble];
    }

    if (DEBUG_SHY_COVER && cat.coverTarget) {
        coverMarker.getComponentOfType(Transform).translation = [cat.coverTarget[0], 0.5, cat.coverTarget[1]];
    }

    return true;
}

// pozicija mačke v roki
function getHeldPosition() {
    const camT = camera.getComponentOfType(Transform);
    const direction = getLookDirection();
    const heldDistance = 1.6;
    return [
        camT.translation[0] + direction[0] * heldDistance,
        camT.translation[1] - 0.25 + direction[1] * heldDistance,
        camT.translation[2] + direction[2] * heldDistance,
    ];
}

function updateHeldCat() {
    if (!heldCat) return;

    const camT = camera.getComponentOfType(Transform);
    const timeLimit = heldCat.holdTimeLimit ?? HOLD_TIME_LIMIT;
    const urgency = 1 - Math.max(0, holdTimeRemaining / timeLimit);
    const [catX, catY, catZ] = getHeldPosition();

    heldCat.transform.translation[0] = catX;
    heldCat.transform.translation[1] = catY;
    heldCat.transform.translation[2] = catZ;

    // Tresenje in obračanje vplivata samo na model mačke, ne na kamero.
    const facingAngle = Math.atan2(camT.translation[0] - catX, camT.translation[2] - catZ);
    const halfYaw = facingAngle / 2;
    const roll = Math.sin(performance.now() * 0.04) * urgency * 0.16;
    const halfRoll = roll / 2;
    heldCat.transform.rotation = [
        Math.sin(halfYaw) * Math.sin(halfRoll),
        Math.sin(halfYaw) * Math.cos(halfRoll),
        Math.cos(halfYaw) * Math.sin(halfRoll),
        Math.cos(halfYaw) * Math.cos(halfRoll),
    ];
    heldCat.transform.scale = [1.2, 1.2, 1.2];
}

function dropHeldCat() {
    const camT = camera.getComponentOfType(Transform);
    const dropZone = dropZones[heldCat.dropZoneIndex];
    const [dropX, dropZ] = dropZone.position;
    const dx = camT.translation[0] - dropX;
    const dz = camT.translation[2] - dropZ;
    if (dx * dx + dz * dz > dropZone.reach * dropZone.reach) {
        setStatus('Mačko odnesi do njenega oranžnega polja.', [220, 0.1, 'sine']);
        return;
    }

    heldCat.transform.translation[0] = dropX;
    heldCat.transform.translation[1] = heldCat.baseY + dropZone.lift;
    heldCat.transform.translation[2] = dropZ;
    heldCat.transform.rotation = [...heldCat.originalRotation];
    heldCat.transform.scale = [1.2, 1.2, 1.2];
    heldCat.state = 'placed';
    dropZone.occupied = true;
    setDropZoneColor(dropZone, [0.2, 1, 0.2]);
    setStatus(heldCat.name + ' je varno odložena!', [1040, 0.16, 'triangle']);
    if (heldCat.partner) heldCat.partner.followHeld = false;

    // Ko se odloži piko, se pokaže ključ in lahko gremo v hišo
    if (heldCat.name === 'Piko' && !keyVisible) {
        showKey();
    }

    heldCat = null;
    holdTimeRemaining = 0;
    updateHoldTimer();

    caughtCats++;
    updateCounter();
    if (caughtCats === totalCats) {
        if (houseUnlocked) {
            gameState = 'ended';
            endOverlay.style.display = 'flex';
            setStatus('Našel si vse mačke!', [1200, 0.25, 'triangle']);
        }
    }
}

function tryCatchCat() {
    if (gameState !== 'playing') return;

    if (heldCat) {
        dropHeldCat();
        return;
    }

    // E ima več funkcij, zato najprej preverimo predmet, nato hrano in šele potem mačko.
    if (tryCleanNearbyProp()) return;
    if (tryCollectFood()) return;

    const camT = camera.getComponentOfType(Transform);
    const p = camT.translation;
    let caughtCat = false;
    let dodged = false;

    for (const cat of cats) {
        if (cat.state !== 'free') continue;

        const cp = cat.transform.translation;
        const dx = p[0] - cp[0];
        const dz = p[2] - cp[2];
        // Razdaljo merim v tlorisu, ker so oči visoko nad mačko. Višino
        // preverim posebej, da je ne ujameš s pohištva.
        if (Math.abs(p[1] - cp[1]) > GROUND_HEIGHT + 0.5) continue;
        const distSq = dx * dx + dz * dz;
        const catchRadiusSq = cat.tangledTime > 0 ? 9.0 : 4.0;

        // Sramežljivo mačko ujameš samo, ko jo zvabiš s hrano. Sicer se izmuzne in zbeži v skrivališče.
        if (distSq < catchRadiusSq && cat.personality === 'shy' && !catAttractionActive) {
            cat.shyForceSpook = true;
            dodged = true;

            // ob prvem poskusu igralcu z velikim napisom namignem, da rabi hrano
            if (!cat.shyHintShown) {
                cat.shyHintShown = true;
                showBanner(`${cat.name} se ti je izmuznila iz rok! Zvabi jo s hrano :)`, [300, 0.15, 'square'], 5);
            } else {
                setStatus(`${cat.name} sse ti je izmuznila iz rok! Zvabi jo s hrano :)`, [300, 0.15, 'square']);
            }
            continue;
        }

        if (distSq < catchRadiusSq) {
            cat.state = 'held';
            heldCat = cat;
            // če je bila izbrana hrana, se porabi
            if (catAttractionActive) {
                inventory.removeSelected();
                updateHotbar(hotbar, inventory);
            }
            catAttractionActive = false;
            cat.angryTime = 0;
            cat.missedAttempts = 0;
            cat.attackTime = 0;
            firstPersonController.maxSpeed = 5;
            caughtCat = true;
            if (cat.partner?.state === 'free') {
                cat.partner.followHeld = true;
            }
            cat.collider.enabled = false;
            setDropZoneColor(dropZones[cat.dropZoneIndex], [2, 2, 0.15]);
            holdTimeRemaining = cat.holdTimeLimit;
            updateHoldTimer();
            updateHeldCat();
            setStatus('Mačko držiš. Pohiti do njenega polja!', [880, 0.14, 'triangle']);
            break;
        }
    }

    if (caughtCat || dodged) return;

    // Sramežljiva mačka se ne razjezi, ker bi jezna prišla k igralcu in bi jo
    // lahko ujel brez hrane.
    const nearbyCat = cats
        .filter(cat => cat.state === 'free' && cat.personality !== 'shy')
        .sort((a, b) => {
            const distanceA = Math.hypot(a.transform.translation[0] - p[0], a.transform.translation[2] - p[2]);
            const distanceB = Math.hypot(b.transform.translation[0] - p[0], b.transform.translation[2] - p[2]);
            return distanceA - distanceB;
        })[0];

    if (nearbyCat) {
        const distance = Math.hypot(nearbyCat.transform.translation[0] - p[0], nearbyCat.transform.translation[2] - p[2]);
        if (distance < 7) {
            nearbyCat.missedAttempts++;
            if (nearbyCat.missedAttempts >= 3) {
                nearbyCat.angryTime = 10;
                nearbyCat.missedAttempts = 0;
                setStatus('Jezna mačka te upočasnjuje!', [100, 0.25, 'sawtooth']);
            }
        }
    }
}

window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyE') {
        if (tryCollectFrontDoorKey() || tryOpenFrontDoor()) return;
        tryCatchCat();
    }
    if (e.code.startsWith('Digit') && gameState === 'playing') {
        inventory.select(Number(e.code.slice(5)) - 1);
        updateHotbar(hotbar, inventory);
    }
    if (e.code === 'KeyL' && gameState === 'playing') {
        laserActive = !laserActive;
        for (const cat of cats) {
            cat.laserIgnoreTime = cat.id % 3 === 0 && laserActive ? 3 : 0;
        }
        setStatus(laserActive ? 'Laserski kazalec je vklopljen.' : 'Laserski kazalec je izklopljen.', [laserActive ? 740 : 300, 0.1, 'sine']);
    }
});

// kolešček miške menja izbrano mesto v inventarju
window.addEventListener('wheel', (e) => {
    if (gameState !== 'playing') return;
    inventory.scroll(Math.sign(e.deltaY));
    updateHotbar(hotbar, inventory);
});

// =========================
//  UPDATE / RENDER SISTEMI
// =========================
// Ali ima igralec dovolj prostora, da vstane? Pod mizo ostane počepnjen, tudi če spusti tipko.
function hasStandingRoom(eyePosition) {
    const crouchingHeight = firstPersonController.isCrouching ? CROUCH_HEIGHT : GROUND_HEIGHT;
    const feetY = eyePosition[1] - (crouchingHeight - FLOOR_TOP);
    const headY = eyePosition[1] + PLAYER_HEAD_ABOVE_EYES;

    for (const col of colliders) {
        if (!col.enabled || !col.isWall) continue;

        const cPos = col.transform.translation;
        const halfSize = col.halfSize ?? col.transform.scale;
        if (Math.abs(eyePosition[0] - cPos[0]) >= halfSize[0] + PLAYER_RADIUS) continue;
        if (Math.abs(eyePosition[2] - cPos[2]) >= halfSize[2] + PLAYER_RADIUS) continue;

        // ovira mora biti nad nogami (ne tista, na kateri stoji) in pod glavo
        if (cPos[1] - halfSize[1] > feetY && cPos[1] - halfSize[1] < headY) return false;
    }

    return true;
}

function update(time, dt) {
    const crouchKey = firstPersonController.keys['ControlLeft'] || firstPersonController.keys['ControlRight'];
    const stuckUnder = firstPersonController.isCrouching
        && !hasStandingRoom(camera.getComponentOfType(Transform).translation);
    const isCrouching = crouchKey || stuckUnder;
    const isSprinting = firstPersonController.keys['ShiftLeft'] || firstPersonController.keys['ShiftRight'];
    const angryCatActive = cats.some(cat => cat.angryTime > 0);
    // hrana vabi mačke, dokler je izbrana v inventarju
    catAttractionActive = !heldCat && inventory.selectedItem !== null && inventory.selectedItem.type === 'food';
    const attackingCatActive = cats.some(cat => cat.attackTime > 0);
    const requestedSpeed = isCrouching ? 2.2 : isSprinting ? 8 : 5;
    firstPersonController.isCrouching = isCrouching;
    firstPersonController.isSprinting = isSprinting;
    firstPersonController.maxSpeed = attackingCatActive
        ? Math.min(requestedSpeed, 1.8)
        : angryCatActive
            ? Math.min(requestedSpeed, 2.5)
            : requestedSpeed;

    // tudi med start/end screenom posodabljamo light animator,
    // ampak gameplay logiko izvajamo samo v 'playing'
    for (const entity of scene) {
        for (const component of entity.components) {
            component.update?.(time, dt);
        }
    }

    if (gameState !== 'playing') {
        return;
    }

    if (heldCat) {
        holdTimeRemaining -= dt;
        if (holdTimeRemaining <= 0) {
            releaseHeldCat();
        } else {
            updateHoldTimer();
        }
    }

    const camT = camera.getComponentOfType(Transform);
    const pos = camT.translation;

    const margin = 0.5;
    if (playerLevel === 'cellar') {
        pos[0] = Math.min(Math.max(pos[0], CELLAR.minX + PLAYER_RADIUS + 0.25), CELLAR.maxX - PLAYER_RADIUS - 0.25);
        pos[2] = Math.min(Math.max(pos[2], CELLAR_STAIRS.minZ), CELLAR.maxZ - PLAYER_RADIUS - 0.25);
    } else if (pos[2] < FRONT_DOOR_Z) {
        pos[0] = Math.min(Math.max(pos[0], FRONT_YARD.minX + margin), FRONT_YARD.maxX - margin);
        pos[2] = Math.max(pos[2], FRONT_YARD.minZ + margin);
    } else if (pos[2] > BACK_DOOR_Z) {
        pos[0] = Math.min(Math.max(pos[0], BACK_YARD.minX + margin), BACK_YARD.maxX - margin);
        pos[2] = Math.min(Math.max(pos[2], BACK_YARD.minZ), BACK_YARD.maxZ - margin);
    } else {
        const limitX = ROOM_HALF_SIZE - margin;
        if (pos[0] > limitX) pos[0] = limitX;
        if (pos[0] < -limitX) pos[0] = -limitX;
    }

    const insideStairRun = pos[0] >= CELLAR_STAIRS.minX
        && pos[0] <= CELLAR_STAIRS.maxX
        && pos[2] >= CELLAR_STAIRS.minZ
        && pos[2] <= CELLAR_STAIRS.maxZ;
    if (playerLevel === 'main' && insideStairRun && pos[2] > CELLAR_STAIRS.minZ) {
        playerLevel = 'stairs';
    } else if (playerLevel === 'cellar' && insideStairRun && pos[2] < CELLAR_STAIRS.maxZ) {
        playerLevel = 'stairs';
    }

    if (playerLevel === 'stairs') {
        pos[0] = Math.min(
            Math.max(pos[0], CELLAR_STAIRS.minX + PLAYER_RADIUS),
            CELLAR_STAIRS.maxX - PLAYER_RADIUS,
        );
        if (pos[2] <= CELLAR_STAIRS.minZ) playerLevel = 'main';
        else if (pos[2] >= CELLAR_STAIRS.maxZ) playerLevel = 'cellar';
    }

    const stairProgress = Math.min(
        Math.max((pos[2] - CELLAR_STAIRS.minZ) / (CELLAR_STAIRS.maxZ - CELLAR_STAIRS.minZ), 0),
        1,
    );
    const playerFloorY = playerLevel === 'stairs'
        ? FLOOR_TOP + (CELLAR.floorY - FLOOR_TOP) * stairProgress
        : playerLevel === 'cellar' ? CELLAR.floorY : FLOOR_TOP;
    const playerGroundHeight = playerFloorY
        + (isCrouching ? CROUCH_HEIGHT - FLOOR_TOP : GROUND_HEIGHT - FLOOR_TOP);

    const lookDirection = getLookDirection();
    updateLaserPoint(camT);

    if (isChargingJump && isGrounded && playerLevel !== 'stairs') {
        jumpCharge += dt;
    }

    let onGroundThisFrame = false;
    if (playerLevel === 'stairs') {
        pos[1] = playerGroundHeight;
        verticalVelocity = 0;
        onGroundThisFrame = true;
    } else {
        verticalVelocity += GRAVITY * dt;
        pos[1] += verticalVelocity * dt;

        if (pos[1] <= playerGroundHeight) {
            pos[1] = playerGroundHeight;
            if (verticalVelocity < 0) verticalVelocity = 0;
            onGroundThisFrame = true;
        }
    }

    const ceilingLimit = playerLevel === 'cellar'
        ? CELLAR.ceilingY - PLAYER_HEAD_ABOVE_EYES
        : ROOM_HEIGHT - 0.3;
    if (pos[1] > ceilingLimit) {
        pos[1] = ceilingLimit;
        if (verticalVelocity > 0) verticalVelocity = 0;
    }

    const camRadius = PLAYER_RADIUS;

    for (const col of colliders) {
        if (!col.enabled) continue;

        const t = col.transform;
        const cPos = t.translation;
        const halfSize = col.halfSize ?? t.scale;

        const halfX = halfSize[0] + camRadius;
        const halfZ = halfSize[2] + camRadius;

        const minX = cPos[0] - halfX;
        const maxX = cPos[0] + halfX;
        const minY = cPos[1] - halfSize[1];
        const maxY = cPos[1] + halfSize[1];
        const minZ = cPos[2] - halfZ;
        const maxZ = cPos[2] + halfZ;
        const feetY = playerFloorY;
        const headY = pos[1] + PLAYER_HEAD_ABOVE_EYES;

        const insideX = pos[0] > minX && pos[0] < maxX;
        const insideY = feetY < maxY && headY > minY;
        const insideZ = pos[2] > minZ && pos[2] < maxZ;

        if (insideX && insideY && insideZ) {
            const dx1 = maxX - pos[0];
            const dx2 = pos[0] - minX;
            const px = Math.min(dx1, dx2);

            // dy1: dvig na vrh ovire, dy2: spust pod oviro. Spusta ne dovolim,
            // če bi šle noge pod tla (npr. vstajanje pod mizo), takrat raje
            // potisnem igralca vstran.
            const dy1 = maxY - feetY;
            const pushDown = headY - minY;
            const dy2 = feetY - pushDown >= playerFloorY ? pushDown : Infinity;
            const py = Math.min(dy1, dy2);

            const dz1 = maxZ - pos[2];
            const dz2 = pos[2] - minZ;
            const pz = Math.min(dz1, dz2);

            let minPen = px;
            let axis = 'x';

            if (py < minPen) {
                minPen = py;
                axis = 'y';
            }
            if (pz < minPen) {
                minPen = pz;
                axis = 'z';
            }

            const EPS = 0.0001;

            if (axis === 'x') {
                if (pos[0] > cPos[0]) pos[0] = maxX + EPS;
                else                  pos[0] = minX - EPS;
            } else if (axis === 'y') {
                if (dy1 <= dy2) {
                    pos[1] += dy1 + EPS;
                    if (verticalVelocity < 0) verticalVelocity = 0;
                    onGroundThisFrame = true;
                } else {
                    pos[1] -= dy2 + EPS;
                    if (verticalVelocity > 0) verticalVelocity = 0;
                }
            } else if (axis === 'z') {
                if (pos[2] > cPos[2]) pos[2] = maxZ + EPS;
                else                  pos[2] = minZ - EPS;
            }
        }
    }

    isGrounded = onGroundThisFrame;
    if (isGrounded && verticalVelocity < 0) {
        verticalVelocity = 0;
    }

    // gibanje mačk
    for (const cat of cats) {
        if (cat.state !== 'free') continue;

        if (cat.hidden) {
            if (cat.hideTime > 0) {
                cat.hideTime -= dt;
                if (cat.hideTime <= 0) {
                    cat.hidden = false;
                    if (!scene.includes(cat.entity)) scene.push(cat.entity);
                }
            }
            continue;
        }

        // Ker GLB trenutno nima še implementiranega skinninga, naredim za
        // začetek preprosto proceduralno animacijo dihanja. Mačke so zato
        // videti žive tudi takrat, ko stojijo ali iščejo hrano.
        cat.animationTime += dt;
        const breathing = Math.abs(Math.sin(cat.animationTime * 4)) * 0.025;
        cat.transform.scale = [1.2, 1.2 + breathing, 1.2];

        const t = cat.transform;
        const p = t.translation;

        if (cat.tangledTime > 0) {
            cat.tangledTime -= dt;
            continue;
        }

        if (cat.personality !== 'shy') {
            teleportCatIfUnseen(cat, pos, lookDirection, dt);
        }
        if (cat.laserIgnoreTime > 0) cat.laserIgnoreTime -= dt;
        if (cat.angryTime > 0) cat.angryTime -= dt;
        if (cat.attackCooldown > 0) cat.attackCooldown -= dt;
        if (cat.attackTime > 0) cat.attackTime -= dt;
        if (cat.jumpTime > 0) cat.jumpTime -= dt;

        if (cat.personality === 'shy' && updateShyCatFrame(cat, pos, lookDirection, isCrouching, isSprinting, dt)) {
            continue;
        }

        if (cat.aiState !== 'wander' || cat.personality === 'shy') {
            cat.wanderCurveActive = false;
        }

        cat.aiTimer -= dt;
        if (cat.aiTimer <= 0) {
            chooseCatAIState(cat, pos, {
                catAttractionActive,
                laserActive,
                foodItems,
                interactiveProps,
                playerSprinting: isSprinting,
                playerCrouching: isCrouching,
            });
        }

        if (cat.aiState === 'idle') {
            cat.tParam += dt;
            continue;
        }

        if (cat.fleeTime > 0) {
            const previousX = p[0];
            const previousZ = p[2];
            if (cat.detourTime > 0) {
                cat.detourTime -= dt;
            } else {
                const awayX = p[0] - pos[0];
                const awayZ = p[2] - pos[2];
                const awayLength = Math.hypot(awayX, awayZ) || 1;
                cat.fleeDirection[0] = awayX / awayLength;
                cat.fleeDirection[1] = awayZ / awayLength;
            }
            const direction = cat.detourTime > 0 ? cat.detourDirection : cat.fleeDirection;
            p[0] += direction[0] * cat.fleeSpeed * dt;
            p[2] += direction[1] * cat.fleeSpeed * dt;
            p[1] = cat.baseY;
            keepCatInsideRoom(cat, previousX, previousZ);
            const movedX = p[0] - previousX;
            const movedZ = p[2] - previousZ;
            const movedDistance = Math.hypot(movedX, movedZ);
            if (movedDistance > 0.001) {
                cat.fleeDirection[0] = movedX / movedDistance;
                cat.fleeDirection[1] = movedZ / movedDistance;
            }
            cat.fleeTime -= dt;
            cat.tParam += dt;
            continue;
        }

        if (cat.detourTime > 0) {
            const previousX = p[0];
            const previousZ = p[2];
            const detourSpeed = Math.max(cat.speed || 2, 2.4);
            p[0] += cat.detourDirection[0] * detourSpeed * dt;
            p[2] += cat.detourDirection[1] * detourSpeed * dt;
            keepCatInsideRoom(cat, previousX, previousZ);
            cat.detourTime -= dt;
            cat.tParam += dt;
            continue;
        }

        const previousX = p[0];
        const previousZ = p[2];
        cat.tParam += dt;

        const followsWanderCurve = cat.personality !== 'shy'
            && cat.aiState === 'wander'
            && (cat.type === 'lineX' || cat.type === 'lineZ' || cat.type === 'diag');
        if (followsWanderCurve) {
            moveCatAlongWanderCurve(cat, dt);
        } else {
            switch (cat.type) {
                case 'lineX': {
                    p[0] += cat.dir * cat.speed * dt;
                    if (p[0] > cat.maxX) {
                        p[0] = cat.maxX;
                        cat.dir = -1;
                    } else if (p[0] < cat.minX) {
                        p[0] = cat.minX;
                        cat.dir = 1;
                    }
                    break;
                }
                case 'lineZ': {
                    p[2] += cat.dir * cat.speed * dt;
                    if (p[2] > cat.maxZ) {
                        p[2] = cat.maxZ;
                        cat.dir = -1;
                    } else if (p[2] < cat.minZ) {
                        p[2] = cat.minZ;
                        cat.dir = 1;
                    }
                    break;
                }
                case 'circle': {
                    const angle = cat.tParam * cat.angularSpeed;
                    p[0] = cat.center[0] + Math.cos(angle) * cat.radius;
                    p[2] = cat.center[1] + Math.sin(angle) * cat.radius;
                    p[1] = cat.baseY;
                    break;
                }
                case 'diag': {
                    p[0] += cat.dirX * cat.speed * dt;
                    p[2] += cat.dirZ * cat.speed * dt;

                    if (p[0] > cat.maxX) {
                        p[0] = cat.maxX;
                        cat.dirX = -1;
                    } else if (p[0] < cat.minX) {
                        p[0] = cat.minX;
                        cat.dirX = 1;
                    }

                    if (p[2] > cat.maxZ) {
                        p[2] = cat.maxZ;
                        cat.dirZ = -1;
                    } else if (p[2] < cat.minZ) {
                        p[2] = cat.minZ;
                        cat.dirZ = 1;
                    }
                    break;
                }
                case 'jump': {
                    const angle = cat.tParam * cat.angularSpeed;
                    const cx = cat.circleCenter[0];
                    const cz = cat.circleCenter[1];
                    p[0] = cx + Math.cos(angle) * cat.circleRadius;
                    p[2] = cz + Math.sin(angle) * cat.circleRadius;
                    p[1] = cat.baseY;
                    break;
                }
            }
        }

        p[1] = cat.aiState === 'jump'
            ? cat.baseY + Math.abs(Math.sin((cat.jumpTime ?? 0) * 12)) * 1.2
            : cat.baseY;
        knockNearbyProp(p);
        const behavior = getCatBehavior(cat, pos, laserPointTransform.translation, {
            catAttractionActive,
            foodItems,
            interactiveProps,
        });

        const behaviorX = behavior.targetX - p[0];
        const behaviorZ = behavior.targetZ - p[2];
        const behaviorDistance = Math.hypot(behaviorX, behaviorZ) || 1;

        p[0] += behavior.direction * behaviorX / behaviorDistance * behavior.speed * dt;
        p[2] += behavior.direction * behaviorZ / behaviorDistance * behavior.speed * dt;
        keepCatInsideRoom(cat, previousX, previousZ);

        if (cat.aiState === 'hide' &&
            Math.hypot(behavior.targetX - p[0], behavior.targetZ - p[2]) < 1.6) {
            cat.hidden = true;
            cat.hideTime = 3;
            const sceneIndex = scene.indexOf(cat.entity);
            if (sceneIndex !== -1) scene.splice(sceneIndex, 1);
            setStatus('Mačka se je skrila. Poišči jo!', [160, 0.16, 'sine']);
            continue;
        }

        const movedX = p[0] - previousX;
        const movedZ = p[2] - previousZ;
        faceCatToMovement(cat, movedX, movedZ);
    }

    updateHeldCat();

    // posodobi nameplates
    updateNamePlates(pos);

    camT.translation = pos;
}

function render() {
    renderer.render(scene, camera);
    drawMinimap();
}

function resize({ displaySize: { width, height } }) {
    camera.getComponentOfType(Camera).aspect = width / height;
}

// Omejitev prepreči, da bi se canvas zaradi napačnega izračuna velikosti
// povečal na več milijonov pikslov in s tem sesul WebGPU teksture.
new ResizeSystem({
    canvas,
    resize,
    maxWidth: 4096,
    maxHeight: 4096,
}).start();
new UpdateSystem({ update, render }).start();
