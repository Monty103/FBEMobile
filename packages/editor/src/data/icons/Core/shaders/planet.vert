#version 330

layout(std140) uniform vsConstants
{
    mat4 projection;
    vec2 backgroundOffset;
    float zoom;
    float size;
} _53;

out vec2 uv;

void main()
{
    uint vertexID = uint(gl_VertexID) % 4u;
    uint i = vertexID / 2u;
    uint j = vertexID % 2u;
    uv = vec2(float(j), float(i));
    vec2 corner = (uv * vec2(2.0, -2.0)) + vec2(-1.0, 1.0);
    gl_Position = _53.projection * vec4((_53.backgroundOffset + (corner * _53.size)) * _53.zoom, 0.0, 1.0);
}

