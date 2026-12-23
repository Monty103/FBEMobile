#pragma clang diagnostic ignored "-Wunused-variable"
#pragma clang diagnostic ignored "-Wunused-const-variable"
#pragma clang diagnostic ignored "-Wmissing-prototypes"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

struct fsConstants
{
    float2 invLeafTexSize;
    float2 strength;
    float2 distort;
    float2 speed;
    float time;
    float inverseExpectedUVDerivative;
    uint debug;
};

struct main0_out
{
    float4 fragColor [[color(0)]];
    float4 lightColor [[color(1)]];
};

struct main0_in
{
    float4 vTint [[user(locn0)]];
    float2 vUVSprite [[user(locn1)]];
    float2 vUVGrowth [[user(locn2)]];
    float4 spriteTrunkWarpQuad [[user(locn3), flat]];
    float4 spriteHarvestWarpQuad [[user(locn4), flat]];
    float4 spriteDistortionQuad [[user(locn5), flat]];
    float4 spriteAlphaWarpQuad [[user(locn6), flat]];
    float4 spriteColorQuad [[user(locn7), flat]];
    float progress [[user(locn8), flat]];
    uint vExtra [[user(locn9)]];
    float vColorGreyModifier [[user(locn10), flat]];
};

static inline __attribute__((always_inline))
float reframeCurve(thread const float& curveValue)
{
    return 1.0 - fast::clamp((1.0 - curveValue) * 1.11099994182586669921875, 0.0, 1.0);
}

static inline __attribute__((always_inline))
float2 verticallyFlipUV(thread const float2& uv)
{
    return float2(uv.x, 1.0 - uv.y);
}

static inline __attribute__((always_inline))
float2 mapUVToRegion(thread const float2& normalizedUV, thread const float4& region)
{
    return region.xy + (normalizedUV * region.zw);
}

static inline __attribute__((always_inline))
float2 distortLocalUV(thread const float2& localUV, thread const float2& offset, thread const int2& atlasSizePixels, constant fsConstants& _213, thread float4& vTint)
{
    float localTime = _213.time + (((vTint.x + vTint.y) + vTint.z) * 5.0);
    float2 distortion = float2(offset.x * sin((offset.y * _213.distort.x) + (localTime * _213.speed.x)), offset.x * cos((offset.y * _213.distort.y) + (localTime * _213.speed.y)));
    float2 localPixelXY = localUV * float2(atlasSizePixels);
    distortion *= (dfdx(localPixelXY.x) * _213.inverseExpectedUVDerivative);
    return (floor(localPixelXY) + (distortion * _213.strength)) * _213.invLeafTexSize;
}

static inline __attribute__((always_inline))
float4 YCoCgToRGB(thread const float4& ycocg, thread const float& alpha)
{
    float Y = ycocg.w;
    float scale = 1.0 / ((31.875 * ycocg.z) + 1.0);
    float Co = (ycocg.x - 0.501960813999176025390625) * scale;
    float Cg = (ycocg.y - 0.501960813999176025390625) * scale;
    float R = (Y + Co) - Cg;
    float G = Y + Cg;
    float B = (Y - Co) - Cg;
    return float4(R, G, B, alpha);
}

static inline __attribute__((always_inline))
float4 warpGrowingPlantAlpha(thread float4& color, texture2d<float> texAlpha, sampler texAlphaSmplr, thread const float2& normalizedUV, thread const float& growthProgress, thread float4& spriteAlphaWarpQuad)
{
    float2 param = normalizedUV;
    float4 param_1 = spriteAlphaWarpQuad;
    float alphaWarp = texAlpha.sample(texAlphaSmplr, mapUVToRegion(param, param_1)).x;
    float oldAlpha = color.w;
    color.w = fast::max(oldAlpha - fast::clamp(100.0 * (growthProgress - alphaWarp), 0.0, 1.0), 0.0);
    float _195 = color.w;
    float4 _198 = color;
    float3 _200 = _198.xyz * (_195 / oldAlpha);
    color.x = _200.x;
    color.y = _200.y;
    color.z = _200.z;
    return color;
}

static inline __attribute__((always_inline))
float4 getLightColor(thread const float4& color, thread const uint& extra)
{
    float4 _116;
    if ((extra & 48u) != 0u)
    {
        _116 = float4(color.xyz, 0.0);
    }
    else
    {
        _116 = float4(0.0, 0.0, 0.0, color.w);
    }
    return _116;
}

static inline __attribute__((always_inline))
float4 getFragColor(thread const float4& color, thread const uint& extra)
{
    return select(color, float4(0.0), bool4((extra & 16u) != 0u));
}

