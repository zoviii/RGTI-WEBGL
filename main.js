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
counterEl.innerText = 'Cats: 0 / 0';
document.body.appendChild(counterEl);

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
statusEl.style.bottom = '24px';
statusEl.style.transform = 'translateX(-50%)';
statusEl.style.padding = '8px 14px';
statusEl.style.background = 'rgba(0, 0, 0, 0.65)';
statusEl.style.color = 'white';
statusEl.style.fontFamily = 'system-ui, sans-serif';
statusEl.style.fontSize = '15px';
statusEl.style.textAlign = 'center';
statusEl.style.zIndex = '25';
statusEl.textContent = 'Poišči mačke in hrano.';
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
introKicker.textContent = 'Night shift // Room 04';

const startTitle = document.createElement('h1');
startTitle.className = 'cat-intro-title';
startTitle.textContent = 'Cat Catcher';

const startSubtitle = document.createElement('p');
startSubtitle.className = 'cat-intro-subtitle';
startSubtitle.textContent = 'The house is quiet. The cats are not. Find them before they turn the rooms upside down.';

const mission = document.createElement('p');
mission.className = 'cat-intro-mission';
mission.textContent = 'MISSION 01  /  Find the food. Lure a cat. Carry it to the matching orange spot.';

const features = document.createElement('div');
features.className = 'cat-intro-features';

