cbuffer vsConstants : register(b0)
{
    row_major float4x4 _19_projection : packoffset(c0);
};

Buffer<float4> warpUVLookup : register(t0);

static float4 gl_Position;
static int gl_VertexIndex;
static float3 position;
static float2 vUVTexture;
static float2 uvTexture;
static float4 vTint;
static float4 tint;
static uint2 uData;
static uint extraData;
static float progress;
static float4 spriteColorQuad;
static float4 spriteColorOriginalQuad;
static uint vExtra;
static float2 vUVWarp;
static float4 spriteWarpQuad;
static float4 fData;

struct SPIRV_Cross_Input
{
    float3 position : TEXCOORD0;
    float2 uvTexture : TEXCOORD1;
    float4 tint : TEXCOORD2;
    uint extraData : TEXCOORD3;
    uint2 uData : TEXCOORD4;
    float4 fData : TEXCOORD5;
    uint gl_VertexIndex : SV_VertexID;
};

struct SPIRV_Cross_Output
{
    float4 vTint : TEXCOORD0;
    float2 vUVTexture : TEXCOORD1;
    float2 vUVWarp : TEXCOORD2;
    nointerpolation float4 spriteColorQuad : TEXCOORD3;
    nointerpolation float4 spriteColorOriginalQuad : TEXCOORD4;
    nointerpolation float4 spriteWarpQuad : TEXCOORD5;
    nointerpolation float progress : TEXCOORD6;
    nointerpolation uint vExtra : TEXCOORD7;
    float4 gl_Position : SV_Position;
};

void vert_main()
{
    gl_Position = mul(float4(position, 1.0f), _19_projection);
    vUVTexture = uvTexture;
    vTint = tint;
    uint vertexID = uint(gl_VertexIndex) % 4u;
    uint i = vertexID / 2u;
    uint j = vertexID % 2u;
    float2 corner = float2(float(i), float(j));
    uint uvBaseLookupIndex = uData.x;
    uint uvWarpLookupIndex = uData.y;
    uint progress12 = (extraData >> 20u) & 4095u;
    progress = clamp(float(progress12) / 4095.0f, 0.0f, 1.0f);
    if (uvBaseLookupIndex != 0u)
    {
        spriteColorQuad = warpUVLookup.Load((int(uvBaseLookupIndex) - 1) * 2);
        spriteColorOriginalQuad = warpUVLookup.Load(((int(uvBaseLookupIndex) - 1) * 2) + 1);
    }
    else
    {
        spriteColorQuad = 0.0f.xxxx;
    }
    vExtra = extraData & 786687u;
    if (uvWarpLookupIndex != 0u)
    {
        vUVWarp = corner;
        spriteWarpQuad = warpUVLookup.Load((int(uvWarpLookupIndex) - 1) * 2);
    }
    else
    {
        vUVWarp = (-1.0f).xx;
        spriteWarpQuad = 0.0f.xxxx;
    }
}

SPIRV_Cross_Output main(SPIRV_Cross_Input stage_input)
{
    gl_VertexIndex = int(stage_input.gl_VertexIndex);
    position = stage_input.position;
    uvTexture = stage_input.uvTexture;
    tint = stage_input.tint;
    uData = stage_input.uData;
    extraData = stage_input.extraData;
    fData = stage_input.fData;
    vert_main();
    SPIRV_Cross_Output stage_output;
    stage_output.gl_Position = gl_Position;
    stage_output.vUVTexture = vUVTexture;
    stage_output.vTint = vTint;
    stage_output.progress = progress;
    stage_output.spriteColorQuad = spriteColorQuad;
    stage_output.spriteColorOriginalQuad = spriteColorOriginalQuad;
    stage_output.vExtra = vExtra;
    stage_output.vUVWarp = vUVWarp;
    stage_output.spriteWarpQuad = spriteWarpQuad;
    return stage_output;
}
