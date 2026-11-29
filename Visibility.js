import { computeDistanceField, pathCost, pathTo, smoothPath } from './Pathfinding.js';

// Preverjanje vidnosti in iskanje skrivališč. Vse ovire v sceni (stene,
// pohištvo, predmeti) so kvadri v seznamu colliders, zato
// je dovolj test daljica–kvader.

// Slab metoda: za vsako os izračunam, kje daljica vstopi v kvader in kje
// izstopi. Če se ti intervali na vseh oseh prekrivajo, daljica zadene kvader.
export function segmentHitsBox(from, to, center, half) {
    let tMin = 0;
    let tMax = 1;

    for (let i = 0; i < 3; i++) {
        const d = to[i] - from[i];

        // daljica je vzporedna tej osi, zato mora že začetek biti znotraj
        if (Math.abs(d) < 1e-6) {
            if (Math.abs(from[i] - center[i]) > half[i]) return false;
            continue;
        }

        let t1 = (center[i] - half[i] - from[i]) / d;
        let t2 = (center[i] + half[i] - from[i]) / d;
        if (t1 > t2) [t1, t2] = [t2, t1];

        tMin = Math.max(tMin, t1);
        tMax = Math.min(tMax, t2);
        if (tMin > tMax) return false;
    }

    return true;
}

// Vidnost blokirajo samo trdne ovire (isWall). Mačke imajo tudi collider,
// vendar ne zakrivajo pogleda.
export function hasLineOfSight(from, to, colliders) {
    for (const collider of colliders) {
        if (!collider.enabled || !collider.isWall) continue;

        const center = collider.transform.translation;
        const half = collider.halfSize ?? collider.transform.scale;
        if (segmentHitsBox(from, to, center, half)) return false;
    }

    return true;
}

// najmanjša razdalja točke (px, pz) do daljice (ax, az)–(bx, bz) v tlorisu
function distanceToSegment(px, pz, ax, az, bx, bz) {
    const abX = bx - ax;
    const abZ = bz - az;
    const lengthSq = abX * abX + abZ * abZ || 1;
    const t = Math.min(1, Math.max(0, ((px - ax) * abX + (pz - az) * abZ) / lengthSq));
    return Math.hypot(px - (ax + abX * t), pz - (az + abZ * t));
}

// Mačka je vidna, če se vidi vsaj telo ali glava.
export function canSeeCat(eye, catPosition, colliders) {
    const body = [catPosition[0], catPosition[1], catPosition[2]];
    const head = [catPosition[0], catPosition[1] + 0.6, catPosition[2]];
    return hasLineOfSight(eye, body, colliders) || hasLineOfSight(eye, head, colliders);
}

// Izmed vnaprej izbranih skrivališč izberem tisto, do katerega je pot
// najkrajša. Preskočim skrivališča, ki so preblizu igralca, ki jih igralec
// vidi, kjer mačka že je, ali do katerih bi morala teči mimo igralca.
// Razdaljo merim po poti (navGrid), ne zračno, da mačka ne izbere točke
// za steno, do katere ne more priti.
// Vrne { spot: [x, z], path: [[x, z], ...] } ali null, če ni skrivališča.
export function findCoverSpot(spots, catPosition, eye, colliders, {
    isBlocked,
    navGrid,
    minPlayerDistance = 4,  // skrivališče bližje igralcu ni varno
    maxSeeDistance = 15,    // dlje od tega igralec mačke ne opazi več
    minMove = 2,            // da mačka ne "zbeži" tja, kjer že je
    relaxed = false,        // za beg iz kota: dovoli vidna skrivališča in pot mimo igralca
}) {
    // ena Dijkstra iz mačke da razdaljo hoje do vseh skrivališč
    const field = computeDistanceField(navGrid, catPosition[0], catPosition[2], 60);

    // Pot ne sme iti mimo igralca. Če je igralec že čisto blizu, bi se vsaka
    // pot začela "ob njem", zato mejo prilagodim trenutni razdalji.
    const catDistanceToPlayer = Math.hypot(catPosition[0] - eye[0], catPosition[2] - eye[2]);
    const passRadius = Math.min(2.5, catDistanceToPlayer - 0.5);

    let best = null;
    let bestPath = null;
    let bestDistance = Infinity;

    for (const [x, z] of spots) {
        const distanceToPlayer = Math.hypot(x - eye[0], z - eye[2]);
        if (distanceToPlayer < minPlayerDistance) continue;

        const walkDistance = pathCost(field, x, z);
        if (walkDistance === Infinity || walkDistance < minMove) continue;
        if (walkDistance >= bestDistance) continue;

        const seen = distanceToPlayer < maxSeeDistance
            && canSeeCat(eye, [x, catPosition[1], z], colliders);
        if (seen && !relaxed) continue;

        const path = pathTo(field, x, z);
        if (!relaxed && passesNear(path, eye, passRadius)) continue;

        best = [x, z];
        bestPath = path;
        bestDistance = walkDistance;
    }

    if (!best) return null;
    return { spot: best, path: smoothPath(bestPath, isBlocked) };
}

// ali je katerikoli odsek poti bližje kot radius od točke
function passesNear(path, point, radius) {
    for (let k = 1; k < path.length; k++) {
        const [ax, az] = path[k - 1];
        const [bx, bz] = path[k];
        if (distanceToSegment(point[0], point[2], ax, az, bx, bz) < radius) return true;
    }
    return false;
}
