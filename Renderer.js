import { vec3, mat4 } from 'glm';

import * as WebGPU from 'engine/WebGPU.js';

import { Camera, Model } from 'engine/core/core.js';

import {
    getGlobalModelMatrix,
    getGlobalViewMatrix,
    getProjectionMatrix,
} from 'engine/core/SceneUtils.js';

import { BaseRenderer } from 'engine/renderers/BaseRenderer.js';

import { Light } from './Light.js';

const vertexBufferLayout = {
    arrayStride: 32,
    attributes: [
        {
            name: 'position',
            shaderLocation: 0,
            offset: 0,
            format: 'float32x3',
        },
        {
            name: 'texcoords',
            shaderLocation: 1,
            offset: 12,
            format: 'float32x2',
        },
        {
            name: 'normal',
            shaderLocation: 2,
            offset: 20,
            format: 'float32x3',
        },
    ],
};

const NO_TINT = [0, 0, 0, 0];

function sameValues(a, b) {
    for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
    }
    return true;
}

export class Renderer extends BaseRenderer {

    constructor(canvas) {
        super(canvas);
        // barva ozadja, vidi se samo tam, kjer ni geometrije (nebo nad balkonom)
        this.clearColor = [1, 1, 1, 1];
        // baseFactor (vec4) + tint (vec4) + flags (vec4), ponovno uporabljena tabela
        this.materialUniforms = new Float32Array(12);
    }

    async initialize() {
        await super.initialize();

        const code = await fetch(new URL('shader.wgsl', import.meta.url))
            .then(response => response.text());
        const module = this.device.createShaderModule({ code });

        // Cozy paket ima nekaj materialov samo z barvnim faktorjem in brez
        // slike. Za takšne materiale uporabim belo 1x1 teksturo, da shader
        // lahko ostane enak in barvni faktor še vedno deluje.
        this.defaultMaterialTexture = WebGPU.createTexture(this.device, {
            data: new Uint8Array([255, 255, 255, 255]),
            size: [1, 1],
            bytesPerRow: 4,
            rowsPerImage: 1,
            usage: GPUTextureUsage.TEXTURE_BINDING,
        });
        this.defaultMaterialSampler = this.device.createSampler({
            minFilter: 'linear',
            magFilter: 'linear',
        });

        this.pipeline = await this.device.createRenderPipelineAsync({
            layout: 'auto',
            vertex: {
                module,
                buffers: [ vertexBufferLayout ],
            },
            fragment: {
                module,
                targets: [{ format: this.format }],
            },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: true,
                depthCompare: 'less',
            },
        });

