#pragma clang diagnostic ignored "-Wunused-variable"
#pragma clang diagnostic ignored "-Wunused-const-variable"
#pragma clang diagnostic ignored "-Wmissing-prototypes"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

struct main0_out
{
    float4 fragColor [[color(0)]];
};

struct main0_in
{
    float4 vTint [[user(locn0)]];
    float2 vUVTexture [[user(locn1)]];
    float2 vUVWarp [[user(locn2)]];
    float4 spriteColorQuad [[user(locn3), flat]];
    float4 spriteColorOriginalQuad [[user(locn4), flat]];
    float4 spriteWarpQuad [[user(locn5), flat]];
    float progress [[user(locn6), flat]];
    uint vExtra [[user(locn7)]];
};

static inline __attribute__((always_inline))
float curveRedGreen(thread const float& x)
{
    return powr(x, 2.5468719005584716796875);
}

static inline __attribute__((always_inline))
float curveBlue(thread const float& x)
{
    return powr(x, 4.061870098114013671875);
}

static inline __attribute__((always_inline))
bool isShadow(thread uint& vExtra)
{
    return (vExtra & 262144u) != 0u;
}

static inline __attribute__((always_inline))
float2 croppedToOriginal(thread const float2& uv, thread float4& spriteColorQuad, thread float4& spriteColorOriginalQuad)
{
    float2 projectedUV = (uv * spriteColorQuad.zw) + spriteColorQuad.xy;
    return (projectedUV - spriteColorOriginalQuad.xy) / spriteColorOriginalQuad.zw;
}

static inline __attribute__((always_inline))
float2 getWarpUV(thread const int& slice, thread const float2& uv, thread float4& spriteColorQuad, thread float4& spriteColorOriginalQuad, thread float4& spriteWarpQuad)
{
    float2 param = uv;
    return spriteWarpQuad.xy + (spriteWarpQuad.zw * ((croppedToOriginal(param, spriteColorQuad, spriteColorOriginalQuad) * float2(0.25, 1.0)) + float2(0.25 * float(slice), 0.0)));
}

static inline __attribute__((always_inline))
float2 verticallyFlipUV(thread float2& uv)
{
    uv.y = 1.0 - uv.y;
    return uv;
}

static inline __attribute__((always_inline))
float reframeMagnitude(thread const float& magnitude)
{
    return 1.0 - fast::clamp((1.0 - magnitude) * 1.11099994182586669921875, 0.0, 1.0);
}

