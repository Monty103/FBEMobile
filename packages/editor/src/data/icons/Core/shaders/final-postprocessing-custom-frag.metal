#pragma clang diagnostic ignored "-Wunused-variable"
#pragma clang diagnostic ignored "-Wunused-const-variable"
#pragma clang diagnostic ignored "-Wmissing-prototypes"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

struct fsConstants
{
    float4x4 colorMatrix;
    float brightness;
    float contrast;
    float saturation;
    float factor;
    float summand;
};

struct main0_out
{
    float4 fragColor [[color(0)]];
};

struct main0_in
{
    float2 vUV [[user(locn0)]];
};

static inline __attribute__((always_inline))
float3x3 saturationMatrix(thread const float& saturation)
{
    float oneMinusSat = 1.0 - saturation;
    float3 red = float3(0.308600008487701416015625 * oneMinusSat);
    red.x += saturation;
    float3 green = float3(0.609399974346160888671875 * oneMinusSat);
    green.y += saturation;
    float3 blue = float3(0.08200000226497650146484375 * oneMinusSat);
    blue.z += saturation;
    return float3x3(float3(red), float3(green), float3(blue));
}

static inline __attribute__((always_inline))
void brightnessAdjust(thread float4& color, thread const float& b)
{
    float4 _84 = color;
    float3 _90 = powr(fast::max(float3(0.0), _84.xyz), float3(1.0 - b));
    color.x = _90.x;
    color.y = _90.y;
    color.z = _90.z;
}

static inline __attribute__((always_inline))
void contrastAdjust(thread float4& color, thread const float& c)
{
    float t = 0.5 - (c * 0.5);
    float4 _102 = color;
    float3 _108 = (_102.xyz * c) + float3(t);
    color.x = _108.x;
    color.y = _108.y;
    color.z = _108.z;
}

fragment main0_out main0(main0_in in [[stage_in]], constant fsConstants& _129 [[buffer(0)]], texture2d<float> source [[texture(0)]], sampler sourceSmplr [[sampler(0)]])
{
    main0_out out = {};
    float4 color = source.sample(sourceSmplr, in.vUV);
    float4 _135 = color;
    float3 _145 = fast::clamp(_129.colorMatrix * float4(_135.xyz, 1.0), float4(0.0), float4(1.0)).xyz;
    color.x = _145.x;
    color.y = _145.y;
    color.z = _145.z;
    if (_129.saturation != 1.0)
    {
        float param = _129.saturation;
        float4 _164 = color;
        float3 _166 = saturationMatrix(param) * _164.xyz;
        color.x = _166.x;
        color.y = _166.y;
        color.z = _166.z;
    }
    float4 param_1 = color;
    float param_2 = _129.brightness;
    brightnessAdjust(param_1, param_2);
    color = param_1;
    float4 param_3 = color;
    float param_4 = _129.contrast;
    contrastAdjust(param_3, param_4);
    color = param_3;
    out.fragColor = color;
    return out;
}

