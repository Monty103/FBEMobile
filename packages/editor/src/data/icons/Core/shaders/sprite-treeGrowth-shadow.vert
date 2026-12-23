#version 330

layout(std140) uniform vsConstants
{
    mat4 projection;
} _19;

uniform samplerBuffer warpUVLookup;

layout(location = 0) in vec3 position;
out vec4 vTint;
layout(location = 2) in vec4 tint;
flat out uint vExtra;
layout(location = 3) in uint extraData;
flat out float progress;
layout(location = 1) in vec2 growthProgress;
out vec2 vUVSprite;
flat out vec4 spriteColorQuad;
flat out vec4 spriteAlphaWarpQuad;
out vec2 vUVShadow;

void main()
{
    gl_Position = _19.projection * vec4(position, 1.0);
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
    vec4 spriteShadowWarpQuad = texelFetch(warpUVLookup, lookupIndex + 9);
    vUVShadow = spriteShadowWarpQuad.xy + (vUVSprite * spriteShadowWarpQuad.zw);
    vUVSprite.y = 1.0 - vUVSprite.y;
}