static inline __attribute__((always_inline))
bool isHarvest(thread uint& vExtra)
{
    return (vExtra & 524288u) != 0u;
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
float applyAlpha(thread const float& baseAlpha, thread const float& alphaWarp, thread float& progress)
{
    float magnitude = 1.0 - progress;
    return fast::max(baseAlpha - fast::clamp(100.0 * (magnitude - alphaWarp), 0.0, 1.0), 0.0);
}

static inline __attribute__((always_inline))
float4 applySpriteFlags(thread float4& color, thread const float4& tint, thread const uint& extra, thread uint& vExtra)
{
    if ((vExtra & 4u) != 0u)
    {
        color = float4(color.www - color.xyz, color.w);
    }
    if ((vExtra & 2u) == 0u)
    {
        color *= tint;
    }
    else
    {
        float alpha = color.w * tint.w;
        float3 x = (color.xyz * tint.xyz) * 2.0;
        float3 y = float3(alpha) - (((float3(color.w) - color.xyz) * 2.0) * (float3(tint.w) - tint.xyz));
        float _184;
        if (color.x < (0.5 * color.w))
        {
            _184 = x.x;
        }
        else
        {
            _184 = y.x;
        }
        color.x = _184;
        float _200;
        if (color.y < (0.5 * color.w))
        {
            _200 = x.y;
        }
        else
        {
            _200 = y.y;
        }
        color.y = _200;
        float _216;
        if (color.z < (0.5 * color.w))
        {
            _216 = x.z;
        }
        else
        {
            _216 = y.z;
        }
        color.z = _216;
        color.w = alpha;
    }
    if ((extra & 1u) != 0u)
    {
        float4 _233 = color;
        float3 _240 = float3(dot(_233.xyz, float3(0.2989999949932098388671875, 0.58700001239776611328125, 0.114000000059604644775390625)));
        color.x = _240.x;
        color.y = _240.y;
        color.z = _240.z;
    }
    return color;
}

static inline __attribute__((always_inline))
float4 applySpriteFlags(thread const float4& color, thread uint& vExtra, thread float4& vTint)
{
    float4 param = color;
    float4 param_1 = vTint;
    uint param_2 = vExtra;
    float4 _258 = applySpriteFlags(param, param_1, param_2, vExtra);
    return _258;
}

fragment main0_out main0(main0_in in [[stage_in]], texture2d<float> tex1 [[texture(0)]], texture2d<float> tex2 [[texture(1)]], texture2d<float> texWarp [[texture(2)]], sampler tex1Smplr [[sampler(0)]], sampler tex2Smplr [[sampler(1)]], sampler texWarpSmplr [[sampler(2)]])
{
    main0_out out = {};
    float2 UVtextureWarped = in.vUVTexture - in.spriteWarpQuad.xy;
    if (any(in.vUVWarp != float2(-1.0)))
    {
        float param = 1.0 - in.progress;
        float progressCurveRG = curveRedGreen(param);
        float param_1 = 1.0 - in.progress;
        float progressCurveB = curveBlue(param_1);
        if (isShadow(in.vExtra))
        {
            int param_2 = 1;
            float2 param_3 = in.vUVWarp;
            float2 shadowWarpRG = texWarp.sample(texWarpSmplr, getWarpUV(param_2, param_3, in.spriteColorQuad, in.spriteColorOriginalQuad, in.spriteWarpQuad)).xy;
            float2 param_4 = in.vUVWarp;
            float2 _399 = verticallyFlipUV(param_4);
            float2 shadowUV = _399 + ((shadowWarpRG - float2(0.5)) * (2.0 * progressCurveRG));
            float2 clampedShadowUV = fast::clamp(shadowUV, float2(0.0), float2(1.0));
            float2 param_5 = clampedShadowUV;
            float2 _414 = verticallyFlipUV(param_5);
            UVtextureWarped = _414;
        }
        else
        {
            float2 param_6 = in.vUVWarp;
            float2 _419 = verticallyFlipUV(param_6);
            float2 uvWarpInvV = _419;
            int param_7 = 2;
            float2 param_8 = in.vUVWarp;
            float trunkWarpR = texWarp.sample(texWarpSmplr, getWarpUV(param_7, param_8, in.spriteColorQuad, in.spriteColorOriginalQuad, in.spriteWarpQuad)).z;
            float param_9 = 2.0 * progressCurveRG;
            float processedR = (trunkWarpR - 0.5) * reframeMagnitude(param_9);
            int param_10 = 0;
            float2 param_11 = in.vUVWarp;
            float trunkWarpB = texWarp.sample(texWarpSmplr, getWarpUV(param_10, param_11, in.spriteColorQuad, in.spriteColorOriginalQuad, in.spriteWarpQuad)).z;
            float param_12 = progressCurveB;
            float warpBlue = powr(trunkWarpB * reframeMagnitude(param_12), 2.0) * 1000.0;
            float2 processedB = ((float2(0.300000011920928955078125, 0.20000000298023223876953125) - uvWarpInvV) * warpBlue) * (-1.0);
            float2 trunkRGWarpUV = (float2(processedR, 0.0) + processedB) + uvWarpInvV;
            float2 clampedTrunkRGWarpUV = fast::clamp(trunkRGWarpUV, float2(0.0), float2(1.0));
            float2 param_13 = clampedTrunkRGWarpUV;
            float2 _480 = verticallyFlipUV(param_13);
            int param_14 = 0;
            float2 param_15 = _480;
            float2 trunkWarpRG = texWarp.sample(texWarpSmplr, getWarpUV(param_14, param_15, in.spriteColorQuad, in.spriteColorOriginalQuad, in.spriteWarpQuad)).xy;
            float2 processedRG = (trunkWarpRG - float2(0.5)) * (2.0 * progressCurveRG);
            float2 trunkUV = (processedRG + processedB) + clampedTrunkRGWarpUV;
            float2 clampedTrunkUV = fast::clamp(trunkUV, float2(0.0), float2(1.0));
            if (isHarvest(in.vExtra))
            {
                float2 param_16 = trunkUV;
                float2 _511 = verticallyFlipUV(param_16);
                int param_17 = 2;
                float2 param_18 = _511;
                float2 harvestWarpRG = texWarp.sample(texWarpSmplr, getWarpUV(param_17, param_18, in.spriteColorQuad, in.spriteColorOriginalQuad, in.spriteWarpQuad)).xy;
                float2 harvestUV = clampedTrunkUV + ((harvestWarpRG - float2(0.5)) * (2.0 * progressCurveRG));
                float2 clampedHarvestUV = fast::clamp(harvestUV, float2(0.0), float2(1.0));
                float2 param_19 = clampedHarvestUV;
                float2 _533 = verticallyFlipUV(param_19);
                UVtextureWarped = _533;
            }
            else
            {
                float2 param_20 = clampedTrunkUV;
                float2 _537 = verticallyFlipUV(param_20);
                UVtextureWarped = _537;
            }
        }
    }
    float2 expandedOffset = in.spriteColorQuad.xy;
    float2 expandedSize = in.spriteColorQuad.zw;
    float2 UVtexture = (UVtextureWarped * expandedSize) + expandedOffset;
    float4 color = tex1.sample(tex1Smplr, UVtexture);
    bool debug = (in.vExtra & 512u) != 0u;
    bool yCoCg = (in.vExtra & 256u) != 0u;
    if (yCoCg)
    {
        float4 param_21 = color;
        float param_22 = tex2.sample(tex2Smplr, UVtexture).x;
        color = YCoCgToRGB(param_21, param_22);
    }
    int param_23 = 3;
    float2 param_24 = UVtextureWarped;
    float2 warpedAlphaUV = getWarpUV(param_23, param_24, in.spriteColorQuad, in.spriteColorOriginalQuad, in.spriteWarpQuad);
    float4 alphaColor = texWarp.sample(texWarpSmplr, warpedAlphaUV);
    float alphaWarp = alphaColor.x;
    float param_25 = color.w;
    float param_26 = alphaWarp;
    color.w = applyAlpha(param_25, param_26, in.progress);
    float _599 = color.w;
    float4 _600 = color;
    float3 _602 = _600.xyz * _599;
    color.x = _602.x;
    color.y = _602.y;
    color.z = _602.z;
    float4 param_27 = color;
    color = applySpriteFlags(param_27, in.vExtra, in.vTint);
    out.fragColor = color;
    return out;
}

