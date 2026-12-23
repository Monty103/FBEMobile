#pragma clang diagnostic ignored "-Wunused-variable"
#pragma clang diagnostic ignored "-Wunused-const-variable"
#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

struct vsConstants
{
    float4x4 projection;
    float2 backgroundOffset;
    float zoom;
    float size;
};

struct main0_out
{
    float2 uv [[user(locn0)]];
    float4 gl_Position [[position]];
};

vertex main0_out main0(constant vsConstants& _53 [[buffer(0)]], uint gl_VertexIndex [[vertex_id]])
{
    main0_out out = {};
    uint vertexID = uint(int(gl_VertexIndex)) % 4u;
    uint i = vertexID / 2u;
    uint j = vertexID % 2u;
    out.uv = float2(float(j), float(i));
    float2 corner = (out.uv * float2(2.0, -2.0)) + float2(-1.0, 1.0);
    out.gl_Position = _53.projection * float4((_53.backgroundOffset + (corner * _53.size)) * _53.zoom, 0.0, 1.0);
    return out;
}