fragment main0_out main0(main0_in in [[stage_in]], constant fsConstants& _213 [[buffer(0)]], texture2d<float> tex [[texture(0)]], texture2d<float> texAlpha [[texture(1)]], texture2d<float> texWarpGrowth [[texture(2)]], texture2d<float> texWarpTrunk [[texture(3)]], texture2d<float> texWarpHarvest [[texture(5)]], texture2d<float> texAlphaTrunk [[texture(6)]], texture2d<float> texAlphaHarvest [[texture(8)]], texture2d<float> texDistortion [[texture(9)]], sampler texSmplr [[sampler(0)]], sampler texAlphaSmplr [[sampler(1)]], sampler texWarpGrowthSmplr [[sampler(2)]], sampler texWarpTrunkSmplr [[sampler(3)]], sampler texWarpHarvestSmplr [[sampler(5)]], sampler texAlphaTrunkSmplr [[sampler(6)]], sampler texAlphaHarvestSmplr [[sampler(8)]], sampler texDistortionSmplr [[sampler(9)]])
{
    main0_out out = {};
    uint warpedPart = (in.vExtra >> uint(8)) & 3u;
    float progressCurveRG = 2.0 * powr(in.progress, 2.5468719005584716796875);
    float progressCurveB = powr(in.progress, 4.061870098114013671875);
    float2 growthWarp = texWarpGrowth.sample(texWarpGrowthSmplr, in.vUVGrowth).xy;
    float param = progressCurveRG;
    float2 growthWarpLinear = float2((growthWarp.x - 0.5) * reframeCurve(param), 0.0);
    float param_1 = progressCurveB;
    float2 growthWarpQuadratic = ((in.vUVSprite - float2(0.300000011920928955078125, 0.20000000298023223876953125)) * powr(growthWarp.y * reframeCurve(param_1), 2.0)) * 1000.0;
    float2 trunkWarpUV = fast::clamp((growthWarpLinear + growthWarpQuadratic) + in.vUVSprite, float2(0.0), float2(1.0));
    float2 param_2 = trunkWarpUV;
    float2 param_3 = verticallyFlipUV(param_2);
    float4 param_4 = in.spriteTrunkWarpQuad;
    float2 trunkWarp = texWarpTrunk.sample(texWarpTrunkSmplr, mapUVToRegion(param_3, param_4)).xy;
    float2 trunkWarpLinear = (trunkWarp - float2(0.5)) * progressCurveRG;
    float2 trunkUV = fast::clamp((trunkWarpLinear + growthWarpQuadratic) + trunkWarpUV, float2(0.0), float2(1.0));
    float2 normalizedUV;
    if (warpedPart == 1u)
    {
        float2 param_5 = trunkUV;
        float2 param_6 = verticallyFlipUV(param_5);
        float4 param_7 = in.spriteHarvestWarpQuad;
        float2 harvestWarp = texWarpHarvest.sample(texWarpHarvestSmplr, mapUVToRegion(param_6, param_7)).xy;
        float2 harvestWarpLinear = (harvestWarp - float2(0.5)) * progressCurveRG;
        float2 harvestUV = fast::clamp(trunkUV + harvestWarpLinear, float2(0.0), float2(1.0));
        float2 param_8 = harvestUV;
        normalizedUV = verticallyFlipUV(param_8);
    }
    else
    {
        float2 param_9 = trunkUV;
        normalizedUV = verticallyFlipUV(param_9);
    }
    float2 param_10 = normalizedUV;
    float4 param_11 = in.spriteColorQuad;
    float2 colorUV = mapUVToRegion(param_10, param_11);
    if (warpedPart == 1u)
    {
        int2 texSize = int2(tex.get_width(), tex.get_height());
        float2 param_12 = normalizedUV;
        float4 param_13 = in.spriteDistortionQuad;
        float4 offset = texDistortion.sample(texDistortionSmplr, mapUVToRegion(param_12, param_13));
        float2 param_14 = colorUV;
        float2 param_15 = offset.xy;
        int2 param_16 = texSize;
        colorUV = distortLocalUV(param_14, param_15, param_16, _213, in.vTint);
    }
    float4 param_17 = tex.sample(texSmplr, colorUV);
    float param_18 = texAlpha.sample(texAlphaSmplr, colorUV).x;
    float4 sampledPixel = YCoCgToRGB(param_17, param_18);
    if (sampledPixel.w < 0.100000001490116119384765625)
    {
        discard_fragment();
    }
    else
    {
        if (warpedPart == 1u)
        {
            float4 param_19 = sampledPixel;
            float2 param_20 = normalizedUV;
            float param_21 = in.progress;
            float4 _488 = warpGrowingPlantAlpha(param_19, texAlphaHarvest, texAlphaHarvestSmplr, param_20, param_21, in.spriteAlphaWarpQuad);
            out.fragColor = _488;
            float grayscale = ((out.fragColor.x + out.fragColor.y) + out.fragColor.z) / 4.0;
            float4 _503 = out.fragColor;
            float3 _508 = mix(float3(grayscale), _503.xyz, float3(in.vColorGreyModifier));
            out.fragColor.x = _508.x;
            out.fragColor.y = _508.y;
            out.fragColor.z = _508.z;
        }
        else
        {
            float4 param_22 = sampledPixel;
            float2 param_23 = normalizedUV;
            float param_24 = in.progress;
            float4 _523 = warpGrowingPlantAlpha(param_22, texAlphaTrunk, texAlphaTrunkSmplr, param_23, param_24, in.spriteAlphaWarpQuad);
            out.fragColor = _523;
        }
    }
    out.fragColor *= in.vTint;
    float4 param_25 = out.fragColor;
    uint param_26 = in.vExtra;
    out.lightColor = getLightColor(param_25, param_26);
    float4 param_27 = out.fragColor;
    uint param_28 = in.vExtra;
    out.fragColor = getFragColor(param_27, param_28);
    return out;
}

