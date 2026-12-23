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
    float2 vUVTexture [[user(locn1)]];
    float2 vUVDistortion [[user(locn2)]];
    uint vExtra [[user(locn3)]];
    float vColorGreyModifier [[user(locn4), flat]];
};

static inline __attribute__((always_inline))
float2 distortLocalUV(thread const float2& localUV, thread const float2& offset, thread const int2& atlasSizePixels, constant fsConstants& _125, thread float4& vTint)
{
    float localTime = _125.time + (((vTint.x + vTint.y) + vTint.z) * 5.0);
    float2 distortion = float2(offset.x * sin((offset.y * _125.distort.x) + (localTime * _125.speed.x)), offset.x * cos((offset.y * _125.distort.y) + (localTime * _125.speed.y)));
    float2 localPixelXY = localUV * float2(atlasSizePixels);
    distortion *= (dfdx(localPixelXY.x) * _125.inverseExpectedUVDerivative);
    return (floor(localPixelXY) + (distortion * _125.strength)) * _125.invLeafTexSize;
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
float4 getLightColor(thread const float4& color, thread const uint& extra)
{
    float4 _93;
    if ((extra & 48u) != 0u)
    {
        _93 = float4(color.xyz, 0.0);
    }
    else
    {
        _93 = float4(0.0, 0.0, 0.0, color.w);
    }
    return _93;
}

static inline __attribute__((always_inline))
float4 getFragColor(thread const float4& color, thread const uint& extra)
{
    return select(color, float4(0.0), bool4((extra & 16u) != 0u));
}

fragment main0_out main0(main0_in in [[stage_in]], constant fsConstants& _125 [[buffer(0)]], texture2d<float> tex [[texture(0)]], texture2d<float> texAlpha [[texture(1)]], texture2d<float> texDistortion [[texture(2)]], sampler texSmplr [[sampler(0)]], sampler texAlphaSmplr [[sampler(1)]], sampler texDistortionSmplr [[sampler(2)]])
{
    main0_out out = {};
    float2 localUV = in.vUVTexture;
    float2 distortion = float2(0.0);
    if (any(in.vUVDistortion != float2(-1.0)))
    {
        float2 param = localUV;
        float2 param_1 = texDistortion.sample(texDistortionSmplr, in.vUVDistortion).xy;
        int2 param_2 = int2(tex.get_width(), tex.get_height());
        localUV = distortLocalUV(param, param_1, param_2, _125, in.vTint);
    }
    else
    {
        localUV = floor(localUV * float2(int2(tex.get_width(), tex.get_height()))) * _125.invLeafTexSize;
    }
    float2 dUVdx = dfdx(localUV);
    float2 dUVdy = dfdy(localUV);
    float alpha = texAlpha.sample(texAlphaSmplr, localUV, gradient2d(dUVdx, dUVdy)).x;
    if (alpha <= 0.0)
    {
        discard_fragment();
    }
    else
    {
        float4 yCoCg = tex.sample(texSmplr, localUV, gradient2d(dUVdx, dUVdy));
        float4 param_3 = yCoCg;
        float param_4 = alpha;
        out.fragColor = YCoCgToRGB(param_3, param_4);
        float3 grayscale = ((out.fragColor.xxx + out.fragColor.yyy) + out.fragColor.zzz) / float3(4.0);
        float4 _296 = out.fragColor;
        float3 _301 = mix(grayscale, _296.xyz, float3(in.vColorGreyModifier));
        out.fragColor.x = _301.x;
        out.fragColor.y = _301.y;
        out.fragColor.z = _301.z;
        out.fragColor *= in.vTint;
    }
    float4 param_5 = out.fragColor;
    uint param_6 = in.vExtra;
    out.lightColor = getLightColor(param_5, param_6);
    float4 param_7 = out.fragColor;
    uint param_8 = in.vExtra;
    out.fragColor = getFragColor(param_7, param_8);
    return out;
}

