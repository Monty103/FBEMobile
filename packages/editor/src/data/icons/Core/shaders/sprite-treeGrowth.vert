#version 330

layout(std140) uniform vsConstants
{
    mat4 projection;
} _68;

uniform samplerBuffer warpUVLookup;

flat out vec4 spriteColorQuad;
layout(location = 0) in vec3 position;
out vec4 vTint;
layout(location = 2) in vec4 tint;
flat out uint vExtra;
layout(location = 3) in uint extraData;
flat out float progress;
layout(location = 1) in vec2 growthProgress;
out vec2 vUVSprite;
flat out vec4 spriteAlphaWarpQuad;
flat out vec4 spriteTrunkWarpQuad;
flat out vec4 spriteHarvestWarpQuad;
out vec2 vUVGrowth;
flat out vec4 spriteDistortionQuad;
flat out float vColorGreyModifier;

vec4 croppedToOriginalColorQuad(vec4 quad, vec4 spriteColorOriginalQuad)
{
    vec2 colorOffset = spriteColorQuad.xy - spriteColorOriginalQuad.xy;
    vec2 colorDeltaSize = spriteColorOriginalQuad.zw - spriteColorQuad.zw;
    return vec4(quad.xy + (quad.zw * (colorOffset / spriteColorOriginalQuad.zw)), quad.zw - (quad.zw * (colorDeltaSize / spriteColorOriginalQuad.zw)));
}

void main()
{
    gl_Position = _68.projection * vec4(position, 1.0);
    vTint = tint;
    vExtra = extraData & 1023u;
    progress = growthProgress.x;
    uint vertexID = uint(gl_VertexID) % 4u;
    uint i = vertexID / 2u;
    uint j = vertexID % 2u;
    vUVSprite = vec2(float(i), float(j));
    int lookupIndex = (int(extraData >> uint(16)) - 1) * 14;
    uint renderedPart = (extraData >> 8u) & 3u;
    int colorOffset = int(renderedPart << uint(1));
    int alphaOffset = int(renderedPart);
    spriteColorQuad = texelFetch(warpUVLookup, (lookupIndex + 0) + colorOffset);
    spriteAlphaWarpQuad = texelFetch(warpUVLookup, (lookupIndex + 10) + alphaOffset);
    spriteTrunkWarpQuad = texelFetch(warpUVLookup, lookupIndex + 7);
    spriteHarvestWarpQuad = texelFetch(warpUVLookup, lookupIndex + 8);
    vec4 spriteColorOriginalQuad = texelFetch(warpUVLookup, (lookupIndex + 1) + colorOffset);
    vec4 spriteGrowthWarpQuad = texelFetch(warpUVLookup, lookupIndex + 6);
    vec4 param = spriteGrowthWarpQuad;
    vec4 param_1 = spriteColorOriginalQuad;
    spriteGrowthWarpQuad = croppedToOriginalColorQuad(param, param_1);
    vUVGrowth = spriteGrowthWarpQuad.xy + (vUVSprite * spriteGrowthWarpQuad.zw);
    vec4 param_2 = texelFetch(warpUVLookup, lookupIndex + 13);
    vec4 param_3 = spriteColorOriginalQuad;
    spriteDistortionQuad = croppedToOriginalColorQuad(param_2, param_3);
    vColorGreyModifier = 1.0 - (float((extraData >> uint(12)) & 15u) / 15.0);
    vUVSprite.y = 1.0 - vUVSprite.y;
}

