cbuffer vsConstants : register(b0)
{
    row_major float4x4 _19_projection : packoffset(c0);
};

Buffer<float4> warpUVLookup : register(t0);

static float4 gl_Position;
static int gl_VertexIndex;
static float3 position;
static float4 vTint;
static float4 tint;
static uint vExtra;
static uint extraData;
static float progress;
static float2 growthProgress;
static float2 vUVSprite;
static float4 spriteColorQuad;
static float4 spriteAlphaWarpQuad;
static float2 vUVShadow;

struct SPIRV_Cross_Input
{
    float3 position : TEXCOORD0;
    float2 growthProgress : TEXCOORD1;
    float4 tint : TEXCOORD2;
    uint extraData : TEXCOORD3;
    uint gl_VertexIndex : SV_VertexID;
};

struct SPIRV_Cross_Output
{
    float4 vTint : TEXCOORD0;
    float2 vUVSprite : TEXCOORD1;
    float2 vUVShadow : TEXCOORD2;
    nointerpolation float4 spriteAlphaWarpQuad : TEXCOORD6;
    nointerpolation float4 spriteColorQuad : TEXCOORD7;
    nointerpolation float progress : TEXCOORD8;
    nointerpolation uint vExtra : TEXCOORD9;
    float4 gl_Position : SV_Position;
};

void vert_main()
{
    gl_Position = mul(float4(position, 1.0f), _19_projection);
    vTint = tint;
    vExtra = extraData & 1023u;
    progress = growthProgress.x;
    uint vertexID = uint(gl_VertexIndex) % 4u;
    uint i = vertexID / 2u;
    uint j = vertexID % 2u;
    vUVSprite = float2(float(i), float(j));
    int lookupIndex = (int(extraData >> uint(16)) - 1) * 14;
    uint renderedPart = (extraData >> 8u) & 3u;
    int colorOffset = int(renderedPart << uint(1));
    int alphaOffset = int(renderedPart);
    spriteColorQuad = warpUVLookup.Load((lookupIndex + 0) + colorOffset);
    spriteAlphaWarpQuad = warpUVLookup.Load((lookupIndex + 10) + alphaOffset);
    float4 spriteShadowWarpQuad = warpUVLookup.Load(lookupIndex + 9);
    vUVShadow = spriteShadowWarpQuad.xy + (vUVSprite * spriteShadowWarpQuad.zw);
    vUVSprite.y = 1.0f - vUVSprite.y;
}

SPIRV_Cross_Output main(SPIRV_Cross_Input stage_input)
{
    gl_VertexIndex = int(stage_input.gl_VertexIndex);
    position = stage_input.position;
    tint = stage_input.tint;
    extraData = stage_input.extraData;
    growthProgress = stage_input.growthProgress;
    vert_main();
    SPIRV_Cross_Output stage_output;
    stage_output.gl_Position = gl_Position;
    stage_output.vTint = vTint;
    stage_output.vExtra = vExtra;
    stage_output.progress = progress;
    stage_output.vUVSprite = vUVSprite;
    stage_output.spriteColorQuad = spriteColorQuad;
    stage_output.spriteAlphaWarpQuad = spriteAlphaWarpQuad;
    stage_output.vUVShadow = vUVShadow;
    return stage_output;
}
