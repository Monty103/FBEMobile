cbuffer vsConstants : register(b0)
{
    row_major float4x4 _63_projection : packoffset(c0);
    float _63_scale : packoffset(c4);
};

Buffer<float4> lookupTable : register(t0);

static float4 gl_Position;
static int gl_VertexIndex;
static float2 pos;
static uint extraData;
static float2 vDiffuseUV;

struct SPIRV_Cross_Input
{
    float2 pos : TEXCOORD0;
    uint extraData : TEXCOORD3;
    uint gl_VertexIndex : SV_VertexID;
};

struct SPIRV_Cross_Output
{
    float2 vDiffuseUV : TEXCOORD0;
    float4 gl_Position : SV_Position;
};

void vert_main()
{
    float2 position = pos;
    int lookupOffset = int(extraData) * 4;
    uint vertexID = uint(gl_VertexIndex) % 4u;
    float2 vertexMultiplier = float2(float(vertexID / 2u), float(vertexID % 2u));
    float4 diffuse = lookupTable.Load(lookupOffset);
    float4 shadow = lookupTable.Load(lookupOffset + 3);
    position += ((shadow.xy * _63_scale) * 32.0f);
    gl_Position = mul(float4(position, 0.0f, 1.0f), _63_projection);
    vDiffuseUV = diffuse.xy + (vertexMultiplier * diffuse.zw);
}

SPIRV_Cross_Output main(SPIRV_Cross_Input stage_input)
{
    gl_VertexIndex = int(stage_input.gl_VertexIndex);
    pos = stage_input.pos;
    extraData = stage_input.extraData;
    vert_main();
    SPIRV_Cross_Output stage_output;
    stage_output.gl_Position = gl_Position;
    stage_output.vDiffuseUV = vDiffuseUV;
    return stage_output;
}
