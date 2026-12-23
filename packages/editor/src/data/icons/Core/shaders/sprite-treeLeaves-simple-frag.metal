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
float2 distortLocalUV(thread const float2& localUV, thread const float2& offset, thread const int2& atlasSizePixels, constant fsConstants& _71, thread float4& vTint)
{
    float localTime = _71.time + (((vTint.x + vTint.y) + vTint.z) * 5.0);
    float2 distortion = float2(offset.x * sin((offset.y * _71.distort.x) + (localTime * _71.speed.x)), offset.x * cos((offset.y * _71.distort.y) + (localTime * _71.speed.y)));
    float2 localPixelXY = localUV * float2(atlasSizePixels);
    distortion *= (dfdx(localPixelXY.x) * _71.inverseExpectedUVDerivative);
    return (floor(localPixelXY) + (distortion * _71.strength)) * _71.invLeafTexSize;
}

static inline __attribute__((always_inline))
float4 getLightColor(thread const float4& color, thread const uint& extra)
{
    float4 _37;
    if ((extra & 48u) != 0u)
    {
        _37 = float4(color.xyz, 0.0);
    }
    else
    {
        _37 = float4(0.0, 0.0, 0.0, color.w);
    }
    return _37;
}

static inline __attribute__((always_inline))
float4 getFragColor(thread const float4& color, thread const uint& extra)
{
    return select(color, float4(0.0), bool4((extra & 16u) != 0u));
}

fragment main0_out main0(main0_in in [[stage_in]], constant fsConstants& _71 [[buffer(0)]], texture2d<float> tex [[texture(0)]], texture2d<float> texDistortion [[texture(2)]], sampler texSmplr [[sampler(0)]], sampler texDistortionSmplr [[sampler(2)]])
{
    main0_out out = {};
    float2 localUV = in.vUVTexture;
    float2 distortion = float2(0.0);
    if (any(in.vUVDistortion != float2(-1.0)))
    {
        float2 param = localUV;
        float2 param_1 = texDistortion.sample(texDistortionSmplr, in.vUVDistortion).xy;
        int2 param_2 = int2(tex.get_width(), tex.get_height());
        localUV = distortLocalUV(param, param_1, param_2, _71, in.vTint);
    }
    else
    {
        localUV = floor(localUV * float2(int2(tex.get_width(), tex.get_height()))) * _71.invLeafTexSize;
    }
    out.fragColor = tex.sample(texSmplr, localUV);
    float alpha = out.fragColor.w;
    if (alpha <= 0.0)
    {
        discard_fragment();
    }
    else
    {
        float3 grayscale = ((out.fragColor.xxx + out.fragColor.yyy) + out.fragColor.zzz) / float3(4.0);
        float4 _226 = out.fragColor;
        float3 _231 = mix(grayscale, _226.xyz, float3(in.vColorGreyModifier));
        out.fragColor.x = _231.x;
        out.fragColor.y = _231.y;
        out.fragColor.z = _231.z;
        out.fragColor *= in.vTint;
    }
    float4 param_3 = out.fragColor;
    uint param_4 = in.vExtra;
    out.lightColor = getLightColor(param_3, param_4);
    float4 param_5 = out.fragColor;
    uint param_6 = in.vExtra;
    out.fragColor = getFragColor(param_5, param_6);
    return out;
}

