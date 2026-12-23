#version 330

layout(std140) uniform vsConstants
{
    mat4 projection;
} _19;

layout(location = 0) in vec3 position;
out vec2 vUV;
layout(location = 1) in vec2 uv;
out vec2 vRawUV;
out vec4 vTint;
layout(location = 2) in vec4 tint;
flat out uint vExtra;
layout(location = 3) in uint extra;
out vec2 vPosWorld;

void main()
{
    gl_Position = _19.projection * vec4(position, 1.0);
    vUV = uv;
    vRawUV = vec2(float(mod(float(gl_VertexID), 4.0) > 1.0), mod(float(gl_VertexID), 2.0));
    vTint = tint;
    vExtra = extra;
    uint worldYSign = (extra >> 31u) & 1u;
    uint worldYNum = (extra >> 16u) & 32767u;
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
    vPosWorld = vec2(position.y, worldY);
}

