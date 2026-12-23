#version 330

layout(std140) uniform vsConstants
{
    mat4 projection;
} _19;

uniform samplerBuffer warpUVLookup;

layout(location = 0) in vec3 position;
out vec2 vUVTexture;
layout(location = 1) in vec2 uvTexture;
out vec4 vTint;
layout(location = 2) in vec4 tint;
layout(location = 4) in uvec2 uData;
layout(location = 3) in uint extraData;
flat out float progress;
flat out vec4 spriteColorQuad;
flat out vec4 spriteColorOriginalQuad;
flat out uint vExtra;
out vec2 vUVWarp;
flat out vec4 spriteWarpQuad;
layout(location = 5) in vec4 fData;

void main()
{
    gl_Position = _19.projection * vec4(position, 1.0);
    vUVTexture = uvTexture;
    vTint = tint;
    uint vertexID = uint(gl_VertexID) % 4u;
    uint i = vertexID / 2u;
    uint j = vertexID % 2u;
    vec2 corner = vec2(float(i), float(j));
    uint uvBaseLookupIndex = uData.x;
    uint uvWarpLookupIndex = uData.y;
    uint progress12 = (extraData >> 20u) & 4095u;
    progress = clamp(float(progress12) / 4095.0, 0.0, 1.0);
    if (uvBaseLookupIndex != 0u)
    {
        spriteColorQuad = texelFetch(warpUVLookup, (int(uvBaseLookupIndex) - 1) * 2);
        spriteColorOriginalQuad = texelFetch(warpUVLookup, ((int(uvBaseLookupIndex) - 1) * 2) + 1);
    }
    else
    {
        spriteColorQuad = vec4(0.0);
    }
    vExtra = extraData & 786687u;
    if (uvWarpLookupIndex != 0u)
    {
        vUVWarp = corner;
        spriteWarpQuad = texelFetch(warpUVLookup, (int(uvWarpLookupIndex) - 1) * 2);
    }
    else
    {
        vUVWarp = vec2(-1.0);
        spriteWarpQuad = vec4(0.0);
    }
}

