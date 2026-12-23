#pragma clang diagnostic ignored "-Wunused-variable"
#pragma clang diagnostic ignored "-Wunused-const-variable"
#pragma clang diagnostic ignored "-Wmissing-prototypes"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

struct fsConstants
{
    float2 invShadowTexSize;
    float time;
    float inverseExpectedUVDerivativeTimesStrength;
};

struct main0_out
{
    float4 fragColor [[color(0)]];
};

struct main0_in
{
    float4 vTint [[user(locn0)]];
    float2 vUVSprite [[user(locn1)]];
    float2 vUVShadow [[user(locn2)]];
    float4 spriteAlphaWarpQuad [[user(locn6), flat]];
    float4 spriteColorQuad [[user(locn7), flat]];
    float progress [[user(locn8), flat]];
};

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
float hmix(thread const float& a, thread const float& b)
{
    return fract(sin((a * 12.98980045318603515625) + b) * 43758.546875);
}

static inline __attribute__((always_inline))
float hash3(thread const float& a, thread const float& b, thread const float& c)
{
    float param = a;
    float param_1 = b;
    float ab = hmix(param, param_1);
    float param_2 = a;
    float param_3 = c;
    float ac = hmix(param_2, param_3);
    float param_4 = b;
    float param_5 = c;
    float bc = hmix(param_4, param_5);
    float param_6 = ac;
    float param_7 = bc;
    float param_8 = ab;
    float param_9 = hmix(param_6, param_7);
    return hmix(param_8, param_9);
}

static inline __attribute__((always_inline))
float getNoise(thread const float2& p, thread const float& time)
{
    float param = p.x;
    float param_1 = p.y;
    float param_2 = time;
    return hash3(param, param_1, param_2);
}

static inline __attribute__((always_inline))
float4 warpGrowingPlantAlpha(thread float4& color, texture2d<float> texAlpha, sampler texAlphaSmplr, thread const float2& normalizedUV, thread const float& growthProgress, thread float4& spriteAlphaWarpQuad)
{
    float2 param = normalizedUV;
    float4 param_1 = spriteAlphaWarpQuad;
    float alphaWarp = texAlpha.sample(texAlphaSmplr, mapUVToRegion(param, param_1)).x;
    float oldAlpha = color.w;
    color.w = fast::max(oldAlpha - fast::clamp(100.0 * (growthProgress - alphaWarp), 0.0, 1.0), 0.0);
    float _146 = color.w;
    float4 _150 = color;
    float3 _152 = _150.xyz * (_146 / oldAlpha);
    color.x = _152.x;
    color.y = _152.y;
    color.z = _152.z;
    return color;
}

fragment main0_out main0(main0_in in [[stage_in]], constant fsConstants& _215 [[buffer(0)]], texture2d<float> tex [[texture(0)]], texture2d<float> texWarpShadow [[texture(4)]], texture2d<float> texAlphaShadow [[texture(7)]], sampler texSmplr [[sampler(0)]], sampler texWarpShadowSmplr [[sampler(4)]], sampler texAlphaShadowSmplr [[sampler(7)]])
{
    main0_out out = {};
    float2 shadowWarp = texWarpShadow.sample(texWarpShadowSmplr, in.vUVShadow).xy;
    float2 shadowWarpLinear = ((shadowWarp - float2(0.5)) * 2.0) * powr(in.progress, 2.5468719005584716796875);
    float2 param = fast::clamp(in.vUVSprite + shadowWarpLinear, float2(0.0), float2(1.0));
    float2 shadowUV = verticallyFlipUV(param);
    float2 param_1 = shadowUV;
    float4 param_2 = in.spriteColorQuad;
    float2 localUV = mapUVToRegion(param_1, param_2) * float2(int2(tex.get_width(), tex.get_height()));
    float2 param_3 = floor(localUV);
    float param_4 = floor(_215.time);
    float2 param_5 = floor(localUV.yx);
    float param_6 = floor(_215.time);
    float2 past = float2(getNoise(param_3, param_4), getNoise(param_5, param_6));
    float2 param_7 = floor(localUV);
    float param_8 = ceil(_215.time);
    float2 param_9 = floor(localUV.yx);
    float param_10 = ceil(_215.time);
    float2 next = float2(getNoise(param_7, param_8), getNoise(param_9, param_10));
    float2 offset = (mix(past, next, float2(fract(_215.time))) * 2.0) - float2(1.0);
    offset *= (dfdx(localUV.x) * _215.inverseExpectedUVDerivativeTimesStrength);
    float4 color = float4(0.0, 0.0, 0.0, tex.sample(texSmplr, ((localUV + offset) * _215.invShadowTexSize)).x);
    float4 param_11 = color;
    float2 param_12 = shadowUV;
    float param_13 = in.progress;
    float4 _292 = warpGrowingPlantAlpha(param_11, texAlphaShadow, texAlphaShadowSmplr, param_12, param_13, in.spriteAlphaWarpQuad);
    color = _292;
    out.fragColor = color * in.vTint;
    return out;
}

