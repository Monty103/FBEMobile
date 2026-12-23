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
};

struct main0_out
{
    float4 vTint [[user(locn0)]];
    float2 vUVSprite [[user(locn1)]];
    float2 vUVShadow [[user(locn2)]];
    float4 spriteAlphaWarpQuad [[user(locn6)]];
    float4 spriteColorQuad [[user(locn7)]];
    float progress [[user(locn8)]];
    uint vExtra [[user(locn9)]];
    float4 gl_Position [[position]];
};

struct main0_in
{
    float3 position [[attribute(0)]];
    float2 growthProgress [[attribute(1)]];
    float4 tint [[attribute(2)]];
    uint extraData [[attribute(3)]];
};

vertex main0_out main0(main0_in in [[stage_in]], constant vsConstants& _19 [[buffer(0)]], texture2d<float> warpUVLookup [[texture(0)]], uint gl_VertexIndex [[vertex_id]])
{
    main0_out out = {};
    out.gl_Position = _19.projection * float4(in.position, 1.0);
    out.vTint = in.tint;
    out.vExtra = in.extraData & 1023u;
    out.progress = in.growthProgress.x;
    uint vertexID = uint(int(gl_VertexIndex)) % 4u;
    uint i = vertexID / 2u;
    uint j = vertexID % 2u;
    out.vUVSprite = float2(float(i), float(j));
    int lookupIndex = (int(in.extraData >> uint(16)) - 1) * 14;
    uint renderedPart = (in.extraData >> 8u) & 3u;
    int colorOffset = int(renderedPart << uint(1));
    int alphaOffset = int(renderedPart);
    out.spriteColorQuad = warpUVLookup.read(spvTexelBufferCoord(((lookupIndex + 0) + colorOffset)));
    out.spriteAlphaWarpQuad = warpUVLookup.read(spvTexelBufferCoord(((lookupIndex + 10) + alphaOffset)));
    float4 spriteShadowWarpQuad = warpUVLookup.read(spvTexelBufferCoord((lookupIndex + 9)));
    out.vUVShadow = spriteShadowWarpQuad.xy + (out.vUVSprite * spriteShadowWarpQuad.zw);
    out.vUVSprite.y = 1.0 - out.vUVSprite.y;
    return out;
}

