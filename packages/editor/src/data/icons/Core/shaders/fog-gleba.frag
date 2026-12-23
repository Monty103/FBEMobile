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
} _47;

uniform sampler2D noiseTexture;
uniform sampler2D detailTexture;
uniform sampler2D lightmap;
uniform sampler2D fogMask;

flat in vec4 vCornerIntensities;
in vec2 vCellUV;
layout(location = 0) out vec4 fragColor;
flat in vec3 vColor;
flat in mat4 vCubicCoeffs;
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
vec4 windRotationMask;
vec2 uvDir1;
vec2 uvDir2;

vec4 panningTexture(vec2 uv_1, vec2 speed, float fracScaledTime, vec2 sinCosTimeHalf, sampler2D textureInput)
{
    vec2 uvDist = ((uv_1 * 2.0) + vec2(fracScaledTime)) + (sinCosTimeHalf.yx / speed);
    vec4 pannerOut = texture(textureInput, uvDist);
    return pannerOut;
}

vec4 combineColorAndLight(vec4 color, vec4 light)
{
    return vec4(clamp(color.xyz * (color.xyz + max(light.xyz, vec3(0.0))), vec3(0.0), vec3(1.0)), 1.0);
}

vec4 cloudsFunction(vec2 offset, float speed)
{
    float globalSpeed = 1.0 * speed;
    float noisePanSpeed = 50.0 * globalSpeed;
    float globalPanSpeed = 100.0 * globalSpeed;
    float detailPanSpeed = 0.100000001490116119384765625 * globalSpeed;
    vec2 param = (noiseUV * noiseTexScale) + offset;
    vec2 param_1 = uvDir1 * noisePanSpeed;
    float param_2 = _47.fracScaledTime;
    vec2 param_3 = _47.sinCosTimeHalf;
    vec4 _noise1 = panningTexture(param, param_1, param_2, param_3, noiseTexture);
    vec2 param_4 = (noiseUV * noiseTexScale) + offset;
    vec2 param_5 = uvDir2 * noisePanSpeed;
    float param_6 = _47.fracScaledTime;
    vec2 param_7 = _47.sinCosTimeHalf;
    vec4 _noise2 = panningTexture(param_4, param_5, param_6, param_7, noiseTexture);
    vec2 appendUvs1 = vec2(_noise1.x, _noise2.y) * (warpIntensity * 50.0);
    vec2 appendUvs2 = vec2(_noise1.y, _noise2.x) * (warpIntensity * 100.0);
    vec2 appendUvs = mix(appendUvs1, appendUvs2, vec2((_47.sinCosTimeHalf.x * _47.sinCosTimeHalf.y) * 2.0));
    vec2 warpMix = mix(appendUvs, (adjustedUV * 0.4000000059604644775390625) + offset, vec2(0.4000000059604644775390625));
    vec2 param_8 = ((warpMix * 2.0) * globalScale) + offset;
    vec2 param_9 = uvDir2 * globalPanSpeed;
    float param_10 = _47.fracScaledTime;
    vec2 param_11 = _47.sinCosTimeHalf;
    vec4 globalPan = panningTexture(param_8, param_9, param_10, param_11, detailTexture);
    vec2 param_12 = (noiseUV * detailTexScale) + offset;
    vec2 param_13 = uvDir1 / vec2(detailPanSpeed * detailTexScale);
    float param_14 = _47.fracScaledTime;
    vec2 param_15 = _47.sinCosTimeHalf;
    vec4 noiseOverlay1 = panningTexture(param_12, param_13, param_14, param_15, detailTexture);
    vec2 param_16 = (noiseUV * detailTexScale) + offset;
    vec2 param_17 = uvDir2 / vec2(detailPanSpeed * detailTexScale);
    float param_18 = _47.fracScaledTime;
    vec2 param_19 = _47.sinCosTimeHalf;
    vec4 noiseOverlay2 = panningTexture(param_16, param_17, param_18, param_19, detailTexture);
    vec4 noiseOverlay = mix(noiseOverlay1, noiseOverlay2, vec4(windRotationMask.y));
    globalPan = clamp(globalPan - vec4(0.5), vec4(0.0), vec4(1.0)) * 2.0;
    vec4 outputTexture = clamp(mix(globalPan * noiseOverlay, globalPan, vec4(0.300000011920928955078125)), vec4(0.0), vec4(1.0));
    return outputTexture;
}

float calculateLowlandIntensityBilinear()
{
    float intensity = mix(mix(vCornerIntensities.x, vCornerIntensities.y, vCellUV.x), mix(vCornerIntensities.z, vCornerIntensities.w, vCellUV.x), vCellUV.y);
    return smoothstep(0.0, 0.75, intensity);
}

void main()
{
    globalScale = 0.100000001490116119384765625;
    noiseTexScale = 0.1500000059604644775390625;
    detailTexScale = 1.2000000476837158203125;
    timeRandom = _47.timeBasedRandomValue;
    adjustedCloudsOffset = clamp(_47.cloudsOffset, vec2(-3000.0), vec2(2000.0));
    direction1 = adjustedCloudsOffset * vec2(0.5, 1.5);
    direction2 = adjustedCloudsOffset;
    warpIntensity = 0.0074999998323619365692138671875 / globalScale;
    panScale = 2.0;
    adjustedMapPosition = (((vec2(gl_FragCoord.xy) / vec2(_47.renderScale)) + _47.pixelShift) / vec2(32.0 * _47.zoom)) * 32.0;
    adjustedUV = (adjustedMapPosition + adjustedCloudsOffset) / vec2(1024.0);
    uv = adjustedUV + vec2(10.0);
    noiseUV = uv * panScale;
    speedbase = 0.5 * _47.animationSpeed;
    vec2 param = uv / vec2(100.0);
    vec2 param_1 = adjustedCloudsOffset;
    float param_2 = _47.fracScaledTime;
    vec2 param_3 = _47.sinCosTimeHalf;
    windRotationMask = panningTexture(param, param_1, param_2, param_3, noiseTexture);
    uvDir1 = vec2(speedbase) / direction1;
    uvDir2 = vec2(speedbase) / direction2;
    vec4 light = texture(lightmap, vec2(gl_FragCoord.xy) / _47.renderResolution);
    float intensity = clamp(timeRandom, 0.4000000059604644775390625, 0.5) * 0.60000002384185791015625;
    vec4 param_4 = _47.color1;
    vec4 param_5 = light;
    vec2 param_6 = vec2(0.0);
    float param_7 = 1.0;
    vec4 fogTexture1 = (combineColorAndLight(param_4, param_5) * mix(cloudsFunction(param_6, param_7).x, 0.800000011920928955078125, 0.300000011920928955078125)) * intensity;
    vec4 param_8 = _47.color2;
    vec4 param_9 = light;
    vec2 param_10 = vec2(0.0500000007450580596923828125);
    float param_11 = 0.25;
    vec4 fogTexture2 = ((combineColorAndLight(param_8, param_9) * mix(cloudsFunction(param_10, param_11).x, 0.800000011920928955078125, 0.300000011920928955078125)) * intensity) * 0.5;
    float mask = 1.0 - texture(fogMask, vec2(gl_FragCoord.xy) / _47.renderResolution).w;
    fragColor = ((fogTexture1 + fogTexture2) * mask) * calculateLowlandIntensityBilinear();
}

