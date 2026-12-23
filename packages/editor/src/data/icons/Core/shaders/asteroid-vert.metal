#pragma clang diagnostic ignored "-Wunused-variable"
#pragma clang diagnostic ignored "-Wunused-const-variable"
#pragma clang diagnostic ignored "-Wmissing-prototypes"

#include <metal_stdlib>
#include <simd/simd.h>

using namespace metal;

// Returns 2D texture coords corresponding to 1D texel buffer coords
static inline __attribute__((always_inline))
uint2 spvTexelBufferCoord(uint tc)
{
    return uint2(tc % 4096, tc / 4096);
}

struct vsConstants
{
    float4x4 projection;
    float scale;
};

struct main0_out
{
    float2 vDiffuseUV [[user(locn0)]];
    float2 vNormalUV [[user(locn1)]];
    float2 vRoughnessUV [[user(locn2)]];
    float vAngle [[user(locn3)]];
    float vOpacity [[user(locn4)]];
    float4 gl_Position [[position]];
};

struct main0_in
{
    float2 pos [[attribute(0)]];
    float angle [[attribute(1)]];
    float opacity [[attribute(2)]];
    uint extraData [[attribute(3)]];
};

vertex main0_out main0(main0_in in [[stage_in]], constant vsConstants& _74 [[buffer(0)]], texture2d<float> lookupTable [[texture(0)]], uint gl_VertexIndex [[vertex_id]])
{
    main0_out out = {};
    float2 position = in.pos;
    int lookupOffset = int(in.extraData) * 4;
    uint vertexID = uint(int(gl_VertexIndex)) % 4u;
    float2 vertexMultiplier = float2(float(vertexID / 2u), float(vertexID % 2u));
    float4 diffuse = lookupTable.read(spvTexelBufferCoord(lookupOffset));
    float4 normal = lookupTable.read(spvTexelBufferCoord((lookupOffset + 1)));
    float4 roughness = lookupTable.read(spvTexelBufferCoord((lookupOffset + 2)));
    out.gl_Position = _74.projection * float4(position, 0.0, 1.0);
    out.vDiffuseUV = diffuse.xy + (vertexMultiplier * diffuse.zw);
    out.vNormalUV = normal.xy + (vertexMultiplier * normal.zw);
    out.vRoughnessUV = roughness.xy + (vertexMultiplier * roughness.zw);
    out.vAngle = in.angle;
    out.vOpacity = in.opacity;
    return out;
}

