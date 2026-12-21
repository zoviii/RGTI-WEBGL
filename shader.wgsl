struct VertexInput {
    @location(0) position: vec3f,
    @location(1) texcoords: vec2f,
    @location(2) normal: vec3f,
}

struct VertexOutput {
    @builtin(position) clipPosition: vec4f,
    @location(0) position: vec3f,
    @location(1) texcoords: vec2f,
    @location(2) normal: vec3f,
}

struct FragmentInput {
    @location(0) position: vec3f,
    @location(1) texcoords: vec2f,
    @location(2) normal: vec3f,
}

struct FragmentOutput {
    @location(0) color: vec4f,
}

struct CameraUniforms {
    viewMatrix: mat4x4f,
    projectionMatrix: mat4x4f,
}

struct ModelUniforms {
    modelMatrix: mat4x4f,
    normalMatrix: mat3x3f,
}

struct MaterialUniforms {
    baseFactor: vec4f,
    // Barvanje teksture: rgb = barva, a = moč (0 = brez barvanja, 1 = polno).
    tint: vec4f,
    // x = unlit (1 = brez senčenja), y = alphaCutoff (0 = izklopljeno),
    // z = velikost ploščice teksture v metrih (0 = UV iz mreže)
    flags: vec4f,
}

struct LightUniforms {
    position: vec3f,
    ambient: f32,
}

@group(0) @binding(0) var<uniform> camera: CameraUniforms;
@group(1) @binding(0) var<uniform> model: ModelUniforms;
@group(2) @binding(0) var<uniform> material: MaterialUniforms;
@group(2) @binding(1) var baseTexture: texture_2d<f32>;
@group(2) @binding(2) var baseSampler: sampler;
@group(2) @binding(3) var dyeMaskTexture: texture_2d<f32>;
@group(3) @binding(0) var<uniform> light: LightUniforms;

@vertex
fn vertex(input: VertexInput) -> VertexOutput {
    var output: VertexOutput;

    output.clipPosition = camera.projectionMatrix * camera.viewMatrix * model.modelMatrix * vec4(input.position, 1);

    output.position = (model.modelMatrix * vec4(input.position, 1)).xyz;
    output.texcoords = input.texcoords;
    output.normal = model.normalMatrix * input.normal;

    return output;
}

@fragment
fn fragment(input: FragmentInput) -> FragmentOutput {
    var output: FragmentOutput;

    let N = normalize(input.normal);
    let L = normalize(light.position - input.position);

    let lambert = max(dot(N, L), 0);

    var uv = input.texcoords;
    if (material.flags.z > 0) {
        if (abs(N.y) > abs(N.x) && abs(N.y) > abs(N.z)) {
            uv = input.position.xz / material.flags.z;
        } else {
            let horizontal = select(input.position.x, input.position.z, abs(N.x) > abs(N.z));
            uv = vec2f(horizontal, -input.position.y) / material.flags.z;
        }
    }

    let texColor = textureSample(baseTexture, baseSampler, uv);
    var materialColor = texColor * material.baseFactor;

    let luminance = dot(texColor.rgb, vec3f(0.299, 0.587, 0.114));
    let shade = mix(0.55, 1.15, smoothstep(0.05, 0.75, luminance));
    let dyed = material.tint.rgb * shade;
    let dyeMask = textureSample(dyeMaskTexture, baseSampler, input.texcoords).r;
    materialColor = vec4f(mix(materialColor.rgb, dyed, material.tint.a * dyeMask), materialColor.a);

    // za vogale tablice z imeni
    if (materialColor.a < material.flags.y) {
        discard;
    }

    let lambertFactor = vec4(vec3(lambert), 1);
    let ambientFactor = vec4(vec3(light.ambient), 1);
    let lighting = select(lambertFactor + ambientFactor, vec4f(1), material.flags.x > 0.5);
    output.color = materialColor * lighting;

    return output;
}
