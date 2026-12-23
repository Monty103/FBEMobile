#pragma clang diagnostic ignored "-Wunused-variable"
#pragma clang diagnostic ignored "-Wunused-const-variable"
#pragma clang diagnostic ignored "-Wmissing-prototypes"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

struct FogEffectUniforms
{
    float2 renderResolution;
    float2 unused_TexSize;
    float2 pixelShift;
    float2 mapPosition;
    float zoom;
    uint debugOption;
    float2 cloudsOffset;
    float4 color1;
    float4 color2;
    float animationSpeed;
    float animationScale;
    float sunLightIntensity;
    float renderScale;
    uint uTick;
    float tickFactor;
    float2 scaledTime;
    float timeBasedRandomValue;
    float fracScaledTime;
    float2 sinCosTimeHalf;
};

struct main0_out
{
    float4 fragColor [[color(0)]];
};

struct main0_in
{
    float2 vCellUV [[user(locn0)]];
    float4 vCornerIntensities [[user(locn2), flat]];
};

static inline __attribute__((always_inline))
float4 panningTexture(thread const float2& uv, thread const float2& speed, thread const float& fracScaledTime, thread const float2& sinCosTimeHalf, texture2d<float> textureInput, sampler textureInputSmplr)
{
    float2 uvDist = ((uv * 2.0) + float2(fracScaledTime)) + (sinCosTimeHalf.yx / speed);
    float4 pannerOut = textureInput.sample(textureInputSmplr, uvDist);
    return pannerOut;
}

static inline __attribute__((always_inline))
float4 combineColorAndLight(thread const float4& color, thread const float4& light)
{
    return float4(fast::clamp(color.xyz * (color.xyz + fast::max(light.xyz, float3(0.0))), float3(0.0), float3(1.0)), 1.0);
}

static inline __attribute__((always_inline))
float4 cloudsFunction(thread const float2& offset, thread const float& speed, thread float& globalScale, thread float& noiseTexScale, thread float& detailTexScale, constant FogEffectUniforms& _47, thread float& warpIntensity, thread float2& adjustedUV, thread float2& noiseUV, thread float4& windRotationMask, texture2d<float> noiseTexture, sampler noiseTextureSmplr, thread float2& uvDir1, thread float2& uvDir2, texture2d<float> detailTexture, sampler detailTextureSmplr)
{
    float globalSpeed = 1.0 * speed;
    float noisePanSpeed = 50.0 * globalSpeed;
    float globalPanSpeed = 100.0 * globalSpeed;
    float detailPanSpeed = 0.100000001490116119384765625 * globalSpeed;
    float2 param = (noiseUV * noiseTexScale) + offset;
    float2 param_1 = uvDir1 * noisePanSpeed;
    float param_2 = _47.fracScaledTime;
    float2 param_3 = _47.sinCosTimeHalf;
    float4 _noise1 = panningTexture(param, param_1, param_2, param_3, noiseTexture, noiseTextureSmplr);
    float2 param_4 = (noiseUV * noiseTexScale) + offset;
    float2 param_5 = uvDir2 * noisePanSpeed;
    float param_6 = _47.fracScaledTime;
    float2 param_7 = _47.sinCosTimeHalf;
    float4 _noise2 = panningTexture(param_4, param_5, param_6, param_7, noiseTexture, noiseTextureSmplr);
    float2 appendUvs1 = float2(_noise1.x, _noise2.y) * (warpIntensity * 50.0);
    float2 appendUvs2 = float2(_noise1.y, _noise2.x) * (warpIntensity * 100.0);
    float2 appendUvs = mix(appendUvs1, appendUvs2, float2((_47.sinCosTimeHalf.x * _47.sinCosTimeHalf.y) * 2.0));
    float2 warpMix = mix(appendUvs, (adjustedUV * 0.4000000059604644775390625) + offset, float2(0.4000000059604644775390625));
    float2 param_8 = ((warpMix * 2.0) * globalScale) + offset;
    float2 param_9 = uvDir2 * globalPanSpeed;
    float param_10 = _47.fracScaledTime;
    float2 param_11 = _47.sinCosTimeHalf;
    float4 globalPan = panningTexture(param_8, param_9, param_10, param_11, detailTexture, detailTextureSmplr);
    float2 param_12 = (noiseUV * detailTexScale) + offset;
    float2 param_13 = uvDir1 / float2(detailPanSpeed * detailTexScale);
    float param_14 = _47.fracScaledTime;
    float2 param_15 = _47.sinCosTimeHalf;
    float4 noiseOverlay1 = panningTexture(param_12, param_13, param_14, param_15, detailTexture, detailTextureSmplr);
    float2 param_16 = (noiseUV * detailTexScale) + offset;
    float2 param_17 = uvDir2 / float2(detailPanSpeed * detailTexScale);
    float param_18 = _47.fracScaledTime;
    float2 param_19 = _47.sinCosTimeHalf;
    float4 noiseOverlay2 = panningTexture(param_16, param_17, param_18, param_19, detailTexture, detailTextureSmplr);
    float4 noiseOverlay = mix(noiseOverlay1, noiseOverlay2, float4(windRotationMask.y));
    globalPan = fast::clamp(globalPan - float4(0.5), float4(0.0), float4(1.0)) * 2.0;
    float4 outputTexture = fast::clamp(mix(globalPan * noiseOverlay, globalPan, float4(0.300000011920928955078125)), float4(0.0), float4(1.0));
    return outputTexture;
}

