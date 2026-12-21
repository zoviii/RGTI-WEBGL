import { quat, vec3, mat4 } from 'glm';

import { Transform } from '../core/Transform.js';

export class FirstPersonController {

    constructor(entity, domElement, {
        pitch = 0,
        yaw = 0,
        velocity = [0, 0, 0],
        acceleration = 50,
        maxSpeed = 5,
        braking = 24,
        pointerSensitivity = 0.002,
    } = {}) {
        this.entity = entity;
        this.domElement = domElement;

        this.keys = {};

        this.pitch = pitch;
        this.yaw = yaw;

        this.velocity = velocity;
        this.acceleration = acceleration;
        this.maxSpeed = maxSpeed;
        this.braking = braking;
        this.pointerSensitivity = pointerSensitivity;
        this.ignoreNextPointerMove = false;

        this.initHandlers();
    }

    initHandlers() {
        this.pointermoveHandler = this.pointermoveHandler.bind(this);
        this.keydownHandler = this.keydownHandler.bind(this);
        this.keyupHandler = this.keyupHandler.bind(this);

        const element = this.domElement;
        const doc = element.ownerDocument;

        doc.addEventListener('keydown', this.keydownHandler);
        doc.addEventListener('keyup', this.keyupHandler);

        element.addEventListener('click', e => this.requestPointerLock());
        doc.addEventListener('pointerlockchange', e => {
            if (doc.pointerLockElement === element) {
                // Some browsers report the cursor movement used to enter pointer lock
                // as the first delta. It is not an intentional camera movement.
                this.ignoreNextPointerMove = true;
                doc.addEventListener('pointermove', this.pointermoveHandler);
            } else {
                doc.removeEventListener('pointermove', this.pointermoveHandler);
            }
        });
    }

    requestPointerLock() {
        const element = this.domElement;
        const request = element.requestPointerLock({ unadjustedMovement: true });
        request?.catch(error => {
            if (error.name === 'NotSupportedError') element.requestPointerLock();
        });
    }

    update(t, dt) {
        // Calculate forward and right vectors.
        const cos = Math.cos(this.yaw);
        const sin = Math.sin(this.yaw);
        const forward = [-sin, 0, -cos];
        const right = [cos, 0, -sin];

        // Map user input to a normalized direction so diagonal movement is not faster.
        const input = vec3.create();
        if (this.keys['KeyW']) {
            vec3.add(input, input, forward);
        }
        if (this.keys['KeyS']) {
            vec3.sub(input, input, forward);
        }
        if (this.keys['KeyD']) {
            vec3.add(input, input, right);
        }
        if (this.keys['KeyA']) {
            vec3.sub(input, input, right);
        }

        const inputLength = vec3.length(input);
        if (inputLength > 0) {
            vec3.scale(input, input, 1 / inputLength);
        }

        // Approach a target velocity instead of continuously accumulating speed.
        // This gives walking a short response time and a firm stop when released.
        const targetVelocity = vec3.scale(vec3.create(), input, this.maxSpeed);
        const response = inputLength > 0 ? this.acceleration : this.braking;
        const blend = 1 - Math.exp(-response * dt);
        this.velocity[0] += (targetVelocity[0] - this.velocity[0]) * blend;
        this.velocity[2] += (targetVelocity[2] - this.velocity[2]) * blend;

        if (Math.abs(this.velocity[0]) < 0.001) this.velocity[0] = 0;
        if (Math.abs(this.velocity[2]) < 0.001) this.velocity[2] = 0;

        const transform = this.entity.getComponentOfType(Transform);
        if (transform) {
            // Update translation based on velocity.
            vec3.scaleAndAdd(transform.translation,
                transform.translation, this.velocity, dt);

            // Update rotation based on the Euler angles.
            const rotation = quat.create();
            quat.rotateY(rotation, rotation, this.yaw);
            quat.rotateX(rotation, rotation, this.pitch);
            transform.rotation = rotation;
        }
    }

    pointermoveHandler(e) {
        if (this.ignoreNextPointerMove) {
            this.ignoreNextPointerMove = false;
            return;
        }

        const dx = e.movementX;
        const dy = e.movementY;

        this.pitch -= dy * this.pointerSensitivity;
        this.yaw   -= dx * this.pointerSensitivity;

        const twopi = Math.PI * 2;
        const halfpi = Math.PI / 2;

        this.pitch = Math.min(Math.max(this.pitch, -halfpi), halfpi);
        this.yaw = ((this.yaw % twopi) + twopi) % twopi;
    }

    keydownHandler(e) {
        // Preprečim bližnjice brskalnika, npr. Ctrl+W med crouchanjem in hojo.
        if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
            e.preventDefault();
        }
        this.keys[e.code] = true;
    }

    keyupHandler(e) {
        this.keys[e.code] = false;
    }

}
