cbuffer vsConstants : register(b0)
{
    row_major float4x4 _53_projection : packoffset(c0);
    float2 _53_backgroundOffset : packoffset(c4);
    float _53_zoom : packoffset(c4.z);
    float _53_size : packoffset(c4.w);
};


static float4 gl_Position;
static int gl_VertexIndex;
static float2 uv;

struct SPIRV_Cross_Input
{
    uint gl_VertexIndex : SV_VertexID;
};

struct SPIRV_Cross_Output
{
    float2 uv : TEXCOORD0;
    float4 gl_Position : SV_Position;
};

void vert_main()
{
    uint vertexID = uint(gl_VertexIndex) % 4u;
    uint i = vertexID / 2u;
    uint j = vertexID % 2u;
    uv = float2(float(j), float(i));
    float2 corner = (uv * float2(2.0f, -2.0f)) + float2(-1.0f, 1.0f);
    gl_Position = mul(float4((_53_backgroundOffset + (corner * _53_size)) * _53_zoom, 0.0f, 1.0f), _53_projection);
}

SPIRV_Cross_Output main(SPIRV_Cross_Input stage_input)
{
    gl_VertexIndex = int(stage_input.gl_VertexIndex);
    vert_main();
    SPIRV_Cross_Output stage_output;
    stage_output.gl_Position = gl_Position;
    stage_output.uv = uv;
    return stage_output;
}
