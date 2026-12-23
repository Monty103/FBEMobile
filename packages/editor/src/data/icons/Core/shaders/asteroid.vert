#version 330

layout(std140) uniform vsConstants
{
    mat4 projection;
    float scale;
} _74;

uniform samplerBuffer lookupTable;

layout(location = 0) in vec2 pos;
layout(location = 3) in uint extraData;
out vec2 vDiffuseUV;
out vec2 vNormalUV;
out vec2 vRoughnessUV;
flat out float vAngle;
layout(location = 1) in float angle;
flat out float vOpacity;
layout(location = 2) in float opacity;

void main()
{
    vec2 position = pos;
    int lookupOffset = int(extraData) * 4;
    uint vertexID = uint(gl_VertexID) % 4u;
    vec2 vertexMultiplier = vec2(float(vertexID / 2u), float(vertexID % 2u));
    vec4 diffuse = texelFetch(lookupTable, lookupOffset);
    vec4 normal = texelFetch(lookupTable, lookupOffset + 1);
    vec4 roughness = texelFetch(lookupTable, lookupOffset + 2);
    gl_Position = _74.projection * vec4(position, 0.0, 1.0);
    vDiffuseUV = diffuse.xy + (vertexMultiplier * diffuse.zw);
    vNormalUV = normal.xy + (vertexMultiplier * normal.zw);
    vRoughnessUV = roughness.xy + (vertexMultiplier * roughness.zw);
    vAngle = angle;
    vOpacity = opacity;
}

