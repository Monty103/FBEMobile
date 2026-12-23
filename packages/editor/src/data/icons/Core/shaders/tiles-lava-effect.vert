#version 330

layout(std140) uniform vsConstants
{
    mat4 projection;
} _206;

uniform samplerBuffer maskTexCoordTable;

out vec4 vColor;
layout(location = 3) in vec4 color;
out vec2 vUV;
layout(location = 1) in vec2 uv;
out vec4 maskUVs;
layout(location = 2) in uvec2 masks;
layout(location = 0) in vec2 position;

vec2 getMaskUV(samplerBuffer coordTable, vec2 corner, uint maskIndex)
{
    vec4 mask = texelFetch(coordTable, int(maskIndex));
    return mask.xy + (corner * mask.zw);
}

float decodeTimeScale(uint val)
{
    float magic = uintBitsToFloat(2004877312u);
    float f = uintBitsToFloat(((val >> uint(4)) & 1023u) << uint(18));
    return f * magic;
}

float decodeDistanceFieldVariation(uint val)
{
    return 87.5 + (float(val & 15u) * 0.78125);
}

vec4 getMaskUVs(samplerBuffer coordTable, uvec2 masks_1, uint flags)
{
    uint vertexID = uint(gl_VertexID) & 3u;
    uint i = vertexID / 2u;
    uint j = vertexID % 2u;
    vec2 corner = vec2(float(i), float(j));
    if ((flags & 128u) != 0u)
    {
        corner.y = float((flags >> 8u) & 15u) / float((flags >> 12u) & 15u);
    }
    vec2 param = corner;
    uint param_1 = masks_1.x;
    vec2 mask1 = getMaskUV(coordTable, param, param_1);
    uint _139;
    if (masks_1.y >= 32768u)
    {
        _139 = 0u;
    }
    else
    {
        _139 = masks_1.y;
    }
    vec2 param_2 = corner;
    uint param_3 = _139;
    vec2 mask2 = getMaskUV(coordTable, param_2, param_3);
    if (masks_1.y >= 32768u)
    {
        uint param_4 = masks_1.y;
        uint param_5 = masks_1.y;
        mask2 = vec2((-2.0) - decodeTimeScale(param_4), decodeDistanceFieldVariation(param_5));
    }
    return vec4(mask1, mask2);
}

vec4 getMaskUVs(samplerBuffer coordTable, uvec2 masks_1)
{
    uvec2 param = masks_1;
    uint param_1 = 0u;
    return getMaskUVs(coordTable, param, param_1);
}

void main()
{
    vColor = color;
    vUV = uv;
    uvec2 param = masks;
    maskUVs = getMaskUVs(maskTexCoordTable, param);
    gl_Position = _206.projection * vec4(position, 0.0, 1.0);
}