for (const [title, description] of [
    ['Search', 'Check under the table, behind the wardrobe and inside the box.'],
    ['Stay sharp', 'Cats dodge, teleport, knock things over and sometimes fight back.'],
    ['Move fast', 'You have 10 seconds to carry a caught cat to its glowing target.'],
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
controls.innerHTML = '<span><b class="cat-intro-key">WASD</b> move</span><span><b class="cat-intro-key">SHIFT</b> sprint</span><span><b class="cat-intro-key">CTRL</b> crouch</span><span><b class="cat-intro-key">E</b> interact</span><span><b class="cat-intro-key">L</b> laser</span><span><b class="cat-intro-key">SPACE</b> jump</span>';

const settings = document.createElement('div');
settings.className = 'cat-intro-settings';

const sensitivityLabel = document.createElement('label');
const sensitivityText = document.createElement('span');
sensitivityText.textContent = 'Mouse sensitivity';
const sensitivityInput = document.createElement('input');
sensitivityInput.type = 'range';
sensitivityInput.min = '0.0005';
sensitivityInput.max = '0.006';
sensitivityInput.step = '0.0001';
sensitivityInput.value = '0.002';
sensitivityInput.setAttribute('aria-label', 'Mouse sensitivity');
sensitivityLabel.append(sensitivityText, sensitivityInput);
settings.appendChild(sensitivityLabel);

const startButton = document.createElement('button');
startButton.className = 'cat-intro-button';
startButton.textContent = 'Start game';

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
restartButton.textContent = 'Play again';
restartButton.style.padding = '10px 22px';
restartButton.style.fontSize = '16px';
restartButton.style.cursor = 'pointer';
restartButton.style.borderRadius = '6px';
restartButton.style.border = 'none';

endOverlay.appendChild(endTitle);
endOverlay.appendChild(endText);
endOverlay.appendChild(restartButton);
document.body.appendChild(endOverlay);

// gumbi
startButton.addEventListener('click', () => {
    gameState = 'playing';
    startOverlay.style.display = 'none';
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    setStatus('Poišči rumeno hrano ali skrito mačko.');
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

function updateCounter() {
    counterEl.innerText = `Cats: ${caughtCats} / ${totalCats}`;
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

if (cameraTransform) {
    cameraTransform.translation = [-13, GROUND_HEIGHT, 8];
    cameraTransform.rotation = [0, 0, 0, 1];
}

const firstPersonController = new FirstPersonController(camera, canvas, {
    pitch: 0,
    yaw: 0,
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

const foodMaterial = new Material({
    baseTexture: cubeTexture,
    baseFactor: [1, 0.85, 0.1, 1],
});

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

const propMaterial = new Material({
    baseTexture: cubeTexture,
    baseFactor: [0.8, 0.25, 0.7, 1],
});

const boxMaterial = new Material({
    baseTexture: cubeTexture,
    baseFactor: [0.58, 0.29, 0.1, 1],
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

addInteractiveProp('vaza', [6, 0.8, 18], [0.6, 0.8, 0.6]);
addInteractiveProp('svetilka', [-6, 1.2, -18], [0.45, 1.2, 0.45]);
addInteractiveProp('skatla', [18, 0.7, -6], [1.2, 0.7, 1.2], boxMaterial);
addInteractiveProp('nova skatla', [14, 0.45, 17], [0.8, 0.45, 0.8], boxMaterial);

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
    [-17, -17], [17, -17], [-17, 17], [17, 17],
];

const foodItems = [];
for (const [x, z] of foodPositions) {
    const food = new Entity();
    const foodTransform = new Transform({
        translation: [x, 0.7, z],
        rotation: [0, 0, 0, 1],
        scale: [0.35, 0.35, 0.35],
    });
    food.addComponent(foodTransform);
    food.addComponent(createCubeModel(foodMaterial));
    scene.push(food);
    foodItems.push({ entity: food, transform: foodTransform, collected: false });
}

// =========================
//  JUMP FIZIKA
// =========================
let verticalVelocity = 0;
let isGrounded = true;
let isChargingJump = false;
let jumpCharge = 0;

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
        const tile = new Entity();
        tile.addComponent(new Transform({
            translation: [x + halfTile, 0, z + halfTile],
            rotation: [0, 0, 0, 1],
            scale: [tileSize / 2, 0.25, tileSize / 2],
        }));
        const onBalcony = isOnBalcony(x + halfTile, z + halfTile);
        tile.addComponent(createCubeModel(onBalcony ? balconyFloorMaterial : floorMaterial));
        scene.push(tile);
    }
}

const DROP_ZONE_RADIUS = 1.5;
const FLOOR_TOP = 0.25;
const TABLE_TOP = 1.4;
const CHAIR_SEAT = 1.0;

// Polje je lahko tudi na pohištvu. Takrat ima svojo višino (y = vrh pohištva), velikost, da ne visi čez rob
// in večji doseg, ker igralec ne more stati sredi mize.
// Polji pri balkonu sta zamaknjeni stran od stene balkona (z = -10), da ne segata vanjo.
// Prvo je na sedežu stola, rahlo stran od naslonjala, drugo pa na mizici.
const dropZonePositions = [
    [-9.9, -8.5, { y: CHAIR_SEAT, halfSize: [0.55, 0.65], reach: 2.3 }],
    [-5, -8.4], [5, -10], [10, -10],
    [-10, 10], [-5, 10], [5, 10],
    [10, 10, { y: TABLE_TOP, halfSize: [1.3, 0.9], reach: 3.2 }],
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
    colliders.push({
        transform,
        halfSize,
        enabled: true,
        ...options,
    });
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
    addCollider(transform, scale, { isWall: true });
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

// To so skrivališča, kjer se mačke lahko skrijejo pred igralcem.
addFurniturePart([-17, 3, -17], [3, 0.3, 2]);
for (const [x, z] of [[-19.5, -17], [-14.5, -17], [-17, -18.5], [-17, -15.5]]) {
    addFurniturePart([x, 1.5, z], [0.3, 1.5, 0.3]);
}

addFurniturePart([17, 4, 17], [2, 4, 1]);
addFurniturePart([17, 1, 15.7], [2, 1, 0.2]);

addFurniturePart([-17, 0.5, 17], [2, 0.2, 2]);
addFurniturePart([-17, 1.5, 19], [2, 1, 0.2]);
addFurniturePart([-17, 1.5, 15], [2, 1, 0.2]);
addFurniturePart([-19, 1.5, 17], [0.2, 1, 2]);
addFurniturePart([-15, 1.5, 17], [0.2, 1, 2]);

// Vsaka soba dobi svojo kombinacijo pohištva, da prostor deluje bolj kot najeti dom za mačke in ne samo kot testna kocka.
addGLBFurniture(tableModel, [10, 0.55, 10], [1.7, 1.7, 1.7], {
    colliderHalfSize: [2, 0.8, 1.3],
});
addGLBFurniture(chairModel, [10, 0, 8.4], [2, 2, 2], {
    colliderHalfSize: [0.8, 1.2, 0.8],
});
addGLBFurniture(rugModel, [-10, 0.02, 10], [2.4, 0.35, 2.4]);
addGLBFurniture(standingLampModel, [-12.2, 0, -9.2], [1.5, 1.5, 1.5], {
    colliderHalfSize: [0.7, 2, 0.7],
});
addGLBFurniture(tableLampModel, [12.8, FLOOR_TOP, -10.7], [1.8, 1.8, 1.8], {
    colliderHalfSize: [0.8, 1.2, 0.8],
});
addGLBFurniture(chairModel, [-10, 0, -8.5], [2, 2, 2], {
    colliderHalfSize: [0.8, 1.2, 0.8],
    rotation: [0, 0.707, 0, 0.707],
});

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

// Sprednja zunanja stena je polna samo vzhodno od balkona.
addFurniturePart(
    [(dividerWest + ROOM_HALF_SIZE + 0.5) / 2, ROOM_HEIGHT / 2, -ROOM_HALF_SIZE],
    [(ROOM_HALF_SIZE + 0.5 - dividerWest) / 2, ROOM_HEIGHT / 2, 0.5],
);

const backWall = new Entity();
backWall.addComponent(new Transform({
    translation: [0, ROOM_HEIGHT / 2, ROOM_HALF_SIZE],
    rotation: [0, 0, 0, 1],
    scale: [ROOM_HALF_SIZE, ROOM_HEIGHT / 2, 0.5],
}));
backWall.addComponent(createCubeModel(wallFloorMaterial));
scene.push(backWall);
addCollider(backWall.getComponentOfType(Transform), [ROOM_HALF_SIZE, ROOM_HEIGHT / 2, 0.5], { isWall: true });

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

// Segmente namenoma pustim ločene, da ostanejo odprtine za vrata.
addDivider([-2, ROOM_HEIGHT / 2, 17], [0.35, ROOM_HEIGHT / 2, 5]);
addDivider([-2, ROOM_HEIGHT / 2, -17], [0.35, ROOM_HEIGHT / 2, 5]);
addDivider([-2, ROOM_HEIGHT / 2, 0], [0.35, ROOM_HEIGHT / 2, 3]);
addDivider([15, ROOM_HEIGHT / 2, 12], [7, ROOM_HEIGHT / 2, 0.35]);
addDivider([15, ROOM_HEIGHT / 2, -12], [7, ROOM_HEIGHT / 2, 0.35]);
addDivider([8, ROOM_HEIGHT / 2, 2], [0.35, ROOM_HEIGHT / 2, 2.5]);
addDivider([8, ROOM_HEIGHT / 2, -7], [0.35, ROOM_HEIGHT / 2, 5]);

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
addDivider([BALCONY_MAX_X, ROOM_HEIGHT / 2, -11.2], [0.35, ROOM_HEIGHT / 2, 0.8]);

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

// Ograja, brez colliderja
const RAILING_TOP = 1.9;
const RAILING_SPACING = 0.8;
function addRailing(fromX, fromZ, toX, toZ) {
    const length = Math.hypot(toX - fromX, toZ - fromZ);
    const alongX = Math.abs(toX - fromX) > Math.abs(toZ - fromZ);
    const centerX = (fromX + toX) / 2;
    const centerZ = (fromZ + toZ) / 2;
    const railHalf = alongX ? [length / 2, 0.06, 0.1] : [0.1, 0.06, length / 2];

    addDecor([centerX, RAILING_TOP, centerZ], railHalf, railingMaterial);
    addDecor([centerX, FLOOR_TOP + 0.15, centerZ], railHalf, railingMaterial);

    const count = Math.round(length / RAILING_SPACING);
    for (let i = 0; i <= count; i++) {
        const t = i / count;
        const x = fromX + (toX - fromX) * t;
        const z = fromZ + (toZ - fromZ) * t;
        const halfY = (RAILING_TOP - FLOOR_TOP) / 2;
        addDecor([x, FLOOR_TOP + halfY, z], [0.05, halfY, 0.05], railingMaterial);
    }
}
const railingEdge = -ROOM_HALF_SIZE + 0.1;
addRailing(railingEdge, railingEdge, dividerWest, railingEdge);         // spredaj
addRailing(railingEdge, railingEdge, railingEdge, balconyWallSouth);    // levo

// Hiša stoji v nadstropju: pod tlemi je fasada, spodaj pa trava.
const GROUND_Y = -6;
const FLOOR_BOTTOM = -0.25;
addDecor(
    [0, (GROUND_Y + FLOOR_BOTTOM) / 2, 0],
    [ROOM_HALF_SIZE + 0.5, (FLOOR_BOTTOM - GROUND_Y) / 2, ROOM_HALF_SIZE + 0.5],
    facadeMaterial,
);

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

// Majhen vhod pri vhodni steni da igri občutek, da igralec res pride v
// najeto hišo kot mačji nanny, čeprav zaradi enostavnosti ostane brez vrat.
const doorMaterial = new Material({
    baseTexture: cubeTexture,
    baseFactor: [0.22, 0.1, 0.06, 1],
});

addFurniturePart([1.5, 3.2, -21.45], [2.2, 3.2, 0.12], doorMaterial);
addFurniturePart([-1.3, 2.2, -21.35], [0.12, 2.2, 0.12], doorMaterial);
addFurniturePart([4.3, 2.2, -21.35], [0.12, 2.2, 0.12], doorMaterial);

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

async function spawnCat(startPos, setupFn) {
    const color = CAT_COLORS[cats.length % CAT_COLORS.length];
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
        id: cats.length,
        hidden: false,
        tangledTime: 0,
        angryTime: 0,
        missedAttempts: 0,
        followHeld: false,
        partner: null,
        teleportTimer: 9 + cats.length * 1.5,
        aiState: 'wander',
        aiTimer: 1.5 + Math.random() * 2,
        aiDirection: [1, 0],
        playful: false,
        personality: 'ordinary',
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
        dropZoneIndex: cats.length,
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

// Mačke so razporejene po sobah in imajo različne osebnosti.
await spawnCat([-10, 1, 5], (cat) => {
    cat.name = "Luna";
    cat.personality = 'shy';
    // skriva se po svoji logiki (updateShyCat)
    cat.canHide = false;
    cat.canAttack = false;
    cat.holdTimeLimit = 6;
    cat.type = 'lineX';
    cat.minX = -13;
    cat.maxX = -3;
    cat.speed = 1.7;
});

await spawnCat([17, 1, 15.2], (cat) => {
    cat.name = "Sebastijan Veliki";
    cat.hidden = true;
    cat.type = 'lineZ';
    cat.minZ = 14.5;
    cat.maxZ = 16;
    cat.speed = 1.8;
});

await spawnCat([-17, 1, 17], (cat) => {
    cat.name = "Gedžo";
    cat.hidden = true;
    cat.type = 'circle';
    cat.center = [-17, 17];
    cat.radius = 0.7;
    cat.angularSpeed = 0.8;
});

await spawnCat([-10, 1, 10], (cat) => {
    cat.name = "Njegova Visokost";
    cat.personality = 'cautious';
    cat.type = 'diag';
    cat.minX = -13;
    cat.maxX = -3;
    cat.minZ = 7;
    cat.maxZ = 13;
    cat.speed = 2.2;
    cat.dirX = 1;
    cat.dirZ = -1;
});

await spawnCat([5, 1, 10], (cat) => {
    cat.name = "Mura";
    cat.playful = true;
    cat.type = 'jump';
    cat.circleCenter = [5, 10];
    cat.circleRadius = 1.8;
    cat.angularSpeed = 1.2;
    cat.jumpSpeed = 3.0;
    cat.tangledTime = 8;
});

await spawnCat([-5, 1, -12], (cat) => {
    cat.name = "Boyo";
    cat.destructive = true;
    cat.type = 'lineZ';
    cat.minZ = -15;
    cat.maxZ = -5;
    cat.speed = 1.5;
});

await spawnCat([-17, 1, -17], (cat) => {
    cat.name = "Karlito";
    cat.type = 'lineX';
    cat.minX = -19;
    cat.maxX = -15;
    cat.speed = 2.0;
});

await spawnCat([10, 1, 5], (cat) => {
    cat.name = "Lilija";
    cat.type = 'diag';
    cat.minX = 3;
    cat.maxX = 13;
    cat.minZ = 3;
    cat.maxZ = 13;
    cat.speed = 1.6;
    cat.dirX = -1;
    cat.dirZ = 1;
});

cats[0].partner = cats[1];
cats[1].partner = cats[0];

// =========================
//  PRIJEM IN ODLAGANJE MAČKE S TIPKO E
// =========================
let heldCat = null;
let holdTimeRemaining = 0;
const HOLD_TIME_LIMIT = 10;
let catAttractionActive = false;

// Hrana se pobere samo, ko smo dovolj blizu. Po pobiranju začnejo mačke prihajati.
function tryCollectFood() {
    if (heldCat || catAttractionActive) return false;

    const playerPosition = camera.getComponentOfType(Transform).translation;
    const collectRadiusSq = 4;

    for (const food of foodItems) {
        if (food.collected) continue;

        const dx = playerPosition[0] - food.transform.translation[0];
        const dz = playerPosition[2] - food.transform.translation[2];
        if (dx * dx + dz * dz > collectRadiusSq) continue;

        food.collected = true;
        const foodIndex = scene.indexOf(food.entity);
        if (foodIndex !== -1) {
            scene.splice(foodIndex, 1);
        }
        catAttractionActive = true;
        setStatus('Hrana pobrana. Mačke prihajajo k tebi!', [660, 0.16, 'triangle']);
        return true;
    }

    return false;
}

const CAT_BODY_BOTTOM = 0.3;
const CAT_BODY_TOP = 1.7;

function catPositionBlocked(x, z) {
    const catRadius = 0.65;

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

function keepCatInsideRoom(cat, previousX, previousZ) {
    const position = cat.transform.translation;
    position[0] = Math.min(Math.max(position[0], -ROOM_HALF_SIZE + 1), ROOM_HALF_SIZE - 1);
    position[2] = Math.min(Math.max(position[2], -ROOM_HALF_SIZE + 1), ROOM_HALF_SIZE - 1);

    if (!catPositionBlocked(position[0], position[2])) return;

    const movementX = position[0] - previousX;
    const movementZ = position[2] - previousZ;
    const step = Math.max(Math.hypot(movementX, movementZ), 0.08);
    const movementAngle = Math.atan2(movementZ, movementX);
    const detourAngles = [
        Math.PI / 4, -Math.PI / 4,
        Math.PI / 2, -Math.PI / 2,
        (3 * Math.PI) / 4, -(3 * Math.PI) / 4,
        Math.PI,
    ];

    position[0] = previousX;
    position[2] = previousZ;

    for (const angleOffset of detourAngles) {
        const angle = movementAngle + angleOffset;
        const candidateX = previousX + Math.cos(angle) * step;
        const candidateZ = previousZ + Math.sin(angle) * step;
        const insideX = candidateX >= -ROOM_HALF_SIZE + 1 && candidateX <= ROOM_HALF_SIZE - 1;
        const insideZ = candidateZ >= -ROOM_HALF_SIZE + 1 && candidateZ <= ROOM_HALF_SIZE - 1;

        if (insideX && insideZ && !catPositionBlocked(candidateX, candidateZ)) {
            position[0] = candidateX;
            position[2] = candidateZ;
            cat.detourDirection = [Math.cos(angle), Math.sin(angle)];
            cat.detourTime = 0.7;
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
    [-0.9, 0],
    [-3.1, 0],
    [-0.9, 16],
    [-0.9, -16],
    [9.1, -7],
    [17, 19.8],
    [-17, 20.3],
    [-20, -11.6],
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

// Mrežo za iskanje poti se gradi največ enkrat na sekundo, ker se predmeti
// lahko premaknejo (mačke jih prevrnejo), vsak frame pa bi bilo preveč.
let navGrid = null;
let navGridTime = -Infinity;

function getNavGrid() {
    const now = performance.now();
    if (!navGrid || now - navGridTime > 1000) {
        navGrid = buildNavGrid(catPositionBlocked, ROOM_HALF_SIZE);
        navGridTime = now;
    }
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
    const findCover = (relaxed) => findCoverSpot(SHY_HIDING_SPOTS, cat.transform.translation, eye, colliders, {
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

function updateHeldCat() {
    if (!heldCat) return;

    const camT = camera.getComponentOfType(Transform);
    const direction = getLookDirection();
    const heldDistance = 1.6;
    const timeLimit = heldCat.holdTimeLimit ?? HOLD_TIME_LIMIT;
    const urgency = 1 - Math.max(0, holdTimeRemaining / timeLimit);
    const shake = urgency * 0.12;
    const shakeX = (Math.random() - 0.5) * shake;
    const shakeY = (Math.random() - 0.5) * shake;
    const catX = camT.translation[0] + direction[0] * heldDistance + shakeX;
    const catY = camT.translation[1] - 0.25 + direction[1] * heldDistance + shakeY;
    const catZ = camT.translation[2] + direction[2] * heldDistance;

    heldCat.transform.translation[0] = catX;
    heldCat.transform.translation[1] = catY;
    heldCat.transform.translation[2] = catZ;

    // Mačka se obrača proti kameri, proti koncu timerja pa se tudi trese.
    const facingAngle = Math.atan2(camT.translation[0] - catX, camT.translation[2] - catZ);
    const roll = Math.sin(performance.now() * 0.04) * urgency * 0.16;
    const halfYaw = facingAngle / 2;
    const halfRoll = roll / 2;
    heldCat.transform.rotation = [
        Math.sin(halfYaw) * Math.sin(halfRoll),
        Math.sin(halfYaw) * Math.cos(halfRoll),
        Math.cos(halfYaw) * Math.sin(halfRoll),
        Math.cos(halfYaw) * Math.cos(halfRoll),
    ];
    const restlessScale = 1.8 + Math.sin(performance.now() * 0.03) * urgency * 0.08;
    heldCat.transform.scale = [restlessScale, restlessScale, restlessScale];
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
    heldCat = null;
    holdTimeRemaining = 0;
    updateHoldTimer();

    caughtCats++;
    updateCounter();
    if (caughtCats === totalCats) {
        gameState = 'ended';
        endOverlay.style.display = 'flex';
        setStatus('Našel si vse mačke!', [1200, 0.25, 'triangle']);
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
        tryCatchCat();
    }
    if (e.code === 'KeyL' && gameState === 'playing') {
        laserActive = !laserActive;
        for (const cat of cats) {
            cat.laserIgnoreTime = cat.id % 3 === 0 && laserActive ? 3 : 0;
        }
        setStatus(laserActive ? 'Laserski kazalec je vklopljen.' : 'Laserski kazalec je izklopljen.', [laserActive ? 740 : 300, 0.1, 'sine']);
    }
});

// =========================
//  UPDATE / RENDER SISTEMI
// =========================
// Ali ima igralec dovolj prostora, da vstane? Pod mizo ostane počepnjen, tudi če spusti tipko.
function hasStandingRoom(eyePosition) {
    const feetY = eyePosition[1] - CROUCH_HEIGHT;
    const headY = feetY + GROUND_HEIGHT + PLAYER_HEAD_ABOVE_EYES;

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
    const limitX = ROOM_HALF_SIZE - margin;
    const limitZ = ROOM_HALF_SIZE - margin;

    if (pos[0] > limitX) pos[0] = limitX;
    if (pos[0] < -limitX) pos[0] = -limitX;
    if (pos[2] > limitZ) pos[2] = limitZ;
    if (pos[2] < -limitZ) pos[2] = -limitZ;

    const lookDirection = getLookDirection();
    updateLaserPoint(camT);

    if (isChargingJump && isGrounded) {
        jumpCharge += dt;
    }

    verticalVelocity += GRAVITY * dt;
    pos[1] += verticalVelocity * dt;

    let onGroundThisFrame = false;

    const playerGroundHeight = isCrouching ? CROUCH_HEIGHT : GROUND_HEIGHT;
    if (pos[1] <= playerGroundHeight) {
        pos[1] = playerGroundHeight;
        if (verticalVelocity < 0) verticalVelocity = 0;
        onGroundThisFrame = true;
    }

    const ceilingLimit = ROOM_HEIGHT - 0.3;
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
        const feetY = pos[1] - playerGroundHeight;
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
            const dy2 = feetY - pushDown >= 0 ? pushDown : Infinity;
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
            const awayX = p[0] - pos[0];
            const awayZ = p[2] - pos[2];
            const awayLength = Math.hypot(awayX, awayZ) || 1;
            cat.fleeDirection[0] = awayX / awayLength;
            cat.fleeDirection[1] = awayZ / awayLength;
            p[0] += cat.fleeDirection[0] * cat.fleeSpeed * dt;
            p[2] += cat.fleeDirection[1] * cat.fleeSpeed * dt;
            p[0] = Math.min(Math.max(p[0], -ROOM_HALF_SIZE + 1), ROOM_HALF_SIZE - 1);
            p[2] = Math.min(Math.max(p[2], -ROOM_HALF_SIZE + 1), ROOM_HALF_SIZE - 1);
            p[1] = cat.baseY;
            if (catPositionBlocked(p[0], p[2])) {
                p[0] = previousX;
                p[2] = previousZ;
                cat.fleeDirection[0] *= -1;
                cat.fleeDirection[1] *= -1;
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

    // Tablice posodobim tukaj in ne v zanki gibanja, ker ta preskoči mačke,
    // ki niso proste, in se jim tablica potem ne bi skrila.
    updateNamePlates(pos);

    camT.translation = pos;
}

function render() {
    renderer.render(scene, camera);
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
