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
    float2 vUVGrowth [[user(locn2)]];
    float4 spriteTrunkWarpQuad [[user(locn3)]];
    float4 spriteHarvestWarpQuad [[user(locn4)]];
    float4 spriteDistortionQuad [[user(locn5)]];
    float4 spriteAlphaWarpQuad [[user(locn6)]];
    float4 spriteColorQuad [[user(locn7)]];
    float progress [[user(locn8)]];
    uint vExtra [[user(locn9)]];
    float vColorGreyModifier [[user(locn10)]];
    float4 gl_Position [[position]];
};

struct main0_in
{
    float3 position [[attribute(0)]];
    float2 growthProgress [[attribute(1)]];
    float4 tint [[attribute(2)]];
    uint extraData [[attribute(3)]];
};

static inline __attribute__((always_inline))
float4 croppedToOriginalColorQuad(thread const float4& quad, thread const float4& spriteColorOriginalQuad, thread float4& spriteColorQuad)
{
    float2 colorOffset = spriteColorQuad.xy - spriteColorOriginalQuad.xy;
    float2 colorDeltaSize = spriteColorOriginalQuad.zw - spriteColorQuad.zw;
    return float4(quad.xy + (quad.zw * (colorOffset / spriteColorOriginalQuad.zw)), quad.zw - (quad.zw * (colorDeltaSize / spriteColorOriginalQuad.zw)));
}

vertex main0_out main0(main0_in in [[stage_in]], constant vsConstants& _68 [[buffer(0)]], texture2d<float> warpUVLookup [[texture(0)]], uint gl_VertexIndex [[vertex_id]])
{
    main0_out out = {};
    out.gl_Position = _68.projection * float4(in.position, 1.0);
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
    out.spriteTrunkWarpQuad = warpUVLookup.read(spvTexelBufferCoord((lookupIndex + 7)));
    out.spriteHarvestWarpQuad = warpUVLookup.read(spvTexelBufferCoord((lookupIndex + 8)));
    float4 spriteColorOriginalQuad = warpUVLookup.read(spvTexelBufferCoord(((lookupIndex + 1) + colorOffset)));
    float4 spriteGrowthWarpQuad = warpUVLookup.read(spvTexelBufferCoord((lookupIndex + 6)));
    float4 param = spriteGrowthWarpQuad;
    float4 param_1 = spriteColorOriginalQuad;
    spriteGrowthWarpQuad = croppedToOriginalColorQuad(param, param_1, out.spriteColorQuad);
    out.vUVGrowth = spriteGrowthWarpQuad.xy + (out.vUVSprite * spriteGrowthWarpQuad.zw);
    float4 param_2 = warpUVLookup.read(spvTexelBufferCoord((lookupIndex + 13)));
    float4 param_3 = spriteColorOriginalQuad;
    out.spriteDistortionQuad = croppedToOriginalColorQuad(param_2, param_3, out.spriteColorQuad);
    out.vColorGreyModifier = 1.0 - (float((in.extraData >> uint(12)) & 15u) / 15.0);
    out.vUVSprite.y = 1.0 - out.vUVSprite.y;
    return out;
}

