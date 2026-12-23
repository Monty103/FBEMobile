#version 330

layout(std140) uniform vsConstants
{
    mat4 projection;
    float scale;
} _63;

uniform samplerBuffer lookupTable;

layout(location = 0) in vec2 pos;
layout(location = 3) in uint extraData;
out vec2 vDiffuseUV;

void main()
{
    vec2 position = pos;
    int lookupOffset = int(extraData) * 4;
    uint vertexID = uint(gl_VertexID) % 4u;
    vec2 vertexMultiplier = vec2(float(vertexID / 2u), float(vertexID % 2u));
    vec4 diffuse = texelFetch(lookupTable, lookupOffset);
    vec4 shadow = texelFetch(lookupTable, lookupOffset + 3);
    position += ((shadow.xy * _63.scale) * 32.0);
    gl_Position = _63.projection * vec4(position, 0.0, 1.0);
    vDiffuseUV = diffuse.xy + (vertexMultiplier * diffuse.zw);
}