static inline __attribute__((always_inline))
float calculateLowlandIntensityBilinear(thread float4& vCornerIntensities, thread float2& vCellUV)
{
    float intensity = mix(mix(vCornerIntensities.x, vCornerIntensities.y, vCellUV.x), mix(vCornerIntensities.z, vCornerIntensities.w, vCellUV.x), vCellUV.y);
    return smoothstep(0.0, 0.75, intensity);
}

fragment main0_out main0(main0_in in [[stage_in]], constant FogEffectUniforms& _47 [[buffer(0)]], texture2d<float> noiseTexture [[texture(0)]], texture2d<float> detailTexture [[texture(1)]], texture2d<float> lightmap [[texture(2)]], texture2d<float> fogMask [[texture(3)]], sampler noiseTextureSmplr [[sampler(0)]], sampler detailTextureSmplr [[sampler(1)]], sampler lightmapSmplr [[sampler(2)]], sampler fogMaskSmplr [[sampler(3)]], float4 gl_FragCoord [[position]])
{
    main0_out out = {};
    float globalScale = 0.100000001490116119384765625;
    float noiseTexScale = 0.1500000059604644775390625;
    float detailTexScale = 1.2000000476837158203125;
    float timeRandom = _47.timeBasedRandomValue;
    float2 adjustedCloudsOffset = fast::clamp(_47.cloudsOffset, float2(-3000.0), float2(2000.0));
    float2 direction1 = adjustedCloudsOffset * float2(0.5, 1.5);
    float2 direction2 = adjustedCloudsOffset;
    float warpIntensity = 0.0074999998323619365692138671875 / globalScale;
    float panScale = 2.0;
    float2 adjustedMapPosition = (((float2(gl_FragCoord.xy) / float2(_47.renderScale)) + _47.pixelShift) / float2(32.0 * _47.zoom)) * 32.0;
    float2 adjustedUV = (adjustedMapPosition + adjustedCloudsOffset) / float2(1024.0);
    float2 uv = adjustedUV + float2(10.0);
    float2 noiseUV = uv * panScale;
    float speedbase = 0.5 * _47.animationSpeed;
    float2 param = uv / float2(100.0);
    float2 param_1 = adjustedCloudsOffset;
    float param_2 = _47.fracScaledTime;
    float2 param_3 = _47.sinCosTimeHalf;
    float4 windRotationMask = panningTexture(param, param_1, param_2, param_3, noiseTexture, noiseTextureSmplr);
    float2 uvDir1 = float2(speedbase) / direction1;
    float2 uvDir2 = float2(speedbase) / direction2;
    float4 light = lightmap.sample(lightmapSmplr, (float2(gl_FragCoord.xy) / _47.renderResolution));
    float intensity = fast::clamp(timeRandom, 0.4000000059604644775390625, 0.5) * 0.60000002384185791015625;
    float4 param_4 = _47.color1;
    float4 param_5 = light;
    float2 param_6 = float2(0.0);
    float param_7 = 1.0;
    float4 fogTexture1 = (combineColorAndLight(param_4, param_5) * mix(cloudsFunction(param_6, param_7, globalScale, noiseTexScale, detailTexScale, _47, warpIntensity, adjustedUV, noiseUV, windRotationMask, noiseTexture, noiseTextureSmplr, uvDir1, uvDir2, detailTexture, detailTextureSmplr).x, 0.800000011920928955078125, 0.300000011920928955078125)) * intensity;
    float4 param_8 = _47.color2;
    float4 param_9 = light;
    float2 param_10 = float2(0.0500000007450580596923828125);
    float param_11 = 0.25;
    float4 fogTexture2 = ((combineColorAndLight(param_8, param_9) * mix(cloudsFunction(param_10, param_11, globalScale, noiseTexScale, detailTexScale, _47, warpIntensity, adjustedUV, noiseUV, windRotationMask, noiseTexture, noiseTextureSmplr, uvDir1, uvDir2, detailTexture, detailTextureSmplr).x, 0.800000011920928955078125, 0.300000011920928955078125)) * intensity) * 0.5;
    float mask = 1.0 - fogMask.sample(fogMaskSmplr, (float2(gl_FragCoord.xy) / _47.renderResolution)).w;
    out.fragColor = ((fogTexture1 + fogTexture2) * mask) * calculateLowlandIntensityBilinear(in.vCornerIntensities, in.vCellUV);
    return out;
}

