cbuffer vsConstants : register(b0)
{
    row_major float4x4 _68_projection : packoffset(c0);
};

Buffer<float4> warpUVLookup : register(t0);

static float4 gl_Position;
static int gl_VertexIndex;
static float4 spriteColorQuad;
static float3 position;
static float4 vTint;
static float4 tint;
static uint vExtra;
static uint extraData;
static float progress;
static float2 growthProgress;
static float2 vUVSprite;
static float4 spriteAlphaWarpQuad;
static float4 spriteTrunkWarpQuad;
static float4 spriteHarvestWarpQuad;
static float2 vUVGrowth;
static float4 spriteDistortionQuad;
static float vColorGreyModifier;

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
    float2 vUVGrowth : TEXCOORD2;
    nointerpolation float4 spriteTrunkWarpQuad : TEXCOORD3;
    nointerpolation float4 spriteHarvestWarpQuad : TEXCOORD4;
    nointerpolation float4 spriteDistortionQuad : TEXCOORD5;
    nointerpolation float4 spriteAlphaWarpQuad : TEXCOORD6;
    nointerpolation float4 spriteColorQuad : TEXCOORD7;
    nointerpolation float progress : TEXCOORD8;
    nointerpolation uint vExtra : TEXCOORD9;
    nointerpolation float vColorGreyModifier : TEXCOORD10;
    float4 gl_Position : SV_Position;
};

float4 croppedToOriginalColorQuad(float4 quad, float4 spriteColorOriginalQuad)
{
    float2 colorOffset = spriteColorQuad.xy - spriteColorOriginalQuad.xy;
    float2 colorDeltaSize = spriteColorOriginalQuad.zw - spriteColorQuad.zw;
    return float4(quad.xy + (quad.zw * (colorOffset / spriteColorOriginalQuad.zw)), quad.zw - (quad.zw * (colorDeltaSize / spriteColorOriginalQuad.zw)));
}

void vert_main()
{
    gl_Position = mul(float4(position, 1.0f), _68_projection);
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
    spriteTrunkWarpQuad = warpUVLookup.Load(lookupIndex + 7);
    spriteHarvestWarpQuad = warpUVLookup.Load(lookupIndex + 8);
    float4 spriteColorOriginalQuad = warpUVLookup.Load((lookupIndex + 1) + colorOffset);
    float4 spriteGrowthWarpQuad = warpUVLookup.Load(lookupIndex + 6);
    float4 param = spriteGrowthWarpQuad;
    float4 param_1 = spriteColorOriginalQuad;
    spriteGrowthWarpQuad = croppedToOriginalColorQuad(param, param_1);
    vUVGrowth = spriteGrowthWarpQuad.xy + (vUVSprite * spriteGrowthWarpQuad.zw);
    float4 param_2 = warpUVLookup.Load(lookupIndex + 13);
    float4 param_3 = spriteColorOriginalQuad;
    spriteDistortionQuad = croppedToOriginalColorQuad(param_2, param_3);
    vColorGreyModifier = 1.0f - (float((extraData >> uint(12)) & 15u) / 15.0f);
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
    stage_output.spriteColorQuad = spriteColorQuad;
    stage_output.vTint = vTint;
    stage_output.vExtra = vExtra;
    stage_output.progress = progress;
    stage_output.vUVSprite = vUVSprite;
    stage_output.spriteAlphaWarpQuad = spriteAlphaWarpQuad;
    stage_output.spriteTrunkWarpQuad = spriteTrunkWarpQuad;
    stage_output.spriteHarvestWarpQuad = spriteHarvestWarpQuad;
    stage_output.vUVGrowth = vUVGrowth;
    stage_output.spriteDistortionQuad = spriteDistortionQuad;
    stage_output.vColorGreyModifier = vColorGreyModifier;
    return stage_output;
}
