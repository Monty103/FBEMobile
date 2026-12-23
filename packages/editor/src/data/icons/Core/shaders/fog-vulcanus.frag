#version 330

layout(std140) uniform FogEffectUniforms
{
    vec2 renderResolution;
    vec2 unused_TexSize;
    vec2 pixelShift;
    vec2 mapPosition;
    float zoom;
    uint debugOption;
    vec2 cloudsOffset;
    vec4 color1;
    vec4 color2;
    float animationSpeed;
    float animationScale;
    float sunLightIntensity;
    float renderScale;
    uint uTick;
    float tickFactor;
    vec2 scaledTime;
    float timeBasedRandomValue;
    float fracScaledTime;
    vec2 sinCosTimeHalf;
} _44;

uniform sampler2D noiseTexture;
uniform sampler2D detailTexture;
uniform sampler2D lightmap;
uniform sampler2D fogMask;

in vec2 vUV;
layout(location = 0) out vec4 fragColor;
float globalScale;
float noiseTexScale;
float detailTexScale;
float timeRandom;
vec2 adjustedCloudsOffset;
vec2 direction1;
vec2 direction2;
float warpIntensity;
float panScale;
vec2 adjustedMapPosition;
vec2 adjustedUV;
vec2 uv;
vec2 noiseUV;
float speedbase;
vec2 uvDir1;
vec2 uvDir2;

vec4 panningTexture(vec2 uv_1, vec2 speed, float fracScaledTime, vec2 sinCosTimeHalf, sampler2D textureInput)
{
    vec2 uvDist = ((uv_1 * 2.0) + vec2(fracScaledTime)) + (sinCosTimeHalf.yx / speed);
    vec4 pannerOut = texture(textureInput, uvDist);
    return pannerOut;
}

vec4 cloudsFunction(vec2 offset, float speed)
{
    float globalSpeed = 1.0 * speed;
    float noisePanSpeed = 4.0 * globalSpeed;
    float globalPanSpeed = 30.0 * globalSpeed;
    float detailPanSpeed = 5.0 / globalSpeed;
    vec2 param = (noiseUV * noiseTexScale) + offset;
    vec2 param_1 = uvDir1 * noisePanSpeed;
    float param_2 = _44.fracScaledTime;
    vec2 param_3 = _44.sinCosTimeHalf;
    vec4 _noise1 = panningTexture(param, param_1, param_2, param_3, noiseTexture);
    vec2 param_4 = (noiseUV * noiseTexScale) + offset;
    vec2 param_5 = uvDir2 * noisePanSpeed;
    float param_6 = _44.fracScaledTime;
    vec2 param_7 = _44.sinCosTimeHalf;
    vec4 _noise2 = panningTexture(param_4, param_5, param_6, param_7, noiseTexture);
    vec2 appendUvs = vec2(_noise1.x, _noise2.y) * warpIntensity;
    vec2 warpMix = mix(appendUvs, (adjustedUV * 0.4000000059604644775390625) + offset, vec2(0.4000000059604644775390625));
    vec2 param_8 = (warpMix * globalScale) + offset;
    vec2 param_9 = uvDir2 * globalPanSpeed;
    float param_10 = _44.fracScaledTime;
    vec2 param_11 = _44.sinCosTimeHalf;
    vec4 globalPan = panningTexture(param_8, param_9, param_10, param_11, detailTexture);
    vec2 param_12 = (noiseUV * detailTexScale) + offset;
    vec2 param_13 = uvDir1 / vec2(detailPanSpeed * detailTexScale);
    float param_14 = _44.fracScaledTime;
    vec2 param_15 = _44.sinCosTimeHalf;
    vec4 noiseOverlay1 = panningTexture(param_12, param_13, param_14, param_15, detailTexture);
    vec2 param_16 = (noiseUV * detailTexScale) + offset;
    vec2 param_17 = uvDir2 / vec2(detailPanSpeed * detailTexScale);
    float param_18 = _44.fracScaledTime;
    vec2 param_19 = _44.sinCosTimeHalf;
    vec4 noiseOverlay2 = panningTexture(param_16, param_17, param_18, param_19, detailTexture);
    vec4 noiseOverlay = mix(noiseOverlay1, noiseOverlay2, vec4(0.5));
    vec4 outputTexture = clamp((noiseOverlay * 0.800000011920928955078125) * pow(globalPan.x, 8.0), vec4(0.0), vec4(1.0));
    return outputTexture;
}

vec4 combineColorAndLight(vec4 color, vec4 light)
{
    return vec4(clamp(color.xyz + max(light.xyz, vec3(0.0)), vec3(0.0), vec3(2.0)), 1.0);
}

void main()
{
    globalScale = 0.5;
    noiseTexScale = 0.1500000059604644775390625;
    detailTexScale = 0.20000000298023223876953125;
    timeRandom = _44.timeBasedRandomValue;
    adjustedCloudsOffset = clamp(_44.cloudsOffset, vec2(-3000.0), vec2(2000.0));
    direction1 = adjustedCloudsOffset * vec2(0.5, 1.5);
    direction2 = adjustedCloudsOffset;
    warpIntensity = 0.100000001490116119384765625 / globalScale;
    panScale = 2.0;
    adjustedMapPosition = ((((vUV * _44.renderResolution) / vec2(_44.renderScale)) + _44.pixelShift) / vec2(32.0 * _44.zoom)) * 32.0;
    adjustedUV = (adjustedMapPosition + adjustedCloudsOffset) / vec2(1024.0);
    uv = adjustedUV + vec2(10.0);
    noiseUV = uv * panScale;
    speedbase = 10.0 * _44.animationSpeed;
    uvDir1 = vec2(speedbase) / direction1;
    uvDir2 = vec2(speedbase) / direction2;
    vec4 light = texture(lightmap, vUV);
    float intensity = clamp(0.5 * timeRandom, 0.300000011920928955078125, 0.60000002384185791015625);
    vec2 param = vec2(-0.00999999977648258209228515625);
    float param_1 = 1.0;
    vec4 shadowTexture = (((vec4(0.0, 0.0, 0.0, clamp((vec4(1.0) - light) * 10.0, vec4(0.0), vec4(1.0)).x) * pow(cloudsFunction(param, param_1).x, 1.0)) * _44.sunLightIntensity) * intensity) * 1.89999997615814208984375;
    vec4 param_2 = _44.color1;
    vec4 param_3 = light;
    vec2 param_4 = vec2(0.0);
    float param_5 = 1.0;
    vec4 fogTexture1 = (combineColorAndLight(param_2, param_3) * cloudsFunction(param_4, param_5).x) * intensity;
    vec4 param_6 = _44.color2;
    vec4 param_7 = light;
    vec2 param_8 = vec2(0.0500000007450580596923828125);
    float param_9 = 0.25;
    vec4 fogTexture2 = ((combineColorAndLight(param_6, param_7) * cloudsFunction(param_8, param_9).x) * intensity) * 0.5;
    float mask = 1.0 - texture(fogMask, vec2(gl_FragCoord.xy) / _44.renderResolution).w;
    fragColor = ((shadowTexture + fogTexture1) + fogTexture2) * mask;
}

