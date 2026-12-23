cbuffer vsConstants : register(b0)
{
    row_major float4x4 _74_projection : packoffset(c0);
    float _74_scale : packoffset(c4);
};

Buffer<float4> lookupTable : register(t0);

static float4 gl_Position;
static int gl_VertexIndex;
static float2 pos;
static uint extraData;
static float2 vDiffuseUV;
static float2 vNormalUV;
static float2 vRoughnessUV;
static float vAngle;
static float angle;
static float vOpacity;
static float opacity;

struct SPIRV_Cross_Input
{
    float2 pos : TEXCOORD0;
    float angle : TEXCOORD1;
    float opacity : TEXCOORD2;
    uint extraData : TEXCOORD3;
    uint gl_VertexIndex : SV_VertexID;
};

struct SPIRV_Cross_Output
{
    float2 vDiffuseUV : TEXCOORD0;
    float2 vNormalUV : TEXCOORD1;
    float2 vRoughnessUV : TEXCOORD2;
    nointerpolation float vAngle : TEXCOORD3;
    nointerpolation float vOpacity : TEXCOORD4;
    float4 gl_Position : SV_Position;
};

void vert_main()
{
    float2 position = pos;
    int lookupOffset = int(extraData) * 4;
    uint vertexID = uint(gl_VertexIndex) % 4u;
    float2 vertexMultiplier = float2(float(vertexID / 2u), float(vertexID % 2u));
    float4 diffuse = lookupTable.Load(lookupOffset);
    float4 normal = lookupTable.Load(lookupOffset + 1);
    float4 roughness = lookupTable.Load(lookupOffset + 2);
    gl_Position = mul(float4(position, 0.0f, 1.0f), _74_projection);
    vDiffuseUV = diffuse.xy + (vertexMultiplier * diffuse.zw);
    vNormalUV = normal.xy + (vertexMultiplier * normal.zw);
    vRoughnessUV = roughness.xy + (vertexMultiplier * roughness.zw);
    vAngle = angle;
    vOpacity = opacity;
}

SPIRV_Cross_Output main(SPIRV_Cross_Input stage_input)
{
    gl_VertexIndex = int(stage_input.gl_VertexIndex);
    pos = stage_input.pos;
    extraData = stage_input.extraData;
    angle = stage_input.angle;
    opacity = stage_input.opacity;
    vert_main();
    SPIRV_Cross_Output stage_output;
    stage_output.gl_Position = gl_Position;
    stage_output.vDiffuseUV = vDiffuseUV;
    stage_output.vNormalUV = vNormalUV;
    stage_output.vRoughnessUV = vRoughnessUV;
    stage_output.vAngle = vAngle;
    stage_output.vOpacity = vOpacity;
    return stage_output;
}
