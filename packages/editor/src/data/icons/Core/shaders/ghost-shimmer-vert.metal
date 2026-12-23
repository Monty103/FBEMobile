#pragma clang diagnostic ignored "-Wunused-variable"
#pragma clang diagnostic ignored "-Wunused-const-variable"
#pragma clang diagnostic ignored "-Wmissing-prototypes"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

// Implementation of the GLSL mod() function, which is slightly different than Metal fmod()
template<typename Tx, typename Ty>
inline Tx mod(Tx x, Ty y)
{
    return x - y * floor(x / y);
}

struct vsConstants
{
    float4x4 projection;
};

struct main0_out
{
    float2 vUV [[user(locn0)]];
    float2 vRawUV [[user(locn1)]];
    float4 vTint [[user(locn2)]];
    float2 vPosWorld [[user(locn3)]];
    uint vExtra [[user(locn4)]];
    float4 gl_Position [[position]];
};

struct main0_in
{
    float3 position [[attribute(0)]];
    float2 uv [[attribute(1)]];
    float4 tint [[attribute(2)]];
    uint extra [[attribute(3)]];
};

vertex main0_out main0(main0_in in [[stage_in]], constant vsConstants& _19 [[buffer(0)]], uint gl_VertexIndex [[vertex_id]])
{
    main0_out out = {};
    out.gl_Position = _19.projection * float4(in.position, 1.0);
    out.vUV = in.uv;
    out.vRawUV = float2(float(mod(float(int(gl_VertexIndex)), 4.0) > 1.0), mod(float(int(gl_VertexIndex)), 2.0));
    out.vTint = in.tint;
    out.vExtra = in.extra;
    uint worldYSign = (in.extra >> 31u) & 1u;
    uint worldYNum = (in.extra >> 16u) & 32767u;
    float _83;
    if (worldYSign > 0u)
    {
        _83 = -float(worldYNum ^ 32767u);
    }
    else
    {
        _83 = float(worldYNum);
    }
    float worldY = _83;
    out.vPosWorld = float2(in.position.y, worldY);
    return out;
}