        this.recreateDepthTexture();
    }

    recreateDepthTexture() {
        this.depthTexture?.destroy();
        this.depthTexture = this.device.createTexture({
            format: 'depth24plus',
            size: [this.canvas.width, this.canvas.height],
            usage: GPUTextureUsage.RENDER_ATTACHMENT,
        });
    }

    prepareEntity(entity) {
        if (this.gpuObjects.has(entity)) {
            return this.gpuObjects.get(entity);
        }

        const modelUniformBuffer = this.device.createBuffer({
            size: 128,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });

        const modelBindGroup = this.device.createBindGroup({
            layout: this.pipeline.getBindGroupLayout(1),
            entries: [
                { binding: 0, resource: modelUniformBuffer },
            ],
        });

        // NaN se ne ujema z ničemer, zato se prvi frame vedno zapiše.
        const lastModelMatrix = new Float32Array(16).fill(NaN);
        const gpuObjects = { modelUniformBuffer, modelBindGroup, lastModelMatrix };
        this.gpuObjects.set(entity, gpuObjects);
        return gpuObjects;
    }

    prepareCamera(camera) {
        if (this.gpuObjects.has(camera)) {
            return this.gpuObjects.get(camera);
        }

        const cameraUniformBuffer = this.device.createBuffer({
            size: 128,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });

        const cameraBindGroup = this.device.createBindGroup({
            layout: this.pipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: cameraUniformBuffer } },
            ],
        });

        const gpuObjects = { cameraUniformBuffer, cameraBindGroup };
        this.gpuObjects.set(camera, gpuObjects);
        return gpuObjects;
    }

    prepareLight(light) {
        if (this.gpuObjects.has(light)) {
            return this.gpuObjects.get(light);
        }

        const lightUniformBuffer = this.device.createBuffer({
            size: 16,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });

        const lightBindGroup = this.device.createBindGroup({
            layout: this.pipeline.getBindGroupLayout(3),
            entries: [
                { binding: 0, resource: { buffer: lightUniformBuffer } },
            ],
        });

        const gpuObjects = { lightUniformBuffer, lightBindGroup };
        this.gpuObjects.set(light, gpuObjects);
        return gpuObjects;
    }

    prepareMaterial(material) {
        if (this.gpuObjects.has(material)) {
            return this.gpuObjects.get(material);
        }

        const baseTexture = material.baseTexture
            ? this.prepareImage(material.baseTexture.image).gpuTexture
            : this.defaultMaterialTexture;
        const baseSampler = material.baseTexture
            ? this.prepareSampler(material.baseTexture.sampler).gpuSampler
            : this.defaultMaterialSampler;
        const dyeMaskTexture = material.dyeMaskTexture
            ? this.prepareImage(material.dyeMaskTexture.image).gpuTexture
            : this.defaultMaterialTexture;

        const materialUniformBuffer = this.device.createBuffer({
            size: 48, // baseFactor (vec4) + tint (vec4) + flags (vec4)
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });

        const materialBindGroup = this.device.createBindGroup({
            layout: this.pipeline.getBindGroupLayout(2),
            entries: [
                { binding: 0, resource: { buffer: materialUniformBuffer } },
                { binding: 1, resource: baseTexture.createView() },
                { binding: 2, resource: baseSampler },
                // Brez maske se barvan povsod.
                { binding: 3, resource: dyeMaskTexture.createView() },
            ],
        });

        const lastUniforms = new Float32Array(12).fill(NaN);
        const gpuObjects = { materialUniformBuffer, materialBindGroup, lastUniforms };
        this.gpuObjects.set(material, gpuObjects);
        return gpuObjects;
    }

    render(entities, camera) {
        if (this.depthTexture.width !== this.canvas.width || this.depthTexture.height !== this.canvas.height) {
            this.recreateDepthTexture();
        }

        const encoder = this.device.createCommandEncoder();
        this.renderPass = encoder.beginRenderPass({
            colorAttachments: [
                {
                    view: this.context.getCurrentTexture().createView(),
                    clearValue: this.clearColor,
                    loadOp: 'clear',
                    storeOp: 'store',
                },
            ],
            depthStencilAttachment: {
                view: this.depthTexture.createView(),
                depthClearValue: 1,
                depthLoadOp: 'clear',
                depthStoreOp: 'discard',
            },
        });
        this.renderPass.setPipeline(this.pipeline);

        const cameraComponent = camera.getComponentOfType(Camera);
        const viewMatrix = getGlobalViewMatrix(camera);
        const projectionMatrix = getProjectionMatrix(camera);
        const { cameraUniformBuffer, cameraBindGroup } = this.prepareCamera(cameraComponent);
        this.device.queue.writeBuffer(cameraUniformBuffer, 0, viewMatrix);
        this.device.queue.writeBuffer(cameraUniformBuffer, 64, projectionMatrix);
        this.renderPass.setBindGroup(0, cameraBindGroup);

        const light = entities.find(entity => entity.getComponentOfType(Light));
        const lightComponent = light.getComponentOfType(Light);
        const lightMatrix = getGlobalModelMatrix(light);
        const lightPosition = mat4.getTranslation(vec3.create(), lightMatrix);
        const { lightUniformBuffer, lightBindGroup } = this.prepareLight(lightComponent);
        this.device.queue.writeBuffer(lightUniformBuffer, 0, lightPosition);
        this.device.queue.writeBuffer(lightUniformBuffer, 12,
            new Float32Array([lightComponent.ambient]));
        this.renderPass.setBindGroup(3, lightBindGroup);
        
        for (const entity of entities) {
            this.renderEntity(entity);
        }

        this.renderPass.end();
        this.device.queue.submit([encoder.finish()]);
    }

    renderEntity(entity) {
        const models = entity.getComponentsOfType(Model);
        if (models.length === 0) return;

        const modelMatrix = getGlobalModelMatrix(entity);
        const { modelUniformBuffer, modelBindGroup, lastModelMatrix } = this.prepareEntity(entity);

        // Večina scene je statična, zato matriki pošljem na GPU samo, ko se spremenita.
        // Vsak writeBuffer gre v GPU proces, pri ~1000 objektih je to glavni strošek frama.
        if (!sameValues(lastModelMatrix, modelMatrix)) {
            const normalMatrix = mat4.normalFromMat4(mat4.create(), modelMatrix);
            this.device.queue.writeBuffer(modelUniformBuffer, 0, modelMatrix);
            this.device.queue.writeBuffer(modelUniformBuffer, 64, normalMatrix);
            lastModelMatrix.set(modelMatrix);
        }
        this.renderPass.setBindGroup(1, modelBindGroup);

        for (const model of models) {
            this.renderModel(model);
        }
    }

    renderModel(model) {
        for (const primitive of model.primitives) {
            this.renderPrimitive(primitive);
        }
    }

    renderPrimitive(primitive) {
        const { materialUniformBuffer, materialBindGroup, lastUniforms } = this.prepareMaterial(primitive.material);
        const { baseFactor, tint = NO_TINT, unlit = false, alphaCutoff = 0, worldTileSize = 0 } = primitive.material;
        const uniforms = this.materialUniforms;
        uniforms.set(baseFactor, 0);
        uniforms.set(tint, 4);
        uniforms[8] = unlit ? 1 : 0;
        uniforms[9] = alphaCutoff;
        uniforms[10] = worldTileSize;
        // tint se spreminja (barva mačke ob ujetju), ostalo je večinoma statično
        if (!sameValues(lastUniforms, uniforms)) {
            this.device.queue.writeBuffer(materialUniformBuffer, 0, uniforms);
            lastUniforms.set(uniforms);
        }
        this.renderPass.setBindGroup(2, materialBindGroup);

        const { vertexBuffer, indexBuffer } = this.prepareMesh(primitive.mesh, vertexBufferLayout);
        this.renderPass.setVertexBuffer(0, vertexBuffer);
        this.renderPass.setIndexBuffer(indexBuffer, 'uint32');

        this.renderPass.drawIndexed(primitive.mesh.indices.length);
    }

}
