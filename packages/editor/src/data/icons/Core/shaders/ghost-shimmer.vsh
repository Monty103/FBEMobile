cbuffer vsConstants : register(b0)
{
    row_major float4x4 _19_projection : packoffset(c0);
};


static float4 gl_Position;
static int gl_VertexIndex;
static float3 position;
static float2 vUV;
static float2 uv;
static float2 vRawUV;
static float4 vTint;
static float4 tint;
static uint vExtra;
static uint extra;
static float2 vPosWorld;

struct SPIRV_Cross_Input
{
    float3 position : TEXCOORD0;
    float2 uv : TEXCOORD1;
    float4 tint : TEXCOORD2;
    uint extra : TEXCOORD3;
    uint gl_VertexIndex : SV_VertexID;
};

struct SPIRV_Cross_Output
{
    float2 vUV : TEXCOORD0;
    float2 vRawUV : TEXCOORD1;
    float4 vTint : TEXCOORD2;
    float2 vPosWorld : TEXCOORD3;
    nointerpolation uint vExtra : TEXCOORD4;
    float4 gl_Position : SV_Position;
};

float mod(float x, float y)
{
    return x - y * floor(x / y);
}

float2 mod(float2 x, float2 y)
{
    return x - y * floor(x / y);
}

float3 mod(float3 x, float3 y)
{
    return x - y * floor(x / y);
}

float4 mod(float4 x, float4 y)
{
    return x - y * floor(x / y);
}

void vert_main()
{
    gl_Position = mul(float4(position, 1.0f), _19_projection);
    vUV = uv;
    vRawUV = float2(float(mod(float(gl_VertexIndex), 4.0f) > 1.0f), mod(float(gl_VertexIndex), 2.0f));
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
    vPosWorld = float2(position.y, worldY);
}

SPIRV_Cross_Output main(SPIRV_Cross_Input stage_input)
{
    gl_VertexIndex = int(stage_input.gl_VertexIndex);
    position = stage_input.position;
    uv = stage_input.uv;
    tint = stage_input.tint;
    extra = stage_input.extra;
    vert_main();
    SPIRV_Cross_Output stage_output;
    stage_output.gl_Position = gl_Position;
    stage_output.vUV = vUV;
    stage_output.vRawUV = vRawUV;
    stage_output.vTint = vTint;
    stage_output.vExtra = vExtra;
    stage_output.vPosWorld = vPosWorld;
    return stage_output;
}
